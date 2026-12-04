import assert from "node:assert/strict";
import test from "node:test";

import { SIDE_PLAN_CONFIG } from "./config.mjs";
import { createSidePlanSimulation } from "./simulation.mjs";

// Synthetic fixtures only. Prices live in the test resolver.
const problems = [
  { id: "problem-a", askCopyKey: "fixture.ask.a", copyStatus: "owed" },
  { id: "problem-b", askCopyKey: "fixture.ask.b", copyStatus: "owed" },
];
const plan = (overrides) => ({
  id: "plan-a",
  problemIds: ["problem-a"],
  status: "ready",
  contentReady: true,
  testReady: true,
  copyKey: "fixture.plan.a",
  purposeCopyKey: "fixture.plan.a.purpose",
  copyStatus: "owed",
  ...overrides,
});
const catalog = [
  plan({ id: "plan-a", problemIds: ["problem-a"] }),
  plan({ id: "plan-b", problemIds: ["problem-b"] }),
  plan({ id: "plan-draft", problemIds: ["problem-a"], status: "draft" }),
];
const PRICES = { premium: 14900, core: 24900 };
const resolver = ({ memberTier }) => ({ priceMinor: PRICES[memberTier], currency: "USD" });

const sim = (overrides = {}) =>
  createSidePlanSimulation({ catalog, problems, resolver, ...overrides });

const decidedConfig = () => {
  const config = structuredClone(SIDE_PLAN_CONFIG);
  config.freeSidePlan.scopeStatus = "decided";
  config.freeSidePlan.eligiblePurchaseKinds = ["flagship-package"];
  return config;
};

test("journey: premium onboarding match, purchase, completion credit due once", () => {
  const s = sim();
  const match = s.onboardingMatch({ memberTier: "premium", problemId: "problem-a" });
  assert.equal(match.status, "matched");

  const purchase = s.recordOnboardingPurchase({
    eventId: "evt-1",
    purchaseId: "buy-1",
    memberTier: "premium",
    problemId: "problem-a",
    planId: "plan-a",
  });
  assert.equal(purchase.priceMinor, 14900);
  assert.equal(purchase.completionCreditEligible, true);
  assert.deepEqual(s.snapshot().ownedPlanIds, ["plan-a"]);

  const completion = s.recordCompletion({ eventId: "evt-2", purchaseId: "buy-1" });
  assert.equal(completion.creditDueMinor, 14900);
  assert.equal(completion.currency, "USD");

  // Replay and fresh-id re-completion both pay nothing more.
  const replay = s.recordCompletion({ eventId: "evt-2", purchaseId: "buy-1" });
  assert.equal(replay.alreadyRecorded, true);
  assert.equal(replay.creditDueMinor, 14900);
  const again = s.recordCompletion({ eventId: "evt-3", purchaseId: "buy-1" });
  assert.equal(again.alreadyCompleted, true);
  assert.equal(again.creditDueMinor, 14900);
});

test("journey: core purchase completes with explicitly zero credit due", () => {
  const s = sim();
  const purchase = s.recordOnboardingPurchase({
    eventId: "evt-1",
    purchaseId: "buy-1",
    memberTier: "core",
    problemId: "problem-b",
    planId: "plan-b",
  });
  assert.equal(purchase.priceMinor, 24900);
  assert.equal(purchase.completionCreditEligible, false);
  const completion = s.recordCompletion({ eventId: "evt-2", purchaseId: "buy-1" });
  assert.equal(completion.creditDueMinor, 0);
});

test("purchase terms snapshot: later resolver changes do not rewrite the promise", () => {
  let price = 14900;
  const shifting = () => ({ priceMinor: price, currency: "USD" });
  const s = sim({ resolver: shifting });
  s.recordOnboardingPurchase({
    eventId: "evt-1",
    purchaseId: "buy-1",
    memberTier: "premium",
    problemId: "problem-a",
    planId: "plan-a",
  });
  price = 9900;
  const completion = s.recordCompletion({ eventId: "evt-2", purchaseId: "buy-1" });
  assert.equal(completion.creditDueMinor, 14900);
});

test("purchase guards: draft, unrelated, owned, and duplicate purchases rejected", () => {
  const s = sim();
  assert.throws(
    () =>
      s.recordOnboardingPurchase({
        eventId: "evt-1",
        purchaseId: "buy-1",
        memberTier: "premium",
        problemId: "problem-a",
        planId: "plan-draft",
      }),
    RangeError,
  );
  assert.throws(
    () =>
      s.recordOnboardingPurchase({
        eventId: "evt-2",
        purchaseId: "buy-2",
        memberTier: "premium",
        problemId: "problem-a",
        planId: "plan-b", // ready, but not a match for the stated problem
      }),
    RangeError,
  );
  // Thrown calls consumed nothing: the same event ids still work.
  const ok = s.recordOnboardingPurchase({
    eventId: "evt-1",
    purchaseId: "buy-1",
    memberTier: "premium",
    problemId: "problem-a",
    planId: "plan-a",
  });
  assert.equal(ok.alreadyRecorded, false);
  assert.throws(
    () =>
      s.recordOnboardingPurchase({
        eventId: "evt-3",
        purchaseId: "buy-1",
        memberTier: "premium",
        problemId: "problem-b",
        planId: "plan-b",
      }),
    /purchaseId already exists/,
  );
  assert.throws(
    () =>
      s.recordOnboardingPurchase({
        eventId: "evt-4",
        purchaseId: "buy-4",
        memberTier: "premium",
        problemId: "problem-a",
        planId: "plan-a", // already owned
      }),
    RangeError,
  );
});

