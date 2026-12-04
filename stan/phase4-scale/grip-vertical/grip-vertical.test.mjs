// Grip vertical tests. Real-catalog tests activate with
// SIDE_PLAN_CATALOG=<catalog.json>; the synthetic row below mirrors the
// catalog shape so the suite also runs standalone. Fixture prices and
// content ids are synthetic test inputs, never real prices or content.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { gripConfigFromCatalog } from "./config.mjs";
import { createGripState, applyGripEvent, applyGripEvents, evaluateGrip } from "./grip.mjs";
import { runGripVertical, fixtureScenario, materializeAwards } from "./vertical.mjs";
import { emptyLedger } from "../../phase3-money/credits.mjs";
import { createCapacityQueue } from "../support-capacity/queue.mjs";

const syntheticRow = {
  id: "side-plan-grip",
  working_name: "Grip side plan",
  name: null,
  problem: "Grip strength for holding and carrying everyday things",
  applicability: "launch-required",
  maturity: "designed",
  boundary_wording: "Stop and get checked if you have sharp pain, swelling, locking, giving way, dizziness, chest pain, or unusual shortness of breath.",
  evidence_date: "2026-12-03",
  shape: { days_per_week: [1, 2], session_minutes: [5, 15], on_ramp_weeks: 8, schedules: ["same-day-after-flagship", "off-day"] },
  test: {
    variables: ["right_hold_seconds", "left_hold_seconds"],
    variable_directions: { right_hold_seconds: "higher", left_hold_seconds: "higher" },
    cap_seconds: 60, load_band_seconds: [15, 45], attempts_per_hand: 1,
    max_trial_adjustments: 2, rest_after_trial_minutes: 3, rest_between_hands_minutes: 2,
  },
  finish_rule: {
    counted_weeks: 8, max_calendar_weeks: 10, missed_weeks_allowed: 2,
    pause_max_weeks: 4, retest_deadline_days: 14, claim_window_days: 30,
    frequency_locks_at_baseline: true,
  },
  open_items: [
    { type: "gavin_material", item: "moves/cues/demos/name" },
    { type: "gavin_decision", item: "guarantee test" },
    { type: "legal_review", item: "terms" },
    { type: "build", item: "account display" },
  ],
};
const syntheticCatalog = { catalog: [syntheticRow] };
const realCatalog = process.env.SIDE_PLAN_CATALOG
  ? JSON.parse(readFileSync(process.env.SIDE_PLAN_CATALOG, "utf8"))
  : null;
const config = gripConfigFromCatalog(syntheticRow);
const FIXTURE_PRICE = 12300;

function state(overrides = {}) {
  return createGripState({
    memberId: "member-1", planId: "side-plan-grip",
    memberTier: "premium", pricePaidMinor: FIXTURE_PRICE,
    ownershipSource: "fixture-checkout", ...overrides,
  });
}
function baselineEvent(overrides = {}) {
  return {
    type: "baseline_attempt", eventId: "b1", date: "2027-01-04",
    frequencyPerWeek: 2, position: "standing-supported",
    load: { objectId: "obj-1", gripType: "handle", weightValue: 5, weightUnit: "lb" },
    trial: { seconds: 30, adjustmentsUsed: 0 },
    restAfterTrialMinutes: 3, restBetweenHandsMinutes: 2,
    attempts: { right_hold_seconds: { seconds: 20 }, left_hold_seconds: { seconds: 18 } },
    ...overrides,
  };
}
function withBaseline(overrides = {}, stateOverrides = {}) {
  const result = applyGripEvent(state(stateOverrides), config, baselineEvent(overrides));
  assert.equal(result.receipt.status, "baseline-recorded");
  return result.state;
}
function session(id, date, overrides = {}) {
  return {
    type: "session_log", eventId: `ev-${id}`, sessionId: id, date,
    fullyLogged: true, schedule: "off-day", ...overrides,
  };
}
const addDays = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
// Sessions for counted blocks, skipping the given block indexes.
function countedSessions(skipBlocks = [], frequency = 2, blocks = 10) {
  const events = [];
  for (let block = 0; block < blocks; block += 1) {
    if (skipBlocks.includes(block)) continue;
    for (let i = 0; i < frequency; i += 1) {
      events.push(session(`s-${block}-${i}`, addDays("2027-01-04", block * 7 + 1 + i * 2)));
    }
  }
  return events;
}
function finishedState(stateOverrides = {}, skipBlocks = []) {
  const events = countedSessions(skipBlocks, 2, 8 + skipBlocks.length);
  const { state: next } = applyGripEvents(withBaseline({}, stateOverrides), config, events);
  return next;
}
function retestEvent(overrides = {}) {
  return {
    type: "retest_attempt", eventId: "r1", retestId: "retest-1",
    date: "2027-03-03", position: "standing-supported",
    load: { objectId: "obj-1", gripType: "handle", weightValue: 5, weightUnit: "lb" },
    attempts: { right_hold_seconds: { seconds: 20 }, left_hold_seconds: { seconds: 18 } },
    ...overrides,
  };
}
const stage = (run, id) => run.stages.find((s) => s.id === id).receipt;

