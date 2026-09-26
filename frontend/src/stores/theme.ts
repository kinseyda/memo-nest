import { defineStore } from "pinia";
import { computed, ref } from "vue";

const STORAGE_KEY = "memonest.theme";

export type ThemeColors = { background: string; primary: string };

export interface ThemeInfo {
	id: string;
	dark: boolean;
	// Null until a screen renders palette swatches and asks for them; see
	// sampleThemeColors.
	colors: ThemeColors | null;
}

// Who a theme is and what it looks like lives entirely in src/style.css: the
// `:root[data-theme=…]` block selector is the id, the declarations are the
// palette, and `--theme-dark` decides light vs. dark. This module reads those
// blocks back at runtime so the two never drift. The first discovered theme is
// the list order in the picker and the default on first launch.
//
// Reactive because discovery can finish after the store is first used (vite dev
// injects the stylesheet asynchronously) — computeds must pick up late themes.
const themeInfos = ref<ThemeInfo[]>([]);

interface DiscoveredRule {
	id: string;
	dark: boolean;
}

function walkRules(rules: CSSRuleList | null, out: DiscoveredRule[]): void {
	if (!rules) return;
	for (const rule of Array.from(rules)) {
		if (rule instanceof CSSStyleRule) {
			const match = rule.selectorText.match(
				/data-theme=["']?([A-Za-z0-9_-]+)["']?\]/,
			);
			if (!match) continue;
			out.push({
				id: match[1],
				dark: rule.style.getPropertyValue("--theme-dark").trim() === "1",
			});
		} else if (
			rule instanceof CSSMediaRule ||
			rule instanceof CSSLayerBlockRule
		) {
			walkRules(rule.cssRules, out);
		}
	}
}

function collectThemeRules(): DiscoveredRule[] {
	const out: DiscoveredRule[] = [];
	for (const sheet of Array.from(document.styleSheets)) {
		try {
			walkRules(sheet.cssRules, out);
		} catch {
			// Cross-origin sheet — its rules are not readable, and a sheet this
			// app does not author holds no theme blocks anyway.
		}
	}
	return out;
}

// Reads each theme's id and light/dark flag out of the stylesheet. This is a
// pure parse of the rule text: it costs nothing on the critical path, and it is
// all that applying a theme needs (see apply).
function discoverThemes(): void {
	if (themeInfos.value.length > 0) return;
	themeInfos.value = collectThemeRules().map(({ id, dark }) => ({
		id,
		dark,
		colors: null,
	}));
}

// Samples each theme's real palette from the cascade. Temporarily applying a
// theme to <html> (which is what the `:root[data-theme=…]` selectors match)
// and reading the resolved custom properties back gives exactly what the theme
// would paint — including the light/midnight blocks, which intentionally set
// only --theme-dark and fall back to the :root / .dark base palettes.
//
// Each swap forces a synchronous style recalculation on the root element, so
// this runs only once a screen actually renders palette swatches (see
// ensureThemeColors) rather than on every boot.
function sampleThemeColors(): void {
	if (!themeInfos.value.some((theme) => theme.colors === null)) return;
	const root = document.documentElement;
	const previousTheme = root.dataset.theme;
	const wasDark = root.classList.contains("dark");
	for (const theme of themeInfos.value) {
		root.dataset.theme = theme.id;
		root.classList.toggle("dark", theme.dark);
		const styles = getComputedStyle(root);
		theme.colors = {
			background: styles.getPropertyValue("--background").trim(),
			primary: styles.getPropertyValue("--primary").trim(),
		};
	}
	root.classList.toggle("dark", wasDark);
	if (previousTheme) root.dataset.theme = previousTheme;
	else delete root.dataset.theme;
}

export const useThemeStore = defineStore("theme", () => {
	const themeId = ref<string>("");

	const option = computed(
		() =>
			themeInfos.value.find((theme) => theme.id === themeId.value) ??
			themeInfos.value[0] ??
			null,
	);
	const isDark = computed(() => option.value?.dark ?? false);

	// The settings picker renders this list; discoverThemes() (run in init,
	// before mount) populates it.
	const themeOptions = computed(() => themeInfos.value);

	// Samples the palettes for themeOptions. Called by the settings screen as it
	// mounts, so the per-theme style recalculations are paid only by the one
	// screen that draws swatches.
	function ensureThemeColors(): void {
		if (themeInfos.value.length === 0) discoverThemes();
		sampleThemeColors();
	}

	// Reads the persisted choice once (synchronously) so the correct theme is
	// applied on the first render instead of flashing the default.
	function load(): void {
		try {
			const stored = localStorage.getItem(STORAGE_KEY);
			if (
				stored !== null &&
				themeInfos.value.some((theme) => theme.id === stored)
			) {
				themeId.value = stored;
			}
		} catch {
			// Storage unavailable (private mode / webview) — keep the default.
		}
	}

	// Theme choice is a device preference, not account data, so it lives in
	// localStorage and deliberately never syncs with the backend.
	function select(id: string): void {
		themeId.value = id;
		apply();
		try {
			localStorage.setItem(STORAGE_KEY, id);
		} catch {
			// Storage unavailable — the theme still applies for this session.
		}
	}

	function apply(): void {
		const root = document.documentElement;
		root.setAttribute("data-theme", themeId.value);
		root.classList.toggle("dark", isDark.value);
	}

	// How long a cold boot may wait for the themed stylesheet before giving up
	// on a late discovery pass.
	const DISCOVERY_DEADLINE_MS = 5000;

	// Applies the current selection. Guarded so discovery can re-run when the
	// first attempt came up empty (see init).
	function finishInit(): void {
		discoverThemes();
		themeId.value = themeInfos.value[0]?.id ?? "";
		load();
		apply();
	}

	function init(): void {
		// Discover before apply so the temporary `data-theme`/`.dark` swaps
		// never paint, and so load() can validate the stored choice.
		finishInit();

		// vite dev injects the app stylesheet asynchronously when it begins with
		// @import, so a cold boot in some browsers reaches init() before any
		// :root[data-theme=…] rules are registered — and discovery is cached, so
		// a single early miss would leave the theme list permanently empty.
		// Poll until the rules appear (or a deadline passes), then apply.
		if (themeInfos.value.length === 0) {
			const deadline = Date.now() + DISCOVERY_DEADLINE_MS;
			const pollForThemeSheet = () => {
				discoverThemes();
				if (themeInfos.value.length > 0 || Date.now() > deadline) {
					finishInit();
					return;
				}
				setTimeout(pollForThemeSheet, 50);
			};
			setTimeout(pollForThemeSheet, 50);
		}
	}

	return {
		themeId,
		themeOptions,
		option,
		isDark,
		load,
		select,
		apply,
		init,
		ensureThemeColors,
	};
});
