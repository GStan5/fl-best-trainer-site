// Acceptance tests for the Exercise Scoring Algorithm
// (stan-spec-exercise-scoring-DRAFT.md §7, criteria 1–16).
// Run: npx tsc lib/workout-skeleton/*.ts --module commonjs --target es2020 --outDir /tmp/ws-test-build && node --test /tmp/ws-test-build/scoring.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CONFIG, GOALS_TAXONOMY } from "./config";
import { EXERCISE_BY_ID, FLAGSHIP_TEMPLATE } from "./data";
import { renderDay, resolveUnlock } from "./engine";
import {
  displacementSentence, driverFor, isColdStart, isRegressionProtected,
  rankForRemoval, reevaluationDue, reevaluationIntervalWeeks, scoreExercise,
  buildRemovalCandidate, type RemovalCandidate,
} from "./scoring";
import { CORE_MEMBER, TODAY, TOP_MEMBER } from "./mock";
import type {
  Exercise, MemberState, ScoreBreakdown, SessionLog, SetLog, Template, UnlockExerciseSpec,
} from "./types";

// ——— Fixture helpers ———

const set = (exercise_id: string, ref: string, vals: Partial<SetLog>): SetLog => ({
  exercise_id, template_entry_ref: ref, weight: null, skipped: false, source: "template", ...vals,
});
const session = (date: string, sets: SetLog[]): SessionLog => ({
  date, day_key: "push", completion_state: "complete", boundary_stop: false, trial: false, sets,
});
const entry = (ref: string, exercise_id: string, dose?: object, rest?: number) => ({
  ref, entry_kind: "fixed" as const, exercise_id, rotation_group: null, movement_pattern: null,
  dose: (dose ?? EXERCISE_BY_ID[exercise_id].dose_default) as never,
  rest_seconds: rest ?? EXERCISE_BY_ID[exercise_id].rest_default_seconds,
});
const template = (entries: ReturnType<typeof entry>[]): Template => ({
  id: "flagship-v1", kind: "flagship", catalog_ref: null, version: 1, block_weeks: 4,
  boundary_wording: null, test_definition: null, days: [{ day_key: "push", entries }],
});

/** The goals taxonomy is the owner's config content (§11 item 2) and ships
 *  empty. Fixtures that exercise goal_fit enter the taxonomy ids as data,
 *  exactly as the spec's §6 fixture states them, and restore the empty
 *  default afterwards. */
function withTaxonomy<T>(ids: string[], fn: () => T): T {
  GOALS_TAXONOMY.push(...ids);
  try { return fn(); } finally { GOALS_TAXONOMY.length = 0; }
}

/** §6 fixture member F-1: 71, shoulder flagged, problem + goal stated,
 *  30-minute setting; chair mid-progression; band flat; stepped down from
 *  Band Chest Press to Chair Push-Up on 2026-11-30 (10 days before TODAY). */
function fixtureF1(): MemberState {
  const band = (date: string) => session(date, [0, 1].map(() => set("band-chest-press", "push-5", { weight: 20, reps: 10 })));
  const chair = (date: string, reps: number, swappedFrom?: string) => session(date,
    [0, 1].map(() => set("chair-push-up", "push-4", { reps, ...(swappedFrom ? { swapped_from_exercise_id: swappedFrom } : {}) })));
  return {
    ...CORE_MEMBER, id: "fixture-f1",
    profile: {
      level: 2, reported_problems: ["pushing-strength"], flagged_joints: ["shoulder"],
      support_level: "within_reach", equipment: ["dumbbell", "band"], timezone: "America/New_York",
      date_of_birth: "1955-06-15", goals: ["everyday-strength"],
    },
    flagship_duration_setting: 30, week_index: 4,
    sessions: [band("2026-11-20"), band("2026-11-27"), chair("2026-11-30", 10, "band-chest-press"), chair("2026-12-04", 11), chair("2026-12-08", 12)],
    slot_state: { "push-4": { occupant_id: "chair-push-up", seated_week: 1 } },
  };
}

/** The §6 fixture day: the spine plus the three accessory seats, with lean
 *  spine doses (template data) so the authored day fits the member's
 *  30-minute setting and no trim interferes with the displacement. */
function fixtureDay(accessoryDose?: object): Template {
  const lean = { sets: 2, reps_min: 8, reps_max: 12 };
  return template([
    entry("push-1", "dumbbell-floor-press", lean, 60), entry("push-2", "seated-db-shoulder-press", lean, 60),
    entry("push-3", "face-pull"),
    entry("push-4", "chair-push-up", accessoryDose), entry("push-5", "band-chest-press", accessoryDose),
    entry("push-6", "wall-push-up", accessoryDose),
    entry("push-7", "farmer-carry"),
  ]);
}

/** The §6 unlock: dose computes to 180s against the seats' 210s. */
const deadHang180: UnlockExerciseSpec = {
  exercise_id: "dead-hang", flagship_addable: true, target_days: ["push"], mode: "replace",
  swap_fit: { rotation_group: "push-accessory-horizontal", movement_pattern: "horizontal_push" },
  target_exercise_tags: [], split_variant_sets: 0, split_position: "last",
  variant_dose_per_set: null, dose_ref: { sets: 2, seconds_min: 30, seconds_max: 30 },
};