test("event replay across methods and mutated payloads is a no-op", () => {
  const s = sim({ config: decidedConfig() });
  const purchase = s.recordOnboardingPurchase({
    eventId: "evt-1",
    purchaseId: "buy-1",
    memberTier: "premium",
    problemId: "problem-a",
    planId: "plan-a",
  });
  const crossMethod = s.claimFreeSidePlan({
    eventId: "evt-1",
    grantId: "grant-1",
    purchaseKind: "flagship-package",
    planId: "plan-b",
  });
  assert.equal(crossMethod.alreadyRecorded, true);
  assert.equal(crossMethod.purchaseId, purchase.purchaseId);
  assert.deepEqual(s.snapshot().ownedPlanIds, ["plan-a"]);
  assert.equal(s.snapshot().freeClaimsUsed, 0);
});

test("free claim is gated while scope is open, even for a flagship buyer", () => {
  const s = sim(); // shipped config: scope open
  const recommendation = s.recommend({ reportedIssueProblemIds: ["problem-a"] });
  assert.equal(recommendation.topPick.planId, "plan-a");
  assert.equal(recommendation.claimGate.claimable, false);
  assert.throws(
    () =>
      s.claimFreeSidePlan({
        eventId: "evt-1",
        grantId: "grant-1",
        purchaseKind: "flagship-package",
        planId: "plan-a",
      }),
    /scope is open/,
  );
  assert.deepEqual(s.snapshot().ownedPlanIds, []);
});

test("free claim after scope decided: kind gate, one only, ready and unowned only", () => {
  const s = sim({ config: decidedConfig() });
  assert.throws(
    () =>
      s.claimFreeSidePlan({
        eventId: "evt-1",
        grantId: "grant-1",
        purchaseKind: "program-only",
        planId: "plan-a",
      }),
    /does not qualify/,
  );
  assert.throws(
    () =>
      s.claimFreeSidePlan({
        eventId: "evt-2",
        grantId: "grant-1",
        purchaseKind: "flagship-package",
        planId: "plan-draft",
      }),
    RangeError,
  );
  const claim = s.claimFreeSidePlan({
    eventId: "evt-3",
    grantId: "grant-1",
    purchaseKind: "flagship-package",
    planId: "plan-b", // buyer's choice need not be the top recommendation
  });
  assert.equal(claim.priceMinor, 0);
  assert.deepEqual(s.snapshot().ownedPlanIds, ["plan-b"]);
  assert.equal(s.snapshot().freeClaimsRemaining, 0);

  // Second claim under a fresh event id is refused; replay is a no-op.
  assert.throws(
    () =>
      s.claimFreeSidePlan({
        eventId: "evt-4",
        grantId: "grant-2",
        purchaseKind: "flagship-package",
        planId: "plan-a",
      }),
    /already claimed/,
  );
  const replay = s.claimFreeSidePlan({
    eventId: "evt-3",
    grantId: "grant-9",
    purchaseKind: "flagship-package",
    planId: "plan-a",
  });
  assert.equal(replay.alreadyRecorded, true);
  assert.equal(replay.planId, "plan-b");

  // Free grant completion earns no credit.
  const completion = s.recordCompletion({ eventId: "evt-5", purchaseId: "grant-1" });
  assert.equal(completion.creditDueMinor, 0);
});

test("owned plans leave both surfaces: match shows owned, recommendation excludes", () => {
  const s = sim({ ownedPlanIds: ["plan-a"] });
  assert.equal(
    s.onboardingMatch({ memberTier: "premium", problemId: "problem-a" }).status,
    "already-owned",
  );
  const recommendation = s.recommend({
    trialPerformanceProblemIds: ["problem-a"],
    purchaseCounts: { "plan-a": 100, "plan-b": 1 },
  });
  assert.deepEqual(
    recommendation.recommendations.map((r) => r.planId),
    ["plan-b"],
  );
});

test("simulation isolates its data: caller mutation after creation changes nothing", () => {
  const mutableCatalog = structuredClone(catalog);
  const s = sim({ catalog: mutableCatalog });
  mutableCatalog[0].status = "draft";
  mutableCatalog.push(plan({ id: "plan-late", problemIds: ["problem-a"] }));
  const match = s.onboardingMatch({ memberTier: "premium", problemId: "problem-a" });
  assert.deepEqual(match.matches.map((m) => m.planId), ["plan-a"]);
  const snapshot = s.snapshot();
  snapshot.ownedPlanIds.push("plan-b");
  assert.deepEqual(s.snapshot().ownedPlanIds, []);
});

test("simulation requires a resolver and valid data up front", () => {
  assert.throws(() => createSidePlanSimulation({ catalog, problems }), TypeError);
  assert.throws(
    () => sim({ catalog: [plan({ id: "plan-a" }), plan({ id: "plan-a" })] }),
    RangeError,
  );
  assert.throws(() => sim().recordCompletion({ eventId: "evt-1", purchaseId: "nope" }), RangeError);
});
