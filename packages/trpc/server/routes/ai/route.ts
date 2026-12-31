import { guardFormWrite } from "../../services/organization-publishing";
import { managesSharedForm } from "../../services/organization-access";
import { checkReviewer } from "../../services/suite-handoff";
import { createHash, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, db, eq, gte, inArray, sql } from "@repo/database";
import {
  forms,
  fields,
  fieldOptions,
  formCollaborators,
  aiUsage,
  aiDraftSaves,
  emailNotifications,
  responses,
} from "@repo/database/schema";
import {
  aiProposalSchema,
  aiModeSchema,
  aiPreferencesSchema,
  aiBrandLocksSchema,
  AI_PROMPT_LIMIT,
  aiClarificationContextSchema,
  projectAiValidation,
  type AiProposal,
} from "../../../shared/ai";
import {
  interviewTurnInputSchema,
  simulationInputSchema,
  sourceCitationSchema,
  sourceCompileInputSchema,
} from "../../../shared/review2";
import { designSchema, parseDesign } from "../../../shared/design";
import { protectedProcedure, publicProcedure, router } from "../../trpc";
import {
  defaultProvider,
  estimateCostMicros,
  generateFromProvider,
  providerConfig,
  quotaLimit,
  resolveAvailableProvider,
} from "../../services/ai";
import {
  compileSourceToForm,
  runInterviewTurnWithUsage,
  simulateFormWithUsage,
} from "../../services/ai-review2";

const aiProcedure = protectedProcedure;

const INTERVIEW_WINDOW_MS = 60_000;
const INTERVIEW_MAX_PER_WINDOW = 30;
const interviewRateBuckets = new Map<string, number[]>();

function checkInterviewRateLimit(formId: string, clientKey: string) {
  const now = Date.now();
  const key = `${formId}:${clientKey}`;
  const recent = (interviewRateBuckets.get(key) ?? []).filter((ts) => now - ts < INTERVIEW_WINDOW_MS);
  if (recent.length >= INTERVIEW_MAX_PER_WINDOW) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Too many interview messages sent in a short time. Please wait a moment.",
    });
  }
  recent.push(now);
  interviewRateBuckets.set(key, recent);
  if (interviewRateBuckets.size > 2000) {
    for (const [k, timestamps] of interviewRateBuckets) {
      if (timestamps.every((ts) => now - ts >= INTERVIEW_WINDOW_MS)) {
        interviewRateBuckets.delete(k);
      }
    }
  }
}

async function verifyFormPassword(password: string, passwordHash: string): Promise<boolean> {
  if (
    passwordHash.startsWith("$2a$") ||
    passwordHash.startsWith("$2b$") ||
    passwordHash.startsWith("$2y$")
  ) {
    return bcrypt.compare(password, passwordHash);
  }
  const legacySha256Hash = createHash("sha256").update(password).digest("hex");
  return legacySha256Hash === passwordHash;
}

