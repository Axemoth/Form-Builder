import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes, randomUUID } from "node:crypto";
import { db, eq, inArray } from "@repo/database";
import {
  users,
  sessions,
  forms,
  fields,
  fieldOptions,
  formCollaborators,
  responses,
  emailNotifications,
} from "@repo/database/schema";
import { serverRouter, type ServerRouter } from "./index";
import { createTRPCClient, httpLink } from "@trpc/client";
import { app } from "../../../apps/api/src/server";
import { DEFAULT_DESIGN } from "../shared/design";
import type { AiProposal } from "../shared/ai";

test("AI integration: access, provider, quota, copies and idempotency", async () => {
  const target = new URL(process.env.DATABASE_URL || "http://missing");
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname),
    "Only run against a local preview database",
  );
  const ids: string[] = [];
  const tokens: string[] = [];
  const httpServer = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => httpServer.once("listening", resolve));
  const address = httpServer.address();
  if (!address || typeof address === "string") throw new Error("Missing test port");
  const url = `http://127.0.0.1:${address.port}/trpc`;
  const originalFetch = globalThis.fetch;
  const old = { ...process.env };
  try {
    const callers = [];
    for (const role of ["owner", "viewer", "editor", "stranger"]) {
      const [user] = await db
        .insert(users)
        .values({ name: role, email: `ai-${role}-${randomUUID()}@test.example` })
        .returning();
      ids.push(user!.id);
      const token = randomBytes(32).toString("hex");
      tokens.push(token);
      await db
        .insert(sessions)
        .values({ userId: user!.id, token, expiresAt: new Date(Date.now() + 600000) });
      callers.push(serverRouter.createCaller({ req: { headers: {}, socket: {} }, token }));
    }
    const [owner, viewer, editor, stranger] = callers;
    const api = createTRPCClient<ServerRouter>({
      links: [
        httpLink({ url, headers: { authorization: `Bearer ${tokens[2]}` }, fetch: originalFetch }),
      ],
    });
    const anonymous = createTRPCClient<ServerRouter>({
      links: [httpLink({ url, fetch: originalFetch })],
    });
    await assert.rejects(
      anonymous.ai.status.query(),
      (error: any) => error.data?.code === "UNAUTHORIZED",
    );
    assert.ok(owner && viewer && editor && stranger);
    const parentId = randomUUID(),
      childId = randomUUID();
    const sourceCitation = {
      questionKey: "explanation",
      sourceQuote: "Internal compiler note",
      sourceLocation: "Page 1",
      confidence: "high" as const,
    };
    const design = structuredClone(DEFAULT_DESIGN);
    design.brand.logo = "/brand/logo.png";
    design.brand.cover = "/brand/cover.png";
    design.background.image = "/brand/background.png";
    design.fieldOverrides[parentId] = { radius: 12 };
    const [source] = await db
      .insert(forms)
      .values({
        userId: ids[0]!,
        slug: `ai-test-${randomUUID()}`,
        title: "Original",
        status: "published",
        interviewEnabled: true,
        passwordHash: "test-protected-hash",
        responseLimit: 25,
        themeName: "custom",
        themeConfig: design,
      })
      .returning();
    await db.insert(fields).values([
      {
        id: parentId,
        formId: source!.id,
        type: "single_select",
        label: "Pick",
        required: true,
        order: 0,
      },
      {
        id: childId,
        formId: source!.id,
        type: "short_text",
        label: "Explain",
        required: true,
        order: 1,
        validations: { logic: { fieldId: parentId, value: "yes" }, sourceCitation },
      },
    ]);
    await db
      .insert(fieldOptions)
      .values([{ fieldId: parentId, label: "Yes", value: "yes", order: 0 }]);
    await db.insert(formCollaborators).values([
      { formId: source!.id, userId: ids[1]!, role: "viewer" },
      { formId: source!.id, userId: ids[2]!, role: "editor" },
    ]);
    await db.insert(responses).values({ formId: source!.id });
    await db.insert(emailNotifications).values({ formId: source!.id, notifyCreator: true });
    const proposal: AiProposal = {
      title: "Accepted",
      description: "Description",
      questions: [
        {
          key: parentId,
          type: "single_select",
          label: "Pick",
          placeholder: "",
          required: true,
          options: [{ label: "Yes", value: "yes" }],
          validation: {},
        },
        {
          key: childId,
          type: "short_text",
          label: "Explain",
          placeholder: "",
          required: true,
          options: [],
          validation: { logic: { fieldId: parentId, value: "yes" } },
        },
      ],
      design,
      summary: "",
      assumptions: [],
      unsupportedRequests: [],
      clarification: null,
    };
    const request = {
      sourceFormId: source!.id,
      proposal,
      mode: "design" as const,
      requestId: randomUUID(),
    };
    await assert.rejects(viewer.ai.saveDraft(request), { code: "FORBIDDEN" });
    await assert.rejects(stranger.ai.saveDraft(request), { code: "FORBIDDEN" });
    const [a, b] = await Promise.all([editor.ai.saveDraft(request), editor.ai.saveDraft(request)]);
    assert.equal(a.formId, b.formId);
    await assert.rejects(
      editor.ai.saveDraft({ ...request, proposal: { ...proposal, title: "Different" } }),
      { code: "CONFLICT" },
    );
    const [copy] = await db.select().from(forms).where(eq(forms.id, a.formId));
    assert.equal(copy!.status, "draft");
    assert.equal(copy!.interviewEnabled, true);
    assert.equal(copy!.title, "Accepted");
    assert.equal(copy!.passwordHash, "test-protected-hash");
    assert.equal(copy!.responseLimit, 25);
    assert.equal(
      (await db.select().from(emailNotifications).where(eq(emailNotifications.formId, copy!.id)))[0]
        ?.notifyCreator,
      true,
    );
    const cloned = await db
      .select()
      .from(fields)
      .where(eq(fields.formId, a.formId))
      .orderBy(fields.order);
    assert.equal(cloned.length, 2);
    assert.notEqual(cloned[0]!.id, parentId);
    assert.equal((cloned[1]!.validations as any).logic.fieldId, cloned[0]!.id);
    assert.deepEqual((cloned[1]!.validations as any).sourceCitation, sourceCitation);
    assert.deepEqual((copy!.themeConfig as any).fieldOverrides, {
      [cloned[0]!.id]: { radius: 12 },
    });
    const citation = { ...sourceCitation, questionKey: childId };
    const standalone = await owner.ai.saveStandaloneDraft({
      proposal,
      citations: [citation],
      requestId: randomUUID(),
    });
    const standaloneFields = await db
      .select()
      .from(fields)
      .where(eq(fields.formId, standalone.formId))
      .orderBy(fields.order);
    assert.equal((standaloneFields[0]!.validations as any).sourceCitation, undefined);
    assert.deepEqual((standaloneFields[1]!.validations as any).sourceCitation, citation);
    assert.equal(
      (await db.select().from(forms).where(eq(forms.id, source!.id)))[0]!.status,
      "published",
    );
    assert.equal(
      (await db.select().from(responses).where(eq(responses.formId, source!.id))).length,
      1,
    );
    await assert.rejects(
      owner.ai.saveDraft({
        ...request,
        requestId: randomUUID(),
        proposal: { ...proposal, clarification: "Please clarify" },
      }),
      { code: "BAD_REQUEST" },
    );
    delete process.env.OPENROUTER_API_KEY;
    assert.equal((await owner.ai.status()).configured, false);
    process.env.OPENROUTER_API_KEY = "test-key";
    process.env.AI_PROVIDER = "openrouter";
    process.env.AI_DAILY_LIMIT = "1";
    globalThis.fetch = async (_url, init) => {
      const body = String(init?.body);
      assert.ok(!body.includes(sourceCitation.sourceQuote));
      for (const asset of ["/brand/logo.png", "/brand/cover.png", "/brand/background.png"])
        assert.ok(!body.includes(asset));
      await new Promise((resolve) => setTimeout(resolve, 50));
      return new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  title: "AI",
                  description: "",
                  questions: [
                    {
                      key: "new",
                      type: "short_text",
                      label: "Name",
                      placeholder: "",
                      required: true,
                      options: [],
                      min: null,
                      max: null,
                      minLength: null,
                      maxLength: null,
                      dependsOn: null,
                      dependsValue: null,
                    },
                  ],
                  designChanges: [],
                  summary: "Ready",
                  assumptions: [],
                  unsupportedRequests: [],
                  clarification: null,
                }),
              },
            },
          ],
        }),
      );
    };
    const generate = {
      formId: source!.id,
      prompt: "Create a form",
      mode: "questions" as const,
      baseDesign: design,
      preferences: {},
      locks: { logo: true, companyName: true, colors: true, fonts: true },
    };
    await assert.rejects(viewer.ai.generate(generate), { code: "FORBIDDEN" });
    const both = await Promise.allSettled([
      owner.ai.generate(generate),
      owner.ai.generate(generate),
    ]);
    assert.equal(both.filter((x) => x.status === "fulfilled").length, 1);
    assert.equal(
      (both.find((x) => x.status === "rejected") as PromiseRejectedResult).reason.code,
      "TOO_MANY_REQUESTS",
    );
    assert.equal((await owner.ai.status()).quota.remaining, 0);
    assert.equal((await api.ai.generate.mutate(generate)).title, "AI");
  } finally {
    await new Promise<void>((resolve, reject) =>
      httpServer.close((error) => (error ? reject(error) : resolve())),
    );
    globalThis.fetch = originalFetch;
    for (const key of ["OPENROUTER_API_KEY", "AI_PROVIDER", "AI_DAILY_LIMIT"]) {
      if (old[key] === undefined) delete process.env[key];
      else process.env[key] = old[key];
    }
    if (ids.length) await db.delete(users).where(inArray(users.id, ids));
  }
});

