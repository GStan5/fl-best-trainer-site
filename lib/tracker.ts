// "Your Numbers" — premium health tracker (Build 5c, plan §6.9 / tiers doc
// "Member health tracking", tiers Q25–Q44 DECIDED 2026-11-28).
//
// PURE logic: no database, no env, no fetch. Every function here is
// testable without a database (see lib/tracker.test.ts). The data layer
// (pages/api/tracker/*) reads rows from Neon and calls these with them.
//
// Design rules carried in code (sources in comments):
// - Scope: top tier full tracker; core journal + weight + measurement +
//   macro inputs + this-week view; free nothing. The split is inputs vs
//   views: a member always sees everything they wrote; the system
//   computing progress over time is the premium feature. The upgrade page
//   describes the analytics in words — it never shows the member's own
//   trend locked behind a paywall.
// - Privacy: logs are visible only to the member (row-level by email).
//   No partner sharing, no marketing use, no Gavin view, no admin view.
//   One-tap CSV export at any tier including after lapse; deletion
//   deletes logs. No form-check integration. No invented dollar value.
// - A session counts as complete only when the ENTIRE workout is logged
//   (every prescribed exercise has a logged set with reps + weight),
//   at most 1 completion-credit per calendar day (plan §7.5).
// - A milestone fires once — first completion wins. A missed week breaks
//   a streak; it restarts, never repaired, never bought back.
// - Weeks are Monday–Sunday. All week math is on YYYY-MM-DD strings in
//   UTC so a member's timezone never moves a session into another week.

export type TrackerTier = "free" | "core" | "top";

// ---------------------------------------------------------------------------
// Config rows (design values, not code magic — change them here, not inline)
// ---------------------------------------------------------------------------

/** Weekly session target (plan §7.4 — the program's own cadence). */
export const WEEKLY_SESSION_TARGET = 3;
/** Starter is 6 weeks, 18 sessions, 3x/week (plan §2.10). */
export const STARTER_SESSION_COUNT = 18;
/** Body-measurement list (tiers Q32, CONFIRMED 2026-11-28). */
export const MEASUREMENTS = ["waist", "hips", "chest", "upper arm", "thigh"] as const;
export type MeasurementKey = (typeof MEASUREMENTS)[number];
export const MEASUREMENT_UNITS = ["in", "cm"] as const;
/** Status labels (tiers Q30, CONFIRMED 2026-11-28 — Gavin names them). */
export const STATUS_NAMES: Record<string, string> = {
  "first-weigh-in": "First Weigh-In",
  "weigh-in-streak-4w": "Steady Weigher",
  "first-macro-week": "First Macro Week",
  "macro-streak-4w": "Macro Tracker",
  "log-streak-8w": "8-Week Logger",
};
/** Consistency award: every 4th consistent cycle, cumulative, claimed
 *  (points doc — Written Fix bonus, DECIDED 2026-11-28). */
export const CONSISTENCY_CYCLES_PER_AWARD = 4;
export const CONSISTENCY_CYCLE_WEEKS = 4;
/** Claim window for the consistency award: 28 days from cycle close. */
export const CONSISTENCY_CLAIM_WINDOW_DAYS = 28;
/** Universal fix-credit expiry: 6 months from issue (DECIDED 2026-11-29,
 *  corrected from 28 days the same day). Calendar months — see
 *  addMonths. For the consistency award the clock runs from CLAIM. */
export const CREDIT_EXPIRY_MONTHS = 6;
/** Comeback bonus cap (plan §7.3): max 3 per calendar year. */
export const COMEBACK_MAX_PER_YEAR = 3;
/** Weight-trend rolling average shows only with >= 3 entries in the
 *  window (tiers doc — the average is the signal, daily fluctuation
 *  is noise). */
export const ROLLING_AVG_MIN_ENTRIES = 3;
export const ROLLING_AVG_WINDOW_DAYS = 28;

// ---------------------------------------------------------------------------
// Row shapes (mirror lib/tracker-migration.sql exactly)
// ---------------------------------------------------------------------------

export interface SessionLogRow {
  id: number;
  email: string;
  logged_at: string; // ISO timestamp
  program: string;
  block_id: string | null;
  cycle: number | null;
  session_label: string | null;
  note: string | null;
  energy: number | null; // optional 1–5 "how I felt" (tiers Q27)
  rpe: number | null; // optional 1–10 perceived effort (tiers Q27)
  source: string;
  created_at: string;
}

export interface SetLogRow {
  id: number;
  session_id: number;
  exercise_id: string;
  exercise: string;
  set_no: number;
  reps: number | null;
  weight_lb: number | null;
  prescribed_reps: number | null;
  prescribed_weight_lb: number | null;
  created_at: string;
}

export interface BodyWeightLogRow {
  id: number;
  email: string;
  weighed_at: string;
  weight_lb: number;
  note: string | null;
  source: string;
  created_at: string;
}

export interface MeasurementLogRow {
  id: number;
  email: string;
  measured_at: string;
  measurement: string;
  value: number;
  unit: string;
  note: string | null;
  source: string;
  created_at: string;
}

export interface MacroLogRow {
  id: number;
  email: string;
  log_date: string; // YYYY-MM-DD
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  calories_kcal: number | null; // blank = computed protein*4 + carbs*4 + fat*9
  source: string;
  created_at: string;
  updated_at: string;
}

export interface MilestoneEventRow {
  email: string;
  milestone: string;
  created_at: string;
}

/** Planner template (data, never code — tiers doc "The planner template").
 *  Authored by the program author once per exercise, in the plan
 *  authoring view. A template stores the PRESCRIBED session; the log
 *  stores the ACTUAL. */
export interface PrescribedSet {
  set_no: number;
  prescribed_reps: number;
  /** Gavin's starting weight, or "last" = last session's weight. */
  prescribed_weight_lb: number | "last" | null;
}

export interface TemplateExercise {
  exercise_id: string;
  exercise: string;
  /** Cues/tips for perfect form, written once per exercise. */
  cues: string | null;
  prescribed_sets: PrescribedSet[];
}

export interface PlannerTemplate {
  id: number;
  program: string;
  block_id: string | null;
  cycle: number | null;
  session_label: string;
  session_order: number;
  exercises: TemplateExercise[];
}

/** A Written Fix credit grant — the interface Build W1 persists.
 *  B5c computes and RETURNS these; it does NOT write
 *  `written_fix_credits` (that table is W1's build). One row per
 *  earned bonus: email, source (the achievement), earned_at,
 *  expires_at (6 months from issue; from CLAIM for consistency). */
export interface WrittenFixCreditGrant {
  email: string;
  source:
    | "starter-finish"
    | "comeback"
    | "consistency"
    | "8-week-log-streak";
  earned_at: string; // ISO timestamp
  expires_at: string; // ISO timestamp, earned + 6 calendar months
}

// ---------------------------------------------------------------------------
// Day / week math (UTC, Monday–Sunday weeks)
// ---------------------------------------------------------------------------

export function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function dayString(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** The date (YYYY-MM-DD) of an ISO timestamp, in UTC. */
export function dayOf(timestamp: string): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setUTCDate(d.getUTCDate() + n);
  return dayString(d);
}

/** Calendar months, clamping the day (Jan 31 + 1 month = Feb 28).
 *  This is the settled reading of "6 months" for fix-credit expiry:
 *  6 calendar months from issue. Gavin can correct it to a fixed
 *  day count if he wants the other reading. */
export function addMonths(day: string, n: number): string {
  const d = parseDay(day);
  const targetMonth = d.getUTCMonth() + n;
  const year = d.getUTCFullYear() + Math.floor(targetMonth / 12);
  const month = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const date = Math.min(d.getUTCDate(), lastDay);
  return dayString(new Date(Date.UTC(year, month, date)));
}

/** Monday (YYYY-MM-DD) of the Mon–Sun week containing `day`. */
export function mondayOf(day: string): string {
  const d = parseDay(day);
  const dow = d.getUTCDay(); // 0 = Sunday
  return addDays(day, -((dow + 6) % 7));
}

/** Week key = its Monday. */
export function weekKey(day: string): string {
  return mondayOf(day);
}

export function daysBetween(a: string, b: string): number {
  return Math.round(
    (parseDay(b).getTime() - parseDay(a).getTime()) / 86_400_000
  );
}

// ---------------------------------------------------------------------------
// Tier scope (DECIDED 2026-11-28, tiers Q25)
// ---------------------------------------------------------------------------

