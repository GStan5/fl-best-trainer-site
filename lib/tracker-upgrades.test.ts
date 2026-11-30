// Tests for the tracker upgrades (implementation plan Part 1 rows
// 4–7, 12, 14): the banked-weeks counter (U2, OPEN — built to the
// plan's recommendation), the progress reveal (U3), the next-up
// line (U4), the annual horizon (U5), the display-only streak (C4),
// and the tracker copy fixes (U8–U19, C6–C8).
// Node's built-in runner, no new dependency:
//   node --test lib/tracker.test.ts lib/tracker-upgrades.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  annualHorizonLine,
  bankedStreakLine,
  bankedWeeksCounterLine,
  buildProgressReveal,
  computeBankedStreak,
  computeBankedWeeks,
  computeNextUp,
  displayStreakWeeks,
  earnShareLine,
  firstMonthValueLine,
  FREE_WRITTEN_FIX_CAP_PER_WEEK,
  nextRungLine,
  progressRevealLines,
  purchaseMomentLine,
  sessionDayFromTimestamp,
  TENURE_ANNUAL_WELCOME_LINE,
  TENURE_CANCELLATION_LINE,
  TENURE_CYCLE_LINE,
  TENURE_GUIDE_PDF_LINE,
  TENURE_LAND_LINE,
  TENURE_METRIC_THRESHOLDS,
  TENURE_PLAIN_RULES,
  tenureLabels,
  weekKey,
  type BankedWeekSession,
  type ComputeBankedWeeksInput,
} from "./tracker.ts";

/** Full sessions on Mon/Wed/Fri of the week starting `monday`,
 *  for `program`, with the given labels. */
function weekSessions(
  monday: string,
  program: string,
  labels: string[] = ["Push", "Pull", "Legs"]
): BankedWeekSession[] {
  return labels.map((label, i) => ({
    program,
    logged_at: `${addDays(monday, i * 2)}T12:00:00.000Z`,
    full: true,
    session_label: label,
  }));
}

/** `n` complete weeks of `program` from `startMonday`, each with a
 *  weigh-in that week. */
function completeWeeks(
  startMonday: string,
  n: number,
  program = "starter",
  labels: string[] = ["Push", "Pull", "Legs"]
): { sessions: BankedWeekSession[]; weightDays: string[] } {
  const sessions: BankedWeekSession[] = [];
  const weightDays: string[] = [];
  for (let w = 0; w < n; w++) {
    const monday = addDays(startMonday, w * 7);
    sessions.push(...weekSessions(monday, program, labels));
    weightDays.push(addDays(monday, 1)); // weigh-in on the Tuesday
  }
  return { sessions, weightDays };
}

function bankedInput(
  partial: Partial<ComputeBankedWeeksInput> & {
    sessions: BankedWeekSession[];
    weightDays: string[];
  }
): ComputeBankedWeeksInput {
  return {
    templatesByProgram: new Map([
      ["starter", ["Push", "Pull", "Legs"]],
      ["flagship", ["Push", "Pull", "Legs"]],
      ["guide", ["Day 1", "Day 2", "Day 3"]],
    ]),
    flagshipOwnedSinceDay: null,
    nowDay: "2026-06-01",
    ...partial,
  };
}

// --- U2: the banked-weeks counter ----------------------------------------

test("U2: a guide week + 6 Starter weeks bank 7 of 12, from day one, any tier", () => {
  const guide = completeWeeks("2026-01-05", 1, "guide", ["Day 1", "Day 2", "Day 3"]);
  const starter = completeWeeks("2026-01-12", 6, "starter");
  const r = computeBankedWeeks(
    bankedInput({
      sessions: [...guide.sessions, ...starter.sessions],
      weightDays: [...guide.weightDays, ...starter.weightDays],
      nowDay: "2026-03-01",
    })
  );
  assert.equal(r.bankedWeeks, 7);
  assert.equal(r.weeksTowardNextEarn, 7);
  assert.equal(r.weeksToNextEarn, 5);
  assert.deepEqual(r.earns, []);
  assert.equal(r.freeWeeksEarnedThisYear, 0);
});

test("U2: a week with no weigh-in does not bank (AQ2 — the gate stays)", () => {
  const { sessions } = completeWeeks("2026-01-05", 2, "starter");
  const r = computeBankedWeeks(
    bankedInput({ sessions, weightDays: ["2026-01-06"], nowDay: "2026-01-20" })
  );
  assert.equal(r.bankedWeeks, 1);
  assert.deepEqual(r.bankedWeekMondays, ["2026-01-05"]);
});

