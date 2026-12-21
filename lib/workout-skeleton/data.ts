// Placeholder content, loaded as data (§10 build step 2). These routines prove
// the skeleton's shape — real content is authored later (content-later rule).
// Gavin-specified anchors: face pulls 3×15 on push AND pull; farmer carries on
// all three days (§7). Doses are template config values, not coaching claims.

import type { CatalogRow, Exercise, Template } from "./types";

function ex(e: Partial<Exercise> & Pick<Exercise, "id" | "name" | "weight_mode">): Exercise {
  return {
    simple_explanation: "",
    status: "built",
    priority: 5,
    selection_class: "accessory",
    rotation_group: null,
    day_fit: [],
    session_position: "accessory",
    primary_muscle_group: "core",
    secondary_muscle_groups: [],
    movement_pattern: "core",
    equipment_required: [],
    no_equipment_fallback_id: null,
    fallback_by_profile: {},
    level_min: 1,
    level_max: 3,
    easier_variant_id: null,
    harder_variant_id: null,
    unilateral: false,
    support_required: "none",
    joint_stress: {},
    contraindication_tags: [],
    problems_helped: [],
    // Scoring-spec authored fields (§5.2) — unauthored by default: null means
    // the component that reads the field records not_available, never a
    // silent zero. Rows below opt in only where a fixture states values.
    goals_helped: null,
    age_bands_suited: null,
    effectiveness_rating: null,
    skill_demand: null,
    dose_default: { sets: 2, reps_min: 10, reps_max: 10 },
    rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120],
    seconds_per_unit_estimate: 3,
    fatigue_cost: "moderate",
    tags: [],
    boundary_wording: null,
    in_class: null,
    demo_media_ref: null, // Gavin material seam
    safe_variant_id: null,
    unlock_source_plan_id: null,
    ...e,
  } as Exercise;
}