/** Membership products as they exist in code today (lib/ladder.ts,
 *  lib/purchaseDelivery.ts). B8 owns the slug/price truth: the
 *  monthly-147 / monthly-197 aliases are pre-reprice (decided top is
 *  $196) and B8 re-checks them. A Flagship buyer holding the free year
 *  of premium membership is top tier — but the free-year grant must
 *  write a membership row for this to see it (B10a/B8 — open). */
const TOP_TIER_PRODUCTS = ["monthly-147", "monthly-197"];
const CORE_TIER_PRODUCTS = ["monthly-97"];

/** Tier from the member's `purchase_emails` products (status 'sent').
 *  Starter / $249-plan / Flagship purchases alone buy no tracker
 *  access — the tracker is a 4-Week Membership benefit. */
export function resolveTrackerTier(products: string[]): TrackerTier {
  if (products.some((p) => TOP_TIER_PRODUCTS.includes(p))) return "top";
  if (products.some((p) => CORE_TIER_PRODUCTS.includes(p))) return "core";
  return "free";
}

export interface TrackerScope {
  /** May log sessions, weight, measurements, macros. */
  canLog: boolean;
  /** This-week view (sessions done this week). */
  canSeeThisWeek: boolean;
  /** Computed analytics: trends, personal records, streaks view,
   *  retest history display, macro/measurement trends. */
  canSeeAnalytics: boolean;
  /** May log weight / measurements / macros (inputs — same as canLog). */
  canLogInputs: boolean;
}

export function trackerScopeForTier(tier: TrackerTier): TrackerScope {
  if (tier === "top") {
    return {
      canLog: true,
      canSeeThisWeek: true,
      canSeeAnalytics: true,
      canLogInputs: true,
    };
  }
  if (tier === "core") {
    return {
      canLog: true,
      canSeeThisWeek: true,
      canSeeAnalytics: false,
      canLogInputs: true,
    };
  }
  return {
    canLog: false,
    canSeeThisWeek: false,
    canSeeAnalytics: false,
    canLogInputs: false,
  };
}

// ---------------------------------------------------------------------------
// Full-session rule (plan §7.5)
// ---------------------------------------------------------------------------

export interface SetInput {
  exercise_id: string;
  exercise: string;
  reps: number | null;
  weight_lb: number | null;
}

/** A set is complete when reps and weight are both present.
 *  Weight 0 is a real weight (bodyweight) — only null is missing. */
export function isCompleteSet(set: SetInput): boolean {
  return (
    set.reps !== null &&
    set.reps !== undefined &&
    set.reps > 0 &&
    set.weight_lb !== null &&
    set.weight_lb !== undefined &&
    set.weight_lb >= 0
  );
}

/** A session is COMPLETE only when the ENTIRE workout is logged.
 *  With a template: every prescribed exercise has >= 1 complete
 *  logged set. Without a template (none authored for the session
 *  yet): >= 1 set, and every logged set complete — the journal is
 *  the truth of the workout, not a copy of the plan.
 *  OPEN (recorded, not decided): a substituted exercise — the member
 *  did a different exercise than the plan's — leaves the prescribed
 *  exercise uncovered, so the session does not count as complete
 *  under the strict template rule. The design does not settle whether
 *  a substitution counts; this build follows the strict reading. */
export function isFullSession(
  sets: SetInput[],
  templateExercises?: Array<{ exercise_id: string }>
): boolean {
  if (sets.length === 0) return false;
  if (!sets.every(isCompleteSet)) return false;
  if (templateExercises && templateExercises.length > 0) {
    const covered = new Set(
      sets.filter(isCompleteSet).map((s) => s.exercise_id)
    );
    return templateExercises.every((e) => covered.has(e.exercise_id));
  }
  return true;
}

/** Full-session dates, one per calendar day (at most 1 completion
 *  credit per day — plan §7.5). Sorted ascending. */
export function fullSessionDates(
  sessions: Array<{ logged_at: string; full: boolean }>
): string[] {
  const days = new Set<string>();
  for (const s of sessions) {
    if (s.full) days.add(dayOf(s.logged_at));
  }
  return [...days].sort();
}

// ---------------------------------------------------------------------------
// Milestone detection (all idempotent: pass existing events, get back
// only the firings that have not happened yet)
// ---------------------------------------------------------------------------

export interface MilestoneFire {
  milestone: string;
  /** Date the milestone was earned (YYYY-MM-DD). */
  earnedDate: string;
  /** The Written Fix credit this firing earns (null = label only).
   *  Returned as an interface record — W1 persists it. */
  creditGrant: WrittenFixCreditGrant | null;
}

function alreadyFired(existing: MilestoneEventRow[], milestone: string): boolean {
  return existing.some((e) => e.milestone === milestone);
}

function fire(
  email: string,
  milestone: string,
  earnedDate: string,
  creditSource: WrittenFixCreditGrant["source"] | null
): MilestoneFire {
  return {
    milestone,
    earnedDate,
    creditGrant: creditSource
      ? creditGrantForMilestone(email, creditSource, earnedDate)
      : null,
  };
}

/** Session milestones (plan §7.3, Build 5b signals from the journal):
 *  Day 1 (first full log), Week 1 (3rd full log in the week of the
 *  first full log), 18 sessions (Starter finished — 1 free Written
 *  Fix). Day 1 / Week 1 earn no bonus — their share cards are the
 *  reward. */
export function detectSessionMilestones(
  email: string,
  fullDates: string[],
  existing: MilestoneEventRow[]
): MilestoneFire[] {
  const fires: MilestoneFire[] = [];
  if (fullDates.length === 0) return fires;
  if (!alreadyFired(existing, "day-1")) {
    fires.push(fire(email, "day-1", fullDates[0], null));
  }
  const firstWeek = weekKey(fullDates[0]);
  const inFirstWeek = fullDates.filter((d) => weekKey(d) === firstWeek);
  if (inFirstWeek.length >= 3 && !alreadyFired(existing, "week-1")) {
    fires.push(fire(email, "week-1", inFirstWeek[2], null));
  }
  if (
    fullDates.length >= STARTER_SESSION_COUNT &&
    !alreadyFired(existing, "starter-finished")
  ) {
    fires.push(
      fire(
        email,
        "starter-finished",
        fullDates[STARTER_SESSION_COUNT - 1],
        "starter-finish"
      )
    );
  }
  return fires;
}

/** First week in which a run of `n` consecutive weeks satisfying
 *  `has` ends — returns the Monday of that last week, or null. */
export function firstRunEndWeek(
  has: (weekMonday: string) => boolean,
  fromMonday: string,
  toMonday: string,
  n: number
): string | null {
  let run = 0;
  let week = fromMonday;
  while (week <= toMonday) {
    if (has(week)) {
      run += 1;
      if (run >= n) return week;
    } else {
      run = 0;
    }
    week = addDays(week, 7);
  }
  return null;
}

/** Tracking statuses (plan §7.3, tiers Q30/Q31 CONFIRMED):
 *  first weigh-in, 4-week weigh-in streak, first 7 macro days,
 *  4-week macro streak, 8-week workout-log streak. The firsts and
 *  4-week streaks earn their status label only. The 8-week streak
 *  earns 1 free Written Fix, once ever. */
