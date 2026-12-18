// The Exercise Scoring Algorithm (stan-spec-exercise-scoring-DRAFT.md §5).
//
// ONE pure function of named data — scoreExercise — called identically by
// every consumer: the Flagship render, unlock displacement (§5.3), the
// duration trim (§5.4), and the rotation re-evaluation feed (§5.5). There is
// one score, computed one way, or there is no algorithm.
//
// Rules this module lives by (spec §2/§5):
//  - Every weight, window, band, and share is a config row (config.ts). No
//    scoring constant lives in this file (criterion 2 / 14 source scans).
//  - Judgement enters only as authored data on the exercise record (§5.2).
//    There is no per-exercise, per-joint, or per-movement branch anywhere.
//  - A component whose data seam is unbuilt contributes 0 and records
//    itself not_available — never a silent zero (§3.3).
//  - Eligibility stays a gate (engine §15.3 step 2); this module only ranks
//    what already passed it. Anchors and mains are outside every removal
//    candidate set by construction (§5.3), and a regression-protected
//    exercise leaves the set entirely — protection is not a score.

import { AGE_BANDS, CONFIG, GOALS_TAXONOMY } from "./config";
import type {
  DoseRange, Exercise, MemberState, ScoreBreakdown, ScoreComponentValue,
} from "./types";

// The §3.4 time model and the progression definition live in the engine;
// scoring consumes them, it does not re-derive them.
import { entryTimeSeconds, exposures, isMidProgression } from "./engine";

// ——— Context ———

/** The moment a score is computed at: the dose and rest the exercise would
 *  render with, and the member's duration setting for the program. Defaults
 *  are the exercise's own authored dose/rest and the member's Flagship
 *  duration setting, so a bare (member, exercise, today) call is the §6
 *  worked example's call. */
export interface ScoreContext {
  todayISO: string;
  dose?: DoseRange;
  restSeconds?: number;
  durationMinutes?: number;
  /** Set when the scored row renders through the exercise's named
   *  no-equipment fallback: settings_fit is then a scored 0 (§5.1.5) — the
   *  stand-in fits the member's setup one step less well. */
  viaFallback?: boolean;
}

const DAY_MS = 86400000;

function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((new Date(toISO).getTime() - new Date(fromISO).getTime()) / DAY_MS);
}

// ——— Age (§5.1.8) ———

/** The member's age band id, derived from date_of_birth against the config
 *  band rows. null when either side is unwired (no date of birth, or an age
 *  outside every authored band) — age_fit then records not_available. */
export function ageBandFor(dateOfBirth: string | null, todayISO: string): string | null {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  const today = new Date(todayISO);
  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  const monthDelta = today.getUTCMonth() - dob.getUTCMonth();
  if (monthDelta < 0 || (monthDelta === 0 && today.getUTCDate() < dob.getUTCDate())) age -= 1;
  const band = AGE_BANDS.find((b) => age >= b.min_age && (b.max_age === null || age <= b.max_age));
  return band ? band.id : null;
}

// ——— Modification events (§5.1.6, §5.3) ———

export interface SwapEvent { date: string; fromId: string; toId: string }

/** Every recorded modification event in the member's history: a set logged
 *  for the exercise the member was swapped TO, naming the exercise they
 *  were swapped FROM (the design's §3.3 field). Sorted by date. */