test("U2: a week with only 2 of 3 sessions does not bank", () => {
  const sessions = weekSessions("2026-01-05", "starter").slice(0, 2);
  const r = computeBankedWeeks(
    bankedInput({ sessions, weightDays: ["2026-01-06"], nowDay: "2026-01-12" })
  );
  assert.equal(r.bankedWeeks, 0);
});

test("U2: a partial session does not complete the week", () => {
  const sessions = weekSessions("2026-01-05", "starter");
  sessions[2].full = false;
  const r = computeBankedWeeks(
    bankedInput({ sessions, weightDays: ["2026-01-06"], nowDay: "2026-01-12" })
  );
  assert.equal(r.bankedWeeks, 0);
});

test("U2: a week with a substituted label does not bank (template rule)", () => {
  const sessions = weekSessions("2026-01-05", "starter");
  sessions[2].session_label = "Shoulders"; // not a prescribed label
  const r = computeBankedWeeks(
    bankedInput({ sessions, weightDays: ["2026-01-06"], nowDay: "2026-01-12" })
  );
  assert.equal(r.bankedWeeks, 0);
});

test("U2: 12 complete weeks earn 4 free weeks, repeating at 24", () => {
  const { sessions, weightDays } = completeWeeks("2026-01-05", 24, "starter");
  const r = computeBankedWeeks(
    bankedInput({ sessions, weightDays, nowDay: "2026-06-22" })
  );
  assert.equal(r.bankedWeeks, 24);
  assert.equal(r.earns.length, 2);
  assert.equal(r.earns[0].freeWeeks, 4);
  assert.equal(r.earns[0].earnDate, "2026-03-29"); // Sunday of the 12th week
  assert.equal(r.earns[1].earnDate, "2026-06-21");
  assert.equal(r.weeksTowardNextEarn, 12);
  assert.equal(r.weeksToNextEarn, 0);
});

test("U2: after Flagship ownership, only Flagship weeks count", () => {
  // 6 Starter weeks, then Flagship bought 2026-02-23 (a Monday);
  // the next 5 weeks are Flagship weeks, one week is Starter-only.
  const starter = completeWeeks("2026-01-05", 6, "starter");
  const flagship = completeWeeks("2026-02-23", 5, "flagship");
  const strayStarter = completeWeeks("2026-03-30", 1, "starter");
  const r = computeBankedWeeks(
    bankedInput({
      sessions: [...starter.sessions, ...flagship.sessions, ...strayStarter.sessions],
      weightDays: [...starter.weightDays, ...flagship.weightDays, ...strayStarter.weightDays],
      flagshipOwnedSinceDay: "2026-02-23",
      nowDay: "2026-04-06",
    })
  );
  // 6 Starter + 5 Flagship bank; the Starter-only week after
  // Flagship ownership does not.
  assert.equal(r.bankedWeeks, 11);
});

test("U2: the purchase week itself still banks under the old rule", () => {
  // Flagship bought mid-week (Wed 2026-02-25); the member trained
  // Starter Mon/Wed that week and Flagship from the next week.
  const starter = completeWeeks("2026-01-05", 7, "starter");
  const flagship = completeWeeks("2026-03-02", 2, "flagship");
  const r = computeBankedWeeks(
    bankedInput({
      sessions: [...starter.sessions, ...flagship.sessions],
      weightDays: [...starter.weightDays, ...flagship.weightDays],
      flagshipOwnedSinceDay: "2026-02-25",
      nowDay: "2026-03-16",
    })
  );
  assert.equal(r.bankedWeeks, 9);
  assert.equal(r.bankedBeforeFlagship, 7);
});

