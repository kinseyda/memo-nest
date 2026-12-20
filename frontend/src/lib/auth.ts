import SuperTokens from "supertokens-web-js";
import Session from "supertokens-web-js/recipe/session";
import EmailPassword from "supertokens-web-js/recipe/emailpassword";
import { errorMessage } from "./errors";
import { isNative } from "./platform";

// Web builds call the instance that served the page; its nginx forwards the
// API paths to the backend. The Vite dev server does not proxy, so local dev
// keeps the explicit URL. Native builds allow the user to choose an external
// server from the login screen; main.ts applies the saved value here before
// SuperTokens initialises, so auth and the tRPC API agree on one host for the
// whole session.
function initialBackendUrl(): string {
	if (!isNative() && import.meta.env.PROD) return window.location.origin;
	return import.meta.env.VITE_BACKEND_URL ?? "http://localhost:3000";
}

let backendUrl = initialBackendUrl();
export function getBackendUrl(): string {
	return backendUrl;
}

/** Reroutes all API traffic; meaningful before initAuth() runs in main.ts. */
export function setBackendUrl(url: string): void {
	backendUrl = url;
}

let onSessionExpiredCallback: (() => void) | undefined;

let initialized = false;

// Reset links put the token in the hash route (#/reset-password?token=...), so
// it never reaches server logs or Referer headers.
function resetLinkParams(): URLSearchParams {
	const [, query = ""] = window.location.hash.split("?");
	return new URLSearchParams(query);
}

// SuperTokens is a process-wide singleton; init exactly once, even if several
// modules (main.ts bootstrap, App.vue) call this. Init is synchronous in this
// SDK, so returning void is safe for callers that `await` it.
export function initAuth(): void {
	if (initialized) return;
	initialized = true;
	SuperTokens.init({
		appInfo: {
			appName: "MemoNest",
			apiDomain: getBackendUrl(),
			apiBasePath: "/auth",
		},
		recipeList: [
			EmailPassword.init({
				override: {
					functions: (originalImplementation) => ({
						...originalImplementation,
						getResetPasswordTokenFromURL: () =>
							resetLinkParams().get("token") ?? "",
						getTenantIdFromURL: () =>
							resetLinkParams().get("tenantId") ?? undefined,
					}),
				},
			}),
			Session.init({
				// Bearer-header sessions (matching the tRPC backend); the SDK attaches
				// the Authorization header itself and refreshes the session on 401s.
				tokenTransferMethod: "header",
				onHandleEvent: (event) => {
					if (
						event.action === "UNAUTHORISED" &&
						event.sessionExpiredOrRevoked
					) {
						onSessionExpiredCallback?.();
					}
				},
			}),
		],
	});
}

// The session-expiry hook is wired from App.vue to avoid a router cycle.
export function onSessionExpired(handler: () => void): void {
	onSessionExpiredCallback = handler;
}

export async function doesSessionExist(): Promise<boolean> {
	return Session.doesSessionExist();
}

// An expired token makes doesSessionExist() refresh over the network, and that
// refresh has no timeout of its own. The router's session probe races it
// itself, but the sync engine gates every read behind it, so it gets the same
// network cap as the auth calls; a timeout reads as "no session" rather than
// stalling navigation or a read forever.
export async function doesSessionExistBounded(): Promise<boolean> {
	try {
		return await timeBound(Session.doesSessionExist());
	} catch {
		return false;
	}
}

// An unreachable backend (wrong host, firewall dropping packets) can leave the
// recipe fetches below open for the platform's full TCP connect timeout without
// settling or failing, so bound them the way trpc.ts and the session probe do.
// Without this a sign-in against a dead server would spin forever with no error
// toast.
const AUTH_NETWORK_TIMEOUT_MS = 10_000;

function timeBound<T>(promise: Promise<T>): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	return Promise.race([
		promise,
		new Promise<never>((_, reject) => {
			timer = setTimeout(
				() => reject(new Error("The server did not respond in time.")),
				AUTH_NETWORK_TIMEOUT_MS,
			);
		}),
	]).finally(() => clearTimeout(timer));
}

export async function signInUser(identifier: string, password: string) {
	return timeBound(
		EmailPassword.signIn({
			formFields: [
				{ id: "email", value: identifier },
				{ id: "password", value: password },
			],
		}),
	);
}

export async function signUpUser(input: {
	username: string;
	email?: string;
	inviteCode?: string;
	password: string;
}) {
	return timeBound(
		EmailPassword.signUp({
			formFields: [
				// The backend stores the username in the recipe's "email" field and keeps
				// the optional real email in "actualEmail" (our own registry).
				{ id: "email", value: input.username },
				{ id: "actualEmail", value: input.email ?? "" },
				// Checked by the backend when sign-up is invite-only.
				{ id: "inviteCode", value: input.inviteCode ?? "" },
				{ id: "password", value: input.password },
			],
		}),
	);
}

export async function sendResetPasswordEmail(identifier: string) {
	return timeBound(
		EmailPassword.sendPasswordResetEmail({
			formFields: [{ id: "email", value: identifier }],
		}),
	);
}

