import SuperTokens from "supertokens-web-js";
import Session from "supertokens-web-js/recipe/session";
import EmailPassword from "supertokens-web-js/recipe/emailpassword";

let backendUrl = import.meta.env.VITE_BACKEND_URL ?? "http://localhost:3000";

// The backend the app talks to. Web builds fix this at build time — the page
// always talks to the same instance that served it. Native builds let the user
// choose an external/backup instance from the login screen; main.ts applies the
// saved value here before SuperTokens initialises, so auth and the tRPC API
// agree on one host for the whole session.
export function getBackendUrl(): string {
  return backendUrl;
}

/** Reroutes all API traffic; meaningful before initAuth() runs in main.ts. */
export function setBackendUrl(url: string): void {
  backendUrl = url;
}

let onSessionExpiredCallback: (() => void) | undefined;

let initialized = false;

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
      EmailPassword.init(),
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

export async function signInUser(identifier: string, password: string) {
  return EmailPassword.signIn({
    formFields: [
      { id: "email", value: identifier },
      { id: "password", value: password },
    ],
  });
}

export async function signUpUser(input: {
  username: string;
  email?: string;
  password: string;
}) {
  return EmailPassword.signUp({
    formFields: [
      // The backend stores the username in the recipe's "email" field and keeps
      // the optional real email in "actualEmail" (our own registry).
      { id: "email", value: input.username },
      { id: "actualEmail", value: input.email ?? "" },
      { id: "password", value: input.password },
    ],
  });
}

export async function sendResetPasswordEmail(identifier: string) {
  return EmailPassword.sendPasswordResetEmail({
    formFields: [{ id: "email", value: identifier }],
  });
}

export async function submitNewPassword(newPassword: string) {
  return EmailPassword.submitNewPassword({
    formFields: [{ id: "password", value: newPassword }],
  });
}

// The recovery endpoints live outside /auth, so the web-js fetch interceptor
// does not attach the access token; it is sent explicitly.
async function authorizedPost(path: string, body: unknown): Promise<Response> {
  const accessToken = await Session.getAccessToken();
  return fetch(`${getBackendUrl()}${path}`, {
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
    const detail = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(detail?.error ?? "Could not generate recovery codes.");
  }
  const data = (await res.json()) as { codes: string[] };
  return data.codes;
}

export type RedeemRecoveryCodeResult =
  | { ok: true }
  | { ok: false; error: string };

export async function redeemRecoveryCode(input: {
  username: string;
  code: string;
  newPassword: string;
}): Promise<RedeemRecoveryCodeResult> {
  try {
    const res = await fetch(`${getBackendUrl()}/recovery/change-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (res.ok) {
      return { ok: true };
    }
    const detail = (await res.json().catch(() => null)) as { error?: string } | null;
    return { ok: false, error: detail?.error ?? "The recovery code could not be used." };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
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

export function signInErrorText(result: SignInResult): string {
  if (result.status === "WRONG_CREDENTIALS_ERROR") {
    return "Wrong email or password.";
  }
  if (result.status === "SIGN_IN_NOT_ALLOWED") {
    return `Sign-in is not allowed: ${result.reason}`;
  }
  if (result.status === "FIELD_ERROR") {
    return result.formFields.map((field) => field.error).join(" ");
  }
  return "Sign-in failed. Please try again.";
}

export function signUpErrorText(result: SignUpResult): string {
  if (result.status === "SIGN_UP_NOT_ALLOWED") {
    return `Sign-up is not allowed: ${result.reason}`;
  }
  if (result.status === "FIELD_ERROR") {
    return result.formFields.map((field) => field.error).join(" ");
  }
  return "Sign-up failed. Please try again.";
}

export function resetEmailErrorText(result: SendResetEmailResult): string {
  if (result.status === "PASSWORD_RESET_NOT_ALLOWED") {
    return result.reason;
  }
  if (result.status === "FIELD_ERROR") {
    return result.formFields.map((field) => field.error).join(" ");
  }
  return "Could not send the reset email. Please try again.";
}

export function newPasswordErrorText(
  result: SubmitNewPasswordResult,
): string {
  if (result.status === "RESET_PASSWORD_INVALID_TOKEN_ERROR") {
    return "This reset link is invalid or has expired.";
  }
  if (result.status === "FIELD_ERROR") {
    return result.formFields.map((field) => field.error).join(" ");
  }
  return "Could not reset the password. Please try again.";
}