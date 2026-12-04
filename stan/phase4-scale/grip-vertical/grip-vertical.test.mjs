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
import { gripScreens } from "./view-model.mjs";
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
  // Blank below the minimum sample: sample 1 never surfaces a level.
  assert.equal(proof.aggregate.sample, 1);
  assert.equal(proof.aggregate.level, null);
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
  // Exhaustion is reached through the engine's own count over
  // sequential same-day trials, not a self-reported number.
  let current = state();
  for (const eventId of ["t1", "t2"]) {
    const step = applyGripEvent(current, config,
      baselineEvent({ eventId, trial: { seconds: 50, adjustmentsUsed: 0 } }));
    assert.equal(step.receipt.status, "load-adjustment-required");
    current = step.state;
  }
  const exhausted = applyGripEvent(current, config,
    baselineEvent({ eventId: "t3", trial: { seconds: 50, adjustmentsUsed: 0 } }));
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
  // Block 10 sessions land 2027-03-09 and 2027-03-11; as of the
  // second session the dose is met but the block has not ended.
  const midBlock = evaluateGrip(current, config, "2027-03-11");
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

// ---------- checker fix-pass regressions ----------

test("regression: forged evaluation awards mint nothing beyond derived intents", () => {
  const current = finishedState(); // premium, finished 2027-02-28
  const forged = {
    asOfDate: "2027-02-28",
    awards: {
      writtenFix: { earned: true, count: 1, issuedOn: "2027-02-28" },
      premiumCompletionCredit: { earned: true, amountMinor: 999999 },
      guaranteeCredit: { eligible: true, additionalAmountMinor: 999999 },
    },
  };
  const result = materializeAwards({
    state: current, config, evaluation: forged,
    ledger: emptyLedger(), queue: createCapacityQueue(),
  });
  assert.equal(result.creditBalanceMinor, FIXTURE_PRICE);
  assert.equal(result.evaluation.awards.premiumCompletionCredit.amountMinor, FIXTURE_PRICE);
  assert.equal(result.evaluation.awards.guaranteeCredit.eligible, false);

  const unfinished = withBaseline();
  const minted = materializeAwards({
    state: unfinished, config, evaluation: forged,
    ledger: emptyLedger(), queue: createCapacityQueue(),
  });
  assert.equal(minted.creditBalanceMinor, 0);
  assert.deepEqual(minted.receipts, []);
  assert.throws(() => materializeAwards({
    state: current, config, evaluation: { awards: forged.awards },
    ledger: emptyLedger(), queue: createCapacityQueue(),
  }));
});

test("regression: future-dated sessions do not count as of today (progress and awards)", () => {
  const current = finishedState(); // all 16 sessions logged, dated ahead
  const today = evaluateGrip(current, config, "2027-01-04");
  assert.equal(today.status, "in-progress");
  assert.equal(today.countedWeeks, 0);
  assert.equal(today.finishPendingBlockEnd, false);
  assert.equal(today.awards.writtenFix.earned, false);
  assert.equal(today.blocks[0].sessions[0].classification, "excluded-after-as-of-date");
  const twoWeeks = evaluateGrip(current, config, "2027-01-18");
  assert.equal(twoWeeks.countedWeeks, 2);
  const minted = materializeAwards({
    state: current, config, evaluation: today,
    ledger: emptyLedger(), queue: createCapacityQueue(),
  });
  assert.equal(minted.creditBalanceMinor, 0);
  assert.deepEqual(minted.receipts, []);
  // A baseline dated after as-of does not exist yet in the evaluation.
  const beforeBaseline = evaluateGrip(current, config, "2027-01-03");
  assert.equal(beforeBaseline.status, "no-baseline");
  assert.equal(beforeBaseline.baselineDate, null);
});

