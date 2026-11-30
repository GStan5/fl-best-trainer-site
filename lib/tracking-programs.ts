// Tracking programs family (implementation plan Part 2 row 29 —
// tracking-programs-design-DRAFT.md, check-in is row 30 in
// lib/checkin.ts).
//
// PURE logic: no database, no env, no fetch. Every function here is
// testable without a database (see lib/tracking-programs.test.ts).
// The data layer reads rows from the generic `test_logs` table
// (lib/test-logs-migration.sql — DEFINED, NOT APPLIED) and calls
// these with them. Until Gavin approves that table, no test log can
// be written — which is correct: nothing is promised until it exists.
//
// FOREVER-ROUTINE FRAMING (Gavin 2026-11-30, binding): the tracking
// programs are ongoing routines, not finite courses. The test/retest
// cadence repeats every cycle, forever. No copy or logic here implies
// a program ends after 8 weeks. The 8 weeks is the ON-RAMP of the
// paired $249 side plan (plan §2.10 — the plan continues forever as
// the member's routine); the tracking program is the routine's test,
// and it keeps going.
//
// Design rules carried in code (sources in comments):
// - Family pattern (design §9): opt-in, one tap to join, one tap to
//   leave · a test with a filmed demo + a written protocol in the app
//   · one number logged per test (value + date) · a reveal at each
//   test (the U3 mechanism — before/after, against the norm band for
//   the member's age) · a status label earned at the first test and a
//   second label when the member beats their own baseline · $0
//   marginal cost (label + reveal, computed from logs at render, no
//   queue, no trainer time) · no points, no currency, no claim step.
// - Launch order (design §8, PROPOSED Q5): check-in, grip, balance,
//   walking, flexibility — one at a time, each only when its test +
//   system + reward all exist (no-promise rule, plan §1 rule 9).
//   GRIP is fully built here (test + system + reward). BALANCE,
//   WALKING, FLEXIBILITY are DATA DEFS ONLY (test + protocol + norms
//   from the design doc) so they can launch one at a time — their
//   full systems are NOT built yet.
// - Access DECIDED 2026-11-30 (G30, shape (a)): the niche programs
//   BUNDLE with a side-plan purchase. The join gate checks ownership
//   of the matching side plan. The check-in stays free for everyone
//   (lib/checkin.ts). Shape (a) cannot ship until the matching side
//   plan's content AND its test exist (plan §1 rule 12) — the grip
//   test exists after this build; the grip side-plan content is still
//   OWED (a separate agent owns the side-plan docs).
// - Labels are COMPUTED from logs at render, never stored — so they
//   survive lapse like every other earned label (AQ6 / G29). No
//   function here takes a tier or a membership state to decide a
//   label; a lapsed member's logs still earn their labels.
// - Medical boundary (design §10): no program diagnoses, screens
//   for a condition, or claims a medical result. Norm bands and
//   cut-offs are shown as bands and research findings, never as a
//   verdict on the member. The reveal never says "sarcopenia" and
//   never says "you are at high fall risk".
// - Trends within-test only: dynamometer kilograms never mix with
//   carry-hold weight x seconds, step counts never mix with 6MWT
//   metres. The member picks their test option and sticks to it; the
//   log records the option so a method change is visible.

import {
  addDays,
  mondayOf,
  weekKey,
  type TrackerTier,
} from "./tracker.ts";

// ---------------------------------------------------------------------------
// Config rows (design values, not code magic — change them here, not inline)
// ---------------------------------------------------------------------------

export type TrackingProgramSlug = "grip" | "balance" | "walking" | "flexibility";

/** Launch state of each program in the family. */
export type TrackingProgramLaunchStatus =
  | "built" // test + system + reward exist (grip)
  | "data-only"; // defs only — test + protocol + norms, no full system yet

/** A test option inside a program (one program, one trend per option). */
export type GripTestMethod = "dynamometer" | "carry-hold" | "dead-hang";
export type WalkingTestMethod = "step-test" | "six-minute-walk";

/** The qualification baseline for the family — OPEN (design Q2).
 *  Built to Grim's recommendation: inherit the check-in's 2 days/week
 *  (check-in Q6 DECIDED 2026-11-30). A member qualifies by training
 *  2 days in the week of the test. Alex derived recommended no
 *  baseline (anyone who logs can test). Gavin decides Q2; until then
 *  the code follows Grim's recommendation and this constant is the
 *  one place the rule lives. */
export const FAMILY_BASELINE_DAYS_PER_WEEK = 2;

/** Grip: the smallest change a person notices, 5.0–6.5 kg (MCID,
 *  arcanephysio.com). The improvement label uses the lower bound. */
export const GRIP_MCID_KG = 5.0;
/** Carry-hold improvement: the same pair held 30 seconds longer. */
export const CARRY_HOLD_IMPROVEMENT_SECONDS = 30;
/** 6MWT meaningful change: ~20 m small, ~50 m substantial (older
 *  adults, kinetically.ai). The step test has NO published MCID —
 *  its improvement label is "better than your baseline", stated
 *  plainly, never dressed up as a clinical threshold. */
export const SIX_MINUTE_WALK_MCID_SMALL_M = 20;
export const SIX_MINUTE_WALK_MCID_SUBSTANTIAL_M = 50;
/** Balance: a 10+ second difference between legs usually indicates
 *  an imbalance (peakfit.studio). */
