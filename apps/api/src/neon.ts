import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { serverRouter } from "@repo/trpc/server";

const maxBytes = 4 * 1024 * 1024;

// Neon supplies a web Request. Keep the existing tRPC router, sessions and
// ownership checks shared with the local Express server.
export default {
  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/health") return Response.json({ healthy: true });
    if (!pathname.startsWith("/trpc/")) return new Response(null, { status: 404 });
    if (request.method !== "GET" && request.method !== "POST") {
      return new Response(null, { status: 405 });
    }
    if (Number(request.headers.get("content-length")) > maxBytes) {
      return new Response(null, { status: 413 });
    }
    const authorization = request.headers.get("authorization");
    const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
    const headers = Object.fromEntries(request.headers.entries());
    return fetchRequestHandler({
      endpoint: "/trpc",
      req: request,
      router: serverRouter,
      createContext: () => ({ req: { headers, socket: {} }, token }),
      responseMeta: () => ({
        headers: {
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        },
      }),
    });
  },
};
