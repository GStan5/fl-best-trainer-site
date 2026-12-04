// End-to-end side-plan simulation: an in-memory adapter wiring the pure
// modules into the designed flows — onboarding ask-problem/show-match,
// purchase at the resolver's price with tier terms snapshotted, completion
// credit due (credit tier only, price paid, exactly once), and the G77
// free-plan recommendation + claim behind its open-scope gate.
//
// No database, network, payment, email, or site imports; nothing in the
// live site imports this. It proves matching/ranking/gating/credit
// arithmetic, not that a real payment, workout, or completion happened —
// completion is a caller-asserted event (what counts as completing the
// on-ramp is program content, owed), and credit DUE here is an amount for
// the money spine to issue, not a ledger entry.
//
// Idempotency: every mutating method takes a globally unique eventId.
// Replaying an eventId — same payload, mutated payload, or reused across
// methods — returns the original receipt and changes nothing. A thrown
// call consumes nothing: validation happens before any state change.

import {
  PROBLEM_REGISTRY,
  SIDE_PLAN_CATALOG,
  SIDE_PLAN_CONFIG,
  requireValidSidePlanConfig,
} from "./config.mjs";
import { isPlanReady, requireValidCatalog } from "./catalog.mjs";
import { onboardingMatch } from "./match.mjs";
import { recommendFreeSidePlan } from "./recommend.mjs";

function requireId(value, field) {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value;
}

