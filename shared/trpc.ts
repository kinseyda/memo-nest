import { initTRPC, TRPCError } from "@trpc/server";
import type { AuthenticatedUser } from "./schemas.js";

export type { AuthenticatedUser };

export interface Context {
	user: AuthenticatedUser | null;
}

// allowOutsideOfServer lets the same router builder run inside the Capacitor
// webview, where tRPC's not-a-server guard would otherwise throw. The device
// calls this router in-process (no HTTP link), which is exactly the escape
// hatch tRPC provides for.
const t = initTRPC.context<Context>().create({ allowOutsideOfServer: true });

export const router = t.router;
export const publicProcedure = t.procedure;

// Exported so the OpenAPI spec generator can detect protected procedures by
// middlewares identity.
export const isAuthed = t.middleware(({ ctx, next }) => {
	if (!ctx.user) {
		throw new TRPCError({
			code: "UNAUTHORIZED",
			message: "Authentication required",
		});
	}
	return next({ ctx: { ...ctx, user: ctx.user } });
});

export const protectedProcedure = t.procedure.use(isAuthed);
