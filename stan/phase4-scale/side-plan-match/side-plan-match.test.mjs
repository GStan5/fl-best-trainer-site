import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  PROBLEM_REGISTRY,
  SIDE_PLAN_CATALOG,
  SIDE_PLAN_CONFIG,
  validateSidePlanConfig,
} from "./config.mjs";
import { validateCatalog, validateProblems } from "./catalog.mjs";
import { onboardingMatch } from "./match.mjs";
import { recommendFreeSidePlan } from "./recommend.mjs";

// Synthetic fixtures only — no real plan, problem, or copy exists yet.
// Prices live in this test resolver, mirroring the decided premium/core
// prices; the logic under test must derive everything from the resolver.
const problems = [
  { id: "problem-a", askCopyKey: "fixture.ask.a", copyStatus: "owed" },
  { id: "problem-b", askCopyKey: "fixture.ask.b", copyStatus: "owed" },
  { id: "problem-c", askCopyKey: "fixture.ask.c", copyStatus: "owed" },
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
  plan({ id: "plan-c", problemIds: ["problem-c"] }),
  plan({ id: "plan-draft", problemIds: ["problem-a"], status: "draft" }),
  plan({ id: "plan-no-test", problemIds: ["problem-b"], testReady: false }),
  plan({ id: "plan-no-content", problemIds: ["problem-c"], contentReady: false }),
];

const PRICES = { premium: 14900, core: 24900 };
const resolver = ({ memberTier }) => ({
  priceMinor: PRICES[memberTier],
  currency: "USD",
});

const match = (overrides = {}) =>
  onboardingMatch({
    config: SIDE_PLAN_CONFIG,
    catalog,
    problems,
    resolver,
    memberTier: "premium",
    problemId: "problem-a",
    ...overrides,
  });

const recommend = (overrides = {}) =>
  recommendFreeSidePlan({
    config: SIDE_PLAN_CONFIG,
    catalog,
    problems,
    ...overrides,
  });

test("shipped defaults are empty seams: no invented catalog, problems, or prices", () => {
  assert.deepEqual(SIDE_PLAN_CATALOG, []);
  assert.deepEqual(PROBLEM_REGISTRY, []);
  assert.equal(SIDE_PLAN_CONFIG.freeSidePlan.scopeStatus, "open");
  assert.deepEqual(SIDE_PLAN_CONFIG.freeSidePlan.eligiblePurchaseKinds, []);
  assert.deepEqual(validateSidePlanConfig(SIDE_PLAN_CONFIG), []);
});

