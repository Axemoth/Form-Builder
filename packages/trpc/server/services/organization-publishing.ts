import { and, db, eq } from "@repo/database";
import {
  forms,
  organizationForms as links,
  organizations as orgs,
  organizationMembers as members,
  formSuiteMembers,
} from "@repo/database/schema";
import { TRPCError } from "@trpc/server";
import { type Actor, activeAdmin, isSiteAdmin } from "./organization-access";
import { needsReviewerAccess } from "../../shared/suite-policy";
import { parseDesign, DEFAULT_DESIGN } from "../../shared/design";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function publication(formId: string, actor: Actor, tx: Tx | typeof db = db) {
  const [row] = await tx
    .select({
      organizationId: orgs.id,
      name: orgs.name,
      manager: activeAdmin,
      pending: links.reviewId,
      feedback: links.feedback,
      required: orgs.approvalRequired,
      owner: forms.userId,
    })
    .from(links)
    .innerJoin(orgs, eq(orgs.id, links.organizationId))
    .innerJoin(forms, eq(forms.id, links.formId))
    .leftJoin(members, and(eq(members.organizationId, orgs.id), eq(members.userId, actor.id)))
    .where(eq(links.formId, formId));
  if (!row?.required) return null;
  return {
    organizationId: row.organizationId,
    name: row.name,
    manager: isSiteAdmin(actor) || Boolean(actor.emailVerified && row.manager),
    owner: row.owner === actor.id,
    pending: Boolean(row.pending),
    feedback: row.feedback,
  };
}

export async function checkReviewerPassword(
  tx: Tx,
  form: { id: string; title: string; passwordHash: string | null },
) {
  const [stage] = await tx
    .select({ role: formSuiteMembers.stageRole })
    .from(formSuiteMembers)
    .where(eq(formSuiteMembers.formId, form.id));
  if (stage && needsReviewerAccess(stage.role, form.title) && !form.passwordHash)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Set a password before publishing this reviewer stage.",
    });
}

// Lock the same row as request and decision so reviewed content cannot change underneath a decision.
export async function guardFormWrite(
  tx: Tx,
  id: string,
  actor: Actor,
  action: "edit" | "publish" | "pause" | "suite" = "edit",
) {
  const [form] = await tx
    .select({
      id: forms.id,
      title: forms.title,
      status: forms.status,
      passwordHash: forms.passwordHash,
    })
    .from(forms)
    .where(eq(forms.id, id))
    .for("update");
  if (!form) throw new TRPCError({ code: "NOT_FOUND", message: "Form not found." });
  if (action === "suite" && form.status === "published") return;
  const policy = await publication(id, actor, tx);
  if (!policy) return;
  if (policy.pending)
    throw new TRPCError({
      code: "CONFLICT",
      message:
        "This draft is under review. Withdraw or resolve the request in Organizations before editing it.",
    });
  if (policy.manager || action === "pause") return;
  if (action === "publish" || action === "suite")
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Request approval for “" + form.title + "” in Organizations before publishing.",
    });
  if (form.status === "published")
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Unpublish this form before editing it. Your changes will need approval.",
    });
}

export async function respondentDesign(
  form: Pick<typeof forms.$inferSelect, "id" | "themeName" | "themeConfig">,
) {
  const [org] = await db
    .select({ name: orgs.name, brand: orgs.branding })
    .from(links)
    .innerJoin(orgs, eq(orgs.id, links.organizationId))
    .where(eq(links.formId, form.id));
  const original = form.themeConfig ? parseDesign(form.themeConfig) : null;
  if (!org?.brand) return { themeName: form.themeName, themeConfig: original };
  const { logo, primary, page } = org.brand;
  const base = original ?? DEFAULT_DESIGN;
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(primary.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const light = 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.179;
  return {
    themeName: "custom",
    themeConfig: {
      ...base,
      brand: {
        ...base.brand,
        name: org.name.slice(0, 80),
        logo,
        eyebrow: original?.brand.eyebrow ?? "",
      },
      colors: {
        ...base.colors,
        primary,
        page,
        focus: primary,
        buttonText: light ? "#000000" : "#ffffff",
      },
      background: { ...base.background, kind: "solid" as const },
    },
  };
}
