import assert from "node:assert/strict";
import test from "node:test";

import {
  WINBACK_ANGLE_CONFIG,
  validateWinbackAngleConfig,
} from "./config.mjs";
import { createWinbackLedger } from "./winback.mjs";

const tap = (over = {}) => ({
  eventId: "tap-1",
  personId: "person-1",
  segment: "price",
  tappedOn: "2026-02-01",
  ...over,
});
const resolve = (ledger, over = {}) =>
  ledger.resolveNextStep({
    personId: "person-1",
    trialState: "expired_nonbuyer",
    asOf: "2026-02-02",
    ...over,
  });

test("config: shipped profile valid; open decisions gated null; copy/price refs null", () => {
  assert.deepEqual(validateWinbackAngleConfig(WINBACK_ANGLE_CONFIG), []);
  const w = WINBACK_ANGLE_CONFIG.winback;
  assert.equal(w.openDecisions.winbackShape, null);
  assert.equal(w.openDecisions.beginnerOnrampShape, null);
  assert.equal(w.openDecisions.trialCompleterPrice, null);
  assert.equal(w.openDecisions.customerCopy, null);
  for (const route of Object.values(w.routes)) {
    assert.equal(route.actionKind, "link");
    assert.equal(route.discount, null);
    assert.equal(route.copyRef, null);
    assert.equal(route.priceRef, null);
  }
});

test("config validation rejects discount, forbidden offer/price, reply actions, medical advice", () => {
  const clone = () => structuredClone(WINBACK_ANGLE_CONFIG);
  let c = clone();
  c.winback.routes.price.discount = { percent: 10 };
  assert.ok(validateWinbackAngleConfig(c).some((e) => e.includes("discount")));

  c = clone();
  c.winback.routes.price.offerId = "trial_first_block";
  assert.ok(validateWinbackAngleConfig(c).some((e) => e.includes("forbidden")));

  c = clone();
  c.winback.routes.price.priceAmount = 147;
  assert.ok(validateWinbackAngleConfig(c).some((e) => e.includes("no amount")));

  c = clone();
  c.winback.routes.forgot.actionKind = "reply";
  assert.ok(validateWinbackAngleConfig(c).some((e) => e.includes("zero-contact")));

  c = clone();
  c.winback.routes.health_concern.medicalAdvice = true;
  assert.ok(validateWinbackAngleConfig(c).some((e) => e.includes("medicalAdvice")));

  c = clone();
  c.winback.routes.health_concern.salesPitch = true;
  assert.ok(validateWinbackAngleConfig(c).some((e) => e.includes("safety seam")));
});

test("config validation: on-ramp only from beginner segment, post-refusal only; every segment routed", () => {
  const clone = () => structuredClone(WINBACK_ANGLE_CONFIG);
  let c = clone();
  c.winback.routes.price.offerId = "starter";
  assert.ok(validateWinbackAngleConfig(c).some((e) => e.includes("beginner on-ramp")));

  c = clone();
  c.winback.routes.beginner_not_ready.placement = "in_trial_equal";
  assert.ok(validateWinbackAngleConfig(c).some((e) => e.includes("post_refusal_only")));

  c = clone();
  delete c.winback.routes.time;
  assert.ok(validateWinbackAngleConfig(c).some((e) => e.includes("one next step each")));

  c = clone();
  c.winback.routes.unknown_segment = c.winback.routes.other;
  assert.ok(validateWinbackAngleConfig(c).some((e) => e.includes("not a known segment")));
});

test("each tapped segment routes to exactly one link next step", () => {
  const expected = {
    beginner_not_ready: "beginner_onramp",
    price: "installments_at_list",
    time: "duration_fit",
    equipment: "equipment_fit",
    form_confidence: "form_first_practice",
    health_concern: "safety_information_seam",
    forgot: "proof_recap_choice",
    other: "value_nurture",
  };
  for (const [segment, routeId] of Object.entries(expected)) {
    const ledger = createWinbackLedger();
    ledger.recordReasonTap(tap({ segment }));
    const r = resolve(ledger);
    assert.equal(r.status, "routed", segment);
    assert.equal(r.routeId, routeId, segment);
    assert.equal(r.primaryAction.kind, "link", segment);
    assert.equal(r.primaryAction.copyRef, null, segment);
    assert.equal(r.discount, null, segment);
    assert.equal(r.priceRef, null, segment);
    assert.equal(r.simulationOnly, true, segment);
    assert.equal(r.copyStatus, "gated_null", segment);
  }
});

test("starter only for beginner after refusal/expiry, never equal in-trial", () => {
  const ledger = createWinbackLedger();
  ledger.recordReasonTap(tap({ segment: "beginner_not_ready" }));
  const inTrial = resolve(ledger, { trialState: "in_trial" });
  assert.equal(inTrial.status, "not_routable_yet");
  assert.equal(inTrial.primaryAction, null);
  assert.equal(resolve(ledger, { trialState: "declined" }).offerId, "starter");
  assert.equal(resolve(ledger).offerId, "starter");

  // No other segment ever resolves to the on-ramp.
  for (const segment of WINBACK_ANGLE_CONFIG.winback.segments) {
    if (segment === "beginner_not_ready") continue;
    const l = createWinbackLedger();
    l.recordReasonTap(tap({ segment }));
    assert.notEqual(resolve(l).offerId, "starter", segment);
  }
});

