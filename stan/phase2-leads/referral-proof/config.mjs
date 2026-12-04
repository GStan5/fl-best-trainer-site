// Referral / proof — profile config.
//
// Preview-only pure logic. No database, network, payment, email, or site
// imports; nothing in the live site imports this. Every tunable lives here
// (profile data) — the logic modules hardcode no windows, thresholds,
// catalogs, rewards, or prices.
//
// Honesty rules encoded by shape, not by copy:
// - Rewards are OPEN decisions: both reward slots are null, so eligibility
//   can never resolve to a grant from this profile. A caller that one day
//   supplies a decided reward config gets eligibility facts only; granting
//   stays downstream.
// - No proof content lives here. Proof items arrive as inputs with an
//   opaque textRef; this module never invents a testimonial, a quote, a
//   name, or a number.
// - Zero-contact: every call to action this module can emit is a link.
//   There is no reply / call / message action in the catalog.

export const REFERRAL_PROOF_CONFIG = {
  profileId: "profile-1",
  // First-touch attribution window (profile data). A conversion after the
  // window is not attributed to the first touch. The partner-tracking
  // preview used 90 days; that preview is not live, so this is a profile
  // assumption to re-decide at wiring time, not a decided promise.
  attributionWindowDays: 90,
  // Referrer kinds are distinct systems and are never merged: a partner
  // (business sharing the guide) is not a member (customer sharing a win).
  referrerKinds: ["partner", "member"],
  conversionKinds: ["guide_signup", "purchase"],
  // OPEN: no referral reward is decided for either kind. null = gated.
  // A decided shape would be { rewardId, triggerConversionKind } per kind;
  // one kind's config never enables the other.
  rewards: {
    partner: null,
    member: null,
  },
  proof: {
    // A proof item older than this is stale and not usable (profile data).
    freshnessDays: 365,
    // Aggregate stats below this denominator are a single-dot hypothesis:
    // counts may be shown, a rate may not.
    aggregateMinSample: 100,
    // Surfaces proof may be permissioned for. Permission is per-surface;
    // a grant for one surface never implies another.
    surfaces: ["guide", "sales_page", "email", "share_card"],
    // Proof-moment triggers arrive as facts from other systems (retest,
    // tracker, plan completion). This module recomputes none of them.
    momentTriggers: [
      "retest_improvement",
      "plan_completion",
      "tenure_block",
      "streak_milestone",
    ],
    // OPEN: no proof-ask cooldown is decided. null = only same-period
    // dedupe applies. A supplied number enforces that many days between
    // asks to the same member.
    askCooldownDays: null,
  },
};

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

export function validateReferralProofConfig(config) {
  const errors = [];
  if (!isPlainObject(config)) return ["config must be an object"];
  if (typeof config.profileId !== "string" || config.profileId.length === 0) {
    errors.push("profileId must be a non-empty string");
  }
  if (
    !Number.isSafeInteger(config.attributionWindowDays) ||
    config.attributionWindowDays <= 0
  ) {
    errors.push("attributionWindowDays must be a positive safe integer");
  }
  for (const field of ["referrerKinds", "conversionKinds"]) {
    const v = config[field];
    if (
      !Array.isArray(v) ||
      v.length === 0 ||
      v.some((x) => typeof x !== "string" || x.length === 0) ||
      new Set(v).size !== v.length
    ) {
      errors.push(`${field} must be a non-empty list of unique strings`);
    }
  }
  if (!isPlainObject(config.rewards)) {
    errors.push("rewards must be an object keyed by referrer kind");
  } else if (Array.isArray(config.referrerKinds)) {
    for (const kind of config.referrerKinds) {
      const r = config.rewards[kind];
      if (r === null || r === undefined) continue; // open decision: gated
      if (
        !isPlainObject(r) ||
        typeof r.rewardId !== "string" ||
        r.rewardId.length === 0 ||
        !config.conversionKinds?.includes(r.triggerConversionKind)
      ) {
        errors.push(
          `rewards.${kind} must be null (open) or { rewardId, triggerConversionKind } with a known conversion kind`,
        );
      }
    }
    for (const key of Object.keys(config.rewards)) {
      if (!config.referrerKinds.includes(key)) {
        errors.push(`rewards.${key} is not a known referrer kind`);
      }
    }
  }
  const proof = config.proof;
  if (!isPlainObject(proof)) {
    errors.push("proof must be an object");
  } else {
    if (!Number.isSafeInteger(proof.freshnessDays) || proof.freshnessDays <= 0) {
      errors.push("proof.freshnessDays must be a positive safe integer");
    }
    if (
      !Number.isSafeInteger(proof.aggregateMinSample) ||
      proof.aggregateMinSample < 2
    ) {
      errors.push(
        "proof.aggregateMinSample must be a safe integer >= 2 (one dot is never a rate)",
      );
    }
    for (const field of ["surfaces", "momentTriggers"]) {
      const v = proof[field];
      if (
        !Array.isArray(v) ||
        v.length === 0 ||
        v.some((x) => typeof x !== "string" || x.length === 0) ||
        new Set(v).size !== v.length
      ) {
        errors.push(`proof.${field} must be a non-empty list of unique strings`);
      }
    }
    const cd = proof.askCooldownDays;
    if (cd !== null && cd !== undefined && (!Number.isSafeInteger(cd) || cd < 0)) {
      errors.push("proof.askCooldownDays must be null (open) or a non-negative safe integer");
    }
  }
  return errors;
}

export function assertValidReferralProofConfig(config) {
  const errors = validateReferralProofConfig(config);
  if (errors.length > 0) {
    throw new TypeError(`invalid referral/proof config: ${errors.join("; ")}`);
  }
  return config;
}