function plainMember(patch: Partial<MemberState> = {}, profilePatch: Partial<MemberState["profile"]> = {}): MemberState {
  return {
    ...CORE_MEMBER, id: "fixture-plain",
    profile: { ...CORE_MEMBER.profile, date_of_birth: null, goals: [], ...profilePatch },
    sessions: [], week_index: 4, slot_state: {}, unlock_choices: [],
    flagship_duration_setting: 30, ...patch,
  };
}
const exerciseWith = (patch: Partial<Exercise>): Exercise => ({ ...EXERCISE_BY_ID["wall-push-up"], ...patch });

// ——— Criterion 1: fixture fidelity (§6 reproduces exactly) ———

test("criterion 1: the §6 fixture reproduces 13 / 2 / 4 component by component, and displaces Band Chest Press", () => {
  withTaxonomy(["everyday-strength"], () => {
    const m = fixtureF1();
    const chair = scoreExercise(m, EXERCISE_BY_ID["chair-push-up"], { todayISO: TODAY });
    const band = scoreExercise(m, EXERCISE_BY_ID["band-chest-press"], { todayISO: TODAY });
    const wall = scoreExercise(m, EXERCISE_BY_ID["wall-push-up"], { todayISO: TODAY });
    assert.deepEqual(chair, {
      priority: 6, goal_fit: 2, challenge_fit: 3, progress_fit: 1, settings_fit: 1,
      modification_fit: 0, time_fit: 0, age_fit: 0, joint_cost: 0, total: 13,
    });
    assert.deepEqual(band, {
      priority: 7, goal_fit: 2, challenge_fit: 0, progress_fit: 0, settings_fit: 1,
      modification_fit: -2, time_fit: 0, age_fit: -2, joint_cost: -4, total: 2,
    });
    assert.deepEqual(wall, {
      priority: 3, goal_fit: 0, challenge_fit: 0, progress_fit: 0, settings_fit: 1,
      modification_fit: 0, time_fit: 0, age_fit: 0, joint_cost: 0, total: 4,
    });
    // The same components are stored on the rendered entries (§5.6).
    const rendered = renderDay(m, fixtureDay(), "push", TODAY);
    const stored = Object.fromEntries(rendered.entries.map((e) => [e.exercise.id, e.score_components]));
    assert.equal(stored["chair-push-up"].total, 13);
    assert.equal(stored["band-chest-press"].total, 2);
    assert.equal(stored["wall-push-up"].total, 4);
    // Chair Push-Up is regression-protected — protection, not its 13,
    // removes it from the candidate set.
    assert.equal(isRegressionProtected(m, "chair-push-up", TODAY), true);
    const resolved = resolveUnlock(m, fixtureDay(), deadHang180, "grip-v1", "push", TODAY);
    assert.equal(resolved.resolution_status, "resolved_replace");
    assert.equal(resolved.displaced_exercise_id, "band-chest-press");
    // The enable-time record holds every ranked candidate's components.
    assert.deepEqual(resolved.candidate_records?.map((r) => [r.exercise_id, r.components.total, r.displaced]), [
      ["band-chest-press", 2, true], ["wall-push-up", 4, false],
    ]);
  });
});

// ——— Criterion 2: no hardcoding (§6.1 flip, config edits only) ———

test("criterion 2: three config edits flip the §6 displacement to Wall Push-Up — no code changes", () => {
  withTaxonomy(["everyday-strength"], () => {
    const m = fixtureF1();
    const cfg = CONFIG as unknown as Record<string, number>;
    const saved = {
      joint: cfg.joint_stress_penalty_high, mod: cfg.modification_stepdown_penalty, age: cfg.age_mismatch_penalty,
    };
    try {
      cfg.joint_stress_penalty_high = -1;
      cfg.modification_stepdown_penalty = 0;
      cfg.age_mismatch_penalty = 0;
      assert.equal(scoreExercise(m, EXERCISE_BY_ID["chair-push-up"], { todayISO: TODAY }).total, 13);
      assert.equal(scoreExercise(m, EXERCISE_BY_ID["band-chest-press"], { todayISO: TODAY }).total, 9);
      assert.equal(scoreExercise(m, EXERCISE_BY_ID["wall-push-up"], { todayISO: TODAY }).total, 4);
      const resolved = resolveUnlock(m, fixtureDay(), deadHang180, "grip-v1", "push", TODAY);
      assert.equal(resolved.displaced_exercise_id, "wall-push-up");
    } finally {
      cfg.joint_stress_penalty_high = saved.joint;
      cfg.modification_stepdown_penalty = saved.mod;
      cfg.age_mismatch_penalty = saved.age;
    }
    // Restored: the original outcome returns, proving the flip rode on the
    // config rows alone (same process, same code tree throughout).
    assert.equal(resolveUnlock(m, fixtureDay(), deadHang180, "grip-v1", "push", TODAY).displaced_exercise_id, "band-chest-press");
  });
});

