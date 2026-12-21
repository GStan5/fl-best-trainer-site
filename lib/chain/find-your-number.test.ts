// S-G3 acceptance (the plan's DoD walks): a completer renders
// the test with per-variable conditions + the carry load; a
// Q6-positive session gets doctor-first and never the test; a
// direct untriaged arrival renders triage; a stale (prior
// session) Q6 record re-asks Q6 at render; an expired
// in-account screen re-screens first; a Q5-positive/Q6-negative
// session sees the doctor recommendation ON the test page.

import { test } from "node:test";
import assert from "node:assert/strict";
import { findYourNumberRender, recordTestResult, type TriageState } from "./find-your-number";

const NOW = new Date("2027-01-15T10:00:00Z").getTime();
const base: TriageState = { q6_positive: false, q5_positive: false, session_id: "s-1", in_account_screen: null };

test("fresh Q6-negative renders the test — conditions per variable, carry load stated", () => {
  const r = findYourNumberRender(base, "s-1", NOW);
  assert.equal(r.kind, "test");
  if (r.kind !== "test") return;
  assert.equal(r.variables.length, 3);
  for (const v of r.variables) assert.ok(v.conditions.length > 10, `${v.name} renders its stated conditions`);
  assert.match(r.carry_load, /10–15 lb per hand/);
  assert.equal(r.doctor_recommendation, null);
});

test("Q6-positive: doctor-first, never the test", () => {
  assert.deepEqual(findYourNumberRender({ ...base, q6_positive: true }, "s-1", NOW), { kind: "doctor_first", reason: "q6_positive" });
});

test("untriaged direct arrival renders the triage path, not the test", () => {
  assert.deepEqual(
    findYourNumberRender({ q6_positive: null, q5_positive: false, session_id: null, in_account_screen: null }, "s-9", NOW),
    { kind: "triage", reason: "untriaged" },
  );
});

test("stale triage: a prior session's Q6 record re-asks Q6 at render", () => {
  assert.deepEqual(findYourNumberRender(base, "s-2", NOW), { kind: "triage", reason: "stale_triage" });
});

test("the in-account screen: valid renders; expired re-screens first (D-07)", () => {
  const valid = { ...base, q6_positive: null, session_id: null, in_account_screen: { valid_until: "2027-02-01T00:00:00Z" } };
  assert.equal(findYourNumberRender(valid, "s-9", NOW).kind, "test");
  const expired = { ...valid, in_account_screen: { valid_until: "2027-01-01T00:00:00Z" } };
  assert.deepEqual(findYourNumberRender(expired, "s-9", NOW), { kind: "rescreen_first", reason: "screen_expired" });
});

test("Q5-positive / Q6-negative: the doctor recommendation renders on the test page itself", () => {
  const r = findYourNumberRender({ ...base, q5_positive: true }, "s-1", NOW);
  assert.equal(r.kind, "test");
  if (r.kind !== "test") return;
  assert.match(r.doctor_recommendation ?? "", /recommended before testing/);
});

test("a completer's result lands on the record and pre-fills onboarding's baseline scheduling", () => {
  const out = recordTestResult({ person_id: "p-1", values: { chair_stands: 9 }, now: NOW });
  assert.equal(out.prefills_onboarding_baseline, true);
  assert.equal(out.values.chair_stands, 9);
});
