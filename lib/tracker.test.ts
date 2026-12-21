// Tests for lib/tracker.ts — "Your Numbers" (Build 5c).
// Node's built-in runner, no new dependency:
//   npm test   (package.json: node --test lib/tracker.test.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  addMonths,
  buildTrackerCsv,
  computePersonalRecords,
  computeThisWeek,
  computeWeeklyVolume,
  computeWeightTrend,
  creditGrantForMilestone,
  daysBetween,
  detectComeback,
  detectSessionMilestones,
  detectTrackingStatuses,
  evaluateConsistency,
  fullSessionDates,
  isFullSession,
  lastWeightsByExercise,
  macroCalories,
  mondayOf,
  nextMilestone,
  resolveTrackerTier,
  trackerScopeForTier,
  weekKey,
  type BodyWeightLogRow,
  type MacroLogRow,
  type MilestoneEventRow,
} from "./tracker.ts";

const EMAIL = "member@example.com";

function fullSessionDatesFor(dates: string[]): string[] {
  return fullSessionDates(dates.map((d) => ({ logged_at: `${d}T12:00:00.000Z`, full: true })));
}

/** Full sessions on Mon/Wed/Fri of each week starting `startMonday`. */
function threePerWeek(startMonday: string, weeks: number): string[] {
  const out: string[] = [];
  for (let w = 0; w < weeks; w++) {
    const mon = addDays(startMonday, w * 7);
    out.push(mon, addDays(mon, 2), addDays(mon, 4));
  }
  return out;
}

function events(milestones: Array<[string, string]>): MilestoneEventRow[] {
  return milestones.map(([milestone, date]) => ({
    email: EMAIL,
    milestone,
    created_at: `${date}T12:00:00.000Z`,
  }));
}

// --- Week math -----------------------------------------------------------

test("mondayOf: a Sunday belongs to the week starting the previous Monday", () => {
  assert.equal(mondayOf("2026-11-29"), "2026-11-23"); // 2026-11-29 is a Sunday
  assert.equal(mondayOf("2026-11-23"), "2026-11-23");
  assert.equal(mondayOf("2026-11-25"), "2026-11-23");
  assert.equal(weekKey("2026-11-27"), "2026-11-23");
});

test("addDays / daysBetween cross month boundaries", () => {
  assert.equal(addDays("2026-01-30", 5), "2026-02-04");
  assert.equal(daysBetween("2026-11-23", "2026-12-21"), 28);
});

test("addMonths clamps the day (the settled 6-month reading)", () => {
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonths("2026-01-31", 6), "2026-07-31");
  assert.equal(addMonths("2026-08-31", 6), "2027-02-28");
});

// --- Full-session rule ---------------------------------------------------

test("isFullSession: every set complete, no template, is full", () => {
  assert.equal(
    isFullSession([
      { exercise_id: "sq", exercise: "Squat", reps: 8, weight_lb: 50 },
      { exercise_id: "sq", exercise: "Squat", reps: 8, weight_lb: 50 },
    ]),
    true
  );
});

test("isFullSession: a set missing reps or weight is not full; weight 0 is real", () => {
  assert.equal(
    isFullSession([{ exercise_id: "sq", exercise: "Squat", reps: null, weight_lb: 50 }]),
    false
  );
  assert.equal(
    isFullSession([{ exercise_id: "sq", exercise: "Squat", reps: 8, weight_lb: null }]),
    false
  );
  assert.equal(
    isFullSession([{ exercise_id: "pu", exercise: "Push-up", reps: 10, weight_lb: 0 }]),
    true
  );
  assert.equal(isFullSession([]), false);
});

