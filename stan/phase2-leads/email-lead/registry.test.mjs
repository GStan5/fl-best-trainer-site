import assert from "node:assert/strict";
import test from "node:test";

import { EMAIL_LEAD_CONFIG } from "./config.mjs";
import {
  fourNumbers,
  judgeVariationTest,
  listMagnets,
  monthlyReview,
  nextVariationTest,
  rotationPlan,
  scorePieces,
  validateMagnetRegistration,
  validateVariationTest,
} from "./registry.mjs";

const C = EMAIL_LEAD_CONFIG;
const GUIDE = "free-7-day-guide";
const TRIAL = "flagship-trial-4-week";
const TEST_MAGNET = "find-your-number-test";

test("inventory is honest: guide live only, trial adopted, test magnet #3", () => {
  const listing = listMagnets(C);
  assert.equal(listing.liveCount, 1);
  assert.equal(listing.adoptedNotLiveCount, 1);
  const byId = Object.fromEntries(listing.magnets.map((m) => [m.id, m]));
  assert.equal(byId[GUIDE].status, "live");
  assert.equal(byId[TRIAL].status, "adopted-not-live");
  assert.equal(byId[TRIAL].entryAfter, "eager-buyer-window");
  assert.equal(byId[TEST_MAGNET].status, "kept-magnet-3-after-trial-measured");
  assert.equal(byId[TEST_MAGNET].entryAfter, "trial-measured");
  assert.equal(byId[TEST_MAGNET].capturePoint, null);
  assert.deepEqual(listing.variationTestOrder, [
    "headline",
    "image",
    "subheadline",
  ]);
  // Content seams are blank refs, never invented copy.
  for (const magnet of listing.magnets) {
    assert.deepEqual(magnet.contentSeams, ["headline", "image", "subheadline"]);
    assert.equal(magnet.sourceValue, null);
  }
});

test("four numbers: blank stays null, never a fake zero", () => {
  const numbers = fourNumbers(C, GUIDE, {});
  assert.equal(numbers.optIns, null);
  assert.equal(numbers.emailEngagement, null);
  assert.equal(numbers.leadToBuyer.rate, null);
  assert.equal(numbers.subscriberState, null);
  assert.equal(numbers.judgement, "gated-blank");
});

test("four numbers: under ~100 leads is not judgeable, rate still shown", () => {
  const numbers = fourNumbers(C, GUIDE, {
    optIns: 40,
    leads: 40,
    buyers: 4,
    emailEngagement: { opens: 20, clicks: 5 },
    subscriberState: { active: 38, unsubscribed: 2, suppressed: 0 },
  });
  assert.equal(numbers.leadToBuyer.rate, 0.1);
  assert.equal(numbers.sampleSufficient, false);
  assert.equal(numbers.judgement, "insufficient-sample-do-not-judge");
  assert.equal(numbers.emailEngagement.primarySignal, "clicks");
});

test("four numbers: zero leads measured is a null rate, not 0%", () => {
  const numbers = fourNumbers(C, GUIDE, { leads: 0, buyers: 0 });
  assert.equal(numbers.leadToBuyer.rate, null);
  assert.equal(numbers.sampleSufficient, false);
  assert.throws(
    () => fourNumbers(C, GUIDE, { leads: 2, buyers: 3 }),
    /cannot exceed/,
  );
  assert.throws(() => fourNumbers(C, "nope", {}), /unknown magnetId/);
  assert.throws(
    () => fourNumbers(C, GUIDE, { revenue: 100 }),
    /unknown key/,
  );
});

test("seven pieces score; owed tracking stays blank", () => {
  const scored = scorePieces(C, GUIDE, {
    offer: { numerator: 40, denominator: 400 },
    email: { numerator: 30, denominator: 100 },
    // form and delivery tracking owed: omitted = blank
  });
  assert.equal(scored.pieces.length, 7);
  const byId = Object.fromEntries(scored.pieces.map((p) => [p.pieceId, p]));
  assert.equal(byId.offer.rate, 0.1);
  assert.equal(byId.form.rate, null);
  assert.equal(byId.form.tracking, "owed-null");
  assert.equal(byId.delivery.rate, null);
  assert.equal(byId["conversion-path"].metric, "lead-to-buyer-rate");
});

test("weakest piece is gated while benchmarks are owed", () => {
  const scored = scorePieces(C, GUIDE, {
    offer: { numerator: 1, denominator: 1000 },
    "conversion-path": { numerator: 1, denominator: 1000 },
  });
  assert.equal(scored.weakestPieceId, null);
  assert.equal(scored.weakestPieceJudgement, "gated-piece-benchmarks-owed");
});

