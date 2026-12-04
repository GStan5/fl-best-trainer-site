import assert from "node:assert/strict";
import test from "node:test";

import { SIDE_PLAN_CONFIG } from "./config.mjs";
import { recommendFreeSidePlan } from "./recommend.mjs";
import { createSidePlanSimulation } from "./simulation.mjs";

// Derived owner-lens audit-fix regressions. Synthetic fixtures only.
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
];
const PRICES = { premium: 14900, core: 24900 };
const resolver = ({ memberTier }) => ({ priceMinor: PRICES[memberTier], currency: "USD" });
const decidedConfig = () => {
  const config = structuredClone(SIDE_PLAN_CONFIG);
  config.freeSidePlan.scopeStatus = "decided";
  config.freeSidePlan.eligiblePurchaseKinds = ["flagship-package"];
  return config;
};

test("audit R1: unknown signal problem id throws instead of falling through to a wrong why", () => {
  for (const signals of [
    { trialPerformanceProblemIds: ["problem-typo"] },
    { reportedIssueProblemIds: ["problem-a", "problem-typo"] },
  ]) {
    assert.throws(
      () =>
        recommendFreeSidePlan({
          config: SIDE_PLAN_CONFIG,
          catalog,
          problems,
          purchaseCounts: { "plan-a": 10 },
          ...signals,
        }),
      /unknown problem id/,
    );
  }
});

test("audit R1: claimable requires decided scope AND an eligible purchase kind", () => {
  const base = { catalog, problems, reportedIssueProblemIds: ["problem-a"] };
  const eligible = recommendFreeSidePlan({
    ...base,
    config: decidedConfig(),
    purchaseKind: "flagship-package",
  });
  assert.equal(eligible.claimGate.claimable, true);
  const ineligible = recommendFreeSidePlan({
    ...base,
    config: decidedConfig(),
    purchaseKind: "program-only",
  });
  assert.equal(ineligible.claimGate.claimable, false);
  const unknownKind = recommendFreeSidePlan({ ...base, config: decidedConfig() });
  assert.equal(unknownKind.claimGate.claimable, false);
  assert.equal(unknownKind.claimGate.purchaseKind, null);
});

test("audit R1: side plans stack — second problem buys a second plan, credits stay separate", () => {
  const s = createSidePlanSimulation({ catalog, problems, resolver });
  s.recordOnboardingPurchase({
    eventId: "evt-1",
    purchaseId: "buy-1",
    memberTier: "premium",
    problemId: "problem-a",
    planId: "plan-a",
  });
  const second = s.recordOnboardingPurchase({
    eventId: "evt-2",
    purchaseId: "buy-2",
    memberTier: "premium",
    problemId: "problem-b",
    planId: "plan-b",
  });
  assert.equal(second.owned, true);
  assert.deepEqual(s.snapshot().ownedPlanIds, ["plan-a", "plan-b"]);
  assert.equal(s.recordCompletion({ eventId: "evt-3", purchaseId: "buy-1" }).creditDueMinor, 14900);
  assert.equal(s.recordCompletion({ eventId: "evt-4", purchaseId: "buy-2" }).creditDueMinor, 14900);
});

test("audit R1: free plan is the taste — the next plan is a normal tier-priced purchase", () => {
  const s = createSidePlanSimulation({ catalog, problems, resolver, config: decidedConfig() });
  s.claimFreeSidePlan({
    eventId: "evt-1",
    grantId: "grant-1",
    purchaseKind: "flagship-package",
    planId: "plan-a",
  });
  const match = s.onboardingMatch({ memberTier: "core", problemId: "problem-b" });
  assert.equal(match.primary.offer.priceMinor, 24900);
  assert.equal(match.primary.offer.completionCredit.eligible, false);
  const purchase = s.recordOnboardingPurchase({
    eventId: "evt-2",
    purchaseId: "buy-1",
    memberTier: "core",
    problemId: "problem-b",
    planId: "plan-b",
  });
  assert.equal(purchase.priceMinor, 24900);
});

test("audit R2: mutating caller config after creation cannot open the claim gate", () => {
  const config = structuredClone(SIDE_PLAN_CONFIG);
  const s = createSidePlanSimulation({ config, catalog, problems, resolver });
  config.freeSidePlan.scopeStatus = "decided";
  config.freeSidePlan.eligiblePurchaseKinds = ["flagship-package"];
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
});

test("audit R2: resolver returning a shared mutated object cannot rewrite a snapshot", () => {
  const shared = { priceMinor: 14900, currency: "USD" };
  const s = createSidePlanSimulation({ catalog, problems, resolver: () => shared });
  s.recordOnboardingPurchase({
    eventId: "evt-1",
    purchaseId: "buy-1",
    memberTier: "premium",
    problemId: "problem-a",
    planId: "plan-a",
  });
  shared.priceMinor = 1;
  assert.equal(
    s.recordCompletion({ eventId: "evt-2", purchaseId: "buy-1" }).creditDueMinor,
    14900,
  );
});
