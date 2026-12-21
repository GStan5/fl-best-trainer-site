// Test fixtures for the shelf build: normalized rows in the §5.1.1
// extended shape, built as data. These rows are the audit fixtures the
// spec's criteria name (Grip's alternation, Transfers' conditional
// support rule, Floor Get-Up's composite rule, Balance's raised cap,
// Overhead Reach's ceiling-baseline state, Calves' exempt start,
// Energy-Mood's blocked row). They are data in the shape the catalog
// loader produces — the engines cannot tell them from loaded rows.

import type { ShelfPlanRow, TestVariableDef } from "./types";

const v = (partial: Partial<TestVariableDef> & { variable_id: string }): TestVariableDef => ({
  type: "seconds",
  direction: "higher_better",
  resolution: 1,
  cap: null,
  ceiling_cap: null,
  guarantee_carrying: true,
  improvement_condition: null,
  minimum_delta: null,
  ...partial,
});

export function makeRow(partial: Partial<ShelfPlanRow> & { id: string }): ShelfPlanRow {
  return {
    working_name: partial.id,
    name: null,
    content_ref: "fixture.md",
    content_version: 1,
    evidence_date: "2026-12-18",
    applicability: "launch-required",
    maturity: "designed",
    boundary_wording: "Stop and get checked if you have sharp pain.",
    problem: "a fixture problem",
    problem_taxonomy_ids: [],
    eligibility: null,
    shape: { on_ramp_weeks: 8, days_per_week: [1, 2], session_minutes: [5, 15], schedules: ["off-day"] },
    moves: [],
    log_fields: [],
    test: {
      name: "fixture test",
      variables: [v({ variable_id: "hold_seconds", cap: 60 })],
      attempts: "one attempt",
      conditions_locked: "same setup both times",
      ceiling_handling: "none",
      ceiling_thresholds: null,
      test_exempt_start: false,
      not_right_plan_on_baseline_failure: false,
      tracking_only_present: false,
    },
    finish_rule: { counted_weeks: 8, max_calendar_weeks: 10, pause_max_weeks: 4, claim_window_days: 30, retest_deadline_days: 14 },
    guarantee_state: "active",
    test_exempt_start: false,
    ceiling_baseline: false,
    toggle_session_counting: "unconfirmed",
    alternation_template: null,
    open_items: [],
    ...partial,
  };
}

export const gripRow = (): ShelfPlanRow => makeRow({
  id: "fixture-grip",
  test: {
    name: "supported holds at a locked load",
    variables: [
      v({ variable_id: "right_hold_seconds", cap: 60 }),
      v({ variable_id: "left_hold_seconds", cap: 60 }),
      v({ variable_id: "two_hand_hold_seconds", cap: 60 }),
    ],
    attempts: "one attempt per hold",
    conditions_locked: "same position, same locked load pair",
    ceiling_handling: "rebaseline",
    ceiling_thresholds: null,
    test_exempt_start: false,
    not_right_plan_on_baseline_failure: false,
    tracking_only_present: true,
  },
  toggle_session_counting: "counts",
  alternation_template: {
    name: "Hold Alternation Sequence",
    variants: [
      { variant_id: "A", label: "single-hand focus" },
      { variant_id: "B", label: "two-hand focus" },
    ],
    test_linkage: "variants_are_test_variables",
  },
  moves: [
    { move_id: "supported-hold", name: "Supported hold", role: "main", ladder: [], toggle: { flagship_addable: true, recommendation: "the main hold is the recommended toggle candidate" }, alternation_membership: null },
    { move_id: "towel-squeeze", name: "Towel squeeze", role: "secondary", ladder: [], toggle: { flagship_addable: false, recommendation: null }, alternation_membership: null },
  ],
});

export const balanceRow = (): ShelfPlanRow => makeRow({
  id: "fixture-balance",
  test: {
    name: "single-leg stance",
    variables: [
      v({ variable_id: "right_leg_seconds", cap: 60, ceiling_cap: 90 }),
      v({ variable_id: "left_leg_seconds", cap: 60, ceiling_cap: 90 }),
    ],
    attempts: "one attempt per leg",
    conditions_locked: "eyes open, support within reach",
    ceiling_handling: "rebaseline",
    ceiling_thresholds: null,
    test_exempt_start: false,
    not_right_plan_on_baseline_failure: false,
    tracking_only_present: false,
  },
});

