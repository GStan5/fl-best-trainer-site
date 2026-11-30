// Tests for lib/tenure.ts — "Train 12, Get 4 Free" tenure upgrades.
// Node's built-in runner, no new dependency:
//   node --test lib/tenure.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ANNUAL_WELCOME_LINE,
  CANCELLATION_PAGE_LINE,
  DOUBLE_WEEK_LINE,
  DOUBLE_WEEKS_PER_YEAR_MAX,
  EARNING_LABEL,
  FIRST_MONTH_COUNTER_NOTE,
  FORM_CHECK_CAP_PER_WEEK,
  FREE_MONTH_EARNER_LABEL,
  FREE_WEEKS_PER_EARN,
  FREE_WRITTEN_FIX_CAP_PER_WEEK,
  GUIDE_PDF_LINE,
  MARKETING_LINE,
  MAX_EARNS_PER_YEAR,
  MAX_FREE_WEEKS_PER_YEAR,
  PERFECT_MONTH_BADGE,
  PROGRAM_NAME,
  REFERRAL_ASK_LINE,
  SIX_CYCLE_LINE,
  STARTER_BONUS_BLOCK_ID,
  TENURE_BONUS_BLOCK_ID,
  TENURE_LADDER,
  TENURE_METRIC_THRESHOLDS,
  WEEKS_PER_EARN,
  annualFreeWeeks,
  bankWeekIncrement,
  buildEarnEmail,
  canDeclareDoubleWeek,
  cohortLine,
  counterLine,
  earnDatesLine,
  earnedRungs,
  flagshipPurchaseConfirmationLine,
  flagshipPurchaseMomentLine,
  freeWeeksEarned,
  grantBonusBlock,
  hasPerfectMonth,
  headline,
  labelSurvivesLapse,
  nextRung,
  nextRungLine,
  owedRungs,
  plainWordsRules,
  sessionDayFromTimestamp,
  shareLine,
  shareLineWithReferral,
  starterCompletionMilestone,
  thresholdsReady,
  twelveCycleLine,
  weeksToNextEarn,
  weeksTowardNextEarn,
} from "./tenure.ts";

// --- Ladder (U1): every rung ----------------------------------------------

test("ladder has the decided 6-week cadence: rungs at 6/12/18/24/30/36/42/48", () => {
  assert.deepEqual(
    TENURE_LADDER.map((r) => r.weeks),
    [6, 12, 18, 24, 30, 36, 42, 48],
  );
});

test("6-week rung: Earning label + bonus workout block, shipped", () => {
  const rung = TENURE_LADDER.find((r) => r.weeks === 6)!;
  assert.equal(rung.shipped, true);
  assert.match(rung.reward!, /Earning/);
  assert.match(rung.reward!, /bonus workout block/);
});

test("12-week rung: 4 free weeks + 1 free Written Fix, shipped", () => {
  const rung = TENURE_LADDER.find((r) => r.weeks === 12)!;
  assert.equal(rung.shipped, true);
  assert.equal(rung.reward, "4 free weeks of membership + 1 free Written Fix");
});

test("24-week rung: 4 free weeks + label upgrade, shipped", () => {
  const rung = TENURE_LADDER.find((r) => r.weeks === 24)!;
  assert.equal(rung.shipped, true);
  assert.match(rung.reward!, /4 free weeks/);
  assert.match(rung.reward!, /label upgrade/);
});

test("36-week rung: 4 free weeks, shipped", () => {
  const rung = TENURE_LADDER.find((r) => r.weeks === 36)!;
  assert.equal(rung.shipped, true);
  assert.equal(rung.reward, "4 free weeks of membership");
});

test("18/30/42-week rungs are OWED: no reward named, not shipped", () => {
  for (const weeks of [18, 30, 42]) {
    const rung = TENURE_LADDER.find((r) => r.weeks === weeks)!;
    assert.equal(rung.reward, null);
    assert.equal(rung.shipped, false);
  }
  assert.deepEqual(
    owedRungs().map((r) => r.weeks),
    [18, 30, 42, 48],
  );
});