export const BALANCE_SIDE_DIFFERENCE_SECONDS = 10;
/** Balance: under 5 seconds is the number researchers link to more
 *  falls (Vellas et al. 1997 — about twice as likely to have a fall
 *  that caused an injury). Shown as a research finding, never as a
 *  verdict on the member. */
export const BALANCE_VELLAS_SECONDS = 5;

/** Program names — PROPOSED working names (design Q4, Grim first,
 *  Alex derived second, both the same). Gavin names them. */
export const TRACKING_PROGRAM_NAMES: Record<TrackingProgramSlug, string> = {
  grip: "Grip Check",
  balance: "Balance Check",
  walking: "Walking Check",
  flexibility: "Reach Check",
};

/** First-test labels — PROPOSED (Gavin names them). Earned at the
 *  first logged test: the reward for the ACT of testing. */
export const TRACKING_FIRST_LABELS: Record<TrackingProgramSlug, string> = {
  grip: "Strong Grip",
  balance: "Steady",
  walking: "On the Move",
  flexibility: "Loose",
};

/** Improvement labels — PROPOSED (Gavin names them). Earned when the
 *  member beats their own baseline: the reward for the RESULT. */
export const TRACKING_IMPROVEMENT_LABELS: Record<TrackingProgramSlug, string> = {
  grip: "Stronger Grip",
  balance: "Steadier",
  walking: "Further",
  flexibility: "Looser",
};

/** One-sentence lines — PROPOSED (Gavin decides the line). */
export const TRACKING_ONE_SENTENCES: Record<TrackingProgramSlug, string> = {
  grip: "Squeeze it, hold it, or hang from it — and watch your grip get stronger.",
  balance: "Stand on one leg — and watch yourself stand longer.",
  walking: "Walk further without stopping — and watch the distance grow.",
  flexibility: "Reach further — and watch yourself bend easier.",
};

// ---------------------------------------------------------------------------
// Canonical defs — one def per program
// {slug, name, test, protocol, unit, norms}
// ---------------------------------------------------------------------------

export interface NormBand {
  /** "60–69" — the age band the published norm covers. */
  ageBand: string;
  sex: "men" | "women" | "all";
  low: number;
  high: number;
  unit: string;
  source: string;
}

export interface NormMean {
  ageBand: string;
  sex: "men" | "women" | "all";
  /** Published mean (not a band) — the reveal says "about X". */
  mean: number;
  unit: string;
  source: string;
}

export interface TrackingProgramDef {
  slug: TrackingProgramSlug;
  name: string;
  oneSentence: string;
  /** The test, in plain words. */
  test: string;
  /** The written protocol (the filmed demo shows the same steps). */
  protocol: string;
  /** Units the test logs in. */
  unit: string;
  /** Test/retest cadence in weeks — repeats every cycle, forever. */
  cadenceWeeks: number;
  launchStatus: TrackingProgramLaunchStatus;
  /** The routine line: the program keeps going, every cycle. */
  routineLine: string;
  /** Sourced norms. Only bands the research actually publishes are
   *  listed — an age/sex the sources do not cover returns no band,
   *  never an invented one. */
  norms: {
    bands?: NormBand[];
    means?: NormMean[];
    /** Clinical cut-off below which strength is low (EWGSOP2). */
    cutoff?: { men: number; women: number; unit: string; source: string };
    notes?: string[];
  };
  labels: { first: string; improvement: string };
  /** What earns the improvement label, in plain words. */
  improvementRule: string;
  /** Safety lines carried in the copy (instructions, not gates). */
  safetyLines: string[];
}