test("no tap, no guessed segment: reason prompt only", () => {
  const ledger = createWinbackLedger();
  const r = resolve(ledger);
  assert.equal(r.status, "reason_needed");
  assert.equal(r.segment, null);
  assert.equal(r.routeId, "reason_tap_prompt");
  assert.equal(r.offerId, null);
  assert.equal(ledger.report().noReasonTapped, 0); // not yet a known person
});

test("health concern: safety seam in any state, no pitch/offer/advice, sales suppressed", () => {
  const ledger = createWinbackLedger();
  ledger.recordReasonTap(tap({ segment: "health_concern" }));
  for (const trialState of ["in_trial", "declined", "expired_nonbuyer", "buyer", "member"]) {
    const r = resolve(ledger, { trialState });
    assert.equal(r.routeId, "safety_information_seam", trialState);
    assert.equal(r.salesPitch, false, trialState);
    assert.equal(r.offerId, null, trialState);
    assert.equal(r.medicalAdvice, false, trialState);
  }
  const elig = ledger.touchEligibility({
    personId: "person-1",
    trialState: "expired_nonbuyer",
    asOf: "2026-02-02",
  });
  assert.equal(elig.eligible, true);
  assert.equal(elig.reason, "safety_seam_not_a_sales_touch");
  // Recording the safety touch consumes no sales cap.
  const rec = ledger.recordTouch({
    eventId: "touch-1",
    personId: "person-1",
    trialState: "expired_nonbuyer",
    touchedOn: "2026-02-02",
  });
  assert.equal(rec.status, "touch_recorded");
  assert.equal(rec.salesTouches, 0);
});

test("suppression wins over safety; buyers/members exit sales routing", () => {
  const ledger = createWinbackLedger();
  ledger.recordReasonTap(tap({ segment: "health_concern" }));
  ledger.recordOutcome({ eventId: "out-1", personId: "person-1", kind: "opted_out", on: "2026-02-03" });
  assert.equal(resolve(ledger, { asOf: "2026-02-03" }).status, "suppressed");
  assert.equal(resolve(ledger, { asOf: "2026-02-03" }).primaryAction, null);

  const l2 = createWinbackLedger();
  l2.recordReasonTap(tap({ segment: "price" }));
  assert.equal(resolve(l2, { trialState: "buyer" }).status, "exited");
  l2.recordOutcome({ eventId: "out-1", personId: "person-1", kind: "bought", on: "2026-02-03" });
  assert.equal(resolve(l2, { asOf: "2026-02-03" }).status, "exited");
  // A later outcome never resurrects or reclassifies.
  l2.recordOutcome({ eventId: "out-2", personId: "person-1", kind: "suppressed", on: "2026-02-04" });
  assert.equal(l2.snapshotPerson("person-1").outcome.kind, "bought");
});

test("latest tap wins; out-of-order older tap never overwrites", () => {
  const ledger = createWinbackLedger();
  ledger.recordReasonTap(tap({ segment: "price", tappedOn: "2026-02-10" }));
  ledger.recordReasonTap(tap({ eventId: "tap-2", segment: "time", tappedOn: "2026-02-01" }));
  assert.equal(resolve(ledger, { asOf: "2026-02-10" }).segment, "price");
  ledger.recordReasonTap(tap({ eventId: "tap-3", segment: "forgot", tappedOn: "2026-02-10" }));
  assert.equal(resolve(ledger, { asOf: "2026-02-10" }).segment, "forgot"); // same-day tie: latest recorded
  assert.equal(ledger.snapshotPerson("person-1").taps.length, 3);
});

test("cooldown and caps gate sales touches; refused touches are recorded as refused", () => {
  const ledger = createWinbackLedger();
  ledger.recordReasonTap(tap({ segment: "price" }));
  const touch = (eventId, touchedOn) =>
    ledger.recordTouch({ eventId, personId: "person-1", trialState: "expired_nonbuyer", touchedOn });
  assert.equal(touch("t1", "2026-02-02").status, "touch_recorded");
  const tooSoon = touch("t2", "2026-02-06"); // 4 days < 5-day cooldown
  assert.equal(tooSoon.status, "touch_refused");
  assert.equal(tooSoon.reason, "cooldown");
  assert.equal(touch("t3", "2026-02-07").status, "touch_recorded"); // exactly 5
  assert.equal(touch("t4", "2026-02-12").status, "touch_recorded");
  const capped = touch("t5", "2026-02-17");
  assert.equal(capped.status, "touch_refused");
  assert.equal(capped.reason, "touch_cap_total_reached");
  assert.equal(ledger.snapshotPerson("person-1").touches.length, 3);
});

