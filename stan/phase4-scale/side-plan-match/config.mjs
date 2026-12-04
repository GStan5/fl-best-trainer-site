// Onboarding problem-match + side-plan recommendation — profile config.
//
// Preview-only pure logic. No database, network, payment, email, or site
// imports; nothing in the live site imports this. Prices never live here or
// in the logic: they arrive via a caller-supplied offer resolver (the offer
// grid owns prices). The catalog and problem registry are dynamic data
// supplied by the caller; the shipped defaults are EMPTY because side-plan
// content is owed — no plan, problem, or customer copy is invented here.
// Copy is keys with an owed status, never authored copy.
//
// Decided shape encoded here:
// - Onboarding-match (G33, 2026-11-30): ask the problem, show the matching
//   side plan at the decided price. Premium pays the premium price and
//   earns a completion credit (the price paid back as credit on
//   completion); core pays the core price with NO completion credit.
//   Rejected and therefore absent: premium free-for-life, core free trial
//   then premium price.
// - Free side plan (G77, adopted 2026-12-01): Flagship buyers get 1 free
//   side plan to choose, recommended in order — trial performance, issues
//   reported, most commonly purchased (computed) — with a one-line "why".
//   SCOPE IS OPEN (addition vs replacing the separate free-plan branch,
//   and exactly which purchase kinds qualify), so the claim gate below
//   ships closed: recommendations can be computed in preview, claiming
//   cannot happen until scope is decided and recorded in config.
// - A plan without content and its test does not ship or sell (rule 12);
//   readiness is catalog data, enforced by the logic.

export const SIDE_PLAN_CONFIG = {
  profileId: "profile-1",
  // Member tiers the onboarding match can price. Prices come from the
  // resolver per tier; an unknown tier fails closed (no price shown).
  memberTiers: ["premium", "core"],
  // Exactly one tier earns the completion credit. A single named tier —
  // not a per-tier flag map — so a config edit cannot quietly grant the
  // credit to every tier and collapse the tiers.
  completionCreditTier: "premium",
  freeSidePlan: {
    // "open" until Gavin decides scope; only "decided" opens claiming.
    scopeStatus: "open",
    // Purchase kinds that qualify for the free plan, once scope is
    // decided. Empty while open: nothing qualifies yet.
    eligiblePurchaseKinds: [],
    // Decided count (G77: 1 free side plan to choose).
    freePlanCount: 1,
  },
  // One-line "why" copy is OWED: keys only, never authored lines.
  whyCopyKeys: {
    "trial-performance": "sideplan.why.trial-performance",
    "reported-issue": "sideplan.why.reported-issue",
    "most-purchased": "sideplan.why.most-purchased",
  },
  whyCopyStatus: "owed",
};

// Dynamic data seams. Content owed: both ship empty. Callers (and tests,
// with synthetic fixtures) supply real entries later; a problem or plan
// that is not in the supplied data does not exist to this logic.
export const PROBLEM_REGISTRY = [];
export const SIDE_PLAN_CATALOG = [];

function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

export function validateSidePlanConfig(config) {
  const errors = [];
  if (config === null || typeof config !== "object" || Array.isArray(config)) {
    return ["config must be an object"];
  }
  if (!isNonEmptyString(config.profileId)) {
    errors.push("profileId must be a non-empty string");
  }
  if (
    !Array.isArray(config.memberTiers) ||
    config.memberTiers.length === 0 ||
    config.memberTiers.some((tier) => !isNonEmptyString(tier))
  ) {
    errors.push("memberTiers must be a non-empty list of tier names");
  } else if (new Set(config.memberTiers).size !== config.memberTiers.length) {
    errors.push("memberTiers must be unique");
  }
  if (
    Array.isArray(config.memberTiers) &&
    !config.memberTiers.includes(config.completionCreditTier)
  ) {
    errors.push("completionCreditTier must be one of memberTiers");
  }
  const free = config.freeSidePlan;
  if (free === null || typeof free !== "object" || Array.isArray(free)) {
    errors.push("freeSidePlan must be an object");
  } else {
    if (free.scopeStatus !== "open" && free.scopeStatus !== "decided") {
      errors.push('freeSidePlan.scopeStatus must be "open" or "decided"');
    }
    if (
      !Array.isArray(free.eligiblePurchaseKinds) ||
      free.eligiblePurchaseKinds.some((kind) => !isNonEmptyString(kind)) ||
      new Set(free.eligiblePurchaseKinds).size !==
        free.eligiblePurchaseKinds.length
    ) {
      errors.push(
        "freeSidePlan.eligiblePurchaseKinds must be a list of unique purchase-kind names",
      );
    }
    if (free.scopeStatus === "decided" && free.eligiblePurchaseKinds.length === 0) {
      errors.push(
        "freeSidePlan scope cannot be decided with no eligible purchase kinds",
      );
    }
    if (!Number.isSafeInteger(free.freePlanCount) || free.freePlanCount <= 0) {
      errors.push("freeSidePlan.freePlanCount must be a positive safe integer");
    }
  }
  const whyKeys = config.whyCopyKeys;
  if (whyKeys === null || typeof whyKeys !== "object" || Array.isArray(whyKeys)) {
    errors.push("whyCopyKeys must be an object");
  } else {
    for (const reason of ["trial-performance", "reported-issue", "most-purchased"]) {
      if (!isNonEmptyString(whyKeys[reason])) {
        errors.push(`whyCopyKeys.${reason} must be a non-empty copy key`);
      }
    }
  }
  if (config.whyCopyStatus !== "owed" && config.whyCopyStatus !== "ready") {
    errors.push('whyCopyStatus must be "owed" or "ready"');
  }
  return errors;
}

export function requireValidSidePlanConfig(config) {
  const errors = validateSidePlanConfig(config);
  if (errors.length > 0) {
    throw new RangeError(`invalid side-plan config: ${errors.join("; ")}`);
  }
  return config;
}
