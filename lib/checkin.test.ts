// Tests for lib/checkin.ts — The 2-Week Check-In
// (implementation plan Part 2 row 30).
// Node's built-in runner, no new dependency:
//   npm test   (package.json: node --test lib/checkin.test.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHECKIN_BASELINE_DAYS_PER_WEEK,
  CHECKIN_CYCLE_DAYS,
  CHECKIN_LABEL,
  CHECKIN_MEASUREMENT_MINIMUM,
  CHECKIN_NAME,
  CHECKIN_REVEAL_SURFACE,
  CHECKIN_WINDOW_DAYS,
  cycleOfDay,
  evaluateCheckin,
  evaluateWindowCheckin,
  weighInDoneInWeek,
  type CheckinMeasurement,
  type CheckinWeight,
} from "./checkin.ts";

// Anchor: Monday 2026-11-02. Cycle 0 = Nov 2–29 (window 1 Nov 2–15,
// window 2 Nov 16–29). Cycle 1 = Nov 30–Dec 27.
const ANCHOR = "2026-11-02";

function w(date: string, weight_lb = 180): CheckinWeight {
  return { date, weight_lb };
}
function m(date: string, measurement = "waist", value = 36, unit = "in"): CheckinMeasurement {
  return { date, measurement, value, unit };
}
// Two training days in the week of `day` (Mon + Wed of that week).
function trainedWeek(day: string): string[] {
  const d = new Date(`${day}T00:00:00.000Z`);
  const dow = d.getUTCDay();
  const monday = new Date(d);
  monday.setUTCDate(d.getUTCDate() - ((dow + 6) % 7));
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  const wed = new Date(monday);
  wed.setUTCDate(monday.getUTCDate() + 2);
  return [iso(monday), iso(wed)];
}

// ---------------------------------------------------------------------------
// Shape — name, label, minimum, surface (Q1–Q5 PROPOSED, built to rec)
// ---------------------------------------------------------------------------

test("shape: name, label, measurement minimum, reveal surface are the proposed values", () => {
  assert.equal(CHECKIN_NAME, "The 2-Week Check-In");
  assert.equal(CHECKIN_LABEL, "On the Record");
  assert.equal(CHECKIN_MEASUREMENT_MINIMUM, 1);
  assert.equal(CHECKIN_REVEAL_SURFACE, "account");
  assert.equal(CHECKIN_WINDOW_DAYS, 14);
  assert.equal(CHECKIN_CYCLE_DAYS, 28);
});

test("cycles: the 4-week cycle splits into two 2-week windows from the anchor Monday", () => {
  assert.deepEqual(cycleOfDay(ANCHOR, "2026-11-02"), {
    cycleIndex: 0,
    cycleStart: "2026-11-02",
    window: 1,
  });
  assert.deepEqual(cycleOfDay(ANCHOR, "2026-11-15"), {
    cycleIndex: 0,
    cycleStart: "2026-11-02",
    window: 1,
  });
  assert.deepEqual(cycleOfDay(ANCHOR, "2026-11-16"), {
    cycleIndex: 0,
    cycleStart: "2026-11-02",
    window: 2,
  });
  assert.deepEqual(cycleOfDay(ANCHOR, "2026-11-30"), {
    cycleIndex: 1,
    cycleStart: "2026-11-30",
    window: 1,
  });
});

// ---------------------------------------------------------------------------
// Baseline gate — DECIDED: 2 days/week of training qualifies
// ---------------------------------------------------------------------------

test("baseline: 2 days/week qualifies — a check-in counts only in a week trained >= 2 days", () => {
  assert.equal(CHECKIN_BASELINE_DAYS_PER_WEEK, 2);
  const trained = trainedWeek("2026-11-04");
  const win = evaluateWindowCheckin(
    [w("2026-11-04")],
    [m("2026-11-04")],
    trained,
    ANCHOR,
    1
  );
  assert.equal(win.done, true);
  assert.equal(win.baselineMet, true);
});

test("baseline: 1 training day that week — the check-in is logged but does not count toward a pair", () => {
  const win = evaluateWindowCheckin(
    [w("2026-11-04")],
    [m("2026-11-04")],
    ["2026-11-02"],
    ANCHOR,
    1
  );
  assert.equal(win.hasWeight, true);
  assert.equal(win.hasMeasurement, true);
  assert.equal(win.baselineMet, false);
  assert.equal(win.done, false);
});

test("baseline: no training that week — the data stays, the check-in does not count", () => {
  const win = evaluateWindowCheckin([w("2026-11-04")], [m("2026-11-04")], [], ANCHOR, 1);
  assert.equal(win.done, false);
});

// ---------------------------------------------------------------------------
// What a check-in is — weight + at least one measurement, same window
// ---------------------------------------------------------------------------

