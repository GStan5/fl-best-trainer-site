// Tests for the 30/60-Minute Variation (workout-30-60-variation-design-DRAFT.md).
// Run: npx tsc lib/workout-skeleton/*.ts --module commonjs --target es2020 --outDir /tmp/ws-test-build && node --test /tmp/ws-test-build/variation.test.js
//
// The §10 worked example is reproduced with the design's own per-entry
// fixture numbers (doses, rests, seconds-per-unit estimates — placeholder
// authoring under the design's §7 disclaimer, exactly as the doc labels
// them). One erratum in the doc, recorded here rather than papered over:
// §10.1's headline says the 60 form totals 3600s, but its own per-entry
// table sums to 3660s (the whole 30-form chain — 2382 → 2094 → 1779 —
// sums exactly). These tests reproduce the table; the headline's 60s slip
// is asserted where it lands (the authoring check flags the day, and the
// 60-form render trims one accessory to fit), and §10.3's mechanics are
// unchanged by it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CONFIG } from "./config";
import { EXERCISE_BY_ID, FLAGSHIP_TEMPLATE, GRIP_TEMPLATE, BALANCE_TEMPLATE } from "./data";
import { renderDay } from "./engine";
import { scoreExercise } from "./scoring";
import { CORE_MEMBER, TODAY, TOP_MEMBER } from "./mock";
import {
  authoringEntrySeconds, formatDose, previewUnlockAtCurrentSetting, previewWarningLine,
  seatKindOf, trimmedSwapDayLine, validateVariationAuthoring,
} from "./variation";
import type { Exercise, MemberState, Template, TemplateEntry, UnlockExerciseSpec } from "./types";

const clone = (m: MemberState, patch: Partial<MemberState>): MemberState => ({ ...m, ...patch });

// ——— The §10 fixture: the design's push day, per-entry numbers verbatim ———

function fx(e: Partial<Exercise> & Pick<Exercise, "id" | "name" | "weight_mode">): Exercise {
  return {
    simple_explanation: "", status: "built", priority: 5, selection_class: "accessory",
    rotation_group: null, day_fit: ["push"], session_position: "accessory",
    primary_muscle_group: "chest", secondary_muscle_groups: [], movement_pattern: "horizontal_push",
    equipment_required: [], no_equipment_fallback_id: null, fallback_by_profile: {}, level_min: 1, level_max: 3,
    easier_variant_id: null, harder_variant_id: null, unilateral: false, support_required: "none",
    joint_stress: {}, contraindication_tags: [], problems_helped: [],
    goals_helped: null, age_bands_suited: null, effectiveness_rating: null, skill_demand: null,
    dose_default: { sets: 2, reps_min: 10, reps_max: 10 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], seconds_per_unit_estimate: 3, fatigue_cost: "moderate",
    tags: [], boundary_wording: null, in_class: null, demo_media_ref: null,
    safe_variant_id: null, unlock_source_plan_id: null,
    ...e,
  } as Exercise;
}

