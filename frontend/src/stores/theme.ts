import { defineStore } from "pinia";
import { computed, ref } from "vue";

const STORAGE_KEY = "memonest.theme";
// The last discovered theme catalog, cached so a boot can apply the stored
// theme without walking the CSSOM on the critical path. Rebuilt from the live
// stylesheet off the critical path (see reconcileThemes).
const CATALOG_KEY = "memonest.themeCatalog";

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

function isDiscoveredRule(value: unknown): value is DiscoveredRule {
	if (typeof value !== "object" || value === null) return false;
	const rule = value as Record<string, unknown>;
	return typeof rule.id === "string" && typeof rule.dark === "boolean";
}

// The cached catalog, or null when this device has never discovered one. Only
// the id and light/dark flag are cached: applying a theme needs nothing more,
// and the palettes are sampled from the live cascade (see sampleThemeColors).
function readCatalog(): DiscoveredRule[] | null {
	try {
		const raw = localStorage.getItem(CATALOG_KEY);
		if (raw === null) return null;
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return null;
		const rules = parsed.filter(isDiscoveredRule);
		return rules.length > 0 ? rules : null;
	} catch {
		return null;
	}
}

// Never overwrites a usable cache with an empty read: an empty discovery is a
// stylesheet that has not registered yet, not a device with no themes.
function writeCatalog(rules: DiscoveredRule[]): void {
	if (rules.length === 0) return;
	try {
		localStorage.setItem(CATALOG_KEY, JSON.stringify(rules));
	} catch {
		// Storage unavailable (private mode / webview) — the list still applies
		// for this session.
	}
}

// Publishes a catalog into the reactive list, carrying over any palettes a
// previous install already sampled.
function installRules(rules: DiscoveredRule[]): void {
	const sampled = new Map(themeInfos.value.map((theme) => [theme.id, theme.colors]));
	themeInfos.value = rules.map(({ id, dark }) => ({
		id,
		dark,
		colors: sampled.get(id) ?? null,
	}));
}

// Reads each theme's id and light/dark flag out of the stylesheet. This is a
// pure parse of the rule text, and it is all that applying a theme needs (see
// apply). Only fills an empty list: the cached catalog drives the critical
// path, and the live sheet is re-read by refreshThemes when the main thread is
// free.
function discoverThemes(): void {
	if (themeInfos.value.length > 0) return;
	const rules = collectThemeRules();
	writeCatalog(rules);
	installRules(rules);
}

// Re-reads every theme block from the live stylesheet and publishes the result,
// so themes added or removed since the catalog was cached take effect. Skips
// empty reads so a stylesheet still loading never wipes the cached list.
function refreshThemes(): void {
	const rules = collectThemeRules();
	if (rules.length === 0) return;
	writeCatalog(rules);
	installRules(rules);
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

	// Applies the current selection: default to the first theme, then let a
	// stored choice override it, then paint.
	function applySelection(): void {
		themeId.value = themeInfos.value[0]?.id ?? "";
		load();
		apply();
	}

	// Applies the current selection, discovering the themes first. Kept apart
	// from the cached fast path so discovery (and its cache write) stays on the
	// paths that genuinely have nothing cached yet.
	function finishInit(): void {
		discoverThemes();
		applySelection();
	}

	// Rebuilds the catalog from the live stylesheet off the critical path: the
	// cached list drives the first paint, and this corrects it once the main
	// thread is free (a theme added or removed since the cache was written).
	// An empty read is skipped so a stylesheet that is still loading never
	// clobbers the cache.
	function reconcileThemes(): void {
		refreshThemes();
		if (themeInfos.value.length > 0) applySelection();
	}

	function scheduleReconcile(): void {
		const run = () => reconcileThemes();
		if ("requestIdleCallback" in window) {
			window.requestIdleCallback(run, { timeout: DISCOVERY_DEADLINE_MS });
		} else {
			setTimeout(run, 0);
		}
	}

	// Polls for the app stylesheet, which vite dev injects asynchronously when
	// it begins with @import. A cold boot can reach here before any
	// :root[data-theme=…] rules are registered, and discovery is cached, so a
	// single early miss would leave the theme list permanently empty. Stops once
	// the rules appear (or a deadline passes), then applies.
	function pollForThemeSheet(): void {
		const deadline = Date.now() + DISCOVERY_DEADLINE_MS;
		discoverThemes();
		if (themeInfos.value.length > 0 || Date.now() > deadline) {
			finishInit();
			return;
		}
		setTimeout(pollForThemeSheet, 50);
	}

	function init(): void {
		const cached = readCatalog();
		if (cached) {
			// A repeat cold boot applies the stored theme from the cached catalog
			// before the first paint, without walking the CSSOM on the critical
			// path. The walk is reconciled once the main thread is free.
			installRules(cached);
			applySelection();
			scheduleReconcile();
			return;
		}
		// First boot on this device: discover synchronously so apply has a list
		// to paint and load() can validate the stored choice.
		finishInit();
		if (themeInfos.value.length === 0) setTimeout(pollForThemeSheet, 50);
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