test("regression: future retest and claim do not exist in an earlier evaluation", () => {
  let current = finishedState({}, []);
  current = applyGripEvent(current, config, retestEvent()).state; // 2027-03-03 flat
  current = applyGripEvent(current, config,
    { type: "claim_request", eventId: "c1", date: "2027-03-05" }).state;
  const beforeRetest = evaluateGrip(current, config, "2027-03-02");
  assert.equal(beforeRetest.comparison.status, "no_retest");
  assert.equal(beforeRetest.claimWindow, null);
  assert.equal(beforeRetest.awards.guaranteeCredit.eligible, false);
  const afterClaim = evaluateGrip(current, config, "2027-03-05");
  assert.equal(afterClaim.awards.guaranteeCredit.eligible, true);
});

test("regression: pause must overlap the window and cannot be retroactive", () => {
  const current = withBaseline(); // deadline 2027-03-14 inclusive
  const future = applyGripEvent(current, config, {
    type: "pause_declare", eventId: "pf", declaredOn: "2027-01-10",
    startDate: "2027-06-01", endDate: "2027-06-14",
  });
  assert.equal(future.receipt.status, "rejected-pause-outside-window");
  assert.equal(future.state.pause, null);
  assert.equal(evaluateGrip(future.state, config, "2027-01-10").windowDeadline, "2027-03-14");
  const afterEnd = applyGripEvent(current, config, {
    type: "pause_declare", eventId: "pa", declaredOn: "2027-02-20",
    startDate: "2027-02-01", endDate: "2027-02-14",
  });
  assert.equal(afterEnd.receipt.status, "rejected-pause-declared-after-end");
  const retroStart = applyGripEvent(current, config, {
    type: "pause_declare", eventId: "pr", declaredOn: "2027-02-10",
    startDate: "2027-02-01", endDate: "2027-02-14",
  });
  assert.equal(retroStart.receipt.status, "rejected-pause-start-before-declaration");
  const resurrect = applyGripEvent(current, config, {
    type: "pause_declare", eventId: "px", declaredOn: "2027-03-15",
    startDate: "2027-03-01", endDate: "2027-03-14",
  });
  assert.equal(resurrect.receipt.status, "rejected-pause-declared-after-window");
  // A valid advance declaration still works, and only extends the
  // deadline from its declaration date in as-of evaluations.
  const valid = applyGripEvent(current, config, {
    type: "pause_declare", eventId: "pv", declaredOn: "2027-01-10",
    startDate: "2027-01-18", endDate: "2027-01-24",
  });
  assert.equal(valid.receipt.status, "pause-declared");
  assert.equal(valid.receipt.windowDeadline, "2027-03-21");
  assert.equal(evaluateGrip(valid.state, config, "2027-01-09").windowDeadline, "2027-03-14");
  assert.equal(evaluateGrip(valid.state, config, "2027-01-10").windowDeadline, "2027-03-21");
  // The grace is config data: with a 3-day grace a 2-day-early start passes.
  const graceConfig = { ...config, pauseDeclarationGraceDays: 3 };
  const graced = applyGripEvent(current, graceConfig, {
    type: "pause_declare", eventId: "pg", declaredOn: "2027-02-10",
    startDate: "2027-02-08", endDate: "2027-02-14",
  });
  assert.equal(graced.receipt.status, "pause-declared");
});

test("regression: trial adjustments are engine-counted, self-report ignored", () => {
  let current = state();
  const statuses = [];
  for (let i = 1; i <= 6; i += 1) {
    const step = applyGripEvent(current, config, baselineEvent({
      eventId: `trial-${i}`, trial: { seconds: 50, adjustmentsUsed: 0 },
    }));
    statuses.push(step.receipt.status);
    current = step.state;
  }
  assert.deepEqual(statuses, [
    "load-adjustment-required", "load-adjustment-required",
    "baseline-postponed-load", "too-early-retry-next-day",
    "too-early-retry-next-day", "too-early-retry-next-day",
  ]);
  assert.deepEqual(current.trialAdjustmentsByDate, { "2027-01-04": 2 });
  assert.equal(current.baseline, null);
  // Next day the count resets and an in-band trial baselines.
  const nextDay = applyGripEvent(current, config,
    baselineEvent({ eventId: "trial-next", date: "2027-01-05" }));
  assert.equal(nextDay.receipt.status, "baseline-recorded");
  // Self-report is ignored in both directions and may be absent.
  const inflated = applyGripEvent(state(), config, baselineEvent({
    trial: { seconds: 50, adjustmentsUsed: 99 },
  }));
  assert.equal(inflated.receipt.status, "load-adjustment-required");
  assert.equal(inflated.receipt.adjustmentsUsed, 1);
  assert.equal(inflated.receipt.adjustmentsSource, "engine-counted");
  const absent = applyGripEvent(state(), config, baselineEvent({
    trial: { seconds: 50 },
  }));
  assert.equal(absent.receipt.status, "load-adjustment-required");
});