const FIXTURE_EXERCISES: Exercise[] = [
  fx({ id: "var-warm-up", name: "Warm-Up (placeholder timed opener)", weight_mode: "timed",
    session_position: "opener", movement_pattern: "warm_up", primary_muscle_group: "core",
    rest_safe_range_seconds: [0, 120], dose_default: { sets: 1, seconds_min: 240, seconds_max: 240 } }),
  fx({ id: "var-floor-press", name: "Dumbbell Floor Press", weight_mode: "weighted",
    selection_class: "main", session_position: "main", priority: 9, seconds_per_unit_estimate: 4,
    rest_safe_range_seconds: [45, 180] }),
  fx({ id: "var-shoulder-press", name: "Seated Dumbbell Shoulder Press", weight_mode: "weighted",
    selection_class: "main", session_position: "main", priority: 8, seconds_per_unit_estimate: 4,
    rest_safe_range_seconds: [45, 180], movement_pattern: "vertical_push" }),
  fx({ id: "var-face-pull", name: "Face Pull", weight_mode: "weighted",
    selection_class: "anchor", priority: 10, movement_pattern: "horizontal_pull" }),
  fx({ id: "var-chair-push-up", name: "Chair Push-Up", weight_mode: "bodyweight", priority: 7 }),
  fx({ id: "var-incline-press", name: "Incline Dumbbell Press", weight_mode: "weighted",
    priority: 8, seconds_per_unit_estimate: 4, rest_safe_range_seconds: [45, 180] }),
  fx({ id: "var-band-chest-press", name: "Band Chest Press", weight_mode: "weighted",
    priority: 4, seconds_per_unit_estimate: 3.5 }),
  fx({ id: "var-curl", name: "Dumbbell Curl", weight_mode: "weighted", priority: 6, movement_pattern: "arm_curl" }),
  fx({ id: "var-lateral-raise", name: "Lateral Raise", weight_mode: "weighted",
    priority: 5, movement_pattern: "vertical_push" }),
  fx({ id: "var-band-fly", name: "Band Chest Fly", weight_mode: "weighted", priority: 3 }),
  fx({ id: "var-dead-bug", name: "Dead Bug", weight_mode: "bodyweight", priority: 5,
    unilateral: true, movement_pattern: "core", primary_muscle_group: "core" }),
  fx({ id: "var-farmer-carry", name: "Farmer Carry", weight_mode: "distance",
    selection_class: "anchor", session_position: "finisher", priority: 10,
    seconds_per_unit_estimate: 1, movement_pattern: "carry", primary_muscle_group: "core" }),
];
for (const e of FIXTURE_EXERCISES) EXERCISE_BY_ID[e.id] = e;

const e10 = (
  ref: string, exercise_id: string, dose: object, rest_seconds: number,
  extra: Partial<TemplateEntry> = {},
): TemplateEntry => ({
  ref, entry_kind: "fixed", exercise_id, rotation_group: null, movement_pattern: null,
  dose: dose as TemplateEntry["dose"], rest_seconds, ...extra,
});

// §10.1's table, row for row. Scores under the fixture member rank the
// accessories fly < band press < lateral raise < curl < chair push-up <
// incline (priorities above, every other component 0) — the ranking the
// design's §10.2/§10.3 narratives suppose.
const PUSH_DAY_10: Template = {
  id: "flagship-var-fixture", kind: "flagship", catalog_ref: null, version: 1, block_weeks: 4,
  test_definition: null, boundary_wording: null,
  days: [{ day_key: "push", entries: [
    e10("v-1", "var-warm-up", { sets: 1, seconds_min: 240, seconds_max: 240 }, 0),
    e10("v-2", "var-floor-press", { sets: 3, reps_min: 8, reps_max: 12 }, 75),
    e10("v-3", "var-shoulder-press", { sets: 3, reps_min: 8, reps_max: 12 }, 75),
    e10("v-4", "var-face-pull", { sets: 3, reps_min: 15, reps_max: 15 }, 60),
    e10("v-5", "var-chair-push-up", { sets: 3, reps_min: 10, reps_max: 15 }, 60, { variation_role: "core" }),
    e10("v-6", "var-incline-press", { sets: 3, reps_min: 10, reps_max: 12 }, 75, { variation_role: "extended" }),
    e10("v-7", "var-band-chest-press", { sets: 3, reps_min: 10, reps_max: 12 }, 60, { variation_role: "extended" }),
    e10("v-8", "var-curl", { sets: 3, reps_min: 12, reps_max: 12 }, 60, { variation_role: "core" }),
    e10("v-9", "var-lateral-raise", { sets: 3, reps_min: 12, reps_max: 15 }, 60, { variation_role: "extended" }),
    e10("v-10", "var-band-fly", { sets: 3, reps_min: 12, reps_max: 12 }, 60, { variation_role: "extended" }),
    e10("v-11", "var-dead-bug", { sets: 2, reps_min: 8, reps_max: 8 }, 45, { variation_protected: true }),
    e10("v-12", "var-farmer-carry", { sets: 3, steps_min: 40, steps_max: 40 }, 60),
  ]}],
};

