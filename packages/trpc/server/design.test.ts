import http from "node:http";
import { app } from "../../../apps/api/src/server";
import assert from "node:assert/strict";
import test from "node:test";
import crypto from "node:crypto";
import { db, eq, inArray } from "@repo/database";
import {
  users,
  sessions,
  forms,
  fields,
  responses,
  responseAnswers,
  formCollaborators,
} from "@repo/database/schema";
import { serverRouter } from "./index";
import {
  DEFAULT_DESIGN,
  DESIGN_TEMPLATES,
  designFromTemplate,
  designSchema,
} from "../shared/design";

test("design templates are complete, independent, and reject unsafe configuration", () => {
  for (const template of DESIGN_TEMPLATES)
    assert.equal(designSchema.safeParse(template.config).success, true, template.id);
  const copy = designFromTemplate("corporate");
  copy.colors.primary = "#123456";
  assert.notEqual(designFromTemplate("corporate").colors.primary, copy.colors.primary);
  for (const url of [
    "javascript:alert(1)",
    "http://insecure.example/logo.png",
    "data:image/svg+xml;base64,PHN2Zz4=",
    "/brand/../../private",
  ]) {
    assert.equal(
      designSchema.safeParse({ ...DEFAULT_DESIGN, brand: { ...DEFAULT_DESIGN.brand, logo: url } })
        .success,
      false,
    );
  }
  assert.equal(
    designSchema.safeParse({
      ...DEFAULT_DESIGN,
      colors: { ...DEFAULT_DESIGN.colors, primary: "red;display:none" },
    }).success,
    false,
  );
  assert.equal(
    designSchema.safeParse({ ...DEFAULT_DESIGN, layout: { ...DEFAULT_DESIGN.layout, width: 9000 } })
      .success,
    false,
  );
});