test("regression: atIso must agree with the event date; 48h gap is exact", () => {
  let current = withBaseline();
  assert.throws(() => applyGripEvent(current, config, session("s1", "2027-01-05", {
    atIso: "2027-01-24T09:00:00Z",
  })), /atIso calendar date/);
  // The malformed event consumed nothing: corrected replay records.
  const corrected = applyGripEvent(current, config, session("s1", "2027-01-05", {
    atIso: "2027-01-05T09:00:00Z",
  }));
  assert.equal(corrected.receipt.status, "session-logged");
  assert.equal(corrected.duplicate, false);

  // Last counted session 2027-02-27 10:00; finish 2027-02-28.
  current = applyGripEvents(withBaseline(), config, [
    ...countedSessions([], 2, 7),
    session("s7a", "2027-02-23"),
    session("s7b", "2027-02-27", { atIso: "2027-02-27T10:00:00Z" }),
  ]).state;
  const evaluation = evaluateGrip(current, config, "2027-02-28");
  assert.equal(evaluation.finishDate, "2027-02-28");
  assert.equal(evaluation.lastCountedSessionDate, "2027-02-27");
  assert.equal(evaluation.lastCountedSessionAtIso, "2027-02-27T10:00:00Z");
  // Early retest date paired with a late timestamp is malformed.
  assert.throws(() => applyGripEvent(current, config, retestEvent({
    date: "2027-02-28", atIso: "2027-03-19T09:00:00Z",
  })), /atIso calendar date/);
  const tooSoon = applyGripEvent(current, config, retestEvent({
    eventId: "r-soon", date: "2027-03-01", atIso: "2027-03-01T09:00:00Z",
  }));
  assert.equal(tooSoon.receipt.status, "rejected-retest-too-soon-after-session");
  const exact = applyGripEvent(current, config, retestEvent({
    eventId: "r-exact", date: "2027-03-01", atIso: "2027-03-01T10:00:00Z",
  }));
  assert.equal(exact.receipt.status, "retest-recorded");
});

test("regression: 48h gap runs from the last counted session, not routine sessions", () => {
  let current = finishedState(); // last counted session 2027-02-25
  current = applyGripEvent(current, config, session("routine", "2027-03-02")).state;
  const retest = applyGripEvent(current, config, retestEvent({ date: "2027-03-03" }));
  assert.equal(retest.receipt.status, "retest-recorded");
  // Training the same day still invalidates, counted or not.
  const trained = applyGripEvent(current, config, retestEvent({
    eventId: "r-trained", date: "2027-03-03", afterTrainingThatDay: true,
  }));
  assert.equal(trained.receipt.status, "invalid-retest-conditions-after-training");
});

test("regression: backdated baseline after load adjustment is rejected", () => {
  const adjustment = applyGripEvent(state(), config, baselineEvent({
    eventId: "adj", date: "2027-01-10", trial: { seconds: 50, adjustmentsUsed: 0 },
  }));
  assert.equal(adjustment.receipt.status, "load-adjustment-required");
  const backdated = applyGripEvent(adjustment.state, config,
    baselineEvent({ eventId: "back", date: "2027-01-05" }));
  assert.equal(backdated.receipt.status, "rejected-baseline-date-before-last-attempt");
  assert.equal(backdated.state.baseline, null);
  // The exemption is same-date only, and still works after the
  // rejected backdated attempt.
  const sameDay = applyGripEvent(backdated.state, config,
    baselineEvent({ eventId: "same", date: "2027-01-10" }));
  assert.equal(sameDay.receipt.status, "baseline-recorded");
});