test("criterion 2/14: every §4 weight is read from config; scoring source carries no weight, band, or share literal", () => {
  const src = readFileSync(join(__dirname, "scoring.js"), "utf8");
  for (const key of [
    "problem_boost", "progression_boost", "joint_stress_penalty_high", "goal_boost",
    "settings_boost_exact", "modification_stepdown_penalty", "modification_window_days",
    "age_mismatch_penalty", "time_pressure_penalty", "time_entry_cap_share",
    "reevaluation_interval_default_weeks", "reevaluation_interval_min_weeks", "reevaluation_interval_max_weeks",
  ]) {
    assert.ok(src.includes(`CONFIG.${key}`) || readFileSync(join(__dirname, "engine.js"), "utf8").includes(`CONFIG.${key}`),
      `${key} is read from config`);
  }
  assert.ok(!src.includes("0.25"), "the time cap share is not a literal in scoring code");
  assert.ok(!/\b(50|64|65|79|80)\b/.test(src), "no age-band boundary is a literal in scoring code");
  assert.ok(!/=\s*-\d/.test(src), "no negative weight is a literal in scoring code");
});

// ——— Criterion 3: every input moves the score ———

test("criterion 3: each of the seven inputs moves the score by exactly its config value, in its direction", () => {
  const base = plainMember();
  // goals (+goal_boost)
  withTaxonomy(["everyday-strength"], () => {
    const ex = exerciseWith({ goals_helped: ["everyday-strength"] });
    const withGoal = plainMember({}, { goals: ["everyday-strength"] });
    assert.equal(scoreExercise(withGoal, ex, { todayISO: TODAY }).goal_fit, CONFIG.goal_boost);
    assert.equal(scoreExercise(base, ex, { todayISO: TODAY }).goal_fit, 0);
  });
  // challenges: problem match (+problem_boost) and joint cost (penalty)
  const problemEx = exerciseWith({ problems_helped: ["pushing-strength"] });
  assert.equal(scoreExercise(plainMember({}, { reported_problems: ["pushing-strength"] }), problemEx, { todayISO: TODAY }).challenge_fit, CONFIG.problem_boost);
  assert.equal(scoreExercise(base, problemEx, { todayISO: TODAY }).challenge_fit, 0);
  const flagged = plainMember({}, { flagged_joints: ["shoulder"] });
  assert.equal(scoreExercise(flagged, exerciseWith({ joint_stress: { shoulder: "high" } }), { todayISO: TODAY }).joint_cost, CONFIG.joint_stress_penalty_high);
  assert.equal(scoreExercise(flagged, exerciseWith({ joint_stress: { shoulder: "low" } }), { todayISO: TODAY }).joint_cost, 0);
  // progress (+progression_boost): F-1's chair history is mid-progression
  const f1 = fixtureF1();
  assert.equal(scoreExercise(f1, EXERCISE_BY_ID["chair-push-up"], { todayISO: TODAY }).progress_fit, CONFIG.progression_boost);
  assert.equal(scoreExercise(base, EXERCISE_BY_ID["chair-push-up"], { todayISO: TODAY }).progress_fit, 0);
  // settings (+settings_boost_exact): equipment met vs not met
  const bandEx = exerciseWith({ equipment_required: ["band"] });
  assert.equal(scoreExercise(plainMember({}, { equipment: ["band"] }), bandEx, { todayISO: TODAY }).settings_fit, CONFIG.settings_boost_exact);
  assert.equal(scoreExercise(plainMember({}, { equipment: [] }), bandEx, { todayISO: TODAY }).settings_fit, 0);
  // modifications (stepdown penalty): an unrelated swap makes the seam live
  const swapFrom = (from: string, date: string) => plainMember({
    sessions: [session(date, [set("chair-push-up", "push-4", { reps: 10, swapped_from_exercise_id: from })])],
  });
  assert.equal(scoreExercise(swapFrom("band-chest-press", "2026-12-05"), EXERCISE_BY_ID["wall-push-up"], { todayISO: TODAY }).modification_fit, 0);
  assert.equal(scoreExercise(swapFrom("wall-push-up", "2026-12-05"), EXERCISE_BY_ID["wall-push-up"], { todayISO: TODAY }).modification_fit, CONFIG.modification_stepdown_penalty);
  // time (pressure penalty): an entry crossing the cap share of the setting
  const longEx = exerciseWith({ dose_default: { sets: 10, reps_min: 10, reps_max: 15 } });
  assert.equal(scoreExercise(base, longEx, { todayISO: TODAY }).time_fit, CONFIG.time_pressure_penalty);
  assert.equal(scoreExercise(base, exerciseWith({}), { todayISO: TODAY }).time_fit, 0);
  // age (mismatch penalty): band outside the authored list vs inside it
  const aged = plainMember({}, { date_of_birth: "1955-06-15" }); // band 65_79 at TODAY
  assert.equal(scoreExercise(aged, exerciseWith({ age_bands_suited: ["50_64"] }), { todayISO: TODAY }).age_fit, CONFIG.age_mismatch_penalty);
  assert.equal(scoreExercise(aged, exerciseWith({ age_bands_suited: ["65_79"] }), { todayISO: TODAY }).age_fit, 0);
});

// ——— Criterion 4: seam honesty ———