test("weakest piece ranks by benchmark shortfall when benchmarks supplied", () => {
  const withBenchmarks = {
    ...C,
    leadMagnets: {
      ...C.leadMagnets,
      pieceBenchmarks: {
        offer: 0.2,
        page: 0.2,
        form: 0.8,
        email: 0.3,
        delivery: 0.5,
        "follow-up": 0.1,
        "conversion-path": 0.05,
      },
    },
  };
  const scored = scorePieces(withBenchmarks, GUIDE, {
    offer: { numerator: 100, denominator: 1000 }, // 0.1 vs 0.2 -> 0.5
    email: { numerator: 60, denominator: 1000 }, // 0.06 vs 0.3 -> 0.2 weakest
    "conversion-path": { numerator: 40, denominator: 1000 }, // 0.8 ratio
  });
  assert.equal(scored.weakestPieceId, "email");
  assert.equal(
    scored.weakestPieceJudgement,
    "weakest-by-benchmark-shortfall",
  );
});

test("variation order discipline: headline, then image, then sub-headline", () => {
  assert.equal(nextVariationTest(C, GUIDE, {}).nextDimension, "headline");
  assert.equal(
    nextVariationTest(C, GUIDE, { completedDimensions: ["headline"] })
      .nextDimension,
    "image",
  );
  assert.equal(
    nextVariationTest(C, GUIDE, {
      completedDimensions: ["headline", "image"],
    }).nextDimension,
    "subheadline",
  );
  assert.equal(
    nextVariationTest(C, GUIDE, {
      completedDimensions: ["headline", "image", "subheadline"],
    }).nextDimension,
    null,
  );
});

test("single-dot: a test changing two dimensions is rejected", () => {
  const bad = validateVariationTest(C, {
    magnetId: GUIDE,
    dimensions: ["headline", "image"],
    variationIds: ["a", "b"],
  });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.includes("single-dot-exactly-one-dimension"));
  const good = validateVariationTest(C, {
    magnetId: GUIDE,
    dimensions: ["headline"],
    variationIds: ["a", "b"],
  });
  assert.equal(good.ok, true);
});

test("variation winner is by lead-to-buyer, not opt-in rate", () => {
  const judged = judgeVariationTest(C, {
    magnetId: GUIDE,
    dimension: "headline",
    variations: [
      // More opt-ins per view, fewer buyers per lead.
      { variationId: "a", leads: 200, buyers: 10, optIns: 200, pageViews: 1000 },
      { variationId: "b", leads: 200, buyers: 30, optIns: 100, pageViews: 1000 },
    ],
  });
  assert.equal(judged.winnerVariationId, "b");
  assert.equal(judged.judgement, "winner-by-lead-to-buyer-rate");
  assert.ok(
    judged.variations[0].directionalOptInRate >
      judged.variations[1].directionalOptInRate,
  );
});

test("variation test under minimum sample per variation: no winner", () => {
  const judged = judgeVariationTest(C, {
    magnetId: GUIDE,
    dimension: "headline",
    variations: [
      { variationId: "a", leads: 50, buyers: 25 },
      { variationId: "b", leads: 500, buyers: 10 },
    ],
  });
  assert.equal(judged.winnerVariationId, null);
  assert.equal(judged.judgement, "insufficient-sample-do-not-judge");
  const blank = judgeVariationTest(C, {
    magnetId: GUIDE,
    dimension: "image",
    variations: [
      { variationId: "a", leads: null, buyers: null },
      { variationId: "b", leads: 500, buyers: 10 },
    ],
  });
  assert.equal(blank.judgement, "gated-blank");
  const tie = judgeVariationTest(C, {
    magnetId: GUIDE,
    dimension: "image",
    variations: [
      { variationId: "a", leads: 200, buyers: 20 },
      { variationId: "b", leads: 200, buyers: 20 },
    ],
  });
  assert.equal(tie.judgement, "tie-no-winner");
});

test("rotation mechanism owed: assignment gated, only live magnets eligible", () => {
  const plan = rotationPlan(C, {});
  assert.equal(plan.assignment, null);
  assert.equal(plan.judgement, "gated-rotation-mechanism-owed");
  assert.deepEqual(plan.eligibleMagnetIds, [GUIDE]);
  assert.deepEqual(
    plan.excluded.map((e) => e.magnetId),
    [TRIAL, TEST_MAGNET],
  );
});

