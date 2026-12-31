import test from "node:test";
import assert from "node:assert/strict";
import { pivotSales, periodLabel, pivotCsvRows } from "./salesPivot.js";

const sellers = [{ seller_id: "a", seller: "Ama" }, { seller_id: "b", seller: "Kojo" }, { seller_id: "online", seller: "Online" }];
const cells = [
  { period: "2026-12-29", seller_id: "a", sales: 1400, bookings: 2, collected: 1400 },
  { period: "2026-12-29", seller_id: "b", sales: 100, bookings: 1, collected: 100 },
  { period: "2026-12-30", seller_id: "a", sales: "700", bookings: 1, collected: 200 },
  { period: "2026-12-30", seller_id: "online", sales: 700, bookings: 1, collected: 0 },
];

test("one row per period, newest first, one column per supervisor", () => {
  const p = pivotSales(cells, sellers);
  assert.deepEqual(p.columns.map((c) => c.name), ["Ama", "Kojo", "Online"]);
  assert.deepEqual(p.rows.map((r) => r.period), ["2026-12-30", "2026-12-29"]);
  assert.equal(p.rows[1].cells.a.sales, 1400);
  assert.equal(p.rows[1].cells.online, undefined);   // a supervisor with no sales that day has no cell
});
test("row totals and column totals add up (and text numbers from the database are read as numbers)", () => {
  const p = pivotSales(cells, sellers);
  assert.equal(p.rows[0].sales, 1400);
  assert.equal(p.rows[0].collected, 200);
  assert.equal(p.rows[1].bookings, 3);
  assert.equal(p.totals.sales, 2900);
  assert.equal(p.totals.bySeller.a.sales, 2100);
  assert.equal(p.totals.bySeller.a.bookings, 3);
  assert.equal(p.totals.bySeller.b.sales, 100);
});
test("nothing in, an empty table out", () => {
  const p = pivotSales([], []);
  assert.deepEqual(p.rows, []);
  assert.equal(p.totals.sales, 0);
});
test("period names for a day, a week and a month", () => {
  assert.equal(periodLabel("2026-12-30", "day"), "Wed 30 Dec 2026");
  assert.equal(periodLabel("2026-12-28", "week"), "Week of 28 Dec to 3 Jan 2027");
  assert.equal(periodLabel("2026-12-01", "month"), "December 2026");
  assert.equal(periodLabel("", "day"), "—");
});
test("CSV rows carry a column per supervisor and the totals", () => {
  const rows = pivotCsvRows(pivotSales(cells, sellers), "day");
  assert.equal(rows.length, 2);
  assert.equal(rows[1].period, "Tue 29 Dec 2026");
  assert.equal(rows[1].s_a, 1400);
  assert.equal(rows[1].s_online, 0);
  assert.equal(rows[1].total, 1500);
  assert.equal(rows[1].bookings, 3);
});
