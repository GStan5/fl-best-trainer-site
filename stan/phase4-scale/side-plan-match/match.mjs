// Onboarding problem-match (G33): ask the problem, show the matching side
// plan at the decided price for the member's tier.
//
// Prices arrive via the offer resolver — this module stores no prices and
// contains no price literals. The completion-credit rule is config data
// (one named tier earns it; every other tier does not), and the credit
// amount is the price paid, derived from the resolver's price, never a
// stored number. Fail-closed everywhere: unknown tier or problem, no ready
// matching plan, or an already-owned match produces a structured no-offer
// state — never a substitute plan, a guessed price, or a re-sale of a plan
// the member already owns.

import { requireValidSidePlanConfig } from "./config.mjs";
import {
  catalogOrder,
  isPlanReady,
  planView,
  requireValidCatalog,
  validateOwnedPlanIds,
} from "./catalog.mjs";

// Resolver contract: resolver({ planId, memberTier, surface }) ->
// { priceMinor, currency }. The offer grid owns prices; this validates the
// shape so a broken resolver fails closed instead of showing a bad price.
export function resolvePrice(resolver, request) {
  if (typeof resolver !== "function") {
    throw new TypeError("a price resolver function is required (offer grid owns prices)");
  }
  const resolved = resolver(request);
  if (resolved === null || typeof resolved !== "object" || Array.isArray(resolved)) {
    throw new TypeError(`resolver returned no price for plan ${request.planId}`);
  }
  if (!Number.isSafeInteger(resolved.priceMinor) || resolved.priceMinor <= 0) {
    throw new TypeError(
      `resolver price for plan ${request.planId} must be a positive integer of minor units`,
    );
  }
  if (typeof resolved.currency !== "string" || !/^[A-Z]{3}$/.test(resolved.currency)) {
    throw new TypeError(`resolver currency for plan ${request.planId} must be a 3-letter code`);
  }
  return { priceMinor: resolved.priceMinor, currency: resolved.currency };
}

export function completionCreditTerms(config, memberTier, priceMinor) {
  const eligible = memberTier === config.completionCreditTier;
  return {
    eligible,
    // Earned back on completion: the price paid, as credit. Zero and no
    // basis for tiers that do not earn it — the absence is explicit.
    amountMinor: eligible ? priceMinor : 0,
    basis: eligible ? "price-paid-on-completion" : null,
  };
}

export function onboardingMatch({
  config,
  catalog,
  problems,
  resolver,
  memberTier,
  problemId,
  ownedPlanIds,
}) {
  requireValidSidePlanConfig(config);
  requireValidCatalog(catalog, problems);
  const owned = new Set(validateOwnedPlanIds(ownedPlanIds));
  if (typeof problemId !== "string" || problemId.length === 0) {
    throw new TypeError("problemId must be a non-empty string");
  }
  if (typeof memberTier !== "string" || memberTier.length === 0) {
    throw new TypeError("memberTier must be a non-empty string");
  }

  const base = { problemId, memberTier, primary: null, matches: [] };

  if (!config.memberTiers.includes(memberTier)) {
    return { ...base, status: "unknown-tier" };
  }
  const problem = problems.find((entry) => entry.id === problemId);
  if (!problem) {
    return { ...base, status: "unknown-problem" };
  }

  const readyMatches = catalogOrder(catalog).filter(
    (plan) => isPlanReady(plan) && plan.problemIds.includes(problemId),
  );
  if (readyMatches.length === 0) {
    // Known problem, nothing sellable for it yet (content/test owed or no
    // plan authored). Show nothing rather than an unrelated plan.
    return {
      ...base,
      status: "no-ready-match",
      problemCopyKey: problem.askCopyKey,
      problemCopyStatus: problem.copyStatus,
    };
  }

  const matches = readyMatches.map((plan) => {
    const isOwned = owned.has(plan.id);
    if (isOwned) {
      // Already owned: structured as owned, never priced or re-sold. The
      // resolver is not even consulted.
      return { ...planView(plan), owned: true, offer: null };
    }
    const { priceMinor, currency } = resolvePrice(resolver, {
      planId: plan.id,
      memberTier,
      surface: "onboarding-match",
    });
    return {
      ...planView(plan),
      owned: false,
      offer: {
        priceMinor,
        currency,
        completionCredit: completionCreditTerms(config, memberTier, priceMinor),
      },
    };
  });

  const primary = matches.find((match) => !match.owned) ?? null;
  return {
    ...base,
    status: primary ? "matched" : "already-owned",
    problemCopyKey: problem.askCopyKey,
    problemCopyStatus: problem.copyStatus,
    primary,
    matches,
  };
}
