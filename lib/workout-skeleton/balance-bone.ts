// S-A14b (G1 plan Stage 3) — Balance & Bone, built per the
// A14a design pass: the always-current membership program that
// rides beside Flagship. Two short sessions per week (10–15
// minutes) on the A-01 engine, from the balance + bone-loading
// threads of Gavin's class material — balance progressions
// (supported weight shifts, tandem stance, supported single-leg
// work, supported stepping) and bone-loading work (low step-ups,
// calf raises, sit-to-stand, carries). It never competes with
// Flagship: separate short sessions, and its test rides the
// A-05 framework on the MEMBERSHIP cadence — baseline at the
// member's first Balance & Bone week, retest every 12 weeks
// (Decision 2's second leg), read beside the Flagship retest.
//
// The step-count variable's conditions are AUTHORED here (the
// standing test-conditions rule binds A-14 by the plan's own
// text) — stated with the test, never assumed.
//
// Day-fit note: the design names step work, heel raises and
// sit-to-stand power as this program's bone thread; those three
// exercises' day_fit gained "session" in data.ts so the design
// renders (their doses and fallbacks are untouched). The carry
// thread stays on Flagship days, where the Farmer Carry anchor
// already lives — it is not duplicated here.

import { EXERCISE_BY_ID } from "./data";
import type { Template, TemplateEntry } from "./types";

const entry = (ref: string, exercise_id: string, dose?: object, rest?: number): TemplateEntry => ({
  ref,
  entry_kind: "fixed",
  exercise_id,
  rotation_group: null,
  movement_pattern: null,
  // The template carries its own short-session doses (the
  // exercises' defaults are sized for Flagship days; this
  // program's seat is 10–15 minutes, per the design).
  dose: (dose ?? EXERCISE_BY_ID[exercise_id].dose_default) as never,
  rest_seconds: rest ?? EXERCISE_BY_ID[exercise_id].rest_default_seconds,
});

export const BALANCE_BONE_TEMPLATE: Template = {
  id: "balance-bone-v1",
  kind: "membership_block",
  catalog_ref: null,
  version: 1,
  block_weeks: 12,
  // One session day, rendered twice a week (the engine's model
  // for short programs — the same day shape each time, which is
  // the point for balance practice: repetition is the training).
  // Six light entries ≈ 12–15 minutes, both threads in every
  // session.
  days: [
    {
      day_key: "session",
      entries: [
        entry("bb-1", "supported-weight-shift", undefined, 15),
        entry("bb-2", "tandem-stance-hold"),
        entry("bb-3", "supported-single-leg-hold"),
        entry("bb-4", "low-step-up", undefined, 30),
        entry("bb-5", "standing-calf-raise", undefined, 30),
        entry("bb-6", "sit-to-stand", { sets: 2, reps_min: 8, reps_max: 10 }, 45),
        entry("bb-7", "supported-stepping", undefined, 30),
      ],
    },
  ],
  test_definition: {
    variables: [
      {
        name: "Single-leg stand, each leg", unit: "seconds", direction: "higher_better",
        cap: 60, floor: null, attempts: "best of two per leg", rounding: "whole seconds",
        conditions: "Flat firm indoor floor, support within reach, eyes open — conditions locked at baseline; the retest repeats them exactly.",
      },
      {
        name: "Low step-ups in 60 seconds", unit: "reps", direction: "higher_better",
        cap: null, floor: null, attempts: "one timed attempt after a practice set of five", rounding: "whole reps",
        conditions: "Same low step as baseline (bottom stair or sturdy low platform, 4–8 inches), full foot on the step each rep, support within reach, same footwear as baseline — conditions locked at baseline; the retest repeats them exactly.",
      },
    ],
    baseline_timing: "The member's first Balance & Bone week, before the first session",
    retest_timing: "Every 12 weeks (membership cadence), read beside the Flagship retest",
  },
  boundary_wording: "Flat firm indoor floor only, support within reach. Stop and get checked if you feel dizzy or unsteady in a way that does not settle.",
};
