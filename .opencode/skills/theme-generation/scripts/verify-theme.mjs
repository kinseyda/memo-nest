#!/usr/bin/env node
// Deterministic theme verifier for MemoNest.
//
// Themes are OKLCH token blocks in frontend/src/style.css. This script reads
// those blocks back, resolves each theme against the base :root / .dark
// palettes exactly the way the runtime store does, and checks the palette for
// internal consistency (contrast, hue, chroma, lightness). It needs no browser
// and no image/AI modality: the color math is done here, so a theme can be
// validated in CI or by an agent and iterated on until it passes.
//
// Exit codes: 0 = no errors, 1 = at least one error, 2 = usage/parse error.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_FILE = path.resolve(
  SCRIPT_DIR,
  "../../../../frontend/src/style.css",
);

// Tokens that make up the app's surface/brand identity. Their hues should agree
// with one another; status and chart colors are intentionally off-hue and are
// excluded from the coherence check.
const BRAND_TOKENS = [
  "background",
  "foreground",
  "card",
  "card-foreground",
  "popover",
  "popover-foreground",
  "primary",
  "primary-foreground",
  "secondary",
  "secondary-foreground",
  "muted",
  "muted-foreground",
  "accent",
  "accent-foreground",
  "border",
  "input",
  "ring",
  "sidebar",
  "sidebar-foreground",
  "sidebar-primary",
  "sidebar-primary-foreground",
  "sidebar-accent",
  "sidebar-accent-foreground",
  "sidebar-border",
  "sidebar-ring",
];

// Foreground/background pairs that actually appear together in the UI. `min`
// is the hard WCAG floor (fails the run); `warn` is the stronger target that
// only warns. Body text pairs pass at 4.5 outright; secondary/muted text and
// status text use a 3:1 floor with a 4.5 target.
const CONTRAST_PAIRS = [
  { fg: "foreground", bg: "background", min: 4.5, label: "body text" },
  { fg: "card-foreground", bg: "card", min: 4.5 },
  { fg: "popover-foreground", bg: "popover", min: 4.5 },
  { fg: "primary-foreground", bg: "primary", min: 3, warn: 4.5, label: "button label" },
  { fg: "secondary-foreground", bg: "secondary", min: 4.5 },
  { fg: "muted-foreground", bg: "muted", min: 3, warn: 4.5 },
  { fg: "muted-foreground", bg: "background", min: 3, warn: 4.5 },
  { fg: "accent-foreground", bg: "accent", min: 4.5 },
  { fg: "sidebar-foreground", bg: "sidebar", min: 4.5 },
  { fg: "sidebar-primary-foreground", bg: "sidebar-primary", min: 4.5 },
  { fg: "sidebar-accent-foreground", bg: "sidebar-accent", min: 4.5 },
  // Destructive is used as text (validation messages, destructive menus).
  { fg: "destructive", bg: "background", min: 3, warn: 4.5, label: "destructive text" },
];

// good/neutral/bad are mood-gradient fills, not text: they only need to read
// against the page and against each other.
const STATUS_FILLS = ["good", "neutral", "bad"];

// Surfaces that should stay close to neutral; a high chroma here is a smell.
const SURFACE_TOKENS = [
  "background",
  "card",
  "popover",
  "secondary",
  "muted",
  "accent",
  "border",
  "input",
  "sidebar",
  "sidebar-accent",
];

const HUE_ERROR = 75; // degrees of allowed deviation from the theme mean hue
const HUE_WARN = 50;
const SURFACE_CHROMA_CAP = 0.08;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const toRad = (deg) => (deg * Math.PI) / 180;
const toDeg = (rad) => ((rad * 180) / Math.PI + 360) % 360;

function encodeGamma(u) {
  u = clamp01(u);
  return u <= 0.0031308 ? 12.92 * u : 1.055 * Math.pow(u, 1 / 2.4) - 0.055;
}
function decodeGamma(u) {
  u = clamp01(u);
  return u <= 0.04045 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4);
}

