import test from "node:test";
import assert from "node:assert/strict";
import { actionLabel, actorLabel, areaLabel, changesOf, subjectOf, summaryOf } from "./auditLog.js";

const update = {
  action: "UPDATE", table_name: "bookings", record_id: "x",
  before: { id: "x", reference: "AAG-001", status: "confirmed", amount_collected: 0, updated_date: "a", updated_by_id: "u" },
  after: { id: "x", reference: "AAG-001", status: "completed", amount_collected: 100, updated_date: "b", updated_by_id: "v" },
};

test("an update lists only the fields that changed, without bookkeeping fields", () => {
  const c = changesOf(update);
  assert.deepEqual(c.map((x) => x.field), ["status", "amount_collected"]);
  assert.equal(c[0].from, "confirmed");
  assert.equal(c[0].to, "completed");
  assert.equal(summaryOf(update), "Changed: status, amount collected");
});

test("subjects: a booking reference, a payment with its amount, an email, a setting key", () => {
  assert.equal(subjectOf(update), "AAG-001");
  assert.equal(subjectOf({ table_name: "payments", after: { booking_reference: "AAG-002", amount: 50 } }), "AAG-002 · GHS 50.00");
  assert.equal(subjectOf({ table_name: "profiles", before: { email: "a@b.com" } }), "a@b.com");
  assert.equal(subjectOf({ table_name: "app_settings", record_id: "porter_commission_per_passenger", after: { key: "porter_commission_per_passenger" } }), "porter_commission_per_passenger");
});

test("an added row shows what it was created with, empty values left out", () => {
  const c = changesOf({ action: "INSERT", after: { id: "1", name: "Lounge", note: "", count: 0, flag: true, tags: [] } });
  assert.deepEqual(c.map((x) => [x.field, x.to]), [["name", "Lounge"], ["count", "0"], ["flag", "yes"]]);
});

test("labels for areas and actions, with a fallback for ones it does not know", () => {
  assert.equal(areaLabel("porters"), "Porter");
  assert.equal(areaLabel("some_new_table"), "Some new table");
  assert.equal(actionLabel("DELETE"), "Removed");
  assert.equal(actionLabel("DATA_CLEARED"), "Cleared all data");
  assert.equal(actionLabel("FILE_VIEWED"), "File viewed");
});

test("who did it", () => {
  const users = new Map([["u1", { full_name: "Ama Admin", role: "admin" }]]);
  assert.deepEqual(actorLabel({ actor_id: "u1" }, users), { name: "Ama Admin", role: "admin" });
  assert.deepEqual(actorLabel({ actor_id: "zz", actor_role: "supervisor" }, users), { name: "Unknown user", role: "supervisor" });
  assert.deepEqual(actorLabel({ actor_id: null, actor_role: "sql_editor" }, users), { name: "Database owner", role: "" });
  assert.deepEqual(actorLabel({}, users), { name: "System", role: "" });
});

test("long values are cut short", () => {
  const c = changesOf({ action: "UPDATE", before: { note: "a" }, after: { note: "b".repeat(200) } });
  assert.ok(c[0].to.length <= 80);
});