test("criterion 4: unbuilt seams record not_available and contribute 0 — distinguishable from a true 0", () => {
  const base = plainMember();
  // Goals taxonomy unauthored (the shipped default): goal_fit waits.
  const b1 = scoreExercise(base, EXERCISE_BY_ID["chair-push-up"], { todayISO: TODAY });
  assert.equal(b1.goal_fit, "not_available");
  assert.equal(b1.challenge_fit, 0); // a true, scored zero on the same record
  assert.equal(b1.total, b1.priority + 1); // only settings_fit contributed
  // Taxonomy present but the row unauthored: still not_available.
  withTaxonomy(["everyday-strength"], () => {
    const unauthored = exerciseWith({ goals_helped: null });
    assert.equal(scoreExercise(plainMember({}, { goals: ["everyday-strength"] }), unauthored, { todayISO: TODAY }).goal_fit, "not_available");
  });
  // Age without date_of_birth wiring, and with an unauthored row.
  assert.equal(scoreExercise(base, exerciseWith({ age_bands_suited: [] }), { todayISO: TODAY }).age_fit, "not_available");
  assert.equal(scoreExercise(plainMember({}, { date_of_birth: "1955-06-15" }), exerciseWith({ age_bands_suited: null }), { todayISO: TODAY }).age_fit, "not_available");
  // Modifications without any recorded swap event.
  const withHistory = plainMember({ sessions: [session("2026-12-05", [set("wall-push-up", "push-6", { reps: 10 })])] });
  assert.equal(scoreExercise(withHistory, EXERCISE_BY_ID["wall-push-up"], { todayISO: TODAY }).modification_fit, "not_available");
});

// ——— Criterion 5: anchor/main exemption against a hostile fixture ———

test("criterion 5: an anchor and a main scoring below every accessory are never displaced and never trimmed", () => {
  withTaxonomy(["everyday-strength"], () => {
    const m = fixtureF1();
    // Hostile by construction: both spine fixtures sum to -4, below every accessory.
    assert.equal(scoreExercise(m, EXERCISE_BY_ID["fixture-anchor-low"], { todayISO: TODAY }).total, -4);
    assert.equal(scoreExercise(m, EXERCISE_BY_ID["fixture-main-low"], { todayISO: TODAY }).total, -4);
    const day = template([
      entry("push-1", "fixture-main-low"), entry("push-2", "fixture-anchor-low"),
      entry("push-4", "chair-push-up"), entry("push-5", "band-chest-press"), entry("push-6", "wall-push-up"),
    ]);
    const resolved = resolveUnlock(m, day, deadHang180, "grip-v1", "push", TODAY);
    assert.equal(resolved.displaced_exercise_id, "band-chest-press"); // an accessory, as always
    assert.ok(!resolved.candidate_records?.some((r) => r.exercise_id.startsWith("fixture-")),
      "the candidate-set record shows the anchor and the main were never scored for displacement");
    // Trim: an over-long day still keeps both spine fixtures.
    const big = { sets: 4, reps_min: 10, reps_max: 15 };
    const longDay = template([
      entry("push-1", "fixture-main-low", big), entry("push-2", "fixture-anchor-low", big),
      entry("push-4", "chair-push-up", big), entry("push-5", "band-chest-press", big), entry("push-6", "wall-push-up", big),
    ]);
    const rendered = renderDay(m, longDay, "push", TODAY);
    const ids = rendered.entries.map((e) => e.exercise.id);
    assert.ok(ids.includes("fixture-anchor-low") && ids.includes("fixture-main-low"), "trim keeps the anchor and the main");
    assert.ok(!ids.includes("band-chest-press"), "the trim took the lowest-ranked accessory instead");
  });
});

// ——— Criterion 6: regression protection ———

test("criterion 6: the stepped-down-to exercise is not displaced at the day's lowest score; logging the harder variant lifts it", () => {
  // Wall Push-Up (priority 3, the day's lowest score) is the step-down target.
  const stepped = plainMember({
    sessions: [session("2026-12-05", [set("wall-push-up", "push-6", { reps: 10, swapped_from_exercise_id: "chair-push-up" })])],
  });
  assert.equal(isRegressionProtected(stepped, "wall-push-up", TODAY), true);
  assert.equal(scoreExercise(stepped, EXERCISE_BY_ID["wall-push-up"], { todayISO: TODAY }).total, 4);
  const resolved = resolveUnlock(stepped, fixtureDay(), deadHang180, "grip-v1", "push", TODAY);
  assert.equal(resolved.displaced_exercise_id, "chair-push-up"); // the next candidate — never the protected one
  assert.ok(!resolved.candidate_records?.some((r) => r.exercise_id === "wall-push-up"));
  // No config edit makes a protected exercise displaceable while the
  // modification stands.
  const cfg = CONFIG as unknown as Record<string, number>;
  const saved = cfg.modification_stepdown_penalty;
  try {
    cfg.modification_stepdown_penalty = -50;
    assert.equal(resolveUnlock(stepped, fixtureDay(), deadHang180, "grip-v1", "push", TODAY).displaced_exercise_id, "chair-push-up");
  } finally { cfg.modification_stepdown_penalty = saved; }
  // The member logs the harder variant again: protection lifts, and the
  // now-unprotected lowest score is displaced as usual.
  const progressed = plainMember({
    sessions: [
      session("2026-12-05", [set("wall-push-up", "push-6", { reps: 10, swapped_from_exercise_id: "chair-push-up" })]),
      session("2026-12-08", [set("chair-push-up", "push-4", { reps: 10 })]),
    ],
  });
  assert.equal(isRegressionProtected(progressed, "wall-push-up", TODAY), false);
  assert.equal(resolveUnlock(progressed, fixtureDay(), deadHang180, "grip-v1", "push", TODAY).displaced_exercise_id, "wall-push-up");
});

