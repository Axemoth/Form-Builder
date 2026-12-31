import { and, db, eq, sql } from "@repo/database";
import { organizationForms, organizationMembers, users } from "@repo/database/schema";

export type Actor = Pick<typeof users.$inferSelect, "id" | "role" | "emailVerified">;
export const isSiteAdmin = (user: Actor) => user.role === "admin" && user.emailVerified;

// Check the grant on every request, including requests from already signed-in users.
export const activeAdmin = sql<boolean>`${organizationMembers.isAdmin} AND
  (${organizationMembers.adminUntil} IS NULL OR ${organizationMembers.adminUntil} > now())`;

export async function managesSharedForm(formId: string, userId: string) {
  const [access] = await db
    .select({ id: organizationForms.formId })
    .from(organizationForms)
    .innerJoin(users, eq(users.id, userId))
    .leftJoin(
      organizationMembers,
      and(
        eq(organizationMembers.organizationId, organizationForms.organizationId),
        eq(organizationMembers.userId, users.id),
      ),
    )
    .where(
      and(
        eq(organizationForms.formId, formId),
        eq(users.emailVerified, true),
        sql`(${users.role} = 'admin' OR (${activeAdmin}))`,
      ),
    );
  return !!access;
}
