// Pure tracker logic for the overhaul (Wave 1) — no DB, no network, no
// React. Everything here reads its values from overhaulConfig (Principle
// 25); the unit tests in tracker.test.ts pin the behaviour.

import { overhaulConfig } from "./config.ts";

export type Plan = "free" | "member" | "premium" | "earner";

/** L-02/L-03: entries earned for one finished workout, by plan. Earners
 *  (Show Your Work) ride at the premium rate (config: entries.earnerRate). */
export function entriesPerWorkout(plan: Plan): number {
  const { rates, earnerRate } = overhaulConfig.entries;
  if (plan === "earner") return rates[earnerRate as keyof typeof rates];
  return rates[plan as keyof typeof rates];
}

/** The tap-only logger's weight stepper: one tap moves one config step,
 *  never below zero. */
export function stepWeight(currentLb: number, direction: 1 | -1): number {
  const next = currentLb + direction * overhaulConfig.tracker.weightStepLb;
  return Math.max(0, next);
}

/** The tap-only logger's reps stepper: one tap, one rep, never below zero. */
export function stepReps(current: number, direction: 1 | -1): number {
  return Math.max(0, current + direction);
}

export type TrackName = "books" | "reps" | "pounds";

export interface LoyaltyTotals {
  books: number;
  reps: number;
  pounds: number;
}

export interface LoyaltyLine {
  /** Her current tier name, or null when no line is crossed yet. */
  tierName: string | null;
  /** The next tier's name. */
  nextTierName: string;
  /** Her best track — the one closest to its next line. */
  bestTrack: TrackName;
  /** How far she is from the next line on her best track. */
  remaining: number;
  /** The share of the way she has earned toward the next line on her
   *  best track (0–1) — the same ratio that picks the best track.
   *  The loyalty line leads with it (TPR-T10: progress first, without
   *  re-speaking the total the story block already spoke). */
  share: number;
  /** The unit word for the best track ("workouts" / "reps" / "pounds").
   *  One spelling on her surface — "pounds", never "lb" (TPR-T10). */
  unit: string;
}

const TRACK_UNITS: Record<TrackName, string> = {
  books: "workouts",
  reps: "reps",
  pounds: "pounds",
};

/** The one unit word for weight on her surfaces — "pounds", never "lb"
 *  (the spelling ruled at TPR-T10, extended to the workout page by
 *  TPR-W2). The logger reads the word from here, the same source the
 *  loyalty line reads — it never hardcodes its own. */
export const weightUnitWord: string = TRACK_UNITS.pounds;

/**
 * F-08 + L-08: one loyalty line. A tier unlocks when ANY track reaches its
 * line; the line she sees is her tier today plus the distance to the next
 * tier on her BEST track only (the track closest to its next line) —
 * never three bars.
 */
export function loyaltyLine(totals: LoyaltyTotals): LoyaltyLine {
  const { lines, tierNames } = overhaulConfig.loyalty;
  const tracks = Object.keys(lines) as TrackName[];

  // Her tier: lines crossed on ANY track (L-08).
  let tierIndex = 0;
  for (const track of tracks) {
    let crossed = 0;
    for (const line of lines[track]) if (totals[track] >= line) crossed++;
    if (crossed > tierIndex) tierIndex = crossed;
  }

  // Her best track: the one closest to the NEXT tier's line (the line at
  // index tierIndex on every track), measured from that track's previous
  // line so the tracks compare fairly.
  let best: { track: TrackName; remaining: number; ratio: number } | null =
    null;
  for (const track of tracks) {
    const nextLine = lines[track][tierIndex];
    if (nextLine === undefined) continue;
    const prevLine = tierIndex > 0 ? lines[track][tierIndex - 1] : 0;
    const ratio = (totals[track] - prevLine) / (nextLine - prevLine);
    if (!best || ratio > best.ratio) {
      best = { track, remaining: nextLine - totals[track], ratio };
    }
  }

  // Every line crossed on every track: she is at the top of the ladder as
  // configured (L-10 adds extension lines before anyone gets here).
  if (!best) {
    return {
      tierName: tierNames[tierNames.length - 1],
      nextTierName: tierNames[tierNames.length - 1],
      bestTrack: "pounds",
      remaining: 0,
      share: 1,
      unit: TRACK_UNITS.pounds,
    };
  }

  return {
    tierName: tierIndex > 0 ? tierNames[tierIndex - 1] : null,
    nextTierName: tierNames[tierIndex],
    bestTrack: best.track,
    remaining: best.remaining,
    share: best.ratio,
    unit: TRACK_UNITS[best.track],
  };
}
