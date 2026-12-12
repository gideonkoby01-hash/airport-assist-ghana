// How wide a big number is, in ems, so its tile can set the size that makes it fit (see .figure-fit in index.css).
// The "GHS" prefix is small; each digit, comma or point is about half an em.
export function figureUnits(value) {
  const text = String(value ?? "");
  const m = text.match(/^GHS\s+(.*)$/);
  return m ? 1.9 + m[1].length * 0.52 : Math.max(2, text.length * 0.55);
}