// ——— Criterion 7: the step-down penalty window reads config ———

test("criterion 7: the penalty holds at day 27, is gone at day 29, and the boundary moves with the config value", () => {
  const swapOn = (date: string) => plainMember({
    sessions: [session(date, [set("chair-push-up", "push-4", { reps: 10, swapped_from_exercise_id: "band-chest-press" })])],
  });
  const band = EXERCISE_BY_ID["band-chest-press"];
  assert.equal(scoreExercise(swapOn("2026-11-13"), band, { todayISO: TODAY }).modification_fit, -2); // 27 days
  assert.equal(scoreExercise(swapOn("2026-11-11"), band, { todayISO: TODAY }).modification_fit, 0); // 29 days
  const cfg = CONFIG as unknown as Record<string, number>;
  const saved = cfg.modification_window_days;
  try {
    cfg.modification_window_days = 30;
    assert.equal(scoreExercise(swapOn("2026-11-11"), band, { todayISO: TODAY }).modification_fit, -2);
  } finally { cfg.modification_window_days = saved; }
});

// ——— Criterion 8: eligibility is untouched by scoring ———

test("criterion 8: a contraindicated priority-10 exercise and a pain-suppressed exercise never reach the candidate set", () => {
  const flagged = plainMember({}, {});
  flagged.screening = { status: "passed", flags: ["fixture-flag"], cleared_flags: [] };
  const day = template([
    entry("push-1", "dumbbell-floor-press", { sets: 2, reps_min: 8, reps_max: 12 }, 60),
    entry("push-4", "fixture-contra"), entry("push-5", "chair-push-up"), entry("push-6", "wall-push-up"),
    entry("push-7", "farmer-carry"),
  ]);
  const rendered = renderDay(flagged, day, "push", TODAY);
  assert.ok(!rendered.entries.some((e) => e.exercise.id === "fixture-contra"),
    "the filter removed it — no rendered entry, hence no component record for it anywhere");
  const resolved = resolveUnlock(flagged, day, deadHang180, "grip-v1", "push", TODAY);
  assert.ok(!resolved.candidate_records?.some((r) => r.exercise_id === "fixture-contra"));
  // Same-day pain suppression is the filter's too: Band Chest Press is
  // suppressed today, so it is not a candidate however it would score.
  const pained = fixtureF1();
  pained.pain_events = [{ exercise_id: "band-chest-press", date: TODAY, kind: "sharp/boundary" }];
  const resolved2 = resolveUnlock(pained, fixtureDay(), deadHang180, "grip-v1", "push", TODAY);
  assert.ok(!resolved2.candidate_records?.some((r) => r.exercise_id === "band-chest-press"));
  assert.equal(resolved2.displaced_exercise_id, "wall-push-up");
});

// ——— Criterion 9: one ranking, three consumers ———

test("criterion 9: displacement, trim, and the removal ranking order the §6 day identically", () => {
  withTaxonomy(["everyday-strength"], () => {
    const m = fixtureF1();
    // The pure ranking over all three seats (protection is a candidate-set
    // rule, criterion 6 — the ORDER is one comparator's).
    const candidates: RemovalCandidate[] = ["chair-push-up", "band-chest-press", "wall-push-up"].map((id, i) =>
      buildRemovalCandidate(m, EXERCISE_BY_ID[id], { entry_ref: `push-${4 + i}`, template_order: i }, TODAY));
    assert.deepEqual(rankForRemoval(candidates, false).map((c) => c.exercise.id),
      ["band-chest-press", "wall-push-up", "chair-push-up"]);
    // Displacement consumes that order (candidate records are stored ranked).
    const resolved = resolveUnlock(m, fixtureDay(), deadHang180, "grip-v1", "push", TODAY);
    assert.deepEqual(resolved.candidate_records?.map((r) => r.exercise_id), ["band-chest-press", "wall-push-up"]);
    // Trim consumes that order: on an over-long day the omissions come off
    // band first, then wall, then the protected chair last of all.
    const huge = { sets: 8, reps_min: 10, reps_max: 15 };
    const rendered = renderDay(m, fixtureDay(huge), "push", TODAY);
    const trimmedNames = rendered.omissions.map((o) => o.exercise_name);
    assert.deepEqual(trimmedNames, ["Band Chest Press", "Wall Push-Up", "Chair Push-Up"]);
  });
});

// ——— Criterion 10: trim ———

