// Rule tests for the workout skeleton engine (design §11: "perfect" is checkable).
// Run: npx tsc lib/workout-skeleton/*.ts --module commonjs --target es2020 --outDir /tmp/ws-test-build && node --test /tmp/ws-test-build/engine.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifySession, doseAmount, doseFits, entryTimeSeconds, lastPerformance,
  premiumLayersVisible, renderDay, renderedRest, resolveSetDone, resolveUnlock,
  retestVerdict, sessionSatisfied, unlockHostEligible,
} from "./engine";
import { BALANCE_TEMPLATE, EXERCISE_BY_ID, FLAGSHIP_TEMPLATE, GRIP_TEMPLATE } from "./data";
import { CORE_MEMBER, LAPSED_TOP_MEMBER, TODAY, TOP_MEMBER, TRIAL_MEMBER, UNSCREENED_MEMBER } from "./mock";
import type { MemberState } from "./types";

const clone = (m: MemberState, patch: Partial<MemberState>): MemberState => ({ ...m, ...patch });

// ——— §3.4 time model ———

test("time model: range doses read the maximum; timed mode is its own line", () => {
  const facePull = EXERCISE_BY_ID["face-pull"];
  assert.equal(doseAmount({ sets: 3, reps_min: 8, reps_max: 12 }, "weighted"), 12);
  // face pull 3×15 @3s/rep + 3×60 rest = 135 + 180
  assert.equal(entryTimeSeconds(facePull, { sets: 3, reps_min: 15, reps_max: 15 }, 60), 315);
  const deadHang = EXERCISE_BY_ID["dead-hang"];
  // timed: 3×20s + 3×60 rest = 240 (seconds_per_unit_estimate plays no part)
  assert.equal(entryTimeSeconds(deadHang, { sets: 3, seconds_min: 20, seconds_max: 20 }, 60), 240);
});

// ——— Anchors (§7, Gavin-specified) ———

test("anchors: face pulls 3x15 on push AND pull; farmer carries on all three days", () => {
  for (const day of ["push", "pull", "legs"] as const) {
    const r = renderDay(CORE_MEMBER, FLAGSHIP_TEMPLATE, day, TODAY);
    const carry = r.entries.find((e) => e.exercise.id === "farmer-carry");
    assert.ok(carry, `farmer carry on ${day}`);
    assert.equal(carry!.exercise.selection_class, "anchor");
  }
  for (const day of ["push", "pull"] as const) {
    const r = renderDay(CORE_MEMBER, FLAGSHIP_TEMPLATE, day, TODAY);
    const fp = r.entries.find((e) => e.exercise.id === "face-pull");
    assert.ok(fp, `face pull on ${day}`);
    assert.equal(fp!.dose.sets, 3);
    assert.equal(fp!.dose.reps_max, 15);
  }
});

// ——— §15.4 rotation ———

test("rotation: week 4 push slot rotates after 3 exposures; week 1 does not rotate", () => {
  const w4 = renderDay(TOP_MEMBER, FLAGSHIP_TEMPLATE, "push", TODAY);
  const slot = w4.entries.find((e) => e.entry_ref === "push-4");
  assert.equal(slot!.exercise.id, "band-chest-press");
  assert.ok(w4.new_this_week.some((n) => n.exercise_name === "Band Chest Press"));
  const w1 = renderDay(CORE_MEMBER, FLAGSHIP_TEMPLATE, "push", TODAY);
  assert.equal(w1.entries.find((e) => e.entry_ref === "push-4")!.exercise.id, "chair-push-up");
  assert.equal(w1.new_this_week.length, 0);
});

test("rotation never touches anchors or the main lift", () => {
  const w4 = renderDay(TOP_MEMBER, FLAGSHIP_TEMPLATE, "push", TODAY);
  assert.equal(w4.entries.find((e) => e.entry_ref === "push-1")!.exercise.id, "dumbbell-floor-press");
  assert.equal(w4.entries.find((e) => e.entry_ref === "push-3")!.exercise.id, "face-pull");
  assert.equal(w4.entries.find((e) => e.entry_ref === "push-5")!.exercise.id, "farmer-carry");
});

// ——— §5.3 unlocks ———

test("unlock replace: dead hang takes the pull slot's seat, session never longer", () => {
  const r = renderDay(TOP_MEMBER, FLAGSHIP_TEMPLATE, "pull", TODAY);
  const row = r.entries.find((e) => e.entry_ref === "pull-4");
  assert.equal(row!.exercise.id, "dead-hang");
  assert.equal(row!.source, "unlock");
  assert.equal(row!.displaced_exercise_id, "band-lat-pulldown");
  assert.ok(r.total_seconds <= r.total_seconds_without_unlocks, "never longer");
});

test("unlock set-adjust: last set of the deadlift becomes the pinch hold, set count unchanged", () => {
  const r = renderDay(TOP_MEMBER, FLAGSHIP_TEMPLATE, "legs", TODAY);
  const rdl = r.entries.find((e) => e.entry_ref === "legs-2");
  assert.equal(rdl!.dose.sets, 3);
  assert.deepEqual(rdl!.variant_sets, { position: "last", count: 1, dose_per_set: { seconds: 20 } });
});

