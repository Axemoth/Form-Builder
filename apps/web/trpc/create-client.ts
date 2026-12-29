import { httpLink, httpBatchStreamLink } from "@repo/trpc/client";
import { env } from "~/env.js";
import { clearRejectedSession } from "~/lib/auth-session";
import { rememberWorkspaceReturn } from "~/lib/workspace-return";

function getBaseUrl() {
  if (typeof window !== "undefined") return "";
  if (process.env.AXEFORM_API_ORIGIN) return process.env.AXEFORM_API_ORIGIN;
  if (process.env.VERCEL === "1") return "https://axeform.axemoth.com";
  if (env.NEXT_PUBLIC_API_URL) return env.NEXT_PUBLIC_API_URL;
  return `http://localhost:${process.env.PORT ?? 3000}`;
}

interface CreateTRPCHttpBatchClientClientOpts {
  enableStreaming?: boolean;
}

export const createTRPCHttpBatchClientClient = (opts?: CreateTRPCHttpBatchClientClientOpts) => {
  const c = opts?.enableStreaming ? httpBatchStreamLink : httpLink;
  return c({
    url: `${getBaseUrl()}/trpc`,
    async fetch(url, options) {
      const headers = new Headers(options?.headers);
      const token = typeof window !== "undefined" && localStorage.getItem("axeform_auth_token");
      if (token) headers.set("Authorization", `Bearer ${token}`);
      const response = await fetch(url, {
        ...options,
        headers,
        credentials: "include",
      });
      // A public form password failure is unrelated to the creator's session.
      if (
        response.status === 401 &&
        token &&
        /^\/dashboard(?:\/|$)/.test(window.location.pathname) &&
        !/\/(?:form\.(?:getFormBySlug|submitFormResponse|verifyFormPassword)|ai\.interviewTurn)(?:\?|$)/.test(
          String(url),
        ) &&
        clearRejectedSession(localStorage, token)
      ) {
        rememberWorkspaceReturn();
        window.location.replace("/login?session=expired");
      }
      // A proxy failure can return plain text or HTML instead of a tRPC error.
      if (!response.ok && !response.headers.get("content-type")?.includes("json")) {
        throw new Error(
          `The website lost contact with the API (HTTP ${response.status}). The request may still have completed. Check your connection before retrying.`,
        );
      }
      return response;
    },
  });
};