export const transfersRow = (): ShelfPlanRow => makeRow({
  id: "fixture-transfers",
  test: {
    name: "two-task transfer test",
    variables: [
      v({ variable_id: "car_support_level", type: "ordinal_level", direction: "lower_better", improvement_condition: { kind: "partner_no_worse", partner: "car_control_rating" } }),
      v({ variable_id: "car_pauses_and_steps", type: "count", direction: "lower_better" }),
      v({ variable_id: "car_control_rating", type: "ordinal_level", direction: "higher_better" }),
      v({ variable_id: "bed_support_level", type: "ordinal_level", direction: "lower_better", improvement_condition: { kind: "partner_no_worse", partner: "bed_control_rating" } }),
      v({ variable_id: "bed_pauses_and_steps", type: "count", direction: "lower_better" }),
      v({ variable_id: "bed_control_rating", type: "ordinal_level", direction: "higher_better" }),
    ],
    attempts: "one round trip per task",
    conditions_locked: "same car, same bed, firm-edge substitution recorded",
    ceiling_handling: "none",
    ceiling_thresholds: null,
    test_exempt_start: false,
    not_right_plan_on_baseline_failure: false,
    tracking_only_present: false,
  },
  toggle_session_counting: "never",
  alternation_template: {
    name: "Transfer Alternation Sequence",
    variants: [
      { variant_id: "A", label: "car focus" },
      { variant_id: "B", label: "bed focus" },
    ],
    test_linkage: "variants_are_test_variables",
  },
});

export const floorRow = (): ShelfPlanRow => makeRow({
  id: "fixture-floor",
  eligibility: "must be able to do a chair sit-to-stand and kneel-and-return slowly with support and a companion",
  test: {
    name: "controlled floor-transition stage test",
    variables: [
      v({ variable_id: "controlled_descent_stage", type: "ordinal_level" }),
      v({ variable_id: "controlled_rise_stage", type: "ordinal_level" }),
      v({ variable_id: "floor_transition_seconds", direction: "lower_better", cap: 180, improvement_condition: { kind: "all_others_at_least_baseline" } }),
    ],
    attempts: "one attempt",
    conditions_locked: "same mat, same support, companion present",
    ceiling_handling: "none",
    ceiling_thresholds: null,
    test_exempt_start: true,
    not_right_plan_on_baseline_failure: true,
    tracking_only_present: false,
  },
  test_exempt_start: true,
  open_items: [{ item: "ship/no-ship given the risk class (TO-3)", type: "gavin_decision", blocks_sale: true }],
});

export const overheadRow = (): ShelfPlanRow => makeRow({
  id: "fixture-overhead",
  test: {
    name: "wall-tape fingertip reach",
    variables: [
      v({ variable_id: "right_overhead_reach_inches", type: "inches_signed", resolution: 0.5 }),
      v({ variable_id: "left_overhead_reach_inches", type: "inches_signed", resolution: 0.5 }),
    ],
    attempts: "best of two per arm",
    conditions_locked: "same wall, same tape, unloaded",
    ceiling_handling: "no_room_state",
    ceiling_thresholds: { right_overhead_reach_inches: 12, left_overhead_reach_inches: 12 },
    test_exempt_start: false,
    not_right_plan_on_baseline_failure: false,
    tracking_only_present: false,
  },
  ceiling_baseline: true,
});

export const calvesRow = (): ShelfPlanRow => makeRow({
  id: "fixture-calves",
  test: {
    name: "supported single-leg heel-raise reps",
    variables: [
      v({ variable_id: "right_calf_raise_reps", type: "count" }),
      v({ variable_id: "left_calf_raise_reps", type: "count" }),
    ],
    attempts: "one attempt per leg",
    conditions_locked: "same tempo, same support level",
    ceiling_handling: "none",
    ceiling_thresholds: null,
    test_exempt_start: true,
    not_right_plan_on_baseline_failure: false,
    tracking_only_present: false,
  },
  test_exempt_start: true,
});