// §10.1's entry totals, in table order.
const TABLE_10_1 = [240, 369, 369, 315, 315, 369, 306, 288, 315, 288, 186, 300];

const MEMBER_10: MemberState = clone(CORE_MEMBER, {
  week_index: 4, sessions: [], unlock_choices: [], slot_state: {},
});
const member10Top = (rest: number): MemberState => clone(TOP_MEMBER, {
  week_index: 4, sessions: [], unlock_choices: [], slot_state: {},
  programs: { "flagship-var-fixture": { rest_preference: rest } },
});

// ——— §2: seat kinds ———

test("seat kinds: anchor/main/opener/protected are spine; accessories are core unless authored extended", () => {
  const day = PUSH_DAY_10.days[0];
  const byRef = new Map(day.entries.map((e) => [e.ref, e]));
  const kind = (ref: string) => {
    const entry = byRef.get(ref)!;
    return seatKindOf(entry, entry.exercise_id ? EXERCISE_BY_ID[entry.exercise_id] : null);
  };
  assert.equal(kind("v-1"), "spine"); // opener position — the warm-up block
  assert.equal(kind("v-2"), "spine"); // main class
  assert.equal(kind("v-4"), "spine"); // anchor class
  assert.equal(kind("v-11"), "spine"); // variation_protected — the abs block
  assert.equal(kind("v-12"), "spine"); // anchor finisher
  assert.equal(kind("v-5"), "core");
  assert.equal(kind("v-8"), "core");
  assert.equal(kind("v-6"), "extended");
  assert.equal(kind("v-10"), "extended");
  // An accessory entry with no role authored is core (pre-variation authoring).
  const plain: TemplateEntry = { ref: "x", entry_kind: "fixed", exercise_id: "var-curl", rotation_group: null, movement_pattern: null, dose: { sets: 1, reps_min: 1, reps_max: 1 }, rest_seconds: 60 };
  assert.equal(seatKindOf(plain, EXERCISE_BY_ID["var-curl"]), "core");
  // A slot seat's kind rests on the entry's own data (occupant unknown).
  const slotEntry: TemplateEntry = { ref: "s", entry_kind: "slot", exercise_id: null, rotation_group: "g", movement_pattern: "p", dose: { sets: 1, reps_min: 1, reps_max: 1 }, rest_seconds: 60, variation_role: "extended" };
  assert.equal(seatKindOf(slotEntry, null), "extended");
});

// ——— §10.1: the table's arithmetic, entry by entry ———

test("worked example: every §10.1 entry computes to its tabled seconds under the §3.4 model", () => {
  const day = PUSH_DAY_10.days[0];
  day.entries.forEach((entry, i) => {
    assert.equal(authoringEntrySeconds(entry), TABLE_10_1[i], `entry ${entry.ref}`);
  });
  // The 30 form's starting point (spine + core + protected) is the doc's 2382s.
  const starting30 = day.entries
    .filter((e) => seatKindOf(e, e.exercise_id ? EXERCISE_BY_ID[e.exercise_id!] : null) !== "extended")
    .reduce((s, e) => s + (authoringEntrySeconds(e) ?? 0), 0);
  assert.equal(starting30, 2382);
});

// ——— §5: authoring validation ———