test("logic modules contain no price literals and no site/db/network imports", () => {
  for (const file of ["config.mjs", "catalog.mjs", "match.mjs", "recommend.mjs", "simulation.mjs"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\b(149|249|14900|24900)\b/, file);
    assert.doesNotMatch(source, /from\s+["'](?!node:|\.)/, file);
    assert.doesNotMatch(source, /\b(fetch|XMLHttpRequest)\s*\(/, file);
  }
});

test("config validation rejects tier-collapse and decided-with-no-kinds shapes", () => {
  const badCredit = structuredClone(SIDE_PLAN_CONFIG);
  badCredit.completionCreditTier = "everyone";
  assert.match(validateSidePlanConfig(badCredit).join(" "), /completionCreditTier/);

  const badScope = structuredClone(SIDE_PLAN_CONFIG);
  badScope.freeSidePlan.scopeStatus = "decided";
  assert.match(validateSidePlanConfig(badScope).join(" "), /no eligible purchase kinds/);

  const dupTiers = structuredClone(SIDE_PLAN_CONFIG);
  dupTiers.memberTiers = ["premium", "premium"];
  assert.match(validateSidePlanConfig(dupTiers).join(" "), /unique/);
});

test("catalog validation: duplicates, unknown problems, missing seams rejected", () => {
  assert.deepEqual(validateProblems(problems), []);
  assert.deepEqual(validateCatalog(catalog, problems), []);
  const errors = validateCatalog(
    [
      plan({ id: "plan-a" }),
      plan({ id: "plan-a" }),
      plan({ id: "plan-x", problemIds: ["problem-unknown"] }),
      plan({ id: "plan-y", purposeCopyKey: "" }),
      plan({ id: "plan-z", testReady: "yes" }),
    ],
    problems,
  ).join(" ");
  assert.match(errors, /duplicate catalog id/);
  assert.match(errors, /unknown problem id/);
  assert.match(errors, /purposeCopyKey/);
  assert.match(errors, /testReady must be a boolean/);
});

test("onboarding: premium match shows resolver price plus completion credit of price paid", () => {
  const result = match();
  assert.equal(result.status, "matched");
  assert.equal(result.primary.planId, "plan-a");
  assert.equal(result.primary.offer.priceMinor, 14900);
  assert.deepEqual(result.primary.offer.completionCredit, {
    eligible: true,
    amountMinor: 14900,
    basis: "price-paid-on-completion",
  });
  // Draft plan for the same problem never surfaces.
  assert.deepEqual(result.matches.map((m) => m.planId), ["plan-a"]);
  // Copy owed: structured, not renderable as finished copy.
  assert.equal(result.primary.renderableAsFinishedCopy, false);
  assert.equal(result.primary.copyStatus, "owed");
});

test("onboarding: core match shows core price and explicitly no completion credit", () => {
  const result = match({ memberTier: "core" });
  assert.equal(result.status, "matched");
  assert.equal(result.primary.offer.priceMinor, 24900);
  assert.deepEqual(result.primary.offer.completionCredit, {
    eligible: false,
    amountMinor: 0,
    basis: null,
  });
});

test("onboarding: prices and credit follow the resolver, not stored numbers", () => {
  const oddResolver = () => ({ priceMinor: 12345, currency: "EUR" });
  const result = match({ resolver: oddResolver });
  assert.equal(result.primary.offer.priceMinor, 12345);
  assert.equal(result.primary.offer.currency, "EUR");
  assert.equal(result.primary.offer.completionCredit.amountMinor, 12345);
});

test("onboarding: unknown tier and unknown problem fail closed with no offer", () => {
  let resolverCalls = 0;
  const counting = (request) => {
    resolverCalls += 1;
    return resolver(request);
  };
  assert.equal(match({ memberTier: "guest", resolver: counting }).status, "unknown-tier");
  assert.equal(match({ problemId: "problem-unknown", resolver: counting }).status, "unknown-problem");
  assert.equal(resolverCalls, 0);
});

test("onboarding: known problem with only unready plans shows nothing sellable", () => {
  const onlyDraft = [plan({ id: "plan-draft", problemIds: ["problem-a"], status: "draft" })];
  const result = match({ catalog: onlyDraft });
  assert.equal(result.status, "no-ready-match");
  assert.equal(result.primary, null);
  assert.deepEqual(result.matches, []);
});

test("onboarding: already-owned match is never priced or re-sold; alternates still offered", () => {
  const twoForA = [
    plan({ id: "plan-a", problemIds: ["problem-a"] }),
    plan({ id: "plan-a2", problemIds: ["problem-a"] }),
  ];
  let resolverCalls = 0;
  const counting = (request) => {
    resolverCalls += 1;
    return resolver(request);
  };
  const result = match({ catalog: twoForA, ownedPlanIds: ["plan-a"], resolver: counting });
  assert.equal(result.status, "matched");
  assert.equal(result.primary.planId, "plan-a2");
  const ownedEntry = result.matches.find((m) => m.planId === "plan-a");
  assert.equal(ownedEntry.owned, true);
  assert.equal(ownedEntry.offer, null);
  assert.equal(resolverCalls, 1); // only the unowned alternate was priced

  const allOwned = match({ ownedPlanIds: ["plan-a"] });
  assert.equal(allOwned.status, "already-owned");
  assert.equal(allOwned.primary, null);
});

test("onboarding: broken resolver output fails closed instead of showing a bad price", () => {
  for (const bad of [
    () => ({ priceMinor: 0, currency: "USD" }),
    () => ({ priceMinor: -100, currency: "USD" }),
    () => ({ priceMinor: 99.5, currency: "USD" }),
    () => ({ priceMinor: 1000, currency: "dollars" }),
    () => null,
  ]) {
    assert.throws(() => match({ resolver: bad }), TypeError);
  }
  assert.throws(() => match({ resolver: undefined }), TypeError);
});

test("onboarding: priority data orders matches deterministically", () => {
  const prioritized = [
    plan({ id: "plan-a", problemIds: ["problem-a"], priority: 2 }),
    plan({ id: "plan-a2", problemIds: ["problem-a"], priority: 1 }),
  ];
  assert.equal(match({ catalog: prioritized }).primary.planId, "plan-a2");
});

test("recommend: trial performance beats issues beats most-purchased, with why keys", () => {
  const result = recommend({
    trialPerformanceProblemIds: ["problem-b"],
    reportedIssueProblemIds: ["problem-a"],
    purchaseCounts: { "plan-c": 50, "plan-a": 10, "plan-b": 5 },
  });
  assert.equal(result.status, "recommended");
  assert.deepEqual(
    result.recommendations.map((r) => [r.planId, r.reason]),
    [
      ["plan-b", "trial-performance"],
      ["plan-a", "reported-issue"],
      ["plan-c", "most-purchased"],
    ],
  );
  assert.equal(result.topPick.planId, "plan-b");
  assert.equal(result.topPick.whyCopyKey, SIDE_PLAN_CONFIG.whyCopyKeys["trial-performance"]);
  assert.equal(result.topPick.whyCopyStatus, "owed");
  assert.equal(result.recommendations[2].purchaseCount, 50);
  assert.deepEqual(result.otherChoices, []);
  // Scope open: recommendation computable, claiming gated.
  assert.deepEqual(result.claimGate, {
    scopeStatus: "open",
    purchaseKind: null,
    claimable: false,
  });
});

test("recommend: signal order inside each group is preserved, worst first", () => {
  const result = recommend({
    trialPerformanceProblemIds: ["problem-c", "problem-a"],
  });
  assert.deepEqual(
    result.recommendations.map((r) => r.planId),
    ["plan-c", "plan-a"],
  );
  assert.deepEqual(result.recommendations.map((r) => r.rank), [1, 2]);
});

test("recommend: unready and owned plans never surface; signal falls through", () => {
  // problem-b's ready plan is owned; its other plan has no test.
  const result = recommend({
    trialPerformanceProblemIds: ["problem-b"],
    reportedIssueProblemIds: ["problem-a"],
    ownedPlanIds: ["plan-b"],
    purchaseCounts: { "plan-no-test": 999, "plan-draft": 999, "plan-c": 3 },
  });
  assert.deepEqual(
    result.recommendations.map((r) => [r.planId, r.reason]),
    [
      ["plan-a", "reported-issue"],
      ["plan-c", "most-purchased"],
    ],
  );
  const surfaced = [...result.recommendations, ...result.otherChoices].map((r) => r.planId);
  assert.ok(!surfaced.includes("plan-b"));
  assert.ok(!surfaced.includes("plan-no-test"));
  assert.ok(!surfaced.includes("plan-draft"));
  assert.ok(!surfaced.includes("plan-no-content"));
});

test("recommend: most-purchased is computed, ties break by catalog order, zero earns no why", () => {
  const tied = recommend({ purchaseCounts: { "plan-c": 7, "plan-b": 7, "plan-a": 0 } });
  assert.deepEqual(
    tied.recommendations.map((r) => r.planId),
    ["plan-b", "plan-c"],
  );
  assert.deepEqual(tied.otherChoices.map((r) => r.planId), ["plan-a"]);
  assert.equal(tied.otherChoices[0].whyCopyKey, null);
  assert.equal(tied.otherChoices[0].reason, null);
});

test("recommend: no signal means no top pick and no fabricated why", () => {
  const result = recommend({});
  assert.equal(result.status, "no-signal");
  assert.equal(result.topPick, null);
  assert.deepEqual(result.recommendations, []);
  assert.deepEqual(
    result.otherChoices.map((r) => r.planId),
    ["plan-a", "plan-b", "plan-c"],
  );
});

test("recommend: empty catalog and all-owned catalog have no eligible plan", () => {
  assert.equal(recommend({ catalog: [] }).status, "no-eligible-plan");
  const allOwned = recommend({ ownedPlanIds: ["plan-a", "plan-b", "plan-c"] });
  assert.equal(allOwned.status, "no-eligible-plan");
  assert.equal(allOwned.topPick, null);
});

test("recommend: invalid signals and counts are rejected, unknown count ids ignored", () => {
  assert.throws(() => recommend({ purchaseCounts: { "plan-a": -1 } }), TypeError);
  assert.throws(() => recommend({ purchaseCounts: { "plan-a": 1.5 } }), TypeError);
  assert.throws(() => recommend({ trialPerformanceProblemIds: "problem-a" }), TypeError);
  const result = recommend({ purchaseCounts: { "plan-ghost": 100 } });
  assert.equal(result.status, "no-signal");
});

test("recommend: a plan matched by two signals keeps its strongest reason once", () => {
  const multi = [plan({ id: "plan-ab", problemIds: ["problem-a", "problem-b"] })];
  const result = recommend({
    catalog: multi,
    trialPerformanceProblemIds: ["problem-b"],
    reportedIssueProblemIds: ["problem-a"],
    purchaseCounts: { "plan-ab": 10 },
  });
  assert.equal(result.recommendations.length, 1);
  assert.equal(result.recommendations[0].reason, "trial-performance");
  assert.equal(result.recommendations[0].problemId, "problem-b");
});
