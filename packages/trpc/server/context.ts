import * as trpcExpress from "@trpc/server/adapters/express";
import type { IncomingHttpHeaders } from "node:http";

export interface Context {
  req: {
    headers: IncomingHttpHeaders;
    socket: { remoteAddress?: string };
  };
  token: string | null;
}

export async function createContext({
  req,
}: trpcExpress.CreateExpressContextOptions): Promise<Context> {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.substring(7) : null;

  return {
    req,
    token,
  };
}