test("U2: a $249 side-plan week banks only when both programs are complete", () => {
  const monday = "2026-01-05";
  const flagshipWeek = weekSessions(monday, "flagship");
  const sideWeek: BankedWeekSession[] = [
    { program: "niche-back-pain", logged_at: "2026-01-06T12:00:00.000Z", full: true, session_label: "Back 1" },
    { program: "niche-back-pain", logged_at: "2026-01-08T12:00:00.000Z", full: true, session_label: "Back 2" },
  ];
  const both = computeBankedWeeks(
    bankedInput({
      sessions: [...flagshipWeek, ...sideWeek],
      weightDays: ["2026-01-06"],
      templatesByProgram: new Map([
        ["flagship", ["Push", "Pull", "Legs"]],
        ["niche-back-pain", ["Back 1", "Back 2"]],
      ]),
      flagshipOwnedSinceDay: "2026-01-01",
      nowDay: "2026-01-12",
    })
  );
  assert.equal(both.bankedWeeks, 1);
  const sideIncomplete = computeBankedWeeks(
    bankedInput({
      sessions: [...flagshipWeek, sideWeek[0]],
      weightDays: ["2026-01-06"],
      templatesByProgram: new Map([
        ["flagship", ["Push", "Pull", "Legs"]],
        ["niche-back-pain", ["Back 1", "Back 2"]],
      ]),
      flagshipOwnedSinceDay: "2026-01-01",
      nowDay: "2026-01-12",
    })
  );
  assert.equal(sideIncomplete.bankedWeeks, 0);
});

test("U2: membership-block sessions count as part of the Flagship week", () => {
  const sessions = weekSessions("2026-01-05", "monthly");
  const r = computeBankedWeeks(
    bankedInput({
      sessions,
      weightDays: ["2026-01-06"],
      flagshipOwnedSinceDay: "2026-01-01",
      nowDay: "2026-01-12",
    })
  );
  assert.equal(r.bankedWeeks, 1);
});

test("U2: sessions dated after today never count", () => {
  const { sessions, weightDays } = completeWeeks("2026-01-05", 1, "starter");
  sessions.push({
    program: "starter",
    logged_at: "2026-06-01T12:00:00.000Z",
    full: true,
    session_label: "Push",
  });
  const r = computeBankedWeeks(
    bankedInput({ sessions, weightDays, nowDay: "2026-01-12" })
  );
  assert.equal(r.bankedWeeks, 1);
});

// --- U2/U8: the counter line + the payout gate ---------------------------

test("U8: the counter line carries the payout gate for a member who cannot collect yet", () => {
  const { sessions, weightDays } = completeWeeks("2026-01-05", 7, "starter");
  const r = computeBankedWeeks(
    bankedInput({ sessions, weightDays, nowDay: "2026-03-01" })
  );
  assert.equal(
    bankedWeeksCounterLine(r, false),
    "7 of 12 weeks banked. Top-tier + Flagship unlocks the 4 free weeks."
  );
  assert.equal(
    bankedWeeksCounterLine(r, true),
    "Train 12, Get 4 Free — 7 of 12 weeks toward your next free month. 5 more weeks to go."
  );
});

test("U2: the counter line celebrates the earn in the week it lands", () => {
  const { sessions, weightDays } = completeWeeks("2026-01-05", 12, "starter");
  const r = computeBankedWeeks(
    bankedInput({ sessions, weightDays, nowDay: "2026-03-30" })
  );
  assert.match(
    bankedWeeksCounterLine(r, true),
    /12 of 12 weeks done\. Your free month is on its way/
  );
});

test("U7: the counter names the next rung at every step", () => {
  const seven = computeBankedWeeks(
    bankedInput({ ...completeWeeks("2026-01-05", 7, "starter"), nowDay: "2026-03-01" })
  );
  assert.equal(nextRungLine(seven), "Next: 4 free weeks + 1 free Written Fix in 5 weeks.");
  const twelve = computeBankedWeeks(
    bankedInput({ ...completeWeeks("2026-01-05", 12, "starter"), nowDay: "2026-03-30" })
  );
  // The 18-week rung is OPEN — named, never with an invented reward.
  assert.equal(nextRungLine(twelve), "Next reward in 6 weeks — 18 weeks trained.");
  const zero = computeBankedWeeks(
    bankedInput({ sessions: [], weightDays: [], nowDay: "2026-01-05" })
  );
  assert.equal(nextRungLine(zero), "Next: your bonus block in 6 weeks.");
});

// --- U10: the Flagship purchase moment ------------------------------------

test("U10: the purchase moment names the banked weeks the purchase unlocked", () => {
  const starter = completeWeeks("2026-01-05", 7, "starter");
  const flagship = completeWeeks("2026-03-02", 1, "flagship");
  const r = computeBankedWeeks(
    bankedInput({
      sessions: [...starter.sessions, ...flagship.sessions],
      weightDays: [...starter.weightDays, ...flagship.weightDays],
      flagshipOwnedSinceDay: "2026-02-25",
      nowDay: "2026-03-09",
    })
  );
  assert.equal(
    purchaseMomentLine(r, true),
    "Your 7 banked weeks now count toward your free month."
  );
  assert.equal(purchaseMomentLine(r, false), null);
});

