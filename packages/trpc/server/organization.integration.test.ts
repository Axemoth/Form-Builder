import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { db, eq, inArray } from "@repo/database";
import { users, sessions, forms, organizations, organizationMembers } from "@repo/database/schema";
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