test("regression: config is frozen after the tier override", () => {
  const run = runGripVertical({ catalogDoc: syntheticCatalog, mode: "real" });
  assert.equal(Object.isFrozen(run.config), true);
  assert.throws(() => { run.config.countedWeeks = 99; }, TypeError);
  assert.equal(run.config.countedWeeks, 8);
});

test("regression: ordering-artifact rejections do not consume the eventId", () => {
  const earlySession = session("s1", "2027-01-05");
  const rejected = applyGripEvent(state(), config, earlySession);
  assert.equal(rejected.receipt.status, "rejected-no-baseline");
  assert.equal(rejected.receipt.eventIdConsumed, false);
  assert.equal(rejected.state.sessions.length, 0);
  assert.equal(rejected.state.processedEvents[earlySession.eventId], undefined);
  const based = applyGripEvent(rejected.state, config, baselineEvent()).state;
  const replayed = applyGripEvent(based, config, earlySession);
  assert.equal(replayed.receipt.status, "session-logged");
  assert.equal(replayed.duplicate, false);

  const claim = { type: "claim_request", eventId: "c-early", date: "2027-03-05" };
  const finished = finishedState({}, []);
  const claimRejected = applyGripEvent(finished, config, claim);
  assert.equal(claimRejected.receipt.status, "rejected-no-retest");
  assert.equal(claimRejected.receipt.eventIdConsumed, false);
  const withRetest = applyGripEvent(finished, config, retestEvent()).state;
  const claimReplayed = applyGripEvent(withRetest, config, claim);
  assert.equal(claimReplayed.receipt.status, "claim-recorded-preview-seam");
});

test("regression: window deadline is inclusive (baseline is day 1)", () => {
  const result = applyGripEvent(state(), config, baselineEvent());
  assert.equal(result.receipt.windowDeadline, "2027-03-14");
  const spanDays = (Date.parse(result.receipt.windowDeadline) -
    Date.parse("2027-01-04")) / 86400000;
  assert.equal(spanDays, 69); // 70 calendar days including Day 1
});

test("regression: view-model lines derive from receipts; proof labelled by variable", () => {
  const real = runGripVertical({ catalogDoc: syntheticCatalog, mode: "real" });
  const improvedScenario = fixtureScenario("improved");
  const improved = runGripVertical({
    catalogDoc: syntheticCatalog, mode: "fixture",
    fixturePriceMinor: FIXTURE_PRICE, events: improvedScenario.events,
    asOfDate: improvedScenario.retestDate,
  });
  const flatScenario = fixtureScenario("flat");
  const flat = runGripVertical({
    catalogDoc: syntheticCatalog, mode: "fixture", memberTier: "core",
    fixturePriceMinor: FIXTURE_PRICE, events: flatScenario.events,
    asOfDate: addDays(flatScenario.retestDate, 2),
  });
  const progressEvents = improvedScenario.events.filter((e) => e.date <= "2027-02-02");
  const progressRun = runGripVertical({
    catalogDoc: syntheticCatalog, mode: "fixture",
    fixturePriceMinor: FIXTURE_PRICE, events: progressEvents, asOfDate: "2027-02-02",
  });
  const progressEvaluation = evaluateGrip(progressRun.state, progressRun.config, "2027-02-02");
  // Null rate/level must render blank, never throw.
  const proofReceipt = improved.stages.find((s) => s.id === "proof").receipt;
  proofReceipt.abilities[0].ratePerWeek = null;
  proofReceipt.abilities[0].level = null;
  const screens = gripScreens({ real, improved, flat, progressEvaluation });
  const lines = (id) => Object.fromEntries(screens.find((s) => s.id === id).lines);
  const improvedLines = lines("fixture-retest-improved");
  assert.equal(improvedLines["Guarantee credit eligible"], "false");
  assert.equal(improvedLines["Premium completion amount (fixture minor units)"],
    String(FIXTURE_PRICE));
  assert.equal(improvedLines["Written Fix count"], "1");
  assert.match(improvedLines["Proof level (right_hold_seconds)"], /blank/);
  assert.ok("Proof level (left_hold_seconds)" in improvedLines);
  assert.match(improvedLines["Aggregate proof"], /level blank/);
  const flatLines = lines("fixture-retest-flat-claim");
  assert.equal(flatLines["Guarantee credit eligible"], "true");
  assert.equal(flatLines["Guarantee additional (fixture minor units)"],
    String(FIXTURE_PRICE));
  assert.equal(flatLines["Credit balance (fixture minor units)"], String(FIXTURE_PRICE));
  const progressLines = lines("fixture-progress");
  assert.equal(progressLines["Counted weeks still needed"], "4");
  assert.equal(progressLines["Calendar blocks left in window (incl. current)"], "6");
  assert.ok(real.seams.some((s) => s.includes("engine level only")));
  assert.ok(improved.seams.some((s) => s.includes("deadline prose")));
});

