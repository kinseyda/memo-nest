import { defineStore } from "pinia";
import { computed, ref } from "vue";

const STORAGE_KEY = "memonest.theme";

export type ThemeColors = { background: string; primary: string };

export interface ThemeInfo {
	id: string;
	dark: boolean;
	colors: ThemeColors;
}

// Who a theme is and what it looks like lives entirely in src/style.css: the
// `:root[data-theme=…]` block selector is the id, the declarations are the
// palette, and `--theme-dark` decides light vs. dark. This module reads those
// blocks back at runtime so the two never drift. The first discovered theme is
// the list order in the picker and the default on first launch.
const themeInfos: ThemeInfo[] = [];

interface DiscoveredRule {
	id: string;
	dark: boolean;
}

function walkRules(
	rules: CSSRuleList | null,
	out: DiscoveredRule[],
): void {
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
			// Cross-origin sheet (e.g. the Google Fonts stylesheet) — its
			// rules are not readable, but it holds no theme blocks anyway.
		}
	}
	return out;
}

// Samples each theme's real palette from the cascade. Temporarily applying a
// theme to <html> (which is what the `:root[data-theme=…]` selectors match)
// and reading the resolved custom properties back gives exactly what the theme
// would paint — including the light/midnight blocks, which intentionally set
// only --theme-dark and fall back to the :root / .dark base palettes.
function discoverThemes(): void {
	if (themeInfos.length > 0) return;
	const root = document.documentElement;
	const previousTheme = root.dataset.theme;
	const wasDark = root.classList.contains("dark");
	for (const { id, dark } of collectThemeRules()) {
		root.dataset.theme = id;
		root.classList.toggle("dark", dark);
		const styles = getComputedStyle(root);
		themeInfos.push({
			id,
			dark,
			colors: {
				background: styles.getPropertyValue("--background").trim(),
				primary: styles.getPropertyValue("--primary").trim(),
			},
		});
	}
	root.classList.toggle("dark", wasDark);
	if (previousTheme) root.dataset.theme = previousTheme;
	else delete root.dataset.theme;
}

export const useThemeStore = defineStore("theme", () => {
	const themeId = ref<string>("");

	const option = computed(
		() =>
			themeInfos.find((theme) => theme.id === themeId.value) ??
			themeInfos[0] ??
			null,
	);
	const isDark = computed(() => option.value?.dark ?? false);

	// The settings picker renders this list; discoverThemes() (run in init,
	// before mount) populates it.
	const themeOptions = computed(() => themeInfos);

	// Reads the persisted choice once (synchronously) so the correct theme is
	// applied on the first render instead of flashing the default.
	function load(): void {
		try {
			const stored = localStorage.getItem(STORAGE_KEY);
			if (stored !== null && themeInfos.some((theme) => theme.id === stored)) {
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

	function init(): void {
		// Discover before apply so the temporary `data-theme`/`.dark` swaps
		// never paint, and so load() can validate the stored choice.
		discoverThemes();
		themeId.value = themeInfos[0]?.id ?? "";
		load();
		apply();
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
	};
});