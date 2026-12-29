import type { QueryClient } from "@tanstack/react-query";

const AUTH_KEYS = [
  "axeform_auth_token",
  "axeform_user_name",
  "axeform_user_email",
  "axeform_user_avatar",
  "axeform_user_role",
] as const;

/** An old request can finish after the user has signed in again in another tab. */
export function clearRejectedSession(storage: Storage, token: string) {
  if (!token || storage.getItem(AUTH_KEYS[0]) !== token) return false;
  for (const key of AUTH_KEYS) storage.removeItem(key);
  return true;
}

export function retryWorkspaceQuery(failures: number, error: unknown) {
  const data = (error as { data?: { code?: string; httpStatus?: number } } | null)?.data;
  if (data?.code === "UNAUTHORIZED" || data?.code === "FORBIDDEN") return false;
  if (data?.httpStatus && data.httpStatus >= 400 && data.httpStatus < 500) return false;
  return failures < 2;
}

export type AuthSession = {
  token: string;
  user: { name: string; email: string; avatar: string | null; role: string };
};

/** Clear the previous account's cached and in-flight data before replacing credentials. */
export async function replaceAuthSession(
  client: QueryClient,
  storage: Storage,
  session: AuthSession | null,
) {
  await client.cancelQueries();
  client.clear();
  for (const key of AUTH_KEYS) storage.removeItem(key);
  if (session) {
    storage.setItem("axeform_user_name", session.user.name);
    storage.setItem("axeform_user_email", session.user.email);
    storage.setItem("axeform_user_avatar", session.user.avatar || "⚓");
    storage.setItem("axeform_user_role", session.user.role);
    // Write the token last so other tabs observe a complete session.
    storage.setItem("axeform_auth_token", session.token);
  }
}
