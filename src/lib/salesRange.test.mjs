import test from "node:test";
import assert from "node:assert/strict";
import { presetRange, presetFor, rangeToIso, rangeIsBackwards } from "./salesRange.js";

test("today and yesterday cover whole days", () => {
  assert.deepEqual(presetRange("today", "2026-12-30"), { from: "2026-12-30", fromTime: "00:00", to: "2026-12-30", toTime: "23:59" });
  assert.deepEqual(presetRange("yesterday", "2026-12-30"), { from: "2026-12-29", fromTime: "00:00", to: "2026-12-29", toTime: "23:59" });
});
test("last 7 days includes today and crosses a year end", () => {
  const r = presetRange("week", "2027-01-03");
  assert.equal(r.from, "2026-12-28");
  assert.equal(r.to, "2027-01-03");
});
test("this month starts on the 1st", () => {
  assert.equal(presetRange("month", "2026-12-30").from, "2026-12-01");
});
test("all time has no limits", () => {
  const r = presetRange("all", "2026-12-30");
  assert.equal(r.from, "");
  assert.equal(r.to, "");
  assert.deepEqual(rangeToIso(r), { from: "", to: "" });
});
test("yesterday across a month and leap day", () => {
  assert.equal(presetRange("yesterday", "2028-03-01").from, "2028-02-29");
});
test("the lit preset follows the range, and changing the time makes it custom", () => {
  assert.equal(presetFor(presetRange("today", "2026-12-30"), "2026-12-30"), "today");
  assert.equal(presetFor(presetRange("all", "2026-12-30"), "2026-12-30"), "all");
  assert.equal(presetFor({ ...presetRange("today", "2026-12-30"), fromTime: "08:00" }, "2026-12-30"), "custom");
  assert.equal(presetFor({ from: "2026-12-10", fromTime: "00:00", to: "2026-12-12", toTime: "23:59" }, "2026-12-30"), "custom");
});
test("a time of day narrows the range to the minute, and the last minute keeps its seconds", () => {
  assert.deepEqual(rangeToIso({ from: "2026-12-29", fromTime: "08:30", to: "2026-12-29", toTime: "16:45" }),
    { from: "2026-12-29T08:30:00.000Z", to: "2026-12-29T16:45:59.999Z" });
});
test("a missing time means the whole day", () => {
  assert.deepEqual(rangeToIso({ from: "2026-12-29", fromTime: "", to: "2026-12-29", toTime: "" }),
    { from: "2026-12-29T00:00:00.000Z", to: "2026-12-29T23:59:59.999Z" });
});
test("a range that ends before it starts is flagged", () => {
  assert.equal(rangeIsBackwards({ from: "2026-12-29", fromTime: "10:00", to: "2026-12-29", toTime: "09:00" }), true);
  assert.equal(rangeIsBackwards({ from: "2026-12-29", fromTime: "09:00", to: "2026-12-29", toTime: "09:00" }), false);
  assert.equal(rangeIsBackwards({ from: "", fromTime: "", to: "2026-12-29", toTime: "09:00" }), false);
});

test("last 30 days and this year", () => {
  assert.equal(presetRange("d30", "2026-12-30").from, "2026-12-01");
  assert.equal(presetRange("d30", "2027-01-05").from, "2026-12-07");
  assert.equal(presetRange("year", "2026-12-30").from, "2026-01-01");
  assert.equal(presetRange("year", "2026-12-30").to, "2026-12-30");
});
