import supertokens, {
	getUser as getSuperTokensUser,
	listUsersByAccountInfo,
} from "supertokens-node";
import {
	middleware as authMiddleware,
	errorHandler as authErrorHandler,
} from "supertokens-node/framework/express";
import Session from "supertokens-node/recipe/session";
import EmailPassword from "supertokens-node/recipe/emailpassword";
import UserMetadata from "supertokens-node/recipe/usermetadata";
import type { AuthenticatedUser } from "../../shared/trpc.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { getAccount, setAccount } from "./userStore.js";
import { isEmailResetConfigured, sendPasswordResetEmail } from "./email.js";

const connectionURI =
	process.env.SUPERTOKENS_CONNECTION_URI ?? "http://localhost:3567";
const apiDomain = process.env.SUPERTOKENS_API_DOMAIN ?? "http://localhost:3000";
const websiteDomain =
	process.env.SUPERTOKENS_WEBSITE_DOMAIN ?? "http://localhost:5173";
const apiBasePath = process.env.SUPERTOKENS_API_BASE_PATH ?? "/auth";
const websiteBasePath = process.env.SUPERTOKENS_WEBSITE_BASE_PATH ?? "/";

// Usernames are stored in SuperTokens' "email" field, so they share its
// constraints: trimmed, lowercased, and 3–32 chars of letters/numbers/._-.
const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The number of configured form fields is validated against what the client
// sends, so the optional email field must be declared for sign-up to accept it.
const ACTUAL_EMAIL_FIELD = "actualEmail";

let initialized = false;

// Moves the reset token out of the query string and into the hash route:
// browsers never send the fragment to the server, so access logs and Referer
// headers stay free of the token.
function resetLinkWithFragment(passwordResetLink: string): string {
	const url = new URL(passwordResetLink);
	const basePath = url.pathname.replace(/\/reset-password$/, "/");
	return `${url.origin}${basePath}#/reset-password${url.search}`;
}

// supertokens.init is a global singleton; only run it once per process.
export function initAuth(): void {
	if (initialized) {
		return;
	}
	initialized = true;

	if (!isEmailResetConfigured()) {
		console.warn(
			"[auth] Email reset is off: set RESEND_API_KEY and EMAIL_FROM to send reset emails.",
		);
	}

	supertokens.init({
		framework: "express",
		supertokens: {
			connectionURI,
			apiKey: process.env.SUPERTOKENS_API_KEY || undefined,
		},
		appInfo: {
			appName: "MemoNest",
			apiDomain,
			apiBasePath,
			websiteDomain,
			websiteBasePath,
		},
		recipeList: [
			EmailPassword.init({
				signUpFeature: {
					formFields: [
						{
							// The "email" field carries the username. The validator must be
							// lenient because it is also reused for sign-in and reset-token
							// requests. Username rules are enforced strictly in the
							// signUpPOST override below.
							id: "email",
							validate: async (value) => {
								if (typeof value !== "string" || value.trim().length === 0) {
									return "Please enter a username.";
								}
								if (value.length > 254) {
									return "That value is too long.";
								}
								return undefined;
							},
						},
						{
							id: ACTUAL_EMAIL_FIELD,
							optional: true,
							validate: async (value) => {
								if (typeof value !== "string" || value.trim().length === 0) {
									return undefined;
								}
								if (!EMAIL_PATTERN.test(value.trim())) {
									return "Please enter a valid email address.";
								}
								// No uniqueness check: the email is not a sign-in identifier
								// (only usernames are), and UserMetadata is not searchable.
								return undefined;
							},
						},
					],
				},
				// SuperTokens addresses reset mail to the username; the real address
				// lives in our account metadata. Without email settings the link is
				// printed only in development so local testing still works.
				emailDelivery: {
					service: {
						sendEmail: async (input) => {
							if (input.type !== "PASSWORD_RESET") {
								return;
							}
							const account = await getAccount(input.user.id);
							if (account?.email === undefined) {
								return;
							}
							const resetLink = resetLinkWithFragment(input.passwordResetLink);
							if (!isEmailResetConfigured()) {
								if (process.env.NODE_ENV !== "production") {
									console.log(
										`[auth] Password reset link for ${account.email}:\n${resetLink}\n`,
									);
								}
								return;
							}
							try {
								await sendPasswordResetEmail(account.email, resetLink);
							} catch (error) {
								console.error(
									"[auth] Password reset email failed",
									error instanceof Error ? error.name : "unknown",
								);
							}
						},
					},
				},
				override: {
					apis: (originalImplementation) => ({
						...originalImplementation,
						signUpPOST: async (input) => {
							const emailField = input.formFields.find(
								(field) => field.id === "email",
							);
							const username =
								typeof emailField?.value === "string"
									? emailField.value.trim().toLowerCase()
									: "";
							if (!USERNAME_PATTERN.test(username)) {
								throw new EmailPassword.Error({
									type: EmailPassword.Error.FIELD_ERROR,
									payload: [
										{
											id: "email",
											error:
												"Username must be 3–32 characters and can only contain letters, numbers, dots, underscores, or dashes.",
										},
									],
									message: "Error in input formFields",
								});
							}
							const actualEmailField = input.formFields.find(
								(field) => field.id === ACTUAL_EMAIL_FIELD,
							);
							const actualEmail =
								typeof actualEmailField?.value === "string" &&
								actualEmailField.value.trim().length > 0
									? actualEmailField.value.trim().toLowerCase()
									: undefined;

							const result = await originalImplementation.signUpPOST!(input);
							if (result.status === "OK") {
								await setAccount(result.user.id, {
									username,
									email: actualEmail,
								});
							}
							return result;
						},
						generatePasswordResetTokenPOST: async (input) => {
							// Sign-in and password reset are username-only. The identifier
							// is already the recipe's "email" field (the username), so we
							// only intercept to deny accounts that have no recovery path.
							const emailField = input.formFields.find(
								(field) => field.id === "email",
							);
							const identifier =
								typeof emailField?.value === "string"
									? emailField.value.trim().toLowerCase()
									: "";
							if (identifier.length === 0) {
								return originalImplementation.generatePasswordResetTokenPOST!(
									input,
								);
							}

							const userId = await findUserIdByUsername(identifier);
							// To avoid leaking which accounts exist, an unknown username
							// falls through to the default flow, which returns OK silently.
							if (userId === undefined) {
								return originalImplementation.generatePasswordResetTokenPOST!(
									input,
								);
							}

							const account = await getAccount(userId);
							// Accounts created without an email have to use recovery codes.
							// They get the same OK response as every other username so the
							// endpoint cannot be used to learn which accounts have email.
							if (account?.email === undefined) {
								return { status: "OK" };
							}

							return originalImplementation.generatePasswordResetTokenPOST!(
								input,
							);
						},
						passwordResetPOST: async (input) => {
							const result =
								await originalImplementation.passwordResetPOST!(input);
							// A reset password must end other sessions at once.
							if (result.status === "OK") {
								await Session.revokeAllSessionsForUser(result.user.id);
							}
							return result;
						},
					}),
				},
			}),
			UserMetadata.init(),
			Session.init(),
		],
	});
}