test("48-week rung does not ship: lifetime bonus (CA6) undefined", () => {
  const rung = TENURE_LADDER.find((r) => r.weeks === 48)!;
  assert.equal(rung.reward, null);
  assert.equal(rung.shipped, false);
});

test("nextRung walks the ladder one rung at a time", () => {
  assert.equal(nextRung(0)!.weeks, 6);
  assert.equal(nextRung(6)!.weeks, 12);
  assert.equal(nextRung(11)!.weeks, 12);
  assert.equal(nextRung(12)!.weeks, 18);
  assert.equal(nextRung(47)!.weeks, 48);
  assert.equal(nextRung(48), null);
  assert.equal(nextRung(60), null);
});

test("earnedRungs returns only shipped rungs reached", () => {
  assert.deepEqual(earnedRungs(5).map((r) => r.weeks), []);
  assert.deepEqual(earnedRungs(6).map((r) => r.weeks), [6]);
  assert.deepEqual(earnedRungs(12).map((r) => r.weeks), [6, 12]);
  // 18 is reached at 18 banked weeks but OWED, so never "earned"
  assert.deepEqual(earnedRungs(18).map((r) => r.weeks), [6, 12]);
  assert.deepEqual(earnedRungs(36).map((r) => r.weeks), [6, 12, 24, 36]);
  assert.deepEqual(earnedRungs(48).map((r) => r.weeks), [6, 12, 24, 36]);
});

test("free weeks: 4 per 12 complete weeks, repeating", () => {
  assert.equal(freeWeeksEarned(0), 0);
  assert.equal(freeWeeksEarned(11), 0);
  assert.equal(freeWeeksEarned(12), 4);
  assert.equal(freeWeeksEarned(23), 4);
  assert.equal(freeWeeksEarned(24), 8);
  assert.equal(freeWeeksEarned(48), 16);
  assert.equal(FREE_WEEKS_PER_EARN, 4);
  assert.equal(WEEKS_PER_EARN, 12);
});

test("annual cap: max 4 earns / 16 free weeks per year", () => {
  assert.equal(MAX_EARNS_PER_YEAR, 4);
  assert.equal(MAX_FREE_WEEKS_PER_YEAR, 16);
  assert.equal(annualFreeWeeks(0), 0);
  assert.equal(annualFreeWeeks(4), 16);
  assert.equal(annualFreeWeeks(5), 16);
  assert.equal(annualFreeWeeks(10), 16);
});

test("counter resets to 0/12 after an earn (m1)", () => {
  assert.equal(weeksTowardNextEarn(0), 0);
  assert.equal(weeksTowardNextEarn(8), 8);
  assert.equal(weeksTowardNextEarn(12), 0);
  assert.equal(weeksTowardNextEarn(24), 0);
  assert.equal(weeksTowardNextEarn(13), 1);
  assert.equal(weeksToNextEarn(0), 12);
  assert.equal(weeksToNextEarn(8), 4);
  assert.equal(weeksToNextEarn(12), 12);
});

test("counter line uses the design §3.2 format", () => {
  assert.equal(
    counterLine(8),
    "Train 12, Get 4 Free — 8 of 12 weeks done. 4 more weeks to your free month.",
  );
  assert.equal(
    counterLine(7),
    "Train 12, Get 4 Free — 7 of 12 weeks done. 5 more weeks to your free month.",
  );
  assert.equal(
    counterLine(12),
    "Train 12, Get 4 Free — 0 of 12 weeks done. 12 more weeks to your free month.",
  );
});

test("next-rung line names the next rung (U7/n-m6)", () => {
  assert.equal(nextRungLine(0), "6 more weeks to your bonus block.");
  assert.equal(nextRungLine(4), "2 more weeks to your bonus block.");
  assert.equal(nextRungLine(6), "6 more weeks to your free month.");
  assert.equal(nextRungLine(12), "6 more weeks to week 18 — reward to be named.");
  assert.equal(nextRungLine(20), "4 more weeks to your free month.");
  assert.equal(nextRungLine(48), "12 more weeks to your next free month.");
});