export const TRACKING_PROGRAMS: TrackingProgramDef[] = [
  {
    slug: "grip",
    name: "Grip Check",
    oneSentence: TRACKING_ONE_SENTENCES.grip,
    test: "Hand dynamometer (primary) — squeeze as hard as you can. Farmer-carry hold (fallback) — hold the heaviest pair you can for as long as you can. Dead hang (alternative) — hang from a bar until your grip gives out.",
    protocol:
      "Dynamometer (ASHT standard): seated, shoulder neutral, elbow flexed 90°, forearm neutral, wrist 0–30° extension, dynamometer handle at the second position; squeeze 3–5 seconds; three trials per hand, rest 30–60 seconds between trials, record the best score per hand. Carry hold: pick up the heaviest pair of dumbbells you can hold and time how long you can hold them at your sides before your fingers open. Dead hang: hang from a pull-up bar with straight arms until your grip gives out. Test every 4 weeks, on the same day of the week, before training. Pick your test and stick to it — the numbers never mix.",
    unit: "kg",
    cadenceWeeks: 4,
    launchStatus: "built",
    routineLine:
      "Test every 4 weeks, for as long as you train — the routine keeps going, and every retest shows you where you stand.",
    norms: {
      bands: [
        {
          ageBand: "60–69",
          sex: "men",
          low: 33,
          high: 43,
          unit: "kg",
          source: "Bohannon 2019 (right hand)",
        },
        {
          ageBand: "60–69",
          sex: "women",
          low: 21,
          high: 27,
          unit: "kg",
          source: "Bohannon 2019 (right hand)",
        },
      ],
      cutoff: {
        men: 27,
        women: 16,
        unit: "kg",
        source: "EWGSOP2 — below 27 kg (men) or 16 kg (women) is low strength",
      },
      notes: [
        "Digital dynamometers (e.g. Camry EH101, typically $20–40) correlate above 0.97 with the Jamar reference in adults over 60.",
        "Meaningful change (MCID): 5.0–6.5 kg.",
        "Carry-hold benchmark (trainer benchmark, not a clinical norm): carrying 70% of body weight for 90 seconds is very good.",
        "Dead-hang trainer ranges: men 0–30 s beginner, 30–60 s intermediate, 60+ s advanced; women 0–20 s / 20–40 s / 40+ s.",
      ],
    },
    labels: { first: "Strong Grip", improvement: "Stronger Grip" },
    improvementRule:
      "Dynamometer: beat your own baseline by at least 5 kg. Carry hold: hold a heavier pair for the same time, or the same pair for 30 seconds longer. Dead hang: beat your own baseline time.",
    safetyLines: [],
  },
  {
    slug: "balance",
    name: "Balance Check",
    oneSentence: TRACKING_ONE_SENTENCES.balance,
    test: "Single-leg stance (unipedal stance test) — stand on one leg, best of three tries per leg, eyes open.",
    protocol:
      "Stand barefoot next to a kitchen counter or sturdy chair, arms crossed, lift one foot a few inches off the floor, start the timer. Stop when the raised foot touches the floor or the standing leg, or you grab the counter. Best of three tries per leg; the score is the best time in seconds. Test every 2 weeks. Eyes open — eyes-closed is a different test and is not scored.",
    unit: "seconds",
    cadenceWeeks: 2,
    launchStatus: "data-only",
    routineLine:
      "Test every 2 weeks, for as long as you train — the routine keeps going, and every retest shows you where you stand.",
    norms: {
      means: [
        { ageBand: "60–69", sex: "all", mean: 32.1, unit: "seconds", source: "Springer et al. 2007 (best of three, eyes open)" },
        { ageBand: "70–79", sex: "all", mean: 21.5, unit: "seconds", source: "Springer et al. 2007 (best of three, eyes open)" },
        { ageBand: "80–99", sex: "all", mean: 9.4, unit: "seconds", source: "Springer et al. 2007 (best of three, eyes open)" },
      ],
      notes: [
        "Men and women do not differ meaningfully (Springer et al. 2007).",
        "Under 5 seconds is the number researchers link to more falls (Vellas et al. 1997) — shown as a research finding, never as a verdict on the member.",
        "A 10+ second difference between legs usually indicates an imbalance.",
        "The test is commonly capped at 30 seconds.",
      ],
    },
    labels: { first: "Steady", improvement: "Steadier" },
    improvementRule:
      "Beat your own baseline on the weaker leg — any improvement on the weaker leg counts, because the weaker leg is the one that matters.",
    safetyLines: [
      "Stand next to a counter you can grab. Stop if you feel dizzy. Never test alone the first time if you have fallen before.",
    ],
  },
  {
    slug: "walking",
    name: "Walking Check",
    oneSentence: TRACKING_ONE_SENTENCES.walking,
    test: "2-minute step-in-place test (primary) — march in place for 2 minutes, count the steps. 6-minute walk test (option) — walk as far as possible in 6 minutes on a flat, straight course.",
    protocol:
      "Step test (Senior Fitness Test): march in place for 2 minutes, lifting each knee to a mark at mid-thigh height, and count the steps (right leg reaching the mark). 6-minute walk (ATS 2002): walk as far as possible in 6 minutes on a flat, hard, straight course (30-metre track with cones at each end), same course every time. Test every 4 weeks. Pick your test and stick to it — step counts never mix with metres.",
    unit: "steps",
    cadenceWeeks: 4,
    launchStatus: "data-only",
    routineLine:
      "Test every 4 weeks, for as long as you train — the routine keeps going, and every retest shows you where you stand.",
    norms: {
      bands: [
        {
          ageBand: "60–64",
          sex: "men",
          low: 87,
          high: 115,
          unit: "steps",
          source: "Rikli & Jones, Senior Fitness Test (2-minute step)",
        },
        {
          ageBand: "60–64",
          sex: "women",
          low: 75,
          high: 107,
          unit: "steps",
          source: "Rikli & Jones, Senior Fitness Test (2-minute step)",
        },
        {
          ageBand: "60–69",
          sex: "men",
          low: 560,
          high: 560,
          unit: "metres",
          source: "Bohannon meta-analysis (6-minute walk, mean distance)",
        },
        {
          ageBand: "60–69",
          sex: "women",
          low: 505,
          high: 505,
          unit: "metres",
          source: "Bohannon meta-analysis (6-minute walk, mean distance)",
        },
      ],
      notes: [
        "6-minute walk meaningful change: about 20 m (small) to 50 m (substantial) in older adults.",
        "The step test has no published MCID in the sources consulted — the reveal says how many steps you gained, never 'a meaningful change'.",
      ],
    },
    labels: { first: "On the Move", improvement: "Further" },
    improvementRule:
      "Beat your own baseline — any improvement counts (no sourced meaningful-change threshold for the step test, so the threshold is 'better than your baseline', stated plainly).",
    safetyLines: [
      "Stop for chest pain, lightheadedness, or dizziness. The test may be delayed after a heart attack in the last month, or with severe uncontrolled high blood pressure.",
    ],
  },
  {
    slug: "flexibility",
    name: "Reach Check",
    oneSentence: TRACKING_ONE_SENTENCES.flexibility,
    test: "Chair sit-and-reach (lower-body flexibility) + back scratch (shoulder flexibility) — both from the Senior Fitness Test.",
    protocol:
      "Chair sit-and-reach: sit on the front edge of a sturdy chair (against a wall), one foot flat, the other leg extended straight with the heel on the floor and toes up; hands one on top of the other, reach toward the toes, hold 2 seconds; the score is the distance from fingertips to toes in inches (positive past the toes, negative short of them); best of two per leg. Back scratch: one hand over the shoulder, one from below, middle fingers toward each other behind the back; the score is the gap/overlap in inches. Test every 4 weeks. A second person reading the distance is best.",
    unit: "in",
    cadenceWeeks: 4,
    launchStatus: "data-only",
    routineLine:
      "Test every 4 weeks, for as long as you train — the routine keeps going, and every retest shows you where you stand.",
    norms: {
      bands: [
        {
          ageBand: "70–74",
          sex: "men",
          low: -3.5,
          high: 2.5,
          unit: "in",
          source: "Jones & Rikli 2002 (chair sit-and-reach)",
        },
        {
          ageBand: "70–74",
          sex: "women",
          low: -1.0,
          high: 4.0,
          unit: "in",
          source: "Jones & Rikli 2002 (chair sit-and-reach)",
        },
      ],
      notes: [
        "Back scratch, women 70–74: median −1.7 in.",
        "Flexibility changes slowly — a 2-week cadence would show noise, not progress, so the cadence is 4 weeks.",
      ],
    },
    labels: { first: "Loose", improvement: "Looser" },
    improvementRule:
      "Beat your own baseline on either measure (reach or scratch).",
    safetyLines: [
      "Do not do the chair sit-and-reach if you have severe osteoporosis. If you have a history of back problems or hip replacement, check with your doctor first.",
    ],
  },
];