export const EXERCISES: Exercise[] = [
  // ——— Flagship (§7 placeholder) ———
  ex({ id: "dumbbell-floor-press", name: "Dumbbell Floor Press", weight_mode: "weighted",
    simple_explanation: "Lie on the floor and press two dumbbells up over your chest.",
    selection_class: "main", session_position: "main", priority: 9,
    primary_muscle_group: "chest", secondary_muscle_groups: ["shoulders", "arms"],
    movement_pattern: "horizontal_push", day_fit: ["push"], equipment_required: ["dumbbell"],
    dose_default: { sets: 3, reps_min: 8, reps_max: 12 }, rest_default_seconds: 90,
    rest_safe_range_seconds: [45, 180], fatigue_cost: "high", tags: ["press"],
    // §4.1 DRAFT fallback table (Gavin correction sitting amends these rows):
    // bands → band-chest-press (in catalog); no equipment → chair-push-up;
    // safe variant → wall-push-up.
    fallback_by_profile: { "bands-only": "band-chest-press", "none": "chair-push-up" },
    safe_variant_id: "wall-push-up" }),
  ex({ id: "seated-db-shoulder-press", name: "Seated Dumbbell Shoulder Press", weight_mode: "weighted",
    simple_explanation: "Sit tall and press two dumbbells overhead.",
    selection_class: "main", session_position: "main", priority: 8,
    primary_muscle_group: "shoulders", secondary_muscle_groups: ["arms"],
    movement_pattern: "vertical_push", day_fit: ["push"], equipment_required: ["dumbbell"],
    dose_default: { sets: 3, reps_min: 8, reps_max: 12 }, rest_default_seconds: 90,
    rest_safe_range_seconds: [45, 180], fatigue_cost: "high", tags: ["press"] }),
  ex({ id: "face-pull", name: "Face Pull", weight_mode: "weighted",
    simple_explanation: "Loop the band at face height. Pull to your forehead, elbows high.",
    selection_class: "anchor", priority: 10, // Gavin-specified anchor: push AND pull, 3×15
    primary_muscle_group: "back", secondary_muscle_groups: ["shoulders"],
    movement_pattern: "horizontal_pull", day_fit: ["push", "pull"], equipment_required: ["band"],
    dose_default: { sets: 3, reps_min: 15, reps_max: 15 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], fatigue_cost: "low", tags: ["posture"],
    in_class: { cues: "Elbows high, thumbs toward you, squeeze the shoulder blades together." } }),
  ex({ id: "chair-push-up", name: "Chair Push-Up", weight_mode: "bodyweight",
    simple_explanation: "Hands on a sturdy chair, body straight, press up and down.",
    rotation_group: "push-accessory-horizontal", priority: 6,
    primary_muscle_group: "chest", secondary_muscle_groups: ["arms"],
    movement_pattern: "horizontal_push", day_fit: ["push"],
    dose_default: { sets: 2, reps_min: 10, reps_max: 15 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], fatigue_cost: "moderate", tags: ["press"],
    easier_variant_id: "wall-push-up",
    // Scoring spec §6 fixture values (fixture taxonomy ids, stated as such in
    // the spec): problems/goals helped, joint stress, suited to all age bands.
    problems_helped: ["pushing-strength"], goals_helped: ["everyday-strength"],
    joint_stress: { shoulder: "moderate" }, age_bands_suited: [] }),
  ex({ id: "wall-push-up", name: "Wall Push-Up", weight_mode: "bodyweight",
    simple_explanation: "Hands on a wall, body straight, press in and out.",
    rotation_group: "push-accessory-horizontal", priority: 3,
    primary_muscle_group: "chest", movement_pattern: "horizontal_push", day_fit: ["push"],
    dose_default: { sets: 2, reps_min: 10, reps_max: 15 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], fatigue_cost: "low", tags: ["press"],
    // Scoring spec §6 fixture values: no problem/goal help authored for the
    // fixture member, low joint stress, suited to all age bands.
    goals_helped: [], joint_stress: { shoulder: "low" }, age_bands_suited: [] }),
  ex({ id: "band-chest-press", name: "Band Chest Press", weight_mode: "weighted",
    simple_explanation: "Band anchored behind you — press both handles forward.",
    rotation_group: "push-accessory-horizontal", priority: 7,
    primary_muscle_group: "chest", secondary_muscle_groups: ["arms"],
    movement_pattern: "horizontal_push", day_fit: ["push"], equipment_required: ["band"],
    dose_default: { sets: 2, reps_min: 10, reps_max: 15 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], fatigue_cost: "moderate", tags: ["press"],
    // Scoring spec §6 fixture values: stepped down FROM this exercise to its
    // easier variant (chair-push-up); high stress on the fixture joint;
    // authored for one younger age band only.
    easier_variant_id: "chair-push-up",
    goals_helped: ["everyday-strength"], joint_stress: { shoulder: "high" },
    age_bands_suited: ["50_64"] }),
  ex({ id: "farmer-carry", name: "Farmer Carry", weight_mode: "distance",
    simple_explanation: "Hold a weight in each hand and walk tall, shoulders back.",
    selection_class: "anchor", session_position: "finisher", priority: 10, // Gavin-specified anchor: all 3 days
    primary_muscle_group: "core", secondary_muscle_groups: ["arms", "legs"],
    movement_pattern: "carry", day_fit: ["push", "pull", "legs"], equipment_required: ["dumbbell"],
    dose_default: { sets: 3, steps_min: 40, steps_max: 40 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], seconds_per_unit_estimate: 0.9, fatigue_cost: "moderate",
    tags: ["grip"],
    // §4.1 DRAFT: the nearest substitute for bands-only and no-equipment is
    // the Supported Single-Hand Hold — named as candidate, but it does NOT
    // resolve on Flagship days today (its day_fit is the grip plan's
    // "session"); fallbacks.test.ts pins that open cell for Gavin's
    // correction sitting. Safe variant per the draft: the same hold.
    fallback_by_profile: { "bands-only": "supported-single-hand-hold", "none": "supported-single-hand-hold" },
    safe_variant_id: "supported-single-hand-hold" }),
  ex({ id: "one-arm-db-row", name: "One-Arm Dumbbell Row", weight_mode: "weighted",
    simple_explanation: "One knee on a chair, pull the dumbbell to your hip.",
    selection_class: "main", session_position: "main", priority: 9, unilateral: true,
    primary_muscle_group: "back", secondary_muscle_groups: ["arms"],
    movement_pattern: "horizontal_pull", day_fit: ["pull"], equipment_required: ["dumbbell"],
    dose_default: { sets: 3, reps_min: 10, reps_max: 10 }, rest_default_seconds: 90,
    rest_safe_range_seconds: [45, 180], fatigue_cost: "high", tags: ["pull"],
    // §4.1 DRAFT: bands → band-row (in catalog). No-equipment: GAP.
    fallback_by_profile: { "bands-only": "band-row" } }),
  ex({ id: "band-row", name: "Band Row", weight_mode: "weighted",
    simple_explanation: "Band anchored in front — pull both handles to your ribs.",
    priority: 7, primary_muscle_group: "back", secondary_muscle_groups: ["arms"],
    movement_pattern: "horizontal_pull", day_fit: ["pull"], equipment_required: ["band"],
    dose_default: { sets: 3, reps_min: 10, reps_max: 12 }, rest_default_seconds: 90,
    rest_safe_range_seconds: [45, 180], fatigue_cost: "moderate", tags: ["pull"] }),
  ex({ id: "band-lat-pulldown", name: "Band Lat Pulldown", weight_mode: "weighted",
    simple_explanation: "Band anchored high — pull it down to your chest.",
    rotation_group: "pull-accessory-vertical", priority: 7,
    primary_muscle_group: "back", secondary_muscle_groups: ["arms"],
    movement_pattern: "vertical_pull", day_fit: ["pull"], equipment_required: ["band"],
    dose_default: { sets: 3, reps_min: 10, reps_max: 12 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], fatigue_cost: "moderate", tags: ["pull"] }),
  ex({ id: "straight-arm-pulldown", name: "Straight-Arm Band Pulldown", weight_mode: "weighted",
    simple_explanation: "Arms straight, pull the band from overhead down to your thighs.",
    rotation_group: "pull-accessory-vertical", priority: 5,
    primary_muscle_group: "back", movement_pattern: "vertical_pull", day_fit: ["pull"],
    equipment_required: ["band"],
    dose_default: { sets: 3, reps_min: 10, reps_max: 12 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], fatigue_cost: "low", tags: ["pull"] }),
  ex({ id: "dumbbell-curl", name: "Dumbbell Curl", weight_mode: "weighted",
    simple_explanation: "Curl two dumbbells up, elbows pinned at your sides.",
    priority: 6, primary_muscle_group: "arms",
    movement_pattern: "arm_curl", // placeholder taxonomy value — the taxonomy is data (§15.1)
    day_fit: ["pull"], equipment_required: ["dumbbell"],
    dose_default: { sets: 2, reps_min: 12, reps_max: 12 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], fatigue_cost: "low", tags: ["arms"] }),
  ex({ id: "sit-to-stand", name: "Sit-to-Stand", weight_mode: "bodyweight",
    simple_explanation: "Stand up from a chair and sit back down, under control.",
    selection_class: "main", session_position: "main", priority: 9,
    primary_muscle_group: "legs", secondary_muscle_groups: ["core"],
    movement_pattern: "squat", day_fit: ["legs", "session"],
    dose_default: { sets: 3, reps_min: 8, reps_max: 12 }, rest_default_seconds: 90,
    rest_safe_range_seconds: [45, 180], fatigue_cost: "high", tags: ["everyday"] }),
  ex({ id: "db-romanian-deadlift", name: "Dumbbell Romanian Deadlift", weight_mode: "weighted",
    simple_explanation: "Hinge at the hips, dumbbells sliding down your thighs, back flat.",
    priority: 8, primary_muscle_group: "legs", secondary_muscle_groups: ["back"],
    movement_pattern: "hinge", day_fit: ["legs"], equipment_required: ["dumbbell"],
    dose_default: { sets: 3, reps_min: 8, reps_max: 10 }, rest_default_seconds: 90,
    rest_safe_range_seconds: [45, 180], fatigue_cost: "high", tags: ["grip", "hinge"] }),
  ex({ id: "low-step-up", name: "Low Step-Up", weight_mode: "bodyweight",
    simple_explanation: "Step up onto a low step, support within reach, one side at a time.",
    priority: 6, unilateral: true, support_required: "within_reach",
    primary_muscle_group: "legs", movement_pattern: "step_lunge", day_fit: ["legs", "session"],
    dose_default: { sets: 2, reps_min: 8, reps_max: 8 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], fatigue_cost: "moderate", tags: ["everyday"],
    boundary_wording: "Use a step low enough that your knee stays comfortable, with support within reach." }),
  ex({ id: "standing-calf-raise", name: "Standing Calf Raise", weight_mode: "bodyweight",
    simple_explanation: "Rise up on your toes, pause, lower slowly.",
    rotation_group: "legs-accessory-calf", priority: 7,
    primary_muscle_group: "legs", movement_pattern: "calf", day_fit: ["legs", "session"],
    dose_default: { sets: 2, reps_min: 12, reps_max: 15 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], fatigue_cost: "low", tags: ["calf"] }),
  ex({ id: "seated-calf-raise", name: "Seated Calf Raise", weight_mode: "bodyweight",
    simple_explanation: "Seated, rise up on your toes against the weight on your knees.",
    rotation_group: "legs-accessory-calf", priority: 5,
    primary_muscle_group: "legs", movement_pattern: "calf", day_fit: ["legs"],
    dose_default: { sets: 2, reps_min: 12, reps_max: 15 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], fatigue_cost: "low", tags: ["calf"] }),

  // ——— Grip side plan (§8.2) ———
  ex({ id: "supported-single-hand-hold", name: "Supported Single-Hand Hold", weight_mode: "timed",
    simple_explanation: "Hold a weight in one hand at the counter, other hand free for support.",
    primary_muscle_group: "arms", movement_pattern: "grip", day_fit: ["session"],
    dose_default: { sets: 3, seconds_min: 20, seconds_max: 20 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], priority: 8, tags: ["grip"] }),
  ex({ id: "towel-squeeze", name: "Towel Squeeze", weight_mode: "bodyweight",
    simple_explanation: "Squeeze a rolled towel as hard as comfortable, then release.",
    primary_muscle_group: "arms", movement_pattern: "grip", day_fit: ["session"],
    dose_default: { sets: 2, reps_min: 12, reps_max: 12 }, rest_default_seconds: 45,
    rest_safe_range_seconds: [30, 90], priority: 6, tags: ["grip"] }),
  ex({ id: "finger-spread", name: "Finger Spread", weight_mode: "bodyweight",
    simple_explanation: "Spread your fingers wide against a band or on their own, then relax.",
    primary_muscle_group: "arms", movement_pattern: "grip", day_fit: ["session"],
    dose_default: { sets: 1, reps_min: 10, reps_max: 15 }, rest_default_seconds: 30,
    rest_safe_range_seconds: [15, 60], priority: 5, tags: ["grip"] }),
  ex({ id: "dead-hang", name: "Dead Hang", weight_mode: "timed",
    simple_explanation: "Hold a sturdy bar or frame and hang with straight arms.",
    selection_class: "unlock_only", unlock_source_plan_id: "grip",
    primary_muscle_group: "arms", secondary_muscle_groups: ["back"],
    movement_pattern: "vertical_pull", rotation_group: "pull-accessory-vertical",
    day_fit: ["pull"], support_required: "within_reach",
    dose_default: { sets: 3, seconds_min: 20, seconds_max: 20 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], priority: 6, tags: ["grip"] }),
  ex({ id: "plate-pinch-hold", name: "Plate Pinch Hold", weight_mode: "timed",
    simple_explanation: "Pinch a weight plate between thumb and fingers and hold it at your side.",
    selection_class: "unlock_only", unlock_source_plan_id: "grip",
    primary_muscle_group: "arms", movement_pattern: "grip", day_fit: ["legs"],
    dose_default: { sets: 1, seconds_min: 20, seconds_max: 20 }, rest_default_seconds: 90,
    rest_safe_range_seconds: [45, 180], priority: 6, tags: ["grip"] }),

  // ——— Balance side plan (§8.3) ———
  ex({ id: "supported-weight-shift", name: "Supported Weight Shift", weight_mode: "timed",
    simple_explanation: "Standing at the counter, shift your weight side to side, slow and smooth.",
    primary_muscle_group: "legs", movement_pattern: "balance_hold", day_fit: ["session"],
    support_required: "within_reach", priority: 7,
    dose_default: { sets: 2, seconds_min: 30, seconds_max: 30 }, rest_default_seconds: 30,
    rest_safe_range_seconds: [15, 60], tags: ["balance"] }),
  ex({ id: "tandem-stance-hold", name: "Tandem Stance Hold", weight_mode: "timed",
    simple_explanation: "Heel of one foot in front of the other foot's toes, hold steady at the counter.",
    primary_muscle_group: "legs", movement_pattern: "balance_hold", day_fit: ["session"],
    support_required: "within_reach", priority: 7,
    dose_default: { sets: 2, seconds_min: 15, seconds_max: 15 }, rest_default_seconds: 30,
    rest_safe_range_seconds: [15, 60], tags: ["balance"] }),
  ex({ id: "supported-single-leg-hold", name: "Supported Single-Leg Hold", weight_mode: "timed",
    simple_explanation: "Stand on one leg at the counter, fingertip support only if you need it.",
    primary_muscle_group: "legs", movement_pattern: "balance_hold", day_fit: ["session"],
    support_required: "within_reach", unilateral: true, priority: 8,
    dose_default: { sets: 2, seconds_min: 10, seconds_max: 20 }, rest_default_seconds: 30,
    rest_safe_range_seconds: [15, 60], tags: ["balance"] }),
  ex({ id: "supported-stepping", name: "Supported Stepping", weight_mode: "distance",
    simple_explanation: "Step up and back down on a low step at the counter, alternating feet.",
    primary_muscle_group: "legs", movement_pattern: "step_lunge", day_fit: ["session"],
    support_required: "within_reach", priority: 6, seconds_per_unit_estimate: 2,
    dose_default: { sets: 2, steps_min: 10, steps_max: 10 }, rest_default_seconds: 45,
    rest_safe_range_seconds: [30, 90], tags: ["balance"] }),

  // ——— Scoring-spec hostile fixtures (criterion 5) ———
  // An anchor and a main whose components would sum BELOW every accessory a
  // member might hold: the candidate set must still never contain them.
  // Referenced only by test templates; no rotation group, so no pool fill
  // can ever pick them up.
  ex({ id: "fixture-anchor-low", name: "Fixture Anchor Low", weight_mode: "bodyweight",
    simple_explanation: "Test fixture: an anchor authored to score below every accessory.",
    selection_class: "anchor", session_position: "main", priority: 1,
    primary_muscle_group: "chest", movement_pattern: "horizontal_push", day_fit: ["push"],
    dose_default: { sets: 2, reps_min: 10, reps_max: 15 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], fatigue_cost: "low", tags: ["press"],
    joint_stress: { shoulder: "high" }, age_bands_suited: ["50_64"], goals_helped: [] }),
  ex({ id: "fixture-main-low", name: "Fixture Main Low", weight_mode: "bodyweight",
    simple_explanation: "Test fixture: a main lift authored to score below every accessory.",
    selection_class: "main", session_position: "main", priority: 1,
    primary_muscle_group: "chest", movement_pattern: "horizontal_push", day_fit: ["push"],
    dose_default: { sets: 2, reps_min: 10, reps_max: 15 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], fatigue_cost: "low", tags: ["press"],
    joint_stress: { shoulder: "high" }, age_bands_suited: ["50_64"], goals_helped: [] }),
  // Criterion 8 fixture: authored at priority 10 but carrying a
  // contraindication tag — eligibility (the gate) must remove it before
  // any score is ever computed for it.
  ex({ id: "fixture-contra", name: "Fixture Contraindicated", weight_mode: "bodyweight",
    simple_explanation: "Test fixture: top priority, blocked by a screening flag.",
    // Its own one-row pool: it can only ever appear as an authored fixed
    // entry in a test template, never as a rotation or pool-fill pick.
    rotation_group: "fixture-contra-pool", priority: 10,
    primary_muscle_group: "chest", movement_pattern: "horizontal_push", day_fit: ["push"],
    dose_default: { sets: 2, reps_min: 10, reps_max: 15 }, rest_default_seconds: 60,
    rest_safe_range_seconds: [30, 120], fatigue_cost: "low", tags: ["press"],
    contraindication_tags: ["fixture-flag"] }),
];

