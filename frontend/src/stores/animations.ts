import { defineStore } from "pinia";
import { ref } from "vue";

const STORAGE_KEY = "memonest.animations-disabled";

// Device preference for whether the app animates at all. Like the theme, it is
// a per-device choice, so it lives in localStorage and never syncs with the
// backend. `disabled` drives the JS tier (motion-v) through the root
// MotionConfig's reduced-motion mode; the `data-no-motion` attribute on <html>
// switches off the CSS tier (tw-animate-css, reka transitions), which motion-v
// does not cover.
export const useAnimationsStore = defineStore("animations", () => {
	const disabled = ref(false);

	// The attribute mirrors the persistent choice onto the document root so the
	// CSS tier can key off it without a script hooking every animation.
	function applyDom(): void {
		document.documentElement.toggleAttribute("data-no-motion", disabled.value);
	}

	function load(): void {
		try {
			disabled.value = localStorage.getItem(STORAGE_KEY) === "1";
		} catch {
			// Storage unavailable (private mode / webview) — keep the default.
		}
		applyDom();
	}

	function set(value: boolean): void {
		disabled.value = value;
		try {
			localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
		} catch {
			// Storage unavailable — the state still applies for this session.
		}
		applyDom();
	}

	return { disabled, load, set };
});
