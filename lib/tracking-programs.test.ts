// Tests for lib/tracking-programs.ts — the tracking programs family
// (implementation plan Part 2 row 29).
// Node's built-in runner, no new dependency:
//   npm test   (package.json: node --test lib/tracking-programs.test.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BALANCE_VELLAS_SECONDS,
  CARRY_HOLD_IMPROVEMENT_SECONDS,
  FAMILY_BASELINE_DAYS_PER_WEEK,
  GRIP_MCID_KG,
  SIDE_PLAN_PRODUCT_BY_PROGRAM,
  TRACKING_PROGRAMS,
  balanceNormMean,
  canJoinTrackingProgram,
  carryHoldImproved,
  deadHangBand,
  evaluateGrip,
  gripBelowCutoff,
  gripCutoffKg,
  gripNormBand,
  improvedOverBaseline,
  isTestDueWeek,
  meetsFamilyBaseline,
  nextTestDueDay,
  ownsSidePlan,
  sidePlanPurchaseTerms,
  sitAndReachNormBand,
  sixMinuteWalkNormMean,
  stepTestNormBand,
  trackingLabels,
  trackingProgramDef,
  trackingProgramLockedLine,
  trackingReveal,
  yourTestsView,
  type TestLogRow,
} from "./tracking-programs.ts";

function log(over: Partial<TestLogRow> & { program?: TestLogRow["program"] }): TestLogRow {
  return {
    id: 1,
    email: "member@example.com",
    program: "grip",
    test: "dynamometer",
    measure: "right",
    value: 30,
    unit: "kg",
    method: null,
    tested_at: "2026-11-02T09:00:00.000Z",
    note: null,
    created_at: "2026-11-02T09:00:00.000Z",
    ...over,
  };
}

// ---------------------------------------------------------------------------
// Canonical defs
// ---------------------------------------------------------------------------

test("defs: four programs, slugs grip/balance/walking/flexibility, each with test + protocol + unit + norms", () => {
  assert.deepEqual(
    TRACKING_PROGRAMS.map((d) => d.slug),
    ["grip", "balance", "walking", "flexibility"]
  );
  for (const def of TRACKING_PROGRAMS) {
    assert.ok(def.name.length > 0, def.slug);
    assert.ok(def.test.length > 0, def.slug);
    assert.ok(def.protocol.length > 0, def.slug);
    assert.ok(def.unit.length > 0, def.slug);
    assert.ok(def.cadenceWeeks > 0, def.slug);
    assert.ok(def.routineLine.length > 0, def.slug);
    // Forever-routine framing: no def implies the program ends.
    assert.ok(!/8 weeks.*(end|done|finish)/i.test(def.routineLine), def.slug);
    assert.ok(!/ends after/i.test(def.routineLine), def.slug);
  }
});

test("defs: launch order — grip built, balance/walking/flexibility data-only", () => {
  assert.equal(trackingProgramDef("grip").launchStatus, "built");
  assert.equal(trackingProgramDef("balance").launchStatus, "data-only");
  assert.equal(trackingProgramDef("walking").launchStatus, "data-only");
  assert.equal(trackingProgramDef("flexibility").launchStatus, "data-only");
});

test("defs: grip cadence 4 weeks, balance 2 weeks, walking 4, flexibility 4", () => {
  assert.equal(trackingProgramDef("grip").cadenceWeeks, 4);
  assert.equal(trackingProgramDef("balance").cadenceWeeks, 2);
  assert.equal(trackingProgramDef("walking").cadenceWeeks, 4);
  assert.equal(trackingProgramDef("flexibility").cadenceWeeks, 4);
});

// ---------------------------------------------------------------------------
// Grip test logic — norms, cut-offs, fallback
// ---------------------------------------------------------------------------

test("grip norms: Bohannon bands — men 60–69 right 33–43 kg, women 60–69 right 21–27 kg", () => {
  assert.deepEqual(gripNormBand("men", "60–69", "right"), { low: 33, high: 43, unit: "kg" });
  assert.deepEqual(gripNormBand("women", "60–69", "right"), { low: 21, high: 27, unit: "kg" });
});