export const EXERCISE_BY_ID: Record<string, Exercise> = Object.fromEntries(EXERCISES.map((e) => [e.id, e]));

const entry = (ref: string, exercise_id: string, dose?: object, rest?: number) => ({
  ref, entry_kind: "fixed" as const, exercise_id, rotation_group: null, movement_pattern: null,
  dose: (dose ?? EXERCISE_BY_ID[exercise_id].dose_default) as never,
  rest_seconds: rest ?? EXERCISE_BY_ID[exercise_id].rest_default_seconds,
});
const slot = (ref: string, rotation_group: string, movement_pattern: string, dose: object, rest_seconds: number) => ({
  ref, entry_kind: "slot" as const, exercise_id: null, rotation_group, movement_pattern,
  dose: dose as never, rest_seconds,
});

export const FLAGSHIP_TEMPLATE: Template = {
  id: "flagship-v1", kind: "flagship", catalog_ref: null, version: 1, block_weeks: 4,
  days: [
    { day_key: "push", entries: [
      entry("push-1", "dumbbell-floor-press"), entry("push-2", "seated-db-shoulder-press"),
      entry("push-3", "face-pull"),
      slot("push-4", "push-accessory-horizontal", "horizontal_push", { sets: 2, reps_min: 10, reps_max: 15 }, 60),
      entry("push-5", "farmer-carry"),
    ]},
    { day_key: "pull", entries: [
      entry("pull-1", "one-arm-db-row"), entry("pull-2", "band-row"), entry("pull-3", "face-pull"),
      slot("pull-4", "pull-accessory-vertical", "vertical_pull", { sets: 3, reps_min: 10, reps_max: 12 }, 60),
      entry("pull-5", "dumbbell-curl"), entry("pull-6", "farmer-carry"),
    ]},
    { day_key: "legs", entries: [
      entry("legs-1", "sit-to-stand"), entry("legs-2", "db-romanian-deadlift"),
      entry("legs-3", "low-step-up"),
      slot("legs-4", "legs-accessory-calf", "calf", { sets: 2, reps_min: 12, reps_max: 15 }, 60),
      entry("legs-5", "farmer-carry"),
    ]},
  ],
  test_definition: {
    variables: [
      { name: "Chair stands in 30 seconds", unit: "reps", direction: "higher_better", cap: null, floor: null, attempts: "one attempt counts", rounding: "whole reps",
        conditions: "A sturdy chair against a wall, feet flat on a firm floor, no hands on the chair — the same chair and the same setup every time." },
      { name: "Single-leg stand, each leg", unit: "seconds", direction: "higher_better", cap: 60, floor: null, attempts: "best of two per leg", rounding: "whole seconds",
        conditions: "Flat firm indoor floor, support within reach, eyes open." },
      { name: "Farmer carry hold-and-walk", unit: "steps", direction: "higher_better", cap: null, floor: null, attempts: "one attempt counts", rounding: "whole steps",
        conditions: "A clear, flat path on a firm surface, the same weight in each hand as the baseline, a chair or counter within reach at the start." },
    ],
    baseline_timing: "Day 1, before the first session",
    // Decision 2 (ruled 2026-12-21): Day 42 governs the first block
    // (Starter and Flagship); the 12-week cadence governs membership
    // retests from the second block on.
    retest_timing: "Day 42 for the first block; then every 12 weeks",
  },
  boundary_wording: "Stop and get checked if you have sharp pain, numbness or tingling, or pain that does not settle.",
};

