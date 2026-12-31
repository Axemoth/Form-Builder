import { randomUUID } from "node:crypto";
import { checkReviewerPassword } from "../../services/organization-publishing";
import { designAsset } from "../../../shared/design";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { and, asc, db, desc, eq, inArray, isNull, sql } from "@repo/database";
import {
  organizations as orgs,
  organizationMembers as members,
  organizationForms as links,
  organizationEvents as events,
  forms,
  users,
} from "@repo/database/schema";
import { type Actor, activeAdmin, isSiteAdmin } from "../../services/organization-access";
import { adminProcedure, protectedProcedure, router } from "../../trpc";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const scope = z.object({ organizationId: z.string().uuid() }).strict();
const forbidden = () =>
  new TRPCError({ code: "FORBIDDEN", message: "You do not have access to this organization." });
const verified = (actor: Actor) => {
  if (!actor.emailVerified)
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Verify your email before managing organization access.",
    });
};

async function access(tx: Tx, orgId: string, actor: Actor, write = false) {
  // Serialize changes to membership and sharing for one organization.
  if (write) {
    verified(actor);
    const [org] = await tx
      .select({ id: orgs.id })
      .from(orgs)
      .where(eq(orgs.id, orgId))
      .for("update");
    if (!org) throw forbidden();
  }
  const [row] = await tx
    .select({
      id: orgs.id,
      name: orgs.name,
      approvalRequired: orgs.approvalRequired,
      member: members.userId,
      admin: activeAdmin,
    })
    .from(orgs)
    .leftJoin(members, and(eq(members.organizationId, orgs.id), eq(members.userId, actor.id)))
    .where(eq(orgs.id, orgId));
  if (!row || (!isSiteAdmin(actor) && !row.member)) throw forbidden();
  return {
    id: row.id,
    name: row.name,
    approvalRequired: row.approvalRequired,
    canGrant: isSiteAdmin(actor),
    canManage: isSiteAdmin(actor) || !!(row.admin && actor.emailVerified),
  };
}

async function record(tx: Tx, organizationId: string, actorId: string, description: string) {
  await tx.insert(events).values({ organizationId, actorId, description });
}