// Resolves a username to the SuperTokens user id stored in the recipe's "email"
// field. Used by the reset flow and the recovery-code endpoints.
export async function findUserIdByUsername(
	username: string,
): Promise<string | undefined> {
	const users = await listUsersByAccountInfo("public", {
		email: username.trim().toLowerCase(),
	});
	const loginMethod = users
		.flatMap((user) => user.loginMethods)
		.find((loginMethod) => loginMethod.recipeId === "emailpassword");
	return loginMethod?.recipeUserId.getAsString();
}

// Resolves the request's SuperTokens session (if any) into the Minimal user
// shape the tRPC context carries. Returns null when there is no valid session.
export async function resolveSession(
	req: IncomingMessage,
	res: ServerResponse,
): Promise<AuthenticatedUser | null> {
	let session:
		import("supertokens-node/recipe/session").SessionContainer | undefined;
	try {
		session = await Session.getSession(req, res, {
			sessionRequired: false,
			checkDatabase: true,
		});
	} catch {
		return null;
	}
	if (!session) {
		return null;
	}

	const userId = session.getUserId();
	const user: AuthenticatedUser = { sub: userId };

	try {
		const fullUser = await getSuperTokensUser(userId);
		if (fullUser) {
			const method = fullUser.loginMethods.find(
				(loginMethod) => loginMethod.recipeId === "emailpassword",
			);
			user.username = method?.email;
			const account = await getAccount(userId);
			user.email = account?.email;
			// email_verified is only meaningful when the account has a real email.
			if (user.email) {
				user.email_verified = method?.verified;
			}
		}
	} catch {
		// The session is still useful without the User record; keep only sub.
	}

	return user;
}

// Ensures the seeded demo user exists in the core (used for local development
// and the e2e suite). Safe to call after initAuth.
export async function seedDemoUser(): Promise<string> {
	const username = (process.env.SUPERTOKENS_DEMO_USERNAME ?? "demo")
		.trim()
		.toLowerCase();
	const email = process.env.SUPERTOKENS_DEMO_EMAIL?.trim().toLowerCase();
	const password = process.env.SUPERTOKENS_DEMO_PASSWORD ?? "demopassword1";
	const existing = await listUsersByAccountInfo("public", { email: username });
	const existingUser = existing.find((user) =>
		user.loginMethods.some(
			(loginMethod) => loginMethod.recipeId === "emailpassword",
		),
	);
	if (existingUser) {
		const method = existingUser.loginMethods.find(
			(loginMethod) => loginMethod.recipeId === "emailpassword",
		);
		if (method) {
			const userId = method.recipeUserId.getAsString();
			await setAccount(userId, { username, email });
			return userId;
		}
		return existingUser.id;
	}
	const result = await EmailPassword.signUp("public", username, password);
	if (result.status !== "OK") {
		return "";
	}
	const userId = result.recipeUserId.getAsString();
	await setAccount(userId, { username, email });
	return userId;
}

export { authMiddleware, authErrorHandler };