test("criterion 10: trim follows §5.4 order; a swap seat ranks by the unlock exercise's own score — neither first nor last", () => {
  withTaxonomy(["everyday-strength"], () => {
    const m = fixtureF1();
    const big = { sets: 4, reps_min: 10, reps_max: 15 };
    const rendered = renderDay(m, fixtureDay(big), "push", TODAY);
    assert.deepEqual(rendered.omissions.map((o) => o.exercise_name), ["Band Chest Press", "Wall Push-Up"]);
    assert.ok(rendered.entries.some((e) => e.exercise.id === "chair-push-up"));
  });
  // The swap-seat fixture: wall (lowest) trims first, the dead-hang swap
  // seat (middle score) trims second, chair (highest) survives.
  const owner: MemberState = {
    ...plainMember({}, { reported_problems: ["pushing-strength"] }),
    id: "fixture-owner",
    entitlements: [
      { plan_ref: "flagship-v1", source: "purchase", owned_forever: true, status: "active", price_paid: 1200 },
      { plan_ref: "grip-v1", source: "purchase", owned_forever: true, status: "active", price_paid: 249 },
    ],
    subscription: { tier: "top", status: "active" },
    unlock_choices: [{
      side_plan_id: "grip-v1", exercise_id: "dead-hang", target_day: "push", enabled: true, mode: "replace",
      target_entry_ref: "push-5", displaced_exercise_id: "band-chest-press",
      resolution_status: "resolved_replace", inactive_reason: null, enabled_at: "2026-12-08",
    }],
  };
  const day = template([
    entry("push-1", "dumbbell-floor-press", { sets: 2, reps_min: 8, reps_max: 12 }, 60),
    entry("push-3", "face-pull", { sets: 2, reps_min: 15, reps_max: 15 }, 60),
    entry("push-4", "chair-push-up", { sets: 12, reps_min: 10, reps_max: 15 }, 60),
    entry("push-5", "band-chest-press", { sets: 4, reps_min: 10, reps_max: 15 }, 60),
    entry("push-6", "wall-push-up", { sets: 6, reps_min: 10, reps_max: 15 }, 60),
    entry("push-7", "farmer-carry", { sets: 1, steps_min: 40, steps_max: 40 }, 60),
  ]);
  const rendered = renderDay(owner, day, "push", TODAY);
  const ids = rendered.entries.map((e) => e.exercise.id);
  assert.ok(!ids.includes("wall-push-up"), "the lowest score trims first");
  assert.ok(!ids.includes("dead-hang"), "the swap seat trims second — by its own number, not as a guest");
  assert.ok(ids.includes("chair-push-up"), "the highest score survives — the swap was not protected as a favourite either");
  assert.deepEqual(rendered.omissions.map((o) => o.exercise_name), ["Wall Push-Up", "Dead Hang"]);
});

// ——— Criterion 11: dose-fit is not the score's business ———

test("criterion 11: the lowest-scored candidate failing dose-fit — ceiling, then floor — is skipped for the next", () => {
  const m = fixtureF1();
  const twoSeats = (bandDose: object) => template([
    entry("push-1", "dumbbell-floor-press", { sets: 2, reps_min: 8, reps_max: 12 }, 60),
    entry("push-3", "face-pull"),
    entry("push-5", "band-chest-press", bandDose), entry("push-6", "wall-push-up"),
    entry("push-7", "farmer-carry"),
  ]);
  // Ceiling: band's seat is 75s; the 180s unlock cannot fit it.
  const ceiling = resolveUnlock(m, twoSeats({ sets: 1, reps_min: 10, reps_max: 15 }), deadHang180, "grip-v1", "push", TODAY);
  assert.equal(ceiling.resolution_status, "resolved_replace");
  assert.equal(ceiling.displaced_exercise_id, "wall-push-up");
  // Floor: band's seat is 840s; the 180s unlock would silently halve the work.
  const floor = resolveUnlock(m, twoSeats({ sets: 8, reps_min: 10, reps_max: 15 }), deadHang180, "grip-v1", "push", TODAY);
  assert.equal(floor.resolution_status, "resolved_replace");
  assert.equal(floor.displaced_exercise_id, "wall-push-up");
  // And when nothing fits, the §5.3 inactive reason is unchanged.
  const none = resolveUnlock(m, twoSeats({ sets: 1, reps_min: 10, reps_max: 15 }),
    { ...deadHang180, dose_ref: { sets: 5, seconds_min: 40, seconds_max: 40 } }, "grip-v1", "push", TODAY);
  assert.equal(none.resolution_status, "inactive");
  assert.equal(none.inactive_reason, "no_seat_fit");
});

// ——— Criterion 12: the rotation feed ———