export function detectTrackingStatuses(
  email: string,
  weightLogs: BodyWeightLogRow[],
  macroLogs: MacroLogRow[],
  fullDates: string[],
  holdsMembership: boolean,
  existing: MilestoneEventRow[]
): MilestoneFire[] {
  const fires: MilestoneFire[] = [];
  const weightDays = [...weightLogs]
    .map((w) => dayOf(w.weighed_at))
    .sort();
  if (weightDays.length > 0 && !alreadyFired(existing, "first-weigh-in")) {
    fires.push(fire(email, "first-weigh-in", weightDays[0], null));
  }
  if (weightDays.length > 0 && !alreadyFired(existing, "weigh-in-streak-4w")) {
    const weeks = new Set(weightDays.map(weekKey));
    const end = firstRunEndWeek(
      (w) => weeks.has(w),
      mondayOf(weightDays[0]),
      mondayOf(weightDays[weightDays.length - 1]),
      4
    );
    if (end) {
      const firstInEndWeek = weightDays.find((d) => weekKey(d) === end)!;
      fires.push(fire(email, "weigh-in-streak-4w", firstInEndWeek, null));
    }
  }
  const macroDays = [...new Set(macroLogs.map((m) => m.log_date))].sort();
  if (macroDays.length >= 7 && !alreadyFired(existing, "first-macro-week")) {
    fires.push(fire(email, "first-macro-week", macroDays[6], null));
  }
  if (macroDays.length > 0 && !alreadyFired(existing, "macro-streak-4w")) {
    const weeksWithCount = new Map<string, number>();
    for (const d of macroDays) {
      const w = weekKey(d);
      weeksWithCount.set(w, (weeksWithCount.get(w) ?? 0) + 1);
    }
    const end = firstRunEndWeek(
      (w) => (weeksWithCount.get(w) ?? 0) >= 4,
      mondayOf(macroDays[0]),
      mondayOf(macroDays[macroDays.length - 1]),
      4
    );
    if (end) {
      const inEndWeek = macroDays.filter((d) => weekKey(d) === end);
      fires.push(fire(email, "macro-streak-4w", inEndWeek[3], null));
    }
  }
  if (
    holdsMembership &&
    fullDates.length > 0 &&
    !alreadyFired(existing, "log-streak-8w")
  ) {
    const weeksWithCount = new Map<string, number>();
    for (const d of fullDates) {
      const w = weekKey(d);
      weeksWithCount.set(w, (weeksWithCount.get(w) ?? 0) + 1);
    }
    const end = firstRunEndWeek(
      (w) => (weeksWithCount.get(w) ?? 0) >= WEEKLY_SESSION_TARGET,
      mondayOf(fullDates[0]),
      mondayOf(fullDates[fullDates.length - 1]),
      8
    );
    if (end) {
      const inEndWeek = fullDates.filter((d) => weekKey(d) === end);
      fires.push(
        fire(email, "log-streak-8w", inEndWeek[WEEKLY_SESSION_TARGET - 1], "8-week-log-streak")
      );
    }
  }
  return fires;
}

/** The comeback (plan §7.3, Build 5b — gated on the activity signal
 *  this build supplies): a full session log in a week whose
 *  immediately preceding Mon–Sun week had ZERO full sessions, where
 *  the member had logged at least one full session before that
 *  missed week. Fires once per return (the first full log of the
 *  return week), max 3 per calendar year. A week with 1–2 sessions
 *  is below target but not a miss — the chain is unbroken, so no
 *  comeback fires for it. */
export function detectComeback(
  email: string,
  fullDates: string[],
  existing: MilestoneEventRow[]
): MilestoneFire[] {
  const fires: MilestoneFire[] = [];
  if (fullDates.length === 0) return fires;
  const weeks = new Map<string, string[]>();
  for (const d of fullDates) {
    const w = weekKey(d);
    weeks.set(w, [...(weeks.get(w) ?? []), d]);
  }
  const sortedWeeks = [...weeks.keys()].sort();
  const firstWeek = sortedWeeks[0];
  const firedReturnWeeks = new Set(
    existing
      .filter((e) => e.milestone === "comeback")
      .map((e) => weekKey(dayOf(e.created_at)))
  );
  const comebacksByYear = new Map<number, number>();
  for (const e of existing) {
    if (e.milestone !== "comeback") continue;
    const y = parseDay(dayOf(e.created_at)).getUTCFullYear();
    comebacksByYear.set(y, (comebacksByYear.get(y) ?? 0) + 1);
  }
  for (const w of sortedWeeks) {
    if (w === firstWeek) continue; // the first week is a start, not a return
    const prevWeek = addDays(w, -7);
    if (weeks.has(prevWeek)) continue; // no miss before this week
    if (firedReturnWeeks.has(w)) continue; // this return already fired
    const year = parseDay(w).getUTCFullYear();
    if ((comebacksByYear.get(year) ?? 0) >= COMEBACK_MAX_PER_YEAR) continue;
    fires.push(fire(email, "comeback", weeks.get(w)![0], "comeback"));
    comebacksByYear.set(year, (comebacksByYear.get(year) ?? 0) + 1);
    firedReturnWeeks.add(w);
  }
  return fires;
}

// ---------------------------------------------------------------------------
// Consistency award (points doc — 1 free Written Fix per 4th
// consistent cycle, cumulative, CLAIMED, 28-day claim window)
// ---------------------------------------------------------------------------

export interface ConsistencyCycle {
  /** 0-based cycle index from the anchor. */
  index: number;
  /** Monday of the cycle's first week. */
  startMonday: string;
  /** Sunday of the cycle's fourth week — the cycle close date. */
  closeDate: string;
  consistent: boolean;
}

export interface ConsistencyStatus {
  /** Closed consistent cycles, in order. */
  consistentCycles: ConsistencyCycle[];
  /** Earned award sets (floor(consistent / 4)). */
  earnedSets: number;
  /** Sets already claimed. */
  claimedSets: number;
  /** The earliest earned set that can still be claimed, or null. */
  pendingClaim: {
    setNumber: number;
    closeDate: string;
    claimDeadline: string;
  } | null;
  /** Earned sets whose 28-day window passed unclaimed. */
  lapsedSets: number;
}

/** A cycle is consistent when all 4 Mon–Sun weeks ending inside the
 *  cycle had >= 3 full session logs. Cycles are consecutive 4-week
 *  blocks from `cycleAnchorMonday` (the Monday of the member's first
 *  membership cycle — the API derives it from the earliest membership
 *  purchase in `purchase_emails`). A cycle counts only once it has
 *  closed (now is past its last Sunday). */
export function evaluateConsistency(
  fullDates: string[],
  cycleAnchorMonday: string,
  existing: MilestoneEventRow[],
  nowDay: string
): ConsistencyStatus {
  const weeksWithCount = new Map<string, number>();
  for (const d of fullDates) {
    const w = weekKey(d);
    weeksWithCount.set(w, (weeksWithCount.get(w) ?? 0) + 1);
  }
  const consistentCycles: ConsistencyCycle[] = [];
  let cycleStart = cycleAnchorMonday;
  let index = 0;
  while (true) {
    const closeDate = addDays(cycleStart, 27); // Sunday of week 4
    if (nowDay <= closeDate) break; // cycle has not closed yet
    const weeks = [0, 1, 2, 3].map((i) => addDays(cycleStart, i * 7));
    const consistent = weeks.every(
      (w) => (weeksWithCount.get(w) ?? 0) >= WEEKLY_SESSION_TARGET
    );
    if (consistent) {
      consistentCycles.push({ index, startMonday: cycleStart, closeDate, consistent });
    }
    cycleStart = addDays(cycleStart, 28);
    index += 1;
    if (index > 520) break; // safety: ~40 years of cycles
  }
  const earnedSets = Math.floor(consistentCycles.length / CONSISTENCY_CYCLES_PER_AWARD);
  const claimedSets = existing.filter(
    (e) => e.milestone === "consistency-award-claimed"
  ).length;
  let pendingClaim: ConsistencyStatus["pendingClaim"] = null;
  let lapsedSets = 0;
  for (let set = 1; set <= earnedSets; set++) {
    if (set <= claimedSets) continue;
    const closeDate =
      consistentCycles[set * CONSISTENCY_CYCLES_PER_AWARD - 1].closeDate;
    const claimDeadline = addDays(closeDate, CONSISTENCY_CLAIM_WINDOW_DAYS);
    if (nowDay <= claimDeadline) {
      if (!pendingClaim) {
        pendingClaim = { setNumber: set, closeDate, claimDeadline };
      }
    } else {
      lapsedSets += 1;
    }
  }
  return { consistentCycles, earnedSets, claimedSets, pendingClaim, lapsedSets };
}

// ---------------------------------------------------------------------------
// Written Fix credit grants (the W1 interface)
// ---------------------------------------------------------------------------

const CREDIT_SOURCE_BY_MILESTONE: Record<
  string,
  WrittenFixCreditGrant["source"] | null
> = {
  "starter-finished": "starter-finish",
  comeback: "comeback",
  "consistency-award-claimed": "consistency",
  "log-streak-8w": "8-week-log-streak",
  "day-1": null,
  "week-1": null,
  "first-weigh-in": null,
  "weigh-in-streak-4w": null,
  "first-macro-week": null,
  "macro-streak-4w": null,
};

/** The grant record W1 will persist as a `written_fix_credits` row.
 *  `earnedAt` is an ISO timestamp; expiry is earned + 6 calendar
 *  months (see addMonths). For consistency the caller passes the
 *  CLAIM date, not the earn date — the submit clock runs from claim. */