test("local Custom Studio integration: persistence, permissions, presets, cloning, and submissions", async (t) => {
  const target = new URL(process.env.DATABASE_URL || "http://missing");
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname),
    "Integration checks only run on the local preview database",
  );
  const createdUserIds: string[] = [];
  try {
    const callers = [];
    const tokens: string[] = [];
    for (const label of ["owner", "stranger", "viewer", "editor"]) {
      const [user] = await db
        .insert(users)
        .values({
          name: `Studio test ${label}`,
          email: `studio-${label}-${crypto.randomUUID()}@test.example`,
          emailVerified: true,
        })
        .returning();
      assert.ok(user);
      createdUserIds.push(user.id);
      const token = crypto.randomBytes(32).toString("hex");
      tokens.push(token);
      await db
        .insert(sessions)
        .values({ userId: user.id, token, expiresAt: new Date(Date.now() + 600_000) });
      callers.push(
        serverRouter.createCaller({
          req: { headers: {}, socket: { remoteAddress: "127.0.0.1" } } as any,
          token,
        }),
      );
    }
    const [owner, stranger, viewer, editor] = callers;
    assert.ok(owner && stranger && viewer && editor);
    const created = await owner.form.createForm({
      title: "Studio integration fixture",
      themeName: "custom",
      starterTemplate: "feedback",
      designTemplate: "creative",
    });
    const original = await owner.form.getFormById({ id: created.id });
    assert.equal(original.fields.length, 3);
    assert.equal(original.themeName, "custom");
    assert.equal(original.themeConfig?.brand.name, "Hello, studio.");
    const question = original.fields[0]!;
    const design = designFromTemplate("academic");
    design.fieldOverrides[question.id] = { background: "#eeeeee", radius: 12 };
    await db.insert(formCollaborators).values([
      { formId: created.id, userId: createdUserIds[2]!, role: "viewer" },
      { formId: created.id, userId: createdUserIds[3]!, role: "editor" },
    ]);
    await t.test("only editors can save a form design", async () => {
      await assert.rejects(stranger.form.saveFormDesign({ formId: created.id, config: design }), {
        code: "FORBIDDEN",
      });
      await assert.rejects(viewer.form.saveFormDesign({ formId: created.id, config: design }), {
        code: "FORBIDDEN",
      });
      await editor.form.saveFormDesign({ formId: created.id, config: design });
      const invalid = structuredClone(design);
      invalid.fieldOverrides[crypto.randomUUID()] = { radius: 5 };
      await assert.rejects(owner.form.saveFormDesign({ formId: created.id, config: invalid }), {
        code: "BAD_REQUEST",
      });
    });
    await owner.form.updateForm({ id: created.id, status: "published" });
    const submission = await owner.form.submitFormResponse({
      formId: created.id,
      answers: [
        { fieldId: original.fields[0]!.id, value: 4 },
        { fieldId: original.fields[2]!.id, value: "Make setup smoother." },
      ],
    });
    await t.test("replacing answered questions cannot erase a submitted response", async () => {
      await assert.rejects(owner.form.saveFormFields({formId: created.id, fields: []}), { code: "CONFLICT" });
      const answers = await db.select().from(responseAnswers).where(eq(responseAnswers.responseId, submission.responseId));
      assert.equal(answers.length, 2);
    });
    await t.test("the workspace counts active forms and lists forms by status", async () => {
      const draft = await owner.form.createForm({
        title: "Midnight workspace fixture",
        themeName: "custom",
        designTemplate: "midnight-lime",
      });
      const detail = await owner.form.getFormById({ id: draft.id });
      assert.deepEqual(detail.themeConfig, designFromTemplate("midnight-lime"));
      assert.deepEqual(await owner.form.getWorkspaceOverview(), {
        forms: 2,
        published: 1,
        responses: 1,
      });
      const list = await owner.form.getUserForms({ status: "published" });
      assert.deepEqual(
        list.forms.map((form) => [form.id, form.responseCount]),
        [[created.id, 1]],
      );
      assert.deepEqual(await stranger.form.getWorkspaceOverview(), {
        forms: 0,
        published: 0,
        responses: 0,
      });
      await owner.form.archiveForm({ id: draft.id });
      assert.equal((await owner.form.getWorkspaceOverview()).forms, 1);
    });
    await t.test(
      "changing appearance preserves questions, answers, and public configuration",
      async () => {
        const beforeQuestions = await db.select().from(fields).where(eq(fields.formId, created.id));
        const beforeAnswers = await db
          .select()
          .from(responseAnswers)
          .where(eq(responseAnswers.responseId, submission.responseId));
        design.colors.primary = "#123456";
        design.states.successHeading = "We appreciate your feedback.";
        await owner.form.saveFormDesign({ formId: created.id, config: design });
        assert.deepEqual(
          await db.select().from(fields).where(eq(fields.formId, created.id)),
          beforeQuestions,
        );
        assert.deepEqual(
          await db
            .select()
            .from(responseAnswers)
            .where(eq(responseAnswers.responseId, submission.responseId)),
          beforeAnswers,
        );
        assert.equal(
          (await db.select().from(responses).where(eq(responses.formId, created.id))).length,
          1,
        );
        const publicForm = await stranger.form.getFormBySlug({ slug: created.slug });
        assert.equal(publicForm.themeConfig?.colors.primary, "#123456");
        assert.equal(publicForm.themeConfig?.states.successHeading, design.states.successHeading);
        assert.equal(publicForm.themeConfig?.fieldOverrides[question.id]?.radius, 12);
      },
    );
    await t.test(
      "saved designs are private copies and deletion does not affect forms",
      async () => {
        const preset = await owner.form.saveDesignPreset({
          name: "Reusable academic",
          config: design,
        });
        const mine = await owner.form.getSavedDesigns(undefined);
        const saved = mine.find((item) => item.id === preset.id)!;
        assert.deepEqual(saved.config.fieldOverrides, {});
        assert.equal((await stranger.form.getSavedDesigns(undefined)).length, 0);
        await assert.rejects(stranger.form.deleteDesignPreset({ id: preset.id }), {
          code: "NOT_FOUND",
        });
        const another = await owner.form.createForm({
          title: "Another fixture",
          starterTemplate: "event",
        });
        await owner.form.saveFormDesign({ formId: another.id, config: saved.config });
        const changed = structuredClone(saved.config);
        changed.colors.primary = "#654321";
        await owner.form.saveFormDesign({ formId: another.id, config: changed });
        assert.equal(
          (await owner.form.getSavedDesigns(undefined)).find((item) => item.id === preset.id)
            ?.config.colors.primary,
          "#123456",
        );
        await owner.form.deleteDesignPreset({ id: preset.id });
        assert.equal(
          (await owner.form.getFormById({ id: another.id })).themeConfig?.colors.primary,
          "#654321",
        );
      },
    );
    await t.test(
      "real HTTP route accepts image-bearing designs and enforces sessions",
      async () => {
        const server = http.createServer(app);
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        try {
          const address = server.address() as { port: number };
          const endpoint = `http://127.0.0.1:${address.port}/trpc/form.saveFormDesign`;
          const withImage = structuredClone(design);
          withImage.brand.logo =
            "data:image/png;base64," + Buffer.alloc(300_000).toString("base64");
          withImage.brand.cover = withImage.brand.logo;
          withImage.background.image = withImage.brand.logo;
          const response = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokens[0]}` },
            body: JSON.stringify({ formId: created.id, config: withImage }),
          });
          assert.equal(response.status, 200, JSON.stringify(await response.json()));
          assert.equal(
            (await owner.form.getFormById({ id: created.id })).themeConfig?.brand.logo.length,
            withImage.brand.logo.length,
          );
          const denied = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ formId: created.id, config: design }),
          });
          assert.equal(denied.status, 401);
          await owner.form.saveFormDesign({ formId: created.id, config: design });
        } finally {
          server.closeAllConnections();
          await new Promise<void>((resolve) => server.close(() => resolve()));
        }
      },
    );
    await t.test(
      "cloning remaps per-question styles and default themes remain selectable",
      async () => {
        const clone = await owner.form.cloneForm({ id: created.id });
        const cloned = await owner.form.getFormById({ id: clone.id });
        assert.equal(cloned.themeName, "custom");
        assert.equal(cloned.themeConfig?.fieldOverrides[cloned.fields[0]!.id]?.radius, 12);
        assert.equal(cloned.themeConfig?.fieldOverrides[question.id], undefined);
        for (const themeName of ["wano", "stark", "batman"]) {
          await owner.form.updateForm({ id: clone.id, themeName });
          assert.equal((await owner.form.getFormById({ id: clone.id })).themeName, themeName);
        }
      },
    );
    await t.test("signing out revokes the active session only", async () => {
      assert.ok((await owner.auth.logout()).success);
      await assert.rejects(owner.auth.me(undefined), {code:"UNAUTHORIZED"});
      assert.ok((await viewer.auth.me(undefined)).id);
    });
  } finally {
    if (createdUserIds.length) await db.delete(users).where(inArray(users.id, createdUserIds));
    await db.$client.end();
  }
});