test("criterion 12: intervals of 2, 3, and 4 weeks move the re-evaluation to the matching boundaries, never mid-week", () => {
  const at = (week: number, interval: number, today = TODAY) => {
    const m: MemberState = {
      ...TOP_MEMBER, week_index: week, reevaluation_interval_weeks: interval, last_reevaluation_week: 1,
    };
    return renderDay(m, FLAGSHIP_TEMPLATE, "push", today);
  };
  const occupant = (r: ReturnType<typeof renderDay>) => r.entries.find((e) => e.entry_ref === "push-4")!.exercise.id;
  // Interval 2: week 2 too early, week 3 due.
  assert.equal(occupant(at(2, 2)), "chair-push-up");
  assert.equal(occupant(at(3, 2)), "band-chest-press");
  // Interval 3: week 3 too early, week 4 due.
  assert.equal(occupant(at(3, 3)), "chair-push-up");
  assert.equal(occupant(at(4, 3)), "band-chest-press");
  // Interval 4: week 4 too early, week 5 due.
  assert.equal(occupant(at(4, 4)), "chair-push-up");
  assert.equal(occupant(at(5, 4)), "band-chest-press");
  // Never mid-week: two dates inside the same week render identically.
  assert.equal(occupant(at(3, 2, "2026-12-10")), occupant(at(3, 2, "2026-12-12")));
  assert.equal(occupant(at(2, 2, "2026-12-10")), occupant(at(2, 2, "2026-12-12")));
  // The setting clamps to the DECIDED bounds, and the default is the config row.
  assert.equal(reevaluationIntervalWeeks({ ...TOP_MEMBER, reevaluation_interval_weeks: 9 }), 4);
  assert.equal(reevaluationIntervalWeeks({ ...TOP_MEMBER, reevaluation_interval_weeks: 1 }), 2);
  assert.equal(reevaluationIntervalWeeks(TOP_MEMBER), CONFIG.reevaluation_interval_default_weeks);
  // A re-evaluation's diff touches only the slot pick: spine and fixed
  // entries are byte-identical across the boundary.
  const before = at(3, 3), after = at(4, 3);
  for (const ref of ["push-1", "push-2", "push-3", "push-5"]) {
    assert.equal(
      before.entries.find((e) => e.entry_ref === ref)!.exercise.id,
      after.entries.find((e) => e.entry_ref === ref)!.exercise.id, `${ref} unchanged by the re-evaluation`);
  }
});

// ——— Criterion 13: one sentence, one driver ———

