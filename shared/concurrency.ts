// Bounded-concurrency map, shared by both FileStore implementations.
//
// Store operations are I/O bound, and on device every one of them is a round
// trip across the Capacitor bridge. Running them in a plain `for` loop serializes
// those round trips and makes a scan cost the sum of every latency; unbounded
// `Promise.all` would be just as bad in the other direction, since a journal
// with thousands of files would queue thousands of bridge calls at once and can
// fail the whole read if any one of them is rejected.

/** How many store operations may be in flight at once. */
export const STORE_CONCURRENCY = 16;

/**
 * Maps `items` through `mapper`, keeping at most `limit` calls in flight and
 * returning results in input order. The first rejection propagates; callers
 * that want to tolerate a bad item (a malformed envelope, a file that vanished
 * mid-scan) catch inside `mapper` and return a fallback.
 */
export async function mapWithConcurrency<T, R>(
	items: readonly T[],
	limit: number,
	mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
	const results = new Array<R>(items.length);
	let next = 0;
	const workers = Array.from(
		{ length: Math.max(1, Math.min(limit, items.length)) },
		async () => {
			for (let index = next++; index < items.length; index = next++) {
				results[index] = await mapper(items[index], index);
			}
		},
	);
	await Promise.all(workers);
	return results;
}