test("dose-fit test has a ceiling AND a floor (§3.4/§5.3)", () => {
  assert.equal(doseFits(240, 288), true); // fits
  assert.equal(doseFits(300, 288), false); // too long
  assert.equal(doseFits(100, 288), false); // too short — silently less work
  assert.equal(doseFits(144, 288), true); // exactly at the 0.5 floor
});

test("enable-time resolution: lowest-score seat, stored displaced exercise; oversize dose fails closed", () => {
  const fresh = clone(TOP_MEMBER, { unlock_choices: [] });
  const grip = { flagship_unlock: { exercises: [] } };
  void grip;
  const spec = {
    exercise_id: "dead-hang", flagship_addable: true, target_days: ["pull" as const], mode: "replace" as const,
    swap_fit: { rotation_group: "pull-accessory-vertical", movement_pattern: "vertical_pull" },
    target_exercise_tags: [], split_variant_sets: 0, split_position: "last" as const,
    variant_dose_per_set: null, dose_ref: { sets: 3, seconds_min: 20, seconds_max: 20 },
  };
  const resolved = resolveUnlock(fresh, FLAGSHIP_TEMPLATE, spec, "grip-v1", "pull", TODAY);
  assert.equal(resolved.resolution_status, "resolved_replace");
  assert.equal(resolved.target_entry_ref, "pull-4");
  assert.equal(resolved.displaced_exercise_id, "band-lat-pulldown");
  const oversize = resolveUnlock(fresh, FLAGSHIP_TEMPLATE,
    { ...spec, dose_ref: { sets: 5, seconds_min: 40, seconds_max: 40 } }, "grip-v1", "pull", TODAY);
  assert.equal(oversize.resolution_status, "inactive");
  assert.equal(oversize.inactive_reason, "no_seat_fit");
});

test("set-adjust resolution never targets an anchor (farmer carry carries the grip tag but is protected)", () => {
  const fresh = clone(TOP_MEMBER, { unlock_choices: [] });
  const spec = {
    exercise_id: "plate-pinch-hold", flagship_addable: true, target_days: ["legs" as const], mode: "set_adjust" as const,
    swap_fit: null, target_exercise_tags: ["grip"], split_variant_sets: 1, split_position: "last" as const,
    variant_dose_per_set: { seconds: 20 }, dose_ref: { sets: 1, seconds_min: 20, seconds_max: 20 },
  };
  const resolved = resolveUnlock(fresh, FLAGSHIP_TEMPLATE, spec, "grip-v1", "legs", TODAY);
  assert.equal(resolved.resolution_status, "resolved_set_adjust");
  assert.equal(resolved.target_entry_ref, "legs-2"); // the deadlift — never legs-5 (farmer carry, anchor)
});

test("unlock choices are per target day: the legs set-adjust leaves no state on push day", () => {
  const push = renderDay(TOP_MEMBER, FLAGSHIP_TEMPLATE, "push", TODAY);
  assert.equal(push.daily_inactive.length, 0);
  const legs = renderDay(TOP_MEMBER, FLAGSHIP_TEMPLATE, "legs", TODAY);
  assert.equal(legs.daily_inactive.length, 0);
});

test("unlock host rule: ownership hosts unlocks; trial and membership hosts do not (settled case)", () => {
  assert.equal(unlockHostEligible(TOP_MEMBER), true);
  assert.equal(unlockHostEligible(TRIAL_MEMBER), false);
  assert.equal(unlockHostEligible(CORE_MEMBER), false); // subscribed host = PROPOSED (§13 item 21), not built
});

// ——— Tier gating (§4.1–4.3) ———

test("premium layers: active Top sees them; Core does not; lapsed Top pauses", () => {
  assert.equal(premiumLayersVisible(TOP_MEMBER), true);
  assert.equal(premiumLayersVisible(CORE_MEMBER), false);
  assert.equal(premiumLayersVisible(LAPSED_TOP_MEMBER), false);
  // …but the lapsed owner's Flagship itself still renders (owned forever)
  const r = renderDay(LAPSED_TOP_MEMBER, FLAGSHIP_TEMPLATE, "push", TODAY);
  assert.ok(r.entries.length > 0);
});

test("rest preference: applies only for premium members, clamped to the safe range", () => {
  const facePull = EXERCISE_BY_ID["face-pull"];
  const eager = clone(TOP_MEMBER, { rest_preference: 1.5 });
  assert.equal(renderedRest(eager, facePull, 60), 90); // 60 × 1.5, inside [30,120]
  const core = clone(CORE_MEMBER, { rest_preference: 1.5 });
  assert.equal(renderedRest(core, facePull, 60), 60); // not premium → as written
  const extreme = clone(TOP_MEMBER, { rest_preference: 1.5 });
  assert.equal(renderedRest(extreme, facePull, 100), 120); // clamped at the safe-range max
});

// ——— G78 duration toggle (§4.4) ———

