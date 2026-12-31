import express from "express";
import cors from "cors";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { deleteUser, getUser } from "supertokens-node";
import { createAppRouter } from "../../shared/router.js";
import {
	exportArchiveName,
	exportFormatSchema,
	exportScopeSchema,
} from "../../shared/export.js";
import { createContext } from "./trpc.js";
import { buildExportArchive } from "./export.js";
import { deleteUserDataDir, serverFsStore } from "./fsStore.js";
import {
	authErrorHandler,
	authMiddleware,
	findUserIdByUsername,
	initAuth,
} from "./auth.js";
import {
	generateRecoveryCodes,
	redeemRecoveryCode,
	verifyRecoveryCode,
} from "./userStore.js";
import Session from "supertokens-node/recipe/session";
import EmailPassword from "supertokens-node/recipe/emailpassword";
import { usernameError } from "../../shared/validation.js";

const appRouter = createAppRouter({ storage: serverFsStore });

// Origins of the Capacitor WebViews that host the native apps. They are always
// allowed because the app lets the user point it at any server, and the server
// cannot know which instance the app will choose.
const NATIVE_APP_ORIGINS = [
	"https://localhost",
	"http://localhost",
	"capacitor://localhost",
];

// The website domain, the built-in native app origins, and any extra origins in
// CORS_ORIGINS may call the API from a browser. Extra origins add to the list
// instead of replacing the website domain.
function getAllowedOrigins(): string[] {
	const origins = new Set<string>(NATIVE_APP_ORIGINS);
	const websiteDomain = process.env.SUPERTOKENS_WEBSITE_DOMAIN?.trim();
	if (websiteDomain) origins.add(websiteDomain.replace(/\/+$/, ""));
	for (const origin of (process.env.CORS_ORIGINS ?? "").split(",")) {
		const trimmed = origin.trim().replace(/\/+$/, "");
		if (trimmed) origins.add(trimmed);
	}
	return [...origins];
}