// --- U11: the first month's value -----------------------------------------

test("U11: a first-cycle top-tier member sees the value their weeks already earned", () => {
  const { sessions, weightDays } = completeWeeks("2026-01-05", 4, "starter");
  const r = computeBankedWeeks(
    bankedInput({ sessions, weightDays, nowDay: "2026-02-02" })
  );
  assert.equal(
    firstMonthValueLine(r, true, "top"),
    "Your first month is already earning: 4 weeks banked is $65.33 of future free time."
  );
  assert.equal(firstMonthValueLine(r, false, "top"), null);
  assert.equal(firstMonthValueLine(r, true, "core"), null);
});

// --- U5: the annual horizon ------------------------------------------------

test("U5: the counter shows the free weeks earned this year, and only this year", () => {
  // 12 weeks in 2025 (1 earn) + 12 weeks in 2026 (1 earn).
  const last = completeWeeks("2025-10-06", 12, "starter");
  const thisYear = completeWeeks("2026-01-05", 12, "starter");
  const r = computeBankedWeeks(
    bankedInput({
      sessions: [...last.sessions, ...thisYear.sessions],
      weightDays: [...last.weightDays, ...thisYear.weightDays],
      nowDay: "2026-03-30",
    })
  );
  assert.equal(r.earns.length, 2);
  assert.equal(r.currentYear, 2026);
  assert.equal(r.freeWeeksEarnedThisYear, 4);
});

test("U5: the annual horizon caps at 16 free weeks a year", () => {
  const { sessions, weightDays } = completeWeeks("2026-01-05", 48, "starter");
  const r = computeBankedWeeks(
    bankedInput({ sessions, weightDays, nowDay: "2026-12-07" })
  );
  assert.equal(r.earns.length, 4);
  assert.equal(r.freeWeeksEarnedThisYear, 16);
});

test("U5: the horizon line is honest — nothing before the first earn, never a projection", () => {
  const seven = computeBankedWeeks(
    bankedInput({ ...completeWeeks("2026-01-05", 7, "starter"), nowDay: "2026-03-01" })
  );
  assert.equal(annualHorizonLine(seven), null);
  const twelve = computeBankedWeeks(
    bankedInput({ ...completeWeeks("2026-01-05", 12, "starter"), nowDay: "2026-03-30" })
  );
  assert.equal(annualHorizonLine(twelve), "This year: 4 free weeks earned.");
  const twentyFour = computeBankedWeeks(
    bankedInput({ ...completeWeeks("2026-01-05", 24, "starter"), nowDay: "2026-06-22" })
  );
  assert.equal(annualHorizonLine(twentyFour), "This year: 8 free weeks earned.");
});

// --- C4: the display-only streak -------------------------------------------

test("C4: the streak shows only while it is alive (2+ weeks), never when broken", () => {
  assert.equal(displayStreakWeeks(0), null);
  assert.equal(displayStreakWeeks(1), null);
  assert.equal(displayStreakWeeks(2), 2);
  assert.equal(displayStreakWeeks(5), 5);
});

test("C4: the banked-weeks streak counts consecutive banked weeks, alive until the week closes", () => {
  // 5 banked weeks ending this week (nowDay in the 5th week).
  const five = computeBankedWeeks(
    bankedInput({ ...completeWeeks("2026-01-05", 5, "starter"), nowDay: "2026-02-06" })
  );
  assert.equal(computeBankedStreak(five.bankedWeekMondays, "2026-02-06"), 5);
  assert.equal(bankedStreakLine(five.bankedWeekMondays, "2026-02-06"), "5 weeks in a row.");
  // This week still open (nowDay is the Monday of week 6, nothing
  // banked yet this week) — the streak from last week is still alive.
  assert.equal(computeBankedStreak(five.bankedWeekMondays, "2026-02-09"), 5);
  // Two weeks with no banked week — the streak has broken.
  assert.equal(computeBankedStreak(five.bankedWeekMondays, "2026-02-16"), 0);
  assert.equal(bankedStreakLine(five.bankedWeekMondays, "2026-02-16"), null);
  // A gap in the middle breaks the run: weeks 1–3 banked, week 4
  // missed, week 5 banked — the streak is 1, so the line hides.
  const gapped = computeBankedWeeks(
    bankedInput({
      sessions: [
        ...completeWeeks("2026-01-05", 3, "starter").sessions,
        ...completeWeeks("2026-02-02", 1, "starter").sessions,
      ],
      weightDays: [
        ...completeWeeks("2026-01-05", 3, "starter").weightDays,
        ...completeWeeks("2026-02-02", 1, "starter").weightDays,
      ],
      nowDay: "2026-02-06",
    })
  );
  assert.equal(gapped.bankedWeeks, 4);
  assert.equal(computeBankedStreak(gapped.bankedWeekMondays, "2026-02-06"), 1);
  assert.equal(bankedStreakLine(gapped.bankedWeekMondays, "2026-02-06"), null);
});

