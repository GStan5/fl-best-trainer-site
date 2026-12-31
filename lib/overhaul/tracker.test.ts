// Unit tests for the Wave 1 tracker logic (lib/overhaul/tracker.ts).
// Pure data checks — no DB, no network. Run with: npm test (node --test).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  entriesPerWorkout,
  stepWeight,
  stepReps,
  loyaltyLine,
} from "./tracker.ts";
import { overhaulConfig } from "./config.ts";

test("entries per finished workout follow L-02 rates; earners ride at premium (L-03)", () => {
  assert.equal(entriesPerWorkout("free"), 1);
  assert.equal(entriesPerWorkout("member"), 3);
  assert.equal(entriesPerWorkout("premium"), 5);
  assert.equal(entriesPerWorkout("earner"), 5);
  assert.equal(overhaulConfig.entries.freeWeeklyCap, 3); // free: max 3/week
});

test("the logger's steppers move by the config step and never go below zero", () => {
  assert.equal(overhaulConfig.tracker.weightStepLb, 5); // spec: 5 lb taps
  assert.equal(stepWeight(40, 1), 45);
  assert.equal(stepWeight(40, -1), 35);
  assert.equal(stepWeight(0, -1), 0);
  assert.equal(stepReps(8, -1), 7); // Gavin's example: 8 planned, 7 done, one minus tap
  assert.equal(stepReps(8, 1), 9);
  assert.equal(stepReps(0, -1), 0);
});

test("the method steps and effort options are the spec's words, from config", () => {
  assert.deepEqual(
    overhaulConfig.method.steps.map((s) => s.name),
    ["Stretch", "Initiate", "Squeeze", "Stretch back out"]
  );
  assert.match(overhaulConfig.method.steps[2].cue, /Hold at the end of the movement/);
  assert.match(overhaulConfig.method.controlLine, /in control of the weight the whole time/);
  assert.deepEqual([...overhaulConfig.tracker.effortOptions], [
    "Easy",
    "Medium",
    "Hard",
  ]);
});

test("progression lanes: form lane never goes heavy (method spec)", () => {
  assert.deepEqual(overhaulConfig.progression.formLane, {
    sets: 3,
    repsMin: 10,
    repsMax: 12,
  });
  assert.deepEqual(overhaulConfig.progression.heavierLane, { sets: 3, reps: 8 });
});

test("loyalty line: one line — tier + distance to next tier on her best track (F-08)", () => {
  // The seeded member: no line crossed yet; pounds is her closest track.
  const line = loyaltyLine({ books: 18, reps: 5400, pounds: 87600 });
  assert.equal(line.tierName, null);
  assert.equal(line.nextTierName, "First Light");
  assert.equal(line.bestTrack, "pounds");
  assert.equal(line.remaining, 12400);
  // TPR-T10 (Look-Over pass set #2 on /overhaul/today): the unit word is
  // "pounds" — one spelling on her surface, never "lb" — and the line
  // carries the share of the way she has earned (87,600 of 100,000),
  // which the page renders as the loyalty line's progress-first lead.
  assert.equal(line.unit, "pounds");
  assert.equal(Math.round(line.share * 100), 88);
});

test("loyalty line: a tier unlocks when ANY track reaches its line (L-08)", () => {
  // Books crosses tier 2 (75) while pounds is closest to the tier-3 line.
  const line = loyaltyLine({ books: 80, reps: 100, pounds: 600000 });
  assert.equal(line.tierName, "Daybreak");
  assert.equal(line.nextTierName, "Sunrise");
  assert.equal(line.bestTrack, "pounds");
  assert.equal(line.remaining, 75000); // 675,000 − 600,000
});