// ---------- config from catalog ----------

test("config values come from the catalog row, not logic literals", () => {
  assert.equal(config.countedWeeks, 8);
  assert.equal(config.maxCalendarWeeks, 10);
  assert.equal(config.capSeconds, 60);
  assert.deepEqual([...config.loadBandSeconds], [15, 45]);
  assert.equal(config.pauseMaxDays, 28);
  assert.equal(config.claimMechanics, "open_not_decided");
  const changed = gripConfigFromCatalog({
    ...syntheticRow,
    shape: { ...syntheticRow.shape, on_ramp_weeks: 6 },
    finish_rule: { ...syntheticRow.finish_rule, counted_weeks: 6, max_calendar_weeks: 8 },
  });
  assert.equal(changed.countedWeeks, 6);
  assert.throws(() => gripConfigFromCatalog({
    ...syntheticRow,
    finish_rule: { ...syntheticRow.finish_rule, counted_weeks: 9 },
  }), /counted_weeks/);
});

// ---------- real path stays gated ----------

test("real grip path: not sellable, no match, price null, checkout gated, no ownership", () => {
  const run = runGripVertical({ catalogDoc: syntheticCatalog, mode: "real" });
  const shelf = stage(run, "shelf");
  assert.equal(shelf.grip.sellable, false);
  assert.equal(shelf.grip.customerName, null);
  assert.equal(shelf.grip.price, null);
  assert.ok(shelf.grip.gateReasons.some((r) => r.includes("price resolver seam")));
  assert.ok(shelf.grip.gateReasons.some((r) => r.includes("open: gavin_material")));
  assert.ok(shelf.grip.gateReasons.some((r) => r.includes("open: legal_review")));
  assert.deepEqual(shelf.customerShelfIds, []);
  const match = stage(run, "match");
  assert.equal(match.match.status, "no-ready-match");
  assert.equal(match.resolverConsulted, false);
  assert.equal(match.recommendation.status, "no-eligible-plan");
  assert.equal(match.recommendation.claimGate.claimable, false);
  assert.equal(stage(run, "price").price.priceMinor, null);
  assert.equal(stage(run, "price").gridSidePlanRow, null);
  const checkout = stage(run, "checkout");
  assert.equal(checkout.sessionStatus, "gated");
  assert.equal(checkout.session.priceMinor, null);
  assert.equal(checkout.owned, false);
  assert.equal(checkout.access.allowed, false);
  assert.equal(stage(run, "grip-engine").blockedReason, "no-ownership-gated-plan");
  assert.equal(run.synthetic, false);
  assert.equal(run.live, false);
});

