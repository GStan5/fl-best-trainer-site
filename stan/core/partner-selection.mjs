// Stan Core: partner target selection scoring.
//
// Business-agnostic by construction: Core owns the factor names,
// the scoring math, and the config schema. Which partner types
// exist, how each factor is weighted for that type, and where the
// pursue/watch thresholds sit are profile data. A named example
// target belongs in a profile or a document, never here.
//
// Factors are scored 0..5 by the operator from dated evidence.
// Unknown is null, never zero: unknown factors are excluded from
// the weighted average and reported through completeness, so a
// thin-evidence target cannot outrank a proven one by accident.

/** Positive factors: higher is a better target. */
export const PARTNER_POSITIVE_FACTORS = Object.freeze([
  "audience_fit",
  "reach",
  "channel",
  "contact_quality",
  "warm_intro",
]);

/** Negative factors: higher severity is a worse target. */
export const PARTNER_NEGATIVE_FACTORS = Object.freeze([
  "existing_internal_solution",
  "corporate_approval",
  "no_current_audience",
  "wrong_decision_maker",
  "no_clickable_channel",
]);

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function checkExactKeys(obj, allowed, path, problems) {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) problems.push(`${path}: unknown field: ${key}`);
  }
  for (const key of allowed) {
    if (!(key in obj)) problems.push(`${path}: missing field: ${key}`);
  }
}

function checkWeights(weights, factors, path, problems) {
  if (!isPlainObject(weights)) {
    problems.push(`${path} must be an object`);
    return;
  }
  checkExactKeys(weights, factors, path, problems);
  let total = 0;
  for (const factor of factors) {
    const weight = weights[factor];
    if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0) {
      problems.push(`${path}.${factor} must be a non-negative number`);
    } else {
      total += weight;
    }
  }
  if (total <= 0) problems.push(`${path} weights must sum above zero`);
}

/**
 * Validate a profile partner-selection config:
 * { types: [{ id, label, positive_weights, negative_weights,
 *             pursue_threshold, watch_threshold,
 *             minimum_completeness }] }
 * Thresholds are on the -100..100 score scale; completeness is
 * the 0..1 share of factors that must be known before a verdict
 * other than insufficient-evidence is allowed.
 */
export function validatePartnerSelectionConfig(config) {
  const problems = [];
  if (!isPlainObject(config)) return ["partner_selection must be an object"];
  checkExactKeys(config, ["types"], "partner_selection", problems);
  if (!Array.isArray(config.types)) {
    problems.push("partner_selection.types must be an array");
    return problems;
  }
  // An empty types array is honest config: no partner type has been
  // decided yet, so no weights or thresholds are invented. Scoring a
  // target then fails as an unconfigured type, never as a verdict.
  const seen = new Set();
  config.types.forEach((type, i) => {
    const path = `partner_selection.types[${i}]`;
    if (!isPlainObject(type)) {
      problems.push(`${path} must be an object`);
      return;
    }
    checkExactKeys(
      type,
      [
        "id",
        "label",
        "positive_weights",
        "negative_weights",
        "pursue_threshold",
        "watch_threshold",
        "minimum_completeness",
      ],
      path,
      problems,
    );
    if (typeof type.id !== "string" || !SLUG.test(type.id)) {
      problems.push(`${path}.id must be a lowercase slug`);
    } else if (seen.has(type.id)) {
      problems.push(`${path}.id duplicates an earlier type id: ${type.id}`);
    } else {
      seen.add(type.id);
    }
    if (typeof type.label !== "string" || type.label.trim().length === 0) {
      problems.push(`${path}.label must be a non-empty string`);
    }
    checkWeights(type.positive_weights, PARTNER_POSITIVE_FACTORS, `${path}.positive_weights`, problems);
    checkWeights(type.negative_weights, PARTNER_NEGATIVE_FACTORS, `${path}.negative_weights`, problems);
    for (const field of ["pursue_threshold", "watch_threshold"]) {
      if (typeof type[field] !== "number" || type[field] < -100 || type[field] > 100) {
        problems.push(`${path}.${field} must be a number from -100 to 100`);
      }
    }
    if (
      typeof type.pursue_threshold === "number" &&
      typeof type.watch_threshold === "number" &&
      type.pursue_threshold <= type.watch_threshold
    ) {
      problems.push(`${path}.pursue_threshold must exceed watch_threshold`);
    }
    if (
      typeof type.minimum_completeness !== "number" ||
      type.minimum_completeness < 0 ||
      type.minimum_completeness > 1
    ) {
      problems.push(`${path}.minimum_completeness must be a number from 0 to 1`);
    }
  });
  return problems;
}