test("grip norms: no band is invented for an age the sources do not cover", () => {
  assert.equal(gripNormBand("men", "70–79", "right"), null);
  assert.equal(gripNormBand("women", "50–59", "right"), null);
  // Left-hand numbers are logged and trended, never judged against the right-hand band.
  assert.equal(gripNormBand("men", "60–69", "left"), null);
});

test("grip cut-offs: EWGSOP2 — below 27 kg men / 16 kg women is low strength", () => {
  assert.equal(gripCutoffKg("men"), 27);
  assert.equal(gripCutoffKg("women"), 16);
  assert.equal(gripBelowCutoff("men", 26.9), true);
  assert.equal(gripBelowCutoff("men", 27), false);
  assert.equal(gripBelowCutoff("women", 15.9), true);
  assert.equal(gripBelowCutoff("women", 16), false);
});

test("grip reveal: before/after + norm band, in-band line when the member reaches it", () => {
  const logs = [
    log({ id: 1, value: 29, tested_at: "2026-11-02T09:00:00.000Z" }),
    log({ id: 2, value: 34, tested_at: "2026-11-30T09:00:00.000Z" }),
  ];
  const ev = evaluateGrip(logs, { sex: "men", ageBand: "60–69" });
  assert.equal(ev.changeKg, 5);
  assert.equal(ev.inNormBand, true);
  assert.equal(ev.belowCutoff, false);
  assert.ok(ev.revealLines[0].includes("34 kg (was 29 kg)"));
  assert.ok(ev.revealLines.some((l) => l.includes("33–43 kg — you are in it now")));
  assert.ok(ev.revealLines.some((l) => l.includes("gained 5 kg")));
});

test("grip reveal: below the band, the line is a band + a doctor link, never a diagnosis", () => {
  const logs = [
    log({ id: 1, value: 24, tested_at: "2026-11-02T09:00:00.000Z" }),
    log({ id: 2, value: 25, tested_at: "2026-11-30T09:00:00.000Z" }),
  ];
  const ev = evaluateGrip(logs, { sex: "men", ageBand: "60–69" });
  assert.equal(ev.inNormBand, false);
  assert.equal(ev.belowCutoff, true);
  const joined = ev.revealLines.join(" ");
  assert.ok(joined.includes("talk to your doctor if you are concerned"));
  assert.ok(!/sarcopenia/i.test(joined));
  assert.ok(!/diagnos/i.test(joined));
});

test("grip improvement label: needs the MCID — +5 kg earns it, +4 kg does not", () => {
  assert.equal(GRIP_MCID_KG, 5.0);
  const plus5 = [
    log({ id: 1, value: 29, tested_at: "2026-11-02T09:00:00.000Z" }),
    log({ id: 2, value: 34, tested_at: "2026-11-30T09:00:00.000Z" }),
  ];
  assert.equal(evaluateGrip(plus5, { sex: "men", ageBand: "60–69" }).improvementLabelEarned, true);
  const plus4 = [
    log({ id: 1, value: 29, tested_at: "2026-11-02T09:00:00.000Z" }),
    log({ id: 2, value: 33, tested_at: "2026-11-30T09:00:00.000Z" }),
  ];
  assert.equal(evaluateGrip(plus4, { sex: "men", ageBand: "60–69" }).improvementLabelEarned, false);
});

test("grip fallback: carry-hold improvement — heavier pair same time, or same pair +30 s", () => {
  assert.equal(CARRY_HOLD_IMPROVEMENT_SECONDS, 30);
  assert.equal(
    carryHoldImproved({ weightLb: 25, holdSeconds: 60 }, { weightLb: 30, holdSeconds: 60 }),
    true
  );
  assert.equal(
    carryHoldImproved({ weightLb: 25, holdSeconds: 60 }, { weightLb: 25, holdSeconds: 90 }),
    true
  );
  assert.equal(
    carryHoldImproved({ weightLb: 25, holdSeconds: 60 }, { weightLb: 25, holdSeconds: 89 }),
    false
  );
  assert.equal(
    carryHoldImproved({ weightLb: 25, holdSeconds: 60 }, { weightLb: 20, holdSeconds: 120 }),
    false
  );
});

