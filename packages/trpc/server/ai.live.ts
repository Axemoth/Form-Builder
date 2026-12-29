import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createTRPCClient, httpLink } from "@trpc/client";
import { db, eq } from "@repo/database";
import { users, sessions, forms, fields, fieldOptions, responses } from "@repo/database/schema";
import { app } from "../../../apps/api/src/server";
import type { ServerRouter } from "./index";
import { DEFAULT_DESIGN } from "../shared/design";
import { aiProposalSchema } from "../shared/ai";

async function main() {
  const [user] = await db
    .insert(users)
    .values({
      name: "Fictional Test",
      email: `live-test-${randomUUID()}@test.example`,
      emailVerified: true,
    })
    .returning();
  let server: ReturnType<typeof app.listen> | undefined;
  try {
    const token = randomBytes(32).toString("hex");
    await db
      .insert(sessions)
      .values({ userId: user!.id, token, expiresAt: new Date(Date.now() + 600000) });
    const [source] = await db
      .insert(forms)
      .values({
        userId: user!.id,
        title: "Fictional onboarding",
        slug: `live-test-${randomUUID()}`,
        status: "draft",
        themeName: "custom",
        themeConfig: DEFAULT_DESIGN,
      })
      .returning();
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server!.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No local test port");
    const url = `http://127.0.0.1:${address.port}/trpc`;
    const api = createTRPCClient<ServerRouter>({
      links: [httpLink({ url, headers: { authorization: `Bearer ${token}` } })],
    });
    const anonymous = createTRPCClient<ServerRouter>({ links: [httpLink({ url })] });
    const status = await api.ai.status.query();
    assert.equal(status.model, "nvidia/nemotron-3.5-super-vl:free");
    assert.equal(status.configured, true);
    const uploadedLogo =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S3sAAAAASUVORK5CYII=";
    const common = {
      formId: source!.id,
      baseDesign: { ...DEFAULT_DESIGN, brand: { ...DEFAULT_DESIGN.brand, logo: uploadedLogo } },
      preferences: { questionCount: 5 },
      locks: { logo: false, companyName: false, colors: false, fonts: false },
      provider: "openrouter" as const,
    };
    console.log("Live call 1: generate onboarding proposal using", status.model);
    const proposal = aiProposalSchema.parse(
      await api.ai.generate.mutate({
        ...common,
        mode: "both",
        prompt:
          "Create a fictional employee onboarding form with exactly five questions. Use short text, email, or single select; no conditional logic. Use the editorial recipe with a centered layout, serif headings, underlined fields and one question at a time. Keep the uploaded logo.",
      }),
    );
    assert.equal(proposal.clarification, null);
    assert.equal(proposal.questions.length, 5);
    assert.equal(proposal.design.layout.mode, "centered");
    assert.equal(
      proposal.design.typography.headingFont ?? proposal.design.typography.font,
      "serif",
    );
    assert.equal(proposal.design.fields.style, "underline");
    assert.equal(proposal.design.brand.logo, uploadedLogo);
    assert.equal(proposal.isMultiPage, true);
    console.log(
      "Provider proposal validated:",
      proposal.questions.length,
      "questions; title:",
      proposal.title,
    );
    const first = await api.ai.saveDraft.mutate({
      sourceFormId: source!.id,
      proposal,
      mode: "both",
      requestId: randomUUID(),
    });
    const [firstForm] = await db.select().from(forms).where(eq(forms.id, first.formId));
    assert.equal(firstForm?.status, "draft");
    assert.equal(firstForm?.isMultiPage, true);
    assert.equal((await db.select().from(fields).where(eq(fields.formId, first.formId))).length, 5);
    console.log("First transactional draft saved.");
    console.log("Live call 2: refine questions only");
    const refined = aiProposalSchema.parse(
      await api.ai.generate.mutate({
        ...common,
        mode: "questions",
        baseDesign: proposal.design,
        currentProposal: proposal,
        prompt:
          "Refine the five fictional onboarding questions to be clearer and friendly. Keep five questions, avoid conditional logic, and retain the existing design.",
      }),
    );
    assert.equal(refined.clarification, null);
    assert.equal(refined.questions.length, 5);
    assert.deepEqual(refined.design, proposal.design);
    const second = await api.ai.saveDraft.mutate({
      sourceFormId: source!.id,
      proposal: refined,
      mode: "questions",
      requestId: randomUUID(),
    });
    const [saved] = await db.select().from(forms).where(eq(forms.id, second.formId));
    const savedFields = await db
      .select()
      .from(fields)
      .where(eq(fields.formId, second.formId))
      .orderBy(fields.order);
    assert.equal(saved?.status, "draft");
    assert.equal(saved?.title, refined.title);
    assert.deepEqual(
      savedFields.map((f) => [f.type, f.label, f.required]),
      refined.questions.map((q) => [q.type, q.label, q.required]),
    );
    console.log("Refined draft saved with design preserved and questions matching the proposal.");
    await db.update(forms).set({ status: "published" }).where(eq(forms.id, second.formId));
    const answers = await Promise.all(
      savedFields.map(async (f) => {
        const v = f.validations as any;
        let value: string | number | boolean | string[];
        switch (f.type) {
          case "short_text":
          case "long_text":
            value = "Fictional answer"
              .padEnd(v?.minLength || 0, "x")
              .slice(0, v?.maxLength || undefined);
            break;
          case "email":
            value = "test@example.com";
            break;
          case "number":
            value = v?.min ?? 1;
            break;
          case "rating":
            value = Math.ceil(v?.min ?? 1);
            break;
          case "checkbox":
            value = true;
            break;
          case "date":
            value = "2024-02-29";
            break;
          case "single_select":
          case "multi_select": {
            const options = await db
              .select()
              .from(fieldOptions)
              .where(eq(fieldOptions.fieldId, f.id))
              .orderBy(fieldOptions.order);
            if (!options[0]) throw new Error("Generated select has no options");
            value = f.type === "multi_select" ? [options[0].value] : options[0].value;
            break;
          }
          default:
            throw new Error("Unsupported generated field type");
        }
        return { fieldId: f.id, value };
      }),
    );
    const submission = await anonymous.form.submitFormResponse.mutate({
      formId: second.formId,
      answers,
    });
    assert.equal(submission.success, true);
    assert.equal(
      (await db.select().from(responses).where(eq(responses.formId, second.formId))).length,
      1,
    );
    console.log("Published fictional fixture accepted a real HTTP response.");
  } finally {
    if (server)
      await new Promise<void>((resolve, reject) =>
        server!.close((error) => (error ? reject(error) : resolve())),
      );
    await db.delete(users).where(eq(users.id, user!.id));
    console.log("Temporary user and fixtures deleted.");
  }
}
main().then(
  () => process.exit(0),
  (error) => {
    console.error(
      "Live smoke failed:",
      error?.data?.code || error?.code || error?.name || "ERROR",
      String(error?.message || "Unknown error").slice(0, 500),
    );
    process.exit(1);
  },
);