// --- Bonus block grant (U1): unlock/grant only, no invented content ------

test("bonus block grants once, at 6 weeks, with no content invented", () => {
  const early = grantBonusBlock(5, false);
  assert.equal(early.granted, false);
  const grant = grantBonusBlock(6, false);
  assert.equal(grant.granted, true);
  assert.equal(grant.blockId, TENURE_BONUS_BLOCK_ID);
  assert.equal(grant.contentDecided, false);
  assert.equal(grant.blockName, null);
  // Already granted: never grants twice
  assert.equal(grantBonusBlock(12, true).granted, false);
  assert.equal(grantBonusBlock(48, true).granted, false);
});

// --- Labels (AQ6 DECIDED) -------------------------------------------------

test("labels: Earning at 6 weeks; Free Month Earner survives lapse", () => {
  assert.equal(EARNING_LABEL, "Earning");
  assert.equal(FREE_MONTH_EARNER_LABEL, "Free Month Earner");
  assert.equal(labelSurvivesLapse("Free Month Earner"), true);
  assert.equal(labelSurvivesLapse("Earning"), false);
});

// --- Double Week (C2): cap enforced ----------------------------------------

test("Double Week cap is 4/year", () => {
  assert.equal(DOUBLE_WEEKS_PER_YEAR_MAX, 4);
  assert.equal(canDeclareDoubleWeek(0), true);
  assert.equal(canDeclareDoubleWeek(3), true);
  assert.equal(canDeclareDoubleWeek(4), false);
  assert.equal(canDeclareDoubleWeek(5), false);
});

test("one complete week counts twice only when announced and inside the cap", () => {
  const base = { doubleWeeksUsedThisYear: 0 };
  assert.equal(bankWeekIncrement({ ...base, isDoubleWeek: false, announced: true }), 1);
  assert.equal(bankWeekIncrement({ ...base, isDoubleWeek: true, announced: true }), 2);
  // Unannounced: banks as a normal week
  assert.equal(bankWeekIncrement({ ...base, isDoubleWeek: true, announced: false }), 1);
  // At the cap: banks 1, never silently exceeds it
  assert.equal(
    bankWeekIncrement({ isDoubleWeek: true, announced: true, doubleWeeksUsedThisYear: 4 }),
    1,
  );
  assert.equal(
    bankWeekIncrement({ isDoubleWeek: true, announced: true, doubleWeeksUsedThisYear: 3 }),
    2,
  );
});

test("Double Week counter line is exact", () => {
  assert.equal(DOUBLE_WEEK_LINE, "Double Week — this week counts twice.");
});

// --- Cohort line (C1): >= 10 gate ------------------------------------------

test("cohort line renders only when the real group is >= 10", () => {
  assert.equal(cohortLine({ groupSize: 9, trainedThriceThisWeek: 9 }), null);
  assert.equal(cohortLine({ groupSize: 0, trainedThriceThisWeek: 0 }), null);
  assert.equal(
    cohortLine({ groupSize: 10, trainedThriceThisWeek: 10 }),
    "10 members trained 3 times this week.",
  );
  assert.equal(
    cohortLine({ groupSize: 5000, trainedThriceThisWeek: 2431 }),
    "2,431 members trained 3 times this week.",
  );
});

// --- Share line + referral (C3) and referral ask (C6) ----------------------

test("share line is the member's own win, in their own words", () => {
  assert.equal(
    shareLine(12),
    "I trained 12 weeks and earned a free month — Independent for Life.",
  );
  assert.equal(
    shareLine(24),
    "I trained 24 weeks and earned a free month — Independent for Life.",
  );
});

