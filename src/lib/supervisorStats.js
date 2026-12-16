import { shiftDays } from "./finance.js";

// A supervisor's own numbers (from the database function supervisor_my_stats, one row per day), added up for today, this week
// (Monday to Sunday) and this month. Days are UTC days, which is Ghana time.

const n = (x) => Number(x) || 0;

/** The Monday of the week that holds `iso` (YYYY-MM-DD). */
export function weekStart(iso) {
  const weekday = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 is Sunday
  return shiftDays(iso, -((weekday + 6) % 7));
}

/** The first day of the month that holds `iso`. */
export const monthStart = (iso) => `${String(iso).slice(0, 7)}-01`;

/** The earliest day the panel needs: the start of the month or the last 14 days, whichever is earlier. */
export function statsFrom(today) {
  const a = monthStart(today);
  const b = shiftDays(today, -13);
  return a < b ? a : b;
}

const empty = () => ({ passengers: 0, sales: 0, served: 0, commission: 0, commissionCount: 0 });

function add(total, row) {
  total.passengers += n(row.passengers_sold);
  total.sales += n(row.sales);
  total.served += n(row.meet_assist_served);
  total.commission += n(row.commission);
  total.commissionCount += n(row.commission_count);
  return total;
}

/**
 * Today, this week and this month, plus the last 14 days for the chart.
 * @param {Array<Record<string, any>>} rows rows of supervisor_my_stats, each with a `day`
 * @param {string} today YYYY-MM-DD
 */
export function summarise(rows, today) {
  const list = Array.isArray(rows) ? rows : [];
  const wk = weekStart(today);
  const mo = monthStart(today);
  const out = { today: empty(), week: empty(), month: empty(), days: [] };
  for (const r of list) {
    const day = String(r.day).slice(0, 10);
    if (day > today) continue;
    if (day === today) add(out.today, r);
    if (day >= wk) add(out.week, r);
    if (day >= mo) add(out.month, r);
  }
  const byDay = new Map(list.map((r) => [String(r.day).slice(0, 10), r]));
  for (let i = 13; i >= 0; i--) {
    const day = shiftDays(today, -i);
    const r = byDay.get(day) || {};
    out.days.push({ day, passengers: n(r.passengers_sold), served: n(r.meet_assist_served), commission: n(r.commission) });
  }
  return out;
}
