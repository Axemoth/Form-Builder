import { createHash, randomUUID } from "node:crypto";
import { and, db, eq, sql } from "@repo/database";
import { forms, formSuiteMembers as members, responses } from "@repo/database/schema";
import { TRPCError } from "@trpc/server";
import { needsReviewerAccess } from "../../shared/suite-policy";

type Form = typeof forms.$inferSelect;
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function stageFor(form: Form) {
  const [member] = await db.select().from(members).where(eq(members.formId, form.id));
  return member && { ...member, restricted: needsReviewerAccess(member.stageRole,form.title) };
}

export async function checkReviewer(form: Form) {
  const stage = await stageFor(form);
  if (stage?.restricted && !form.passwordHash) {
    throw new TRPCError({code:"FORBIDDEN", message:"The owner must set a reviewer password before opening this stage."});
  }
  return stage;
}

export async function prepareJourney(form: Form, token: string | undefined,
  answers: Array<{fieldId:string;value:unknown}>) {
  const stage = await checkReviewer(form);
  if (!stage) return { metadata:null, handoff:null, redirectUrl:form.redirectUrl };
  const metadata: Record<string,unknown> = { suite: stage.suiteId };
  if (stage.stageOrder === 0) metadata.journey = randomUUID();
  if (token && !stage.restricted) {
    const [prior] = await db.select({ id:responses.id,
      journey:sql<string | null>`${responses.metadata}->>'journey'` }).from(responses)
      .where(and(
        sql`${responses.metadata}->>'ticket' = ${digest(token)}`,
        sql`${responses.metadata}->>'target' = ${form.id} AND ${responses.metadata}->>'suite' = ${stage.suiteId}`,
        sql`${responses.submittedAt} > now() - interval '30 minutes'`
      )).limit(1);
    if (prior) {
      metadata.previous = prior.id;
      metadata.journey = prior.journey;
    }
  }
  const stop = { metadata, handoff:null, redirectUrl:null };
  if (stage.restricted || !stage.nextFormId || !form.redirectUrl) return stop;
  const [next] = await db.select().from(forms).where(eq(forms.id, stage.nextFormId));
  if (!next || next.status !== "published" || next.isArchived || next.passwordHash ||
      next.userId !== form.userId || form.redirectUrl !== "/f/"+next.slug) return stop;
  const target = await stageFor(next);
  if (!target || target.restricted || target.suiteId !== stage.suiteId ||
      target.stageOrder !== stage.stageOrder + 1) return stop;
  const values: Record<string,unknown> = {};
  for (const pair of Array.isArray(stage.handoffParams) ? stage.handoffParams : []) {
    if (!pair?.from || !pair?.to) continue;
    const answer = answers.find(a => a.fieldId === pair.from);
    if (answer) values[pair.to] = answer.value;
  }
  const ticket = randomUUID();
  metadata.ticket = digest(ticket);
  metadata.target = next.id;
  return { metadata, redirectUrl:form.redirectUrl, handoff: { ticket, target:next.id, values } };
}
