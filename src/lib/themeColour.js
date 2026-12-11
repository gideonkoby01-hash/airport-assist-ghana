// The theme colour: the family of colours the signed-in app, the porter page and the sign-in card are drawn in. The admin picks a
// ready-made colour or any custom one in Admin > Settings; it is saved as one public setting ("theme_color") and turned into the
// colour tokens here, so changing it never needs a new release. The public website keeps its own colours.
//
// A palette needs two hues: the deep one (buttons, the active menu item, text on white) and a lighter, slightly different one for the
// highlights (the "Meadow" tint, the page wash). Ready-made colours name both; a custom colour uses its own hue for both and carries its
// saturation along. Pure functions, tested in themeColour.test.mjs.

export const THEME_PRESETS = [
  { key: "green", label: "Green", h: 153, a: 130 },
  { key: "teal", label: "Teal", h: 178, a: 160 },
  { key: "blue", label: "Blue", h: 214, a: 198 },
  { key: "gold", label: "Gold", h: 38, a: 46 },
  { key: "plum", label: "Plum", h: 318, a: 306 },
  { key: "crimson", label: "Crimson", h: 352, a: 344 },
];
export const DEFAULT_THEME = "green";
export const THEME_CACHE_KEY = "aag-theme-colour";
const HEX = /^#[0-9a-fA-F]{6}$/;

export const isThemeValue = (v) => THEME_PRESETS.some((p) => p.key === v) || HEX.test(String(v ?? ""));

/** { h, s, l } of a "#rrggbb" colour: hue 0 to 360, saturation and lightness 0 to 1. */
export function hexToHsl(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, l };
}

/** The two hues and the saturation scale for a setting value; anything unknown falls back to the default green. */
export function themeSpec(value) {
  const preset = THEME_PRESETS.find((p) => p.key === value);
  if (preset) return { h: preset.h, a: preset.a, k: 1 };
  if (HEX.test(String(value ?? ""))) {
    const { h, s } = hexToHsl(value);
    // A grey-ish pick keeps a hint of its hue instead of turning into a bright colour.
    return { h: Math.round(h), a: Math.round(h), k: Math.min(1.1, Math.max(0.25, s / 0.55)) };
  }
  const d = THEME_PRESETS[0];
  return { h: d.h, a: d.a, k: 1 };
}

const decl = (map) => Object.entries(map).map(([k, v]) => `${k}:${v};`).join("");

function lightTokens({ h, a, k }) {
  const S = (x) => Math.round(x * k);
  const ink = `${h} ${S(52)}% 11%`;
  return {
    "--background": `${a} ${S(32)}% 96%`, "--foreground": ink, "--card-foreground": ink, "--popover-foreground": ink,
    "--primary": `${h} ${S(62)}% 20%`,
    "--secondary": `${a} ${S(30)}% 92%`, "--secondary-foreground": ink,
    "--muted": `${a} ${S(28)}% 92%`, "--muted-foreground": `${h} ${S(13)}% 33%`,
    "--accent": `${a} ${S(56)}% 79%`, "--accent-foreground": `${h} ${S(62)}% 13%`,
    "--brand": `${h} ${S(62)}% 26%`,
    "--border": `${a} ${S(22)}% 84%`, "--input": `${a} ${S(22)}% 82%`, "--ring": `${h} ${S(62)}% 30%`,
    "--chart-1": `${h} ${S(62)}% 20%`, "--chart-2": `${a} ${S(56)}% 62%`,
    "--canvas": `${a} ${S(32)}% 95%`,
    "--sidebar-background": `${a} ${S(40)}% 90%`, "--sidebar-foreground": `${h} ${S(48)}% 15%`,
    "--sidebar-primary": `${h} ${S(62)}% 20%`, "--sidebar-accent": `${a} ${S(42)}% 84%`, "--sidebar-accent-foreground": `${h} ${S(62)}% 14%`,
    "--sidebar-border": `${a} ${S(28)}% 80%`, "--sidebar-ring": `${h} ${S(62)}% 30%`,
  };
}