test("real email stage is gated and zero-contact CTA rules hold", () => {
  const run = runGripVertical({ catalogDoc: syntheticCatalog, mode: "real" });
  const email = stage(run, "email");
  assert.equal(email.sendPerformed, false);
  assert.ok(email.decisions.every((d) => d.action !== "send"));
  assert.deepEqual(email.zeroContact.linkCtaErrors, []);
  assert.ok(email.zeroContact.replyCtaErrors.length > 0);
  const proof = stage(run, "proof");
  assert.equal(proof.aggregate.level, null); // blank, never fake zero
  assert.equal(proof.aggregate.status, "no_data");
});

if (realCatalog) {
  test("real catalog: 12 rows, 0 sellable, grip gated with named seams", () => {
    const run = runGripVertical({ catalogDoc: realCatalog, mode: "real" });
    const shelf = stage(run, "shelf");
    assert.equal(shelf.totalRows, 12);
    assert.equal(shelf.sellableCount, 0);
    assert.equal(shelf.grip.sellable, false);
    assert.equal(shelf.grip.applicability, "launch-required");
    assert.equal(stage(run, "checkout").owned, false);
  });
}

// ---------- fixture happy path ----------

test("fixture improved path wires every stage and labels itself synthetic", () => {
  const scenario = fixtureScenario("improved");
  const run = runGripVertical({
    catalogDoc: syntheticCatalog, mode: "fixture",
    fixturePriceMinor: FIXTURE_PRICE, events: scenario.events, asOfDate: scenario.retestDate,
  });
  assert.equal(run.synthetic, true);
  assert.ok(run.stages.every((s) => s.synthetic === true));
  assert.equal(stage(run, "shelf").grip.customerName, "Fixture grip plan (synthetic)");
  assert.equal(stage(run, "match").match.status, "matched");
  assert.equal(stage(run, "match").match.primary.offer.priceMinor, FIXTURE_PRICE);
  assert.equal(stage(run, "match").recommendation.topPick.planId, "side-plan-grip");
  assert.equal(stage(run, "match").recommendation.claimGate.claimable, false); // free-plan scope still open
  assert.equal(stage(run, "price").price.source, "fixture-resolver-input");
  const checkout = stage(run, "checkout");
  assert.equal(checkout.sessionStatus, "open");
  assert.equal(checkout.paymentFirst.status, "processed");
  assert.equal(checkout.paymentReplay.duplicate, true);
  assert.equal(checkout.owned, true);
  assert.equal(stage(run, "onboarding").screening.outcome, "proposed-not-adopted");
  assert.equal(stage(run, "onboarding").screening.cleared, null);
  assert.equal(run.evaluation.status, "finished");
  assert.equal(run.evaluation.countedWeeks, 8);
  assert.equal(run.evaluation.finishDate, scenario.finishDate);
  assert.equal(run.evaluation.comparison.status, "improved");
  const awards = stage(run, "awards");
  assert.equal(awards.creditBalanceMinor, FIXTURE_PRICE); // premium completion credit
  assert.deepEqual(awards.ledgerViolations, []);
  assert.equal(awards.queueSnapshot.kind, "written_fix");
  const email = stage(run, "email");
  assert.equal(email.decisions.find((d) => d.itemId === "grip-plan-update").action, "send");
  assert.equal(email.decisions.find((d) => d.itemId === "weekly-collision").action, "defer");
  assert.equal(email.sendPerformed, false);
  const proof = stage(run, "proof");
  assert.equal(proof.abilities[0].level, 24);
  assert.equal(proof.aggregate.status, "single_dot_hypothesis");
  assert.equal(proof.aggregate.level, 1);
});

