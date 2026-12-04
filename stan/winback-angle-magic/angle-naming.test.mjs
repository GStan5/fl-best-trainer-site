import assert from "node:assert/strict";
import test from "node:test";

import { WINBACK_ANGLE_CONFIG } from "./config.mjs";
import { createAngleRegistry } from "./angle-registry.mjs";
import {
  createNamingRegistry,
  validateNameCandidate,
} from "./naming-registry.mjs";

test("angle seed: live only, 11 selectable, pending approval never selectable, launch gated", () => {
  const registry = createAngleRegistry();
  const report = registry.report();
  assert.equal(report.angles, 12);
  assert.equal(report.selectable, 11);
  assert.equal(report.pendingApproval, 1);
  assert.equal(report.launchAngles, 0);
  assert.equal(report.launchCopyStatus, "gated_null");
  assert.equal(registry.getAngle("ANG-012").selectable, false);
  assert.equal(registry.getAngle("ANG-001").angleTag, "dream_future_self");
  assert.equal(registry.listSelectableAngles({ offerId: "guide" }).length, 3);
  assert.equal(
    registry.listSelectableAngles().some((a) => a.angleId === "ANG-012"),
    false,
  );
});

test("likelihood angles need proof; tag must match what_when_who", () => {
  const registry = createAngleRegistry();
  const base = {
    angleId: "ANG-100",
    offerId: "guide",
    what: "likelihood",
    when: "future",
    who: "kids",
    text: "fixture words",
    proofRef: null,
    approvalStatus: "approved",
    liveOrLaunch: "live",
    status: "active",
  };
  assert.throws(
    () => registry.registerAngle({ eventId: "a1", angle: base }),
    /proofRef is required/,
  );
  assert.throws(
    () =>
      registry.registerAngle({
        eventId: "a2",
        angle: { ...base, proofRef: "proof-ref", angleTag: "dream_future_kids" },
      }),
    /angleTag must equal/,
  );
  const ok = registry.registerAngle({
    eventId: "a3",
    angle: { ...base, proofRef: "proof-ref", approvalRef: "ref:approval", angleTag: "likelihood_future_kids" },
  });
  assert.equal(ok.selectable, true);
  assert.equal(ok.angle.angleTag, "likelihood_future_kids");
});

test("launch copy gated: launch angles and launch offers cannot register", () => {
  const registry = createAngleRegistry();
  const base = {
    angleId: "ANG-200",
    offerId: "guide",
    what: "dream",
    when: "future",
    who: "self",
    text: "fixture",
    proofRef: null,
    approvalStatus: "approved",
    liveOrLaunch: "launch",
    status: "active",
  };
  assert.throws(() => registry.registerAngle({ eventId: "a1", angle: base }), /gated/);
  assert.throws(
    () =>
      registry.registerAngle({
        eventId: "a2",
        angle: { ...base, liveOrLaunch: "live", offerId: "flagship" },
      }),
    /launch offer/,
  );
  // With launch copy supplied (a decided config), registration opens.
  const config = structuredClone(WINBACK_ANGLE_CONFIG);
  config.angle.launchCopy = { decidedRef: "launch-decision-ref" };
  const open = createAngleRegistry(config);
  assert.equal(
    open.registerAngle({ eventId: "a1", angle: { ...base, offerId: "flagship", approvalRef: "ref:approval" } }).status,
    "angle_registered",
  );
});

test("duplicate angle id and duplicate words for an offer are rejected", () => {
  const registry = createAngleRegistry();
  const dupe = { ...WINBACK_ANGLE_CONFIG.angle.angles[0] };
  assert.throws(() => registry.registerAngle({ eventId: "a1", angle: dupe }), /already registered/);
  assert.throws(
    () => registry.registerAngle({ eventId: "a2", angle: { ...dupe, angleId: "ANG-999" } }),
    /already registered as ANG-001/,
  );
});

test("source tagging: known cell, unknown blank, guide inherits arriving cell, gated not live", () => {
  const registry = createAngleRegistry();
  assert.equal(registry.tagSource({ sourceId: "blog_search" }).coreFourCell, "cold_1_to_many");
  const unknown = registry.tagSource({ sourceId: "mystery" });
  assert.equal(unknown.coreFourCell, null);
  assert.equal(unknown.status, "unknown_source");
  assert.equal(registry.tagSource({}).coreFourCell, null);
  const inherited = registry.tagSource({
    sourceId: "guide_start",
    arrivingSourceId: "referral_share",
  });
  assert.equal(inherited.coreFourCell, "warm_1_to_1");
  assert.equal(inherited.inheritedFrom, "referral_share");
  assert.equal(registry.tagSource({ sourceId: "guide_start" }).coreFourCell, "cold_1_to_many");
  assert.equal(registry.tagSource({ sourceId: "paid_ads" }).live, false);
  assert.equal(registry.tagSource({ sourceId: "gbp_local" }).sourceStatus, "proposed");
  assert.equal(registry.tagSource({ sourceId: "partner_share" }).live, false);
});