export const walkingRow = (): ShelfPlanRow => makeRow({
  id: "fixture-walking",
  test: {
    name: "home-route walk",
    variables: [
      v({ variable_id: "route_time", direction: "lower_better" }),
      v({ variable_id: "rests_count", type: "count", direction: "lower_better" }),
    ],
    attempts: "one walk",
    conditions_locked: "the locked route, the identical pace instruction",
    ceiling_handling: "none",
    ceiling_thresholds: null,
    test_exempt_start: false,
    not_right_plan_on_baseline_failure: false,
    tracking_only_present: true,
  },
  toggle_session_counting: "counts",
  alternation_template: {
    name: "Brisk–Steady Alternation Sequence",
    variants: [
      { variant_id: "A", label: "brisk intervals" },
      { variant_id: "B", label: "steady walk" },
    ],
    test_linkage: "training_only",
  },
});

export const flexibilityRow = (): ShelfPlanRow => makeRow({
  id: "fixture-flexibility",
  test: {
    name: "chair sit-and-reach",
    variables: [
      v({ variable_id: "right_reach_inches", type: "inches_signed", resolution: 0.5 }),
      v({ variable_id: "left_reach_inches", type: "inches_signed", resolution: 0.5 }),
      // The back-scratch number: recorded, never the guarantee (§4.2).
      v({ variable_id: "back_scratch_inches", type: "inches_signed", resolution: 0.5, guarantee_carrying: false }),
    ],
    attempts: "best of two per leg",
    conditions_locked: "same chair, standardized warm-up both days",
    ceiling_handling: "none",
    ceiling_thresholds: null,
    test_exempt_start: true,
    not_right_plan_on_baseline_failure: false,
    tracking_only_present: true,
  },
  test_exempt_start: true,
});

export const energyRow = (): ShelfPlanRow => makeRow({
  id: "fixture-energy",
  applicability: "blocked-by-rule",
  test: {
    name: "fixed-dose effort test",
    variables: [
      v({ variable_id: "fixed_dose_effort", type: "rating", direction: "lower_better" }),
      v({ variable_id: "fixed_dose_seconds", direction: "lower_better" }),
      v({ variable_id: "fixed_dose_completed", type: "count" }),
    ],
    attempts: "one dose",
    conditions_locked: "dose A or B, picked at baseline and locked",
    ceiling_handling: "none",
    ceiling_thresholds: null,
    test_exempt_start: false,
    not_right_plan_on_baseline_failure: false,
    tracking_only_present: true,
  },
  guarantee_state: "parked",
  toggle_session_counting: "never",
  alternation_template: {
    name: "Intervals–Steady Alternation Sequence",
    variants: [
      { variant_id: "A", label: "intervals" },
      { variant_id: "B", label: "steady" },
    ],
    test_linkage: "training_only",
  },
  open_items: [{ item: "ship/no-ship plus the guarantee/effort interaction (TO-2/TO-5)", type: "gavin_decision", blocks_sale: true }],
});

export const allFixtureRows = (): ShelfPlanRow[] => [
  gripRow(), balanceRow(), transfersRow(), floorRow(), overheadRow(),
  calvesRow(), walkingRow(), flexibilityRow(), energyRow(),
];

export function catalogOf(rows: ShelfPlanRow[]): { rows: ShelfPlanRow[]; byId: Map<string, ShelfPlanRow> } {
  return { rows, byId: new Map(rows.map((r) => [r.id, r])) };
}

/** The shared session driver: log `freq` fully-logged sessions on
 *  distinct days inside each of `weeks` consecutive blocks from day1. */
export const FULL_LOG = ["dose", "effort", "boundary_symptom"];

export function sessionDays(day1: string, weeks: number, freq: number): string[] {
  const out: string[] = [];
  const start = new Date(`${day1}T00:00:00Z`).getTime();
  for (let w = 0; w < weeks; w++) {
    const offsets = freq === 1 ? [3] : [1, 3];
    for (const off of offsets) {
      out.push(new Date(start + (w * 7 + off) * 86400000).toISOString().slice(0, 10));
    }
  }
  return out;
}