export const organizationRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const site = isSiteAdmin(ctx.user);
    const rows = await db
      .select({ id: orgs.id, name: orgs.name, admin: activeAdmin, until: members.adminUntil })
      .from(orgs)
      .leftJoin(members, and(eq(members.organizationId, orgs.id), eq(members.userId, ctx.user.id)))
      .where(site ? undefined : eq(members.userId, ctx.user.id))
      .orderBy(asc(orgs.name));
    return {
      site,
      organizations: rows.map(({ id, name, admin, until }) => ({
        id,
        name,
        role: site
          ? "Site admin"
          : admin && ctx.user.emailVerified
            ? "Organization admin"
            : "Member",
        until: !site && admin ? until : null,
      })),
    };
  }),

  create: adminProcedure
    .input(z.object({ name: z.string().trim().min(2).max(100) }).strict())
    .mutation(({ ctx, input }) =>
      db.transaction(async (tx) => {
        const [entry] = await tx
          .insert(orgs)
          .values({ name: input.name })
          .returning({ id: orgs.id });
        await record(tx, entry!.id, ctx.user.id, "Created the organization");
        return entry!;
      }),
    ),

  details: protectedProcedure.input(scope).query(({ ctx, input }) =>
    db.transaction(async (tx) => {
      const org = await access(tx, input.organizationId, ctx.user);
      const own = eq(forms.userId, ctx.user.id);
      const shared = await tx
        .select({
          id: forms.id,
          title: forms.title,
          status: forms.status,
          archived: forms.isArchived,
          owner: users.name,
          ownerId: forms.userId,
          reviewId: links.reviewId,
          requestedAt: links.requestedAt,
          feedback: links.feedback,
        })
        .from(links)
        .innerJoin(forms, eq(forms.id, links.formId))
        .innerJoin(users, eq(users.id, forms.userId))
        .where(and(eq(links.organizationId, org.id), org.canManage ? undefined : own))
        .orderBy(asc(forms.title));
      const available = await tx
        .select({ id: forms.id, title: forms.title })
        .from(forms)
        .leftJoin(links, eq(links.formId, forms.id))
        .where(and(own, eq(forms.isArchived, false), isNull(links.formId)))
        .orderBy(asc(forms.title));
      const people = org.canManage
        ? await tx
            .select({
              id: users.id,
              email: users.email,
              name: users.name,
              admin: activeAdmin,
              until: members.adminUntil,
            })
            .from(members)
            .innerJoin(users, eq(users.id, members.userId))
            .where(eq(members.organizationId, org.id))
            .orderBy(asc(users.name))
        : [];
      const history = org.canManage
        ? await tx
            .select({
              id: events.id,
              actor: users.name,
              description: events.description,
              createdAt: events.createdAt,
            })
            .from(events)
            .leftJoin(users, eq(events.actorId, users.id))
            .where(eq(events.organizationId, org.id))
            .orderBy(desc(events.createdAt))
            .limit(20)
        : [];
      const [settings] = await tx
        .select({ branding: orgs.branding })
        .from(orgs)
        .where(eq(orgs.id, org.id));
      return {
        ...org,
        viewerId: ctx.user.id,
        branding: settings?.branding ?? null,
        people,
        history,
        shared,
        available,
      };
    }),
  ),

  policy: protectedProcedure
    .input(scope.extend({ required: z.boolean() }))
    .mutation(({ ctx, input }) =>
      db.transaction(async (tx) => {
        const org = await access(tx, input.organizationId, ctx.user, true);
        if (!org.canManage) throw forbidden();
        await tx.update(orgs).set({ approvalRequired: input.required }).where(eq(orgs.id, org.id));
        if (!input.required)
          await tx
            .update(links)
            .set({ reviewId: null, requestedAt: null, feedback: null })
            .where(eq(links.organizationId, org.id));
        await record(
          tx,
          org.id,
          ctx.user.id,
          input.required
            ? "Required approval for member publishing"
            : "Turned off approval and cleared review requests",
        );
        return { success: true };
      }),
    ),

  branding: protectedProcedure
    .input(
      scope.extend({
        branding: z
          .object({
            logo: designAsset.refine(
              (value) => !value || value.startsWith("data:image/"),
              "Upload a logo image.",
            ),
            primary: z.string().regex(/^#[a-fA-F0-9]{6}$/),
            page: z.string().regex(/^#[a-fA-F0-9]{6}$/),
          })
          .strict()
          .nullable(),
      }),
    )
    .mutation(({ ctx, input }) =>
      db.transaction(async (tx) => {
        const org = await access(tx, input.organizationId, ctx.user, true);
        if (!org.canManage) throw forbidden();
        await tx.update(orgs).set({ branding: input.branding }).where(eq(orgs.id, org.id));
        await record(
          tx,
          org.id,
          ctx.user.id,
          input.branding
            ? "Applied organization branding to shared forms"
            : "Restored individual form designs",
        );
        return { success: true };
      }),
    ),

  review: protectedProcedure
    .input(
      scope.extend({
        formId: z.string().uuid(),
        action: z.enum(["request", "withdraw", "approve", "return"]),
        reviewId: z.string().uuid().optional(),
        feedback: z.string().trim().max(500).optional(),
      }),
    )
    .mutation(({ ctx, input }) =>
      db.transaction(async (tx) => {
        const org = await access(tx, input.organizationId, ctx.user, true);

        const [form] = await tx
          .select({
            id: forms.id,
            owner: forms.userId,
            status: forms.status,
            title: forms.title,
            passwordHash: forms.passwordHash,
            archived: forms.isArchived,
            reviewId: links.reviewId,
          })
          .from(forms)
          .innerJoin(links, eq(links.formId, forms.id))
          .where(and(eq(forms.id, input.formId), eq(links.organizationId, org.id)))
          .for("update");
        if (!form) throw forbidden();
        if (!org.approvalRequired)
          throw new TRPCError({
            code: "CONFLICT",
            message: "Approval is off. Publish from the form workspace.",
          });
        const { action } = input;
        if (action === "request" || action === "withdraw") {
          if (form.owner !== ctx.user.id) throw forbidden();
        } else if (!org.canManage || form.owner === ctx.user.id) throw forbidden();
        if (
          action === "request"
            ? !!form.reviewId
            : !form.reviewId || input.reviewId !== form.reviewId
        )
          throw new TRPCError({
            code: "CONFLICT",
            message: "This request has changed. Refresh the organization.",
          });
        if (action === "request" || action === "approve") {
          if (form.archived || form.status === "published")
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "Only active drafts and unpublished forms can be submitted.",
            });
          await checkReviewerPassword(tx, form);
        }
        if (action === "return" && !input.feedback)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Explain which changes are needed.",
          });
        if (action === "approve")
          await tx.update(forms).set({ status: "published" }).where(eq(forms.id, form.id));
        await tx
          .update(links)
          .set({
            reviewId: action === "request" ? randomUUID() : null,
            requestedAt: action === "request" ? new Date() : null,
            feedback: action === "return" ? input.feedback! : null,
          })
          .where(and(eq(links.organizationId, org.id), eq(links.formId, form.id)));
        const description = {
          request: "Requested review of",
          withdraw: "Withdrew request for",
          approve: "Approved and published",
          return: "Requested changes to",
        }[action];
        await record(tx, org.id, ctx.user.id, description + " “" + form.title + "”");
        return { success: true };
      }),
    ),

  setAccess: protectedProcedure
    .input(
      scope.extend({
        email: z.string().trim().email().max(255).toLowerCase(),
        role: z.enum(["member", "admin"]),
        duration: z.enum(["hour", "day", "permanent"]).default("permanent"),
      }),
    )
    .mutation(({ ctx, input }) =>
      db.transaction(async (tx) => {
        const org = await access(tx, input.organizationId, ctx.user, true);
        const admin = input.role === "admin";
        if (!org.canManage || (admin && !org.canGrant)) throw forbidden();
        const matches = await tx
          .select({ id: users.id, name: users.name, role: users.role })
          .from(users)
          .where(and(sql`lower(${users.email}) = ${input.email}`, eq(users.emailVerified, true)))
          .limit(2);
        const target = matches[0];
        if (!target || matches.length !== 1)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Enter the email of an existing account with a verified email address.",
          });
        if (target.id === ctx.user.id || target.role === "admin")
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "You cannot change your own access or the site administrator’s access.",
          });
        const [prior] = await tx
          .select({ id: members.userId })
          .from(members)
          .where(and(eq(members.organizationId, org.id), eq(members.userId, target.id)));
        if (prior && !org.canGrant)
          throw new TRPCError({
            code: "CONFLICT",
            message: "This person already belongs to the organization.",
          });
        const adminUntil =
          admin && input.duration !== "permanent"
            ? new Date(Date.now() + (input.duration === "day" ? 86400 : 3600) * 1000)
            : null;
        const grant = { isAdmin: admin, adminUntil };
        await tx
          .insert(members)
          .values({ ...grant, userId: target.id, organizationId: org.id })
          .onConflictDoUpdate({ target: [members.organizationId, members.userId], set: grant });
        const duration = adminUntil
          ? input.duration === "hour"
            ? " for 1 hour"
            : " for 24 hours"
          : "";
        await record(
          tx,
          org.id,
          ctx.user.id,
          admin
            ? `Granted ${target.name} organization admin access${duration}`
            : `Set ${target.name}’s access to member`,
        );
        return { success: true };
      }),
    ),

  remove: protectedProcedure
    .input(scope.extend({ userId: z.string().uuid() }))
    .mutation(({ ctx, input }) =>
      db.transaction(async (tx) => {
        const org = await access(tx, input.organizationId, ctx.user, true);
        if (!org.canManage || input.userId === ctx.user.id) throw forbidden();
        const [target] = await tx
          .select({ name: users.name, admin: activeAdmin })
          .from(members)
          .innerJoin(users, eq(users.id, members.userId))
          .where(and(eq(members.organizationId, org.id), eq(members.userId, input.userId)));
        if (!target || (!org.canGrant && target.admin)) throw forbidden();
        await tx
          .delete(members)
          .where(and(eq(members.organizationId, org.id), eq(members.userId, input.userId)));
        // A removed member must never lose ownership of their forms.
        await tx
          .delete(links)
          .where(
            and(
              eq(links.organizationId, org.id),
              inArray(
                links.formId,
                tx.select({ id: forms.id }).from(forms).where(eq(forms.userId, input.userId)),
              ),
            ),
          );
        await record(tx, org.id, ctx.user.id, `Removed ${target.name} and unlinked their forms`);
        return { success: true };
      }),
    ),

  share: protectedProcedure
    .input(scope.extend({ formId: z.string().uuid(), shared: z.boolean() }))
    .mutation(({ ctx, input }) =>
      db.transaction(async (tx) => {
        const org = await access(tx, input.organizationId, ctx.user, true);
        const [form] = await tx
          .select({
            owner: forms.userId,
            title: forms.title,
            archived: forms.isArchived,
            status: forms.status,
          })
          .from(forms)
          .where(eq(forms.id, input.formId))
          .for("update");
        if (!form) throw forbidden();
        if (input.shared) {
          if (form.owner !== ctx.user.id || form.archived) throw forbidden();
          if (org.approvalRequired && !org.canManage && form.status === "published")
            throw new TRPCError({
              code: "BAD_REQUEST",
              message:
                "Unpublish this form before sharing it with an organization that requires approval.",
            });
          const result = await tx
            .insert(links)
            .values({ organizationId: org.id, formId: input.formId })
            .onConflictDoNothing()
            .returning();
          if (!result.length)
            throw new TRPCError({
              code: "CONFLICT",
              message: "This form is already shared with an organization.",
            });
        } else {
          if (!org.canManage && form.owner !== ctx.user.id) throw forbidden();
          const result = await tx
            .delete(links)
            .where(and(eq(links.organizationId, org.id), eq(links.formId, input.formId)))
            .returning();
          if (!result.length) throw forbidden();
        }
        await record(
          tx,
          org.id,
          ctx.user.id,
          `${input.shared ? "Shared" : "Unlinked"} “${form.title}”`,
        );
        return { success: true };
      }),
    ),
});