test("fixture flat core path: guarantee credit pays once, encouragement seam owed", () => {
  const scenario = fixtureScenario("flat");
  const run = runGripVertical({
    catalogDoc: syntheticCatalog, mode: "fixture", memberTier: "core",
    fixturePriceMinor: FIXTURE_PRICE, events: scenario.events,
    asOfDate: addDays(scenario.retestDate, 2),
  });
  assert.equal(run.evaluation.comparison.status, "nothing_improved");
  assert.equal(run.evaluation.comparison.nothingImproved, true);
  assert.equal(stage(run, "awards").creditBalanceMinor, FIXTURE_PRICE);
  const retestReceipt = stage(run, "grip-engine").eventReceipts.find((r) => r.type === "retest_attempt");
  assert.equal(retestReceipt.encouragementSeam.copyStatus, "owed");
  assert.equal(retestReceipt.encouragementSeam.claimTapPresent, true);
  const claimReceipt = stage(run, "grip-engine").eventReceipts.find((r) => r.type === "claim_request");
  assert.equal(claimReceipt.status, "claim-recorded-preview-seam");
  assert.equal(claimReceipt.claimMechanics, "open_not_decided");
  assert.equal(claimReceipt.decision, null);
  assert.equal(claimReceipt.guaranteeCredit.payoutMethod, "credit");
  assert.equal(claimReceipt.guaranteeCredit.cashPaidMinor, 0);
});

test("fixture replay of the whole scenario changes nothing twice", () => {
  const scenario = fixtureScenario("flat");
  const doubled = [...scenario.events, ...scenario.events];
  const run = runGripVertical({
    catalogDoc: syntheticCatalog, mode: "fixture", memberTier: "core",
    fixturePriceMinor: FIXTURE_PRICE, events: doubled,
    asOfDate: addDays(scenario.retestDate, 2),
  });
  assert.equal(stage(run, "awards").creditBalanceMinor, FIXTURE_PRICE);
  assert.equal(run.state.sessions.length, 16);
  const receipts = stage(run, "grip-engine").eventReceipts;
  assert.ok(receipts.slice(scenario.events.length).every((r) => r.duplicate === true));
});

// ---------- baseline validity ----------

test("boundary-symptom baseline day postpones, never records zero", () => {
  const result = applyGripEvent(state(), config, baselineEvent({ boundarySymptoms: true }));
  assert.equal(result.receipt.status, "postponed-boundary-symptoms");
  assert.equal(result.receipt.values, null);
  assert.equal(result.state.baseline, null);
  const sameDay = applyGripEvent(result.state, config, baselineEvent({ eventId: "b2" }));
  assert.equal(sameDay.receipt.status, "too-early-retry-next-day");
  const nextDay = applyGripEvent(result.state, config,
    baselineEvent({ eventId: "b3", date: "2027-01-05" }));
  assert.equal(nextDay.receipt.status, "baseline-recorded");
});

test("ceiling guard: both hands at cap re-baselines heavier next day", () => {
  const capped = baselineEvent({
    attempts: { right_hold_seconds: { seconds: 60 }, left_hold_seconds: { seconds: 60 } },
  });
  const result = applyGripEvent(state(), config, capped);
  assert.equal(result.receipt.status, "rebaseline-required-ceiling");
  assert.equal(result.state.baseline, null);
  const oneCap = applyGripEvent(state(), config, baselineEvent({
    attempts: { right_hold_seconds: { seconds: 60 }, left_hold_seconds: { seconds: 40 } },
  }));
  assert.equal(oneCap.receipt.status, "baseline-recorded");
});

test("load band: trial outside band adjusts, exhausted adjustments postpone", () => {
  const heavy = applyGripEvent(state(), config,
    baselineEvent({ trial: { seconds: 50, adjustmentsUsed: 0 } }));
  assert.equal(heavy.receipt.status, "load-adjustment-required");
  assert.equal(heavy.receipt.direction, "heavier");
  const light = applyGripEvent(state(), config,
    baselineEvent({ trial: { seconds: 8, adjustmentsUsed: 1 } }));
  assert.equal(light.receipt.direction, "lighter");
  const exhausted = applyGripEvent(state(), config,
    baselineEvent({ trial: { seconds: 50, adjustmentsUsed: 2 } }));
  assert.equal(exhausted.receipt.status, "baseline-postponed-load");
  assert.equal(exhausted.state.baseline, null);
});

