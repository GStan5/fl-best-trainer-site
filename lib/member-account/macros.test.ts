// S-A13b acceptance: per-meal records (no day roll-up as the
// record), photo+confirmation as one short action with the
// honest source label, negative numbers refused, and the
// 60-second median bound evidenced from the walk's own timings.

import { test } from "node:test";
import assert from "node:assert/strict";
import { entryTimeEvidence, logMeal, mealsFor, mealsOnDay } from "./macros";

const T0 = new Date("2027-02-01T12:00:00Z").getTime();

test("meals are the record: two meals on one day stay two meals", () => {
  const p = `p-${T0}-a`;
  logMeal(p, { label: "eggs + toast", protein_g: 24, carbs_g: 30, fat_g: 18, kcal: 380, photo_ref: "photo-1", entry_seconds: 41 }, T0);
  logMeal(p, { label: "chicken bowl", protein_g: 46, carbs_g: 52, fat_g: 14, kcal: 520, photo_ref: null, entry_seconds: 35 }, T0 + 3600_000);
  const all = mealsFor(p);
  assert.equal(all.length, 2);
  assert.equal(all[0].label, "chicken bowl"); // newest first
  assert.equal(mealsOnDay(p, "2027-02-01").length, 2);
  // The photo meal is photo_confirmed — the numbers are the
  // member's confirmed numbers, never a photo "reading".
  assert.equal(all[1].source, "photo_confirmed");
  assert.equal(all[0].source, "manual");
});

test("the bound: median entry time across the walk's logs, ≤ 60s", () => {
  const p = `p-${T0}-b`;
  for (const s of [38, 44, 52, 47, 59]) {
    logMeal(p, { label: `meal ${s}`, protein_g: 10, carbs_g: 10, fat_g: 5, kcal: 130, photo_ref: "ph", entry_seconds: s }, T0 + s * 1000);
  }
  const ev = entryTimeEvidence(p);
  assert.equal(ev.timed_logs, 5);
  assert.equal(ev.median_seconds, 47);
  assert.equal(ev.within_bound, true);
});

test("negative numbers are refused in the open", () => {
  const p = `p-${T0}-c`;
  assert.throws(
    () => logMeal(p, { label: "bad", protein_g: -1, carbs_g: 0, fat_g: 0, kcal: 0, photo_ref: null }, T0),
    /non-negative/,
  );
});
