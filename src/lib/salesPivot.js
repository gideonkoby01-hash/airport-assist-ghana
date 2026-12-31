// Sales per supervisor per day, week or month, laid out as a table: one row per period, one column per supervisor.
// `cells` come from the database as [{ period, seller_id, seller, bookings, sales, collected }], `sellers` as the people (biggest first).
const num = (v) => Number(v) || 0;

export function pivotSales(cells, sellers) {
  const columns = (sellers || []).map((s) => ({ id: s.seller_id, name: s.seller }));
  const byPeriod = new Map();
  for (const c of cells || []) {
    if (!byPeriod.has(c.period)) byPeriod.set(c.period, { period: c.period, cells: {}, sales: 0, collected: 0, bookings: 0 });
    const row = byPeriod.get(c.period);
    row.cells[c.seller_id] = { sales: num(c.sales), bookings: num(c.bookings), collected: num(c.collected) };
    row.sales += num(c.sales);
    row.collected += num(c.collected);
    row.bookings += num(c.bookings);
  }
  const rows = [...byPeriod.values()].sort((a, b) => (a.period < b.period ? 1 : -1));   // newest first
  const totals = { sales: 0, collected: 0, bookings: 0, bySeller: {} };
  for (const r of rows) {
    totals.sales += r.sales;
    totals.collected += r.collected;
    totals.bookings += r.bookings;
    for (const [id, c] of Object.entries(r.cells)) {
      const t = (totals.bySeller[id] ||= { sales: 0, bookings: 0, collected: 0 });
      t.sales += c.sales;
      t.bookings += c.bookings;
      t.collected += c.collected;
    }
  }
  return { columns, rows, totals };
}

const addDays = (date, days) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const fmt = (date, opts) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" }).replace(",", "");

/** A readable name for a period: a day, a Monday-to-Sunday week, or a month. `period` is the first day, YYYY-MM-DD. */
export function periodLabel(period, group) {
  if (!period) return "—";
  if (group === "month") return fmt(period, { month: "long", year: "numeric" });
  if (group === "week") return `Week of ${fmt(period, { day: "numeric", month: "short" })} to ${fmt(addDays(period, 6), { day: "numeric", month: "short", year: "numeric" })}`;
  return fmt(period, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/** The table as CSV rows: Period, each supervisor's sales, then the period's total sales, money taken and number of sales. */
export function pivotCsvRows(pivot, group) {
  return pivot.rows.map((r) => ({
    period: periodLabel(r.period, group),
    ...Object.fromEntries(pivot.columns.map((c) => [`s_${c.id}`, r.cells[c.id]?.sales ?? 0])),
    total: r.sales, collected: r.collected, bookings: r.bookings,
  }));
}