test("grip fallback: carry-hold logs evaluate without a norm band or a cut-off", () => {
  const logs = [
    log({ id: 1, test: "carry-hold", measure: null, value: 60, unit: "seconds", method: "pair_lb:25", tested_at: "2026-11-02T09:00:00.000Z" }),
    log({ id: 2, test: "carry-hold", measure: null, value: 95, unit: "seconds", method: "pair_lb:25", tested_at: "2026-11-30T09:00:00.000Z" }),
  ];
  const ev = evaluateGrip(logs, { sex: "men", ageBand: "60–69" });
  assert.equal(ev.method, "carry-hold");
  assert.equal(ev.normBand, null);
  assert.equal(ev.belowCutoff, null);
  assert.equal(ev.improvementLabelEarned, true);
  assert.ok(ev.revealLines[0].includes("25 lb for 95 seconds (was 25 lb for 60 seconds)"));
});

test("grip alternative: dead-hang trainer ranges — men 0–30/30–60/60+, women 0–20/20–40/40+", () => {
  assert.equal(deadHangBand("men", 25), "beginner");
  assert.equal(deadHangBand("men", 45), "intermediate");
  assert.equal(deadHangBand("men", 70), "advanced");
  assert.equal(deadHangBand("women", 15), "beginner");
  assert.equal(deadHangBand("women", 30), "intermediate");
  assert.equal(deadHangBand("women", 45), "advanced");
});

// ---------------------------------------------------------------------------
// Data-only programs — norms from the design doc
// ---------------------------------------------------------------------------

test("balance norms: Springer 2007 means — 60–69: 32.1 s, 70–79: 21.5 s, 80–99: 9.4 s", () => {
  assert.equal(balanceNormMean("60–69"), 32.1);
  assert.equal(balanceNormMean("70–79"), 21.5);
  assert.equal(balanceNormMean("80–99"), 9.4);
  assert.equal(balanceNormMean("50–59"), null);
});

test("balance safety: the Vellas <5 s finding is a number in the def, and the def carries the counter safety line", () => {
  assert.equal(BALANCE_VELLAS_SECONDS, 5);
  const def = trackingProgramDef("balance");
  assert.ok(def.safetyLines.some((l) => l.includes("counter you can grab")));
  assert.ok(def.safetyLines.some((l) => l.includes("Stop if you feel dizzy")));
});

test("walking norms: Rikli & Jones step bands (60–64) and Bohannon 6MWT means (60–69)", () => {
  assert.deepEqual(stepTestNormBand("men", "60–64"), { low: 87, high: 115, unit: "steps" });
  assert.deepEqual(stepTestNormBand("women", "60–64"), { low: 75, high: 107, unit: "steps" });
  assert.equal(sixMinuteWalkNormMean("men", "60–69"), 560);
  assert.equal(sixMinuteWalkNormMean("women", "60–69"), 505);
  assert.equal(stepTestNormBand("men", "70–74"), null);
});

test("walking improvement: better than baseline — no MCID is claimed for the step test", () => {
  assert.equal(improvedOverBaseline(84, 96), true);
  assert.equal(improvedOverBaseline(96, 96), false);
  assert.equal(improvedOverBaseline(null, 96), false);
});

test("flexibility norms: sit-and-reach bands 70–74 — men −3.5 to +2.5 in, women −1.0 to +4.0 in", () => {
  assert.deepEqual(sitAndReachNormBand("men", "70–74"), { low: -3.5, high: 2.5, unit: "in" });
  assert.deepEqual(sitAndReachNormBand("women", "70–74"), { low: -1.0, high: 4.0, unit: "in" });
  assert.equal(sitAndReachNormBand("men", "60–69"), null);
});

test("flexibility safety: the osteoporosis contraindication is screened in the copy", () => {
  const def = trackingProgramDef("flexibility");
  assert.ok(
    def.safetyLines.some((l) => l.includes("severe osteoporosis")),
    "contraindication must be in the copy"
  );
});

// ---------------------------------------------------------------------------
// Access — DECIDED (G30, shape (a))
// ---------------------------------------------------------------------------

