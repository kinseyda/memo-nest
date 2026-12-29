import type { Router } from "vue-router";
import { toast } from "vue-sonner";
import { errorMessage, isNetworkFailure } from "./errors";
import { isNative } from "./platform";
import { enterApp } from "./localApi";
import { useSessionStore } from "@/stores/session";

// Shared steps for every screen that signs in or signs up against a server.

// Formats a failed auth call for a toast. On native, a transport failure
// usually means the server field points at the wrong address, so point the user
// at it.
export function authFailureText(prefix: string, error: unknown): string {
	const message = errorMessage(error);
	const hint =
		isNative() && isNetworkFailure(error)
			? " (check the server address above)"
			: "";
	return `${prefix}: ${message}${hint}`;
}

// Records the server session as this device's account, unlocks the on-device
// journal store, and lands on the entries list. Call this after any local
// account has already been attached to the server account.
export async function enterServerAccount(
	router: Router,
	username: string,
	options: { linked?: boolean } = {},
): Promise<void> {
	const sessionStore = useSessionStore();
	sessionStore.consumeServerSignIn();
	if (options.linked) toast.success("Linked to your server account.");
	sessionStore.noteSignedIn();
	await enterApp(router, username);
}