export function createSidePlanSimulation(options = {}) {
  const config = structuredClone(
    requireValidSidePlanConfig(options.config ?? SIDE_PLAN_CONFIG),
  );
  const catalog = structuredClone(options.catalog ?? SIDE_PLAN_CATALOG);
  const problems = structuredClone(options.problems ?? PROBLEM_REGISTRY);
  requireValidCatalog(catalog, problems);
  const resolver = options.resolver;
  if (typeof resolver !== "function") {
    throw new TypeError(
      "simulation requires a resolver (offer grid owns prices and eligibility)",
    );
  }

  const owned = new Set(options.ownedPlanIds ?? []);
  for (const planId of owned) requireId(planId, "ownedPlanIds entry");
  const purchases = new Map(); // purchaseId -> record (paid and free grants)
  const processedEvents = new Map(); // eventId -> receipt
  let freeClaimsUsed = 0;

  const replay = (eventId) => {
    const receipt = processedEvents.get(eventId);
    return receipt ? { ...structuredClone(receipt), alreadyRecorded: true } : null;
  };
  const commit = (eventId, receipt) => {
    processedEvents.set(eventId, structuredClone(receipt));
    return { ...structuredClone(receipt), alreadyRecorded: false };
  };

  return {
    onboardingMatch({ memberTier, problemId }) {
      return onboardingMatch({
        config,
        catalog,
        problems,
        resolver,
        memberTier,
        problemId,
        ownedPlanIds: [...owned],
      });
    },

    recommend(signals = {}) {
      return recommendFreeSidePlan({
        config,
        catalog,
        problems,
        trialPerformanceProblemIds: signals.trialPerformanceProblemIds,
        reportedIssueProblemIds: signals.reportedIssueProblemIds,
        purchaseCounts: signals.purchaseCounts,
        ownedPlanIds: [...owned],
        purchaseKind: signals.purchaseKind,
      });
    },

    // Buy the plan the onboarding match showed. The plan must be a current
    // ready, unowned match for the stated problem — the simulation cannot
    // sell a draft, an unrelated plan, or a plan already owned. Price and
    // credit terms snapshot at purchase; later resolver/config changes do
    // not rewrite what was promised.
    recordOnboardingPurchase({ eventId, purchaseId, memberTier, problemId, planId }) {
      requireId(eventId, "eventId");
      const seen = replay(eventId);
      if (seen) return seen;
      requireId(purchaseId, "purchaseId");
      requireId(planId, "planId");
      if (purchases.has(purchaseId)) {
        throw new RangeError(`purchaseId already exists: ${purchaseId}`);
      }
      const match = onboardingMatch({
        config,
        catalog,
        problems,
        resolver,
        memberTier,
        problemId,
        ownedPlanIds: [...owned],
      });
      const chosen = match.matches.find((entry) => entry.planId === planId);
      if (!chosen || chosen.owned || !chosen.offer) {
        throw new RangeError(
          `plan ${planId} is not a purchasable onboarding match for problem ${problemId} (match status: ${match.status})`,
        );
      }
      const record = {
        purchaseId,
        planId,
        kind: "onboarding-purchase",
        memberTier,
        problemId,
        priceMinor: chosen.offer.priceMinor,
        currency: chosen.offer.currency,
        completionCreditEligible: chosen.offer.completionCredit.eligible,
        completed: false,
        creditDueMinor: null,
      };
      purchases.set(purchaseId, record);
      owned.add(planId);
      return commit(eventId, {
        purchaseId,
        planId,
        kind: record.kind,
        priceMinor: record.priceMinor,
        currency: record.currency,
        completionCreditEligible: record.completionCreditEligible,
        owned: true,
      });
    },

    // Claim the G77 free plan. Blocked while scope is open, blocked for
    // purchase kinds scope has not named, exactly freePlanCount claims,
    // ready and unowned plans only. The buyer may choose any eligible
    // plan, not only the top recommendation.
    claimFreeSidePlan({ eventId, grantId, purchaseKind, planId }) {
      requireId(eventId, "eventId");
      const seen = replay(eventId);
      if (seen) return seen;
      requireId(grantId, "grantId");
      requireId(purchaseKind, "purchaseKind");
      requireId(planId, "planId");
      if (config.freeSidePlan.scopeStatus !== "decided") {
        throw new RangeError(
          "free side plan scope is open: claiming is gated until scope is decided",
        );
      }
      if (!config.freeSidePlan.eligiblePurchaseKinds.includes(purchaseKind)) {
        throw new RangeError(
          `purchase kind ${purchaseKind} does not qualify for the free side plan`,
        );
      }
      if (purchases.has(grantId)) {
        throw new RangeError(`grantId already exists: ${grantId}`);
      }
      if (freeClaimsUsed >= config.freeSidePlan.freePlanCount) {
        throw new RangeError("free side plan already claimed");
      }
      const plan = catalog.find((entry) => entry.id === planId);
      if (!plan || !isPlanReady(plan)) {
        throw new RangeError(`plan ${planId} is not a ready catalog plan`);
      }
      if (owned.has(planId)) {
        throw new RangeError(`plan ${planId} is already owned`);
      }
      const record = {
        purchaseId: grantId,
        planId,
        kind: "free-side-plan-grant",
        memberTier: null,
        problemId: null,
        priceMinor: 0,
        currency: null,
        completionCreditEligible: false,
        completed: false,
        creditDueMinor: null,
      };
      purchases.set(grantId, record);
      owned.add(planId);
      freeClaimsUsed += 1;
      return commit(eventId, {
        grantId,
        planId,
        kind: record.kind,
        priceMinor: 0,
        currency: null,
        owned: true,
      });
    },

    // Completion (caller-asserted). Credit due is the price paid, only for
    // purchases whose snapshotted terms earn it, exactly once however the
    // event is replayed or re-submitted under a fresh id. Core purchases
    // and free grants complete with zero credit due — explicitly.
    recordCompletion({ eventId, purchaseId }) {
      requireId(eventId, "eventId");
      const seen = replay(eventId);
      if (seen) return seen;
      requireId(purchaseId, "purchaseId");
      const record = purchases.get(purchaseId);
      if (!record) {
        throw new RangeError(`unknown purchaseId: ${purchaseId}`);
      }
      if (record.completed) {
        return commit(eventId, {
          purchaseId,
          planId: record.planId,
          creditDueMinor: record.creditDueMinor,
          currency: record.currency,
          alreadyCompleted: true,
        });
      }
      record.completed = true;
      record.creditDueMinor = record.completionCreditEligible ? record.priceMinor : 0;
      return commit(eventId, {
        purchaseId,
        planId: record.planId,
        creditDueMinor: record.creditDueMinor,
        currency: record.currency,
        alreadyCompleted: false,
      });
    },

    snapshot() {
      return structuredClone({
        ownedPlanIds: [...owned],
        purchases: [...purchases.values()],
        freeClaimsUsed,
        freeClaimsRemaining: config.freeSidePlan.freePlanCount - freeClaimsUsed,
        scopeStatus: config.freeSidePlan.scopeStatus,
      });
    },
  };
}