function parseNumber(raw) {
  if (raw === "none") return NaN;
  const value = parseFloat(raw);
  if (Number.isNaN(value)) return NaN;
  return raw.trim().endsWith("%") ? value / 100 : value;
}

// Parses the color syntaxes the stylesheet actually uses (OKLCH, hex, rgb)
// into OKLCH components plus alpha, and precomputes luminance. Returns null for
// anything unrecognized so the caller can report it.
function parseColor(raw) {
  const input = String(raw).trim().toLowerCase();

  const oklch = input.match(
    /^oklch\(\s*([\d.]+%?)\s+([\d.]+%?|none)\s+([\d.]+(?:deg)?|none)\s*(?:\/\s*([\d.]+%?))?\s*\)$/,
  );
  if (oklch) {
    const L = parseNumber(oklch[1]);
    const chromaRaw = parseNumber(oklch[2]);
    // In OKLCH, chroma 100% equals 0.4.
    const C = Number.isNaN(chromaRaw)
      ? 0
      : oklch[2].trim().endsWith("%")
        ? chromaRaw * 0.4
        : chromaRaw;
    const H = Number.isNaN(parseNumber(oklch[3])) ? 0 : parseNumber(oklch[3]);
    const alpha = oklch[4] === undefined ? 1 : parseNumber(oklch[4]);
    return makeColor(L, C, H, alpha, raw.trim());
  }

  const hex = input.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return rgbToColor(r, g, b, a, raw.trim());
  }

  const rgb = input.match(/^rgba?\(([^)]+)\)$/);
  if (rgb) {
    const parts = rgb[1].split(/[,\s/]+/).filter(Boolean);
    const chan = (s) =>
      s.endsWith("%") ? parseFloat(s) / 100 : parseFloat(s) / 255;
    const r = chan(parts[0]);
    const g = chan(parts[1]);
    const b = chan(parts[2]);
    const a = parts[3] === undefined ? 1 : parseNumber(parts[3]);
    return rgbToColor(r, g, b, a, raw.trim());
  }

  return null;
}

function makeColor(L, C, H, alpha, css) {
  const hr = toRad(H);
  const a = C * Math.cos(hr);
  const b = C * Math.sin(hr);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;
  const lin = {
    r: 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    g: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    b: -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  };
  return {
    css,
    L,
    C,
    H,
    alpha,
    okA: a,
    okB: b,
    srgb: { r: encodeGamma(lin.r), g: encodeGamma(lin.g), b: encodeGamma(lin.b) },
    lum: 0.2126 * clamp01(lin.r) + 0.7152 * clamp01(lin.g) + 0.0722 * clamp01(lin.b),
  };
}

function rgbToColor(r, g, b, alpha, css) {
  const lin = { r: decodeGamma(r), g: decodeGamma(g), b: decodeGamma(b) };
  const lum = 0.2126 * lin.r + 0.7152 * lin.g + 0.0722 * lin.b;
  // Recover OKLCH from linear sRGB for hue/chroma/lightness reporting.
  const l_ = Math.cbrt(
    0.4122214708 * lin.r + 0.5363325363 * lin.g + 0.0514459929 * lin.b,
  );
  const m_ = Math.cbrt(
    0.2119034982 * lin.r + 0.6806995451 * lin.g + 0.1073969566 * lin.b,
  );
  const s_ = Math.cbrt(
    0.0883024619 * lin.r + 0.2817188376 * lin.g + 0.6299787005 * lin.b,
  );
  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  return {
    css,
    L,
    C: Math.hypot(a, bb),
    H: toDeg(Math.atan2(bb, a)),
    alpha,
    okA: a,
    okB: bb,
    srgb: { r, g, b },
    lum,
  };
}

