import { guardFormWrite } from "../../services/organization-publishing";
import { protectSuite, needsReviewerAccess } from "../../../shared/suite-policy";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, db, desc, eq, gte, inArray, sql } from "@repo/database";
import {
  aiSuiteSaves,
  aiUsage,
  fieldOptions,
  fields,
  formSuiteMembers,
  formSuites,
  formViews,
  forms,
  responses,
} from "@repo/database/schema";
import { designSchema } from "../../../shared/design";
import {
  aiSuiteGenerateInputSchema,
  aiSuiteSaveInputSchema,
  type SuiteEdge,
} from "../../../shared/review2";
import { protectedProcedure, router } from "../../trpc";
import {
  estimateCostMicros,
  providerConfig,
  quotaLimit,
  resolveAvailableProvider,
} from "../../services/ai";
import { generateSuiteFromProvider } from "../../services/ai-review2";

const dayStart = () => new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");

function slugPart(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "stage";
}

function handoffKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(v => typeof v === "string" ? v : v?.key).filter(k => typeof k === "string");
}

function parseEdges(raw: unknown): SuiteEdge[] {
  return Array.isArray(raw) ? (raw as SuiteEdge[]) : [];
}

export const suiteRouter = router({
  listSuites: protectedProcedure.query(async ({ ctx }) => {
    const suites = await db
      .select()
      .from(formSuites)
      .where(eq(formSuites.userId, ctx.user.id))
      .orderBy(desc(formSuites.createdAt));

    if (suites.length === 0) return { suites: [] };

    const suiteIds = suites.map((s) => s.id);
    const members = await db
      .select()
      .from(formSuiteMembers)
      .where(inArray(formSuiteMembers.suiteId, suiteIds))
      .orderBy(formSuiteMembers.stageOrder);

    const formIds = [...new Set(members.map((m) => m.formId))];
    const formRows =
      formIds.length > 0
        ? await db
            .select({
              id: forms.id,
              title: forms.title,
              slug: forms.slug,
              status: forms.status,
              interviewEnabled: forms.interviewEnabled,
              redirectUrl: forms.redirectUrl,
            })
            .from(forms)
            .where(inArray(forms.id, formIds))
        : [];
    const viewRows =
      formIds.length > 0
        ? await db
            .select({
              formId: formViews.formId,
              count: sql<number>`count(*)::int`,
            })
            .from(formViews)
            .where(inArray(formViews.formId, formIds))
            .groupBy(formViews.formId)
        : [];
    const responseRows =
      formIds.length > 0
        ? await db
            .select({
              formId: responses.formId,
              count: sql<number>`count(*)::int`,
            })
            .from(responses)
            .where(inArray(responses.formId, formIds))
            .groupBy(responses.formId)
        : [];

    const formMap = new Map(formRows.map((f) => [f.id, f]));
    const viewMap = new Map(viewRows.map((v) => [v.formId, v.count]));
    const responseMap = new Map(responseRows.map((r) => [r.formId, r.count]));
    const membersBySuite = new Map<string, typeof members>();
    for (const member of members) {
      const list = membersBySuite.get(member.suiteId) ?? [];
      list.push(member);
      membersBySuite.set(member.suiteId, list);
    }

    return {
      suites: suites.map((suite) => {
        const suiteMembers = membersBySuite.get(suite.id) ?? [];
        const stages = suiteMembers
          .map((m) => {
            const form = formMap.get(m.formId);
            if (!form) return null;
            const views = viewMap.get(m.formId) ?? 0;
            const submissions = responseMap.get(m.formId) ?? 0;
            const conversionRate = views > 0 ? Math.round((submissions / views) * 100) : 0;
            return {
              formId: form.id,
              title: form.title,
              slug: form.slug,
              status: form.status,
              interviewEnabled: form.interviewEnabled,
              redirectUrl: form.redirectUrl,
              stageKey: m.stageKey,
              stageOrder: m.stageOrder,
              stageRole: m.stageRole,
              nextFormId: m.nextFormId,
              handoffParams: handoffKeys(m.handoffParams),
              views,
              submissions,
              conversionRate,
            };
          })
          .filter((s): s is NonNullable<typeof s> => s !== null);

        return {
          id: suite.id,
          name: suite.name,
          description: suite.description,
          promptSummary: suite.promptSummary,
          designConfig: suite.designConfig,
          edges: parseEdges(suite.workflowEdges),
          createdAt: suite.createdAt,
          updatedAt: suite.updatedAt,
          totalViews: stages.reduce((sum, s) => sum + s.views, 0),
          totalSubmissions: stages.reduce((sum, s) => sum + s.submissions, 0),
          stages,
        };
      }),
    };
  }),

  getSuiteById: protectedProcedure
    .input(z.object({ id: z.string().uuid() }).strict())
    .query(async ({ ctx, input }) => {
      const [suite] = await db.select().from(formSuites).where(eq(formSuites.id, input.id));
      if (!suite) throw new TRPCError({ code: "NOT_FOUND", message: "Suite not found." });
      if (suite.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "You do not have access to this suite." });
      }

      const members = await db
        .select()
        .from(formSuiteMembers)
        .where(eq(formSuiteMembers.suiteId, suite.id))
        .orderBy(formSuiteMembers.stageOrder);

      const formIds = members.map((m) => m.formId);
      const formRows =
        formIds.length > 0
          ? await db
              .select({
                id: forms.id,
                title: forms.title,
                description: forms.description,
                slug: forms.slug,
                status: forms.status,
                interviewEnabled: forms.interviewEnabled,
                redirectUrl: forms.redirectUrl,
              })
              .from(forms)
              .where(inArray(forms.id, formIds))
          : [];
      const fieldCounts =
        formIds.length > 0
          ? await db
              .select({
                formId: fields.formId,
                count: sql<number>`count(*)::int`,
              })
              .from(fields)
              .where(inArray(fields.formId, formIds))
              .groupBy(fields.formId)
          : [];
      const viewRows =
        formIds.length > 0
          ? await db
              .select({
                formId: formViews.formId,
                count: sql<number>`count(*)::int`,
              })
              .from(formViews)
              .where(inArray(formViews.formId, formIds))
              .groupBy(formViews.formId)
          : [];
      const responseRows =
        formIds.length > 0
          ? await db
              .select({
                formId: responses.formId,
                linked: sql<number>`count(distinct ${responses.metadata}->>'previous')::int`,
                journeys: sql<number>`count(distinct ${responses.metadata}->>'journey')::int`,
                count: sql<number>`count(*)::int`,
              })
              .from(responses)
              .where(inArray(responses.formId, formIds))
              .groupBy(responses.formId)
          : [];

      const formMap = new Map(formRows.map((f) => [f.id, f]));
      const fieldCountMap = new Map(fieldCounts.map((f) => [f.formId, f.count]));
      const viewMap = new Map(viewRows.map((v) => [v.formId, v.count]));
      const responseMap = new Map(responseRows.map((r) => [r.formId, r.count]));

      const stages = members
        .map((m) => {
          const form = formMap.get(m.formId);
          if (!form) return null;
          const views = viewMap.get(m.formId) ?? 0;
          const submissions = responseMap.get(m.formId) ?? 0;
          const metrics = responseRows.find(r => r.formId === m.formId);
          const conversionRate = views > 0 ? Math.round((submissions / views) * 100) : 0;
          return {
            formId: form.id,
            title: form.title,
            description: form.description,
            slug: form.slug,
            status: form.status,
            interviewEnabled: form.interviewEnabled,
            redirectUrl: form.redirectUrl,
            stageKey: m.stageKey,
            stageOrder: m.stageOrder,
            stageRole: m.stageRole,
            nextFormId: m.nextFormId,
            handoffParams: handoffKeys(m.handoffParams),
            fieldCount: fieldCountMap.get(m.formId) ?? 0,
            views,
            submissions,
            linked: metrics?.linked ?? 0,
            journeys: metrics?.journeys ?? 0,
            conversionRate,
          };
        })
        .filter((s): s is NonNullable<typeof s> => s !== null);

      return {
        id: suite.id,
        name: suite.name,
        description: suite.description,
        promptSummary: suite.promptSummary,
        designConfig: suite.designConfig,
        edges: parseEdges(suite.workflowEdges),
        createdAt: suite.createdAt,
        updatedAt: suite.updatedAt,
        totalViews: stages.reduce((sum, s) => sum + s.views, 0),
        totalSubmissions: stages.reduce((sum, s) => sum + s.submissions, 0),
        stages,
      };
    }),

  generateSuite: protectedProcedure
    .input(aiSuiteGenerateInputSchema)
    .mutation(async ({ ctx, input }) => {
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
        const result = await generateSuiteFromProvider({
          provider,
          prompt: input.prompt,
          stageCount: input.stageCount,
          formNames: input.formNames,
          baseDesign: input.baseDesign,
          audience: input.audience,
          tone: input.tone,
          language: input.language,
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
        return result.suite;
      } catch (error) {
        await db.update(aiUsage).set({ status: "failed" }).where(eq(aiUsage.id, reservation!.id));
        throw error;
      }
    }),

  saveSuite: protectedProcedure
    .input(aiSuiteSaveInputSchema)
    .mutation(async ({ ctx, input }) => {
      const safeSuite = protectSuite(input.suite);
      const payloadHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      return db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${ctx.user.id + input.requestId}))`,
        );
        const [prior] = await tx
          .select()
          .from(aiSuiteSaves)
          .where(
            and(eq(aiSuiteSaves.userId, ctx.user.id), eq(aiSuiteSaves.requestId, input.requestId)),
          );
        if (prior) {
          if (prior.payloadHash !== payloadHash) {
            throw new TRPCError({
              code: "CONFLICT",
              message: "This save request was already used for a different suite.",
            });
          }
          const existingMembers = await tx
            .select({
              stageKey: formSuiteMembers.stageKey,
              formId: formSuiteMembers.formId,
              slug: forms.slug,
            })
            .from(formSuiteMembers)
            .innerJoin(forms, eq(formSuiteMembers.formId, forms.id))
            .where(eq(formSuiteMembers.suiteId, prior.suiteId))
            .orderBy(formSuiteMembers.stageOrder);
          return { suiteId: prior.suiteId, formIds: existingMembers };
        }

        const stageTargets = safeSuite.stages.map((stage) => ({
          stageKey: stage.stageKey,
          ids: new Map(stage.questions.map(q => [q.key,randomUUID()])),
          formId: randomUUID(),
          slug: `suite-${slugPart(stage.title)}-${randomUUID().slice(0, 8)}`,
        }));
        const targetByStageKey = new Map(stageTargets.map((t) => [t.stageKey, t]));
        const outgoingEdgeByStage = new Map<string, SuiteEdge>();
        for (const edge of safeSuite.edges) {
          if (!outgoingEdgeByStage.has(edge.fromKey)) {
            outgoingEdgeByStage.set(edge.fromKey, edge);
          }
        }

        const [createdSuite] = await tx
          .insert(formSuites)
          .values({
            userId: ctx.user.id,
            name: safeSuite.suiteName,
            description: safeSuite.description,
            promptSummary: safeSuite.summary,
            designConfig: safeSuite.design,
            workflowEdges: safeSuite.edges,
          })
          .returning();

        for (const stage of safeSuite.stages) {
          const target = targetByStageKey.get(stage.stageKey)!;
          const outgoing = outgoingEdgeByStage.get(stage.stageKey);
          const nextTarget = outgoing ? targetByStageKey.get(outgoing.toKey) : undefined;
          const redirectUrl = outgoing?.autoRedirect && nextTarget ? `/f/${nextTarget.slug}` : null;

          const questionIdMap = target.ids;
          const stageOverrides: typeof safeSuite.design.fieldOverrides = {};
          for (const [key, value] of Object.entries(safeSuite.design.fieldOverrides)) {
            const mappedId = questionIdMap.get(key);
            if (mappedId) stageOverrides[mappedId] = value;
          }
          const stageDesign = designSchema.parse({
            ...safeSuite.design,
            fieldOverrides: stageOverrides,
          });

          await tx.insert(forms).values({
            id: target.formId,
            userId: ctx.user.id,
            title: stage.title,
            description: stage.description,
            slug: target.slug,
            status: "draft",
            visibility: needsReviewerAccess(stage.role,stage.title) ? "unlisted" : "public",
            themeName: "custom",
            themeConfig: stageDesign,
            successMessage: stage.successMessage,
            redirectUrl,
            isMultiPage: stage.isMultiPage,
            interviewEnabled: input.enableInterviewMode,
          });

          for (const [order, q] of stage.questions.entries()) {
            const fieldId = questionIdMap.get(q.key)!;
            const logic = q.validation.logic;
            const mappedLogicFieldId = logic ? questionIdMap.get(logic.fieldId) : undefined;
            await tx.insert(fields).values({
              id: fieldId,
              formId: target.formId,
              type: q.type,
              label: q.label,
              placeholder: q.placeholder,
              required: q.required,
              order,
              validations: {
                ...q.validation,
                ...(logic && mappedLogicFieldId
                  ? { logic: { ...logic, fieldId: mappedLogicFieldId } }
                  : { logic: undefined }),
              },
            });
            if (q.options.length > 0) {
              await tx.insert(fieldOptions).values(
                q.options.map((o, idx) => ({
                  fieldId,
                  label: o.label,
                  value: o.value,
                  order: idx,
                })),
              );
            }
          }
        }

        for (const [stageOrder, stage] of safeSuite.stages.entries()) {
          const target = targetByStageKey.get(stage.stageKey)!;
          const outgoing = outgoingEdgeByStage.get(stage.stageKey);
          const nextTarget = outgoing ? targetByStageKey.get(outgoing.toKey) : undefined;
          await tx.insert(formSuiteMembers).values({
            suiteId: createdSuite!.id,
            formId: target.formId,
            stageKey: stage.stageKey,
            stageOrder,
            stageRole: stage.role,
            nextFormId: nextTarget?.formId ?? null,
            handoffParams: outgoing?.autoRedirect && nextTarget
              ? outgoing.handoffFields.map(key => ({ key, from: target.ids.get(key), to: nextTarget.ids.get(key) }))
              : [],
          });
        }

        await tx.insert(aiSuiteSaves).values({
          userId: ctx.user.id,
          requestId: input.requestId,
          payloadHash,
          suiteId: createdSuite!.id,
        });

        return { suiteId: createdSuite!.id, formIds: stageTargets };
      });
    }),

  publishSuite: protectedProcedure
    .input(z.object({ suiteId: z.string().uuid() }).strict())
    .mutation(async ({ ctx, input }) => {
      const [suite] = await db.select().from(formSuites).where(eq(formSuites.id, input.suiteId));
      if (!suite) throw new TRPCError({ code: "NOT_FOUND", message: "Suite not found." });
      if (suite.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "You do not have access to this suite." });
      }
      if (!ctx.user.emailVerified) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Please verify your email address to publish these forms.",
        });
      }

      return db.transaction(async (tx) => {
        const members = await tx
          .select({ formId: formSuiteMembers.formId, role: formSuiteMembers.stageRole,
            title: forms.title, password: forms.passwordHash })
          .from(formSuiteMembers)
          .innerJoin(forms, eq(forms.id,formSuiteMembers.formId))
          .where(eq(formSuiteMembers.suiteId, suite.id));
        const locked = members.find(m => needsReviewerAccess(m.role, m.title) && !m.password);
        if (locked) throw new TRPCError({ code: "BAD_REQUEST",
          message: "Set a password in Settings for " + locked.title + " before publishing reviewer stages." });
        if (members.length === 0) return { publishedCount: 0 };
        for(const id of members.map(m=>m.formId).sort())await guardFormWrite(tx,id,ctx.user,"suite");
        const updated = await tx
          .update(forms)
          .set({ status: "published" })
          .where(
            and(
              inArray(
                forms.id,
                members.map((m) => m.formId),
              ),
              eq(forms.userId, ctx.user.id),
            ),
          )
          .returning({ id: forms.id });
        return { publishedCount: updated.length };
      });
    }),

  deleteSuite: protectedProcedure
    .input(z.object({ suiteId: z.string().uuid() }).strict())
    .mutation(async ({ ctx, input }) => {
      const [suite] = await db.select().from(formSuites).where(eq(formSuites.id, input.suiteId));
      if (!suite) throw new TRPCError({ code: "NOT_FOUND", message: "Suite not found." });
      if (suite.userId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "You do not have access to this suite." });
      }
      await db.delete(formSuites).where(eq(formSuites.id, suite.id));
      return { success: true };
    }),
});