test("check-in: weight alone is not a check-in — the measurement is the extra work", () => {
  const win = evaluateWindowCheckin(
    [w("2026-11-04")],
    [],
    trainedWeek("2026-11-04"),
    ANCHOR,
    1
  );
  assert.equal(win.hasWeight, true);
  assert.equal(win.hasMeasurement, false);
  assert.equal(win.done, false);
});

test("check-in: measurement alone is not a check-in — the weigh-in is the shared action", () => {
  const win = evaluateWindowCheckin(
    [],
    [m("2026-11-04")],
    trainedWeek("2026-11-04"),
    ANCHOR,
    1
  );
  assert.equal(win.hasWeight, false);
  assert.equal(win.done, false);
});

test("check-in: weight in window 1 and measurement in window 2 is not one check-in", () => {
  const win1 = evaluateWindowCheckin(
    [w("2026-11-04")],
    [],
    trainedWeek("2026-11-04"),
    ANCHOR,
    1
  );
  const win2 = evaluateWindowCheckin(
    [],
    [m("2026-11-18")],
    trainedWeek("2026-11-18"),
    ANCHOR,
    2
  );
  assert.equal(win1.done, false);
  assert.equal(win2.done, false);
});

test("check-in: extra logs in the same window are just data — one check-in per window", () => {
  const win = evaluateWindowCheckin(
    [w("2026-11-04"), w("2026-11-06"), w("2026-11-09")],
    [m("2026-11-04"), m("2026-11-11")],
    [...trainedWeek("2026-11-04"), ...trainedWeek("2026-11-11")],
    ANCHOR,
    1
  );
  assert.equal(win.done, true);
});

// ---------------------------------------------------------------------------
// Pair rule — per-cycle pairs (window 1 + window 2 of the same cycle)
// ---------------------------------------------------------------------------

test("pair rule: window 1 + window 2 of the same cycle completes a pair and earns the label", () => {
  const st = evaluateCheckin({
    weights: [w("2026-11-04", 182), w("2026-11-18", 180)],
    measurements: [m("2026-11-04", "waist", 36.5), m("2026-11-18", "waist", 36)],
    sessionDays: [...trainedWeek("2026-11-04"), ...trainedWeek("2026-11-18")],
    cycleAnchorMonday: ANCHOR,
    nowDay: "2026-11-29",
  });
  assert.equal(st.pairCount, 1);
  assert.equal(st.labelEarned, true);
  assert.equal(st.cycles[0].pairComplete, true);
});

test("pair rule: a missed window breaks the pair — no reward that cycle, nothing else lost", () => {
  const st = evaluateCheckin({
    weights: [w("2026-11-04", 182)],
    measurements: [m("2026-11-04", "waist", 36.5)],
    sessionDays: trainedWeek("2026-11-04"),
    cycleAnchorMonday: ANCHOR,
    nowDay: "2026-11-29",
  });
  assert.equal(st.pairCount, 0);
  assert.equal(st.labelEarned, false);
  assert.equal(st.cycles[0].window1.done, true);
  assert.equal(st.cycles[0].window2.done, false);
  assert.equal(st.cycles[0].pairComplete, false);
});

test("pair rule: pairs do NOT roll across cycles — window 2 of one cycle + window 1 of the next is no pair", () => {
  const st = evaluateCheckin({
    weights: [w("2026-11-18", 180), w("2026-12-02", 179)],
    measurements: [m("2026-11-18", "waist", 36), m("2026-12-02", "waist", 35.5)],
    sessionDays: [...trainedWeek("2026-11-18"), ...trainedWeek("2026-12-02")],
    cycleAnchorMonday: ANCHOR,
    nowDay: "2026-12-27",
  });
  assert.equal(st.cycles[0].window2.done, true);
  assert.equal(st.cycles[1].window1.done, true);
  assert.equal(st.pairCount, 0);
  assert.equal(st.labelEarned, false);
});

test("pair rule: two full cycles make two pairs — the program repeats", () => {
  const st = evaluateCheckin({
    weights: [w("2026-11-04"), w("2026-11-18"), w("2026-12-02"), w("2026-12-16")],
    measurements: [m("2026-11-04"), m("2026-11-18"), m("2026-12-02"), m("2026-12-16")],
    sessionDays: [
      ...trainedWeek("2026-11-04"),
      ...trainedWeek("2026-11-18"),
      ...trainedWeek("2026-12-02"),
      ...trainedWeek("2026-12-16"),
    ],
    cycleAnchorMonday: ANCHOR,
    nowDay: "2026-12-27",
  });
  assert.equal(st.pairCount, 2);
  assert.equal(st.labelEarned, true);
});