test("scoreboard judges buyers not views; single-dot below minimum; no winner on tie", () => {
  const registry = createAngleRegistry();
  const board = registry.scoreboard({
    denominatorKind: "landing_visitors",
    rows: [
      { id: "v1", denominator: 200, buyers: 10, views: 100000 },
      { id: "v2", denominator: 200, buyers: 20, views: 5 },
      { id: "v3", denominator: 99, buyers: 99, views: 99 },
    ],
  });
  assert.equal(board.judgedBy, "buyers");
  assert.equal(board.winner, "v2"); // views and the unreadable row never win
  const v3 = board.rows.find((r) => r.id === "v3");
  assert.equal(v3.rateStatus, "single_dot");
  assert.equal(v3.buyerRate, null);
  assert.equal(v3.buyers, 99); // counts may show

  const tie = registry.scoreboard({
    denominatorKind: "leads",
    rows: [
      { id: "a", denominator: 100, buyers: 5 },
      { id: "b", denominator: 200, buyers: 10 },
    ],
  });
  assert.equal(tie.winner, null);
  // Exactly at the minimum sample is readable.
  assert.equal(tie.rows[0].rateStatus, "readable");
});

test("scoreboard rejects mixed denominators, buyers over denominator, duplicate rows", () => {
  const registry = createAngleRegistry();
  assert.throws(
    () =>
      registry.scoreboard({
        denominatorKind: "leads",
        rows: [{ id: "a", denominator: 100, buyers: 1, denominatorKind: "landing_visitors" }],
      }),
    /never mix denominators/,
  );
  assert.throws(
    () => registry.scoreboard({ denominatorKind: "leads", rows: [{ id: "a", denominator: 10, buyers: 11 }] }),
    /may not exceed/,
  );
  assert.throws(
    () =>
      registry.scoreboard({
        denominatorKind: "leads",
        rows: [
          { id: "a", denominator: 100, buyers: 1 },
          { id: "a", denominator: 100, buyers: 2 },
        ],
      }),
    /duplicate/,
  );
});

test("variants need a real angle tag before any test; test order is headline first", () => {
  const registry = createAngleRegistry();
  assert.throws(
    () =>
      registry.registerVariant({
        eventId: "v1",
        variant: { variantId: "x", surface: "/start", angleTag: "bogus_tag_here" },
      }),
    /what_when_who/,
  );
  const ok = registry.registerVariant({
    eventId: "v2",
    variant: { variantId: "start-h1-v2", surface: "/start", angleTag: "ease_present_self" },
  });
  assert.deepEqual(ok.testOrder, ["headline", "image", "subheadline"]);
  assert.throws(
    () =>
      registry.registerVariant({
        eventId: "v3",
        variant: { variantId: "start-h1-v1", surface: "/start", angleTag: "dream_future_self" },
      }),
    /already registered/,
  );
});

const candidate = (over = {}) => ({
  candidateId: "cand-a",
  offerRef: "offer-ref-1",
  parts: {
    magnet_reason_why: "ref:reason",
    avatar: "ref:avatar",
    goal: "ref:goal",
    container: "ref:container",
  },
  partOrder: ["magnet_reason_why", "avatar", "goal", "container"],
  assembledNameRef: null,
  ...over,
});

test("naming registry ships empty and gated; no invented names", () => {
  const registry = createNamingRegistry();
  const report = registry.report();
  assert.equal(report.candidates.length, 0);
  assert.equal(report.launchNamesStatus, "gated_null");
  assert.equal(WINBACK_ANGLE_CONFIG.naming.launchNames, null);
});

test("candidate validation: 3-5 known parts, exact order, no price, draft without copy", () => {
  const registry = createNamingRegistry();
  const ok = registry.registerCandidate({ eventId: "n1", candidate: candidate() });
  assert.equal(ok.candidate.partCount, 4);
  assert.equal(ok.candidate.status, "draft_copy_owed");

  const bad = (c) => validateNameCandidate(c, WINBACK_ANGLE_CONFIG).errors;
  assert.ok(bad(candidate({ parts: { avatar: "r", goal: "r" }, partOrder: ["avatar", "goal"] })).some((e) => e.includes("3-5 parts")));
  assert.ok(bad(candidate({ parts: { ...candidate().parts, slogan: "r" }, partOrder: [...candidate().partOrder, "slogan"] })).some((e) => e.includes("not a known naming component")));
  assert.ok(bad(candidate({ partOrder: ["avatar", "goal"] })).some((e) => e.includes("exactly the parts")));
  assert.ok(bad(candidate({ priceAmount: 10 })).some((e) => e.includes("must not carry a price")));
  assert.ok(bad(candidate({ parts: { ...candidate().parts, goal: "" } })).some((e) => e.includes("non-empty ref")));
});