// --- U4: the next-up line ---------------------------------------------------

test("U4: the line names the next workout and what it earns", () => {
  const r = computeNextUp({
    currentProgram: "flagship",
    templateLabels: ["Push", "Pull", "Legs"],
    thisWeekFullLabels: ["Push", "Pull"],
    bankedWeeks: 8,
    fullDates: ["2026-02-02", "2026-02-04", "2026-02-06", "2026-02-09", "2026-02-11"],
    hasWeighInThisWeek: true,
    nowDay: "2026-02-11",
  });
  assert.equal(r.sessionLabel, "Legs");
  assert.equal(r.completesWeek, true);
  assert.equal(r.line, "Your next workout is Legs — Wednesday. Log it and you're 9 of 12.");
});

test("U4: when the week is not finished, the line says how many sessions are left", () => {
  const r = computeNextUp({
    currentProgram: "flagship",
    templateLabels: ["Push", "Pull", "Legs"],
    thisWeekFullLabels: [],
    bankedWeeks: 8,
    fullDates: ["2026-02-02", "2026-02-04", "2026-02-06"],
    hasWeighInThisWeek: false,
    nowDay: "2026-02-09",
  });
  assert.equal(r.sessionLabel, "Push");
  assert.equal(r.completesWeek, false);
  assert.match(r.line, /Your next workout is Push.*Log it — 3 more sessions to finish this week\./);
});