function darkTokens({ h, a, k }) {
  const S = (x) => Math.round(x * k);
  const fg = `${a} ${S(30)}% 93%`;
  const card = `${h} ${S(34)}% 9%`;
  return {
    "--background": `${h} ${S(42)}% 6%`, "--foreground": fg, "--card": card, "--card-foreground": fg, "--popover": card, "--popover-foreground": fg,
    "--primary": `${a} ${S(54)}% 72%`, "--primary-foreground": `${h} ${S(62)}% 11%`,
    "--secondary": `${h} ${S(28)}% 14%`, "--secondary-foreground": fg, "--muted": `${h} ${S(28)}% 14%`, "--muted-foreground": `${a} ${S(14)}% 66%`,
    "--accent": `${h} ${S(40)}% 20%`, "--accent-foreground": `${a} ${S(54)}% 82%`,
    "--brand": `${a} ${S(54)}% 72%`,
    "--border": `${h} ${S(24)}% 19%`, "--input": `${h} ${S(24)}% 22%`, "--ring": `${a} ${S(54)}% 62%`,
    "--canvas": `${h} ${S(44)}% 5%`,
    "--sidebar-background": `${h} ${S(46)}% 7%`, "--sidebar-foreground": `${a} ${S(24)}% 86%`,
    "--sidebar-primary": `${a} ${S(54)}% 72%`, "--sidebar-primary-foreground": `${h} ${S(62)}% 11%`,
    "--sidebar-accent": `${h} ${S(34)}% 13%`, "--sidebar-accent-foreground": `${a} ${S(54)}% 84%`,
    "--sidebar-border": `${h} ${S(28)}% 15%`, "--sidebar-ring": `${a} ${S(54)}% 62%`,
  };
}

/** The stylesheet text for a setting value: the light colours, the dark colours, and the sign-in card (always light). */
export function buildThemeCss(value) {
  const spec = themeSpec(value);
  const light = lightTokens(spec);
  const S = (x) => Math.round(x * spec.k);
  const card = {
    "--foreground": light["--foreground"], "--card-foreground": light["--card-foreground"], "--popover-foreground": light["--popover-foreground"],
    "--primary": light["--primary"], "--secondary": `${spec.a} ${S(30)}% 94%`, "--secondary-foreground": light["--foreground"],
    "--muted": `${spec.a} ${S(28)}% 94%`, "--muted-foreground": light["--muted-foreground"],
    "--accent": light["--accent"], "--accent-foreground": light["--accent-foreground"], "--brand": light["--brand"],
    "--border": `${spec.a} ${S(22)}% 86%`, "--input": light["--input"], "--ring": light["--ring"],
  };
  return `:root{${decl(light)}}.dark{${decl(darkTokens(spec))}}.auth-card{${decl(card)}}`;
}

/** The swatch colours for a value, for drawing the picker: the deep colour and the light one. */
export function swatch(value) {
  const { h, a, k } = themeSpec(value);
  const S = (x) => Math.round(x * k);
  return { deep: `hsl(${h} ${S(62)}% 20%)`, light: `hsl(${a} ${S(56)}% 79%)` };
}

const STYLE_ID = "aag-theme-colour";

/** Puts a theme colour on the page. The default green needs nothing (it is what the stylesheet already says). */
export function applyThemeColour(value, doc = typeof document === "undefined" ? undefined : document) {
  if (!doc) return;
  const existing = doc.getElementById(STYLE_ID);
  if (!isThemeValue(value) || value === DEFAULT_THEME) {
    existing?.remove();
    return;
  }
  const el = existing || Object.assign(doc.createElement("style"), { id: STYLE_ID });
  el.textContent = buildThemeCss(value);
  if (!existing) doc.head.appendChild(el);
}

export function readCachedThemeColour(storage) {
  try {
    const v = storage?.getItem(THEME_CACHE_KEY);
    return isThemeValue(v) ? v : null;
  } catch {
    return null;
  }
}

export function writeCachedThemeColour(storage, value) {
  try {
    if (isThemeValue(value)) storage?.setItem(THEME_CACHE_KEY, value);
  } catch {
    // remembering is only a convenience: it stops the old colour flashing while the settings load
  }
}

const browserStorage = () => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};
export const applyRememberedThemeColour = () => applyThemeColour(readCachedThemeColour(browserStorage()) ?? DEFAULT_THEME);
export function adoptThemeColour(value) {
  applyThemeColour(value);
  writeCachedThemeColour(browserStorage(), isThemeValue(value) ? value : DEFAULT_THEME);
}