export function createApp(): express.Express {
	initAuth();

	const app = express();
	app.disable("x-powered-by");

	// In production only the allowed origins may call the API from a browser.
	// Development keeps the permissive default so the Vite host and local tools
	// work without extra configuration.
	const allowedOrigins = getAllowedOrigins();
	// Reject disallowed browser origins outright in production. Requests without
	// an Origin header (server-to-server, health checks) pass through.
	if (process.env.NODE_ENV === "production") {
		app.use((req, res, next) => {
			const origin = req.headers.origin;
			if (origin && !allowedOrigins.includes(origin)) {
				res.status(403).json({ error: "Origin not allowed" });
				return;
			}
			next();
		});
	}
	// credentials: true matches the SuperTokens web-js SDK, whose fetch
	// interceptor always sends credentials and thus needs the preflight header.
	app.use(
		cors({
			origin: process.env.NODE_ENV === "production" ? allowedOrigins : true,
			credentials: true,
		}),
	);

	// Registers the SuperTokens /auth/* API routes (signin, signup, refresh, …).
	app.use(authMiddleware());

	// Issues a fresh set of recovery codes for the signed-in user. Plain codes
	// are returned once; only salted hashes are persisted. Outside /auth because
	// the recipe has no route for custom APIs (see EmailPassword.getAPIsHandled).
	app.post("/recovery/codes", async (req, res) => {
		let session:
			import("supertokens-node/recipe/session").SessionContainer | undefined;
		try {
			session = await Session.getSession(req, res, {
				sessionRequired: true,
				checkDatabase: true,
			});
		} catch {
			res.status(401).json({ error: "Authentication required" });
			return;
		}
		const codes = await generateRecoveryCodes(session!.getUserId());
		res.json({ codes });
	});

	// Logged-out password reset for accounts that have recovery codes: verify
	// the code, change the password, consume the code, and end all sessions.
	app.post(
		"/recovery/change-password",
		express.json({ limit: "2mb" }),
		async (req, res) => {
			const { username, code, newPassword } = (req.body ?? {}) as {
				username?: unknown;
				code?: unknown;
				newPassword?: unknown;
			};
			if (
				typeof username !== "string" ||
				typeof code !== "string" ||
				typeof newPassword !== "string"
			) {
				res.status(400).json({
					error: "username, code and newPassword are required",
				});
				return;
			}
			const normalizedUsername = username.trim().toLowerCase();
			if (usernameError(normalizedUsername)) {
				res.status(400).json({ error: "Invalid username." });
				return;
			}

			// Unknown usernames and wrong codes get the same response so this endpoint
			// cannot be used to enumerate accounts.
			const userId = await findUserIdByUsername(normalizedUsername);
			if (userId === undefined) {
				res.status(401).json({ error: "Invalid recovery code or username." });
				return;
			}
			if (!(await verifyRecoveryCode(userId, code))) {
				res.status(401).json({ error: "Invalid recovery code or username." });
				return;
			}

			const fullUser = await getUser(userId);
			const loginMethod = fullUser?.loginMethods.find(
				(loginMethod) => loginMethod.recipeId === "emailpassword",
			);
			if (!loginMethod) {
				res.status(401).json({ error: "Invalid recovery code or username." });
				return;
			}

			const result = await EmailPassword.updateEmailOrPassword({
				recipeUserId: loginMethod.recipeUserId,
				password: newPassword,
				tenantIdForPasswordPolicy: "public",
			});
			if (result.status !== "OK") {
				// The code is not consumed so a typo (e.g. weak password) is retryable.
				if (result.status === "PASSWORD_POLICY_VIOLATED_ERROR") {
					res.status(400).json({ error: result.failureReason });
					return;
				}
				res.status(400).json({ error: "Could not update the password." });
				return;
			}

			await redeemRecoveryCode(userId, code);
			// The password is a shared secret; end every existing session so a
			// stolen-code attacker cannot also replay an old session.
			await Session.revokeAllSessionsForUser(userId);
			res.json({ ok: true });
		},
	);

	// Cap the tRPC body at 2 MB and accept JSON only, matching the nginx limit.
	const trpcJsonBody = express.json({ limit: "2mb" });
	app.use("/trpc", (req, res, next) => {
		if (req.method === "GET" || req.method === "HEAD") {
			next();
			return;
		}
		if (!req.is("application/json")) {
			req.resume();
			res.status(415).json({ error: "Content-Type must be application/json." });
			return;
		}
		trpcJsonBody(req, res, next);
	});

	app.use(
		"/trpc",
		createExpressMiddleware({
			router: appRouter,
			createContext,
			// The client sends every procedure as POST so large inputs (the device
			// sync manifest) stay out of the request line. tRPC rejects a POST to a
			// query procedure unless method override is allowed.
			allowMethodOverride: true,
		}),
	);

	// Hands the signed-in user their data as a zip attachment, either in full or
	// as the metadata subset of journal and form configurations. Lives outside
	// the tRPC router because the response is a file rather than a JSON
	// envelope, which is what a browser needs in order to save it.
	app.get("/export", async (req, res) => {
		let session:
			import("supertokens-node/recipe/session").SessionContainer | undefined;
		try {
			session = await Session.getSession(req, res, {
				sessionRequired: true,
				checkDatabase: true,
			});
		} catch {
			res.status(401).json({ error: "Authentication required" });
			return;
		}
		const format = exportFormatSchema.safeParse(req.query.format);
		if (!format.success) {
			res.status(400).json({ error: "Unsupported export format." });
			return;
		}
		const scope = exportScopeSchema.safeParse(req.query.scope);
		if (!scope.success) {
			res.status(400).json({ error: "Unsupported export scope." });
			return;
		}
		let archive: Buffer;
		try {
			archive = await buildExportArchive(
				serverFsStore,
				session!.getUserId(),
				format.data,
				scope.data,
			);
		} catch (error) {
			console.error("[export] Could not build the archive:", error);
			res.status(500).json({ error: "Could not build the export." });
			return;
		}
		res.setHeader("Content-Type", "application/zip");
		res.setHeader(
			"Content-Disposition",
			`attachment; filename="${exportArchiveName(new Date(), scope.data)}"`,
		);
		res.setHeader("Content-Length", String(archive.byteLength));
		res.end(archive);
	});

	// Permanently deletes the signed-in user: the SuperTokens account (sessions,
	// credentials, metadata, recovery codes) and every journal file they own.
	// Exposed for the debug-mode "reset" in the app; the account is not gone
	// from devices that hold a stale offline record until they sign out.
	app.post("/account/delete", async (req, res) => {
		let session:
			import("supertokens-node/recipe/session").SessionContainer | undefined;
		try {
			session = await Session.getSession(req, res, {
				sessionRequired: true,
				checkDatabase: true,
			});
		} catch {
			res.status(401).json({ error: "Authentication required" });
			return;
		}
		const userId = session!.getUserId();
		try {
			await deleteUser(userId);
		} catch (error) {
			console.error("[auth] Could not delete user:", error);
			res.status(500).json({ error: "Could not delete the account." });
			return;
		}
		try {
			await deleteUserDataDir(userId);
		} catch (error) {
			// The account is already gone; orphaned files are a disk hygiene issue.
			console.warn("[auth] Could not remove data dir:", error);
		}
		res.json({ ok: true });
	});

	app.get("/health", (_req, res) => {
		res.json({ status: "ok" });
	});

	// express.json marks oversized bodies with this type and status.
	app.use(
		(
			err: { type?: string; status?: number },
			_req: express.Request,
			res: express.Response,
			next: express.NextFunction,
		) => {
			if (err?.type === "entity.too.large" || err?.status === 413) {
				res.status(413).json({ error: "Request body too large." });
				return;
			}
			next(err);
		},
	);

	// Converts SuperTokens session errors into proper 401 responses.
	app.use(authErrorHandler());

	return app;
}
