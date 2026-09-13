import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { resolveSession } from "./auth.js";
import type { Context } from "../../shared/trpc.js";

export async function createContext({
  req,
  res,
}: CreateExpressContextOptions): Promise<Context> {
  try {
    const user = await resolveSession(req, res);
    return { user };
  } catch {
    return { user: null };
  }
}