export async function submitNewPassword(newPassword: string) {
	return timeBound(
		EmailPassword.submitNewPassword({
			formFields: [{ id: "password", value: newPassword }],
		}),
	);
}

// The recovery endpoints live outside /auth, so the web-js fetch interceptor
// does not attach the access token; it is sent explicitly. These raw fetches
// get the same guard: abort the request on timeout instead of letting it hang.
export async function fetchWithTimeout(
	input: Parameters<typeof fetch>[0],
	init?: RequestInit,
): Promise<Response> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), AUTH_NETWORK_TIMEOUT_MS);
	try {
		return await fetch(input, { ...init, signal: controller.signal });
	} catch (error) {
		if (controller.signal.aborted) {
			throw new Error("The server did not respond in time.");
		}
		throw error;
	} finally {
		clearTimeout(timer);
	}
}

async function authorizedPost(path: string, body: unknown): Promise<Response> {
	const accessToken = await Session.getAccessToken();
	return fetchWithTimeout(`${getBackendUrl()}${path}`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Authorization: `Bearer ${accessToken}`,
		},
		body: JSON.stringify(body),
	});
}

// Generates a fresh set of recovery codes for the signed-in user. The codes are
// returned once and only their salted hashes are stored server-side.
export async function getRecoveryCodes(): Promise<string[]> {
	const res = await authorizedPost("/recovery/codes", {});
	if (!res.ok) {
		const detail = (await res.json().catch(() => null)) as {
			error?: string;
		} | null;
		throw new Error(detail?.error ?? "Could not generate recovery codes.");
	}
	const data = (await res.json()) as { codes: string[] };
	return data.codes;
}

export type RedeemRecoveryCodeResult =
	{ ok: true } | { ok: false; error: string };

// Permanently deletes the signed-in user's account on the server (credentials,
// metadata, and their journal data). Used by the debug-mode reset; afterwards
// the session tokens are orphaned, so the caller clears local state too.
export async function deleteServerAccount(): Promise<void> {
	const res = await fetchWithTimeout(`${getBackendUrl()}/account/delete`, {
		method: "POST",
		headers: { Authorization: `Bearer ${await Session.getAccessToken()}` },
	});
	if (!res.ok) {
		const detail = (await res.json().catch(() => null)) as {
			error?: string;
		} | null;
		throw new Error(detail?.error ?? "Could not delete the account.");
	}
}

export async function redeemRecoveryCode(input: {
	username: string;
	code: string;
	newPassword: string;
}): Promise<RedeemRecoveryCodeResult> {
	try {
		const res = await fetchWithTimeout(
			`${getBackendUrl()}/recovery/change-password`,
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(input),
			},
		);
		if (res.ok) {
			return { ok: true };
		}
		const detail = (await res.json().catch(() => null)) as {
			error?: string;
		} | null;
		return {
			ok: false,
			error: detail?.error ?? "The recovery code could not be used.",
		};
	} catch (error) {
		return {
			ok: false,
			error: errorMessage(error),
		};
	}
}

export async function signOutUser(): Promise<void> {
	await Session.signOut();
}

export type SignInResult = Awaited<ReturnType<typeof signInUser>>;
export type SignUpResult = Awaited<ReturnType<typeof signUpUser>>;
export type SendResetEmailResult = Awaited<
	ReturnType<typeof sendResetPasswordEmail>
>;
export type SubmitNewPasswordResult = Awaited<
	ReturnType<typeof submitNewPassword>
>;

// FIELD_ERROR responses carry one error per form field; join them into a
// single string for the toast.
function fieldErrors(formFields: { id: string; error: string }[]): string {
	return formFields.map((field) => field.error).join(" ");
}

export function signInErrorText(result: SignInResult): string {
	if (result.status === "WRONG_CREDENTIALS_ERROR") {
		return "Wrong email or password.";
	}
	if (result.status === "SIGN_IN_NOT_ALLOWED") {
		return `Sign-in is not allowed: ${result.reason}`;
	}
	if (result.status === "FIELD_ERROR") {
		return fieldErrors(result.formFields);
	}
	return "Sign-in failed. Please try again.";
}

export function signUpErrorText(result: SignUpResult): string {
	if (result.status === "SIGN_UP_NOT_ALLOWED") {
		return `Sign-up is not allowed: ${result.reason}`;
	}
	if (result.status === "FIELD_ERROR") {
		return fieldErrors(result.formFields);
	}
	return "Sign-up failed. Please try again.";
}

export function resetEmailErrorText(result: SendResetEmailResult): string {
	if (result.status === "FIELD_ERROR") {
		return fieldErrors(result.formFields);
	}
	return "Could not send the reset email. Please try again.";
}

export function newPasswordErrorText(result: SubmitNewPasswordResult): string {
	if (result.status === "RESET_PASSWORD_INVALID_TOKEN_ERROR") {
		return "This reset link is invalid or has expired.";
	}
	if (result.status === "FIELD_ERROR") {
		return fieldErrors(result.formFields);
	}
	return "Could not reset the password. Please try again.";
}