export function trackingProgramDef(slug: TrackingProgramSlug): TrackingProgramDef {
  return TRACKING_PROGRAMS.find((d) => d.slug === slug)!;
}

// ---------------------------------------------------------------------------
// Test-log rows (mirror lib/test-logs-migration.sql exactly)
// ---------------------------------------------------------------------------

export interface TestLogRow {
  id: number;
  email: string;
  program: TrackingProgramSlug;
  /** Which test option was used — the trend never mixes options. */
  test: string;
  /** Hand / leg / side the number belongs to, when the test has one:
   *  "right" | "left" | "dominant" | "non-dominant" | "reach-left" |
   *  "reach-right" | "scratch" — null when the test has a single number. */
  measure: string | null;
  value: number;
  unit: string;
  /** Free-text method note (e.g. which dynamometer) — a method change
   *  is visible in the log, so a trend that jumps on a method change
   *  is not mistaken for progress. */
  method: string | null;
  tested_at: string; // ISO timestamp
  note: string | null;
  created_at: string;
}

export function logsForProgram(
  logs: TestLogRow[],
  slug: TrackingProgramSlug,
  test?: string
): TestLogRow[] {
  return logs
    .filter((l) => l.program === slug && (test === undefined || l.test === test))
    .sort((a, b) => (a.tested_at < b.tested_at ? -1 : 1));
}

export function baselineTest(logs: TestLogRow[]): TestLogRow | null {
  return logs.length > 0 ? logs[0] : null;
}

export function latestTest(logs: TestLogRow[]): TestLogRow | null {
  return logs.length > 0 ? logs[logs.length - 1] : null;
}

// ---------------------------------------------------------------------------
// Grip — the fully built program (test + system + reward)
// ---------------------------------------------------------------------------

export type GripSex = "men" | "women";

/** The Bohannon norm band for the member's sex, age band, and hand —
 *  or null when the sources publish no band for that member. Only
 *  the 60–69 right-hand bands are sourced in the design doc; an
 *  unsourced band is never invented. */
export function gripNormBand(
  sex: GripSex,
  ageBand: string,
  hand: string
): { low: number; high: number; unit: string } | null {
  const def = trackingProgramDef("grip");
  const band = (def.norms.bands ?? []).find(
    (b) => b.sex === sex && b.ageBand === ageBand && b.unit === "kg"
  );
  if (!band) return null;
  // The sourced bands are right-hand norms. A left-hand number is
  // still logged and trended — it is just never judged against the
  // right-hand band.
  if (hand !== "right" && hand !== "dominant") return null;
  return { low: band.low, high: band.high, unit: band.unit };
}

/** EWGSOP2 low-strength cut-off: below 27 kg (men) or 16 kg (women). */
export function gripCutoffKg(sex: GripSex): number {
  return sex === "men" ? 27 : 16;
}

export function gripBelowCutoff(sex: GripSex, valueKg: number): boolean {
  return valueKg < gripCutoffKg(sex);
}

/** Dead-hang trainer ranges (Sorensen, via the Denver Post). */
export function deadHangBand(
  sex: GripSex,
  seconds: number
): "beginner" | "intermediate" | "advanced" {
  if (sex === "men") {
    if (seconds < 30) return "beginner";
    if (seconds < 60) return "intermediate";
    return "advanced";
  }
  if (seconds < 20) return "beginner";
  if (seconds < 40) return "intermediate";
  return "advanced";
}