test("30-minute day trims whole accessories, lowest score first; spine never trims", () => {
  const short = clone(CORE_MEMBER, { flagship_duration_setting: 30 });
  const r = renderDay(short, FLAGSHIP_TEMPLATE, "pull", TODAY);
  assert.ok(r.total_seconds <= 30 * 60, `total ${r.total_seconds} fits 30 minutes`);
  assert.ok(!r.entries.some((e) => e.exercise.id === "dumbbell-curl"), "lowest-score accessory trimmed first");
  for (const spine of ["one-arm-db-row", "face-pull", "farmer-carry"]) {
    assert.ok(r.entries.some((e) => e.exercise.id === spine), `${spine} survives the trim`);
  }
});

// ——— §6.2 logging semantics ———

test("Done confirms the grayed weight; reps always require a real value", () => {
  // Same weight as last time: type reps only → weight = grayed value (DECIDED rule 2c)
  assert.deepEqual(
    resolveSetDone({ mode: "weighted", typedWeight: "", typedAmount: "15", amountAcceptedFromGray: false, grayWeight: 20, grayAmount: 15 }),
    { ok: true, weight: 20, amount: 15 });
  // No reps entered and gray not accepted → Done stays inactive (grayed reps are never data)
  assert.equal(
    resolveSetDone({ mode: "weighted", typedWeight: "", typedAmount: "", amountAcceptedFromGray: false, grayWeight: 20, grayAmount: 15 }).ok,
    false);
  // Tapping the grayed reps accepts them deliberately (rule 2b)
  assert.deepEqual(
    resolveSetDone({ mode: "weighted", typedWeight: "", typedAmount: "", amountAcceptedFromGray: true, grayWeight: 20, grayAmount: 15 }),
    { ok: true, weight: 20, amount: 15 });
  // A typed 0 always overrides the gray (true bodyweight path is never blocked)
  assert.deepEqual(
    resolveSetDone({ mode: "weighted", typedWeight: "0", typedAmount: "12", amountAcceptedFromGray: false, grayWeight: 20, grayAmount: 15 }),
    { ok: true, weight: 0, amount: 12 });
  // No grayed weight exists → blank weight = 0/bodyweight, stored null
  assert.deepEqual(
    resolveSetDone({ mode: "weighted", typedWeight: "", typedAmount: "10", amountAcceptedFromGray: false, grayWeight: null, grayAmount: null }),
    { ok: true, weight: null, amount: 10 });
});

test("grayed history is per set, with days ago (G88)", () => {
  const last = lastPerformance(TOP_MEMBER, "face-pull", TODAY);
  assert.ok(last);
  assert.equal(last!.daysAgo, 4);
  assert.equal(last!.sets.length, 3);
  assert.equal(last!.sets[0].weight, 20);
});

// ——— §6.4 completion states ———

test("completion: boundary-stopped partial counts as satisfied; abandoned never does", () => {
  assert.equal(classifySession(9, 9, false), "complete");
  assert.equal(classifySession(9, 5, true), "partial");
  assert.equal(classifySession(9, 0, true), "abandoned");
  assert.equal(sessionSatisfied("partial", true), true);
  assert.equal(sessionSatisfied("partial", false), false);
  assert.equal(sessionSatisfied("abandoned", true), false);
});

// ——— Screening gate (§6.5, fail closed) ———

test("screening gate: no first session renders before screening is done", () => {
  const r = renderDay(UNSCREENED_MEMBER, FLAGSHIP_TEMPLATE, "push", TODAY);
  assert.equal(r.screening_blocked, true);
  assert.equal(r.entries.length, 0);
});

// ——— Side plans (§8): same skeleton, no rotation inside side plans ———

test("grip and balance render on the same skeleton; side-plan sessions carry no slots to rotate", () => {
  const grip = renderDay(TOP_MEMBER, GRIP_TEMPLATE, "session", TODAY);
  assert.deepEqual(grip.entries.map((e) => e.exercise.id),
    ["supported-single-hand-hold", "towel-squeeze", "finger-spread"]);
  const balance = renderDay(TOP_MEMBER, BALANCE_TEMPLATE, "session", TODAY);
  assert.equal(balance.entries.length, 4);
  assert.equal(balance.new_this_week.length, 0);
});

// ——— Retest verdict (§3.1) ———

test("retest verdict: any one improvement = progress; guarded_lower counts only to its floor", () => {
  const vars = [
    { direction: "higher_better" as const, floor: null },
    { direction: "guarded_lower" as const, floor: 10 },
  ];
  assert.deepEqual(retestVerdict(vars, [10, 20], [10, 15]), { anyImprovement: true, guaranteePays: false });
  assert.deepEqual(retestVerdict(vars, [10, 20], [10, 20]), { anyImprovement: false, guaranteePays: true });
  // Below the floor: improvement counts only down to the floor (20 → 10 counts; the rest is a safety signal)
  assert.deepEqual(retestVerdict(vars, [10, 20], [9, 5]), { anyImprovement: true, guaranteePays: false });
});