// Composites a possibly-translucent color over an opaque backdrop, in the
// gamma sRGB space CSS uses. Returns the resulting luminance.
function compositedLuminance(over, under) {
  const mix = (o, u) => o * over.alpha + u * (1 - over.alpha);
  const r = decodeGamma(mix(over.srgb.r, under.srgb.r));
  const g = decodeGamma(mix(over.srgb.g, under.srgb.g));
  const b = decodeGamma(mix(over.srgb.b, under.srgb.b));
  return 0.2126 * clamp01(r) + 0.7152 * clamp01(g) + 0.0722 * clamp01(b);
}

function contrast(lum1, lum2) {
  const hi = Math.max(lum1, lum2);
  const lo = Math.min(lum1, lum2);
  return (hi + 0.05) / (lo + 0.05);
}

function hueDistance(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

// Walks top-level blocks only, brace-matching so nested rules and at-rules are
// skipped. Theme/base blocks are all top-level, so nothing deeper is needed.
function topLevelBlocks(css) {
  const blocks = [];
  let preludeStart = 0;
  let i = 0;
  while (i < css.length) {
    const ch = css[i];
    if (ch === "{") {
      const selector = css.slice(preludeStart, i).trim();
      const bodyStart = i + 1;
      let depth = 1;
      let j = bodyStart;
      while (j < css.length && depth > 0) {
        if (css[j] === "{") depth++;
        else if (css[j] === "}") depth--;
        j++;
      }
      blocks.push({ selector, body: css.slice(bodyStart, j - 1) });
      i = j;
      preludeStart = j;
      continue;
    }
    if (ch === ";") preludeStart = i + 1;
    i++;
  }
  return blocks;
}

function parseDeclarations(body) {
  const out = {};
  const re = /(--[\w-]+)\s*:\s*([^;]+)/g;
  let m;
  while ((m = re.exec(body))) out[m[1]] = m[2].trim();
  return out;
}

function colorTokens(decls) {
  const out = {};
  for (const [key, value] of Object.entries(decls)) {
    if (key === "--theme-dark" || key === "--radius") continue;
    out[key.replace(/^--/, "")] = value;
  }
  return out;
}

function isThemeSelector(selector) {
  return /^:root\s*\[data-theme/.test(selector);
}

export function parseThemes(css) {
  const blocks = topLevelBlocks(stripComments(css));
  let baseLight = {};
  let baseDark = {};
  const themes = [];

  for (const { selector, body } of blocks) {
    const decls = parseDeclarations(body);
    if (/^:root$/.test(selector)) {
      baseLight = colorTokens(decls);
      continue;
    }
    if (/\.dark\b/.test(selector)) {
      baseDark = colorTokens(decls);
      continue;
    }
    if (isThemeSelector(selector)) {
      const id = selector.match(/data-theme=["']?([A-Za-z0-9_-]+)["']?/)?.[1];
      if (!id) continue;
      const dark = decls["--theme-dark"]?.trim() === "1";
      themes.push({
        id,
        dark,
        declaredDarkFlag: decls["--theme-dark"],
        overrides: colorTokens(decls),
      });
    }
  }

  for (const theme of themes) {
    theme.tokens = { ...(theme.dark ? baseDark : baseLight), ...theme.overrides };
  }

  return { baseLight, baseDark, themes };
}

function checkTheme(theme, knownTokens) {
  const results = [];
  const add = (category, name, status, message, value, limit) =>
    results.push({ theme: theme.id, category, name, status, message, value, limit });

  const colors = {};
  for (const [token, value] of Object.entries(theme.tokens)) {
    const parsed = parseColor(value);
    if (parsed) colors[token] = parsed;
  }

  // --- Structure -----------------------------------------------------------
  if (theme.declaredDarkFlag === undefined) {
    add("structure", "dark flag", "error", "--theme-dark is missing (must be 0 or 1)");
  } else if (!/^[01]$/.test(theme.declaredDarkFlag.trim())) {
    add(
      "structure",
      "dark flag",
      "error",
      `--theme-dark must be 0 or 1, got "${theme.declaredDarkFlag}"`,
    );
  }

  for (const [token, value] of Object.entries(theme.overrides)) {
    if (knownTokens.size > 0 && !knownTokens.has(token)) {
      add("structure", `unknown token --${token}`, "warn", "not a token the base palettes define");
    }
    if (!colors[token] && !value.trim().startsWith("var(")) {
      add("structure", `unparseable --${token}`, "error", `could not parse "${value}"`);
    }
  }

  // --- Contrast ------------------------------------------------------------
  for (const pair of CONTRAST_PAIRS) {
    const fg = colors[pair.fg];
    const bg = colors[pair.bg];
    if (!fg || !bg) {
      add("contrast", `${pair.fg} on ${pair.bg}`, "error", "missing or unparseable color");
      continue;
    }
    const fgLum = fg.alpha < 1 ? compositedLuminance(fg, bg) : fg.lum;
    const ratio = contrast(fgLum, bg.lum);
    const name = pair.label ? `${pair.label} (${pair.fg} on ${pair.bg})` : `${pair.fg} on ${pair.bg}`;
    if (ratio < pair.min) {
      add("contrast", name, "error", `contrast ${ratio.toFixed(2)} is below ${pair.min}`, ratio, pair.min);
    } else if (pair.warn && ratio < pair.warn) {
      add("contrast", name, "warn", `contrast ${ratio.toFixed(2)} is below target ${pair.warn}`, ratio, pair.warn);
    } else {
      add("contrast", name, "pass", `contrast ${ratio.toFixed(2)}`, ratio, pair.min);
    }
  }

  // Status fills must be visible on the page and distinct from one another.
  const bgSurface = colors.background;
  for (const token of STATUS_FILLS) {
    const fill = colors[token];
    if (!fill || !bgSurface) continue;
    const ratio = contrast(fill.lum, bgSurface.lum);
    const name = `${token} fill vs background`;
    if (ratio < 1.1) add("contrast", name, "error", `fill is lost against the page: ${ratio.toFixed(2)}`, ratio, 1.1);
    else if (ratio < 1.5) add("contrast", name, "warn", `fill separation is faint: ${ratio.toFixed(2)} (aim ≥ 1.5)`, ratio, 1.5);
    else add("contrast", name, "pass", `separation ${ratio.toFixed(2)}`, ratio, 1.5);
  }
  // The mood fills are differentiated mainly by hue, so compare them
  // perceptually (OKLab distance) rather than by luminance.
  for (let i = 0; i < STATUS_FILLS.length; i++) {
    for (let j = i + 1; j < STATUS_FILLS.length; j++) {
      const a = colors[STATUS_FILLS[i]];
      const b = colors[STATUS_FILLS[j]];
      if (!a || !b) continue;
      const dist = Math.hypot(a.L - b.L, a.okA - b.okA, a.okB - b.okB);
      const name = `${STATUS_FILLS[i]} vs ${STATUS_FILLS[j]}`;
      if (dist < 0.08) add("contrast", name, "warn", `status fills are nearly identical (ΔE ${dist.toFixed(3)})`, dist, 0.08);
      else add("contrast", name, "pass", `ΔE ${dist.toFixed(3)}`, dist, 0.08);
    }
  }

  // Border and input visibility against the surface they sit on.
  for (const token of ["border", "input"]) {
    const line = colors[token];
    const bg = colors.background;
    if (!line || !bg) continue;
    const ratio = contrast(compositedLuminance(line, bg), bg.lum);
    const name = `${token} visibility on background`;
    if (ratio < 1.1) {
      add("contrast", name, "warn", `too faint: ${ratio.toFixed(2)} (aim ≥ 1.1)`, ratio, 1.1);
    } else if (ratio > 3.5) {
      add("contrast", name, "warn", `too strong: ${ratio.toFixed(2)} (aim ≤ 3.5)`, ratio, 3.5);
    } else {
      add("contrast", name, "pass", `separation ${ratio.toFixed(2)}`, ratio, 1.1);
    }
  }

  // Focus ring must be perceivable against the page.
  const ring = colors.ring;
  if (ring && colors.background) {
    const ratio = contrast(ring.lum, colors.background.lum);
    if (ratio < 2)
      add("contrast", "focus ring on background", "warn", `weak: ${ratio.toFixed(2)} (aim ≥ 2)`, ratio, 2);
    else add("contrast", "focus ring on background", "pass", `separation ${ratio.toFixed(2)}`, ratio, 2);
  }

  // --- Hue coherence -------------------------------------------------------
  let sx = 0;
  let sy = 0;
  for (const token of BRAND_TOKENS) {
    const color = colors[token];
    if (color && color.C >= 0.008) {
      sx += color.C * Math.cos(toRad(color.H));
      sy += color.C * Math.sin(toRad(color.H));
    }
  }
  const meanHue = toDeg(Math.atan2(sy, sx));
  add("hue", "mean hue", "info", `${meanHue.toFixed(0)}°`, meanHue);

  let worst = null;
  for (const token of BRAND_TOKENS) {
    const color = colors[token];
    if (!color || color.C < 0.008) continue;
    const dist = hueDistance(color.H, meanHue);
    if (!worst || dist > worst.dist) worst = { token, dist, color };
  }
  if (worst) {
    if (worst.dist > HUE_ERROR) {
      add("hue", "hue spread", "error", `${worst.token} is ${worst.dist.toFixed(0)}° off the mean hue (limit ${HUE_ERROR}°)`, worst.dist, HUE_ERROR);
    } else if (worst.dist > HUE_WARN) {
      add("hue", "hue spread", "warn", `${worst.token} is ${worst.dist.toFixed(0)}° off the mean hue (target ≤ ${HUE_WARN}°)`, worst.dist, HUE_WARN);
    } else {
      add("hue", "hue spread", "pass", `max deviation ${worst.dist.toFixed(0)}° (${worst.token})`, worst.dist, HUE_WARN);
    }
  }

  // --- Chroma --------------------------------------------------------------
  let maxSurface = null;
  for (const token of SURFACE_TOKENS) {
    const color = colors[token];
    if (!color) continue;
    if (!maxSurface || color.C > maxSurface.C) maxSurface = { token, C: color.C };
  }
  if (maxSurface) {
    if (maxSurface.C > SURFACE_CHROMA_CAP) {
      add("chroma", "surface saturation", "warn", `${maxSurface.token} chroma ${maxSurface.C.toFixed(3)} exceeds ${SURFACE_CHROMA_CAP}`, maxSurface.C, SURFACE_CHROMA_CAP);
    } else {
      add("chroma", "surface saturation", "pass", `max surface chroma ${maxSurface.C.toFixed(3)} (${maxSurface.token})`, maxSurface.C, SURFACE_CHROMA_CAP);
    }
  }

  // --- Lightness / dark flag ----------------------------------------------
  const bg = colors.background;
  const fg = colors.foreground;
  if (bg && fg) {
    if (theme.dark) {
      if (bg.L > 0.35)
        add("lightness", "dark background", "error", `background L ${bg.L.toFixed(2)} is too light for a dark theme`, bg.L, 0.35);
      else add("lightness", "dark background", "pass", `background L ${bg.L.toFixed(2)}`, bg.L, 0.35);
      if (fg.L < 0.75)
        add("lightness", "dark foreground", "error", `foreground L ${fg.L.toFixed(2)} is too dark for a dark theme`, fg.L, 0.75);
      else add("lightness", "dark foreground", "pass", `foreground L ${fg.L.toFixed(2)}`, fg.L, 0.75);
    } else {
      if (bg.L < 0.8)
        add("lightness", "light background", "error", `background L ${bg.L.toFixed(2)} is too dark for a light theme`, bg.L, 0.8);
      else add("lightness", "light background", "pass", `background L ${bg.L.toFixed(2)}`, bg.L, 0.8);
      if (fg.L > 0.5)
        add("lightness", "light foreground", "error", `foreground L ${fg.L.toFixed(2)} is too light for a light theme`, fg.L, 0.5);
      else add("lightness", "light foreground", "pass", `foreground L ${fg.L.toFixed(2)}`, fg.L, 0.5);
    }
  }

  // Cards should be distinguishable from the page.
  const card = colors.card;
  if (bg && card) {
    const delta = Math.abs(card.L - bg.L);
    if (delta < 0.015)
      add("lightness", "card vs background", "info", `card and background are nearly identical (ΔL ${delta.toFixed(3)})`, delta, 0.015);
    else add("lightness", "card vs background", "pass", `ΔL ${delta.toFixed(3)}`, delta, 0.015);
  }

  return results;
}

function parseArgs(argv) {
  const opts = { file: DEFAULT_FILE, theme: null, strict: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--file") opts.file = path.resolve(argv[++i]);
    else if (arg === "--theme") opts.theme = argv[++i];
    else if (arg === "--strict") opts.strict = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "-h" || arg === "--help") opts.help = true;
    else {
      console.error(`Unknown argument: ${arg}`);
      opts.help = true;
    }
  }
  return opts;
}

function usage() {
  return [
    "Usage: node verify-theme.mjs [options]",
    "",
    "Options:",
    "  --file <path>   CSS file to read (default: frontend/src/style.css)",
    "  --theme <id>    Only verify the theme with this id",
    "  --strict        Treat warnings as failures",
    "  --json          Emit a JSON report",
    "  -h, --help      Show this help",
    "",
    "Exit codes: 0 = clean, 1 = errors (or warnings with --strict), 2 = usage/parse error.",
  ].join("\n");
}

function run() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(usage());
    process.exit(0);
  }

  let css;
  try {
    css = readFileSync(opts.file, "utf8");
  } catch (error) {
    console.error(`Could not read ${opts.file}: ${error.message}`);
    process.exit(2);
  }

  const { baseLight, baseDark, themes } = parseThemes(css);
  const knownTokens = new Set([...Object.keys(baseLight), ...Object.keys(baseDark)]);
  if (themes.length === 0) {
    console.error(`No :root[data-theme=…] blocks found in ${opts.file}`);
    process.exit(2);
  }

  const selected = opts.theme
    ? themes.filter((theme) => theme.id === opts.theme)
    : themes;
  if (selected.length === 0) {
    console.error(`Theme "${opts.theme}" not found. Known: ${themes.map((t) => t.id).join(", ")}`);
    process.exit(2);
  }

  const report = selected.map((theme) => ({ id: theme.id, dark: theme.dark, checks: checkTheme(theme, knownTokens) }));

  let errors = 0;
  let warnings = 0;
  for (const entry of report) {
    for (const check of entry.checks) {
      if (check.status === "error") errors++;
      if (check.status === "warn") warnings++;
    }
  }

  if (opts.json) {
    console.log(JSON.stringify({ file: opts.file, themes: report, errors, warnings }, null, 2));
  } else {
    console.log(`${path.relative(process.cwd(), opts.file)} — ${report.length} theme(s)`);
    console.log("");
    for (const entry of report) {
      console.log(`${entry.id} (${entry.dark ? "dark" : "light"})`);
      for (const check of entry.checks) {
        const tag = { error: "ERR ", warn: "WARN", info: "INFO", pass: "pass" }[check.status];
        const marker = check.status === "pass" ? "  " : "* ";
        console.log(`  ${marker}${tag} [${check.category}] ${check.name}${check.message ? " — " + check.message : ""}`);
      }
      console.log("");
    }
    const failed = errors + (opts.strict ? warnings : 0);
    console.log(
      `Total: ${errors} error(s), ${warnings} warning(s) across ${report.length} theme(s). ${failed === 0 ? "OK" : "FAILED"}`,
    );
  }

  process.exit(errors > 0 || (opts.strict && warnings > 0) ? 1 : 0);
}

run();
