import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THEME_PRESETS, DEFAULT_THEME, isThemeValue, hexToHsl, themeSpec, buildThemeCss, swatch, applyThemeColour, readCachedThemeColour, writeCachedThemeColour, THEME_CACHE_KEY } from './themeColour.js';

const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, v) }; };
// a tiny stand-in for the page, enough for the style tag
function fakeDoc() {
  const nodes = [];
  return { head: { appendChild: (n) => { nodes.push(n); n.remove = () => nodes.splice(nodes.indexOf(n), 1); } }, getElementById: (id) => nodes.find((n) => n.id === id) ?? null, createElement: () => ({}), nodes };
}

test('the ready-made colours and custom hex colours are valid; anything else is not', () => {
  for (const p of THEME_PRESETS) assert.equal(isThemeValue(p.key), true, p.key);
  for (const v of ['#1b7f4f', '#FFFFFF', '#000000']) assert.equal(isThemeValue(v), true, v);
  for (const v of ['', 'pink', '#fff', '#12345', '#1234567', '1b7f4f', null, undefined, 'javascript:alert(1)', 'green; }body{display:none']) assert.equal(isThemeValue(v), false, String(v));
  assert.equal(DEFAULT_THEME, 'green');
});

test('the preset keys match the ones the server accepts', () => {
  const src = readFileSync(new URL('../../supabase/functions/_shared/settingsRegistry.ts', import.meta.url), 'utf8');
  const list = /THEME_PRESET_KEYS = \[([^\]]*)\]/.exec(src)[1].match(/'([a-z]+)'/g).map((s) => s.replace(/'/g, ''));
  assert.deepEqual(list, THEME_PRESETS.map((p) => p.key));
});

test('hex colours become a hue and a saturation', () => {
  assert.equal(Math.round(hexToHsl('#ff0000').h), 0);
  assert.equal(Math.round(hexToHsl('#00ff00').h), 120);
  assert.equal(Math.round(hexToHsl('#0000ff').h), 240);
  assert.equal(hexToHsl('#808080').s, 0);
});

test('a ready-made colour uses its two hues; a custom colour its own hue, with a grey pick staying quiet', () => {
  assert.deepEqual(themeSpec('blue'), { h: 214, a: 198, k: 1 });
  assert.deepEqual(themeSpec('nonsense'), { h: 153, a: 130, k: 1 });
  const vivid = themeSpec('#2f78c4');
  assert.equal(vivid.h, vivid.a);
  assert.ok(vivid.h > 200 && vivid.h < 225);
  assert.ok(themeSpec('#8a8f8c').k < 0.5, 'a near-grey stays muted');
});

test('the stylesheet sets the light, dark and sign-in tokens, and only safe characters appear in it', () => {
  const css = buildThemeCss('blue');
  for (const piece of [':root{', '.dark{', '.auth-card{', '--primary:214 62% 20%;', '--accent:198 56% 79%;', '--sidebar-background:198 40% 90%;', '--primary:198 54% 72%;']) assert.ok(css.includes(piece), piece);
  assert.match(css, /^[\w\s:;{}.\-%,]+$/);
  assert.notEqual(buildThemeCss('gold'), buildThemeCss('plum'));
});

test('applying a colour adds one style tag, replaces it on the next change, and the default green removes it', () => {
  const doc = fakeDoc();
  applyThemeColour('blue', doc);
  assert.equal(doc.nodes.length, 1);
  assert.ok(doc.nodes[0].textContent.includes('214'));
  applyThemeColour('#2f78c4', doc);
  assert.equal(doc.nodes.length, 1);
  applyThemeColour('green', doc);
  assert.equal(doc.nodes.length, 0);
  applyThemeColour('rubbish', doc);
  assert.equal(doc.nodes.length, 0);
});

test('the swatch gives a deep and a light colour', () => {
  assert.deepEqual(swatch('green'), { deep: 'hsl(153 62% 20%)', light: 'hsl(130 56% 79%)' });
});

test('the chosen colour is remembered so it does not flash while settings load', () => {
  const s = memory();
  assert.equal(readCachedThemeColour(s), null);
  writeCachedThemeColour(s, 'teal');
  assert.equal(readCachedThemeColour(s), 'teal');
  writeCachedThemeColour(s, 'bad value');
  assert.equal(readCachedThemeColour(s), 'teal');
  s.setItem(THEME_CACHE_KEY, '<script>');
  assert.equal(readCachedThemeColour(s), null);
  assert.equal(readCachedThemeColour(undefined), null);
});