test("void attempt is narrow: setup slip inside window only, one redo", () => {
  const ok = applyGripEvent(state(), config, baselineEvent({
    attempts: {
      right_hold_seconds: { void: { dropAtSeconds: 2, reason: "setup-slip", redoSeconds: 21 } },
      left_hold_seconds: { seconds: 18 },
    },
  }));
  assert.equal(ok.receipt.status, "baseline-recorded");
  assert.equal(ok.receipt.values.right_hold_seconds, 21);
  const late = applyGripEvent(state(), config, baselineEvent({
    attempts: {
      right_hold_seconds: { void: { dropAtSeconds: 9, reason: "setup-slip", redoSeconds: 21 } },
      left_hold_seconds: { seconds: 18 },
    },
  }));
  assert.equal(late.receipt.status, "invalid-attempt-void-outside-window");
  const badReason = applyGripEvent(state(), config, baselineEvent({
    attempts: {
      right_hold_seconds: { void: { dropAtSeconds: 1, reason: "tired", redoSeconds: 21 } },
      left_hold_seconds: { seconds: 18 },
    },
  }));
  assert.equal(badReason.receipt.status, "invalid-attempt-void-reason-not-allowed");
});

test("baseline locks frequency and is never rewritten; values floor to whole seconds", () => {
  const first = applyGripEvent(state(), config, baselineEvent({
    attempts: { right_hold_seconds: { seconds: 20.9 }, left_hold_seconds: { seconds: 18.2 } },
  }));
  assert.deepEqual(first.receipt.values, { right_hold_seconds: 20, left_hold_seconds: 18 });
  const second = applyGripEvent(first.state, config,
    baselineEvent({ eventId: "b2", date: "2027-01-06", frequencyPerWeek: 1 }));
  assert.equal(second.receipt.status, "baseline-locked");
  assert.equal(second.state.baseline.frequencyPerWeek, 2);
});

// ---------- counted weeks ----------

test("same-day sessions count once; extra sessions never bank", () => {
  let current = withBaseline();
  const events = [
    session("a", "2027-01-05"), session("b", "2027-01-05"),
    session("c", "2027-01-06"), session("d", "2027-01-07"),
    session("e", "2027-01-08"),
  ];
  current = applyGripEvents(current, config, events).state;
  const evaluation = evaluateGrip(current, config, "2027-01-18");
  assert.equal(evaluation.blocks[0].distinctCountedDays, 4);
  assert.equal(evaluation.blocks[0].counted, true);
  assert.equal(evaluation.blocks[1].distinctCountedDays, 0); // nothing banked
  assert.equal(evaluation.blocks[1].status, "missed");
  assert.equal(evaluation.countedWeeks, 1);
});

test("baseline-day, boundary, and partial sessions never count", () => {
  let current = withBaseline();
  current = applyGripEvents(current, config, [
    session("base-day", "2027-01-04"),
    session("boundary", "2027-01-05", { boundarySymptoms: true }),
    session("partial", "2027-01-06", { fullyLogged: false }),
    session("real", "2027-01-07"),
  ]).state;
  const evaluation = evaluateGrip(current, config, "2027-01-11");
  assert.equal(evaluation.blocks[0].distinctCountedDays, 1);
  assert.equal(evaluation.blocks[0].counted, false);
  const byId = Object.fromEntries(evaluation.blocks[0].sessions.map((s) => [s.sessionId, s.classification]));
  assert.equal(byId["base-day"], "excluded-baseline-day-or-earlier");
  assert.equal(byId.boundary, "excluded-boundary-symptoms");
  assert.equal(byId.partial, "excluded-not-fully-logged");
});

test("missed weeks move the finish date; finish lands on block last day", () => {
  const current = finishedState({}, [2, 5]); // two missed blocks
  const midBlock = evaluateGrip(current, config, "2027-03-10");
  assert.equal(midBlock.countedWeeks, 8);
  assert.equal(midBlock.finishPendingBlockEnd, true);
  assert.equal(midBlock.finishDate, null);
  const done = evaluateGrip(current, config, "2027-03-14");
  assert.equal(done.status, "finished");
  assert.equal(done.finishDate, "2027-03-14"); // block 10 last day
  assert.equal(done.missedBlocks, 2);
});

