---
name: theme-generation
description: Use when creating, adding, or editing a MemoNest color theme or palette in frontend/src/style.css from a description or prompt (e.g. "make a dark amber theme", "add a pastel theme", "create a theme inspired by X"). Guides deriving a consistent OKLCH token block and validates it with a deterministic contrast/hue/chroma checker.
---

# Theme generation

Create a MemoNest theme from a prompt and prove it is internally consistent
before finishing. A theme is a single `:root[data-theme="<id>"]` block in
`frontend/src/style.css`; the `verify-theme.mjs` script in this skill checks
its contrast, hue, chroma, and lightness with no browser, no image, and no
second model.

Read `references/palette-guide.md` for the full token list, how each token is
used, and the derivation rules.

## Workflow

1. **Interpret the prompt into a palette spec.** Decide, in OKLCH terms: the
   base hue (degrees), light or dark (`--theme-dark`), the mood/chroma level,
   and a theme id (lowercase, `[a-z0-9_-]`, e.g. `sakura`).
2. **Read the base palettes and an example.** Read `frontend/src/style.css` to
   copy the current token list, and use `sepia`, `ocean`, `forest`, or `ember`
   as a structural template (all four are complete and pass verification).
3. **Derive the tokens** per the derivation rules in the palette guide: one
   base hue for the neutrals at low chroma, a saturated `primary`/`ring`,
   conventional status hues, charts spread around the wheel, and
   `*-foreground` colors picked for contrast on their surfaces.
4. **Write the block** into `frontend/src/style.css`, after the existing theme
   blocks and before `@layer base`, with tab indentation and `oklch(...)`
   values.
5. **Verify and iterate.** Run the checker (from the repo root):

   ```
   node .opencode/skills/theme-generation/scripts/verify-theme.mjs --theme <id>
   ```

   Fix every `ERR` and re-run until it exits 0. Warnings are judgment calls —
   address them unless the existing themes share the same warning (e.g. the
   base `light` theme's muted text). Use `--json` for a machine-readable
   report and `--strict` to treat warnings as failures.
6. **Report** the theme id, whether it is light or dark, and the final
   verifier summary line.

## Rules

- Themes live **only** in `frontend/src/style.css`. Never add a JS/TS theme
  registry, a separate CSS file, or a config entry — the store discovers
  `data-theme` blocks from the stylesheet automatically.
- Keep the block self-contained: set the full token set, not just the changed
  ones, so block order never matters.
- `--theme-dark` must match the palette: `0` for light backgrounds, `1` for
  dark. The checker fails a mismatch.
- Use the exact `oklch(L C H)` syntax of the surrounding file (L as `0.5` or
  `50%`, alpha as `oklch(L C H / 10%)`). Colors must be expressible in that
  syntax for the checker to parse them.
- Do not hand-edit the token consumers; a correct token set is all that is
  needed.
- The checker resolves each theme against the base palettes the same way the
  runtime does, so a theme that omits tokens still verifies correctly — but
  prefer complete blocks.

## Verifier

`scripts/verify-theme.mjs` (Node, zero dependencies):

```
node .opencode/skills/theme-generation/scripts/verify-theme.mjs [options]

--file <path>   CSS file to check (default: frontend/src/style.css)
--theme <id>    Check only one theme
--strict        Treat warnings as failures
--json          Emit a JSON report
```

Exit codes: `0` clean, `1` errors (or warnings with `--strict`), `2` usage or
parse error. It reports, per theme:

- **contrast** — WCAG ratios for every foreground/surface pair the UI renders,
  plus line visibility, focus-ring visibility, and mood-fill separation.
- **hue** — the chroma-weighted mean hue of the brand tokens and the worst
  deviation from it.
- **chroma** — whether surfaces stay close to neutral.
- **lightness** — that `--theme-dark` matches the background and that card and
  background are distinguishable.
- **structure** — required `--theme-dark`, unknown tokens, unparseable colors.
