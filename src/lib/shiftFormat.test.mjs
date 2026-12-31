import test from "node:test";
import assert from "node:assert/strict";
import { currentShift, shiftSpan, formatShiftRange, shiftLabel, shiftHasEnded } from "./shiftFormat.js";

test("the shift a moment falls in: morning is 06:00 to 18:00, night is 18:00 to 06:00", () => {
  assert.deepEqual(currentShift(new Date("2026-12-30T06:00:00Z")), { period: "2026-12-30", shift: "morning" });
  assert.deepEqual(currentShift(new Date("2026-12-30T17:59:59Z")), { period: "2026-12-30", shift: "morning" });
  assert.deepEqual(currentShift(new Date("2026-12-30T18:00:00Z")), { period: "2026-12-30", shift: "night" });
  assert.deepEqual(currentShift(new Date("2026-12-30T23:30:00Z")), { period: "2026-12-30", shift: "night" });
});
test("after midnight the night shift still belongs to the day it started", () => {
  assert.deepEqual(currentShift(new Date("2026-12-31T00:00:00Z")), { period: "2026-12-30", shift: "night" });
  assert.deepEqual(currentShift(new Date("2026-12-31T05:59:00Z")), { period: "2026-12-30", shift: "night" });
  assert.deepEqual(currentShift(new Date("2027-01-01T02:00:00Z")), { period: "2026-12-31", shift: "night" });
});
test("a morning shift is one day, a night shift ends the next morning", () => {
  assert.deepEqual(shiftSpan({ shift: "morning", period: "2026-12-29" }), { startDate: "2026-12-29", startTime: "06:00", endDate: "2026-12-29", endTime: "18:00" });
  assert.deepEqual(shiftSpan({ shift: "night", period: "2026-12-31" }), { startDate: "2026-12-31", startTime: "18:00", endDate: "2027-01-01", endTime: "06:00" });
});
test("the times a report carries win over the standard hours", () => {
  assert.deepEqual(shiftSpan({ shift: "morning", period: "2026-12-29", start: "2026-12-29T07:00", end: "2026-12-29T19:00" }),
    { startDate: "2026-12-29", startTime: "07:00", endDate: "2026-12-29", endTime: "19:00" });
});
test("ranges read plainly, with both days for a night shift", () => {
  assert.match(formatShiftRange(shiftSpan({ shift: "morning", period: "2026-12-29" })), /Tue 29 Dec 2026, 06:00 to 18:00/);
  assert.match(formatShiftRange(shiftSpan({ shift: "night", period: "2026-12-29" })), /Tue 29 Dec 18:00 to Wed 30 Dec 06:00/);
});
test("labels work for stored reports, built reports and the review list", () => {
  assert.match(shiftLabel({ shift_type: "night", reporting_period_start: "2026-12-29" }), /^Night shift · Tue 29 Dec 18:00 to Wed 30 Dec 06:00$/);
  assert.match(shiftLabel({ shift_type: "morning", reporting_period_start: "2026-12-29", shift_start: "2026-12-29T06:00", shift_end: "2026-12-29T18:00" }), /^Morning shift · Tue 29 Dec 2026, 06:00 to 18:00$/);
  assert.match(shiftLabel({ shift_type: "night", period: "2026-12-29" }), /^Night shift/);
  assert.equal(shiftLabel({ shift_type: "night" }), "Night shift");
  assert.equal(shiftLabel(null), "—");
});
test("a shift has ended only once its last moment has passed", () => {
  const night = shiftSpan({ shift: "night", period: "2026-12-29" });
  assert.equal(shiftHasEnded(night, new Date("2026-12-30T05:59:00Z")), false);
  assert.equal(shiftHasEnded(night, new Date("2026-12-30T06:00:00Z")), true);
});
