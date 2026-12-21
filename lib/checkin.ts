// The 2-Week Check-In (implementation plan Part 2 row 30 —
// extra-tracking-reward-design-DRAFT.md). The first member of the
// tracking-programs family (lib/tracking-programs.ts) and the pattern
// every program follows: opt-in, pair/test rule, label + reveal, $0.
//
// PURE logic: no database, no env, no fetch. Every function here is
// testable without a database (see lib/checkin.test.ts). The check-in
// reads the EXISTING tracker logs — `body_weight_logs`,
// `measurement_logs`, `session_logs` (lib/tracker.ts) — and computes
// everything from them at render. NO new table. $0.
//
// DECIDED 2026-11-30 (Gavin, his direction): the weigh-in gate STAYS
// for Train 12, Get 4 Free — a complete week still needs ≥1 weigh-in
// (tenure rule 3). The check-in does not change that — it rides on it.
// One weigh-in serves both programs (§2.3): the weekly weigh-in that
// gates the 12-week earn and the check-in weigh-in are the SAME action.
// The member is never asked to weigh in twice for two programs.
// The measurement is NEVER a condition of the 12-week earn.
//
// Hierarchy: training is the main program; the check-in is the side
// program — it shows you what the training did, it never replaces the
// training. A member who never checks in loses only the check-in
// reward. A member who checks in gets the proof of their progress.
//
// Open questions Q1–Q5 are PROPOSED (built to the recommendations
// below) — never present them as decided:
//   Q1 name "The 2-Week Check-In" · Q2 label "On the Record" ·
//   Q3 measurement minimum (weight + at least one measurement) ·
//   Q4 reveal surface (account only, no email) ·
//   Q5 pair rule (per-cycle pairs).
// Q6 baseline is DECIDED 2026-11-30 (Gavin tapped "2 days a week to
// qualify"): a check-in counts toward a pair only in a week where the
// member trained >= 2 days that week (logged sessions, any program).

import {
  addDays,
  mondayOf,
  weekKey,
  type BodyWeightLogRow,
  type MeasurementLogRow,
} from "./tracker.ts";

// ---------------------------------------------------------------------------
// Config rows (design values, not code magic — change them here, not inline)
// ---------------------------------------------------------------------------

/** Q1 name — PROPOSED. */
export const CHECKIN_NAME = "The 2-Week Check-In";
/** Q2 label — PROPOSED. Earned at the first completed pair. */
export const CHECKIN_LABEL = "On the Record";
/** Q6 baseline — DECIDED 2026-11-30: 2 days/week of training qualifies. */
export const CHECKIN_BASELINE_DAYS_PER_WEEK = 2;
/** Q3 measurement minimum — PROPOSED: weight + at least one measurement. */
export const CHECKIN_MEASUREMENT_MINIMUM = 1;
/** Q4 reveal surface — PROPOSED: account only, no email. */
export const CHECKIN_REVEAL_SURFACE = "account" as const;
/** The member's 4-week cycle splits into two 2-week windows. */
export const CHECKIN_WINDOW_DAYS = 14;
export const CHECKIN_CYCLE_DAYS = 28;

// ---------------------------------------------------------------------------
// Inputs (the tracker rows, reduced to what the check-in reads)
// ---------------------------------------------------------------------------

export interface CheckinWeight {
  date: string; // YYYY-MM-DD
  weight_lb: number;
}

export interface CheckinMeasurement {
  date: string; // YYYY-MM-DD
  measurement: string; // waist | hips | chest | upper arm | thigh
  value: number;
  unit: string;
}

export function weightsFromRows(rows: BodyWeightLogRow[]): CheckinWeight[] {
  return rows.map((r) => ({
    date: r.weighed_at.slice(0, 10),
    weight_lb: r.weight_lb,
  }));
}

export function measurementsFromRows(rows: MeasurementLogRow[]): CheckinMeasurement[] {
  return rows.map((r) => ({
    date: r.measured_at.slice(0, 10),
    measurement: r.measurement,
    value: r.value,
    unit: r.unit,
  }));
}

