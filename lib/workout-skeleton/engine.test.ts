// Rule tests for the workout skeleton engine (design §11: "perfect" is checkable).
// Run: npx tsc lib/workout-skeleton/*.ts --module commonjs --target es2020 --outDir /tmp/ws-test-build && node --test /tmp/ws-test-build/engine.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cantDoTodaySwap, classifySession, doseAmount, doseFits, entryTimeSeconds, lastPerformance,
  premiumLayersVisible, programRestPreference, renderDay, renderedRest, resolveSetDone, resolveUnlock,
  retestVerdict, sessionSatisfied, summarizeSession, suppressedToday, unlockHostEligible,
} from "./engine";
import { BALANCE_TEMPLATE, EXERCISE_BY_ID, FLAGSHIP_TEMPLATE, GRIP_TEMPLATE } from "./data";
import { CORE_MEMBER, LAPSED_TOP_MEMBER, TODAY, TOP_MEMBER, TRIAL_MEMBER, UNSCREENED_MEMBER } from "./mock";
import type { MemberState, Template } from "./types";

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

test("rotation is SUSPENDED in a retest week (§15.4): the seated occupant stays, nothing is announced new", () => {
  const retestWeek = clone(TOP_MEMBER, { retest_week: true });
  const r = renderDay(retestWeek, FLAGSHIP_TEMPLATE, "push", TODAY);
  assert.equal(r.entries.find((e) => e.entry_ref === "push-4")!.exercise.id, "chair-push-up"); // seated occupant, not the rotated pick
  assert.equal(r.new_this_week.length, 0);
});

test("pain snapshot (§15.3 step 2): a sharp event recorded mid-session does not change the render it started with", () => {
  // The page renders from a snapshot of pain events taken when the
  // session started; an event recorded DURING the session folds in only
  // at the next render (the next day). Regression for the safety-path
  // defect: feeding the new event straight into the live render flipped
  // the day and hid the member's logged sets behind the blocked screen.
  const event = { exercise_id: "dumbbell-floor-press", date: TODAY, kind: "sharp/boundary" as const };
  const snapshotRender = renderDay(TOP_MEMBER, FLAGSHIP_TEMPLATE, "push", TODAY); // snapshot: no event yet
  assert.equal(snapshotRender.blocked, null);
  assert.ok(snapshotRender.entries.some((e) => e.exercise.id === "dumbbell-floor-press"), "the day's work stays visible");
  const nextRender = renderDay(clone(TOP_MEMBER, { pain_events: [event] }), FLAGSHIP_TEMPLATE, "push", TODAY);
  assert.ok(nextRender.blocked !== null || !nextRender.entries.some((e) => e.exercise.id === "dumbbell-floor-press"),
    "at the NEXT render the event takes effect — the exercise is suppressed or the day is blocked");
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
  assert.equal(renderedRest(TOP_MEMBER, facePull, 60, 1.5), 90); // 60 × 1.5, inside [30,120]
  assert.equal(renderedRest(CORE_MEMBER, facePull, 60, 1.5), 60); // not premium → as written
  assert.equal(renderedRest(TOP_MEMBER, facePull, 100, 1.5), 120); // clamped at the safe-range max
});