test("access: join gate checks ownership of the matching side plan", () => {
  assert.equal(canJoinTrackingProgram(["side-plan-grip"], "grip"), true);
  assert.equal(canJoinTrackingProgram(["side-plan-grip"], "balance"), false);
  assert.equal(canJoinTrackingProgram([], "grip"), false);
  assert.equal(ownsSidePlan(["side-plan-balance", "side-plan-walking"], "walking"), true);
  assert.deepEqual(SIDE_PLAN_PRODUCT_BY_PROGRAM, {
    grip: "side-plan-grip",
    balance: "side-plan-balance",
    walking: "side-plan-walking",
    flexibility: "side-plan-flexibility",
  });
});

test("access: a member who cannot join sees the program + the plan it comes with, never a blank", () => {
  const line = trackingProgramLockedLine("grip");
  assert.ok(line.includes("Grip Plan"));
  assert.ok(line.includes("buy the plan"));
});

test("access: side-plan terms per tier — top $149 + money-back, core $249 no money-back", () => {
  const top = sidePlanPurchaseTerms("top");
  assert.equal(top.planPrice, 149);
  assert.equal(top.completionMoneyBack, true);
  assert.equal(top.guaranteeRefund, true);
  assert.equal(top.finishAwardWrittenFix, true);
  const core = sidePlanPurchaseTerms("core");
  assert.equal(core.planPrice, 249);
  assert.equal(core.completionMoneyBack, false);
  assert.equal(core.guaranteeRefund, true);
  assert.equal(core.finishAwardWrittenFix, true);
});

test("access: free member — subscribe-today is plan FREE + $49 first month, $49 not refunded; outright is $249", () => {
  const sub = sidePlanPurchaseTerms("free", "subscribe-today");
  assert.equal(sub.planPrice, 0);
  assert.equal(sub.firstMonthPrice, 49);
  assert.equal(sub.completionMoneyBack, false);
  assert.equal(sub.guaranteeRefund, true);
  const outright = sidePlanPurchaseTerms("free", "outright");
  assert.equal(outright.planPrice, 249);
  assert.equal(outright.firstMonthPrice, null);
  assert.equal(outright.completionMoneyBack, false);
});

// ---------------------------------------------------------------------------
// Family baseline (Q2 — OPEN, built to Grim's recommendation: 2 days/week)
// ---------------------------------------------------------------------------

test("family baseline: 2 logged training days in the week qualifies, 1 does not", () => {
  assert.equal(FAMILY_BASELINE_DAYS_PER_WEEK, 2);
  // Week of Mon 2026-11-02: sessions Mon + Wed.
  assert.equal(meetsFamilyBaseline(["2026-11-02", "2026-11-04"], "2026-11-04"), true);
  assert.equal(meetsFamilyBaseline(["2026-11-02"], "2026-11-04"), false);
  // Same-day duplicates do not count as two days.
  assert.equal(meetsFamilyBaseline(["2026-11-02", "2026-11-02"], "2026-11-02"), false);
  // Sessions in a different week do not count toward this week.
  assert.equal(meetsFamilyBaseline(["2026-10-26", "2026-10-28"], "2026-11-04"), false);
});

// ---------------------------------------------------------------------------
// Labels — computed from logs, survive lapse
// ---------------------------------------------------------------------------

test("labels: first test earns the first label, +5 kg earns the improvement label", () => {
  const logs = [
    log({ id: 1, value: 29, tested_at: "2026-11-02T09:00:00.000Z" }),
    log({ id: 2, value: 34, tested_at: "2026-11-30T09:00:00.000Z" }),
  ];
  const labels = trackingLabels(logs);
  assert.deepEqual(
    labels.map((l) => l.label),
    ["Strong Grip", "Stronger Grip"]
  );
  assert.equal(labels[0].kind, "first");
  assert.equal(labels[1].kind, "improvement");
});

test("labels: no improvement, no second label — the act label still stands", () => {
  const logs = [
    log({ id: 1, value: 29, tested_at: "2026-11-02T09:00:00.000Z" }),
    log({ id: 2, value: 30, tested_at: "2026-11-30T09:00:00.000Z" }),
  ];
  assert.deepEqual(
    trackingLabels(logs).map((l) => l.label),
    ["Strong Grip"]
  );
});