test("criterion 13: every printed reason is one sentence naming the §5.6 driver — no numeral, no component name", () => {
  const checkSentence = (s: string) => {
    assert.ok(!/\d/.test(s), `no numeral in: ${s}`);
    assert.ok(!/goal_fit|challenge_fit|progress_fit|settings_fit|modification_fit|time_fit|age_fit|joint_cost/.test(s),
      `no component name in: ${s}`);
    assert.ok(!/score/i.test(s), `the word itself never prints: ${s}`);
  };
  withTaxonomy(["everyday-strength"], () => {
    const m = fixtureF1();
    const resolved = resolveUnlock(m, fixtureDay(), deadHang180, "grip-v1", "push", TODAY);
    assert.equal(resolved.displacement_reason,
      "Band Chest Press made room for your Grip Strength exercise — of the exercises it could take the place of, it fit you least right now: it's the hardest on your shoulder of the exercises here.");
    checkSentence(resolved.displacement_reason!);
    // Trim prints the same driver under its own lead-in.
    const rendered = renderDay(m, fixtureDay({ sets: 4, reps_min: 10, reps_max: 15 }), "push", TODAY);
    const bandNote = rendered.omissions.find((o) => o.exercise_name === "Band Chest Press")!;
    assert.match(bandNote.reason, /hardest on your shoulder/);
    assert.ok(!/goal_fit|joint_cost|age_fit/.test(bandNote.reason));
  });
  // Rotation's "new this week" line draws its reason from the outgoing
  // exercise's components (here: no negative component, no held boost the
  // outgoing lacks — authored priority is the driver).
  const rotated = renderDay(TOP_MEMBER, FLAGSHIP_TEMPLATE, "push", TODAY);
  const note = rotated.new_this_week.find((n) => n.exercise_name === "Band Chest Press")!;
  assert.match(note.reason, /Chair Push-Up fit you least of its group right now: it's the one your program leans on least/);
  checkSentence(note.reason);
  // The driver rule itself, step by step.
  const bd = (patch: Partial<ScoreBreakdown>): ScoreBreakdown => ({
    priority: 5, goal_fit: 0, challenge_fit: 0, progress_fit: 0, settings_fit: 0,
    modification_fit: 0, time_fit: 0, age_fit: 0, joint_cost: 0, total: 5, ...patch,
  });
  assert.equal(driverFor(bd({ joint_cost: -4, age_fit: -2 }), [], { inWeek1: false }), "joint_cost"); // largest negative
  assert.equal(driverFor(bd({}), [bd({ challenge_fit: 3 })], { inWeek1: false }), "challenge_fit"); // missing held boost
  assert.equal(driverFor(bd({}), [], { inWeek1: false }), "priority"); // nothing else speaks
});

// ——— Criterion 14: Bell as data ———

test("criterion 14: no exercise, joint, or movement name exists in scoring code; data changes alone move rankings; tempo is never scored", () => {
  const src = readFileSync(join(__dirname, "scoring.js"), "utf8");
  const ids = Object.keys(EXERCISE_BY_ID);
  for (const id of ids) assert.ok(!src.includes(id), `scoring code names no exercise (${id})`);
  assert.ok(!src.includes("shoulder"), "scoring code names no joint");
  for (const pattern of ["horizontal_push", "horizontal_pull", "vertical_pull", "vertical_push", "balance_hold", "step_lunge", "arm_curl"]) {
    assert.ok(!src.includes(pattern), `scoring code names no movement (${pattern})`);
  }
  // Changing authored data alone changes the outcome.
  const flagged = plainMember({}, { flagged_joints: ["shoulder"] });
  const low = scoreExercise(flagged, exerciseWith({ joint_stress: { shoulder: "low" } }), { todayISO: TODAY });
  const high = scoreExercise(flagged, exerciseWith({ joint_stress: { shoulder: "high" } }), { todayISO: TODAY });
  assert.equal(low.total - high.total, -CONFIG.joint_stress_penalty_high);
  const p3 = scoreExercise(flagged, exerciseWith({ priority: 3 }), { todayISO: TODAY });
  const p9 = scoreExercise(flagged, exerciseWith({ priority: 9 }), { todayISO: TODAY });
  assert.equal(p9.total - p3.total, 6);
  // Tempo is a coaching line, never a scored variable: a tempo note riding
  // on the row changes nothing.
  const withTempo = { ...exerciseWith({}), tempo_note: "slow and controlled" } as Exercise;
  assert.deepEqual(scoreExercise(flagged, withTempo, { todayISO: TODAY }), scoreExercise(flagged, exerciseWith({}), { todayISO: TODAY }));
});

// ——— Criterion 15: cold start ———

test("criterion 15: week 1 initializes honestly, never displaces a fit exercise, ranks the unperformed by priority alone", () => {
  withTaxonomy(["everyday-strength", "other-goal"], () => {
    const week1 = plainMember(
      { week_index: 1, sessions: [] },
      { reported_problems: ["pushing-strength"], flagged_joints: ["shoulder"], date_of_birth: "1955-06-15", goals: ["other-goal"] },
    );
    assert.equal(isColdStart(week1), true);
    // Initialization: progress_fit is a true 0 (the log store exists and is
    // empty) — never not_available, never a demerit.
    const chair = scoreExercise(week1, EXERCISE_BY_ID["chair-push-up"], { todayISO: TODAY });
    assert.equal(chair.progress_fit, 0);
    assert.equal(chair.challenge_fit, 3);
    // Chair is problem-fit → excluded in week 1. Band (full score 2) would
    // lose to Wall (full score 4) under the ordinary ranking, but among
    // never-performed candidates authored priority alone ranks: Wall (3)
    // goes before Band (7).
    assert.equal(scoreExercise(week1, EXERCISE_BY_ID["band-chest-press"], { todayISO: TODAY }).total, 2);
    assert.equal(scoreExercise(week1, EXERCISE_BY_ID["wall-push-up"], { todayISO: TODAY }).total, 4);
    const resolved = resolveUnlock(week1, fixtureDay(), deadHang180, "grip-v1", "push", TODAY);
    assert.equal(resolved.displaced_exercise_id, "wall-push-up");
    assert.match(resolved.displacement_reason!, /Based on your starting setup — there's no workout history to judge by yet\./);
    // age_fit may nudge in week 1 but is never the printed driver.
    const bd = (patch: Partial<ScoreBreakdown>): ScoreBreakdown => ({
      priority: 3, goal_fit: 0, challenge_fit: 0, progress_fit: 0, settings_fit: 1,
      modification_fit: "not_available", time_fit: 0, age_fit: -2, joint_cost: 0, total: 2, ...patch,
    });
    const retained = [bd({ challenge_fit: 3, total: 7 })];
    assert.equal(driverFor(bd({}), retained, { inWeek1: true }), "challenge_fit"); // age skipped
    assert.equal(driverFor(bd({}), retained, { inWeek1: false }), "age_fit"); // same record, later week
    // No rotation in week 1 at any interval setting.
    const seeded: MemberState = { ...TOP_MEMBER, week_index: 1, last_reevaluation_week: -5, reevaluation_interval_weeks: 2 };
    assert.equal(reevaluationDue(seeded), false);
    const rendered = renderDay(seeded, FLAGSHIP_TEMPLATE, "push", TODAY);
    assert.equal(rendered.entries.find((e) => e.entry_ref === "push-4")!.exercise.id, "chair-push-up");
    assert.equal(rendered.new_this_week.length, 0);
  });
});

// ——— Criterion 16: determinism ———

test("criterion 16: identical components at every scoring moment; the stored record explains the decision after the data changes", () => {
  withTaxonomy(["everyday-strength"], () => {
    const m = fixtureF1();
    const band = EXERCISE_BY_ID["band-chest-press"];
    const a = scoreExercise(m, band, { todayISO: TODAY });
    const b = scoreExercise(m, band, { todayISO: TODAY });
    const c = scoreExercise(m, band, { todayISO: TODAY });
    assert.deepEqual(a, b);
    assert.deepEqual(b, c);
    const resolved = resolveUnlock(m, fixtureDay(), deadHang180, "grip-v1", "push", TODAY);
    const record = resolved.candidate_records!.find((r) => r.exercise_id === "band-chest-press")!;
    assert.deepEqual(record.components, a); // the enable-time record IS the render-time computation
    // The member's data changes (the shoulder flag clears): today's score
    // moves, but the stored record re-derives the original sentence exactly.
    const changed: MemberState = { ...m, profile: { ...m.profile, flagged_joints: [] } };
    assert.notDeepEqual(scoreExercise(changed, band, { todayISO: TODAY }), a);
    const retained = resolved.candidate_records!.filter((r) => !r.displaced);
    const rederived = displacementSentence(
      { exercise: band, components: record.components }, retained, changed, "Grip Strength",
      { inWeek1: false, coldStartClause: false });
    assert.equal(rederived, resolved.displacement_reason);
  });
});
