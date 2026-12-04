// Flagship free side-plan recommendation (G77, adopted 2026-12-01):
// Flagship buyers get 1 free side plan to choose, recommended in order —
// trial performance, issues reported, most commonly purchased (computed) —
// with a one-line "why" per recommended plan.
//
// Honesty rules enforced here:
// - Only ready (content + test) and not-yet-owned plans can be recommended
//   or chosen; draft/owed plans and owned plans never surface.
// - A signal that matches nothing ready falls through to the next signal;
//   it never promotes an unrelated plan under that signal's "why".
// - "Most purchased" is computed from supplied counts and requires a real
//   count above zero. With no signal at all there is no top pick and no
//   fabricated why — eligible plans are listed as plain other choices.
// - The why is a copy key with an owed status, never an authored line.
// - Scope is OPEN: the result carries the claim gate so no surface can
//   present the recommendation as claimable until scope is decided.

import { requireValidSidePlanConfig } from "./config.mjs";
import {
  catalogOrder,
  isPlanReady,
  planView,
  requireValidCatalog,
  validateOwnedPlanIds,
} from "./catalog.mjs";

function validateProblemSignal(value, field, knownProblemIds) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((id) => typeof id !== "string" || id.length === 0)) {
    throw new TypeError(`${field} must be a list of problem ids, most significant first`);
  }
  // An unknown problem id is a data bug, not a weak signal: silently
  // falling through would present the next signal's "why" as if the
  // stronger signal had simply matched nothing.
  for (const problemId of value) {
    if (!knownProblemIds.has(problemId)) {
      throw new TypeError(`${field} contains unknown problem id: ${problemId}`);
    }
  }
  return [...new Set(value)];
}

function validatePurchaseCounts(value, catalogIds) {
  if (value === undefined) return new Map();
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("purchaseCounts must be an object mapping plan id to count");
  }
  const counts = new Map();
  for (const [planId, count] of Object.entries(value)) {
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new TypeError(`purchaseCounts.${planId} must be a non-negative safe integer`);
    }
    // Counts for plans outside the catalog are ignored, not trusted: the
    // catalog is the only source of what exists.
    if (catalogIds.has(planId)) counts.set(planId, count);
  }
  return counts;
}

export function recommendFreeSidePlan({
  config,
  catalog,
  problems,
  trialPerformanceProblemIds,
  reportedIssueProblemIds,
  purchaseCounts,
  ownedPlanIds,
  purchaseKind,
}) {
  requireValidSidePlanConfig(config);
  requireValidCatalog(catalog, problems);
  const owned = new Set(validateOwnedPlanIds(ownedPlanIds));
  const knownProblemIds = new Set(problems.map((problem) => problem.id));
  const performance = validateProblemSignal(
    trialPerformanceProblemIds,
    "trialPerformanceProblemIds",
    knownProblemIds,
  );
  const issues = validateProblemSignal(
    reportedIssueProblemIds,
    "reportedIssueProblemIds",
    knownProblemIds,
  );
  if (
    purchaseKind !== undefined &&
    (typeof purchaseKind !== "string" || purchaseKind.length === 0)
  ) {
    throw new TypeError("purchaseKind must be a non-empty string when supplied");
  }
  const counts = validatePurchaseCounts(
    purchaseCounts,
    new Set(catalog.map((plan) => plan.id)),
  );

  const ordered = catalogOrder(catalog);
  const catalogRank = new Map(ordered.map((plan, index) => [plan.id, index]));
  const eligible = ordered.filter((plan) => isPlanReady(plan) && !owned.has(plan.id));

  const ranked = [];
  const placed = new Set();
  const place = (plan, reason, problemId) => {
    if (placed.has(plan.id)) return;
    placed.add(plan.id);
    ranked.push({
      ...planView(plan),
      reason,
      problemId: problemId ?? null,
      purchaseCount: reason === "most-purchased" ? counts.get(plan.id) : null,
      whyCopyKey: config.whyCopyKeys[reason],
      whyCopyStatus: config.whyCopyStatus,
    });
  };

  // 1) Trial performance, worst/most significant problem first.
  for (const problemId of performance) {
    for (const plan of eligible) {
      if (plan.problemIds.includes(problemId)) place(plan, "trial-performance", problemId);
    }
  }
  // 2) Issues reported, in reported order.
  for (const problemId of issues) {
    for (const plan of eligible) {
      if (plan.problemIds.includes(problemId)) place(plan, "reported-issue", problemId);
    }
  }
  // 3) Most commonly purchased, computed: count descending, catalog order
  //    breaks ties deterministically. Zero/absent counts earn no why.
  const byPurchases = eligible
    .filter((plan) => !placed.has(plan.id) && (counts.get(plan.id) ?? 0) > 0)
    .sort(
      (a, b) =>
        counts.get(b.id) - counts.get(a.id) || catalogRank.get(a.id) - catalogRank.get(b.id),
    );
  for (const plan of byPurchases) place(plan, "most-purchased", null);

  const otherChoices = eligible
    .filter((plan) => !placed.has(plan.id))
    .map((plan) => ({
      ...planView(plan),
      reason: null,
      problemId: null,
      purchaseCount: null,
      whyCopyKey: null,
      whyCopyStatus: null,
    }));

  const recommendations = ranked.map((entry, index) => ({ rank: index + 1, ...entry }));
  return {
    status:
      eligible.length === 0
        ? "no-eligible-plan"
        : recommendations.length === 0
          ? "no-signal"
          : "recommended",
    topPick: recommendations[0] ?? null,
    recommendations,
    otherChoices,
    freePlanCount: config.freeSidePlan.freePlanCount,
    claimGate: {
      scopeStatus: config.freeSidePlan.scopeStatus,
      purchaseKind: purchaseKind ?? null,
      // Claimable only when scope is decided AND this buyer's purchase
      // kind is one scope named. Unknown kind fails closed.
      claimable:
        config.freeSidePlan.scopeStatus === "decided" &&
        purchaseKind !== undefined &&
        config.freeSidePlan.eligiblePurchaseKinds.includes(purchaseKind),
    },
  };
}