function weightedScore(scores, weights, factors) {
  let weighted = 0;
  let weightTotal = 0;
  let known = 0;
  for (const factor of factors) {
    const value = scores?.[factor];
    if (value === null || value === undefined) continue;
    weighted += value * weights[factor];
    weightTotal += weights[factor];
    known += 1;
  }
  return {
    // Normalized to 0..100 over known factors only.
    score: weightTotal > 0 ? (weighted / weightTotal / 5) * 100 : null,
    known,
  };
}

function checkFactorScores(scores, factors, path, problems) {
  if (!isPlainObject(scores)) {
    problems.push(`${path} must be an object`);
    return;
  }
  checkExactKeys(scores, factors, path, problems);
  for (const factor of factors) {
    const value = scores[factor];
    if (value !== null && (typeof value !== "number" || value < 0 || value > 5)) {
      problems.push(`${path}.${factor} must be null (unknown) or a number from 0 to 5`);
    }
  }
}

/**
 * Score one partner target against its type config.
 * Target: { id, type_id, positive: {factor: 0..5|null},
 *           negative: {factor: 0..5|null}, evidence_date }
 * Returns { status, score, positive_score, negative_score,
 * completeness, findings }. Status is pursue, watch, pass, or
 * insufficient-evidence. Score is positive minus negative on a
 * -100..100 scale, computed over known factors only.
 */
export function scorePartnerTarget(target, config) {
  const configProblems = validatePartnerSelectionConfig(config);
  if (configProblems.length > 0) {
    return { status: "invalid", score: null, findings: configProblems };
  }
  const problems = [];
  if (!isPlainObject(target)) {
    return { status: "invalid", score: null, findings: ["target must be an object"] };
  }
  checkExactKeys(
    target,
    ["id", "type_id", "positive", "negative", "evidence_date"],
    "target",
    problems,
  );
  if (typeof target.id !== "string" || !SLUG.test(target.id)) {
    problems.push("target.id must be a lowercase slug");
  }
  const type = config.types.find((t) => t.id === target.type_id);
  if (!type) problems.push(`target.type_id is not a configured type: ${target.type_id}`);
  checkFactorScores(target.positive, PARTNER_POSITIVE_FACTORS, "target.positive", problems);
  checkFactorScores(target.negative, PARTNER_NEGATIVE_FACTORS, "target.negative", problems);
  if (!ISO_DATE.test(target.evidence_date ?? "")) {
    problems.push("target.evidence_date must be an ISO date (YYYY-MM-DD)");
  }
  if (problems.length > 0) return { status: "invalid", score: null, findings: problems };

  const positive = weightedScore(target.positive, type.positive_weights, PARTNER_POSITIVE_FACTORS);
  const negative = weightedScore(target.negative, type.negative_weights, PARTNER_NEGATIVE_FACTORS);
  const totalFactors = PARTNER_POSITIVE_FACTORS.length + PARTNER_NEGATIVE_FACTORS.length;
  const completeness = (positive.known + negative.known) / totalFactors;
  const findings = [];
  if (positive.score === null || negative.score === null) {
    findings.push("one side has no known factors; score needs both sides evidenced");
    return {
      status: "insufficient-evidence",
      score: null,
      positive_score: positive.score,
      negative_score: negative.score,
      completeness,
      findings,
    };
  }
  const score = Math.round((positive.score - negative.score) * 10) / 10;
  if (completeness < type.minimum_completeness) {
    findings.push(
      `completeness ${completeness.toFixed(2)} below type minimum ${type.minimum_completeness}; gather evidence before deciding`,
    );
    return {
      status: "insufficient-evidence",
      score,
      positive_score: Math.round(positive.score * 10) / 10,
      negative_score: Math.round(negative.score * 10) / 10,
      completeness,
      findings,
    };
  }
  const status =
    score >= type.pursue_threshold ? "pursue" : score >= type.watch_threshold ? "watch" : "pass";
  return {
    status,
    score,
    positive_score: Math.round(positive.score * 10) / 10,
    negative_score: Math.round(negative.score * 10) / 10,
    completeness,
    findings,
  };
}

/**
 * Rank targets best first. Insufficient-evidence and invalid
 * targets sort last, never ahead of a scored target.
 */
export function rankPartnerTargets(targets, config) {
  return targets
    .map((target) => ({ target, result: scorePartnerTarget(target, config) }))
    .sort((a, b) => {
      const rank = (r) => (r.status === "invalid" ? 2 : r.status === "insufficient-evidence" ? 1 : 0);
      if (rank(a.result) !== rank(b.result)) return rank(a.result) - rank(b.result);
      return (b.result.score ?? -Infinity) - (a.result.score ?? -Infinity);
    });
}
