import { createTRPCClient, httpBatchLink } from "@trpc/client";
import type { AppRouter } from "@shared/router";
import { getBackendUrl } from "./auth";

// Created lazily so the first request picks up the server address that main.ts
// resolved before mounting (a persisted external server on native, the serving
// instance on web). A module-level const would freeze the URL before bootstrap
// had a chance to apply the saved value.
let trpcClient: ReturnType<typeof createClient> | undefined;

// A device can report a "connected" network (Wi-Fi associated, no route to the
// backend) for a long time, so bound every request: a hung fetch would keep the
// sync engine stuck in "Syncing" and block navigation pulls indefinitely.
const REQUEST_TIMEOUT_MS = 10_000;

function createClient() {
	return createTRPCClient<AppRouter>({
		// supertokens-web-js patches fetch, so the Authorization header for this
		// host is attached (and refreshed) automatically; no manual header wiring
		// needed.
		links: [
			httpBatchLink({
				url: `${getBackendUrl()}/trpc`,
				// Queries otherwise travel as a GET with the input encoded in the URL,
				// and sync.pull carries the whole device manifest there: a journal of a
				// few dozen records overflows the proxy's request-line limit, so every
				// sync fails. POST puts the input in the body instead (the backend
				// enables method override for its query procedures).
				methodOverride: "POST",
				fetch: async (input, init) => {
					const controller = new AbortController();
					const timer = setTimeout(
						() => controller.abort(),
						REQUEST_TIMEOUT_MS,
					);
					try {
						return await globalThis.fetch(input, {
							...init,
							signal: controller.signal,
						});
					} finally {
						clearTimeout(timer);
					}
				},
			}),
		],
	});
}

export function getTrpc() {
	trpcClient ??= createClient();
	return trpcClient;
}

export type TrpcClient = ReturnType<typeof getTrpc>;