export interface CarryHoldResult {
  weightLb: number;
  holdSeconds: number;
}

/** Carry-hold improvement (the fallback): hold a heavier pair for
 *  the same time, or the same pair for 30 seconds longer. */
export function carryHoldImproved(
  baseline: CarryHoldResult,
  latest: CarryHoldResult
): boolean {
  if (
    latest.weightLb > baseline.weightLb &&
    latest.holdSeconds >= baseline.holdSeconds
  )
    return true;
  if (
    latest.weightLb === baseline.weightLb &&
    latest.holdSeconds >= baseline.holdSeconds + CARRY_HOLD_IMPROVEMENT_SECONDS
  )
    return true;
  return false;
}

export interface GripEvaluation {
  method: GripTestMethod;
  baseline: TestLogRow | null;
  latest: TestLogRow | null;
  /** Dynamometer only: latest minus baseline, in kg. */
  changeKg: number | null;
  normBand: { low: number; high: number; unit: string } | null;
  /** Latest inside the norm band for the member's age/sex (null when
   *  no band is published for them). */
  inNormBand: boolean | null;
  /** Latest below the EWGSOP2 cut-off (dynamometer only). */
  belowCutoff: boolean | null;
  firstLabelEarned: boolean;
  improvementLabelEarned: boolean;
  /** The reveal lines (U3) — the member's own numbers, before/after,
   *  against the norm band. Never a diagnosis. */
  revealLines: string[];
}

/** Evaluate the grip program from the member's dynamometer logs
 *  (primary) — or from carry-hold / dead-hang logs when that is the
 *  member's test. Trends are within-test only: the caller passes the
 *  logs for ONE test option. */
export function evaluateGrip(
  logs: TestLogRow[],
  opts: { sex: GripSex; ageBand: string; hand?: string }
): GripEvaluation {
  const method = (logs[0]?.test as GripTestMethod | undefined) ?? "dynamometer";
  const baseline = baselineTest(logs);
  const latest = latestTest(logs);
  const firstLabelEarned = logs.length > 0;

  if (method === "carry-hold") {
    // Carry-hold logs carry weight x seconds: value = hold seconds,
    // method field holds the pair weight ("pair_lb:25").
    const read = (l: TestLogRow): CarryHoldResult | null => {
      const m = /^pair_lb:(\d+(?:\.\d+)?)$/.exec(l.method ?? "");
      if (!m) return null;
      return { weightLb: Number(m[1]), holdSeconds: l.value };
    };
    const b = baseline ? read(baseline) : null;
    const la = latest ? read(latest) : null;
    const improved = b && la ? carryHoldImproved(b, la) : false;
    const revealLines: string[] = [];
    if (b && la) {
      revealLines.push(
        `Your carry hold: ${la.weightLb} lb for ${la.holdSeconds} seconds (was ${b.weightLb} lb for ${b.holdSeconds} seconds).`
      );
      revealLines.push(
        improved
          ? "You held more — that is your grip getting stronger."
          : "Not yet past your baseline — the hold is the training, keep carrying."
      );
    }
    return {
      method,
      baseline,
      latest,
      changeKg: null,
      normBand: null,
      inNormBand: null,
      belowCutoff: null,
      firstLabelEarned,
      improvementLabelEarned: improved,
      revealLines,
    };
  }

  if (method === "dead-hang") {
    const b = baseline?.value ?? null;
    const la = latest?.value ?? null;
    const improved = b !== null && la !== null && la > b;
    const revealLines: string[] = [];
    if (b !== null && la !== null) {
      const band = deadHangBand(opts.sex, la);
      revealLines.push(
        `Your dead hang: ${la} seconds (was ${b} seconds) — ${band}.`
      );
    }
    return {
      method,
      baseline,
      latest,
      changeKg: null,
      normBand: null,
      inNormBand: null,
      belowCutoff: null,
      firstLabelEarned,
      improvementLabelEarned: improved,
      revealLines,
    };
  }

  // Dynamometer (primary).
  const changeKg =
    baseline && latest ? Math.round((latest.value - baseline.value) * 10) / 10 : null;
  const normBand = gripNormBand(opts.sex, opts.ageBand, opts.hand ?? "right");
  const inNormBand =
    normBand && latest
      ? latest.value >= normBand.low && latest.value <= normBand.high
      : null;
  const belowCutoff = latest ? gripBelowCutoff(opts.sex, latest.value) : null;
  const improvementLabelEarned =
    changeKg !== null && changeKg >= GRIP_MCID_KG;
  const revealLines: string[] = [];
  if (baseline && latest) {
    revealLines.push(
      `Your grip: ${latest.value} kg (was ${baseline.value} kg).`
    );
    if (normBand) {
      const sexWord = opts.sex === "men" ? "men" : "women";
      if (inNormBand) {
        revealLines.push(
          `The typical range for ${sexWord} your age is ${normBand.low}–${normBand.high} kg — you are in it now.`
        );
      } else if (latest.value < normBand.low) {
        revealLines.push(
          `The typical range for ${sexWord} your age is ${normBand.low}–${normBand.high} kg — you are below it for now.`
        );
      } else {
        revealLines.push(
          `The typical range for ${sexWord} your age is ${normBand.low}–${normBand.high} kg — you are above it.`
        );
      }
    }
    if (changeKg !== null && changeKg >= GRIP_MCID_KG) {
      revealLines.push(
        `You gained ${changeKg} kg — that is a change you would notice.`
      );
    }
    if (belowCutoff) {
      // The medical boundary: a band and a link, never a diagnosis.
      revealLines.push(
        "Below the typical range for your age — talk to your doctor if you are concerned."
      );
    }
  }
  return {
    method,
    baseline,
    latest,
    changeKg,
    normBand,
    inNormBand,
    belowCutoff,
    firstLabelEarned,
    improvementLabelEarned,
    revealLines,
  };
}