// ---------------------------------------------------------------------------
// Cycles + windows (the cycle anchor is the member's Monday — the same
// anchor the tracker and the consistency award already use)
// ---------------------------------------------------------------------------

export interface CheckinCycleWindow {
  /** 1 = days 1–14 of the cycle, 2 = days 15–28. */
  window: 1 | 2;
  startDay: string;
  endDay: string;
}

/** Which cycle (0-based from the anchor) and window a day falls in. */
export function cycleOfDay(
  cycleAnchorMonday: string,
  day: string
): { cycleIndex: number; cycleStart: string; window: 1 | 2 } {
  const anchor = cycleAnchorMonday;
  const offset =
    Math.round(
      (new Date(`${day}T00:00:00.000Z`).getTime() -
        new Date(`${anchor}T00:00:00.000Z`).getTime()) /
        86_400_000
    );
  const cycleIndex = Math.floor(offset / CHECKIN_CYCLE_DAYS);
  const cycleStart = addDays(anchor, cycleIndex * CHECKIN_CYCLE_DAYS);
  const dayInCycle = offset - cycleIndex * CHECKIN_CYCLE_DAYS;
  return { cycleIndex, cycleStart, window: dayInCycle < CHECKIN_WINDOW_DAYS ? 1 : 2 };
}

export function windowOfCycle(
  cycleStart: string,
  window: 1 | 2
): CheckinCycleWindow {
  const startDay = addDays(cycleStart, window === 1 ? 0 : CHECKIN_WINDOW_DAYS);
  return { window, startDay, endDay: addDays(startDay, CHECKIN_WINDOW_DAYS - 1) };
}

// ---------------------------------------------------------------------------
// One weigh-in serves both programs (design §2.3 + §2.5)
// ---------------------------------------------------------------------------

/** A weigh-in logged in this Mon–Sun week satisfies the 12-week
 *  earn's weekly weigh-in gate (tenure rule 3) AND counts toward the
 *  check-in. The account shows it as one line, not two. */
export function weighInDoneInWeek(
  weights: CheckinWeight[],
  weekMonday: string
): boolean {
  return weights.some((w) => weekKey(w.date) === weekMonday);
}

// ---------------------------------------------------------------------------
// A check-in: weight + at least one measurement, in the same window,
// in a week where the member trained >= 2 days
// ---------------------------------------------------------------------------

export interface WindowCheckin {
  window: 1 | 2;
  startDay: string;
  endDay: string;
  hasWeight: boolean;
  hasMeasurement: boolean;
  /** The week that must carry the baseline: the Mon–Sun week of the
   *  completing log (the later of the first weight log and the first
   *  measurement log in the window — the day the check-in was
   *  completed). */
  completingDate: string | null;
  baselineMet: boolean;
  /** A check-in counts toward a pair only when all three are true. */
  done: boolean;
}

/** Judge one 2-week window. `sessionDays` are distinct YYYY-MM-DD
 *  days with a logged session (any program — the baseline is a
 *  training floor, not a second complete-week rule). */