test("share line ships without the referral link until B3 ships", () => {
  const without = shareLineWithReferral(12, null);
  assert.equal(without.referralUrl, null);
  assert.match(without.line, /I trained 12 weeks/);
  const withLink = shareLineWithReferral(12, "https://example.com/r/abc");
  assert.equal(withLink.referralUrl, "https://example.com/r/abc");
});

test("referral ask is the exact approved PP email 3 P.P.S. copy", () => {
  assert.equal(
    REFERRAL_ASK_LINE,
    "Know someone over 50 who could use this? Send them the free guide.",
  );
});

// --- Perfect-month badge (C5): display-only --------------------------------

test("perfect month: 4 complete weeks in a calendar month", () => {
  const mondays = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"];
  assert.equal(hasPerfectMonth(mondays, 2026, 11), true);
  assert.equal(hasPerfectMonth(mondays.slice(0, 3), 2026, 11), false);
  // Weeks from another month do not count toward this one
  assert.equal(hasPerfectMonth(["2026-10-26", ...mondays.slice(0, 3)], 2026, 11), false);
  // A 5-Monday month still earns it
  assert.equal(
    hasPerfectMonth([...mondays, "2026-11-30"], 2026, 11),
    true,
  );
  assert.equal(hasPerfectMonth([], 2026, 11), false);
  assert.equal(PERFECT_MONTH_BADGE, "Perfect Month");
});

// --- Copy fixes U8–U19 ------------------------------------------------------

test("U8 headline qualifier: qualified everywhere except /monthly", () => {
  assert.equal(headline("monthly"), MARKETING_LINE);
  assert.equal(headline("monthly"), "Work out 12 weeks, get 4 weeks free.");
  assert.equal(
    headline("elsewhere"),
    "Top tier: work out 12 weeks, get 4 weeks free (the Flagship program).",
  );
  assert.equal(PROGRAM_NAME, "Train 12, Get 4 Free");
});

test("U10 Flagship purchase moment shows banked weeks, top tier only", () => {
  assert.equal(
    flagshipPurchaseMomentLine(7, true),
    "Your 7 banked weeks now count toward your free month.",
  );
  assert.equal(
    flagshipPurchaseMomentLine(4, true),
    "Your 4 banked weeks now count toward your free month.",
  );
  // Not top tier: the Flagship alone does not make a buyer top tier
  assert.equal(flagshipPurchaseMomentLine(7, false), null);
  assert.equal(flagshipPurchaseConfirmationLine(true), "Your training now earns free months.");
  assert.equal(flagshipPurchaseConfirmationLine(false), null);
});

test("U11 first-month note: Starter weeks count from day one", () => {
  assert.match(FIRST_MONTH_COUNTER_NOTE, /Starter weeks count toward your free month/);
  assert.match(FIRST_MONTH_COUNTER_NOTE, /banks 4 of 12 weeks/);
});

test("U12 6-cycle line is shown; 12-cycle half is withheld until CA6 is defined", () => {
  assert.equal(
    SIX_CYCLE_LINE,
    "At 6 cycles: a free Written Fix and a discount step.",
  );
  assert.equal(twelveCycleLine(), null);
});

test("U13 annual welcome line states the +28-day extension", () => {
  assert.equal(ANNUAL_WELCOME_LINE, "Your free weeks extend your paid-through date.");
});

test("U14 land-vs-start: every mention states the dates", () => {
  assert.equal(
    earnDatesLine("2026-12-01", "2026-12-29"),
    "Your next charge moved from 2026-12-01 to 2026-12-29.",
  );
});

test("U15 plain-words rules cover the deal, the count, the gate, the repeat, the lapse", () => {
  const rules = plainWordsRules();
  assert.match(rules, /Train 12, Get 4 Free/);
  assert.match(rules, /every set with its reps and weight/);
  assert.match(rules, /weigh in once a week/);
  assert.match(rules, /top-tier members who own the Flagship/);
  assert.match(rules, /repeats every 12 weeks, forever/);
  assert.match(rules, /no forms, no claiming/);
  assert.match(rules, /Free Month Earner label stays too/);
});