test("regression: mixed-timestamp 48h fallback is conservative in both mirrors", () => {
  // Finish 2027-02-28; last counted session 2027-02-27 in every case.
  const withLastSession = (lastSessions) => applyGripEvents(withBaseline(), config, [
    ...countedSessions([], 2, 7),
    session("s7a", "2027-02-23"),
    ...lastSessions,
  ]).state;

  // Mirror A: session timestamped 23:00, retest date-only two
  // calendar days later could be ~25 hours after the session.
  const sessionTimed = withLastSession([
    session("s7b", "2027-02-27", { atIso: "2027-02-27T23:00:00Z" }),
  ]);
  const mirrorA = applyGripEvent(sessionTimed, config,
    retestEvent({ eventId: "r-mixed-a", date: "2027-03-01" }));
  assert.equal(mirrorA.receipt.status, "rejected-retest-too-soon-after-session");
  // Valid mixed case: three calendar days guarantees the gap.
  const mirrorAValid = applyGripEvent(sessionTimed, config,
    retestEvent({ eventId: "r-mixed-a-valid", date: "2027-03-02" }));
  assert.equal(mirrorAValid.receipt.status, "retest-recorded");

  // Mirror B: session date-only (could be late that day), retest
  // timestamped early two calendar days later.
  const sessionDateOnly = withLastSession([session("s7b", "2027-02-27")]);
  const mirrorB = applyGripEvent(sessionDateOnly, config, retestEvent({
    eventId: "r-mixed-b", date: "2027-03-01", atIso: "2027-03-01T00:30:00Z",
  }));
  assert.equal(mirrorB.receipt.status, "rejected-retest-too-soon-after-session");
  const mirrorBValid = applyGripEvent(sessionDateOnly, config, retestEvent({
    eventId: "r-mixed-b-valid", date: "2027-03-02", atIso: "2027-03-02T00:30:00Z",
  }));
  assert.equal(mirrorBValid.receipt.status, "retest-recorded");

  // A date-only counted session on the last counted date makes that
  // day's last-session time unknown even beside a timestamped one,
  // in either logging order: presence is mixed, not exact.
  const sameDayUnknown = withLastSession([
    session("s7b", "2027-02-27"),
    session("s7c", "2027-02-27", { atIso: "2027-02-27T10:00:00Z" }),
  ]);
  assert.equal(
    evaluateGrip(sameDayUnknown, config, "2027-02-28").lastCountedSessionAtIso, null);
  const sameDayRetest = applyGripEvent(sameDayUnknown, config, retestEvent({
    eventId: "r-mixed-same-day", date: "2027-03-01", atIso: "2027-03-01T10:00:00Z",
  }));
  assert.equal(sameDayRetest.receipt.status, "rejected-retest-too-soon-after-session");

  // Unchanged: neither timestamp keeps the two-calendar-day rule,
  // and both timestamps stay exact (47h59 rejects).
  const neither = applyGripEvent(sessionDateOnly, config,
    retestEvent({ eventId: "r-neither", date: "2027-03-01" }));
  assert.equal(neither.receipt.status, "retest-recorded");
  const bothTimed = withLastSession([
    session("s7b", "2027-02-27", { atIso: "2027-02-27T10:00:00Z" }),
  ]);
  const justShort = applyGripEvent(bothTimed, config, retestEvent({
    eventId: "r-4759", date: "2027-03-01", atIso: "2027-03-01T09:59:00Z",
  }));
  assert.equal(justShort.receipt.status, "rejected-retest-too-soon-after-session");
});