export function evaluateWindowCheckin(
  weights: CheckinWeight[],
  measurements: CheckinMeasurement[],
  sessionDays: string[],
  cycleStart: string,
  window: 1 | 2
): WindowCheckin {
  const { startDay, endDay } = windowOfCycle(cycleStart, window);
  const inWindow = (d: string) => d >= startDay && d <= endDay;
  const windowWeights = weights.filter((w) => inWindow(w.date)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const windowMeasurements = measurements
    .filter((m) => inWindow(m.date))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const hasWeight = windowWeights.length > 0;
  const hasMeasurement = windowMeasurements.length >= CHECKIN_MEASUREMENT_MINIMUM;
  const completingDate =
    hasWeight && hasMeasurement
      ? windowWeights[0].date > windowMeasurements[0].date
        ? windowWeights[0].date
        : windowMeasurements[0].date
      : null;
  let baselineMet = false;
  if (completingDate) {
    const week = weekKey(completingDate);
    const daysInWeek = new Set(sessionDays.filter((d) => weekKey(d) === week));
    baselineMet = daysInWeek.size >= CHECKIN_BASELINE_DAYS_PER_WEEK;
  }
  return {
    window,
    startDay,
    endDay,
    hasWeight,
    hasMeasurement,
    completingDate,
    baselineMet,
    done: hasWeight && hasMeasurement && baselineMet,
  };
}

// ---------------------------------------------------------------------------
// Pairs — two check-ins in a row, one in each window of the same cycle
// ---------------------------------------------------------------------------

export interface CheckinCycleStatus {
  cycleIndex: number;
  cycleStart: string;
  cycleEnd: string;
  window1: WindowCheckin;
  window2: WindowCheckin;
  /** A pair completes only in a full cycle: a member who joins
   *  mid-cycle counts the remaining window as their first check-in,
   *  and the pair completes in the next full cycle. Cycles that
   *  started before the join day cannot pair — their windows still
   *  log data, they just never form a pair. */
  pairable: boolean;
  pairComplete: boolean;
}

export interface CheckinMeasurementChange {
  measurement: string;
  unit: string;
  from: number;
  to: number;
  change: number;
}

export interface CheckinReveal {
  /** The pair this reveal belongs to (cycle start). */
  cycleStart: string;
  pairCount: number;
  weightChangeLb: number | null;
  measurementChanges: CheckinMeasurementChange[];
  /** The reveal lines (U3) — the member's own before/after numbers. */
  lines: string[];
}

export interface CheckinStatus {
  cycles: CheckinCycleStatus[];
  /** Completed pairs (window 1 + window 2 of the same cycle). */
  pairCount: number;
  /** "On the Record" — earned at the first completed pair. The label
   *  survives lapse (like "Free Month Earner", AQ6): it is computed
   *  from the logs, never stored, so a lapsed member who returns
   *  still holds it. */
  labelEarned: boolean;
  labelEarnedDate: string | null;
  /** The reveal for the latest completed pair (null when none). */
  latestReveal: CheckinReveal | null;
  /** The account line for the current cycle (design §5). */
  accountLine: string;
  /** Next check-in due date (the first day of the next open window). */
  nextCheckinDueDay: string | null;
}

/** Latest weight/measurement value in a window (null when none). */
function latestInWindow<T extends { date: string }>(rows: T[], w: CheckinCycleWindow): T | null {
  const inWindow = rows
    .filter((r) => r.date >= w.startDay && r.date <= w.endDay)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  return inWindow.length > 0 ? inWindow[inWindow.length - 1] : null;
}

function revealForPair(
  weights: CheckinWeight[],
  measurements: CheckinMeasurement[],
  cycle: CheckinCycleStatus,
  pairCount: number
): CheckinReveal {
  const w1 = windowOfCycle(cycle.cycleStart, 1);
  const w2 = windowOfCycle(cycle.cycleStart, 2);
  const weight1 = latestInWindow(weights, w1);
  const weight2 = latestInWindow(weights, w2);
  const weightChangeLb =
    weight1 && weight2
      ? Math.round((weight2.weight_lb - weight1.weight_lb) * 10) / 10
      : null;
  const measurementChanges: CheckinMeasurementChange[] = [];
  const names = [...new Set(measurements.map((m) => m.measurement))];
  for (const name of names) {
    const m1 = latestInWindow(
      measurements.filter((m) => m.measurement === name),
      w1
    );
    const m2 = latestInWindow(
      measurements.filter((m) => m.measurement === name),
      w2
    );
    if (m1 && m2) {
      measurementChanges.push({
        measurement: name,
        unit: m2.unit,
        from: m1.value,
        to: m2.value,
        change: Math.round((m2.value - m1.value) * 10) / 10,
      });
    }
  }
  const lines: string[] = [];
  if (weightChangeLb !== null) {
    const sign = weightChangeLb <= 0 ? "" : "+";
    lines.push(`Since your last check-in: weight ${sign}${weightChangeLb} lb.`);
  }
  for (const c of measurementChanges) {
    const sign = c.change <= 0 ? "" : "+";
    lines.push(`${c.measurement}: ${sign}${c.change} ${c.unit} (was ${c.from} ${c.unit}).`);
  }
  lines.push(`That's ${pairCount} check-in pair${pairCount === 1 ? "" : "s"} done.`);
  return { cycleStart: cycle.cycleStart, pairCount, weightChangeLb, measurementChanges, lines };
}

/** Evaluate the whole check-in program from the member's logs.
 *  Computed from logs at render — no new table, no stored pair count,
 *  never a stale number. */
export function evaluateCheckin(input: {
  weights: CheckinWeight[];
  measurements: CheckinMeasurement[];
  /** Distinct days with a logged session (any program). */
  sessionDays: string[];
  cycleAnchorMonday: string;
  nowDay: string;
  /** The day the member joined the check-in (one tap to join). When
   *  omitted, every cycle from the anchor can pair. */
  joinedDay?: string;
}): CheckinStatus {
  const cycles: CheckinCycleStatus[] = [];
  let cycleStart = input.cycleAnchorMonday;
  let index = 0;
  while (cycleStart <= input.nowDay) {
    const window1 = evaluateWindowCheckin(
      input.weights,
      input.measurements,
      input.sessionDays,
      cycleStart,
      1
    );
    const window2 = evaluateWindowCheckin(
      input.weights,
      input.measurements,
      input.sessionDays,
      cycleStart,
      2
    );
    const pairable = input.joinedDay ? cycleStart >= input.joinedDay : true;
    const pairComplete = pairable && window1.done && window2.done;
    cycles.push({
      cycleIndex: index,
      cycleStart,
      cycleEnd: addDays(cycleStart, CHECKIN_CYCLE_DAYS - 1),
      window1,
      window2,
      pairable,
      pairComplete,
    });
    cycleStart = addDays(cycleStart, CHECKIN_CYCLE_DAYS);
    index += 1;
    if (index > 520) break; // safety: ~40 years of cycles
  }

  const pairCycles = cycles.filter((c) => c.pairComplete);
  const pairCount = pairCycles.length;
  const labelEarned = pairCount > 0;
  const labelEarnedDate = labelEarned
    ? pairCycles[0].window2.completingDate
    : null;
  const latestReveal = labelEarned
    ? revealForPair(
        input.weights,
        input.measurements,
        pairCycles[pairCycles.length - 1],
        pairCount
      )
    : null;

  // The account line for the current cycle (design §5).
  const current = cycles[cycles.length - 1];
  const currentWeekMonday = mondayOf(input.nowDay);
  const weighInDone = weighInDoneInWeek(input.weights, currentWeekMonday);
  let accountLine: string;
  if (!current) {
    accountLine = "Check-in due this week — weigh in and measure.";
  } else if (current.pairComplete) {
    accountLine = `Pair done — we showed you what changed. Next check-in due ${addDays(current.cycleEnd, 1)}.`;
  } else if (current.window1.done && !current.window2.done) {
    accountLine = "1 of 2 check-ins done — one more and we show you what changed.";
  } else if (current.window1.hasWeight && !current.window1.hasMeasurement) {
    accountLine = "Weigh-in done — add a measurement to finish your check-in.";
  } else {
    accountLine = "Check-in due this week — weigh in and measure.";
  }
  // The M5 fallback: the counter shows this week's weigh-in status,
  // so the member sees exactly what is missing before the week closes.
  if (!current?.pairComplete && !weighInDone) {
    accountLine += " Weigh-in still needed this week.";
  }

  // Next check-in due: the first day of the next open window.
  let nextCheckinDueDay: string | null = null;
  if (current) {
    if (!current.window1.done) nextCheckinDueDay = current.window1.startDay;
    else if (!current.window2.done) nextCheckinDueDay = current.window2.startDay;
    else nextCheckinDueDay = addDays(current.cycleEnd, 1);
    if (nextCheckinDueDay < input.nowDay) {
      nextCheckinDueDay = addDays(current.cycleEnd, 1);
    }
  }

  return {
    cycles,
    pairCount,
    labelEarned,
    labelEarnedDate,
    latestReveal,
    accountLine,
    nextCheckinDueDay,
  };
}
