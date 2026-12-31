// THE COUNTER — pure counting logic for the Wave 1 counter (F-04/F-05,
// with F-07/F-09/F-10 as its named sub-rules). No DB, no network, no
// React. Every value reads from overhaulConfig (Principle 25); the unit
// tests in counter.test.ts pin the behaviour.
//
// PR-20 counting law (F-05): 100% counted, 0% estimated. Only records
// count: a workout actually logged, a class booking marked completed, a
// PT session in a PT session log, an online session logged as done.
// Anything else — started, booked, sampled, seeded — counts for nothing.

import { overhaulConfig } from "./config.ts";

/* ------------------------------------------------------------------ */
/* F-04 — member pounds: the live total, fed only by logged workouts   */
/* ------------------------------------------------------------------ */

export interface LoggedSet {
  weightLb: number;
  reps: number;
}

export interface LoggedWorkout {
  /** True only when the workout was actually logged as finished
   *  through the overhaul logger. An unlogged workout counts nothing. */
  logged: boolean;
  sets: LoggedSet[];
}

/**
 * The counted member-workout record set for the preview. Preview only
 * (V-14): no member workouts have been logged through the overhaul
 * logger in the preview data, so this set is empty and the counter's
 * honest total is 0 — never a seeded or illustrative total presented
 * as real. The seeded sample member in lib/overhaul/seed.ts is labelled
 * sample data for proving her page; it is NOT a counted record and
 * never feeds this total. When the logger persists real logged
 * workouts, they land in a record set of this shape and the total
 * climbs from the records alone.
 */
export const countedMemberWorkouts: LoggedWorkout[] = [];

/** F-04/F-05: total pounds lifted by all members — weight × reps,
 *  summed over the sets of logged workouts only. */
export function totalMemberPounds(workouts: LoggedWorkout[]): number {
  let total = 0;
  for (const w of workouts) {
    if (!w.logged) continue;
    for (const s of w.sets) total += s.weightLb * s.reps;
  }
  return total;
}

/**
 * TPR-F3 (team page-review Plan A, step 6): the pounds line publishes
 * on the proof band only when the counted total clears the config
 * threshold — a number worth leading with. Below it the line is
 * absent entirely: the band never prints a counted 0 as proof.
 */
export function memberPoundsPublishable(totalPounds: number): boolean {
  return totalPounds >= overhaulConfig.counter.poundsDisplayThreshold;
}

/* ------------------------------------------------------------------ */
/* Hours — the counter's second line (F-06) and its lanes (F-09/F-10)  */
/* ------------------------------------------------------------------ */

export interface PtSessionLogEntry {
  /** Recorded length of one completed 1:1 session, in minutes. An
   *  entry exists only because a PT session log exists. */
  durationMinutes: number;
}

export interface OnlineSessionLogEntry {
  /** The program/session type — its designed duration lives in config
   *  (counter.sessionDurationByProgramMinutes). */
  program: string;
  /** True only when the session was logged as done. A started-but-
   *  never-logged session counts nothing (F-10). */
  logged: boolean;
  /** A real logged duration, where the log carries one — takes
   *  precedence over the designed duration (design §1). */
  loggedMinutes?: number;
}

export interface HoursLanes {
  /** Floored whole client-hours for the class lane, from the counted
   *  record in config (recorded minutes / 60, floored — F-06). */
  classHours: number;
  /** Floored whole client-hours for the PT lane (F-09). */
  ptHours: number;
  /** Floored whole client-hours for the online lane (F-10). */
  onlineHours: number;
  /** All lanes summed, in whole floored hours. */
  totalHours: number;
}

const floorHours = (minutes: number) => Math.floor(minutes / 60);

/**
 * The hours lanes, each counted from its own records:
 * - class: the PR-20 counted record in config (F-06 provenance);
 * - PT (F-09): the PT session log's recorded minutes — an empty log
 *   (no PT session log exists today) enters at exactly 0;
 * - online (F-10): logged sessions only, each at its designed duration
 *   from config per program (a real logged duration wins where the log
 *   carries one); an unlogged session, or a program with no designed
 *   duration in config, counts 0.
 */
export function clientHoursByLane(input: {
  ptSessionLog: PtSessionLogEntry[];
  onlineSessionLog: OnlineSessionLogEntry[];
}): HoursLanes {
  const classMinutes = overhaulConfig.counter.hoursRecord.recordedMinutes;

  const ptMinutes = input.ptSessionLog.reduce(
    (sum, s) => sum + s.durationMinutes,
    0
  );

  const durations = overhaulConfig.counter.sessionDurationByProgramMinutes;
  let onlineMinutes = 0;
  for (const s of input.onlineSessionLog) {
    if (!s.logged) continue;
    if (typeof s.loggedMinutes === "number") onlineMinutes += s.loggedMinutes;
    else onlineMinutes += durations[s.program] ?? 0;
  }

  const classHours = floorHours(classMinutes);
  const ptHours = floorHours(ptMinutes);
  const onlineHours = floorHours(onlineMinutes);
  return {
    classHours,
    ptHours,
    onlineHours,
    totalHours: classHours + ptHours + onlineHours,
  };
}

/* ------------------------------------------------------------------ */
/* F-07 — the average-member-age line                                  */
/* ------------------------------------------------------------------ */

/**
 * The average-member-age line publishes only at 20+ members
 * (config: counter.ageMinMembers). Below the line there is no age
 * line at all — this returns null and the surface renders nothing.
 * At or above it, the line carries the floored average of the counted
 * members' ages (never rounded up, the counter's standing arithmetic).
 */
export function averageAgeLine(memberAgesYears: number[]): string | null {
  if (memberAgesYears.length < overhaulConfig.counter.ageMinMembers) {
    return null;
  }
  const avg = Math.floor(
    memberAgesYears.reduce((sum, a) => sum + a, 0) / memberAgesYears.length
  );
  return `Average member age: ${avg}`;
}

/* ------------------------------------------------------------------ */
/* F-04 freshness — the counter shows only while fresh (PR-20)         */
/* ------------------------------------------------------------------ */

/**
 * A counter snapshot is fresh only within the daily pull's cadence
 * (config: counter.freshWithinDays). A stale snapshot drops rather
 * than showing an old number as current (PR-20 update rule).
 */
export function isCounterFresh(countedThroughISO: string, nowISO: string): boolean {
  const counted = Date.parse(countedThroughISO);
  const now = Date.parse(nowISO);
  if (Number.isNaN(counted) || Number.isNaN(now)) return false;
  const ageDays = (now - counted) / 86_400_000;
  return ageDays >= 0 && ageDays <= overhaulConfig.counter.freshWithinDays;
}
