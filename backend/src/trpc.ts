import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { verifyAccessToken } from "./auth.js";
import type { Context } from "../../shared/trpc.js";

export async function createContext({
  req,
}: CreateExpressContextOptions): Promise<Context> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return { user: null };
  }
  try {
    const user = await verifyAccessToken(header.slice("Bearer ".length));
    return { user };
  } catch {
    return { user: null };
  }
}