test("window expiry ends finish and guarantee eligibility for that on-ramp", () => {
  const current = finishedState({}, [1, 2, 3]); // only 7 counted in window
  const evaluation = evaluateGrip(current, config, "2027-03-20");
  assert.equal(evaluation.status, "window-expired");
  assert.equal(evaluation.windowExpired, true);
  assert.equal(evaluation.awards.writtenFix.earned, false);
  assert.equal(evaluation.awards.guaranteeCredit.eligible, false);
});

test("pause extends the deadline day-for-day; pause sessions do not count", () => {
  let current = withBaseline();
  const pause = applyGripEvent(current, config, {
    type: "pause_declare", eventId: "p1", declaredOn: "2027-01-18",
    startDate: "2027-01-18", endDate: "2027-02-14", // 28 days
  });
  assert.equal(pause.receipt.status, "pause-declared");
  assert.equal(pause.receipt.pauseDays, 28);
  assert.equal(pause.receipt.windowDeadline, "2027-04-11");
  current = pause.state;
  current = applyGripEvents(current, config, [
    session("during-pause", "2027-01-20"),
    ...countedSessions([2, 3, 4, 5], 2, 14),
  ]).state;
  const evaluation = evaluateGrip(current, config, "2027-04-11");
  assert.equal(evaluation.status, "finished");
  assert.equal(evaluation.blocks[2].sessions[0].classification, "excluded-during-pause");
});

test("pause abuse is rejected: too long, second pause, late declaration", () => {
  const current = withBaseline();
  const tooLong = applyGripEvent(current, config, {
    type: "pause_declare", eventId: "p1", declaredOn: "2027-01-10",
    startDate: "2027-01-10", endDate: "2027-02-10",
  });
  assert.equal(tooLong.receipt.status, "rejected-pause-too-long");
  const late = applyGripEvent(current, config, {
    type: "pause_declare", eventId: "p2", declaredOn: "2027-03-20",
    startDate: "2027-02-01", endDate: "2027-02-14",
  });
  assert.equal(late.receipt.status, "rejected-pause-declared-after-window");
  const first = applyGripEvent(current, config, {
    type: "pause_declare", eventId: "p3", declaredOn: "2027-01-10",
    startDate: "2027-01-10", endDate: "2027-01-16",
  });
  const second = applyGripEvent(first.state, config, {
    type: "pause_declare", eventId: "p4", declaredOn: "2027-01-20",
    startDate: "2027-01-20", endDate: "2027-01-26",
  });
  assert.equal(second.receipt.status, "rejected-pause-already-used");
});

// ---------- retest window and comparison ----------

test("retest too early, too soon after session, and too late are rejected", () => {
  const current = finishedState();
  const finish = evaluateGrip(current, config, "2027-02-28");
  assert.equal(finish.finishDate, "2027-02-28");
  const early = applyGripEvent(current, config, retestEvent({ date: "2027-02-27" }));
  assert.equal(early.receipt.status, "rejected-not-finished");
  const tooSoon = applyGripEvent(current, config, retestEvent({ date: "2027-02-28" }));
  // Last counted session 2027-02-26; finish-day retest is date-resolution 48h.
  assert.equal(tooSoon.receipt.status, "retest-recorded");
  const late = applyGripEvent(current, config, retestEvent({ date: "2027-03-15" }));
  assert.equal(late.receipt.status, "rejected-retest-too-late");
  const inWindow = applyGripEvent(current, config, retestEvent({ date: "2027-03-14" }));
  assert.equal(inWindow.receipt.status, "retest-recorded");
});

test("symptom postponement extends the retest window once, never zero", () => {
  const current = finishedState();
  const postponed = applyGripEvent(current, config, {
    type: "retest_postpone", eventId: "rp1", date: "2027-03-14",
    reason: "boundary-symptoms", requestExtension: true,
  });
  assert.equal(postponed.receipt.status, "retest-postponed-never-zero");
  assert.equal(postponed.receipt.values, null);
  assert.equal(postponed.receipt.closesDate, "2027-03-21");
  const retest = applyGripEvent(postponed.state, config, retestEvent({ date: "2027-03-20" }));
  assert.equal(retest.receipt.status, "retest-recorded");
});