test("U16 cancellation line states the label survives lapse (AQ6 DECIDED)", () => {
  assert.equal(
    CANCELLATION_PAGE_LINE,
    "Your training weeks toward your free month stay on your account, and your Free Month Earner label stays too. Your founding price, your tenure streak, and your earned discounts do not.",
  );
});

test("U17 guide PDF line points to the app", () => {
  assert.equal(
    GUIDE_PDF_LINE,
    "Log your sessions in the app — your weeks count toward a free month.",
  );
});

test("U18 thresholds exist as named slots with no invented numbers", () => {
  assert.equal(TENURE_METRIC_THRESHOLDS.length, 9);
  for (const m of TENURE_METRIC_THRESHOLDS) {
    assert.equal(m.threshold, null);
    assert.equal(m.setAt, "first monthly review after the first earn data exists");
  }
  assert.equal(thresholdsReady(), false);
});

test("U19 cleanups: session counts on the day it started; caps are the form-check caps", () => {
  assert.equal(sessionDayFromTimestamp("2026-11-30T23:30:00.000Z"), "2026-11-30");
  assert.equal(sessionDayFromTimestamp("2026-12-01T01:15:00.000Z"), "2026-12-01");
  assert.equal(FORM_CHECK_CAP_PER_WEEK, 5);
  assert.equal(FREE_WRITTEN_FIX_CAP_PER_WEEK, 2);
});

// --- C7 Starter-completion milestone (G18) ----------------------------------

test("Starter milestone fires at the 18th full session, label unnamed, never a free month", () => {
  const early = starterCompletionMilestone(17, false);
  assert.equal(early.earned, false);
  const grant = starterCompletionMilestone(18, false);
  assert.equal(grant.earned, true);
  assert.equal(grant.labelName, null); // Gavin names it
  assert.equal(grant.blockId, STARTER_BONUS_BLOCK_ID);
  assert.equal(grant.blockContentDecided, false);
  assert.notEqual(grant.blockId, TENURE_BONUS_BLOCK_ID);
  assert.equal(starterCompletionMilestone(18, true).earned, false);
});

// --- Earn email (U7 + C3 + C6 + U14, composed) ------------------------------

test("earn email names the next rung, states the dates, shares, and asks once", () => {
  const email = buildEarnEmail({
    completeWeeks: 12,
    oldChargeDate: "2026-12-01",
    newChargeDate: "2026-12-29",
    referralUrl: null,
  });
  assert.equal(email.subject, "You trained 12 weeks. Your next 4 weeks are free.");
  assert.equal(email.lines[0], "You trained 12 weeks. Your next 4 weeks are free.");
  assert.equal(email.lines[1], "Your next charge moved from 2026-12-01 to 2026-12-29.");
  assert.equal(email.lines[2], "6 more weeks to week 18 — reward to be named.");
  assert.equal(
    email.lines[3],
    "I trained 12 weeks and earned a free month — Independent for Life.",
  );
  assert.equal(
    email.lines[email.lines.length - 1],
    "Know someone over 50 who could use this? Send them the free guide.",
  );
  // No referral link until B3 ships
  assert.ok(!email.lines.includes("https://example.com/r/abc"));
});

test("earn email carries the referral link when B3 has shipped it", () => {
  const email = buildEarnEmail({
    completeWeeks: 12,
    oldChargeDate: "2026-12-01",
    newChargeDate: "2026-12-29",
    referralUrl: "https://example.com/r/abc",
  });
  assert.ok(email.lines.includes("https://example.com/r/abc"));
});

test("earn email at 6 weeks names the free month as the next rung", () => {
  const email = buildEarnEmail({
    completeWeeks: 6,
    oldChargeDate: "2026-12-01",
    newChargeDate: "2026-12-29",
    referralUrl: null,
  });
  assert.equal(email.lines[2], "6 more weeks to your free month.");
});