test("labels: computed from logs alone — no tier input, so a lapsed member keeps them", () => {
  // trackingLabels takes only logs: there is no tier, membership, or
  // lapse argument that could take a label away. A member who earned
  // "Strong Grip", lapses, and returns still holds it — the logs are
  // still there. This test pins the signature: one argument, logs only.
  assert.equal(trackingLabels.length, 1);
  const logs = [log({ id: 1, value: 29, tested_at: "2026-11-02T09:00:00.000Z" })];
  assert.deepEqual(
    trackingLabels(logs).map((l) => l.label),
    ["Strong Grip"]
  );
});

test("labels: balance improvement is judged on the weaker leg", () => {
  const logs = [
    log({ id: 1, program: "balance", test: "single-leg-stance", measure: "left", value: 12, unit: "seconds", tested_at: "2026-11-02T09:00:00.000Z" }),
    log({ id: 2, program: "balance", test: "single-leg-stance", measure: "right", value: 20, unit: "seconds", tested_at: "2026-11-02T09:00:00.000Z" }),
    log({ id: 3, program: "balance", test: "single-leg-stance", measure: "left", value: 18, unit: "seconds", tested_at: "2026-11-16T09:00:00.000Z" }),
    log({ id: 4, program: "balance", test: "single-leg-stance", measure: "right", value: 19, unit: "seconds", tested_at: "2026-11-16T09:00:00.000Z" }),
  ];
  assert.deepEqual(
    trackingLabels(logs).map((l) => l.label),
    ["Steady", "Steadier"]
  );
});

// ---------------------------------------------------------------------------
// Cadence + "Your Tests" view
// ---------------------------------------------------------------------------

test("cadence: next test due is last test + cadence weeks; grip repeats every 4 weeks", () => {
  assert.equal(nextTestDueDay("2026-11-02", 4), "2026-11-30");
  assert.equal(nextTestDueDay("2026-11-02", 2), "2026-11-16");
});

test("due week: never tested means due; due date in the current week means due; overdue still due", () => {
  assert.equal(isTestDueWeek(null, 4, "2026-11-30"), true);
  assert.equal(isTestDueWeek("2026-11-02", 4, "2026-11-30"), true);
  assert.equal(isTestDueWeek("2026-11-02", 4, "2026-12-07"), true);
  assert.equal(isTestDueWeek("2026-11-02", 4, "2026-11-16"), false);
});

test("Your Tests: one line per program — latest number, next due, label, locked line when gated", () => {
  const view = yourTestsView({
    ownedProducts: ["side-plan-grip"],
    joinedSlugs: ["grip"],
    logs: [
      log({ id: 1, value: 29, tested_at: "2026-11-02T09:00:00.000Z" }),
      log({ id: 2, value: 34, tested_at: "2026-11-30T09:00:00.000Z" }),
    ],
    nowDay: "2026-12-01",
  });
  assert.equal(view.length, 4);
  const grip = view.find((v) => v.slug === "grip")!;
  assert.equal(grip.joined, true);
  assert.equal(grip.lockedLine, null);
  assert.equal(grip.latestValue, 34);
  assert.equal(grip.nextDueDay, "2026-12-28");
  assert.deepEqual(
    grip.labels.map((l) => l.label),
    ["Strong Grip", "Stronger Grip"]
  );
  const balance = view.find((v) => v.slug === "balance")!;
  assert.equal(balance.joined, false);
  assert.ok(balance.lockedLine!.includes("Balance Plan"));
  assert.equal(balance.latestValue, null);
  assert.equal(balance.dueThisWeek, true); // never tested — the first test is due
});

test("reveal: grip reveal from the defs path matches the evaluation", () => {
  const logs = [
    log({ id: 1, value: 29, tested_at: "2026-11-02T09:00:00.000Z" }),
    log({ id: 2, value: 34, tested_at: "2026-11-30T09:00:00.000Z" }),
  ];
  const lines = trackingReveal("grip", logs, { sex: "men", ageBand: "60–69" });
  assert.ok(lines[0].includes("34 kg (was 29 kg)"));
  assert.deepEqual(trackingReveal("grip", [], { sex: "men", ageBand: "60–69" }), []);
});