export function creditGrantForMilestone(
  email: string,
  source: WrittenFixCreditGrant["source"],
  earnedAt: string
): WrittenFixCreditGrant {
  const earnedDay = dayOf(earnedAt);
  return {
    email,
    source,
    earned_at: earnedAt,
    expires_at: `${addMonths(earnedDay, CREDIT_EXPIRY_MONTHS)}T00:00:00.000Z`,
  };
}

/** Credit source for a milestone name, or null when the milestone
 *  earns a label only. */
export function creditSourceForMilestone(
  milestone: string
): WrittenFixCreditGrant["source"] | null {
  return CREDIT_SOURCE_BY_MILESTONE[milestone] ?? null;
}

// ---------------------------------------------------------------------------
// Analytics (top tier — the computed views; core sees raw logs only)
// ---------------------------------------------------------------------------

export interface ThisWeek {
  weekMonday: string;
  sessionsDone: number;
  target: number;
  /** Consecutive target weeks ending this week (or last week, when
   *  this week is still open — the streak is alive until the week
   *  closes without the target). */
  currentStreakWeeks: number;
}

export function computeThisWeek(fullDates: string[], nowDay: string): ThisWeek {
  // A session dated after today cannot exist yet — never count the future.
  const done = fullDates.filter((d) => d <= nowDay);
  const thisMonday = mondayOf(nowDay);
  const sessionsDone = done.filter((d) => weekKey(d) === thisMonday).length;
  const weeksWithCount = new Map<string, number>();
  for (const d of done) {
    const w = weekKey(d);
    weeksWithCount.set(w, (weeksWithCount.get(w) ?? 0) + 1);
  }
  let streak = 0;
  let week = thisMonday;
  // If this week is not yet at target, the streak counts from last week.
  if ((weeksWithCount.get(week) ?? 0) < WEEKLY_SESSION_TARGET) {
    week = addDays(week, -7);
  }
  while ((weeksWithCount.get(week) ?? 0) >= WEEKLY_SESSION_TARGET) {
    streak += 1;
    week = addDays(week, -7);
  }
  return { weekMonday: thisMonday, sessionsDone, target: WEEKLY_SESSION_TARGET, currentStreakWeeks: streak };
}

export interface WeeklyVolume {
  weekMonday: string;
  /** Sets x reps x weight, summed per week — "getting stronger" in numbers. */
  volumeLb: number;
  sets: number;
}

export function computeWeeklyVolume(
  sets: Array<{ sessionDate: string; reps: number | null; weight_lb: number | null }>
): WeeklyVolume[] {
  const byWeek = new Map<string, { volumeLb: number; sets: number }>();
  for (const s of sets) {
    if (s.reps === null || s.weight_lb === null) continue;
    const w = weekKey(s.sessionDate);
    const cur = byWeek.get(w) ?? { volumeLb: 0, sets: 0 };
    cur.volumeLb += s.reps * s.weight_lb;
    cur.sets += 1;
    byWeek.set(w, cur);
  }
  return [...byWeek.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([weekMonday, v]) => ({ weekMonday, ...v }));
}

export interface PersonalRecord {
  exercise_id: string;
  exercise: string;
  /** Best set by weight x reps. */
  bestWeightLb: number;
  bestReps: number;
  date: string;
}

export function computePersonalRecords(
  sets: Array<{
    exercise_id: string;
    exercise: string;
    reps: number | null;
    weight_lb: number | null;
    sessionDate: string;
  }>
): PersonalRecord[] {
  const best = new Map<string, PersonalRecord>();
  for (const s of sets) {
    if (s.reps === null || s.weight_lb === null) continue;
    const score = s.reps * s.weight_lb;
    const cur = best.get(s.exercise_id);
    if (
      !cur ||
      score > cur.bestWeightLb * cur.bestReps ||
      (score === cur.bestWeightLb * cur.bestReps && s.weight_lb > cur.bestWeightLb)
    ) {
      best.set(s.exercise_id, {
        exercise_id: s.exercise_id,
        exercise: s.exercise,
        bestWeightLb: s.weight_lb,
        bestReps: s.reps,
        date: s.sessionDate,
      });
    }
  }
  return [...best.values()].sort((a, b) => a.exercise.localeCompare(b.exercise));
}

export interface WeightTrendPoint {
  date: string;
  weight_lb: number;
  /** 4-week rolling average, or null when fewer than 3 entries fall
   *  in the trailing 28-day window. */
  rollingAvgLb: number | null;
}

export function computeWeightTrend(
  weights: Array<{ date: string; weight_lb: number }>
): WeightTrendPoint[] {
  const sorted = [...weights].sort((a, b) => (a.date < b.date ? -1 : 1));
  return sorted.map((w) => {
    const windowStart = addDays(w.date, -(ROLLING_AVG_WINDOW_DAYS - 1));
    const inWindow = sorted.filter(
      (x) => x.date >= windowStart && x.date <= w.date
    );
    const rollingAvgLb =
      inWindow.length >= ROLLING_AVG_MIN_ENTRIES
        ? Math.round(
            (inWindow.reduce((sum, x) => sum + x.weight_lb, 0) / inWindow.length) * 10
          ) / 10
        : null;
    return { date: w.date, weight_lb: w.weight_lb, rollingAvgLb };
  });
}

/** Calories when blank: protein*4 + carbs*4 + fat*9 (tiers doc). */
export function macroCalories(
  protein_g: number | null,
  carbs_g: number | null,
  fat_g: number | null
): number | null {
  if (protein_g === null && carbs_g === null && fat_g === null) return null;
  return (
    (protein_g ?? 0) * 4 + (carbs_g ?? 0) * 4 + (fat_g ?? 0) * 9
  );
}

/** Last logged weight per exercise — the pre-fill for the next
 *  session ("last session's weight", tiers doc entry flow). */
export function lastWeightsByExercise(
  sets: Array<{ exercise_id: string; weight_lb: number | null; sessionDate: string }>
): Record<string, number> {
  const best = new Map<string, { weight: number; date: string }>();
  for (const s of sets) {
    if (s.weight_lb === null) continue;
    const cur = best.get(s.exercise_id);
    if (!cur || s.sessionDate >= cur.date) {
      best.set(s.exercise_id, { weight: s.weight_lb, date: s.sessionDate });
    }
  }
  const out: Record<string, number> = {};
  for (const [id, v] of best) out[id] = v.weight;
  return out;
}

/** Next milestone, in plain words (plan §7.3 ladder). */
export function nextMilestone(fullDates: string[]): string {
  const n = fullDates.length;
  if (n === 0) return "Log your first full session — Day 1 done.";
  if (n < 3) return `${3 - n} more full session${3 - n === 1 ? "" : "s"} to finish Week 1.`;
  if (n < STARTER_SESSION_COUNT)
    return `${STARTER_SESSION_COUNT - n} more full sessions to finish Starter (18).`;
  return "Starter finished — keep the streak going. The next rung is the 8-week log streak.";
}

// ---------------------------------------------------------------------------
// CSV export (the honest counterweight — plan §6.9)
// ---------------------------------------------------------------------------

function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function csvTable(
  name: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): string {
  const lines = [`# table: ${name}`, headers.map(csvCell).join(",")];
  for (const r of rows) lines.push(r.map(csvCell).join(","));
  return lines.join("\n");
}

/** One file, one tap: all five log tables as sections, each headed
 *  by a `# table: <name>` line. Export is a data right, not a tier
 *  benefit — any account that has logs can export, at any tier,
 *  including after lapse. */
export function buildTrackerCsv(input: {
  sessions: SessionLogRow[];
  sets: SetLogRow[];
  weights: BodyWeightLogRow[];
  measurements: MeasurementLogRow[];
  macros: MacroLogRow[];
}): string {
  return [
    csvTable(
      "session_logs",
      ["id", "logged_at", "program", "block_id", "cycle", "session_label", "note", "energy", "rpe", "source"],
      input.sessions.map((s) => [
        s.id, s.logged_at, s.program, s.block_id, s.cycle, s.session_label, s.note, s.energy, s.rpe, s.source,
      ])
    ),
    csvTable(
      "set_logs",
      ["id", "session_id", "exercise_id", "exercise", "set_no", "reps", "weight_lb", "prescribed_reps", "prescribed_weight_lb"],
      input.sets.map((s) => [
        s.id, s.session_id, s.exercise_id, s.exercise, s.set_no, s.reps, s.weight_lb, s.prescribed_reps, s.prescribed_weight_lb,
      ])
    ),
    csvTable(
      "body_weight_logs",
      ["id", "weighed_at", "weight_lb", "note", "source"],
      input.weights.map((w) => [w.id, w.weighed_at, w.weight_lb, w.note, w.source])
    ),
    csvTable(
      "measurement_logs",
      ["id", "measured_at", "measurement", "value", "unit", "note", "source"],
      input.measurements.map((m) => [m.id, m.measured_at, m.measurement, m.value, m.unit, m.note, m.source])
    ),
    csvTable(
      "macro_logs",
      ["id", "log_date", "protein_g", "carbs_g", "fat_g", "calories_kcal", "source"],
      input.macros.map((m) => [m.id, m.log_date, m.protein_g, m.carbs_g, m.fat_g, m.calories_kcal, m.source])
    ),
  ].join("\n\n");
}