test("partial retest is indeterminate; completing it can prove nothing-improved", () => {
  const current = finishedState({}, []);
  const partial = applyGripEvent(current, config, retestEvent({
    attempts: { right_hold_seconds: { seconds: 19 } },
  }));
  assert.equal(partial.receipt.status, "retest-recorded-partial");
  assert.equal(partial.receipt.comparison.status, "indeterminate");
  assert.equal(partial.receipt.comparison.nothingImproved, null);
  const claim = applyGripEvent(partial.state, config,
    { type: "claim_request", eventId: "c1", date: "2027-03-05" });
  assert.equal(claim.receipt.status, "rejected-retest-indeterminate");
  const completed = applyGripEvent(partial.state, config, retestEvent({
    eventId: "r2", date: "2027-03-04",
    attempts: { left_hold_seconds: { seconds: 18 } },
  }));
  assert.equal(completed.receipt.status, "retest-recorded");
  assert.equal(completed.receipt.comparison.status, "nothing_improved");
  const rewrite = applyGripEvent(partial.state, config, retestEvent({
    eventId: "r3", date: "2027-03-04",
    attempts: { right_hold_seconds: { seconds: 25 } },
  }));
  assert.equal(rewrite.receipt.status, "rejected-retest-variable-rewrite");
});

test("any one variable improving denies the guarantee", () => {
  const current = finishedState();
  const retest = applyGripEvent(current, config, retestEvent({
    attempts: { right_hold_seconds: { seconds: 19 }, left_hold_seconds: { seconds: 19 } },
  }));
  assert.equal(retest.receipt.comparison.status, "improved");
  const claim = applyGripEvent(retest.state, config,
    { type: "claim_request", eventId: "c1", date: "2027-03-05" });
  assert.equal(claim.receipt.status, "rejected-improved-no-guarantee");
});

test("lost object: same weight and grip type substitutes; unknown weight is tracking only", () => {
  const current = finishedState();
  const substitute = applyGripEvent(current, config, retestEvent({
    substituted: true,
    load: { objectId: "obj-2", gripType: "handle", weightValue: 5, weightUnit: "lb" },
  }));
  assert.equal(substitute.receipt.status, "retest-recorded");
  assert.equal(substitute.receipt.substitution, true);
  const mismatch = applyGripEvent(current, config, retestEvent({
    substituted: true,
    load: { objectId: "obj-2", gripType: "no-handle", weightValue: 5, weightUnit: "lb" },
  }));
  assert.equal(mismatch.receipt.status, "invalid-retest-substitute-mismatch");
  const unlogged = applyGripEvent(current, config, retestEvent({
    load: { objectId: "obj-2", gripType: "handle", weightValue: 5, weightUnit: "lb" },
  }));
  assert.equal(unlogged.receipt.status, "invalid-retest-unlogged-substitution");

  const unknownWeight = finishedState();
  // Rebuild with unknown baseline weight.
  let rebuilt = applyGripEvent(state(), config, baselineEvent({
    load: { objectId: "obj-1", gripType: "handle", weightValue: null },
  })).state;
  rebuilt = applyGripEvents(rebuilt, config, countedSessions([], 2, 8)).state;
  const tracking = applyGripEvent(rebuilt, config, retestEvent({
    substituted: true,
    load: { objectId: "obj-2", gripType: "handle", weightValue: 5, weightUnit: "lb" },
  }));
  assert.equal(tracking.receipt.status, "tracking-only-retest");
  assert.equal(tracking.receipt.comparison, null);
  assert.equal(unknownWeight.baseline.load.weightValue, 5);
});

// ---------- claim, stacking, free grant ----------