async function getSourceForm(formId: string, userId: string) {
  const [form] = await db.select().from(forms).where(eq(forms.id, formId));
  if (!form) throw new TRPCError({ code: "NOT_FOUND", message: "Form not found." });
  if (form.userId !== userId) {
    const [access] = await db
      .select()
      .from(formCollaborators)
      .where(
        and(
          eq(formCollaborators.formId, formId),
          eq(formCollaborators.userId, userId),
          eq(formCollaborators.role, "editor"),
        ),
      );
    if (!access && !(await managesSharedForm(formId, userId)))
      throw new TRPCError({ code: "FORBIDDEN", message: "Editor access is required." });
  }
  return form;
}
async function getSourceProposal(form: typeof forms.$inferSelect): Promise<AiProposal> {
  const formId = form.id;
  const sourceFields = await db
    .select()
    .from(fields)
    .where(eq(fields.formId, formId))
    .orderBy(fields.order);
  const sourceOptions = await Promise.all(
    sourceFields.map((f) =>
      db
        .select()
        .from(fieldOptions)
        .where(eq(fieldOptions.fieldId, f.id))
        .orderBy(fieldOptions.order),
    ),
  );
  const result = aiProposalSchema.safeParse({
    title: form.title,
    description: form.description || "",
    questions: sourceFields.map((f, i) => ({
      key: f.id,
      type: f.type,
      label: f.label,
      placeholder: f.placeholder || "",
      required: f.required,
      options: sourceOptions[i]!.map((o) => ({ label: o.label, value: o.value })),
      validation: projectAiValidation(f.validations),
    })),
    design: parseDesign(form.themeConfig),
    isMultiPage: form.isMultiPage,
    summary: "",
    assumptions: [],
    unsupportedRequests: [],
    clarification: null,
  });
  if (!result.success)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "This form contains questions that AI Studio cannot represent. Edit the unsupported questions before generating, or provide a valid current proposal.",
    });
  return result.data;
}
const dayStart = () => new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");
async function usageCount(userId: string) {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(aiUsage)
    .where(and(eq(aiUsage.userId, userId), gte(aiUsage.createdAt, dayStart())));
  return rows[0]?.count || 0;
}
export const aiRouter = router({
  status: protectedProcedure.query(async ({ ctx }) => {
    const provider = defaultProvider(),
      config = providerConfig(provider),
      used = await usageCount(ctx.user.id),
      limit = quotaLimit();
    return {
      configured: !!config.key,
      provider,
      model: config.model,
      providers: {
        openrouter: !!providerConfig("openrouter").key,
        gemini: !!providerConfig("gemini").key,
      },
      models: {
        openrouter: providerConfig("openrouter").model,
        gemini: providerConfig("gemini").model,
      },
      quota: { limit, used, remaining: Math.max(0, limit - used) },
    };
  }),
  generate: protectedProcedure
    .input(
      z
        .object({
          formId: z.string().uuid(),
          prompt: z.string().trim().min(1).max(AI_PROMPT_LIMIT),
          clarificationContext: aiClarificationContextSchema.optional(),
          mode: aiModeSchema,
          direction: z.enum(["press", "botanical", "playbill", "ledger"]).optional(),
          baseDesign: designSchema,
          preferences: aiPreferencesSchema,
          locks: aiBrandLocksSchema,
          currentProposal: aiProposalSchema.optional(),
          provider: z.enum(["openrouter", "gemini"]).optional(),
        })
        .strict(),
    )
    .mutation(async ({ ctx, input }) => {
      const form = await getSourceForm(input.formId, ctx.user.id);
      const sourceProposal = input.currentProposal || (await getSourceProposal(form));
      const provider = resolveAvailableProvider(input.provider),
        config = providerConfig(provider);
      if (!config.key)
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "The selected AI provider is not configured.",
        });
      const [reservation] = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ctx.user.id}))`);
        const count = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(aiUsage)
          .where(and(eq(aiUsage.userId, ctx.user.id), gte(aiUsage.createdAt, dayStart())));
        if ((count[0]?.count || 0) >= quotaLimit())
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message: "Daily AI generation limit reached.",
          });
        return tx
          .insert(aiUsage)
          .values({ userId: ctx.user.id, provider, model: config.model, status: "pending" })
          .returning();
      });
      try {
        const result = await generateFromProvider({ ...input, provider, sourceProposal });
        const usedProvider = result.provider ?? provider;
        await db
          .update(aiUsage)
          .set({
            status: "success",
            provider: usedProvider,
            model: providerConfig(usedProvider).model,
            inputTokens: result.inputTokens,
            outputTokens: result.outputTokens,
            estimatedCostMicros: estimateCostMicros(
              usedProvider,
              result.inputTokens,
              result.outputTokens,
            ),
          })
          .where(eq(aiUsage.id, reservation!.id));
        return result.proposal;
      } catch (error) {
        await db.update(aiUsage).set({ status: "failed" }).where(eq(aiUsage.id, reservation!.id));
        throw error;
      }
    }),
  saveDraft: protectedProcedure
    .input(
      z
        .object({
          sourceFormId: z.string().uuid(),
          proposal: aiProposalSchema,
          mode: aiModeSchema,
          requestId: z.string().uuid(),
        })
        .strict(),
    )
    .mutation(async ({ ctx, input }) => {
      const form = await getSourceForm(input.sourceFormId, ctx.user.id);
      const proposal = input.proposal;
      if (proposal.clarification || proposal.questions.length === 0)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Finish the clarification and add at least one question before saving.",
        });
      const payloadHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      return db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${ctx.user.id + input.requestId}))`,
        );
        const [prior] = await tx
          .select()
          .from(aiDraftSaves)
          .where(
            and(eq(aiDraftSaves.userId, ctx.user.id), eq(aiDraftSaves.requestId, input.requestId)),
          );
        if (prior) {
          if (prior.payloadHash !== payloadHash)
            throw new TRPCError({
              code: "CONFLICT",
              message: "This save request was already used for a different proposal.",
            });
          return { formId: prior.formId };
        }
        const ids = new Map(proposal.questions.map((q) => [q.key, randomUUID()]));
        const overrides: typeof proposal.design.fieldOverrides = {};
        for (const [key, value] of Object.entries(proposal.design.fieldOverrides)) {
          const id = ids.get(key);
          if (id) overrides[id] = value;
        }
        const design = designSchema.parse({ ...proposal.design, fieldOverrides: overrides });
        const [created] = await tx
          .insert(forms)
          .values({
            userId: ctx.user.id,
            title: proposal.title,
            description: proposal.description,
            slug: `ai-${randomUUID()}`,
            status: "draft",
            visibility: form.visibility,
            themeName: "custom",
            themeConfig: design,
            submitButtonText: form.submitButtonText,
            successMessage: form.successMessage,
            redirectUrl: form.redirectUrl,
            requireEmail: form.requireEmail,
            allowMultipleResponses: form.allowMultipleResponses,
            passwordHash: form.passwordHash,
            responseLimit: form.responseLimit,
            expiresAt: form.expiresAt,
            isMultiPage: proposal.isMultiPage ?? form.isMultiPage,
            interviewEnabled: form.interviewEnabled,
          })
          .returning();
        // Keep provenance on unchanged source questions, using the authorized
        // form as the only source of citations. New questions have no evidence.
        const citedFields = await tx
          .select({
            id: fields.id,
            type: fields.type,
            label: fields.label,
            citation: sql<unknown>`${fields.validations}->'sourceCitation'`,
          })
          .from(fields)
          .where(
            and(eq(fields.formId, form.id), sql`${fields.validations}->'sourceCitation' is not null`),
          );
        const sources = new Map(citedFields.map((field) => [field.id, field]));
        for (const [order, q] of proposal.questions.entries()) {
          const id = ids.get(q.key)!;
          const logic = q.validation.logic;
          const original = sources.get(q.key);
          const citation = original?.type === q.type && original.label.trim() === q.label
            ? sourceCitationSchema.safeParse(original.citation).data
            : undefined;
          await tx.insert(fields).values({
            id,
            formId: created!.id,
            type: q.type,
            label: q.label,
            placeholder: q.placeholder,
            required: q.required,
            order,
            validations: {
              ...q.validation,
              ...(citation ? { sourceCitation: citation } : {}),
              ...(logic ? { logic: { ...logic, fieldId: ids.get(logic.fieldId)! } } : {}),
            },
          });
          if (q.options.length)
            await tx.insert(fieldOptions).values(
              q.options.map((o, i) => ({
                fieldId: id,
                label: o.label,
                value: o.value,
                order: i,
              })),
            );
        }
        const [notification] = await tx
          .select()
          .from(emailNotifications)
          .where(eq(emailNotifications.formId, form.id));
        if (notification)
          await tx.insert(emailNotifications).values({
            formId: created!.id,
            notifyCreator: notification.notifyCreator,
            notifyRespondent: notification.notifyRespondent,
            creatorTemplate: notification.creatorTemplate,
            respondentTemplate: notification.respondentTemplate,
          });
        await tx.insert(aiDraftSaves).values({
          userId: ctx.user.id,
          requestId: input.requestId,
          payloadHash,
          formId: created!.id,
        });
        return { formId: created!.id };
      });
    }),
  compileSource: aiProcedure.input(sourceCompileInputSchema).mutation(async ({ ctx, input }) => {
    const provider = resolveAvailableProvider(input.provider);
    const config = providerConfig(provider);
    if (!config.key) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "The selected AI provider is not configured.",
      });
    }
    const [reservation] = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ctx.user.id}))`);
      const count = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(aiUsage)
        .where(and(eq(aiUsage.userId, ctx.user.id), gte(aiUsage.createdAt, dayStart())));
      if ((count[0]?.count || 0) >= quotaLimit()) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Daily AI generation limit reached.",
        });
      }
      return tx
        .insert(aiUsage)
        .values({ userId: ctx.user.id, provider, model: config.model, status: "pending" })
        .returning();
    });
    try {
      const result = await compileSourceToForm({
        provider,
        sourceType: input.sourceType,
        sourceName: input.sourceName,
        content: input.content,
        imageDataUrl: input.imageDataUrl,
        instructions: input.instructions,
        questionCount: input.questionCount,
        baseDesign: input.baseDesign,
      });
      await db
        .update(aiUsage)
        .set({
          status: "success",
          provider: result.provider,
          model: providerConfig(result.provider).model,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          estimatedCostMicros: estimateCostMicros(
            result.provider,
            result.inputTokens,
            result.outputTokens,
          ),
        })
        .where(eq(aiUsage.id, reservation!.id));
      return result.output;
    } catch (error) {
      await db.update(aiUsage).set({ status: "failed" }).where(eq(aiUsage.id, reservation!.id));
      throw error;
    }
  }),
  saveStandaloneDraft: aiProcedure
    .input(
      z
        .object({
          proposal: aiProposalSchema,
          citations: z.array(sourceCitationSchema).max(40).optional(),
          requestId: z.string().uuid(),
        })
        .strict(),
    )
    .mutation(async ({ ctx, input }) => {
      const proposal = input.proposal;
      if (proposal.clarification || proposal.questions.length === 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Finish the clarification and add at least one question before saving.",
        });
      }
      const payloadHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      return db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${ctx.user.id + input.requestId}))`,
        );
        const [prior] = await tx
          .select()
          .from(aiDraftSaves)
          .where(
            and(eq(aiDraftSaves.userId, ctx.user.id), eq(aiDraftSaves.requestId, input.requestId)),
          );
        if (prior) {
          if (prior.payloadHash !== payloadHash) {
            throw new TRPCError({
              code: "CONFLICT",
              message: "This save request was already used for a different proposal.",
            });
          }
          const [existing] = await tx
            .select({ slug: forms.slug })
            .from(forms)
            .where(eq(forms.id, prior.formId));
          return { formId: prior.formId, slug: existing?.slug ?? "" };
        }
        const ids = new Map(proposal.questions.map((q) => [q.key, randomUUID()]));
        const overrides: typeof proposal.design.fieldOverrides = {};
        for (const [key, value] of Object.entries(proposal.design.fieldOverrides)) {
          const id = ids.get(key);
          if (id) overrides[id] = value;
        }
        const design = designSchema.parse({ ...proposal.design, fieldOverrides: overrides });
        const citations = new Map(input.citations?.map((citation) => [citation.questionKey, citation]));
        const slug = `ai-${randomUUID()}`;
        const [created] = await tx
          .insert(forms)
          .values({
            userId: ctx.user.id,
            title: proposal.title,
            description: proposal.description,
            slug,
            status: "draft",
            visibility: "public",
            themeName: "custom",
            themeConfig: design,
            isMultiPage: proposal.isMultiPage ?? false,
          })
          .returning();
        for (const [order, q] of proposal.questions.entries()) {
          const id = ids.get(q.key)!;
          const logic = q.validation.logic;
          const mappedLogicId = logic ? ids.get(logic.fieldId) : undefined;
          const sourceCitation = citations.get(q.key);
          await tx.insert(fields).values({
            id,
            formId: created!.id,
            type: q.type,
            label: q.label,
            placeholder: q.placeholder,
            required: q.required,
            order,
            validations: {
              ...q.validation,
              ...(sourceCitation ? { sourceCitation } : {}),
              ...(logic && mappedLogicId
                ? { logic: { ...logic, fieldId: mappedLogicId } }
                : { logic: undefined }),
            },
          });
          if (q.options.length) {
            await tx.insert(fieldOptions).values(
              q.options.map((o, i) => ({
                fieldId: id,
                label: o.label,
                value: o.value,
                order: i,
              })),
            );
          }
        }
        await tx.insert(aiDraftSaves).values({
          userId: ctx.user.id,
          requestId: input.requestId,
          payloadHash,
          formId: created!.id,
        });
        return { formId: created!.id, slug };
      });
    }),
  simulateForm: aiProcedure.input(simulationInputSchema).mutation(async ({ ctx, input }) => {
    const selected = resolveAvailableProvider(input.provider);
    const shouldUseAi = input.useAiCritique && !!providerConfig(selected).key;
    if (!shouldUseAi) {
      const { result } = await simulateFormWithUsage({
        ...input,
        useAiCritique: false,
      });
      return result;
    }

    const [reservation] = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ctx.user.id}))`);
      const count = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(aiUsage)
        .where(and(eq(aiUsage.userId, ctx.user.id), gte(aiUsage.createdAt, dayStart())));
      if ((count[0]?.count || 0) >= quotaLimit()) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Daily AI generation limit reached.",
        });
      }
      return tx
        .insert(aiUsage)
        .values({
          userId: ctx.user.id,
          provider: selected,
          model: providerConfig(selected).model,
          status: "pending",
        })
        .returning();
    });

    try {
      const sim = await simulateFormWithUsage({
        ...input,
        provider: selected,
        useAiCritique: true,
      });
      const finalProvider = sim.provider ?? selected;
      await db
        .update(aiUsage)
        .set({
          status: sim.usedAi ? "success" : "failed",
          provider: finalProvider,
          model: providerConfig(finalProvider).model,
          inputTokens: sim.inputTokens,
          outputTokens: sim.outputTokens,
          estimatedCostMicros: estimateCostMicros(finalProvider, sim.inputTokens, sim.outputTokens),
        })
        .where(eq(aiUsage.id, reservation!.id));
      return sim.result;
    } catch (error) {
      await db.update(aiUsage).set({ status: "failed" }).where(eq(aiUsage.id, reservation!.id));
      throw error;
    }
  }),
  interviewTurn: publicProcedure
    .input(interviewTurnInputSchema)
    .mutation(async ({ ctx, input }) => {
      const [form] = await db.select().from(forms).where(eq(forms.slug, input.slug));
      if (!form) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Form not found." });
      }
      if (form.status !== "published") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Form is not currently published.",
        });
      }
      if (form.isArchived) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Form has been archived and is no longer accepting responses.",
        });
      }
      if (form.expiresAt && new Date() > form.expiresAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This form has expired and is no longer accepting responses.",
        });
      }
      if (form.responseLimit) {
        const [responseCount] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(responses)
          .where(eq(responses.formId, form.id));
        if ((responseCount?.count || 0) >= form.responseLimit) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Response limit reached for this form.",
          });
        }
      }
      if (form.passwordHash) {
        const ok = input.password ? await verifyFormPassword(input.password, form.passwordHash) : false;
        if (!ok) {
          throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "Password verification is required to use interview mode.",
          });
        }
      }
      await checkReviewer(form);
      if (!form.interviewEnabled) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Conversational interview mode is not enabled for this form.",
        });
      }

      const xForwardedFor = ctx.req.headers["x-forwarded-for"];
      const clientIp = Array.isArray(xForwardedFor)
        ? xForwardedFor[0]
        : typeof xForwardedFor === "string"
          ? xForwardedFor.split(",")[0]?.trim()
          : ctx.req.socket.remoteAddress || "unknown-ip";
      const clientKey = createHash("sha256").update(clientIp || "").digest("hex").slice(0, 16);
      checkInterviewRateLimit(form.id, clientKey);

      const dbFields = await db
        .select()
        .from(fields)
        .where(eq(fields.formId, form.id))
        .orderBy(fields.order);
      const fieldIds = dbFields.map((f) => f.id);
      const dbOptions =
        fieldIds.length > 0
          ? await db
              .select({
                fieldId: fieldOptions.fieldId,
                label: fieldOptions.label,
                value: fieldOptions.value,
              })
              .from(fieldOptions)
              .where(inArray(fieldOptions.fieldId, fieldIds))
              .orderBy(fieldOptions.order)
          : [];
      const optsByField = new Map<string, { label: string; value: string }[]>();
      for (const opt of dbOptions) {
        const list = optsByField.get(opt.fieldId) ?? [];
        list.push({ label: opt.label, value: opt.value });
        optsByField.set(opt.fieldId, list);
      }

      const interviewFields = dbFields.map((f) => ({
        id: f.id,
        type: f.type,
        label: f.label,
        placeholder: f.placeholder,
        required: f.required,
        order: f.order,
        options: optsByField.get(f.id),
        validations: projectAiValidation(f.validations),
      }));

      const selected = resolveAvailableProvider();
      const hasKey = !!providerConfig(selected).key;
      let reservationId: string | null = null;
      let allowAi = false;

      if (hasKey) {
        const reserved = await db.transaction(async (tx) => {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${form.userId}))`);
          const count = await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(aiUsage)
            .where(and(eq(aiUsage.userId, form.userId), gte(aiUsage.createdAt, dayStart())));
          if ((count[0]?.count || 0) >= quotaLimit()) return null;
          const [row] = await tx
            .insert(aiUsage)
            .values({
              userId: form.userId,
              provider: selected,
              model: providerConfig(selected).model,
              status: "pending",
            })
            .returning();
          return row ?? null;
        });
        if (reserved) {
          reservationId = reserved.id;
          allowAi = true;
        }
      }

      const turn = await runInterviewTurnWithUsage({
        title: form.title,
        description: form.description,
        requireEmail: form.requireEmail,
        fields: interviewFields,
        history: input.history,
        userMessage: input.userMessage,
        currentAnswers: input.currentAnswers,
        respondentEmail: input.respondentEmail,
        provider: selected,
        allowAi,
      });

      if (reservationId) {
        const finalProvider = turn.provider ?? selected;
        await db
          .update(aiUsage)
          .set({
            status: turn.usedAi ? "success" : "failed",
            provider: finalProvider,
            model: providerConfig(finalProvider).model,
            inputTokens: turn.inputTokens,
            outputTokens: turn.outputTokens,
            estimatedCostMicros: estimateCostMicros(
              finalProvider,
              turn.inputTokens,
              turn.outputTokens,
            ),
          })
          .where(eq(aiUsage.id, reservationId));
      }

      return turn.output;
    }),
  updateInterviewMode: protectedProcedure
    .input(
      z
        .object({
          formId: z.string().uuid(),
          enabled: z.boolean(),
        })
        .strict(),
    )
    .mutation(async ({ ctx, input }) => {
      await getSourceForm(input.formId, ctx.user.id);
      await db.transaction(async tx=>{
        await guardFormWrite(tx,input.formId,ctx.user,"edit");
        await tx
        .update(forms)
        .set({ interviewEnabled: input.enabled })
        .where(eq(forms.id, input.formId));
      });
      return { formId: input.formId, interviewEnabled: input.enabled };
    }),
});