// ---------------------------------------------------------------------------
// Tenure bonus "Train 12, Get 4 Free" — banked-weeks counter (U2), the
// progress reveal (U3), the next-up line (U4), the annual horizon (U5),
// the display-only streak (C4) and the tracker copy fixes
// (U8–U19, C6–C8) — evaluation
// `tenure-bonus-train-12-improvement-evaluation-DRAFT.md`, design
// `tenure-bonus-program-design-DRAFT.md` §2.1/§3.2, implementation
// plan Part 1 rows 4–7, 12, 14.
//
// PURE logic, same rule as the rest of this file: computed from the
// member's own logs at render, $0, no new table. The tracker routes
// (503 TRACKER_NOT_READY until the tables exist) call these with
// the rows they read; the tests call them with in-memory arrays.
// Nothing here writes, grants, or pays anything — the counter
// DISPLAYS banked weeks; the payout (free weeks landing) is the
// tenure job's, gated on top-tier + Flagship ownership at
// collection (§2.3).
//
// U2 is OPEN (built to the plan's recommendation, flagged as such
// in the ledger — never presented as decided).
// ---------------------------------------------------------------------------

/** Complete weeks per earn: 12 complete weeks earn 4 free weeks. */
export const TENURE_EARN_WEEKS = 12;
/** Free weeks per earn. */
export const TENURE_FREE_WEEKS_PER_EARN = 4;
/** Maximum earns per calendar year (16 free weeks). In practice the
 *  cap cannot bind: a year holds at most 52 complete weeks, and
 *  5 earns would need 60 — the min() below is a guard, not a rule. */
export const TENURE_MAX_EARNS_PER_YEAR = 4;
/** Ladder rungs that ship (evaluation U1, cadence DECIDED
 *  2026-11-30). The 48-week rung is NOT in this list: it is gated
 *  on CA6 (the lifetime bonus is undefined) and does not ship until
 *  CA6 is named. */
export const TENURE_LADDER_RUNGS = [6, 12, 18, 24, 30, 36, 42] as const;
/** What each rung gives. null = the reward is OPEN (a reward is
 *  owed at every 6-week rung; the rewards at 18, 30 and 42 weeks
 *  are not named yet) — the counter names the rung, never an
 *  invented reward. */
export const TENURE_RUNG_REWARDS: Record<number, string | null> = {
  6: "your bonus block",
  12: "4 free weeks + 1 free Written Fix",
  18: null,
  24: "4 free weeks + a label upgrade",
  30: null,
  36: "4 free weeks",
  42: null,
};
/** Program display names, plain words (evaluation U15). */
export const TENURE_PROGRAM_NAMES: Record<string, string> = {
  guide: "guide",
  starter: "Starter",
  flagship: "Flagship",
  monthly: "Flagship",
};
/** Programs whose weeks can bank (design §2.1 rule 4): the guide,
 *  the Starter, the Flagship, and the $249 side plans (niche-*).
 *  "monthly" (a membership-block session) is not a program of its
 *  own — a block session is part of the Flagship week, so it is
 *  normalised to "flagship" before judging. Anything else
 *  (e.g. "self-study") neither banks nor blocks a week. */
export function tenureBankingProgram(program: string): string | null {
  if (program === "monthly") return "flagship";
  if (
    program === "guide" ||
    program === "starter" ||
    program === "flagship" ||
    program.startsWith("niche-")
  ) {
    return program;
  }
  return null;
}

export interface BankedWeekSession {
  program: string;
  logged_at: string; // ISO timestamp
  /** Judged by isFullSession (the entire workout logged, every
   *  set with reps AND weight). */
  full: boolean;
  session_label: string | null;
}

export interface ComputeBankedWeeksInput {
  sessions: BankedWeekSession[];
  /** Dates (YYYY-MM-DD) the member weighed in. */
  weightDays: string[];
  /** Prescribed session labels per program, in order (from the
   *  planner templates). A program with no template falls back
   *  to a session count (see below). */
  templatesByProgram: Map<string, string[]>;
  /** Date (YYYY-MM-DD) the member first owned the Flagship, or
   *  null when never owned. */
  flagshipOwnedSinceDay: string | null;
  nowDay: string; // YYYY-MM-DD
}

export interface TenureEarn {
  earnNumber: number;
  /** Sunday of the 12th banked week — the moment the week closes
   *  and the free weeks land (design §2.3: automatic, no claim). */
  earnDate: string;
  freeWeeks: number;
}

export interface BankedWeeksResult {
  /** Cumulative complete weeks banked, from day one, any tier
   *  (branch A, DECIDED 2026-11-30). Never resets (design §2.5). */
  bankedWeeks: number;
  /** Mondays of the banked weeks, ascending. */
  bankedWeekMondays: string[];
  /** Weeks toward the NEXT earn (banked % 12; 12 in the week an
   *  earn lands). */
  weeksTowardNextEarn: number;
  /** Weeks to the next earn (12 − weeksTowardNextEarn, or 0 in
   *  the week an earn lands). */
  weeksToNextEarn: number;
  earns: TenureEarn[];
  /** Free weeks earned in the current calendar year (×4 per
   *  earn, capped at 16). */
  freeWeeksEarnedThisYear: number;
  currentYear: number;
  /** Banked weeks that predate Flagship ownership — the weeks a
   *  Flagship purchase unlocks (evaluation U10). */
  bankedBeforeFlagship: number;
  /** Next ladder rung, or the next earn once the shipped rungs
   *  run out (the 48-week rung is gated on CA6). */
  nextRung: {
    weeks: number;
    weeksAway: number;
    reward: string | null;
  } | null;
}

/** A week is BANKED when it is logged complete (design §2.1):
 *  every prescribed session that week for every program the member
 *  trained that week, logged full — plus ≥1 weigh-in that week
 *  (AQ2 DECIDED 2026-11-30: the weigh-in gate STAYS).
 *
 *  Two readings the design leaves open, settled here to the plan's
 *  recommendation (U2 is OPEN — see the ledger):
 *  (a) "every program they own" cannot mean every program ever
 *  owned, every week — a Flagship week would then demand the
 *  Starter's sessions too, and branch A's own math (guide 1 +
 *  Starter 6 = 7 banked) would be impossible. A program counts
 *  for a week when the member trained it that week. Once the
 *  member owns the Flagship, only Flagship weeks count toward
 *  the remaining weeks (design §2.1) — so from the first full
 *  week after the Flagship purchase, the Flagship is required
 *  every week (plus any side plan trained that week).
 *  (b) The guide's session count: the build confirms the guide's
 *  session template before the banking rule is written (design
 *  §2.1). Until a guide template exists, a guide week banks on
 *  ≥1 full guide session. */