test("regression: offset atIso is malformed; UTC Z contract holds the 48h gap", () => {
  // Finish 2027-02-28; last counted session date 2027-02-27.
  const withLastSession = (lastSessions) => applyGripEvents(withBaseline(), config, [
    ...countedSessions([], 2, 7),
    session("s7a", "2027-02-23"),
    ...lastSessions,
  ]).state;

  // Manifestation 1: same-day sessions 20:00Z and 23:00+14:00
  // (= 09:00Z). Lexical selection picked the offset string as the
  // last session, so a retest 38h after the real last session
  // recorded. Now the offset form is malformed and consumes
  // nothing; the corrected replay (converted to 09:00Z) records,
  // last-session selection stays 20:00Z, and the gap is exact.
  const beforeOffset = withLastSession([
    session("s7b", "2027-02-27", { atIso: "2027-02-27T20:00:00Z" }),
  ]);
  const offsetSession = session("s7c", "2027-02-27", {
    atIso: "2027-02-27T23:00:00+14:00",
  });
  assert.throws(() => applyGripEvent(beforeOffset, config, offsetSession),
    /atIso must be a UTC ISO timestamp ending in Z/);
  assert.equal(beforeOffset.processedEvents["ev-s7c"], undefined);
  const corrected = applyGripEvent(beforeOffset, config, session("s7c", "2027-02-27", {
    atIso: "2027-02-27T09:00:00Z",
  }));
  assert.equal(corrected.receipt.status, "session-logged");
  assert.equal(corrected.duplicate, false);
  assert.equal(
    evaluateGrip(corrected.state, config, "2027-02-28").lastCountedSessionAtIso,
    "2027-02-27T20:00:00Z");
  const tooSoon = applyGripEvent(corrected.state, config, retestEvent({
    eventId: "r-offset-38h", date: "2027-03-01", atIso: "2027-03-01T10:00:00Z",
  }));
  assert.equal(tooSoon.receipt.status, "rejected-retest-too-soon-after-session");
  const exact48 = applyGripEvent(corrected.state, config, retestEvent({
    eventId: "r-offset-48h", date: "2027-03-01", atIso: "2027-03-01T20:00:00Z",
  }));
  assert.equal(exact48.receipt.status, "retest-recorded");

  // Manifestation 2: date-only session 2027-02-27, retest dated
  // 2027-03-02 at 00:30+14:00 (= 2027-03-01 10:30Z). The written
  // three-day mixed gap recorded though the real gap could be
  // ~35h. Now malformed, consuming nothing; converted to its UTC
  // date/time it is a two-day mixed gap and rejects, while a true
  // three-day mixed retest still records.
  const dateOnly = withLastSession([session("s7b", "2027-02-27")]);
  const offsetRetest = retestEvent({
    eventId: "r-offset-mixed", date: "2027-03-02",
    atIso: "2027-03-02T00:30:00+14:00",
  });
  assert.throws(() => applyGripEvent(dateOnly, config, offsetRetest),
    /atIso must be a UTC ISO timestamp ending in Z/);
  assert.equal(dateOnly.processedEvents["r-offset-mixed"], undefined);
  assert.equal(dateOnly.retest, null);
  const converted = applyGripEvent(dateOnly, config, retestEvent({
    eventId: "r-offset-mixed", date: "2027-03-01",
    atIso: "2027-03-01T10:30:00Z",
  }));
  assert.equal(converted.receipt.status, "rejected-retest-too-soon-after-session");
  const mixedThreeDay = applyGripEvent(dateOnly, config, retestEvent({
    eventId: "r-mixed-3day", date: "2027-03-02", atIso: "2027-03-02T00:30:00Z",
  }));
  assert.equal(mixedThreeDay.receipt.status, "retest-recorded");
  // Neither timestamp keeps the two-calendar-day rule.
  const neither = applyGripEvent(dateOnly, config,
    retestEvent({ eventId: "r-neither-2day", date: "2027-03-01" }));
  assert.equal(neither.receipt.status, "retest-recorded");

  // Same malformed class: +00:00 offset, timezone-less (host-local
  // parse), lowercase z, and T24:00 rollover all throw and consume
  // nothing.
  for (const atIso of [
    "2027-02-27T20:00:00+00:00",
    "2027-02-27T20:00:00",
    "2027-02-27T20:00:00z",
    "2027-02-27T24:00:00Z",
  ]) {
    const fresh = withBaseline();
    assert.throws(
      () => applyGripEvent(fresh, config, session("sx", "2027-02-27", { atIso })),
      /atIso/);
    assert.equal(fresh.processedEvents["ev-sx"], undefined);
    assert.equal(fresh.sessions.length, 0);
  }

  // Variable-precision Z forms order by parsed instant, not
  // lexically: T10:00Z is earlier than T10:00:30Z though the
  // string compares greater.
  const precision = withLastSession([
    session("s7b", "2027-02-27", { atIso: "2027-02-27T10:00:30Z" }),
    session("s7c", "2027-02-27", { atIso: "2027-02-27T10:00Z" }),
  ]);
  assert.equal(
    evaluateGrip(precision, config, "2027-02-28").lastCountedSessionAtIso,
    "2027-02-27T10:00:30Z");
});

