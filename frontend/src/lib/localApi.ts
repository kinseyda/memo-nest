import Session from "supertokens-web-js/recipe/session";
import type { Router } from "vue-router";
import type { createAppRouter, AppRouter } from "@shared/router";
import type { AuthenticatedUser } from "@shared/trpc";
import type { TrpcClient } from "./trpc";
import { useConnectivityStore } from "@/stores/connectivity";
import { deviceStore } from "./capacitorStore";
import { saveSignedInIdentity } from "./offlineAuth";
import { isNative } from "./platform";

export { isNative };

type LocalRouter = ReturnType<typeof createAppRouter>;
type LocalCaller = ReturnType<AppRouter["createCaller"]>;

// The on-device router is only ever used by native builds, and only once a
// session unlocks the device store. Loading it through a dynamic import keeps
// the server router, its resolvers and the Zod schemas behind them out of the
// bundle every build downloads and parses at startup. The module is cached, so
// repeat unlocks reuse the same router.
let routerPromise: Promise<LocalRouter> | null = null;

function loadLocalRouter(): Promise<LocalRouter> {
	routerPromise ??= import("@shared/router").then((shared) =>
		shared.createAppRouter({ storage: deviceStore }),
	);
	return routerPromise;
}

let activeUserId: string | null = null;
let activeCaller: LocalCaller | null = null;
// Set while an unlock is in flight, so a concurrent caller can await the very
// same caller instead of observing a half-attached store.
let callerPromise: Promise<LocalCaller> | null = null;

/** Points the local caller at a user. Pass null after sign-out to detach it. */
export async function setLocalUser(
	user: AuthenticatedUser | null,
): Promise<void> {
	if (user === null) {
		activeUserId = null;
		activeCaller = null;
		callerPromise = null;
		return;
	}
	activeUserId = user.sub;
	callerPromise = loadLocalRouter().then((router) =>
		router.createCaller({ user }),
	);
	activeCaller = await callerPromise;
}

/** The in-process caller; throws when no local user is active (locked device). */
export function getLocalApi(): LocalCaller {
	if (!activeCaller) throw new Error("Local store is not unlocked");
	return activeCaller;
}

/**
 * The in-process caller, waiting out an unlock that is still loading the
 * on-device router. Throws when no local user is active (locked device).
 */
export async function ensureLocalApi(): Promise<LocalCaller> {
	if (activeCaller) return activeCaller;
	if (callerPromise) return callerPromise;
	throw new Error("Local store is not unlocked");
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
		await setLocalUser({ sub: await Session.getUserId() });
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
	await setLocalUser(serverUser);
}

// Shared post-auth step for the sign-in and sign-up screens: record which
// account the session belongs to, unlock the on-device journal store before the
// router leaves the public shell (or the first view hits a locked store), then
// land on the entries list. The auth calls just reached the server, so if the
// link was classed offline it is online again — otherwise the router guard would
// skip the session probe and drop the user back on the login screen.
export async function enterApp(
	router: Router,
	username: string,
): Promise<void> {
	const connectivity = useConnectivityStore();
	connectivity.markOnline();
	await unlockLocalStore();
	// Written here rather than left to the profile fetch in App.loadMe, so the
	// device holds an offline record for this account even if that fetch never
	// comes back. The fetch overwrites it with the fuller profile.
	try {
		await saveSignedInIdentity({
			userId: await Session.getUserId(),
			username: username.trim() || null,
		});
	} catch {
		// A failed write costs later offline unlock, not this session.
	}
	await router.push({ name: "entries" });
}