test("window cap binds independently of total cap", () => {
  const config = structuredClone(WINBACK_ANGLE_CONFIG);
  config.winback.contact.maxTouchesTotal = 10;
  config.winback.contact.maxTouchesPerWindow = 2;
  config.winback.contact.windowDays = 30;
  const ledger = createWinbackLedger(config);
  ledger.recordReasonTap(tap({ segment: "forgot" }));
  const touch = (eventId, touchedOn) =>
    ledger.recordTouch({ eventId, personId: "person-1", trialState: "declined", touchedOn });
  assert.equal(touch("t1", "2026-02-02").status, "touch_recorded");
  assert.equal(touch("t2", "2026-02-07").status, "touch_recorded");
  assert.equal(touch("t3", "2026-02-12").reason, "touch_cap_window_reached");
  // After the window slides past both touches, eligible again.
  assert.equal(touch("t4", "2026-03-10").status, "touch_recorded");
});

test("idempotent: replayed/mutated/cross-method eventIds are no-ops; thrown calls consume nothing", () => {
  const ledger = createWinbackLedger();
  const first = ledger.recordReasonTap(tap());
  assert.deepEqual(ledger.recordReasonTap(tap({ segment: "time" })), first);
  assert.equal(resolve(ledger).segment, "price");
  // Cross-method replay of the same eventId.
  const cross = ledger.recordOutcome({
    eventId: "tap-1",
    personId: "person-1",
    kind: "bought",
    on: "2026-02-03",
  });
  assert.deepEqual(cross, first);
  assert.equal(ledger.snapshotPerson("person-1").outcome, null);
  // A thrown call consumes nothing: the id stays usable.
  assert.throws(() => ledger.recordReasonTap(tap({ eventId: "tap-9", segment: "nope" })));
  assert.equal(ledger.recordReasonTap(tap({ eventId: "tap-9", segment: "time", tappedOn: "2026-02-05" })).status, "reason_tapped");
});

test("profile mismatch throws; receipts/snapshots are copies", () => {
  const ledger = createWinbackLedger();
  assert.throws(() => ledger.recordReasonTap(tap({ profileId: "profile-2" })), /profileId mismatch/);
  ledger.recordReasonTap(tap());
  const snap = ledger.snapshotPerson("person-1");
  snap.taps.length = 0;
  snap.suppressed = true;
  assert.equal(ledger.snapshotPerson("person-1").taps.length, 1);
  assert.equal(ledger.snapshotPerson("person-1").suppressed, false);
});

test("invalid inputs throw: bad segment/state/date", () => {
  const ledger = createWinbackLedger();
  assert.throws(() => ledger.recordReasonTap(tap({ segment: "income" })));
  assert.throws(() => ledger.recordReasonTap(tap({ tappedOn: "2026-02-30" })));
  assert.throws(() => resolve(ledger, { trialState: "unknown" }));
  assert.throws(() => resolve(ledger, { asOf: "02/02/2026" }));
});

test("report: segment mix counts taps only, never guesses", () => {
  const ledger = createWinbackLedger();
  ledger.recordReasonTap(tap());
  ledger.recordReasonTap(tap({ eventId: "tap-2", personId: "person-2", segment: "beginner_not_ready" }));
  ledger.recordOutcome({ eventId: "out-1", personId: "person-3", kind: "joined", on: "2026-02-03" });
  const report = ledger.report();
  assert.equal(report.people, 3);
  assert.equal(report.bySegment.price, 1);
  assert.equal(report.bySegment.beginner_not_ready, 1);
  assert.equal(report.noReasonTapped, 1);
  assert.equal(report.exited, 1);
});

test("audit regressions: as-of taps/outcomes, safety cooldown, any-touch cooldown, no route amount", () => {
  const c = structuredClone(WINBACK_ANGLE_CONFIG);
  c.winback.routes.price.priceAmount = 763;
  assert.ok(validateWinbackAngleConfig(c).length > 0);

  const ledger = createWinbackLedger();
  ledger.recordReasonTap(tap({ tappedOn: "2026-03-01" }));
  assert.equal(resolve(ledger, { asOf: "2026-02-01" }).status, "reason_needed");
  ledger.recordOutcome({ eventId: "out-1", personId: "person-1", kind: "bought", on: "2026-04-01" });
  assert.equal(resolve(ledger, { asOf: "2026-03-15" }).status, "routed");
  assert.equal(resolve(ledger, { asOf: "2026-04-01" }).status, "exited");

  const l2 = createWinbackLedger();
  l2.recordReasonTap(tap({ segment: "health_concern" }));
  const touch = (eventId, touchedOn) =>
    l2.recordTouch({ eventId, personId: "person-1", trialState: "expired_nonbuyer", touchedOn });
  assert.equal(touch("t1", "2026-02-02").status, "touch_recorded");
  assert.equal(touch("t2", "2026-02-03").status, "touch_refused");
  l2.recordReasonTap(tap({ eventId: "tap-2", segment: "price", tappedOn: "2026-02-03" }));
  assert.equal(touch("t3", "2026-02-04").status, "touch_refused"); // cooldown from safety touch
  assert.equal(touch("t4", "2026-02-07").status, "touch_recorded");
});
