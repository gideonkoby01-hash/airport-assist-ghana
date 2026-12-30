import test from "node:test";
import assert from "node:assert/strict";
import { matchesSearch, filterPeople } from "./pickerSearch.js";

const kofi = { id: "1", full_name: "Kofi Mensah", phone_number: "024 412 3456" };
const ama = { id: "2", full_name: "Ama Owusu-Ansah", phone_number: "+233 55 987 6543" };
const efua = { id: "3", full_name: "Éfua Boateng", phone_number: "" };
const all = [kofi, ama, efua];

test("empty search keeps everyone", () => {
  assert.equal(filterPeople(all, "").length, 3);
  assert.equal(filterPeople(all, "   ").length, 3);
});
test("finds by part of a name, any capitals", () => {
  assert.deepEqual(filterPeople(all, "ko").map((p) => p.id), ["1"]);
  assert.deepEqual(filterPeople(all, "OWUSU").map((p) => p.id), ["2"]);
});
test("every word must match, in any order", () => {
  assert.deepEqual(filterPeople(all, "mensah kofi").map((p) => p.id), ["1"]);
  assert.deepEqual(filterPeople(all, "kofi owusu").map((p) => p.id), []);
});
test("ignores accents", () => {
  assert.deepEqual(filterPeople(all, "efua").map((p) => p.id), ["3"]);
});
test("finds by phone number however it is written", () => {
  assert.deepEqual(filterPeople(all, "0244").map((p) => p.id), ["1"]);
  assert.deepEqual(filterPeople(all, "024 412").map((p) => p.id), ["1"]);
  assert.deepEqual(filterPeople(all, "3456").map((p) => p.id), ["1"]);
  assert.deepEqual(filterPeople(all, "055987").map((p) => p.id), ["2"]);
  assert.deepEqual(filterPeople(all, "+233559").map((p) => p.id), ["2"]);
});
test("a person with no phone is still found by name and never crashes", () => {
  assert.equal(matchesSearch({ full_name: "X" }, "x"), true);
  assert.equal(matchesSearch({ full_name: "X" }, "0244"), false);
});