// ---------------------------------------------------------------------------
// Balance / walking / flexibility — data defs only (no full system yet)
// ---------------------------------------------------------------------------

/** Springer 2007 mean single-leg stance, seconds, by age band. */
export function balanceNormMean(ageBand: string): number | null {
  const def = trackingProgramDef("balance");
  const m = (def.norms.means ?? []).find((x) => x.ageBand === ageBand);
  return m ? m.mean : null;
}

/** Rikli & Jones 2-minute step norm band, steps. */
export function stepTestNormBand(
  sex: GripSex,
  ageBand: string
): { low: number; high: number; unit: string } | null {
  const def = trackingProgramDef("walking");
  const band = (def.norms.bands ?? []).find(
    (b) => b.sex === sex && b.ageBand === ageBand && b.unit === "steps"
  );
  return band ? { low: band.low, high: band.high, unit: band.unit } : null;
}

/** Bohannon 6-minute walk mean distance, metres. */
export function sixMinuteWalkNormMean(sex: GripSex, ageBand: string): number | null {
  const def = trackingProgramDef("walking");
  const band = (def.norms.bands ?? []).find(
    (b) => b.sex === sex && b.ageBand === ageBand && b.unit === "metres"
  );
  return band ? band.low : null;
}

/** Chair sit-and-reach norm band, inches (Jones & Rikli 2002). */
export function sitAndReachNormBand(
  sex: GripSex,
  ageBand: string
): { low: number; high: number; unit: string } | null {
  const def = trackingProgramDef("flexibility");
  const band = (def.norms.bands ?? []).find(
    (b) => b.sex === sex && b.ageBand === ageBand && b.unit === "in"
  );
  return band ? { low: band.low, high: band.high, unit: band.unit } : null;
}

/** Improvement for the data-only programs: better than your own
 *  baseline. The walking step test has no published MCID, so the
 *  threshold is "better than baseline", stated plainly — never
 *  dressed up as a clinical threshold. */
export function improvedOverBaseline(
  baselineValue: number | null,
  latestValue: number | null
): boolean {
  return baselineValue !== null && latestValue !== null && latestValue > baselineValue;
}

// ---------------------------------------------------------------------------
// Labels — computed from logs at render, never stored
// ---------------------------------------------------------------------------

export interface EarnedLabel {
  program: TrackingProgramSlug;
  label: string;
  kind: "first" | "improvement";
  earnedDate: string; // YYYY-MM-DD of the test that earned it
}

/** All labels the member has earned, from their test logs alone.
 *  This function takes NO tier or membership input — a label is
 *  training history, not a membership perk, so it survives lapse
 *  (AQ6 / G29): a member who earned "Strong Grip", lapses, and
 *  returns still holds it, because the logs are still there. */
