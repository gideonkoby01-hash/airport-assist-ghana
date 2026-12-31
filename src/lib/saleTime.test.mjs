import test from "node:test";
import assert from "node:assert/strict";
import { formatSaleTime } from "./saleTime.js";

test("shows day, month and the time in 24 hours", () => {
  assert.match(formatSaleTime("2026-12-29T14:05:00Z"), /29 Dec,? 14:05/);
});
test("can include the year", () => {
  assert.match(formatSaleTime("2026-12-29T09:07:00Z", { year: true }), /29 Dec 2026,? 09:07/);
});
test("shows Ghana (UTC) time, not the viewer's", () => {
  assert.match(formatSaleTime("2026-12-29T23:30:00Z"), /29 Dec,? 23:30/);
});
test("a missing or bad time shows a dash", () => {
  assert.equal(formatSaleTime(null), "—");
  assert.equal(formatSaleTime("nope"), "—");
});
