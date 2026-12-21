// S-A14b acceptance: Balance & Bone renders two short sessions
// on the engine beside Flagship, and its test definition carries
// authored conditions for BOTH variables on the membership
// 12-week cadence (Decision 2's second leg).

import { test } from "node:test";
import assert from "node:assert/strict";
import { BALANCE_BONE_TEMPLATE } from "./balance-bone";
import { renderDay } from "./engine";
import { TODAY, TOP_MEMBER } from "./mock";

test("the session renders on the engine, both threads present, nothing blocked for a home-setup member", () => {
  const day = renderDay(TOP_MEMBER, BALANCE_BONE_TEMPLATE, "session", TODAY);
  assert.equal(day.blocked, null);
  assert.ok(day.entries.length >= 7, "the session carries its full set");
  const ids = day.entries.map((e) => e.exercise.id);
  assert.ok(ids.includes("tandem-stance-hold"), "balance thread present");
  assert.ok(ids.includes("supported-single-leg-hold"), "single-leg thread present");
  assert.ok(ids.includes("low-step-up"), "bone-loading thread present");
  assert.ok(ids.includes("sit-to-stand"), "sit-to-stand power present");
  assert.ok(ids.includes("supported-stepping"), "stepping work present");
  assert.ok(day.total_seconds <= 15 * 60, `the session is short (rendered ${day.total_seconds}s)`);
});

test("the test definition: both variables carry authored conditions; the cadence is the membership 12 weeks", () => {
  const td = BALANCE_BONE_TEMPLATE.test_definition;
  assert.ok(td);
  assert.equal(td.variables.length, 2);
  for (const v of td.variables) {
    assert.ok(v.conditions && v.conditions.length > 20, `${v.name} carries stated conditions`);
    assert.match(v.conditions, /locked at baseline/);
  }
  assert.match(td.retest_timing, /12 weeks/);
  assert.match(td.baseline_timing, /first Balance & Bone week/);
  assert.equal(BALANCE_BONE_TEMPLATE.block_weeks, 12);
  assert.equal(BALANCE_BONE_TEMPLATE.kind, "membership_block");
});