test("pair rule: joining mid-cycle — the remaining window counts, the pair completes next full cycle", () => {
  const st = evaluateCheckin({
    weights: [w("2026-11-18"), w("2026-12-02"), w("2026-12-16")],
    measurements: [m("2026-11-18"), m("2026-12-02"), m("2026-12-16")],
    sessionDays: [
      ...trainedWeek("2026-11-18"),
      ...trainedWeek("2026-12-02"),
      ...trainedWeek("2026-12-16"),
    ],
    cycleAnchorMonday: ANCHOR,
    nowDay: "2026-12-27",
    joinedDay: "2026-11-16", // joined in window 2 of cycle 0
  });
  assert.equal(st.cycles[0].pairable, false);
  assert.equal(st.cycles[0].pairComplete, false);
  assert.equal(st.cycles[1].pairable, true);
  assert.equal(st.cycles[1].pairComplete, true);
  assert.equal(st.pairCount, 1);
});

// ---------------------------------------------------------------------------
// One weigh-in serves both programs
// ---------------------------------------------------------------------------

test("one weigh-in serves both: a check-in-week weigh-in satisfies the weekly gate", () => {
  assert.equal(weighInDoneInWeek([w("2026-11-04")], "2026-11-02"), true);
  assert.equal(weighInDoneInWeek([w("2026-11-04")], "2026-11-09"), false);
  assert.equal(weighInDoneInWeek([], "2026-11-02"), false);
});

// ---------------------------------------------------------------------------
// Label survives lapse + reveal
// ---------------------------------------------------------------------------

test("label survives lapse: the label is computed from logs alone — no tier or lapse input", () => {
  // evaluateCheckin takes only logs + dates: there is no tier,
  // membership, or lapse argument that could take the label away.
  // A member who earned "On the Record", lapses, and returns still
  // holds it — the logs are still there. This pins the signature.
  assert.equal(evaluateCheckin.length, 1);
  const st = evaluateCheckin({
    weights: [w("2026-11-04", 182), w("2026-11-18", 180)],
    measurements: [m("2026-11-04", "waist", 36.5), m("2026-11-18", "waist", 36)],
    sessionDays: [...trainedWeek("2026-11-04"), ...trainedWeek("2026-11-18")],
    cycleAnchorMonday: ANCHOR,
    nowDay: "2026-11-29",
  });
  assert.equal(st.labelEarned, true);
  assert.equal(st.labelEarnedDate, "2026-11-18");
});

test("reveal: at the pair, the member sees their own before/after numbers", () => {
  const st = evaluateCheckin({
    weights: [w("2026-11-04", 182), w("2026-11-18", 180)],
    measurements: [m("2026-11-04", "waist", 36.5), m("2026-11-18", "waist", 36)],
    sessionDays: [...trainedWeek("2026-11-04"), ...trainedWeek("2026-11-18")],
    cycleAnchorMonday: ANCHOR,
    nowDay: "2026-11-29",
  });
  const reveal = st.latestReveal!;
  assert.equal(reveal.weightChangeLb, -2);
  assert.deepEqual(
    reveal.measurementChanges.map((c) => [c.measurement, c.change]),
    [["waist", -0.5]]
  );
  assert.ok(reveal.lines[0].includes("weight -2 lb"));
  assert.ok(reveal.lines.some((l) => l.includes("1 check-in pair done")));
});

test("reveal: no pair, no reveal — and the account line says what is missing", () => {
  const st = evaluateCheckin({
    weights: [w("2026-11-04", 182)],
    measurements: [m("2026-11-04", "waist", 36.5)],
    sessionDays: trainedWeek("2026-11-04"),
    cycleAnchorMonday: ANCHOR,
    nowDay: "2026-11-05",
  });
  assert.equal(st.latestReveal, null);
  assert.ok(st.accountLine.includes("1 of 2 check-ins done"));
});

test("account line: weigh-in done but no measurement yet — one line, not two programs", () => {
  const st = evaluateCheckin({
    weights: [w("2026-11-04", 182)],
    measurements: [],
    sessionDays: trainedWeek("2026-11-04"),
    cycleAnchorMonday: ANCHOR,
    nowDay: "2026-11-05",
  });
  assert.ok(st.accountLine.includes("add a measurement to finish your check-in"));
});

test("account line: after the pair, the next check-in due date is named", () => {
  const st = evaluateCheckin({
    weights: [w("2026-11-04", 182), w("2026-11-18", 180)],
    measurements: [m("2026-11-04", "waist", 36.5), m("2026-11-18", "waist", 36)],
    sessionDays: [...trainedWeek("2026-11-04"), ...trainedWeek("2026-11-18")],
    cycleAnchorMonday: ANCHOR,
    nowDay: "2026-11-29",
  });
  assert.ok(st.accountLine.includes("Pair done"));
  assert.ok(st.accountLine.includes("2026-11-30"));
  assert.equal(st.nextCheckinDueDay, "2026-11-30");
});

test("account line: the current week's weigh-in status is shown (M5 fallback)", () => {
  const st = evaluateCheckin({
    weights: [],
    measurements: [],
    sessionDays: [],
    cycleAnchorMonday: ANCHOR,
    nowDay: "2026-11-04",
  });
  assert.ok(st.accountLine.includes("Weigh-in still needed this week"));
});