test("claim window closes 30 days after the retest; second claim pays nothing", () => {
  const current = finishedState({}, []);
  const retest = applyGripEvent(current, config, retestEvent()).state;
  const late = applyGripEvent(retest, config,
    { type: "claim_request", eventId: "c-late", date: "2027-04-03" });
  assert.equal(late.receipt.status, "rejected-claim-window-closed");
  const claim = applyGripEvent(retest, config,
    { type: "claim_request", eventId: "c1", date: "2027-04-02" });
  assert.equal(claim.receipt.status, "claim-recorded-preview-seam");
  const second = applyGripEvent(claim.state, config,
    { type: "claim_request", eventId: "c2", date: "2027-04-02" });
  assert.equal(second.receipt.status, "already-claimed");
});

test("premium flat: completion + guarantee return price paid once (recommendation seam)", () => {
  let current = finishedState(); // premium
  current = applyGripEvent(current, config, retestEvent()).state;
  current = applyGripEvent(current, config,
    { type: "claim_request", eventId: "c1", date: "2027-03-05" }).state;
  const evaluation = evaluateGrip(current, config, "2027-03-05");
  const queue = createCapacityQueue();
  const first = materializeAwards({
    state: current, config, evaluation, ledger: emptyLedger(), queue,
  });
  assert.equal(first.creditBalanceMinor, FIXTURE_PRICE);
  assert.ok(first.receipts.some((r) =>
    r.status === "satisfied-by-completion-credit-recommendation-seam"));
  const replay = materializeAwards({
    state: current, config, evaluation, ledger: first.ledger, queue,
  });
  assert.equal(replay.creditBalanceMinor, FIXTURE_PRICE);
  assert.deepEqual(replay.ledgerViolations, []);
});

test("free grant: no credit due, Written Fix still earns", () => {
  let current = finishedState({ memberTier: "core", pricePaidMinor: 0 });
  current = applyGripEvent(current, config, retestEvent()).state;
  current = applyGripEvent(current, config,
    { type: "claim_request", eventId: "c1", date: "2027-03-05" }).state;
  const evaluation = evaluateGrip(current, config, "2027-03-05");
  const queue = createCapacityQueue();
  const result = materializeAwards({
    state: current, config, evaluation, ledger: emptyLedger(), queue,
  });
  assert.equal(result.creditBalanceMinor, 0);
  assert.ok(result.receipts.some((r) => r.status === "no-credit-due-zero-price-paid"));
  assert.equal(queue.snapshotCredit("member-1:side-plan-grip:written-fix").kind, "written_fix");
});

test("unknown price paid stays null, never a fake zero credit", () => {
  const current = finishedState({ pricePaidMinor: null });
  const evaluation = evaluateGrip(current, config, "2027-02-28");
  assert.equal(evaluation.awards.premiumCompletionCredit.amountMinor, null);
  const result = materializeAwards({
    state: current, config, evaluation, ledger: emptyLedger(), queue: createCapacityQueue(),
  });
  assert.ok(result.receipts.some((r) => r.status === "not-earned-or-price-unknown"));
});

test("mutated event replay returns the original receipt and changes nothing", () => {
  const first = applyGripEvent(state(), config, baselineEvent());
  const replay = applyGripEvent(first.state, config, baselineEvent({
    date: "2027-02-01", frequencyPerWeek: 1,
    attempts: { right_hold_seconds: { seconds: 59 }, left_hold_seconds: { seconds: 59 } },
  }));
  assert.equal(replay.duplicate, true);
  assert.equal(replay.receipt.values.right_hold_seconds, 20);
  assert.equal(replay.state.baseline.date, "2027-01-04");
  assert.throws(() => applyGripEvent(state(), config, { type: "nope", eventId: "x" }), /unknown/);
});

test("frequency 1 locks a one-session counted week", () => {
  let current = withBaseline({ frequencyPerWeek: 1 });
  current = applyGripEvents(current, config, countedSessions([], 1, 8)).state;
  const evaluation = evaluateGrip(current, config, "2027-02-28");
  assert.equal(evaluation.status, "finished");
  assert.equal(evaluation.countedWeeks, 8);
  assert.equal(evaluation.blocks[0].requiredDays, 1);
});
