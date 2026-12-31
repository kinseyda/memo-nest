import Session from "supertokens-web-js/recipe/session";
import type { AuthenticatedUser } from "@shared/trpc";
import { getOfflineAccount } from "./offlineAuth";
import { adoptLocalData } from "./localApi";
import { syncEngine } from "./sync";
import { useSessionStore } from "@/stores/session";

/**
 * Adopts a device-local account (created entirely offline) into the server
 * account a sign-in just authenticated, so the device journal data migrates to
 * the server's sync scope. No-op when the current account is not local;
 * returns true only when a local account was actually linked.
 */
export async function attachLocalAccountToSession(): Promise<boolean> {
	const account = await getOfflineAccount();
	if (account?.kind !== "local") return false;
	const claims: AuthenticatedUser = { sub: await Session.getUserId() };
	const adopted = await adoptLocalData(claims);
	await useSessionStore().attachServer(claims);
	// Writes made while the account was local were never tracked as dirty, so the
	// adopted paths have to be queued explicitly once the account is a server one
	// or the next sync would only pull and never upload the journal.
	if (adopted.length > 0) await syncEngine.noteLocalChange(adopted);
	return true;
}