export function computeBankedWeeks(input: ComputeBankedWeeksInput): BankedWeeksResult {
  const { sessions, weightDays, templatesByProgram, flagshipOwnedSinceDay, nowDay } = input;
  const weightWeeks = new Set(weightDays.map(weekKey));
  const flagshipRuleFromMonday =
    flagshipOwnedSinceDay === null
      ? null
      : addDays(mondayOf(flagshipOwnedSinceDay), 7);

  // Full sessions per (week, program): labels logged full, and count.
  const fullLabels = new Map<string, Set<string>>(); // `${week}|${program}` -> labels
  const fullCounts = new Map<string, number>();
  const trained = new Map<string, Set<string>>(); // week -> programs trained
  let firstWeek: string | null = null;
  for (const s of sessions) {
    const program = tenureBankingProgram(s.program);
    if (program === null) continue;
    const day = dayOf(s.logged_at);
    if (day > nowDay) continue; // never count the future
    const week = weekKey(day);
    if (firstWeek === null || week < firstWeek) firstWeek = week;
    if (!trained.has(week)) trained.set(week, new Set());
    trained.get(week)!.add(program);
    if (!s.full) continue;
    const key = `${week}|${program}`;
    if (!fullLabels.has(key)) fullLabels.set(key, new Set());
    if (s.session_label) fullLabels.get(key)!.add(s.session_label);
    fullCounts.set(key, (fullCounts.get(key) ?? 0) + 1);
  }

  function programCompleteInWeek(program: string, week: string): boolean {
    const template = templatesByProgram.get(program);
    if (template && template.length > 0) {
      const labels = fullLabels.get(`${week}|${program}`) ?? new Set<string>();
      return template.every((label) => labels.has(label));
    }
    // No template authored: the guide banks on ≥1 full session
    // (its session count is an open build detail — see above);
    // every other program banks on the 3×/week target.
    const count = fullCounts.get(`${week}|${program}`) ?? 0;
    return program === "guide" ? count >= 1 : count >= WEEKLY_SESSION_TARGET;
  }

  const bankedWeekMondays: string[] = [];
  if (firstWeek !== null) {
    let week = firstWeek;
    const thisMonday = mondayOf(nowDay);
    while (week <= thisMonday) {
      const programsTrained = trained.get(week) ?? new Set<string>();
      let complete = weightWeeks.has(week) && programsTrained.size > 0;
      if (complete) {
        if (flagshipRuleFromMonday !== null && week >= flagshipRuleFromMonday) {
          // Flagship weeks only: the Flagship must be complete,
          // plus any side plan trained that week.
          if (!programsTrained.has("flagship") || !programCompleteInWeek("flagship", week)) {
            complete = false;
          } else {
            for (const p of programsTrained) {
              if (p === "flagship") continue;
              if (!programCompleteInWeek(p, week)) complete = false;
            }
          }
        } else {
          for (const p of programsTrained) {
            if (!programCompleteInWeek(p, week)) complete = false;
          }
        }
      }
      if (complete) bankedWeekMondays.push(week);
      week = addDays(week, 7);
    }
  }

  const bankedWeeks = bankedWeekMondays.length;
  const weeksTowardNextEarn =
    bankedWeeks === 0 ? 0 : bankedWeeks % TENURE_EARN_WEEKS === 0 ? TENURE_EARN_WEEKS : bankedWeeks % TENURE_EARN_WEEKS;
  const weeksToNextEarn =
    bankedWeeks % TENURE_EARN_WEEKS === 0 ? 0 : TENURE_EARN_WEEKS - (bankedWeeks % TENURE_EARN_WEEKS);

  const earns: TenureEarn[] = [];
  const earnCount = Math.floor(bankedWeeks / TENURE_EARN_WEEKS);
  for (let i = 1; i <= earnCount; i++) {
    const twelfthMonday = bankedWeekMondays[i * TENURE_EARN_WEEKS - 1];
    earns.push({
      earnNumber: i,
      earnDate: addDays(twelfthMonday, 6), // the Sunday the week closes
      freeWeeks: TENURE_FREE_WEEKS_PER_EARN,
    });
  }
  const currentYear = parseDay(nowDay).getUTCFullYear();
  const earnsThisYear = earns.filter(
    (e) => parseDay(e.earnDate).getUTCFullYear() === currentYear
  ).length;
  const freeWeeksEarnedThisYear =
    Math.min(earnsThisYear, TENURE_MAX_EARNS_PER_YEAR) * TENURE_FREE_WEEKS_PER_EARN;

  const bankedBeforeFlagship =
    flagshipOwnedSinceDay === null
      ? 0
      : bankedWeekMondays.filter((w) => w <= mondayOf(flagshipOwnedSinceDay)).length;

  // Next rung: the smallest shipped rung above the banked count;
  // past the last shipped rung, the next earn (the 48-week rung is
  // gated on CA6, but the 4-free-weeks earn at 48 still lands).
  let nextRung: BankedWeeksResult["nextRung"] = null;
  const rung = TENURE_LADDER_RUNGS.find((r) => r > bankedWeeks);
  if (rung !== undefined) {
    nextRung = { weeks: rung, weeksAway: rung - bankedWeeks, reward: TENURE_RUNG_REWARDS[rung] };
  } else {
    const nextEarnWeek = (earnCount + 1) * TENURE_EARN_WEEKS;
    nextRung = {
      weeks: nextEarnWeek,
      weeksAway: nextEarnWeek - bankedWeeks,
      reward: `${TENURE_FREE_WEEKS_PER_EARN} free weeks`,
    };
  }

  return {
    bankedWeeks,
    bankedWeekMondays,
    weeksTowardNextEarn,
    weeksToNextEarn,
    earns,
    freeWeeksEarnedThisYear,
    currentYear,
    bankedBeforeFlagship,
    nextRung,
  };
}

// ---------------------------------------------------------------------------
// Counter copy (U2, U7, U8, U10, U11, U12, U14 — plain words, U15)
// ---------------------------------------------------------------------------

/** The counter line — first line on the account home (evaluation
 *  U2). The payout gate is IN the same line (U8 headline
 *  qualifier): a member who is not yet eligible is never shown a
 *  count without the gate. */
export function bankedWeeksCounterLine(
  banked: BankedWeeksResult,
  canCollect: boolean
): string {
  if (canCollect) {
    if (banked.bankedWeeks > 0 && banked.weeksToNextEarn === 0) {
      return (
        `Train 12, Get 4 Free — ${banked.weeksTowardNextEarn} of 12 weeks done. ` +
        `Your free month is on its way — it lands at the end of your paid period.`
      );
    }
    const away = banked.weeksToNextEarn;
    return (
      `Train 12, Get 4 Free — ${banked.weeksTowardNextEarn} of 12 weeks toward your next free month. ` +
      `${away} more week${away === 1 ? "" : "s"} to go.`
    );
  }
  if (banked.bankedWeeks <= TENURE_EARN_WEEKS) {
    return (
      `${banked.bankedWeeks} of 12 weeks banked. ` +
      `Top-tier + Flagship unlocks the 4 free weeks.`
    );
  }
  return (
    `${banked.bankedWeeks} weeks banked. ` +
    `Top-tier + Flagship unlocks the 4 free weeks.`
  );
}

/** The next-rung line (U7 — the counter names the next rung). The
 *  ladder names the rung, not the block (C8: the surprise is the
 *  WHICH). OPEN rungs (18/30/42) are named without an invented
 *  reward. */
export function nextRungLine(banked: BankedWeeksResult): string | null {
  const rung = banked.nextRung;
  if (!rung) return null;
  const away = rung.weeksAway === 1 ? "1 week" : `${rung.weeksAway} weeks`;
  if (rung.reward === null) {
    return `Next reward in ${away} — ${rung.weeks} weeks trained.`;
  }
  return `Next: ${rung.reward} in ${away}.`;
}

/** The annual horizon (U5): the counter shows the free weeks the
 *  member has earned this year. Null before the first earn — the
 *  guard is the honest number: never show a projected number as
 *  earned, and the counter line already carries "N more weeks to
 *  go" until then. */
export function annualHorizonLine(banked: BankedWeeksResult): string | null {
  if (banked.freeWeeksEarnedThisYear === 0) return null;
  const n = banked.freeWeeksEarnedThisYear;
  return `This year: ${n} free week${n === 1 ? "" : "s"} earned.`;
}

/** The Flagship purchase moment (U10): the banked weeks the
 *  purchase just unlocked. Shown while the member holds banked
 *  weeks from before Flagship ownership. */
export function purchaseMomentLine(banked: BankedWeeksResult, canCollect: boolean): string | null {
  if (!canCollect || banked.bankedBeforeFlagship === 0) return null;
  const n = banked.bankedBeforeFlagship;
  return `Your ${n} banked week${n === 1 ? "" : "s"} now count${n === 1 ? "s" : ""} toward your free month.`;
}

/** The first month's value, unmissable (U11). The $37 first month
 *  banks weeks from day one (branch A) — each banked week is
 *  $196/12 of future free time (design §2.7: 4 weeks in the $37
 *  month = $65.33). Only for a top-tier member in their first
 *  cycle. */