export function trackingLabels(logs: TestLogRow[]): EarnedLabel[] {
  const out: EarnedLabel[] = [];
  for (const slug of ["grip", "balance", "walking", "flexibility"] as TrackingProgramSlug[]) {
    const def = trackingProgramDef(slug);
    const programLogs = logsForProgram(logs, slug);
    if (programLogs.length === 0) continue;
    const first = programLogs[0];
    out.push({
      program: slug,
      label: def.labels.first,
      kind: "first",
      earnedDate: first.tested_at.slice(0, 10),
    });
    // Improvement: latest beats baseline by the program's rule.
    const latest = programLogs[programLogs.length - 1];
    let improved = false;
    if (slug === "grip") {
      if (first.test === "dynamometer") {
        improved = latest.value - first.value >= GRIP_MCID_KG;
      } else if (first.test === "carry-hold") {
        const read = (l: TestLogRow): CarryHoldResult | null => {
          const m = /^pair_lb:(\d+(?:\.\d+)?)$/.exec(l.method ?? "");
          return m ? { weightLb: Number(m[1]), holdSeconds: l.value } : null;
        };
        const b = read(first);
        const la = read(latest);
        improved = b && la ? carryHoldImproved(b, la) : false;
      } else {
        improved = latest.value > first.value;
      }
    } else {
      // Balance (weaker leg), walking, flexibility: better than baseline.
      // Balance logs two rows per test (left/right); the weaker leg is
      // the headline, so compare the weaker leg's best at baseline vs
      // latest test date.
      if (slug === "balance") {
        const byDate = new Map<string, number[]>();
        for (const l of programLogs) {
          byDate.set(l.tested_at.slice(0, 10), [
            ...(byDate.get(l.tested_at.slice(0, 10)) ?? []),
            l.value,
          ]);
        }
        const dates = [...byDate.keys()].sort();
        const weaker = (d: string) => Math.min(...byDate.get(d)!);
        improved =
          dates.length > 1 && weaker(dates[dates.length - 1]) > weaker(dates[0]);
      } else {
        improved = latest.value > first.value;
      }
    }
    if (improved) {
      out.push({
        program: slug,
        label: def.labels.improvement,
        kind: "improvement",
        earnedDate: latest.tested_at.slice(0, 10),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Access — DECIDED (G30, shape (a)): bundle with a side-plan purchase
// ---------------------------------------------------------------------------

/** The matching $249 side plan for each tracking program. The product
 *  slugs are the catalog's — the catalog is OWED (plan §1 rule 12:
 *  no side plan is shown or sold until its content and its test
 *  exist), so these slugs are the join gate's keys, not live products.
 *  The paired side-plan ideas (grip / balance / walking / reaching)
 *  are Gavin's 2026-11-30 brainstorm, NOT decided as catalog items. */
export const SIDE_PLAN_PRODUCT_BY_PROGRAM: Record<TrackingProgramSlug, string> = {
  grip: "side-plan-grip",
  balance: "side-plan-balance",
  walking: "side-plan-walking",
  flexibility: "side-plan-flexibility",
};

export function ownsSidePlan(
  ownedProducts: string[],
  slug: TrackingProgramSlug
): boolean {
  return ownedProducts.includes(SIDE_PLAN_PRODUCT_BY_PROGRAM[slug]);
}

/** The join gate (shape (a)): a member joins the program in one tap
 *  when they own the matching side plan. The test, the system, and
 *  the reward do not change with the tier — only who can join. */
export function canJoinTrackingProgram(
  ownedProducts: string[],
  slug: TrackingProgramSlug
): boolean {
  return ownsSidePlan(ownedProducts, slug);
}

/** What a member who does not own the plan sees: the program, its
 *  test, its reward, and the one-line reason + link. Never a blank
 *  page, never a dead end. */
export function trackingProgramLockedLine(slug: TrackingProgramSlug): string {
  const def = trackingProgramDef(slug);
  return `Comes with the ${def.name.replace(" Check", "")} Plan — buy the plan to track this.`;
}

export type SidePlanPurchasePath = "standard" | "subscribe-today" | "outright";

export interface SidePlanPurchaseTerms {
  /** Price of the plan itself. */
  planPrice: number;
  /** First month of premium membership, subscribe-today only. */
  firstMonthPrice: number | null;
  /** Completion money-back (premium only): the price paid back on
   *  completing the first 8 weeks, guaranteed. */
  completionMoneyBack: boolean;
  /** No-improvement guarantee refund: all buyers, Starter shape. */
  guaranteeRefund: boolean;
  /** The 1 free Written Fix finish award on completing the first
   *  8 weeks — all buyers. */
  finishAwardWrittenFix: boolean;
}

/** What a buyer pays for a side plan + its bundled tracking program
 *  (DECIDED — G30 / plan §2.10). Top-tier $149 + money-back on
 *  completion; core $249 list, no money-back; free/non-member the
 *  subscribe-today offer (plan FREE + $49 first month of premium —
 *  the $49 is NOT refunded, the money-back is the plan price only)
 *  or $249 outright. The guarantee refund applies to ALL buyers.
 *  Founding members are top tier. */
export function sidePlanPurchaseTerms(
  tier: TrackerTier,
  path: SidePlanPurchasePath = "standard"
): SidePlanPurchaseTerms {
  if (tier === "top") {
    return {
      planPrice: 149,
      firstMonthPrice: null,
      completionMoneyBack: true,
      guaranteeRefund: true,
      finishAwardWrittenFix: true,
    };
  }
  if (tier === "core") {
    return {
      planPrice: 249,
      firstMonthPrice: null,
      completionMoneyBack: false,
      guaranteeRefund: true,
      finishAwardWrittenFix: true,
    };
  }
  // Free member / non-member.
  if (path === "subscribe-today") {
    return {
      planPrice: 0,
      firstMonthPrice: 49,
      completionMoneyBack: false, // no plan price to refund — the plan is free
      guaranteeRefund: true,
      finishAwardWrittenFix: true,
    };
  }
  return {
    planPrice: 249,
    firstMonthPrice: null,
    completionMoneyBack: false,
    guaranteeRefund: true,
    finishAwardWrittenFix: true,
  };
}

// ---------------------------------------------------------------------------
// Baseline gate (family Q2 — OPEN, built to Grim's recommendation)
// ---------------------------------------------------------------------------

/** Does the member meet the family baseline in the Mon–Sun week
 *  containing `day`: at least 2 logged training days that week (any
 *  program — the baseline is a training floor, not a second
 *  complete-week rule). `sessionDays` are distinct YYYY-MM-DD days
 *  with a logged session. */
export function meetsFamilyBaseline(
  sessionDays: string[],
  day: string
): boolean {
  const week = weekKey(day);
  const inWeek = new Set(sessionDays.filter((d) => weekKey(d) === week));
  return inWeek.size >= FAMILY_BASELINE_DAYS_PER_WEEK;
}

// ---------------------------------------------------------------------------
// Cadence + the "Your Tests" account view
// ---------------------------------------------------------------------------

/** Next test due date (YYYY-MM-DD) from the last test date. The
 *  cadence repeats every cycle, forever — the routine never ends. */
export function nextTestDueDay(lastTestDay: string, cadenceWeeks: number): string {
  return addDays(lastTestDay, cadenceWeeks * 7);
}

/** "Test due this week": the due date falls in the current Mon–Sun
 *  week, or earlier (overdue still counts as due — the account never
 *  hides a missed test). */
export function isTestDueWeek(
  lastTestDay: string | null,
  cadenceWeeks: number,
  nowDay: string
): boolean {
  if (lastTestDay === null) return true; // never tested — the first test is due
  const due = nextTestDueDay(lastTestDay, cadenceWeeks);
  return nowDay >= due || weekKey(nowDay) === weekKey(due);
}

export interface YourTestsLine {
  slug: TrackingProgramSlug;
  name: string;
  oneSentence: string;
  launchStatus: TrackingProgramLaunchStatus;
  joined: boolean;
  /** The locked line for a member who cannot join yet (null when joined). */
  lockedLine: string | null;
  latestValue: number | null;
  latestUnit: string | null;
  latestDate: string | null;
  nextDueDay: string | null;
  dueThisWeek: boolean;
  labels: EarnedLabel[];
  routineLine: string;
}

/** "Your Tests" — the one account view for the whole family (design
 *  §9, PROPOSED name). Each program on one line: its name, its
 *  latest number, its next test due date, and its label if earned.
 *  `joinedSlugs` is the member's opt-ins (one tap to join, one tap
 *  to leave); a member with a test log for a program counts as
 *  joined for that program — the log is the join. Opt-in persistence
 *  is OWED: no table is invented here, so until it exists the caller
 *  derives `joinedSlugs` from the logs. */
export function yourTestsView(input: {
  ownedProducts: string[];
  joinedSlugs: string[];
  logs: TestLogRow[];
  nowDay: string;
}): YourTestsLine[] {
  const labels = trackingLabels(input.logs);
  return TRACKING_PROGRAMS.map((def) => {
    const programLogs = logsForProgram(input.logs, def.slug);
    const latest = latestTest(programLogs);
    const joined =
      input.joinedSlugs.includes(def.slug) || programLogs.length > 0;
    const canJoin = canJoinTrackingProgram(input.ownedProducts, def.slug);
    return {
      slug: def.slug,
      name: def.name,
      oneSentence: def.oneSentence,
      launchStatus: def.launchStatus,
      joined,
      lockedLine: !joined && !canJoin ? trackingProgramLockedLine(def.slug) : null,
      latestValue: latest ? latest.value : null,
      latestUnit: latest ? latest.unit : null,
      latestDate: latest ? latest.tested_at.slice(0, 10) : null,
      nextDueDay: latest
        ? nextTestDueDay(latest.tested_at.slice(0, 10), def.cadenceWeeks)
        : null,
      dueThisWeek: isTestDueWeek(
        latest ? latest.tested_at.slice(0, 10) : null,
        def.cadenceWeeks,
        input.nowDay
      ),
      labels: labels.filter((l) => l.program === def.slug),
      routineLine: def.routineLine,
    };
  });
}

/** The reveal (U3 mechanism) for a program: the member's own
 *  before/after numbers at the test. Grip is fully built; the
 *  data-only programs reveal before/after against their norm band
 *  from the defs, without inventing a threshold. */
export function trackingReveal(
  slug: TrackingProgramSlug,
  logs: TestLogRow[],
  opts?: { sex?: GripSex; ageBand?: string; hand?: string }
): string[] {
  if (slug === "grip") {
    return evaluateGrip(logs, {
      sex: opts?.sex ?? "men",
      ageBand: opts?.ageBand ?? "60–69",
      hand: opts?.hand ?? "right",
    }).revealLines;
  }
  const def = trackingProgramDef(slug);
  const programLogs = logsForProgram(logs, slug);
  const baseline = baselineTest(programLogs);
  const latest = latestTest(programLogs);
  if (!baseline || !latest) return [];
  if (slug === "balance") {
    // Two rows per test (left/right); the weaker leg is the headline.
    const byDate = new Map<string, number[]>();
    for (const l of programLogs) {
      byDate.set(l.tested_at.slice(0, 10), [
        ...(byDate.get(l.tested_at.slice(0, 10)) ?? []),
        l.value,
      ]);
    }
    const dates = [...byDate.keys()].sort();
    const weaker = (d: string) => Math.min(...byDate.get(d)!);
    const lines = [
      `Your balance (weaker leg): ${weaker(dates[dates.length - 1])} seconds (was ${weaker(dates[0])} seconds).`,
    ];
    if (weaker(dates[dates.length - 1]) > weaker(dates[0])) {
      lines.push("You stood longer on your weaker leg — that is progress you can see.");
    }
    return lines;
  }
  const lines = [
    `Your ${def.name.toLowerCase()}: ${latest.value} ${latest.unit} (was ${baseline.value} ${baseline.unit}).`,
  ];
  if (latest.value > baseline.value) {
    lines.push("You beat your own baseline — that is progress you can see.");
  }
  return lines;
}

// Re-exported for callers that already import day math from tracker.
export { mondayOf };