export function swapEvents(member: MemberState): SwapEvent[] {
  const events: SwapEvent[] = [];
  for (const session of member.sessions) {
    for (const set of session.sets) {
      if (set.swapped_from_exercise_id && set.swapped_from_exercise_id !== set.exercise_id) {
        events.push({ date: session.date, fromId: set.swapped_from_exercise_id, toId: set.exercise_id });
      }
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

/** Regression protection (§5.3): the exercise the member was stepped down
 *  TO is protected while the modification stands — until they log the
 *  harder variant (the exercise they were stepped down from) again, after
 *  the step-down. Protection follows the modification, not the calendar. */
export function isRegressionProtected(member: MemberState, exerciseId: string, todayISO: string): boolean {
  const events = swapEvents(member).filter((e) => e.toId === exerciseId && e.date <= todayISO);
  if (events.length === 0) return false;
  const latest = events[events.length - 1];
  const progressedBack = member.sessions.some((s) =>
    s.date > latest.date && s.date <= todayISO &&
    s.sets.some((x) => x.exercise_id === latest.fromId && !x.skipped));
  return !progressedBack;
}

// ——— The score (§5.1) ———

const num = (v: ScoreComponentValue): number => (v === "not_available" ? 0 : v);

export function scoreExercise(member: MemberState, exercise: Exercise, ctx: ScoreContext): ScoreBreakdown {
  const today = ctx.todayISO;

  // 2. goal_fit (goals): both sides are closed-taxonomy data. Until the
  // taxonomy lands (config content, empty by default — the owner's call,
  // §11 item 2) or the row is unauthored, the component waits: 0 recorded
  // not_available.
  let goal_fit: ScoreComponentValue = "not_available";
  if (GOALS_TAXONOMY.length > 0 && exercise.goals_helped !== null) {
    goal_fit = exercise.goals_helped.some((g) => member.profile.goals.includes(g)) ? CONFIG.goal_boost : 0;
  }

  // 3. challenge_fit (challenges): the existing problem_boost, unchanged.
  const challenge_fit: ScoreComponentValue =
    exercise.problems_helped.some((p) => member.profile.reported_problems.includes(p)) ? CONFIG.problem_boost : 0;

  // 4. progress_fit (progress): the existing progression_boost under the
  // §15.3 step 4 mid-progression definition, unchanged. Absence of history
  // is a true 0 here, never not_available — the log store exists (§5.7).
  const progress_fit: ScoreComponentValue =
    isMidProgression(member, exercise, today) ? CONFIG.progression_boost : 0;

  // 5. settings_fit (settings): the exercise renders as itself when its own
  // equipment needs are met by the member's profile; through a fallback it
  // fits one step less well (a scored 0).
  const settings_fit: ScoreComponentValue = ctx.viaFallback
    ? 0
    : exercise.equipment_required.every((eq) => member.profile.equipment.includes(eq))
      ? CONFIG.settings_boost_exact
      : 0;

  // 6. modification_fit (modifications): the exercise the member was
  // stepped down FROM ranks lower while the modification is current.
  // Until any swap event is recorded, the seam is unbuilt: not_available.
  let modification_fit: ScoreComponentValue = "not_available";
  const events = swapEvents(member);
  if (events.length > 0) {
    const mine = events.filter((e) => e.fromId === exercise.id && e.date <= today);
    const latest = mine[mine.length - 1];
    modification_fit = latest && daysBetween(latest.date, today) <= CONFIG.modification_window_days
      ? CONFIG.modification_stepdown_penalty
      : 0;
  }

  // 7. time_fit (time): one exercise eating more than its config share of
  // the session length the member chose is a worse fit for that member.
  const dose = ctx.dose ?? exercise.dose_default;
  const rest = ctx.restSeconds ?? exercise.rest_default_seconds;
  const durationSeconds = (ctx.durationMinutes ?? member.flagship_duration_setting) * 60;
  const entrySeconds = entryTimeSeconds(exercise, dose, rest);
  const time_fit: ScoreComponentValue =
    entrySeconds > CONFIG.time_entry_cap_share * durationSeconds ? CONFIG.time_pressure_penalty : 0;

  // 8. age_fit (age): a nudge, never a gate. Unauthored row or unwired
  // date of birth → not_available. An authored empty list suits all bands.
  let age_fit: ScoreComponentValue = "not_available";
  const band = ageBandFor(member.profile.date_of_birth, today);
  if (band !== null && exercise.age_bands_suited !== null) {
    age_fit = exercise.age_bands_suited.length === 0 || exercise.age_bands_suited.includes(band)
      ? 0
      : CONFIG.age_mismatch_penalty;
  }

  // 9. joint_cost (challenges): the existing joint_stress_penalty_high,
  // subtracted once when any flagged joint is high for the exercise.
  const joint_cost: ScoreComponentValue =
    Object.entries(exercise.joint_stress).some(([j, v]) => v === "high" && member.profile.flagged_joints.includes(j))
      ? CONFIG.joint_stress_penalty_high
      : 0;

  const total = exercise.priority +
    num(goal_fit) + num(challenge_fit) + num(progress_fit) + num(settings_fit) +
    num(modification_fit) + num(time_fit) + num(age_fit) + num(joint_cost);

  return {
    priority: exercise.priority, goal_fit, challenge_fit, progress_fit, settings_fit,
    modification_fit, time_fit, age_fit, joint_cost, total,
  };
}

// ——— Cold start (§5.7) ———

/** The cold-start window is the member's first week with the program
 *  active (their first tenure week; the preview's week_index). */
export function isColdStart(member: MemberState): boolean {
  return member.week_index <= 1;
}

// ——— The removal ranking (§5.3 steps 1–7, §5.4, §5.5) ———

/** One entry as a removal candidate: displacement, trim, and the rotation
 *  outgoing ranking all order THESE by the one comparator below. */
export interface RemovalCandidate {
  entry_ref: string | null;
  exercise: Exercise;
  components: ScoreBreakdown;
  /** §5.3 step 2 input: the exercise helps the member's reported problem. */
  problem_fit: boolean;
  /** §5.3 step 3 input: the member is mid-progression on it (§5.1.4). */
  mid_progression: boolean;
  /** §5.3 step 4: the week the occupant was seated (render history). */
  seated_week: number;
  /** §5.3 step 4 tie-break: logged sessions since seating. */
  sessions_since_seating: number;
  /** §5.3 step 6: the day's authored order. */
  template_order: number;
  /** True when the candidate has never been performed (cold-start rule 3). */
  never_performed: boolean;
  /** Cold start only: the ranking total is authored priority alone. */
  priority_only: boolean;
}

const SKILL_RANK = { low: 0, moderate: 1, high: 2 } as const;

function rankingTotal(c: RemovalCandidate): number {
  return c.priority_only ? c.components.priority : c.components.total;
}

/** The one ranking (§5.3): lowest score first; non-problem-fit before
 *  problem-fit; plateaued before mid-progression; longest-seated first
 *  (ties: most logged sessions since seating); in the cold-start window
 *  only, higher skill demand out first at equal score; template order; id.
 *  `coldStart` gates step 5 — outside the window the step does not apply. */
export function rankForRemoval(candidates: RemovalCandidate[], coldStart: boolean): RemovalCandidate[] {
  return [...candidates].sort((a, b) =>
    rankingTotal(a) - rankingTotal(b) ||
    Number(a.problem_fit) - Number(b.problem_fit) ||
    Number(a.mid_progression) - Number(b.mid_progression) ||
    a.seated_week - b.seated_week ||
    b.sessions_since_seating - a.sessions_since_seating ||
    (coldStart
      ? (SKILL_RANK[b.exercise.skill_demand ?? "low"] - SKILL_RANK[a.exercise.skill_demand ?? "low"])
      : 0) ||
    a.template_order - b.template_order ||
    a.exercise.id.localeCompare(b.exercise.id));
}

/** Build a removal candidate from member data: score the exercise at the
 *  given dose/rest, and read the ranking facts (problem fit, progression,
 *  exposure) from the same data. In the cold-start window a never-performed
 *  candidate ranks by authored priority alone (§5.7 rule 3). */
export function buildRemovalCandidate(
  member: MemberState,
  exercise: Exercise,
  facts: {
    entry_ref?: string | null; seated_week?: number; sessions_since_seating?: number;
    template_order?: number; dose?: DoseRange; restSeconds?: number; viaFallback?: boolean;
  },
  todayISO: string,
): RemovalCandidate {
  const components = scoreExercise(member, exercise, {
    todayISO, dose: facts.dose, restSeconds: facts.restSeconds, viaFallback: facts.viaFallback,
  });
  const never = exposures(member, exercise.id) === 0;
  return {
    entry_ref: facts.entry_ref ?? null,
    exercise,
    components,
    problem_fit: num(components.challenge_fit) > 0,
    mid_progression: num(components.progress_fit) > 0,
    seated_week: facts.seated_week ?? 1,
    sessions_since_seating: facts.sessions_since_seating ?? exposures(member, exercise.id),
    template_order: facts.template_order ?? 0,
    never_performed: never,
    priority_only: isColdStart(member) && never,
  };
}

// ——— Explainability (§5.6) ———

export type DriverComponent =
  | "joint_cost" | "age_fit" | "modification_fit" | "time_fit" | "settings_fit"
  | "challenge_fit" | "goal_fit" | "priority";

/** The driver rule, deterministic (§5.6): (1) the component with the
 *  largest negative contribution; (2) else the fit boost the day's retained
 *  exercises hold and this one lacks, largest first; (3) else authored
 *  priority itself. In the member's first week age_fit is skipped as a
 *  driver (§5.7 rule 4) — it may nudge, it may never be the printed reason. */
export function driverFor(
  displaced: ScoreBreakdown,
  retained: ScoreBreakdown[],
  opts: { inWeek1: boolean },
): DriverComponent {
  const negatives: [DriverComponent, number][] = [];
  const consider = (key: DriverComponent, v: ScoreComponentValue) => {
    if (v !== "not_available" && v < 0 && !(opts.inWeek1 && key === "age_fit")) negatives.push([key, v]);
  };
  consider("joint_cost", displaced.joint_cost);
  consider("age_fit", displaced.age_fit);
  consider("modification_fit", displaced.modification_fit);
  consider("time_fit", displaced.time_fit);
  consider("settings_fit", displaced.settings_fit);
  if (negatives.length > 0) {
    negatives.sort((a, b) => a[1] - b[1]);
    return negatives[0][0];
  }
  const lacks = (key: "challenge_fit" | "goal_fit"): number => {
    const mine = displaced[key];
    if (mine !== "not_available" && mine > 0) return 0; // holds the boost itself
    const held = retained.map((r) => r[key]).filter((v): v is number => v !== "not_available" && v > 0);
    return held.length ? Math.max(...held) : 0;
  };
  const challenge = lacks("challenge_fit");
  const goal = lacks("goal_fit");
  if (challenge > 0 || goal > 0) return challenge >= goal ? "challenge_fit" : "goal_fit";
  return "priority";
}

/** The closed phrase table (§5.6): one clause per driver, customer words —
 *  no component names, no numbers. The mapping is the spec's; the wording is
 *  content. Joint and duration are the member's own data, filled in. */
export function driverClause(
  driver: DriverComponent,
  exercise: Exercise,
  member: MemberState,
): string {
  switch (driver) {
    case "joint_cost": {
      // The member's flagged joint that is high for this exercise; falling
      // back to the exercise's own high-stress joint keeps the sentence
      // re-derivable from the stored record after the member's flags have
      // since changed (§5.6, criterion 16).
      const high = Object.entries(exercise.joint_stress).filter(([, v]) => v === "high").map(([j]) => j);
      const joint = member.profile.flagged_joints.find((j) => high.includes(j)) ?? high[0];
      return `it's the hardest on your ${joint ?? "joints"} of the exercises here`;
    }
    case "age_fit": return "it was written for a different age group than yours";
    case "modification_fit": return "you were moved off it recently, and your current version of it matters more";
    case "time_fit": return `it takes more of your ${member.flagship_duration_setting}-minute day than the others`;
    case "settings_fit": return "it needs a stand-in with the equipment you have";
    case "challenge_fit": return "it doesn't work on the problem you told us about";
    case "goal_fit": return "it doesn't work toward what you're training for";
    case "priority": return "it's the one your program leans on least";
  }
}

/** The §5.6 sentence for a displacement, re-derivable from the STORED
 *  component record alone (criterion 16): the record, not today's data,
 *  explains the past decision. */
export function displacementSentence(
  displaced: { exercise: Exercise; components: ScoreBreakdown },
  retained: { components: ScoreBreakdown }[],
  member: MemberState,
  sidePlanName: string,
  opts: { inWeek1: boolean; coldStartClause: boolean },
): string {
  const driver = driverFor(displaced.components, retained.map((r) => r.components), opts);
  const clause = driverClause(driver, displaced.exercise, member);
  const cold = opts.coldStartClause ? " Based on your starting setup — there's no workout history to judge by yet." : "";
  return `${displaced.exercise.name} made room for your ${sidePlanName} exercise — of the exercises it could take the place of, it fit you least right now: ${clause}.${cold}`;
}

/** The same driver machinery under the trim's own lead-in (§5.4/§5.6):
 *  one sentence naming why this entry fit least. */
export function trimReasonClause(
  displaced: { exercise: Exercise; components: ScoreBreakdown },
  retained: { components: ScoreBreakdown }[],
  member: MemberState,
  opts: { inWeek1: boolean },
): string {
  const driver = driverFor(displaced.components, retained.map((r) => r.components), opts);
  return `of the exercises that could be left out, it fit you least right now: ${driverClause(driver, displaced.exercise, member)}`;
}

/** The rotation change line (§5.5): "New this week" with its reason drawn
 *  from the outgoing exercise's stored components (§5.6 table). */
export function rotationReason(
  outgoing: { exercise: Exercise; components: ScoreBreakdown },
  retained: { components: ScoreBreakdown }[],
  member: MemberState,
): string {
  const driver = driverFor(outgoing.components, retained.map((r) => r.components), { inWeek1: false });
  return `a fresh angle on your work this week — ${outgoing.exercise.name} fit you least of its group right now: ${driverClause(driver, outgoing.exercise, member)}`;
}

// ——— The re-evaluation feed (§5.5) ———

/** The member's re-evaluation interval: their own setting (the §13.16
 *  client toggle), clamped to the DECIDED config bounds; absent = the
 *  config default. */
export function reevaluationIntervalWeeks(member: MemberState): number {
  const raw = member.reevaluation_interval_weeks ?? CONFIG.reevaluation_interval_default_weeks;
  return Math.min(CONFIG.reevaluation_interval_max_weeks, Math.max(CONFIG.reevaluation_interval_min_weeks, raw));
}

/** A re-evaluation is computed at a week boundary when the weeks since the
 *  member's last re-evaluation reach their interval — never mid-week (the
 *  week index only moves at boundaries), never in week 1 (§5.7 rule 5). */
export function reevaluationDue(member: MemberState): boolean {
  if (isColdStart(member)) return false;
  const last = member.last_reevaluation_week ?? 1;
  return member.week_index - last >= reevaluationIntervalWeeks(member);
}