test("authoring validation: the §10 day passes the spine budget and is flagged by the full-day budget (the doc's 60s slip, caught)", () => {
  const report = validateVariationAuthoring(PUSH_DAY_10);
  assert.equal(report.applicable, true);
  assert.equal(report.spine_seconds, 1779); // spine 1593 + protected abs 186 — inside the 1800 budget
  assert.equal(report.full_seconds, 3660); // the table's own sum; §10.1's headline says 3600
  assert.equal(report.ok, false);
  assert.equal(report.errors.length, 1);
  assert.match(report.errors[0], /variation_full_max_seconds/);
  // The budgets are inputs, not constants: a looser full-day budget passes
  // the same day untouched, a tighter spine budget flags the spine too.
  assert.equal(validateVariationAuthoring(PUSH_DAY_10, EXERCISE_BY_ID, { full_max_seconds: 3700 }).ok, true);
  const tight = validateVariationAuthoring(PUSH_DAY_10, EXERCISE_BY_ID, { spine_max_seconds: 1700, full_max_seconds: 3700 });
  assert.equal(tight.errors.length, 1);
  assert.match(tight.errors[0], /variation_spine_max_seconds/);
});

test("authoring validation: the placeholder Flagship passes both budgets; a role on a spine entry is an authoring error", () => {
  const report = validateVariationAuthoring(FLAGSHIP_TEMPLATE);
  assert.equal(report.applicable, true);
  assert.equal(report.ok, true);
  assert.deepEqual(report.errors, []);
  assert.equal(report.spine_seconds, 1359); // push day is the binding spine
  assert.equal(report.full_seconds, 1911); // pull day is the binding full day
  const bad: Template = {
    ...PUSH_DAY_10,
    days: [{ day_key: "push", entries: PUSH_DAY_10.days[0].entries.map((e) =>
      e.ref === "v-4" ? { ...e, variation_role: "extended" as const } : e) }],
  };
  const badReport = validateVariationAuthoring(bad);
  assert.ok(badReport.errors.some((x) => x.includes("accessory-only")), "role on an anchor entry is rejected");
  // Non-Flagship templates are outside the budgets entirely (§8).
  assert.equal(validateVariationAuthoring(GRIP_TEMPLATE).applicable, false);
});

// ——— §6/§10.2: the 30 form ———

test("30 form: extended seats are not in the form (no omission rows); the trim then removes curl, then chair push-up, with reason lines", () => {
  const r = renderDay(clone(MEMBER_10, { flagship_duration_setting: 30 }), PUSH_DAY_10, "push", TODAY);
  assert.equal(r.duration_form, 30);
  assert.deepEqual(r.entries.map((e) => e.exercise.id),
    ["var-warm-up", "var-floor-press", "var-shoulder-press", "var-face-pull", "var-dead-bug", "var-farmer-carry"]);
  assert.equal(r.total_seconds, 1779); // the doc's 29.7 minutes
  // The extended four were never in this form — no omission rows for them.
  for (const ref of ["v-6", "v-7", "v-9", "v-10"]) {
    assert.ok(!r.omissions.some((o) => o.entry_ref === ref), `no omission row for ${ref}`);
  }
  // The two core accessories the fit step removed, in the normal order,
  // each with its explained omission (never a silent hole).
  assert.deepEqual(r.omissions.map((o) => o.entry_ref), ["v-8", "v-5"]);
  for (const o of r.omissions) assert.match(o.reason, /left out to fit your 30-minute setting/);
  // Every rendered exercise is at its full 60-form dose (§3: one entry, one dose).
  const floor = r.entries.find((e) => e.entry_ref === "v-2")!;
  assert.deepEqual(floor.dose, { sets: 3, reps_min: 8, reps_max: 12 });
  assert.equal(floor.entry_seconds, 369);
  assert.equal(r.spine_exceeds_setting, false);
});

// ——— §6/§10.1: the 60 form ———

test("60 form: every seat is in the form; the day as tabled computes 3660s, so the fit step trims the lowest-scored accessory to fit 3600", () => {
  const r = renderDay(clone(MEMBER_10, { flagship_duration_setting: 60 }), PUSH_DAY_10, "push", TODAY);
  assert.equal(r.duration_form, 60);
  // The doc's headline claims 3600 with all twelve seated; its table sums
  // to 3660. The engine believes the table: the band fly (lowest score)
  // trims with its reason line, and the day lands at 3372s.
  assert.equal(r.entries.length, 11);
  assert.equal(r.total_seconds, 3372);
  assert.deepEqual(r.omissions.map((o) => o.entry_ref), ["v-10"]);
  assert.match(r.omissions[0].reason, /left out to fit your 60-minute setting/);
  for (const spine of ["var-warm-up", "var-floor-press", "var-shoulder-press", "var-face-pull", "var-dead-bug", "var-farmer-carry"]) {
    assert.ok(r.entries.some((e) => e.exercise.id === spine), `${spine} renders in the 60 form`);
  }
});