export const GRIP_TEMPLATE: Template = {
  id: "grip-v1", kind: "side_plan", catalog_ref: "grip", version: 1, block_weeks: 8,
  days: [{ day_key: "session", entries: [
    entry("grip-1", "supported-single-hand-hold"), entry("grip-2", "towel-squeeze"), entry("grip-3", "finger-spread"),
  ]}],
  test_definition: {
    variables: [
      { name: "Timed hold, weaker hand", unit: "seconds", direction: "higher_better", cap: 60, floor: null, attempts: "best of two; same object at retest — a different object is a different test", rounding: "whole seconds",
        conditions: "Seated with the elbow supported, the same object as the baseline, the same hand position every time." },
    ],
    baseline_timing: "Day 1, before the first session",
    retest_timing: "End of week 8",
  },
  boundary_wording: "Stop and get checked if you have sharp pain, numbness, or tingling that does not settle.",
};

export const BALANCE_TEMPLATE: Template = {
  id: "balance-v1", kind: "side_plan", catalog_ref: "balance", version: 1, block_weeks: 8,
  days: [{ day_key: "session", entries: [
    entry("bal-1", "supported-weight-shift"), entry("bal-2", "tandem-stance-hold"),
    entry("bal-3", "supported-single-leg-hold"), entry("bal-4", "supported-stepping"),
  ]}],
  test_definition: {
    variables: [
      { name: "Single-leg stand, each leg", unit: "seconds", direction: "higher_better", cap: 60, floor: null, attempts: "best of two per leg", rounding: "whole seconds",
        conditions: "Flat firm indoor floor, support within reach, eyes open — conditions locked at baseline; the retest repeats them exactly." },
    ],
    baseline_timing: "Day 1, before the first session",
    retest_timing: "End of week 8",
  },
  boundary_wording: "Flat firm indoor floor only, support within reach, eyes open. Stop and get checked if you feel dizzy or unsteady in a way that does not settle.",
};