test("isFullSession: with a template every prescribed exercise must be covered", () => {
  const template = [{ exercise_id: "sq" }, { exercise_id: "rw" }];
  assert.equal(
    isFullSession(
      [
        { exercise_id: "sq", exercise: "Squat", reps: 8, weight_lb: 50 },
        { exercise_id: "rw", exercise: "Row", reps: 8, weight_lb: 30 },
      ],
      template
    ),
    true
  );
  // Substituted the row for a different exercise: the prescribed
  // exercise is uncovered, so the session is not complete (strict rule).
  assert.equal(
    isFullSession(
      [
        { exercise_id: "sq", exercise: "Squat", reps: 8, weight_lb: 50 },
        { exercise_id: "pu", exercise: "Push-up", reps: 10, weight_lb: 0 },
      ],
      template
    ),
    false
  );
});

test("fullSessionDates: at most 1 completion-credit per calendar day", () => {
  const dates = fullSessionDatesFor(["2026-11-23", "2026-11-23", "2026-11-25"]);
  assert.deepEqual(dates, ["2026-11-23", "2026-11-25"]);
});

// --- Session milestones ---------------------------------------------------

test("detectSessionMilestones: Day 1, Week 1 on the 3rd log, 18 sessions", () => {
  const dates = fullSessionDatesFor(threePerWeek("2026-11-23", 6));
  assert.equal(dates.length, 18);
  const fires = detectSessionMilestones(EMAIL, dates, []);
  assert.deepEqual(
    fires.map((f) => f.milestone),
    ["day-1", "week-1", "starter-finished"]
  );
  assert.equal(fires[0].earnedDate, "2026-11-23");
  assert.equal(fires[1].earnedDate, "2026-11-27"); // 3rd log of week 1 (Fri)
  assert.equal(fires[2].earnedDate, "2027-01-01"); // 18th log
  // Starter finish earns the Written Fix; Day 1 / Week 1 earn labels only.
  assert.equal(fires[2].creditGrant?.source, "starter-finish");
  assert.equal(fires[0].creditGrant, null);
  assert.equal(fires[1].creditGrant, null);
});

test("detectSessionMilestones: already-fired milestones never refire", () => {
  const dates = fullSessionDatesFor(threePerWeek("2026-11-23", 6));
  const fires = detectSessionMilestones(EMAIL, dates, events([["day-1", "2026-11-23"], ["week-1", "2026-11-27"]]));
  assert.deepEqual(
    fires.map((f) => f.milestone),
    ["starter-finished"]
  );
});

// --- Tracking statuses ----------------------------------------------------

function weightRow(date: string): BodyWeightLogRow {
  return {
    id: 1, email: EMAIL, weighed_at: `${date}T08:00:00.000Z`,
    weight_lb: 180, note: null, source: "web", created_at: `${date}T08:00:00.000Z`,
  };
}

function macroRow(date: string): MacroLogRow {
  return {
    id: 1, email: EMAIL, log_date: date, protein_g: 100, carbs_g: 150,
    fat_g: 60, calories_kcal: null, source: "web",
    created_at: `${date}T20:00:00.000Z`, updated_at: `${date}T20:00:00.000Z`,
  };
}

test("detectTrackingStatuses: first weigh-in + 4-week streak, break restarts it", () => {
  const weights = [
    "2026-11-23", "2026-11-30", // weeks 1-2, then a missed week
    "2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04",
  ].map(weightRow);
  const fires = detectTrackingStatuses(EMAIL, weights, [], [], false, []);
  assert.deepEqual(
    fires.map((f) => f.milestone),
    ["first-weigh-in", "weigh-in-streak-4w"]
  );
  assert.equal(fires[0].earnedDate, "2026-11-23");
  assert.equal(fires[1].earnedDate, "2027-01-04"); // first weigh-in of the 4th consecutive week
  assert.equal(fires[1].creditGrant, null); // label only
});