test("rotation test-split simulation validates shares and eligibility", () => {
  const splitConfig = {
    ...C,
    leadMagnets: {
      ...C.leadMagnets,
      rotation: { ...C.leadMagnets.rotation, mechanism: "test-split" },
    },
  };
  const plan = rotationPlan(splitConfig, { sharesBps: { [GUIDE]: 10000 } });
  assert.deepEqual(plan.assignment, { [GUIDE]: 10000 });
  assert.throws(
    () => rotationPlan(splitConfig, { sharesBps: { [GUIDE]: 5000 } }),
    /must sum to/,
  );
  assert.throws(
    () =>
      rotationPlan(splitConfig, {
        sharesBps: { [GUIDE]: 5000, [TRIAL]: 5000 },
      }),
    /not rotation-eligible/,
  );
});

test("registration: no new magnet until existing are measured; no live claim", () => {
  const candidate = {
    id: "candidate-magnet",
    status: "proposed",
    deliveryMethod: "email",
    sourceValue: null,
    entryAfter: null,
    capturePoint: null,
    variations: {
      headline: [{ id: "h-a", copyRef: null }],
      image: [{ id: "i-a", assetRef: null }],
      subheadline: [{ id: "s-a", copyRef: null }],
    },
  };
  assert.equal(
    validateMagnetRegistration(C, candidate, { existingMagnetsMeasured: true }).ok,
    true,
  );
  const unmeasured = validateMagnetRegistration(C, candidate, {
    existingMagnetsMeasured: false,
  });
  assert.ok(
    unmeasured.errors.includes("do-not-add-magnet-until-existing-measured"),
  );
  const blank = validateMagnetRegistration(C, candidate, {});
  assert.ok(blank.errors.includes("existing-magnets-measured-blank-gated"));
  const liveClaim = validateMagnetRegistration(
    C,
    { ...candidate, status: "live" },
    { existingMagnetsMeasured: true },
  );
  assert.ok(liveClaim.errors.includes("live-status-not-grantable-in-preview-slice"));
  const copySmuggle = validateMagnetRegistration(
    C,
    {
      ...candidate,
      variations: {
        ...candidate.variations,
        headline: [{ id: "h-a", copy: "invented words" }],
      },
    },
    { existingMagnetsMeasured: true },
  );
  assert.ok(copySmuggle.errors.some((e) => e.includes("variation-field-not-allowed")));
});

test("monthly review ranks by lead-to-buyer and never cuts on rank alone", () => {
  const review = monthlyReview(C, {
    metricsByMagnet: {
      [GUIDE]: { leads: 200, buyers: 20 },
      [TRIAL]: { leads: 200, buyers: 40 },
      [TEST_MAGNET]: { leads: 3, buyers: 1 },
    },
  });
  assert.deepEqual(review.rankingByLeadToBuyerRate, [TRIAL, GUIDE]);
  assert.equal(review.frontDoorWinnerMagnetId, TRIAL);
  // Winner identified is not front-door assigned: mechanism owed, and
  // the trial is not live regardless of simulated numbers.
  assert.equal(review.frontDoorAssignment, null);
  assert.equal(
    review.frontDoorAssignmentJudgement,
    "gated-rotation-mechanism-owed",
  );
  for (const row of review.magnets) {
    assert.equal(row.cutJudgement, "gated-cut-threshold-owed");
    assert.notEqual(row.action, "cut");
  }
  const testRow = review.magnets.find((r) => r.magnetId === TEST_MAGNET);
  assert.equal(testRow.action, "no-judgement");
});

test("monthly review with no data judges nothing and invents no zeros", () => {
  const review = monthlyReview(C, {});
  assert.deepEqual(review.rankingByLeadToBuyerRate, []);
  assert.equal(review.frontDoorWinnerMagnetId, null);
  for (const row of review.magnets) {
    assert.equal(row.action, "no-judgement");
    assert.equal(row.fourNumbers.leadToBuyer.rate, null);
  }
});

test("monthly review and variation judging reject unknown/duplicate ids", () => {
  assert.throws(
    () => monthlyReview(C, { metricsByMagnet: { nope: { leads: 1 } } }),
    /unknown magnetId/,
  );
  assert.throws(
    () =>
      judgeVariationTest(C, {
        magnetId: GUIDE,
        dimension: "headline",
        variations: [
          { variationId: "a", leads: 200, buyers: 1 },
          { variationId: "a", leads: 200, buyers: 2 },
        ],
      }),
    /duplicate variationId/,
  );
});
