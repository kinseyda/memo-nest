import { Capacitor } from "@capacitor/core";

// True when running inside the Capacitor shell (Android/iOS). The plain web
// build is a thin client with no local journal store, so every read/write goes
// to the server; native builds run the whole router in-process against the
// device's JSON-file store and sync with the server in the background.
//
// Kept in its own module because it is needed synchronously during render (to
// pick which UI to show) by screens that must not pull the on-device router —
// and the Zod schemas behind it — into their import graph.

export function isNative(): boolean {
	return Capacitor.isNativePlatform();
}

// "android" | "ios" | "web". Prefer isNative() and let a plugin's own error
// taxonomy abstract the OS away; reach for this only when a native API is
// genuinely Android-only (e.g. notification channels, exact-alarm settings).
export function getPlatform(): string {
	return Capacitor.getPlatform();
}
