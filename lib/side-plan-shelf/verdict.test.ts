// The verdict matrix (spec criterion 5): the engine's honesty is the
// product — one fixture per case, run against computeVerdict directly.
// The full output is the evidence; failures quote the comparison record.

import { test } from "node:test";
import assert from "node:assert/strict";
import { computeVerdict } from "./engine";
import { flexibilityRow, floorRow, gripRow, transfersRow, walkingRow } from "./fixtures";

test("criterion 5a: one variable improved, rest equal → progress", () => {
  const row = gripRow();
  const { comparison, any_improvement } = computeVerdict(row,
    { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 },
    { right_hold_seconds: 25, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
  assert.equal(any_improvement, true);
  assert.deepEqual(comparison.map((c) => c.improved), [true, false, false]);
});

test("criterion 5b: all equal → no improvement (equal is not improvement)", () => {
  const row = gripRow();
  const { any_improvement } = computeVerdict(row,
    { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 },
    { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
  assert.equal(any_improvement, false);
});

test("criterion 5c: a lower-better variable decreased → progress", () => {
  const row = walkingRow();
  const { comparison, any_improvement } = computeVerdict(row,
    { route_time: 600, rests_count: 2 },
    { route_time: 540, rests_count: 2 });
  assert.equal(any_improvement, true);
  assert.equal(comparison[0].improved, true);
});

test("criterion 5d: Transfers support improved with control no worse → progress", () => {
  const row = transfersRow();
  const { comparison, any_improvement } = computeVerdict(row,
    { car_support_level: 3, car_pauses_and_steps: 4, car_control_rating: 1, bed_support_level: 2, bed_pauses_and_steps: 3, bed_control_rating: 2 },
    { car_support_level: 2, car_pauses_and_steps: 4, car_control_rating: 1, bed_support_level: 2, bed_pauses_and_steps: 3, bed_control_rating: 2 });
  assert.equal(any_improvement, true);
  assert.equal(comparison.find((c) => c.variable_id === "car_support_level")!.improved, true);
});

test("criterion 5e: Transfers support improved with control worse → that variable does not count", () => {
  const row = transfersRow();
  const { comparison, any_improvement } = computeVerdict(row,
    { car_support_level: 3, car_pauses_and_steps: 4, car_control_rating: 2, bed_support_level: 2, bed_pauses_and_steps: 3, bed_control_rating: 2 },
    { car_support_level: 2, car_pauses_and_steps: 4, car_control_rating: 1, bed_support_level: 2, bed_pauses_and_steps: 3, bed_control_rating: 2 });
  const support = comparison.find((c) => c.variable_id === "car_support_level")!;
  assert.equal(support.improved, false);
  assert.match(support.note ?? "", /control_rating is worse/);
  assert.equal(any_improvement, false); // nothing else improved → the verdict is no improvement
});

test("criterion 5f: Floor Get-Up composite — stages at least baseline with seconds lower → progress", () => {
  const row = floorRow();
  const ok = computeVerdict(row,
    { controlled_descent_stage: 2, controlled_rise_stage: 2, floor_transition_seconds: 120 },
    { controlled_descent_stage: 2, controlled_rise_stage: 3, floor_transition_seconds: 100 });
  assert.equal(ok.any_improvement, true);
  // And the guard bites: seconds lower but a stage BELOW baseline → the
  // seconds do not count (the stages themselves did not improve either).
  const guarded = computeVerdict(row,
    { controlled_descent_stage: 2, controlled_rise_stage: 2, floor_transition_seconds: 120 },
    { controlled_descent_stage: 1, controlled_rise_stage: 2, floor_transition_seconds: 100 });
  const secs = guarded.comparison.find((c) => c.variable_id === "floor_transition_seconds")!;
  assert.equal(secs.improved, false);
  assert.match(secs.note ?? "", /composite_rule/);
  assert.equal(guarded.any_improvement, false);
});

test("criterion 5g: a tracking-only variable improving alone → no progress", () => {
  const row = flexibilityRow();
  const { comparison, any_improvement } = computeVerdict(row,
    { right_reach_inches: 2, left_reach_inches: 2, back_scratch_inches: -6 },
    { right_reach_inches: 2, left_reach_inches: 2, back_scratch_inches: -2 });
  assert.equal(any_improvement, false);
  assert.equal(comparison.length, 2); // the tracking-only number never enters the comparison
});

test("resolution: sub-resolution movement is not improvement", () => {
  const row = flexibilityRow();
  const { any_improvement } = computeVerdict(row,
    { right_reach_inches: 2, left_reach_inches: 2, back_scratch_inches: 0 },
    { right_reach_inches: 2.2, left_reach_inches: 2, back_scratch_inches: 0 });
  assert.equal(any_improvement, false); // 2.2 quantizes to 2.0 at 0.5in resolution
});