test("detectTrackingStatuses: first 7 macro days + 4-week macro streak", () => {
  const macros: MacroLogRow[] = [];
  for (let w = 0; w < 4; w++) {
    const mon = addDays("2026-11-23", w * 7);
    for (let d = 0; d < 4; d++) macros.push(macroRow(addDays(mon, d)));
  }
  const fires = detectTrackingStatuses(EMAIL, [], macros, [], false, []);
  assert.deepEqual(
    fires.map((f) => f.milestone),
    ["first-macro-week", "macro-streak-4w"]
  );
  assert.equal(fires[0].earnedDate, "2026-12-02"); // 7th distinct macro day
  assert.equal(fires[1].earnedDate, "2026-12-17"); // 4th macro day of the 4th week
});

test("detectTrackingStatuses: 8-week log streak needs membership and earns the Fix", () => {
  const dates = fullSessionDatesFor(threePerWeek("2026-11-23", 8));
  const noMember = detectTrackingStatuses(EMAIL, [], [], dates, false, []);
  assert.deepEqual(noMember.map((f) => f.milestone), []);
  const member = detectTrackingStatuses(EMAIL, [], [], dates, true, []);
  assert.deepEqual(member.map((f) => f.milestone), ["log-streak-8w"]);
  assert.equal(member[0].creditGrant?.source, "8-week-log-streak");
  assert.equal(member[0].earnedDate, "2027-01-15"); // 3rd session of week 8
});

// --- Comeback ---------------------------------------------------------------

test("detectComeback: a return after a missed week fires; the start does not", () => {
  const dates = fullSessionDatesFor([
    ...threePerWeek("2026-11-23", 2), // weeks 1-2
    // week 3 missed entirely
    ...threePerWeek("2026-12-14", 1), // week 4 — the return
  ]);
  const fires = detectComeback(EMAIL, dates, []);
  assert.deepEqual(fires.map((f) => f.milestone), ["comeback"]);
  assert.equal(fires[0].earnedDate, "2026-12-14");
  assert.equal(fires[0].creditGrant?.source, "comeback");
});

test("detectComeback: one fire per return, max 3 per calendar year", () => {
  const dates = fullSessionDatesFor([
    ...threePerWeek("2026-11-23", 1),
    ...threePerWeek("2026-12-07", 1), // return 1 (week of 11-30 missed)
    ...threePerWeek("2026-12-21", 1), // return 2 (week of 12-14 missed)
    ...threePerWeek("2027-01-04", 1), // return 3 (week of 12-28 missed)
    ...threePerWeek("2027-01-18", 1), // return 4 (week of 01-11 missed)
  ]);
  // Three comebacks already fired in 2026 — none more that year.
  const existing = events([
    ["comeback", "2026-12-07"],
    ["comeback", "2026-12-21"],
    ["comeback", "2026-12-28"],
  ]);
  const fires = detectComeback(EMAIL, dates, existing);
  assert.deepEqual(fires.map((f) => f.earnedDate), ["2027-01-04", "2027-01-18"]);
});

// --- Consistency award -------------------------------------------------------

test("evaluateConsistency: 4 consistent cycles earn 1 set; claimable 28 days", () => {
  const anchor = "2026-11-23";
  const dates = fullSessionDatesFor(threePerWeek(anchor, 16)); // 4 cycles
  const status = evaluateConsistency(dates, anchor, [], "2027-03-15");
  assert.equal(status.consistentCycles.length, 4);
  assert.equal(status.earnedSets, 1);
  assert.equal(status.claimedSets, 0);
  assert.equal(status.pendingClaim?.setNumber, 1);
  assert.equal(status.pendingClaim?.closeDate, "2027-03-14"); // Sunday of cycle 4
  assert.equal(status.pendingClaim?.claimDeadline, "2027-04-11");
  assert.equal(status.lapsedSets, 0);
});

