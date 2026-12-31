import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { db, eq, inArray } from "@repo/database";
import {
  users,
  sessions,
  forms,
  formSuites,
  formSuiteMembers,
  organizations,
  organizationMembers,
} from "@repo/database/schema";
import { serverRouter } from "./index";

test("organization grants are scoped, explicit, expiring and revocable within a session", async () => {
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(new URL(process.env.DATABASE_URL!).hostname),
  );
  const ids: string[] = [],
    orgs: string[] = [];
  const denied = { code: "FORBIDDEN" };
  async function account(name: string, verified = true) {
    const [user] = await db
      .insert(users)
      .values({
        name,
        email: randomUUID() + "@example.test",
        emailVerified: verified,
        role: name === "site" ? "admin" : "user",
      })
      .returning();
    ids.push(user!.id);
    const token = randomUUID();
    await db
      .insert(sessions)
      .values({ userId: user!.id, token, expiresAt: new Date(Date.now() + 600000) });
    const api = serverRouter.createCaller({ req: { headers: {}, socket: {} }, token });
    return { ...user!, api, org: api.organization };
  }
  try {
    const site = await account("site"),
      lead = await account("manager"),
      member = await account("owner"),
      other = await account("other"),
      unverified = await account("pending", false);
    assert.ok(!("toggleUserRole" in serverRouter._def.record.admin));
    await assert.rejects(
      account("site"),
      (e: any) => e.cause?.code === "23505" || e.code === "23505",
    );
    const org = async (name: string) => {
      const { id } = await site.org.create({ name });
      orgs.push(id);
      return { organizationId: id };
    };
    const a = await org("Science"),
      b = await org("Arts");
    const grant = {
      ...a,
      email: lead.email.toUpperCase(),
      role: "admin" as const,
      duration: "hour" as const,
    };
    await assert.rejects(site.org.setAccess({ ...grant, email: unverified.email }), {
      code: "BAD_REQUEST",
    });
    await assert.rejects(site.org.setAccess({ ...grant, email: site.email }), denied);
    await site.org.setAccess(grant);
    assert.equal((await lead.org.list()).organizations.length, 1);
    assert.equal((await lead.org.details(a)).canManage, true);
    assert.equal((await lead.org.details(a)).canGrant, false);
    await assert.rejects(lead.api.admin.getAdminStats(undefined), denied);
    await assert.rejects(lead.org.create({ name: "Forbidden" }), denied);
    await assert.rejects(lead.org.details(b), denied);
    await assert.rejects(lead.org.setAccess({ ...grant, email: member.email }), denied);
    await lead.org.setAccess({ ...a, email: member.email, role: "member" });
    await site.org.setAccess({ ...grant, email: other.email, duration: "permanent" });
    await assert.rejects(lead.org.remove({ ...a, userId: other.id }), denied);
    await assert.rejects(lead.org.setAccess({ ...a, email: other.email, role: "member" }), {
      code: "CONFLICT",
    });
    await assert.rejects(member.org.setAccess(grant), denied);
    assert.deepEqual((await member.org.details(a)).people, []);
    assert.deepEqual((await member.org.details(a)).history, []);
    const [form] = await db
      .insert(forms)
      .values({ userId: member.id, title: "Private", slug: randomUUID() })
      .returning();
    const id = form!.id,
      share = { ...a, formId: id, shared: true };
    const edit = () => lead.api.form.updateForm({ id, title: "Edited" });
    await assert.rejects(edit(), denied);
    await assert.rejects(site.org.share(share), denied);
    await member.org.share(share);
    assert.equal((await lead.org.details(a)).shared.length, 1);
    assert.equal((await site.org.details(b)).shared.length, 0);
    await edit();
    const publish = () => member.api.form.updateForm({ id, status: "published" });
    const request = () => member.org.review({ ...a, formId: id, action: "request" });
    const shared = async () => (await member.org.details(a)).shared[0]!;
    assert.equal((await lead.org.details(a)).approvalRequired, false);
    await assert.rejects(member.org.policy({ ...a, required: true }), denied);
    await assert.rejects(lead.org.policy({ ...b, required: true }), denied);
    await lead.org.policy({ ...a, required: true });
    const branding = {
      primary: "#dede00",
      page: "#fffefe",
      logo: "data:image/png;base64,iVBORw0KGgo=",
    };
    await assert.rejects(member.org.branding({ ...a, branding }), denied);
    await assert.rejects(
      lead.org.branding({ ...a, branding: { ...branding, logo: "javascript:bad" } }),
      { code: "BAD_REQUEST" },
    );
    await lead.org.branding({ ...a, branding });
    await assert.rejects(publish(), denied);
    const [suite] = await db
      .insert(formSuites)
      .values({ userId: member.id, name: "Example", workflowEdges: [] })
      .returning();
    await db
      .insert(formSuiteMembers)
      .values({
        suiteId: suite!.id,
        formId: id,
        stageKey: "first",
        stageOrder: 0,
        stageRole: "application",
      });
    const publishSuite = () => member.api.suite.publishSuite({ suiteId: suite!.id });
    await assert.rejects(publishSuite(), denied);
    await request();
    const first = (await shared()).reviewId!;
    assert.ok(first);
    await assert.rejects(request(), { code: "CONFLICT" });
    await assert.rejects(edit(), { code: "CONFLICT" });
    await assert.rejects(member.api.form.saveFormFields({ formId: id, fields: [] }), {
      code: "CONFLICT",
    });
    const approve = { ...a, formId: id, reviewId: first, action: "approve" as const };
    await assert.rejects(member.org.review(approve), denied);
    await assert.rejects(site.org.review({ ...approve, ...b }), denied);
    await lead.org.review({ ...approve, action: "return", feedback: "Add a deadline" });
    assert.equal((await shared()).feedback, "Add a deadline");
    await request();
    await assert.rejects(lead.org.review(approve), { code: "CONFLICT" });
    await member.org.review({
      ...approve,
      action: "withdraw",
      reviewId: (await shared()).reviewId!,
    });
    await request();
    await lead.org.review({ ...approve, reviewId: (await shared()).reviewId! });
    assert.equal((await shared()).status, "published");
    await publishSuite();
    await assert.rejects(member.api.form.updateForm({ id, title: "Not reviewed" }), denied);
    const live = () => member.api.form.getFormBySlug({ slug: form!.slug });
    const branded = await live();
    assert.equal(branded.themeConfig?.brand.logo, branding.logo);
    assert.equal(branded.themeConfig?.colors.primary, branding.primary);
    assert.equal(branded.themeConfig?.colors.page, branding.page);
    assert.equal(branded.themeName, "custom");
    assert.equal((await member.api.form.getFormById({ id })).themeConfig, null);
    await lead.org.branding({ ...a, branding: null });
    assert.equal((await live()).themeName, form!.themeName);
    await member.api.form.updateForm({ id, status: "unpublished" });
    await request();
    await lead.org.policy({ ...a, required: false });
    assert.equal((await shared()).reviewId, null);
    assert.equal((await shared()).status, "unpublished");
    await publish();
    await db.delete(formSuites).where(eq(formSuites.id, suite!.id));
    await lead.api.form.getFormResponses({ formId: id });
    await site.org.setAccess({ ...grant, role: "member" });
    await assert.rejects(edit(), denied);
    await assert.rejects(lead.api.form.getFormResponses({ formId: id }), denied);
    assert.equal((await lead.org.details(a)).shared.length, 0);
    await site.org.setAccess(grant);
    await db
      .update(organizationMembers)
      .set({ adminUntil: new Date(0) })
      .where(eq(organizationMembers.userId, lead.id));
    assert.equal((await lead.org.list()).organizations[0]?.role, "Member");
    await assert.rejects(edit(), denied);
    await site.org.setAccess(grant);
    await member.org.share({ ...share, shared: false });
    await assert.rejects(edit(), denied);
    await member.org.share(share);
    await lead.org.remove({ ...a, userId: member.id });
    await assert.rejects(member.org.details(a), denied);
    await assert.rejects(edit(), denied);
    assert.equal((await member.api.form.getFormById({ id })).title, "Edited");
    assert.ok((await site.org.details(a)).history.length >= 9);
    await site.org.remove({ ...a, userId: lead.id });
    await assert.rejects(lead.org.details(a), denied);
  } finally {
    if (orgs.length) await db.delete(organizations).where(inArray(organizations.id, orgs));
    if (ids.length) await db.delete(users).where(inArray(users.id, ids));
    await db.$client.end();
  }
});