// ——— §4/§10.3: the rest slider is a different axis ———

test("rest axis: at 1.5× rests the 60 form trims the three lowest extended accessories and keeps the rests it was given", () => {
  const r = renderDay(clone(member10Top(1.5), { flagship_duration_setting: 60 }), PUSH_DAY_10, "push", TODAY);
  assert.equal(r.total_seconds, 3499); // ≈ the doc's 57.2 minutes, at the table's true sums
  assert.deepEqual(r.omissions.map((o) => o.entry_ref), ["v-10", "v-7", "v-9"]); // fly, band press, lateral raise
  // The toggle never reached for the rest setting: face pull renders at 90s rest.
  assert.equal(r.entries.find((e) => e.exercise.id === "var-face-pull")!.rest_seconds, 90);
  // Breadth went, the day's core stayed: curl, chair push-up and the incline press all render.
  for (const kept of ["var-curl", "var-chair-push-up", "var-incline-press"]) {
    assert.ok(r.entries.some((e) => e.exercise.id === kept), `${kept} survives`);
  }
});

test("rest axis: at 0.75× rests the 60 form renders whole and never backfills the spare minutes", () => {
  const r = renderDay(clone(member10Top(0.75), { flagship_duration_setting: 60 }), PUSH_DAY_10, "push", TODAY);
  assert.equal(r.entries.length, 12); // exactly the authored day — nothing added, nothing removed
  assert.equal(r.omissions.length, 0);
  assert.equal(r.total_seconds, 3152); // ≈ the doc's "about 52 minutes" at the table's true sums
});

test("rest axis: at 1.5× rests the 30 form's spine alone exceeds 30 — the spine renders whole and the render says so", () => {
  const r = renderDay(clone(member10Top(1.5), { flagship_duration_setting: 30 }), PUSH_DAY_10, "push", TODAY);
  assert.equal(r.spine_exceeds_setting, true);
  assert.deepEqual(r.entries.map((e) => e.exercise.id),
    ["var-warm-up", "var-floor-press", "var-shoulder-press", "var-face-pull", "var-dead-bug", "var-farmer-carry"]);
  assert.equal(r.total_seconds, 2233); // the doc's ≈2229 (37.2 min) at the table's true sums, rests rounded per set
  assert.ok(r.total_seconds > 30 * 60);
});

// ——— Hostile fixture: a trim can never remove a spine entry ———

