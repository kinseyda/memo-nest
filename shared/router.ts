import { z } from "zod";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  router,
  publicProcedure,
  protectedProcedure,
  AuthenticatedUser,
} from "./trpc.js";

export interface MePayload {
  id: string;
  username: string | null;
  email: string | null;
  fullName: string | null;
  realmRoles: string[];
  issuer: string | null;
  sessionExpiresAt: string | null;
  claims: AuthenticatedUser;
}


export const appRouter = router({
  greeting: publicProcedure
    .input(z.object({ name: z.string().optional() }).optional())
    .query(({ input }) => {
      return { message: `Hello ${input?.name ?? "world"}` };
    }),

  me: protectedProcedure.query(({ ctx }): MePayload => {
    const user = ctx.user;
    return {
      id: user.sub,
      username: user.preferred_username ?? null,
      email: user.email ?? null,
      fullName: user.name ?? null,
      realmRoles: user.realm_access?.roles ?? [],
      issuer: user.iss ?? null,
      sessionExpiresAt:
        typeof user.exp === "number"
          ? new Date(user.exp * 1000).toISOString()
          : null,
      claims: user,
    };
  }),

  storeJson: protectedProcedure
    .input(
      z.object({
        fileName: z.string().min(1),
        data: z.any(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const dataDir = process.env.DATA_DIR ?? "data";
      const userDir = join(dataDir, ctx.user.sub);
      await mkdir(userDir, { recursive: true });
      const filePath = join(userDir, `${input.fileName}.json`);
      await writeFile(filePath, JSON.stringify(input.data, null, 2));
      return { path: filePath };
    }),
});

export type AppRouter = typeof appRouter;
