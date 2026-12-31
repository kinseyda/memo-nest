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
// The user a lazy unlock should build a caller for. Kept apart from the built
// caller so an account switch is just a field write: the router is loaded by
// the first read that actually needs the store, not at attach time.
let pendingUser: AuthenticatedUser | null = null;

/**
 * Points the local store at a user, or detaches it after sign-out when passed
 * null. This only records the target; the on-device router and its caller are
 * built by the first read (ensureLocalApi), so pointing at an account costs
 * nothing until something reads the journal.
 */
export function setLocalUser(user: AuthenticatedUser | null): void {
	if (user === null) {
		activeUserId = null;
		activeCaller = null;
		callerPromise = null;
		pendingUser = null;
		return;
	}
	// A different user invalidates any caller built for the previous one.
	if (user.sub !== activeUserId) {
		activeCaller = null;
		callerPromise = null;
	}
	activeUserId = user.sub;
	pendingUser = user;
}

/** The in-process caller; throws when no local user is active (locked device). */
export function getLocalApi(): LocalCaller {
	if (!activeCaller) throw new Error("Local store is not unlocked");
	return activeCaller;
}

/**
 * The in-process caller, loading the on-device router on first use. Awaits an
 * unlock already in flight so concurrent reads share one caller. Throws when no
 * local user is active (locked device).
 */
export async function ensureLocalApi(): Promise<LocalCaller> {
	if (activeCaller) return activeCaller;
	if (callerPromise) return callerPromise;
	const user = pendingUser;
	if (!user) throw new Error("Local store is not unlocked");
	const sub = user.sub;
	const promise = loadLocalRouter().then((router) =>
		router.createCaller({ user }),
	);
	callerPromise = promise;
	const caller = await promise;
	// An account switch while the router loaded leaves a caller for the wrong
	// user; only adopt it while the target is unchanged.
	if (activeUserId === sub) {
		activeCaller = caller;
		callerPromise = null;
	}
	return caller;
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
		await ensureLocalApi();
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
 * then the local copies are removed and the active caller is retargeted. Returns
 * the adopted paths so the caller can queue them for upload, which sync needs
 * because it only pushes paths in its dirty set. Safe to call once, at attach
 * time only.
 */
export async function adoptLocalData(
	serverUser: AuthenticatedUser,
): Promise<string[]> {
	if (activeUserId === null) return [];
	const manifest = await deviceStore.scan(activeUserId);
	const paths = Object.keys(manifest);
	for (const path of paths) {
		const envelope = await deviceStore.get(activeUserId, path);
		if (!envelope) continue;
		await deviceStore.applyRemote(serverUser.sub, path, envelope);
	}
	for (const path of paths) {
		await deviceStore.deletePhysical(activeUserId, path);
	}
	setLocalUser(serverUser);
	await ensureLocalApi();
	return paths;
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