test("evaluateConsistency: cumulative not consecutive — an inconsistent cycle resets nothing", () => {
  const anchor = "2026-11-23";
  const dates = fullSessionDatesFor([
    ...threePerWeek(anchor, 4), // cycle 1 consistent
    ...threePerWeek(addDays(anchor, 28), 2), // cycle 2: only 2 weeks at target
    ...threePerWeek(addDays(anchor, 56), 8), // cycles 3-4 consistent (12 weeks)
  ]);
  // Consistent cycles: 1 (weeks 1-4) + 2 (weeks 9-16) = 3 of 4 needed.
  const status = evaluateConsistency(dates, anchor, [], "2027-03-15");
  assert.equal(status.consistentCycles.length, 3);
  assert.equal(status.earnedSets, 0);
  assert.equal(status.pendingClaim, null);
});

test("evaluateConsistency: an unclaimed set lapses after its 28-day window", () => {
  const anchor = "2026-11-23";
  const dates = fullSessionDatesFor(threePerWeek(anchor, 16));
  const status = evaluateConsistency(dates, anchor, [], "2027-05-01");
  assert.equal(status.earnedSets, 1);
  assert.equal(status.pendingClaim, null);
  assert.equal(status.lapsedSets, 1);
});

test("evaluateConsistency: a claimed set is never offered again", () => {
  const anchor = "2026-11-23";
  const dates = fullSessionDatesFor(threePerWeek(anchor, 16));
  const status = evaluateConsistency(
    dates, anchor, events([["consistency-award-claimed", "2027-03-20"]]), "2027-03-25"
  );
  assert.equal(status.earnedSets, 1);
  assert.equal(status.claimedSets, 1);
  assert.equal(status.pendingClaim, null);
  assert.equal(status.lapsedSets, 0);
});

// --- Credit grants -----------------------------------------------------------

test("creditGrantForMilestone: 6-month expiry from issue, calendar months", () => {
  const grant = creditGrantForMilestone(EMAIL, "starter-finish", "2027-01-01T12:00:00.000Z");
  assert.equal(grant.expires_at, "2027-07-01T00:00:00.000Z");
  assert.equal(grant.source, "starter-finish");
});

// --- Analytics -----------------------------------------------------------------

test("computeThisWeek: sessions done and the live streak", () => {
  const dates = fullSessionDatesFor(threePerWeek("2026-11-23", 3));
  const week = computeThisWeek(dates, "2026-12-09"); // Wed of week 3
  assert.equal(week.sessionsDone, 2); // Mon + Wed so far (Fri is still future)
  assert.equal(week.target, 3);
  assert.equal(week.currentStreakWeeks, 2); // weeks 1-2 at target; week 3 open
});

test("computeWeeklyVolume sums sets x reps x weight per week", () => {
  const sets = [
    { sessionDate: "2026-11-23", reps: 8, weight_lb: 50 },
    { sessionDate: "2026-11-23", reps: 8, weight_lb: 50 },
    { sessionDate: "2026-11-30", reps: 10, weight_lb: 40 },
  ];
  const vol = computeWeeklyVolume(sets);
  assert.deepEqual(vol, [
    { weekMonday: "2026-11-23", volumeLb: 800, sets: 2 },
    { weekMonday: "2026-11-30", volumeLb: 400, sets: 1 },
  ]);
});

test("computePersonalRecords: best set by weight x reps, never ranked", () => {
  const prs = computePersonalRecords([
    { exercise_id: "sq", exercise: "Squat", reps: 8, weight_lb: 50, sessionDate: "2026-11-23" },
    { exercise_id: "sq", exercise: "Squat", reps: 10, weight_lb: 50, sessionDate: "2026-11-25" },
    { exercise_id: "rw", exercise: "Row", reps: 8, weight_lb: 30, sessionDate: "2026-11-23" },
  ]);
  assert.equal(prs.length, 2);
  assert.equal(prs.find((p) => p.exercise_id === "sq")?.bestReps, 10);
});

