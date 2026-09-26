import { Capacitor } from "@capacitor/core";
import Session from "supertokens-web-js/recipe/session";
import type { Router } from "vue-router";
import { createAppRouter, type AppRouter } from "@shared/router";
import type { AuthenticatedUser } from "@shared/trpc";
import type { TrpcClient } from "./trpc";
import { useConnectivityStore } from "@/stores/connectivity";
import { deviceStore } from "./capacitorStore";

// True when running inside the Capacitor shell (Android/iOS). The plain web
// build is a thin client with no local journal store, so every read/write goes
// to the server; native builds run the whole router in-process against the
// device's JSON-file store and sync with the server in the background.

export function isNative(): boolean {
	return Capacitor.isNativePlatform();
}

// One router instance, created once; the client (caller) it exposes is swapped
// as the session layer identifies which offline account owns the device store.
const localRouter = createAppRouter({ storage: deviceStore });

type LocalCaller = ReturnType<AppRouter["createCaller"]>;

let activeUserId: string | null = null;
let activeCaller: LocalCaller | null = null;

/** Points the local caller at a user. Pass null after sign-out to detach it. */
export function setLocalUser(user: AuthenticatedUser | null): void {
	if (user === null) {
		activeUserId = null;
		activeCaller = null;
		return;
	}
	activeUserId = user.sub;
	activeCaller = localRouter.createCaller({ user });
}

/** The in-process caller; throws when no local user is active (locked device). */
export function getLocalApi(): LocalCaller {
	if (!activeCaller) throw new Error("Local store is not unlocked");
	return activeCaller;
}

// tRPC v11's in-process caller is invoked directly (caller.listJournals()),
// whereas the repository talks to a client (client.listJournals.query()).
// Native builds get a thin proxy that maps the client-style call onto the
// caller, so one code path works for both the on-device router and the remote
// server.
function clientLikeCaller(caller: LocalCaller): TrpcClient {
	const resolve = (
		segments: string[],
	): ((input?: unknown) => Promise<unknown>) => {
		let node: unknown = caller;
		for (const segment of segments) {
			node = (node as Record<string, unknown>)[segment];
		}
		return node as (input?: unknown) => Promise<unknown>;
	};
	const proxyFor = (segments: string[]): unknown =>
		new Proxy(Object.create(null), {
			get(_target, rawProp) {
				const prop = String(rawProp);
				if (prop === "then") return undefined;
				if (prop === "query" || prop === "mutate") {
					return (input?: unknown) => resolve(segments)(input);
				}
				return proxyFor([...segments, prop]);
			},
		});
	return proxyFor([]) as TrpcClient;
}

/** The in-process caller shaped like a tRPC client, for the shared repository. */
export function getLocalClient(): TrpcClient {
	return clientLikeCaller(getLocalApi());
}

/**
 * Points the local caller at whoever is signed in, so the device journal store
 * is usable the instant the first view mounts. Only native builds have a local
 * store; the web client ignores this. Safe while signed out — it stays a no-op
 * until a live session exists (App.vue unlocks again once the profile loads).
 */
export async function unlockLocalStore(): Promise<void> {
	if (!isNative()) return;
	try {
		setLocalUser({ sub: await Session.getUserId() });
	} catch {
		// No session info yet; treat as locked and move on.
	}
}

/** The userId scope the device store is rooted under. */
export function getLocalUserId(): string {
	if (!activeUserId) throw new Error("Local store is not unlocked");
	return activeUserId;
}

/**
 * Migrates a device-local account's journal store into the server account a
 * sign-in just authenticated against: every envelope is copied under the server
 * user id with its revision preserved (so last-write-wins behaves identically),
 * then the local copies are removed and the active caller is retargeted. Sync
 * takes over from there; safe to call once, at attach time only.
 */
export async function adoptLocalData(
	serverUser: AuthenticatedUser,
): Promise<void> {
	if (activeUserId === null) return;
	const manifest = await deviceStore.scan(activeUserId);
	for (const path of Object.keys(manifest)) {
		const envelope = await deviceStore.get(activeUserId, path);
		if (!envelope) continue;
		await deviceStore.applyRemote(serverUser.sub, path, envelope);
	}
	for (const path of Object.keys(manifest)) {
		await deviceStore.deletePhysical(activeUserId, path);
	}
	setLocalUser(serverUser);
}

// Shared post-auth step for the sign-in and sign-up screens: unlock the
// on-device journal store before the router leaves the public shell (or the
// first view hits a locked store), then land on the entries list. The auth
// calls just reached the server, so if the link was classed offline it is
// online again — otherwise the router guard would skip the session probe and
// drop the user back on the login screen.
export async function enterApp(router: Router): Promise<void> {
	const connectivity = useConnectivityStore();
	connectivity.markOnline();
	await unlockLocalStore();
	await router.push({ name: "entries" });
}