export const TEMPLATES: Record<string, Template> = {
  [FLAGSHIP_TEMPLATE.id]: FLAGSHIP_TEMPLATE,
  [GRIP_TEMPLATE.id]: GRIP_TEMPLATE,
  [BALANCE_TEMPLATE.id]: BALANCE_TEMPLATE,
};

export const CATALOG: Record<string, CatalogRow> = {
  grip: {
    id: "grip", name: "Grip Strength", premium_class: true,
    flagship_unlock: { exercises: [
      { exercise_id: "dead-hang", flagship_addable: true, target_days: ["pull"], mode: "replace",
        swap_fit: { rotation_group: "pull-accessory-vertical", movement_pattern: "vertical_pull" },
        target_exercise_tags: [], split_variant_sets: 0, split_position: "last",
        variant_dose_per_set: null, dose_ref: { sets: 3, seconds_min: 20, seconds_max: 20 } },
      { exercise_id: "plate-pinch-hold", flagship_addable: true, target_days: ["legs"], mode: "set_adjust",
        swap_fit: null, target_exercise_tags: ["grip"], split_variant_sets: 1, split_position: "last",
        variant_dose_per_set: { seconds: 20 }, dose_ref: { sets: 1, seconds_min: 20, seconds_max: 20 } },
    ]},
    schedules: ["same-day-after-flagship", "off-day"],
    frequency_days_per_week: [1, 2], session_minutes: [5, 15],
    boundary_wording: "Stop and get checked if you have sharp pain, numbness, or tingling that does not settle.",
  },
  balance: {
    id: "balance", name: "Balance", premium_class: false, flagship_unlock: null,
    schedules: ["same-day-after-flagship", "off-day"],
    frequency_days_per_week: [1, 2], session_minutes: [5, 15],
    boundary_wording: "Flat firm indoor floor only, support within reach, eyes open. Stop and get checked if you feel dizzy or unsteady in a way that does not settle.",
  },
};
