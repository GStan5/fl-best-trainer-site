// Tests for the retest flow's pure display logic (retest-flow.ts).
// The verdict rule itself is the engine's retestVerdict — these tests pin
// that the flow uses it faithfully, plus the flow's own input policy:
// clamp-with-flag on caps, reject on structural problems, whole rounding.
// Run with the skeleton suite (see engine.test.ts header).

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRetestResult, normaliseTestValues } from "./retest-flow";
import { FLAGSHIP_TEMPLATE } from "./data";

const DEF = FLAGSHIP_TEMPLATE.test_definition!;
// Flagship variables, in definition order:
//   0 Chair stands in 30 seconds (reps, higher_better, no cap)
//   1 Single-leg stand, each leg (seconds, higher_better, cap 60)
//   2 Farmer carry hold-and-walk (steps, higher_better, no cap)

test("retest flow: improvement on ONE variable only → progress, guarantee does not pay", () => {
  const r = buildRetestResult(DEF, [12, 20, 40], [15, 20, 40]);
  assert.equal(r.anyImprovement, true);
  assert.equal(r.guaranteePays, false);
  assert.deepEqual(r.rows.map((x) => x.outcome), ["better", "same", "same"]);
  assert.deepEqual(r.rows.map((x) => x.improved), [true, false, false]);
  // Rows carry the member's own numbers and the definition's names/units.
  assert.equal(r.rows[0].name, "Chair stands in 30 seconds");
  assert.equal(r.rows[0].unit, "reps");
  assert.equal(r.rows[0].baseline, 12);
  assert.equal(r.rows[0].retest, 15);
});

test("retest flow: all flat → no progress, guarantee pays", () => {
  const r = buildRetestResult(DEF, [12, 20, 40], [12, 20, 40]);
  assert.equal(r.anyImprovement, false);
  assert.equal(r.guaranteePays, true);
  assert.deepEqual(r.rows.map((x) => x.outcome), ["same", "same", "same"]);
});

test("retest flow: one variable worse but another better → progress, guarantee does not pay", () => {
  const r = buildRetestResult(DEF, [12, 20, 40], [10, 25, 38]);
  assert.equal(r.anyImprovement, true);
  assert.equal(r.guaranteePays, false);
  assert.deepEqual(r.rows.map((x) => x.outcome), ["lower", "better", "lower"]);
});

test("retest flow: all worse → guarantee pays", () => {
  const r = buildRetestResult(DEF, [12, 20, 40], [10, 15, 30]);
  assert.equal(r.anyImprovement, false);
  assert.equal(r.guaranteePays, true);
  assert.deepEqual(r.rows.map((x) => x.outcome), ["lower", "lower", "lower"]);
});

test("retest flow: cap handling — a value above the cap is clamped to it and flagged, never rejected", () => {
  // Single-leg stand caps at 60 seconds: a 75-second entry reads as 60.
  const r = buildRetestResult(DEF, [12, 50, 40], [12, 75, 40]);
  assert.equal(r.rows[1].retest, 60);
  assert.equal(r.rows[1].clamped, true);
  assert.equal(r.clamped, true);
  assert.equal(r.rows[1].outcome, "better"); // 60 still beats the 50 baseline
  assert.equal(r.rows[0].clamped, false);
  assert.equal(r.rows[2].clamped, false);
  // Clamping applies to the baseline side too, and a clamped-to-equal pair is "same".
  const both = buildRetestResult(DEF, [12, 90, 40], [12, 75, 40]);
  assert.equal(both.rows[1].baseline, 60);
  assert.equal(both.rows[1].retest, 60);
  assert.equal(both.rows[1].outcome, "same");
  // Exactly at the cap is not a clamp.
  const atCap = normaliseTestValues(DEF, [12, 60, 40]);
  assert.deepEqual(atCap.values, [12, 60, 40]);
  assert.deepEqual(atCap.clamped, [false, false, false]);
});

test("retest flow: whole-number rounding per the definition", () => {
  const r = buildRetestResult(DEF, [12, 20, 40], [14.6, 20, 40]);
  assert.equal(r.rows[0].retest, 15);
  assert.equal(r.rows[0].outcome, "better");
});

test("retest flow: structural problems are rejected — length mismatch, non-finite, negative", () => {
  assert.throws(() => buildRetestResult(DEF, [12, 20], [12, 20, 40]), /expected 3 test values, got 2/);
  assert.throws(() => buildRetestResult(DEF, [12, 20, 40], [12, 20, 40, 9]), /expected 3 test values, got 4/);
  assert.throws(() => buildRetestResult(DEF, [12, Number.NaN, 40], [12, 20, 40]), /not a finite number/);
  assert.throws(() => buildRetestResult(DEF, [12, 20, 40], [12, Number.POSITIVE_INFINITY, 40]), /not a finite number/);
  assert.throws(() => buildRetestResult(DEF, [12, -1, 40], [12, 20, 40]), /negative/);
});