export function firstMonthValueLine(
  banked: BankedWeeksResult,
  isFirstCycle: boolean,
  tier: TrackerTier
): string | null {
  if (!isFirstCycle || tier !== "top" || banked.bankedWeeks === 0) return null;
  const value = Math.round((banked.bankedWeeks / TENURE_EARN_WEEKS) * 196 * 100) / 100;
  return (
    `Your first month is already earning: ${banked.bankedWeeks} week${banked.bankedWeeks === 1 ? "" : "s"} ` +
    `banked is $${value.toFixed(2)} of future free time.`
  );
}

/** The 6/12-cycle line (U12, way 20): one line under the counter.
 *  Only the 6-cycle half ships — the 12-cycle lifetime bonus is
 *  undefined (CA6), so the line must not name it until it is
 *  defined. */
export const TENURE_CYCLE_LINE =
  "At 6 cycles: a free Written Fix and a discount step.";

/** The land-vs-start rule (U14, n-m1): the 4 free weeks land at
 *  the end of the paid period; they do not start a new free period. */
export const TENURE_LAND_LINE =
  "Free weeks land at the end of your paid period — they extend it, they don't start a new free period.";

/** The full rules, in plain words (U15, n-m5) — on the account
 *  page, not in jargon. */
export const TENURE_PLAIN_RULES: string[] = [
  "Work out 12 weeks, get 4 weeks free.",
  "A complete week is all 3 workouts done and logged in full, plus one weigh-in that week.",
  "Weeks you bank before joining the top tier still count.",
  "The free weeks arrive by themselves — no claim, no form.",
  "Train 12 weeks, get 4 weeks free — on the top tier, with the Flagship program.",
];

/** The annual welcome email line (U13, way 15): one line, in the
 *  annual buyer's welcome email. Copy only — it must not precede
 *  the +28-day extension mechanism (design §2.3 / evaluation Q5,
 *  both recs: yes). */
export const TENURE_ANNUAL_WELCOME_LINE =
  "Your free weeks extend your paid-through date.";

/** The cancellation-page label line (U16, n-m7): design §2.5
 *  verbatim, with AQ6 DECIDED 2026-11-30 (the earned label
 *  survives lapse) and Q3 both-recs-kept (the counter is kept). */
export const TENURE_CANCELLATION_LINE =
  "Your training weeks toward your free month stay on your account, and your Free Month Earner label stays too. Your founding price, your tenure streak, and your earned discounts do not.";

/** The guide PDF line (U17, H1): one line in the guide PDF
 *  pointing to the in-app logging surface, so the guide week can
 *  bank. Folded into U2 — without it, branch A's first banked
 *  week has no on-ramp. */
export const TENURE_GUIDE_PDF_LINE =
  "Log your sessions in the app — your weeks count toward a free month.";

/** The design §8 metrics (U18, n-m4): all nine monthly-review
 *  metrics as named slots. The threshold is null on every one —
 *  numbers are set at the first monthly review after the first
 *  earn data exists. None invented. */
export const TENURE_METRIC_THRESHOLDS: Array<{
  metric: string;
  threshold: number | null;
}> = [
  { metric: "Earn rate", threshold: null },
  { metric: "Data completeness", threshold: null },
  { metric: "Analytics engagement", threshold: null },
  { metric: "Weigh-in coverage", threshold: null },
  { metric: "Weeks-to-earn distribution", threshold: null },
  { metric: "Retention by earn status", threshold: null },
  { metric: "Grants delivered vs grants earned", threshold: null },
  { metric: "First-month-to-paid conversion", threshold: null },
  { metric: "Founding holders still active", threshold: null },
];

// --- U19 cleanups (audit #1 m2/m3/m6) ------------------------------------

/** A session logged across two days counts on the day it started
 *  (m3). A session's day is the day its first set was logged, not
 *  the day the log was finished. */
export function sessionDayFromTimestamp(timestamp: string): string {
  return dayOf(timestamp);
}

/** The form-check cap, corrected (m6): 5/week — see
 *  FORM_CHECK_WEEKLY_CAP in lib/flagship.ts, the single source.
 *  Free Written Fix redemptions are capped separately at 2/week
 *  (DECIDED 2026-11-28: max 2 free Written Fix redemptions/week
 *  if free crowds out paid). */
export const FREE_WRITTEN_FIX_CAP_PER_WEEK = 2;

/** Labels the member has earned — one label family, not two (C7:
 *  the Starter-completion label must not duplicate the ladder's
 *  6-week label). The "Free Month Earner" label survives lapse
 *  (AQ6, DECIDED 2026-11-30) — it is derived from banked weeks,
 *  which are kept on lapse (design §2.5), so it survives by
 *  construction. */
export function tenureLabels(bankedWeeks: number, totalFullSessions: number): string[] {
  const labels: string[] = [];
  if (bankedWeeks >= 6) labels.push("Earning");
  if (totalFullSessions >= STARTER_SESSION_COUNT) labels.push("Starter Finisher");
  if (bankedWeeks >= TENURE_EARN_WEEKS) labels.push("Free Month Earner");
  return labels;
}

/** The share line at the earn (C3, folded with C6 the referral ask
 *  at the success moment — evaluation way 5, approved copy from
 *  PP email 3's P.P.S.). The referral LINK waits for B3 (the
 *  referral system) — the line ships without it, never with an
 *  invented link. Returns null except in the week an earn lands. */
export function earnShareLine(bankedWeeks: number): string | null {
  if (bankedWeeks === 0 || bankedWeeks % TENURE_EARN_WEEKS !== 0) return null;
  return (
    `I trained 12 weeks and earned a free month — Independent for Life. ` +
    `Know someone over 50 who could use this? Send them the free guide.`
  );
}

// ---------------------------------------------------------------------------
// Display-only streak (C4)
// ---------------------------------------------------------------------------

/** The streak is shown ONLY while it is alive (current streak ≥2
 *  weeks at target). When it breaks, it disappears — the cumulative
 *  count (U2) is what the member sees. Never a gate, never a loss. */
export function displayStreakWeeks(currentStreakWeeks: number): number | null {
  return currentStreakWeeks >= 2 ? currentStreakWeeks : null;
}

/** Consecutive BANKED (complete) weeks ending this week — or last
 *  week, when this week is still open. Same alive rule as
 *  computeThisWeek: the streak is alive until the week closes
 *  without a banked week. 0 when the last banked week is older
 *  than last week (the streak has broken). */
export function computeBankedStreak(
  bankedWeekMondays: string[],
  nowDay: string
): number {
  if (bankedWeekMondays.length === 0) return 0;
  const banked = new Set(bankedWeekMondays);
  const thisMonday = mondayOf(nowDay);
  let week = banked.has(thisMonday) ? thisMonday : addDays(thisMonday, -7);
  let streak = 0;
  while (banked.has(week)) {
    streak += 1;
    week = addDays(week, -7);
  }
  return streak;
}

/** The streak line (C4): "5 weeks in a row." Null when the streak
 *  is 0 or 1 — the line does not render, and the member is never
 *  shown a broken streak. */
export function bankedStreakLine(
  bankedWeekMondays: string[],
  nowDay: string
): string | null {
  const shown = displayStreakWeeks(computeBankedStreak(bankedWeekMondays, nowDay));
  if (shown === null) return null;
  return `${shown} weeks in a row.`;
}

// ---------------------------------------------------------------------------
// Next-up line (U4)
// ---------------------------------------------------------------------------

export interface ComputeNextUpInput {
  /** The program the member is training now (Flagship if owned,
   *  else Starter, else the guide). */
  currentProgram: string;
  /** Prescribed session labels for the current program, in order. */
  templateLabels: string[];
  /** Session labels logged FULL this week for the current program. */
  thisWeekFullLabels: string[];
  bankedWeeks: number;
  /** Full-session dates (YYYY-MM-DD), for the member's usual
   *  training weekdays. */
  fullDates: string[];
  /** A weigh-in is logged this week (the week banks only with it). */
  hasWeighInThisWeek: boolean;
  nowDay: string;
}

export interface NextUpResult {
  sessionLabel: string | null;
  /** Next training day (e.g. "Tuesday"), or null when the member
   *  has no regular pattern yet. */
  dayName: string | null;
  /** True when this is the first session of next week (this
   *  week's workouts are done). */
  nextWeek: boolean;
  /** True when logging this session completes the week. */
  completesWeek: boolean;
  line: string;
}

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The member's usual training weekdays (weekdays with ≥2 full
 *  sessions in their history), as UTC day numbers. */