test("regression: boundary-symptom retest obeys finish/window ordering", () => {
  // Pre-finish: transient ordering artifact, eventId not consumed;
  // replaying the same event after the finish lands postpones.
  const boundaryEvent = retestEvent({
    eventId: "r-boundary", date: "2027-03-03", boundarySymptoms: true,
  });
  const preFinish = applyGripEvent(withBaseline(), config, boundaryEvent);
  assert.equal(preFinish.receipt.status, "rejected-not-finished");
  assert.equal(preFinish.receipt.eventIdConsumed, false);
  assert.equal(preFinish.state.processedEvents["r-boundary"], undefined);
  assert.equal(preFinish.state.retest, null);
  const finished = applyGripEvents(preFinish.state, config,
    countedSessions([], 2, 8)).state;
  const replayed = applyGripEvent(finished, config, boundaryEvent);
  assert.equal(replayed.receipt.status, "postponed-boundary-symptoms");
  assert.equal(replayed.receipt.values, null);
  assert.equal(replayed.duplicate, false);
  assert.equal(replayed.state.retest, null);

  // After the window closes (2027-03-14): too-late, event consumed.
  const current = finishedState();
  const lateEvent = retestEvent({
    eventId: "r-boundary-late", date: "2027-03-15", boundarySymptoms: true,
  });
  const late = applyGripEvent(current, config, lateEvent);
  assert.equal(late.receipt.status, "rejected-retest-too-late");
  assert.ok(late.state.processedEvents["r-boundary-late"]);
  const lateReplay = applyGripEvent(late.state, config, lateEvent);
  assert.equal(lateReplay.duplicate, true);
  assert.equal(lateReplay.receipt.status, "rejected-retest-too-late");

  // Inside the valid window: postpones, never zero, and a later
  // normal retest still records.
  const inside = applyGripEvent(current, config, retestEvent({
    eventId: "r-boundary-inside", date: "2027-03-03", boundarySymptoms: true,
  }));
  assert.equal(inside.receipt.status, "postponed-boundary-symptoms");
  assert.equal(inside.receipt.values, null);
  assert.equal(inside.state.retest, null);
  const after = applyGripEvent(inside.state, config,
    retestEvent({ eventId: "r-after-boundary", date: "2027-03-04" }));
  assert.equal(after.receipt.status, "retest-recorded");
});