test("rest preference is stored PER PROGRAM (§3.2/§4.3): Flagship and Grip carry independent values", () => {
  const m = clone(TOP_MEMBER, {
    programs: {
      "flagship-v1": { rest_preference: 1.5 },
      "grip-v1": { rest_preference: 0.75 },
      "balance-v1": { rest_preference: 1.0 },
    },
  });
  assert.equal(programRestPreference(m, "flagship-v1"), 1.5);
  assert.equal(programRestPreference(m, "grip-v1"), 0.75);
  // The Flagship render reads the Flagship row: face pull rest 60 × 1.5 = 90.
  const flagship = renderDay(m, FLAGSHIP_TEMPLATE, "push", TODAY);
  assert.equal(flagship.entries.find((e) => e.exercise.id === "face-pull")!.rest_seconds, 90);
  // The Grip render reads the Grip row — untouched by the Flagship value:
  // supported hold rest 60 × 0.75 = 45.
  const grip = renderDay(m, GRIP_TEMPLATE, "session", TODAY);
  assert.equal(grip.entries.find((e) => e.exercise.id === "supported-single-hand-hold")!.rest_seconds, 45);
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

// ——— Audit Finding 1: finish classification comes from ACTUAL set states ———

test("finish: classification is computed from actuals — an untouched session is abandoned, never 'complete'", () => {
  const untouched = summarizeSession([
    { entry_ref: "a", exercise_id: "x", sets: [{ done: false, skipped: false }, { done: false, skipped: false }] },
    { entry_ref: "b", exercise_id: "y", sets: [{ done: false, skipped: false }] },
  ]);
  assert.equal(untouched.prescribed, 3);
  assert.equal(untouched.logged, 0);
  assert.equal(untouched.skipped, 3); // untouched sets convert to skipped at Finish (§6.4)
  assert.equal(classifySession(untouched.prescribed, untouched.logged, false), "abandoned");
  const mixed = summarizeSession([
    { entry_ref: "a", exercise_id: "x", sets: [{ done: true, skipped: false }, { done: true, skipped: false }, { done: false, skipped: true }] },
    { entry_ref: "b", exercise_id: "y", sets: [{ done: false, skipped: false }, { done: false, skipped: false }] },
  ]);
  assert.equal(mixed.logged, 2);
  assert.equal(mixed.skipped, 3); // 1 explicit skip + 2 untouched, all named in the summary
  assert.equal(classifySession(mixed.prescribed, mixed.logged, false), "partial");
  const full = summarizeSession([
    { entry_ref: "a", exercise_id: "x", sets: [{ done: true, skipped: false }, { done: true, skipped: false }] },
  ]);
  assert.equal(classifySession(full.prescribed, full.logged, false), "complete");
});

// ——— Audit Finding 4: "Can't do this one today" (§6.1 / §9 gap 16) ———

test("can't-do-today: swaps to the easier variant when it passes the filter; honest refusal otherwise", () => {
  const chair = EXERCISE_BY_ID["chair-push-up"];
  const swap = cantDoTodaySwap(CORE_MEMBER, chair, "push", TODAY);
  assert.equal(swap.ok, true);
  assert.equal(swap.ok && swap.exercise.id, "wall-push-up");
  // Face pull names no easier variant and no fallback — no swap is offered.
  assert.equal(cantDoTodaySwap(CORE_MEMBER, EXERCISE_BY_ID["face-pull"], "push", TODAY).ok, false);
  // The variant must pass the filter on its own merits: a sharp-pain flag on
  // the variant today suppresses it, and then no swap is offered either.
  const flagged = clone(CORE_MEMBER, {
    pain_events: [{ exercise_id: "wall-push-up", date: TODAY, kind: "sharp/boundary" as const }],
  });
  assert.equal(cantDoTodaySwap(flagged, chair, "push", TODAY).ok, false);
});

// ——— Audit Finding 6: the trim reconciles the page's own announcements ———

test("trim: a rotated-in exercise is never announced 'new this week' after being trimmed out", () => {
  const pullSets = (date: string) => ({
    date, day_key: "pull" as const, completion_state: "complete" as const, boundary_stop: false, trial: false,
    sets: [0, 1, 2].map(() => ({
      exercise_id: "band-lat-pulldown", template_entry_ref: "pull-4", weight: 20, reps: 10,
      skipped: false, source: "template" as const,
    })),
  });
  const member = clone(TOP_MEMBER, {
    unlock_choices: [],
    flagship_duration_setting: 30,
    sessions: [...TOP_MEMBER.sessions, pullSets("2026-11-20"), pullSets("2026-11-27"), pullSets("2026-12-04")],
  });
  const short = renderDay(member, FLAGSHIP_TEMPLATE, "pull", TODAY);
  assert.ok(!short.entries.some((e) => e.exercise.id === "straight-arm-pulldown"), "rotated pick was trimmed at 30 min");
  assert.ok(!short.new_this_week.some((n) => n.exercise_name === "Straight-Arm Band Pulldown"),
    "…and is NOT announced as new this week");
  assert.ok(short.omissions.some((o) => o.exercise_name === "Straight-Arm Band Pulldown"),
    "…and the trim leaves its omission note");
  const full = renderDay(clone(member, { flagship_duration_setting: 60 }), FLAGSHIP_TEMPLATE, "pull", TODAY);
  assert.ok(full.entries.some((e) => e.exercise.id === "straight-arm-pulldown"));
  assert.ok(full.new_this_week.some((n) => n.exercise_name === "Straight-Arm Band Pulldown"));
});

test("trim: a trimmed swap gets an omission note naming it as the member's swap", () => {
  const short = clone(TOP_MEMBER, { flagship_duration_setting: 30 });
  const r = renderDay(short, FLAGSHIP_TEMPLATE, "pull", TODAY);
  assert.ok(!r.entries.some((e) => e.exercise.id === "dead-hang"), "the swap is the trim's first cut here");
  const note = r.omissions.find((o) => o.entry_ref === "pull-4");
  assert.ok(note, "an omission note exists for the seat");
  assert.match(note!.reason, /swap from your Grip Strength/);
  assert.ok(r.total_seconds <= 30 * 60);
});

test("trim: a spine longer than the setting renders whole, flagged honestly (§4.4)", () => {
  const spineTemplate: Template = {
    id: "flagship-v1", kind: "flagship", catalog_ref: null, version: 1, block_weeks: 4,
    boundary_wording: null, test_definition: null,
    days: [{ day_key: "push", entries: [
      { ref: "x-1", entry_kind: "fixed", exercise_id: "dumbbell-floor-press", rotation_group: null,
        movement_pattern: null, dose: { sets: 10, reps_min: 100, reps_max: 100 }, rest_seconds: 90 },
    ]}],
  };
  const r = renderDay(clone(CORE_MEMBER, { flagship_duration_setting: 30 }), spineTemplate, "push", TODAY);
  assert.equal(r.spine_exceeds_setting, true);
  assert.equal(r.entries.length, 1); // the main lift is never dropped to fit the setting
  assert.ok(r.total_seconds > 30 * 60);
});

// ——— Audit Finding 7: soreness is recorded but never suppresses; sharp pain does (§6.5) ———

test("pain: a sore/tired note never suppresses an exercise; a sharp/boundary event suppresses it for the day", () => {
  const sore = clone(CORE_MEMBER, {
    pain_events: [{ exercise_id: "chair-push-up", date: TODAY, kind: "sore/tired" as const }],
  });
  assert.equal(renderDay(sore, FLAGSHIP_TEMPLATE, "push", TODAY)
    .entries.find((e) => e.entry_ref === "push-4")!.exercise.id, "chair-push-up");
  const sharp = clone(CORE_MEMBER, {
    pain_events: [{ exercise_id: "chair-push-up", date: TODAY, kind: "sharp/boundary" as const }],
  });
  assert.notEqual(renderDay(sharp, FLAGSHIP_TEMPLATE, "push", TODAY)
    .entries.find((e) => e.entry_ref === "push-4")!.exercise.id, "chair-push-up");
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

test("pain: a day-level event (S-A6c) suppresses every exercise for that date, and only that date", () => {
  const dayLevel = clone(CORE_MEMBER, {
    pain_events: [{ exercise_id: "day-level", date: TODAY, kind: "sharp/boundary" as const }],
  });
  for (const ex of ["chair-push-up", "dumbbell-floor-press", "wall-push-up"]) {
    assert.equal(suppressedToday(dayLevel, ex, TODAY), true, `${ex} suppressed by the day-level event`);
  }
  assert.equal(suppressedToday(dayLevel, "chair-push-up", "2027-01-01"), false, "never into the next day");
  const rendered = renderDay(dayLevel, FLAGSHIP_TEMPLATE, "push", TODAY);
  assert.ok(rendered.blocked, "with the whole day flagged, the render blocks the day outright");
  assert.equal(rendered.entries.length, 0, "nothing trains on a day-level-flagged day");
});