test("hostile trim: the lowest-scored exercise on the day is an anchor — it survives; every accessory trims before any spine entry", () => {
  const hostile: Template = {
    id: "flagship-var-hostile", kind: "flagship", catalog_ref: null, version: 1, block_weeks: 4,
    test_definition: null, boundary_wording: null,
    days: [{ day_key: "push", entries: [
      e10("h-1", "fixture-anchor-low", { sets: 10, reps_min: 100, reps_max: 100 }, 90),
      e10("h-2", "fixture-main-low", { sets: 2, reps_min: 10, reps_max: 15 }, 60),
      e10("h-3", "var-warm-up", { sets: 1, seconds_min: 240, seconds_max: 240 }, 0),
      e10("h-4", "var-dead-bug", { sets: 2, reps_min: 8, reps_max: 8 }, 45, { variation_protected: true }),
      e10("h-5", "chair-push-up", { sets: 10, reps_min: 100, reps_max: 100 }, 60),
      e10("h-6", "wall-push-up", { sets: 10, reps_min: 100, reps_max: 100 }, 60),
    ]}],
  };
  const member = clone(MEMBER_10, { flagship_duration_setting: 30 });
  // Hostility, proven: the anchor scores BELOW both accessories.
  const anchorScore = scoreExercise(member, EXERCISE_BY_ID["fixture-anchor-low"], { todayISO: TODAY }).total;
  const chairScore = scoreExercise(member, EXERCISE_BY_ID["chair-push-up"], { todayISO: TODAY }).total;
  assert.ok(anchorScore < chairScore, `anchor ${anchorScore} < chair push-up ${chairScore}`);
  const r = renderDay(member, hostile, "push", TODAY);
  assert.deepEqual(r.entries.map((e) => e.exercise.id),
    ["fixture-anchor-low", "fixture-main-low", "var-warm-up", "var-dead-bug"]);
  assert.deepEqual(r.omissions.map((o) => o.entry_ref).sort(), ["h-5", "h-6"]);
  assert.equal(r.spine_exceeds_setting, true); // the oversized spine renders whole, flagged honestly
});

// ——— §7: switching ———

test("switching: the toggle takes effect at the next render, never re-renders a rendered session, and writes no state", () => {
  const at60 = clone(MEMBER_10, { flagship_duration_setting: 60 });
  const before = JSON.stringify(at60);
  const first = renderDay(at60, PUSH_DAY_10, "push", TODAY);
  const short = renderDay(clone(MEMBER_10, { flagship_duration_setting: 30 }), PUSH_DAY_10, "push", TODAY);
  const again = renderDay(at60, PUSH_DAY_10, "push", TODAY);
  // The already-rendered 60 session stands exactly as rendered.
  assert.deepEqual(again.entries.map((e) => [e.entry_ref, e.entry_seconds]), first.entries.map((e) => [e.entry_ref, e.entry_seconds]));
  assert.equal(again.total_seconds, first.total_seconds);
  // Rendering at either setting writes nothing: no tenure week, counted
  // week, slot state, or progression state moves (§7).
  assert.equal(JSON.stringify(at60), before);
  // One entry, one dose, across forms: every surviving 30-form row is
  // byte-identical in dose, rest, and seconds to its 60-form row.
  const byRef = new Map(first.entries.map((e) => [e.entry_ref, e]));
  for (const e of short.entries) {
    const twin = byRef.get(e.entry_ref)!;
    assert.deepEqual(e.dose, twin.dose);
    assert.equal(e.rest_seconds, twin.rest_seconds);
    assert.equal(e.entry_seconds, twin.entry_seconds);
  }
});

// ——— §8: side plans never read the duration setting ———

test("side plans: the toggle governs Flagship renders only — Grip and Balance render identically at 30 and 60", () => {
  for (const template of [GRIP_TEMPLATE, BALANCE_TEMPLATE]) {
    const at60 = renderDay(TOP_MEMBER, template, "session", TODAY);
    const at30 = renderDay(clone(TOP_MEMBER, { flagship_duration_setting: 30 }), template, "session", TODAY);
    assert.equal(at60.duration_form, null);
    assert.equal(at30.duration_form, null);
    assert.deepEqual(at30.entries.map((e) => e.exercise.id), at60.entries.map((e) => e.exercise.id));
    assert.equal(at30.total_seconds, at60.total_seconds);
  }
});

// ——— §9: the enable-preview warning ———

const DEAD_HANG_SPEC: UnlockExerciseSpec = {
  exercise_id: "dead-hang", flagship_addable: true, target_days: ["pull"], mode: "replace",
  swap_fit: { rotation_group: "pull-accessory-vertical", movement_pattern: "vertical_pull" },
  target_exercise_tags: [], split_variant_sets: 0, split_position: "last",
  variant_dose_per_set: null, dose_ref: { sets: 3, seconds_min: 20, seconds_max: 20 },
};

