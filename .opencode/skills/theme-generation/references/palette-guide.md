# Palette guide

Everything a theme needs to be internally consistent. Read this before writing
a `:root[data-theme=…]` block.

## Where themes live

`frontend/src/style.css`. Themes are `:root[data-theme="<id>"]` blocks placed
after the base `:root` / `.dark` palettes and before `@layer base`. At runtime
the Pinia store walks the CSSOM, matches `data-theme=…`, reads `--theme-dark`
for light/dark, and samples `--background` / `--primary` for the picker. There
is no other registry, so adding the block is the whole installation. Use tab
indentation and the `oklch(...)` syntax the rest of the file uses.

```css
:root[data-theme="forest"] {
	--theme-dark: 1;
	--background: oklch(0.17 0.02 165);
	/* …the rest of the tokens… */
}
```

A theme only needs to override the tokens it changes; anything omitted falls
back to the base `:root` (light) or `.dark` (dark) palette. For a generated
theme, set the full token set (the way `sepia`, `ocean`, `forest`, and `ember`
do) so the theme is self-contained and the block order never matters.

## Token set

Colors (all optional per theme, but recommended complete):

| Group | Tokens |
| --- | --- |
| Page | `background`, `foreground` |
| Card | `card`, `card-foreground` |
| Popover | `popover`, `popover-foreground` |
| Primary | `primary`, `primary-foreground` |
| Secondary | `secondary`, `secondary-foreground` |
| Muted | `muted`, `muted-foreground` |
| Accent | `accent`, `accent-foreground` |
| Destructive | `destructive` |
| Mood fills | `good`, `neutral`, `bad` |
| Lines | `border`, `input`, `ring` |
| Charts | `chart-1` … `chart-5` |
| Sidebar | `sidebar`, `sidebar-foreground`, `sidebar-primary`, `sidebar-primary-foreground`, `sidebar-accent`, `sidebar-accent-foreground`, `sidebar-border`, `sidebar-ring` |

Plus `--theme-dark: 0|1` (required). `--radius` is not a color and belongs to
the base palette.

## How the tokens are used

- `foreground` sits on `background`; `card-foreground` on `card`;
  `popover-foreground` on `popover`; `*-foreground` on its matching surface.
  These are body text and must clear 4.5:1.
- `primary` fills buttons and links, `primary-foreground` is the label on it.
- `muted` / `muted-foreground` are subtle surfaces and secondary text.
- `destructive` is used as text (validation, destructive menu items), so it
  should clear 3:1 on `background`, ideally 4.5:1.
- `good` / `neutral` / `bad` are **background fills** for the mood gradient
  (`MoodField.vue`), rendered with near-black labels. They do not need text
  contrast against `background`; they need to be visible as chips and distinct
  from one another (mainly by hue).
- `border` / `input` are hairlines: visible but subtle against `background`.
- `ring` is the focus indicator and must be clearly visible on `background`.
- `chart-1` … `chart-5` are categorical series colors; keep them mutually
  distinct and reasonably saturated.

## Derivation rules (the consistency contract)

1. **Pick one base hue** in OKLCH degrees and one mood (warm, cool, neutral,
   etc.). The verifier measures the chroma-weighted mean hue of the brand
   tokens and flags any of them that strays too far from it.
2. **Neutrals carry the base hue at low chroma.** `background`, `card`,
   `popover`, `muted`, `secondary`, `accent`, `border`, `input`, `sidebar*`
   should keep chroma low (≤ ~0.05) and share the base hue. Only `primary`,
   `ring`, and the status/chart colors should be more saturated.
3. **Separate surfaces by lightness, not saturation.** For a light theme:
   `background` L ≈ 0.96–1.0, `card`/`popover` at or slightly above it,
   `muted`/`secondary` a touch below, `border` lower still, `foreground`
   ≈ 0.14–0.35. For a dark theme, invert: `background` L ≈ 0.14–0.25,
   `foreground` ≈ 0.92–0.98, `card` a step above `background`.
4. **Set `--theme-dark` to match the background.** Light themes use
   `--theme-dark: 0`; dark themes use `1`. The verifier fails a mismatch.
5. **Give `card` a small offset** from `background` (ΔL ≥ ~0.02) so panels
   read as raised.
6. **Derive each `*-foreground` from its surface.** For a dark surface, use a
   near-white in the base hue; for a light surface, a near-black. Then check
   the contrast.
7. **Keep status hues conventional** so meaning survives the repaint:
   `good` ≈ 150–165°, `bad` ≈ 20–30°, `neutral` ≈ 85–95°, `destructive`
   ≈ 25–30°. They are exempt from the base-hue coherence check.
8. **Charts span the wheel**, e.g. base hue ± 0/90/180/270, all at similar
   lightness and moderate chroma.

## Calibrating with existing themes

`light` and `midnight` are the base palettes and set only `--theme-dark`.
`sepia`, `ocean`, `forest`, and `ember` are complete, contrast-passing
examples — use them as starting points and match their structure.
