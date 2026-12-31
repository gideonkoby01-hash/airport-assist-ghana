// Date and time ranges for the Sales and Customers screens. Times are Ghana time (= UTC). A range is a first and last day with a
// time on each, written YYYY-MM-DD and HH:MM; an empty date means "no limit" on that side.
const addDays = (date, days) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const START = "00:00";
const END = "23:59";
const day = (from, to) => ({ from, fromTime: START, to, toTime: END });

export const SALES_PRESETS = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "week", label: "Last 7 days" },
  { key: "month", label: "This month" },
  { key: "d30", label: "Last 30 days" },
  { key: "year", label: "This year" },
  { key: "all", label: "All time" },
];

/** The range for a preset, given today's date. "all" has no limits. */
export function presetRange(key, today) {
  switch (key) {
    case "today": return day(today, today);
    case "yesterday": { const y = addDays(today, -1); return day(y, y); }
    case "week": return day(addDays(today, -6), today);
    case "month": return day(`${today.slice(0, 8)}01`, today);
    case "d30": return day(addDays(today, -29), today);
    case "year": return day(`${today.slice(0, 5)}01-01`, today);
    default: return day("", "");
  }
}

/** Which preset (if any) a range is exactly, so the right button stays lit. */
export function presetFor(range, today) {
  return SALES_PRESETS.find((p) => {
    const r = presetRange(p.key, today);
    return r.from === range.from && r.to === range.to && (!r.from || (r.fromTime === range.fromTime && r.toTime === range.toTime));
  })?.key ?? "custom";
}

/** The range as exact moments for the database. A missing date means no limit; a missing time means the whole day. The last
 *  minute includes all of its seconds (23:59 runs to 23:59:59.999). */
export function rangeToIso(range) {
  const from = range.from ? `${range.from}T${range.fromTime || START}:00.000Z` : "";
  const to = range.to ? `${range.to}T${range.toTime || END}:59.999Z` : "";
  return { from, to };
}

/** True when the first moment is after the last, so the screen can say so instead of showing nothing. */
export function rangeIsBackwards(range) {
  const { from, to } = rangeToIso(range);
  return !!from && !!to && from > to;
}
