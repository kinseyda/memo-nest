import { z } from "zod";
import { router, publicProcedure, protectedProcedure } from "./trpc.js";

export const appRouter = router({
  greeting: publicProcedure
    .input(z.object({ name: z.string().optional() }).optional())
    .query(({ input }) => {
      return { message: `Hello ${input?.name ?? "world"}` };
    }),

  me: protectedProcedure.query(({ ctx }) => {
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
});

export type AppRouter = typeof appRouter;