test("enable preview: at a 30 setting whose render trims the swap, the §5.3 line carries the dose and the §9.2 warning fires verbatim — and never blocks", () => {
  const member = clone(TOP_MEMBER, { flagship_duration_setting: 30, unlock_choices: [] });
  const preview = previewUnlockAtCurrentSetting(member, FLAGSHIP_TEMPLATE, DEAD_HANG_SPEC, "grip-v1", "pull", TODAY);
  assert.equal(preview.resolution_status, "resolved_replace");
  assert.equal(preview.displaced_exercise_id, "band-lat-pulldown");
  assert.equal(preview.swap_line,
    "Replaces Band Lat Pulldown on your pull day — 3 × 20 seconds — about the same length as your usual workout");
  assert.equal(preview.applies_today, false);
  assert.equal(preview.would_trim_at_current_setting, true);
  assert.equal(preview.warning_line, "On a 30-minute day this swap is trimmed — it shows on 60-minute days.");
  assert.equal(preview.blocks_enabling, false);
});

test("enable preview: at a 60 setting where the swap renders, there is no warning", () => {
  const member = clone(TOP_MEMBER, { flagship_duration_setting: 60, unlock_choices: [] });
  const preview = previewUnlockAtCurrentSetting(member, FLAGSHIP_TEMPLATE, DEAD_HANG_SPEC, "grip-v1", "pull", TODAY);
  assert.equal(preview.resolution_status, "resolved_replace");
  assert.equal(preview.applies_today, true);
  assert.equal(preview.would_trim_at_current_setting, false);
  assert.equal(preview.warning_line, null);
});

test("day-view companion line: a trimmed swap is recorded with its §9.3 line, in the form's own terms", () => {
  const r = renderDay(clone(TOP_MEMBER, { flagship_duration_setting: 30 }), FLAGSHIP_TEMPLATE, "pull", TODAY);
  assert.deepEqual(r.trimmed_swaps, [{
    exercise_id: "dead-hang",
    exercise_name: "Dead Hang",
    line: "Dead Hang is trimmed on 30-minute days — it's back on your 60-minute days",
  }]);
  assert.equal(trimmedSwapDayLine("Dead Hang", 60),
    "Dead Hang is trimmed on 60-minute days — it's back when the day has room for it");
  assert.equal(previewWarningLine(60),
    "On a 60-minute day at your current rest setting this swap is trimmed — it shows when the day has room for it.");
});

// ——— Copy helpers + the no-hardcoding scan ———

test("formatDose: ranges, fixed doses, timed and distance doses in customer words", () => {
  assert.equal(formatDose({ sets: 3, reps_min: 8, reps_max: 12 }, EXERCISE_BY_ID["var-floor-press"]), "3 × 8–12 reps");
  assert.equal(formatDose({ sets: 3, reps_min: 15, reps_max: 15 }, EXERCISE_BY_ID["var-face-pull"]), "3 × 15 reps");
  assert.equal(formatDose({ sets: 3, seconds_min: 20, seconds_max: 20 }, EXERCISE_BY_ID["dead-hang"]), "3 × 20 seconds");
  assert.equal(formatDose({ sets: 3, steps_min: 40, steps_max: 40 }, EXERCISE_BY_ID["var-farmer-carry"]), "3 × 40 steps");
});

test("no hardcoded budgets: the variation budgets live in config rows and nowhere else", () => {
  assert.equal(CONFIG.variation_spine_max_seconds, 1800);
  assert.equal(CONFIG.variation_full_max_seconds, 3600);
  for (const file of ["variation.js", "engine.js"]) {
    const src = readFileSync(join(__dirname, file), "utf8");
    assert.ok(!/\b(1800|3600)\b/.test(src), `${file} carries no budget literal`);
  }
  const variationSrc = readFileSync(join(__dirname, "variation.js"), "utf8");
  assert.ok(variationSrc.includes("CONFIG.variation_spine_max_seconds"));
  assert.ok(variationSrc.includes("CONFIG.variation_full_max_seconds"));
});