test("computeWeightTrend: rolling average needs >= 3 entries in the window", () => {
  const trend = computeWeightTrend([
    { date: "2026-11-23", weight_lb: 182 },
    { date: "2026-11-30", weight_lb: 181 },
    { date: "2026-12-07", weight_lb: 180 },
    { date: "2027-01-15", weight_lb: 179 },
  ]);
  assert.equal(trend[0].rollingAvgLb, null);
  assert.equal(trend[1].rollingAvgLb, null);
  assert.equal(trend[2].rollingAvgLb, 181);
  assert.equal(trend[3].rollingAvgLb, null); // older entries fell out of the 28-day window
});

test("macroCalories: protein*4 + carbs*4 + fat*9, null when all blank", () => {
  assert.equal(macroCalories(100, 150, 60), 1540);
  assert.equal(macroCalories(null, null, null), null);
  assert.equal(macroCalories(100, null, null), 400);
});

test("lastWeightsByExercise: the most recent logged weight pre-fills the next session", () => {
  const last = lastWeightsByExercise([
    { exercise_id: "sq", weight_lb: 50, sessionDate: "2026-11-23" },
    { exercise_id: "sq", weight_lb: 55, sessionDate: "2026-11-25" },
    { exercise_id: "rw", weight_lb: 30, sessionDate: "2026-11-23" },
  ]);
  assert.deepEqual(last, { sq: 55, rw: 30 });
});

test("nextMilestone names the next rung in plain words", () => {
  assert.equal(nextMilestone([]), "Log your first full session — Day 1 done.");
  assert.equal(nextMilestone(["2026-11-23"]), "2 more full sessions to finish Week 1.");
  assert.equal(
    nextMilestone(fullSessionDatesFor(threePerWeek("2026-11-23", 6))),
    "Starter finished — keep the streak going. The next rung is the 8-week log streak."
  );
});

// --- Tier + scope ------------------------------------------------------------

test("resolveTrackerTier: membership products only; Starter buys no tracker", () => {
  assert.equal(resolveTrackerTier(["starter-plan"]), "free");
  assert.equal(resolveTrackerTier(["monthly-97"]), "core");
  assert.equal(resolveTrackerTier(["monthly-147"]), "top");
  assert.equal(resolveTrackerTier(["monthly-197"]), "top");
  assert.equal(resolveTrackerTier([]), "free");
});

test("trackerScopeForTier: core gets inputs + this-week, top gets the analytics", () => {
  const core = trackerScopeForTier("core");
  assert.equal(core.canLog, true);
  assert.equal(core.canSeeThisWeek, true);
  assert.equal(core.canSeeAnalytics, false);
  const top = trackerScopeForTier("top");
  assert.equal(top.canSeeAnalytics, true);
  const free = trackerScopeForTier("free");
  assert.equal(free.canLog, false);
  assert.equal(free.canSeeAnalytics, false);
});

// --- CSV export ----------------------------------------------------------------

test("buildTrackerCsv: all five tables, one file, quoted cells escaped", () => {
  const csv = buildTrackerCsv({
    sessions: [
      {
        id: 1, email: EMAIL, logged_at: "2026-11-23T12:00:00.000Z",
        program: "starter", block_id: null, cycle: null,
        session_label: "Day 1", note: 'Felt "strong", good day', energy: 4,
        rpe: 7, source: "web", created_at: "2026-11-23T12:00:00.000Z",
      },
    ],
    sets: [
      {
        id: 1, session_id: 1, exercise_id: "sq", exercise: "Squat",
        set_no: 1, reps: 8, weight_lb: 50, prescribed_reps: 8,
        prescribed_weight_lb: 50, created_at: "2026-11-23T12:00:00.000Z",
      },
    ],
    weights: [],
    measurements: [],
    macros: [],
  });
  for (const table of ["session_logs", "set_logs", "body_weight_logs", "measurement_logs", "macro_logs"]) {
    assert.ok(csv.includes(`# table: ${table}`), `missing ${table}`);
  }
  assert.ok(csv.includes('"Felt ""strong"", good day"'));
  assert.ok(csv.includes("Squat"));
});