test("interval plus quantified claim is flagged for compliance review, not approved", () => {
  const c = candidate({
    parts: { avatar: "r", goal: "r", interval: "r", container: "r" },
    partOrder: ["avatar", "goal", "interval", "container"],
    quantifiedClaim: true,
  });
  const { errors, warnings } = validateNameCandidate(c, WINBACK_ANGLE_CONFIG);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, ["interval_plus_quantified_claim_needs_compliance_review"]);
  const noClaim = validateNameCandidate({ ...c, quantifiedClaim: false }, WINBACK_ANGLE_CONFIG);
  assert.deepEqual(noClaim.warnings, []);
});

test("name test: 2-3 candidates, same offer, winner by buyers becomes control once", () => {
  const registry = createNamingRegistry();
  registry.registerCandidate({
    eventId: "n1",
    candidate: candidate({ assembledNameRef: "ref:name-a" }),
  });
  registry.registerCandidate({
    eventId: "n2",
    candidate: candidate({ candidateId: "cand-b", assembledNameRef: "ref:name-b" }),
  });
  assert.throws(
    () => registry.openTest({ eventId: "t0", offerRef: "offer-ref-1", candidateIds: ["cand-a"] }),
    /2-3 candidates/,
  );
  registry.openTest({ eventId: "t1", offerRef: "offer-ref-1", candidateIds: ["cand-a", "cand-b"] });
  // Single-dot rows declare no control.
  const early = registry.judgeTest({
    eventId: "j1",
    offerRef: "offer-ref-1",
    denominatorKind: "leads",
    rows: [
      { candidateId: "cand-a", denominator: 50, buyers: 50, views: 9999 },
      { candidateId: "cand-b", denominator: 50, buyers: 0, views: 1 },
    ],
  });
  assert.equal(early.status, "no_control_yet");
  assert.equal(early.controlId, null);
  const decided = registry.judgeTest({
    eventId: "j2",
    offerRef: "offer-ref-1",
    denominatorKind: "leads",
    rows: [
      { candidateId: "cand-a", denominator: 200, buyers: 10 },
      { candidateId: "cand-b", denominator: 200, buyers: 30 },
    ],
  });
  assert.equal(decided.status, "control_decided");
  assert.equal(decided.controlId, "cand-b");
  // A decided control is never silently replaced or re-judged.
  assert.throws(
    () => registry.openTest({ eventId: "t2", offerRef: "offer-ref-1", candidateIds: ["cand-a", "cand-b"] }),
    /control is already decided/,
  );
  assert.throws(
    () =>
      registry.judgeTest({
        eventId: "j3",
        offerRef: "offer-ref-1",
        denominatorKind: "leads",
        rows: [
          { candidateId: "cand-a", denominator: 200, buyers: 200 },
          { candidateId: "cand-b", denominator: 200, buyers: 0 },
        ],
      }),
    /already decided/,
  );
});

test("sub-items named the same way; cross-offer candidates cannot test together", () => {
  const registry = createNamingRegistry();
  registry.registerCandidate({
    eventId: "n1",
    candidate: candidate({ candidateId: "sub-a", offerRef: "sub-item-1", parentOfferRef: "offer-ref-1" }),
  });
  registry.registerCandidate({ eventId: "n2", candidate: candidate() });
  assert.throws(
    () => registry.openTest({ eventId: "t1", offerRef: "offer-ref-1", candidateIds: ["cand-a", "sub-a"] }),
    /different offer/,
  );
});

test("naming idempotency and duplicate assembled name rejection", () => {
  const registry = createNamingRegistry();
  const first = registry.registerCandidate({
    eventId: "n1",
    candidate: candidate({ assembledNameRef: "ref:name-a" }),
  });
  assert.deepEqual(
    registry.registerCandidate({ eventId: "n1", candidate: candidate({ candidateId: "other" }) }),
    first,
  );
  assert.throws(
    () =>
      registry.registerCandidate({
        eventId: "n2",
        candidate: candidate({ candidateId: "cand-b", assembledNameRef: "ref:name-a" }),
      }),
    /already registered as cand-a/,
  );
});

test("audit regressions: variant draft, approvalRef, copy-owed test, config tag/seed validation", () => {
  const registry = createAngleRegistry();
  const v = registry.registerVariant({
    eventId: "v9",
    variant: { variantId: "start-h1-v9", surface: "/start", angleTag: "ease_present_self", status: "live" },
  });
  assert.equal(v.variant.status, "draft");
  assert.throws(
    () =>
      registry.registerAngle({
        eventId: "a9",
        angle: {
          angleId: "ANG-900", offerId: "guide", what: "dream", when: "future",
          who: "self", text: "fixture", proofRef: null,
          approvalStatus: "approved", liveOrLaunch: "live", status: "active",
        },
      }),
    /approvalRef/,
  );

  const naming = createNamingRegistry();
  naming.registerCandidate({ eventId: "n1", candidate: candidate() });
  naming.registerCandidate({ eventId: "n2", candidate: candidate({ candidateId: "cand-b" }) });
  assert.throws(
    () => naming.openTest({ eventId: "t1", offerRef: "offer-ref-1", candidateIds: ["cand-a", "cand-b"] }),
    /no assembled copy/,
  );
});