test("submission enforces generated field bounds and calendar dates", async () => {
  const [user] = await db
    .insert(users)
    .values({
      name: "Validation test",
      email: `validation-${randomUUID()}@test.example`,
      emailVerified: true,
    })
    .returning();
  try {
    const [form] = await db
      .insert(forms)
      .values({
        userId: user!.id,
        slug: `validation-${randomUUID()}`,
        title: "Validation",
        status: "published",
      })
      .returning();
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    await db.insert(fields).values([
      {
        id: ids[0]!,
        formId: form!.id,
        type: "rating",
        label: "Rating",
        required: false,
        order: 0,
        validations: { min: 2, max: 4 },
      },
      {
        id: ids[1]!,
        formId: form!.id,
        type: "email",
        label: "Email",
        required: false,
        order: 1,
        validations: { minLength: 12, maxLength: 20 },
      },
      { id: ids[2]!, formId: form!.id, type: "date", label: "Date", required: false, order: 2 },
    ]);
    const caller = serverRouter.createCaller({ req: { headers: {}, socket: {} }, token: "" });
    const submit = (index: number, value: string | number) =>
      caller.form.submitFormResponse({
        formId: form!.id,
        answers: [{ fieldId: ids[index]!, value }],
      });
    for (const rating of [1, 5, 2.5])
      await assert.rejects(submit(0, rating), { code: "BAD_REQUEST" });
    for (const email of ["a@b.co", "long-address@example.com"])
      await assert.rejects(submit(1, email), { code: "BAD_REQUEST" });
    for (const date of ["2026-02-30", "2025-02-29", "2026-1-01"])
      await assert.rejects(submit(2, date), { code: "BAD_REQUEST" });
    for (const [index, value] of [
      [0, 0],
      [0, 2],
      [0, 4],
      [1, ""],
      [1, " USER@EXAMPLE.COM "],
      [2, "2024-02-29"],
    ] as const)
      assert.equal((await submit(index, value)).success, true);
  } finally {
    await db.delete(users).where(eq(users.id, user!.id));
  }
});