function usualTrainingWeekdays(fullDates: string[]): number[] {
  const counts = new Map<number, number>();
  for (const d of fullDates) {
    const dow = parseDay(d).getUTCDay();
    counts.set(dow, (counts.get(dow) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, n]) => n >= 2)
    .map(([dow]) => dow)
    .sort((a, b) => a - b);
}

export function computeNextUp(input: ComputeNextUpInput): NextUpResult {
  const { currentProgram, templateLabels, thisWeekFullLabels, bankedWeeks, fullDates, hasWeighInThisWeek, nowDay } =
    input;
  const programName = TENURE_PROGRAM_NAMES[currentProgram] ?? currentProgram;
  const generic: NextUpResult = {
    sessionLabel: null,
    dayName: null,
    nextWeek: false,
    completesWeek: false,
    line: `Your next workout: log your next ${programName} session — ${bankedWeeks} of 12.`,
  };
  if (templateLabels.length === 0) return generic;

  const done = new Set(thisWeekFullLabels);
  let sessionLabel = templateLabels.find((l) => !done.has(l)) ?? null;
  let nextWeek = false;
  if (sessionLabel === null) {
    sessionLabel = templateLabels[0];
    nextWeek = true;
  }
  // Logging this session completes the week when it is the last
  // prescribed session still missing and the weigh-in is in.
  const remainingAfterThis = templateLabels.filter((l) => l !== sessionLabel && !done.has(l)).length;
  const completesWeek = !nextWeek && remainingAfterThis === 0 && hasWeighInThisWeek;

  // The day: the member's own pattern — the next usual training
  // weekday after today. No pattern yet, no day named (never
  // invented).
  let dayName: string | null = null;
  const usual = usualTrainingWeekdays(fullDates);
  if (usual.length > 0) {
    const todayDow = parseDay(nowDay).getUTCDay();
    for (let ahead = nextWeek ? 1 : 0; ahead <= 7; ahead++) {
      const dow = (todayDow + ahead) % 7;
      if (usual.includes(dow)) {
        dayName = WEEKDAY_NAMES[dow];
        break;
      }
    }
  }

  const dayPart = dayName ? ` — ${dayName}` : "";
  let line: string;
  if (nextWeek) {
    line = `This week's workouts are done — your next workout is ${sessionLabel}${dayPart}.`;
  } else if (completesWeek) {
    line = `Your next workout is ${sessionLabel}${dayPart}. Log it and you're ${bankedWeeks + 1} of 12.`;
  } else {
    line = `Your next workout is ${sessionLabel}${dayPart}. Log it — ${remainingAfterThis + 1} more session${remainingAfterThis + 1 === 1 ? "" : "s"} to finish this week.`;
  }
  return { sessionLabel, dayName, nextWeek, completesWeek, line };
}

// ---------------------------------------------------------------------------
// Progress reveal (U3)
// ---------------------------------------------------------------------------

export interface ProgressReveal {
  /** The rung this reveal is for (6, 12, 18, 24, 30, 36, 42). */
  rungWeeks: number;
  sessionsTrained: number;
  firstWeekMonday: string;
  latestWeekMonday: string;
  firstWeekVolumeLb: number | null;
  latestWeekVolumeLb: number | null;
  firstWeightLb: number | null;
  latestWeightLb: number | null;
  /** Before/after best sets, up to 3, in the member's own numbers:
   *  "Week 1 you squatted 40 lb for 8. Now you squat 65 lb for 10." */
  improvements: Array<{
    exercise: string;
    firstWeightLb: number;
    firstReps: number;
    bestWeightLb: number;
    bestReps: number;
  }>;
}

/** At each rung, the software shows the member what their training
 *  bought them, in their own numbers (evaluation U3). The reveal is
 *  the existing analytics shown at the moment — a LOG view of the
 *  member's own before/after numbers, not the trend views that
 *  stay top-tier (option (ii)): free members see the reveal for
 *  their own banked weeks. Null below the first rung — a rung only
 *  arrives after complete weeks exist, so the reveal is never
 *  empty. */
export function buildProgressReveal(input: {
  sets: Array<{
    exercise_id: string;
    exercise: string;
    reps: number | null;
    weight_lb: number | null;
    sessionDate: string;
  }>;
  weights: Array<{ date: string; weight_lb: number }>;
  fullDates: string[];
  bankedWeeks: number;
  nowDay: string;
}): ProgressReveal | null {
  const { sets, weights, fullDates, bankedWeeks, nowDay } = input;
  if (bankedWeeks < TENURE_LADDER_RUNGS[0]) return null;
  if (fullDates.length === 0) return null;
  const rungWeeks =
    [...TENURE_LADDER_RUNGS].reverse().find((r) => r <= bankedWeeks) ?? TENURE_LADDER_RUNGS[0];
  const done = fullDates.filter((d) => d <= nowDay);
  const firstWeekMonday = mondayOf(done[0]);
  const latestWeekMonday = mondayOf(done[done.length - 1]);
  const volumes = computeWeeklyVolume(
    sets.map((s) => ({ sessionDate: s.sessionDate, reps: s.reps, weight_lb: s.weight_lb }))
  );
  const volumeByWeek = new Map(volumes.map((v) => [v.weekMonday, v.volumeLb]));
  const firstWeekVolumeLb = volumeByWeek.get(firstWeekMonday) ?? null;
  const latestWeekVolumeLb = volumeByWeek.get(latestWeekMonday) ?? null;

  const sortedWeights = [...weights].sort((a, b) => (a.date < b.date ? -1 : 1));
  const firstWeightLb = sortedWeights.length > 0 ? sortedWeights[0].weight_lb : null;
  const latestWeightLb = sortedWeights.length > 0 ? sortedWeights[sortedWeights.length - 1].weight_lb : null;

  // First-week best per exercise vs current personal record.
  const firstWeekBest = new Map<string, { exercise: string; weight: number; reps: number }>();
  const records = computePersonalRecords(sets);
  for (const s of sets) {
    if (s.reps === null || s.weight_lb === null) continue;
    if (weekKey(s.sessionDate) !== firstWeekMonday) continue;
    const score = s.reps * s.weight_lb;
    const cur = firstWeekBest.get(s.exercise_id);
    if (!cur || score > cur.weight * cur.reps) {
      firstWeekBest.set(s.exercise_id, { exercise: s.exercise, weight: s.weight_lb, reps: s.reps });
    }
  }
  const improvements = records
    .map((pr) => {
      const first = firstWeekBest.get(pr.exercise_id);
      if (!first) return null;
      if (pr.bestWeightLb * pr.bestReps <= first.weight * first.reps) return null;
      return {
        exercise: pr.exercise,
        firstWeightLb: first.weight,
        firstReps: first.reps,
        bestWeightLb: pr.bestWeightLb,
        bestReps: pr.bestReps,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort(
      (a, b) =>
        b.bestWeightLb * b.bestReps - b.firstWeightLb * b.firstReps -
        (a.bestWeightLb * a.bestReps - a.firstWeightLb * a.firstReps)
    )
    .slice(0, 3);

  return {
    rungWeeks,
    sessionsTrained: done.length,
    firstWeekMonday,
    latestWeekMonday,
    firstWeekVolumeLb,
    latestWeekVolumeLb,
    firstWeightLb,
    latestWeightLb,
    improvements,
  };
}

/** The reveal, in words (U3): the lines the account shows at the
 *  rung, in the member's own numbers. The exercise line states the
 *  before/after plainly ("Squat: 40 lb × 8 in week 1 → 65 lb × 10
 *  now") — no verb is invented for an exercise name. The weight
 *  line appears only when the weight actually moved. Null when
 *  there is no reveal. */
export function progressRevealLines(reveal: ProgressReveal | null): string[] | null {
  if (reveal === null) return null;
  const lines: string[] = [
    `Your progress at ${reveal.rungWeeks} weeks trained — what your training bought you:`,
    `You trained ${reveal.sessionsTrained} times.`,
  ];
  for (const imp of reveal.improvements) {
    lines.push(
      `${imp.exercise}: ${imp.firstWeightLb} lb × ${imp.firstReps} in week 1 → ${imp.bestWeightLb} lb × ${imp.bestReps} now.`
    );
  }
  if (
    reveal.firstWeightLb !== null &&
    reveal.latestWeightLb !== null &&
    reveal.latestWeightLb !== reveal.firstWeightLb
  ) {
    lines.push(`Your weight: ${reveal.firstWeightLb} lb → ${reveal.latestWeightLb} lb.`);
  }
  return lines;
}