test("U4: when this week's workouts are done, the line looks to next week", () => {
  const r = computeNextUp({
    currentProgram: "starter",
    templateLabels: ["Push", "Pull", "Legs"],
    thisWeekFullLabels: ["Push", "Pull", "Legs"],
    bankedWeeks: 3,
    fullDates: ["2026-02-02", "2026-02-04", "2026-02-06"],
    hasWeighInThisWeek: true,
    nowDay: "2026-02-06",
  });
  assert.equal(r.nextWeek, true);
  assert.match(r.line, /This week's workouts are done — your next workout is Push/);
});

test("U4: with no template authored, the generic fallback still names a next step", () => {
  const r = computeNextUp({
    currentProgram: "flagship",
    templateLabels: [],
    thisWeekFullLabels: [],
    bankedWeeks: 8,
    fullDates: [],
    hasWeighInThisWeek: false,
    nowDay: "2026-02-09",
  });
  assert.equal(r.sessionLabel, null);
  assert.equal(r.line, "Your next workout: log your next Flagship session — 8 of 12.");
});

test("U4: with no training pattern yet, no day is named (never invented)", () => {
  const r = computeNextUp({
    currentProgram: "starter",
    templateLabels: ["Push", "Pull", "Legs"],
    thisWeekFullLabels: [],
    bankedWeeks: 0,
    fullDates: [],
    hasWeighInThisWeek: false,
    nowDay: "2026-01-05",
  });
  assert.equal(r.dayName, null);
  assert.equal(r.line, "Your next workout is Push. Log it — 3 more sessions to finish this week.");
});

// --- U3: the progress reveal ------------------------------------------------

function revealSets(): Array<{
  exercise_id: string;
  exercise: string;
  reps: number | null;
  weight_lb: number | null;
  sessionDate: string;
}> {
  // Week 1 (2026-01-05): squat 40 lb × 8. Week 12 (2026-03-23):
  // squat 65 lb × 10. Plus a second exercise that never improves.
  const sets = [];
  for (const [date, weight, reps] of [
    ["2026-01-05", 40, 8],
    ["2026-01-07", 40, 8],
    ["2026-03-23", 65, 10],
    ["2026-03-25", 65, 10],
  ] as const) {
    sets.push({ exercise_id: "squat", exercise: "Squat", reps, weight_lb: weight, sessionDate: date });
  }
  sets.push(
    { exercise_id: "carry", exercise: "Farmer Carry", reps: 1, weight_lb: 20, sessionDate: "2026-01-05" },
    { exercise_id: "carry", exercise: "Farmer Carry", reps: 1, weight_lb: 20, sessionDate: "2026-03-23" }
  );
  return sets;
}

test("U3: below the first rung there is no reveal — a rung only arrives after complete weeks exist", () => {
  const { sessions, weightDays } = completeWeeks("2026-01-05", 5, "starter");
  const banked = computeBankedWeeks(
    bankedInput({ sessions, weightDays, nowDay: "2026-02-09" })
  );
  assert.equal(banked.bankedWeeks, 5);
  const fullDates = sessions.filter((s) => s.full).map((s) => s.logged_at.slice(0, 10));
  assert.equal(
    buildProgressReveal({
      sets: revealSets(),
      weights: [],
      fullDates: [...new Set(fullDates)].sort(),
      bankedWeeks: banked.bankedWeeks,
      nowDay: "2026-02-09",
    }),
    null
  );
});

test("U3: at the 6-week rung the reveal shows the member's own before/after numbers", () => {
  const { sessions, weightDays } = completeWeeks("2026-01-05", 12, "starter");
  const banked = computeBankedWeeks(
    bankedInput({ sessions, weightDays, nowDay: "2026-03-30" })
  );
  const fullDates = [...new Set(sessions.filter((s) => s.full).map((s) => s.logged_at.slice(0, 10)))].sort();
  const reveal = buildProgressReveal({
    sets: revealSets(),
    weights: [
      { date: "2026-01-06", weight_lb: 180 },
      { date: "2026-03-24", weight_lb: 176 },
    ],
    fullDates,
    bankedWeeks: banked.bankedWeeks,
    nowDay: "2026-03-30",
  });
  assert.ok(reveal);
  assert.equal(reveal.rungWeeks, 12);
  assert.equal(reveal.sessionsTrained, 36);
  assert.equal(reveal.firstWeightLb, 180);
  assert.equal(reveal.latestWeightLb, 176);
  assert.equal(reveal.improvements.length, 1);
  assert.equal(reveal.improvements[0].exercise, "Squat");
  assert.equal(reveal.improvements[0].firstWeightLb, 40);
  assert.equal(reveal.improvements[0].firstReps, 8);
  assert.equal(reveal.improvements[0].bestWeightLb, 65);
  assert.equal(reveal.improvements[0].bestReps, 10);
  // Weekly volume rose from week 1 to week 12.
  assert.ok((reveal.latestWeekVolumeLb ?? 0) > (reveal.firstWeekVolumeLb ?? 0));
});

test("U3: the reveal lines state the member's own before/after numbers, in words", () => {
  const { sessions, weightDays } = completeWeeks("2026-01-05", 12, "starter");
  const banked = computeBankedWeeks(
    bankedInput({ sessions, weightDays, nowDay: "2026-03-30" })
  );
  const fullDates = [...new Set(sessions.filter((s) => s.full).map((s) => s.logged_at.slice(0, 10)))].sort();
  const reveal = buildProgressReveal({
    sets: revealSets(),
    weights: [
      { date: "2026-01-06", weight_lb: 180 },
      { date: "2026-03-24", weight_lb: 176 },
    ],
    fullDates,
    bankedWeeks: banked.bankedWeeks,
    nowDay: "2026-03-30",
  });
  assert.deepEqual(progressRevealLines(reveal), [
    "Your progress at 12 weeks trained — what your training bought you:",
    "You trained 36 times.",
    "Squat: 40 lb × 8 in week 1 → 65 lb × 10 now.",
    "Your weight: 180 lb → 176 lb.",
  ]);
  assert.equal(progressRevealLines(null), null);
});

test("U3: the weight line appears only when the weight actually moved", () => {
  const { sessions, weightDays } = completeWeeks("2026-01-05", 6, "starter");
  const banked = computeBankedWeeks(
    bankedInput({ sessions, weightDays, nowDay: "2026-02-16" })
  );
  const fullDates = [...new Set(sessions.filter((s) => s.full).map((s) => s.logged_at.slice(0, 10)))].sort();
  const reveal = buildProgressReveal({
    sets: revealSets(),
    weights: [{ date: "2026-01-06", weight_lb: 180 }],
    fullDates,
    bankedWeeks: banked.bankedWeeks,
    nowDay: "2026-02-16",
  });
  assert.ok(reveal);
  const lines = progressRevealLines(reveal);
  assert.ok(lines);
  assert.ok(!lines.some((l) => l.startsWith("Your weight:")));
});

// --- U12/U14/U15/C7/C3: the copy fixes --------------------------------------

test("U12: the cycle line names the 6-cycle bonus and never the undefined lifetime bonus", () => {
  assert.equal(TENURE_CYCLE_LINE, "At 6 cycles: a free Written Fix and a discount step.");
  assert.doesNotMatch(TENURE_CYCLE_LINE, /lifetime/i);
});

test("U13: the annual welcome line states the +28-day extension in one line", () => {
  assert.equal(TENURE_ANNUAL_WELCOME_LINE, "Your free weeks extend your paid-through date.");
});

test("U16: the cancellation page states what survives lapse, design §2.5 verbatim", () => {
  assert.equal(
    TENURE_CANCELLATION_LINE,
    "Your training weeks toward your free month stay on your account, and your Free Month Earner label stays too. Your founding price, your tenure streak, and your earned discounts do not."
  );
});

test("U17: the guide PDF line points at the in-app logging surface", () => {
  assert.equal(
    TENURE_GUIDE_PDF_LINE,
    "Log your sessions in the app — your weeks count toward a free month."
  );
});

test("U18: all nine §8 metrics exist as named slots with no threshold invented", () => {
  assert.equal(TENURE_METRIC_THRESHOLDS.length, 9);
  assert.deepEqual(
    TENURE_METRIC_THRESHOLDS.map((m) => m.metric),
    [
      "Earn rate",
      "Data completeness",
      "Analytics engagement",
      "Weigh-in coverage",
      "Weeks-to-earn distribution",
      "Retention by earn status",
      "Grants delivered vs grants earned",
      "First-month-to-paid conversion",
      "Founding holders still active",
    ]
  );
  assert.ok(TENURE_METRIC_THRESHOLDS.every((m) => m.threshold === null));
});

test("U19: a session logged across two days counts on the day it started; caps are the form-check 5/week and free 2/week", () => {
  assert.equal(sessionDayFromTimestamp("2026-01-05T23:30:00.000Z"), "2026-01-05");
  assert.equal(sessionDayFromTimestamp("2026-01-06T00:30:00.000Z"), "2026-01-06");
  assert.equal(FREE_WRITTEN_FIX_CAP_PER_WEEK, 2);
});

test("U14: the land line says the free weeks extend the paid period, not start a new one", () => {
  assert.equal(
    TENURE_LAND_LINE,
    "Free weeks land at the end of your paid period — they extend it, they don't start a new free period."
  );
});

test("U15: the plain-words rules state the deal in one sentence each", () => {
  assert.equal(TENURE_PLAIN_RULES[0], "Work out 12 weeks, get 4 weeks free.");
  assert.ok(TENURE_PLAIN_RULES.some((r) => r.includes("top tier")));
  assert.ok(TENURE_PLAIN_RULES.every((r) => r.length < 140));
});

test("C7: one label family — the Starter label never duplicates the ladder's 6-week label", () => {
  assert.deepEqual(tenureLabels(0, 0), []);
  assert.deepEqual(tenureLabels(6, 10), ["Earning"]);
  assert.deepEqual(tenureLabels(6, 18), ["Earning", "Starter Finisher"]);
  assert.deepEqual(tenureLabels(12, 36), ["Earning", "Starter Finisher", "Free Month Earner"]);
});

test("C3/C6: the share line fires only at the earn, in the member's own words", () => {
  assert.equal(earnShareLine(11), null);
  assert.equal(earnShareLine(13), null);
  assert.equal(
    earnShareLine(12),
    "I trained 12 weeks and earned a free month — Independent for Life. Know someone over 50 who could use this? Send them the free guide."
  );
  assert.equal(earnShareLine(24)?.startsWith("I trained 12 weeks"), true);
});

test("U2: weekKey is Monday — a Sunday session belongs to the week starting the previous Monday", () => {
  assert.equal(weekKey("2026-01-11"), "2026-01-05");
});
