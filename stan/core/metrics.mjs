// Stan Core: metric definitions and observation judging.
//
// Core owns only generic funnel metrics and the judging rules.
// Business-specific funnel steps belong in profile config under
// metric_definitions. Unknown counts stay blank, never faked zero;
// a rate below its minimum sample is a hypothesis, not a verdict.

import { daysBetween, isValidIsoDate, todayIsoDate } from "./dates.mjs";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const METRIC_DEFINITION_FIELDS = Object.freeze([
  "id",
  "numerator",
  "denominator",
  "minimum_sample",
  "window_days",
  "bar",
  "direction",
]);

export const METRIC_DIRECTIONS = Object.freeze([
  "higher-is-better",
  "lower-is-better",
]);

function freezeDefinition(definition) {
  return Object.freeze({ ...definition });
}

/** Generic metrics every profile inherits. Bars stay null until decided. */
export const CORE_METRIC_DEFINITIONS = Object.freeze([
  freezeDefinition({
    id: "opt-in-rate",
    numerator: "opt-ins",
    denominator: "visitors",
    minimum_sample: 100,
    window_days: 28,
    bar: null,
    direction: "higher-is-better",
  }),
  freezeDefinition({
    id: "lead-to-buyer-rate",
    numerator: "buyers",
    denominator: "leads",
    minimum_sample: 100,
    window_days: 28,
    bar: null,
    direction: "higher-is-better",
  }),
]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Validate metric definitions. Empty is honest: it means the profile
 * has not decided any business-specific metric yet.
 * @param {unknown} definitions
 * @param {string} [path]
 * @param {Iterable<string>} [reservedIds] Ids that may not be redefined.
 * @returns {string[]}
 */
export function validateMetricDefinitions(
  definitions,
  path = "metric_definitions",
  reservedIds = [],
) {
  const problems = [];
  if (!Array.isArray(definitions)) return [`${path} must be an array`];

  const reserved = new Set(reservedIds);
  const seen = new Set();
  definitions.forEach((definition, index) => {
    const itemPath = `${path}[${index}]`;
    if (!isPlainObject(definition)) {
      problems.push(`${itemPath} must be an object`);
      return;
    }
    for (const key of Object.keys(definition)) {
      if (!METRIC_DEFINITION_FIELDS.includes(key)) {
        problems.push(`${itemPath}: unknown field: ${key}`);
      }
    }
    for (const field of METRIC_DEFINITION_FIELDS) {
      if (!(field in definition)) problems.push(`${itemPath}: missing field: ${field}`);
    }
    if (typeof definition.id !== "string" || !SLUG.test(definition.id)) {
      problems.push(`${itemPath}.id must be a lowercase slug`);
    } else {
      if (seen.has(definition.id)) problems.push(`${itemPath}.id duplicates an earlier metric`);
      if (reserved.has(definition.id)) {
        problems.push(`${itemPath}.id redefines a reserved metric: ${definition.id}`);
      }
      seen.add(definition.id);
    }
    for (const field of ["numerator", "denominator"]) {
      if (!isNonEmptyString(definition[field])) {
        problems.push(`${itemPath}.${field} must be a non-empty string`);
      }
    }
    if (
      isNonEmptyString(definition.numerator) &&
      isNonEmptyString(definition.denominator) &&
      definition.numerator.trim().toLowerCase() === definition.denominator.trim().toLowerCase()
    ) {
      problems.push(`${itemPath}.numerator and denominator must differ`);
    }
    if (!Number.isInteger(definition.minimum_sample) || definition.minimum_sample < 30) {
      problems.push(`${itemPath}.minimum_sample must be an integer of at least 30: a profile cannot erase the sample gate`);
    }
    if (!Number.isInteger(definition.window_days) || definition.window_days < 7 || definition.window_days > 366) {
      problems.push(`${itemPath}.window_days must be an integer of at least 7`);
    }
    if (
      definition.bar !== null &&
      (typeof definition.bar !== "number" ||
        !Number.isFinite(definition.bar) ||
        definition.bar < 0 ||
        definition.bar > 1)
    ) {
      problems.push(`${itemPath}.bar must be null (undecided) or a rate from 0 to 1`);
    }
    if (!METRIC_DIRECTIONS.includes(definition.direction)) {
      problems.push(`${itemPath}.direction must be one of: ${METRIC_DIRECTIONS.join(", ")}`);
    }
    if (typeof definition.bar === "number") {
      if (definition.direction === "higher-is-better" && definition.bar <= 0) {
        problems.push(`${itemPath}.bar must be above zero for a higher-is-better metric`);
      }
      if (definition.direction === "lower-is-better" && definition.bar >= 1) {
        problems.push(`${itemPath}.bar must be below one for a lower-is-better metric`);
      }
    }
  });
  return problems;
}

export const METRIC_OVERRIDE_FIELDS = Object.freeze([
  "id",
  "minimum_sample",
  "window_days",
  "bar",
  "direction",
]);

/**
 * Validate profile overrides for generic Core metrics. This is how a
 * profile sets a Core bar, sample, or window without redefining the
 * metric or leaking its funnel into Core.
 */
export function validateMetricOverrides(overrides, path = "metric_overrides") {
  const problems = [];
  if (!Array.isArray(overrides)) return [`${path} must be an array`];
  const coreIds = new Set(CORE_METRIC_DEFINITIONS.map((d) => d.id));
  const seen = new Set();
  overrides.forEach((override, index) => {
    const itemPath = `${path}[${index}]`;
    if (!isPlainObject(override)) {
      problems.push(`${itemPath} must be an object`);
      return;
    }
    for (const key of Object.keys(override)) {
      if (!METRIC_OVERRIDE_FIELDS.includes(key)) {
        problems.push(`${itemPath}: unknown field: ${key}`);
      }
    }
    if (!coreIds.has(override.id)) {
      problems.push(`${itemPath}.id must name a generic Core metric`);
    } else if (seen.has(override.id)) {
      problems.push(`${itemPath}.id duplicates an earlier override`);
    }
    seen.add(override.id);
    const changed = METRIC_OVERRIDE_FIELDS.slice(1).filter((f) => f in override);
    if (changed.length === 0) {
      problems.push(`${itemPath} must override at least one field`);
    }
    if (
      "minimum_sample" in override &&
      (!Number.isInteger(override.minimum_sample) || override.minimum_sample < 30)
    ) {
      problems.push(`${itemPath}.minimum_sample must be a positive integer`);
    }
    if (
      "window_days" in override &&
      (!Number.isInteger(override.window_days) || override.window_days < 7 || override.window_days > 366)
    ) {
      problems.push(`${itemPath}.window_days must be a positive integer`);
    }
    if (
      "bar" in override &&
      override.bar !== null &&
      (typeof override.bar !== "number" ||
        !Number.isFinite(override.bar) ||
        override.bar < 0 ||
        override.bar > 1)
    ) {
      problems.push(`${itemPath}.bar must be null (undecided) or a rate from 0 to 1`);
    }
    if ("direction" in override && !METRIC_DIRECTIONS.includes(override.direction)) {
      problems.push(`${itemPath}.direction must be one of: ${METRIC_DIRECTIONS.join(", ")}`);
    }
    const coreDefinition = CORE_METRIC_DEFINITIONS.find((d) => d.id === override.id);
    if (coreDefinition && typeof override.bar === "number") {
      const direction = override.direction ?? coreDefinition.direction;
      if (direction === "higher-is-better" && override.bar <= 0) {
        problems.push(`${itemPath}.bar must be above zero for a higher-is-better metric`);
      }
      if (direction === "lower-is-better" && override.bar >= 1) {
        problems.push(`${itemPath}.bar must be below one for a lower-is-better metric`);
      }
    }
  });
  return problems;
}

/**
 * Resolve the metric surface for one profile: generic Core metrics
 * first, then profile-owned metrics. A profile may not silently
 * redefine a Core metric.
 * @param {{metric_definitions?: unknown}} profile
 */
export function resolveMetricDefinitions(profile) {
  const definitions = profile?.metric_definitions;
  const overrides = profile?.metric_overrides;
  const problems = [
    ...validateMetricDefinitions(
      definitions,
      "profile.metric_definitions",
      CORE_METRIC_DEFINITIONS.map((definition) => definition.id),
    ),
    ...validateMetricOverrides(overrides, "profile.metric_overrides"),
  ];
  if (problems.length > 0) {
    throw new Error(`invalid metric definitions:\n${problems.join("\n")}`);
  }
  const overrideById = new Map(overrides.map((override) => [override.id, override]));
  return Object.freeze([
    ...CORE_METRIC_DEFINITIONS.map((definition) =>
      freezeDefinition({ ...definition, ...(overrideById.get(definition.id) ?? {}), origin: "core" }),
    ),
    ...definitions.map((definition) => freezeDefinition({ ...definition, origin: "profile" })),
  ]);
}

function blankResult(definition, status, findings, sampleSize = null, observation = null) {
  return Object.freeze({
    metric_id: definition.id,
    status,
    rate: null,
    level: null,
    prior_rate: null,
    change: null,
    rate_of_change: null,
    sample_size: sampleSize,
    minimum_sample: definition.minimum_sample,
    window_days: definition.window_days,
    window_start: observation?.window_start ?? null,
    window_end: observation?.window_end ?? null,
    bar: definition.bar,
    direction: definition.direction,
    verdict: "unjudged",
    findings: Object.freeze(findings),
  });
}

/**
 * Judge one observation for a metric resolved from the profile.
 * The caller names the metric; it cannot redefine sample, window,
 * or bar at judging time.
 *
 * Observation shape:
 * { numerator_count, denominator_count, prior_rate,
 *   window_start, window_end, evidence_date, as_of_date }
 * Counts may be null when unknown. prior_rate may be null when no
 * comparable prior window exists. The inclusive window must match
 * the definition, and evidence must be fresh within one window.
 */
export function evaluateMetricObservation(profile, metricId, observation) {
  const definition = resolveMetricDefinitions(profile).find((d) => d.id === metricId);
  if (!definition) throw new Error(`unknown metric id: ${metricId}`);
  if (!isPlainObject(observation)) {
    return blankResult(definition, "invalid", ["observation must be an object"]);
  }

  const allowed = [
    "numerator_count", "denominator_count", "prior_rate",
    "window_start", "window_end", "evidence_date", "as_of_date",
  ];
  const findings = [];
  for (const key of Object.keys(observation)) {
    if (!allowed.includes(key)) findings.push(`observation: unknown field: ${key}`);
  }
  for (const field of allowed) {
    if (!(field in observation)) findings.push(`observation: missing field: ${field}`);
  }
  for (const field of ["numerator_count", "denominator_count"]) {
    const value = observation[field];
    if (value !== null && (!Number.isInteger(value) || value < 0)) {
      findings.push(`observation.${field} must be null (unknown) or a non-negative integer`);
    }
  }
  if (
    observation.prior_rate !== null &&
    (typeof observation.prior_rate !== "number" ||
      !Number.isFinite(observation.prior_rate) ||
      observation.prior_rate < 0 ||
      observation.prior_rate > 1)
  ) {
    findings.push("observation.prior_rate must be null or a rate from 0 to 1");
  }
  for (const field of ["window_start", "window_end", "evidence_date", "as_of_date"]) {
    if (!isValidIsoDate(observation[field])) {
      findings.push(`observation.${field} must be a valid ISO calendar date (YYYY-MM-DD)`);
    }
  }
  if (
    isValidIsoDate(observation.window_start) &&
    isValidIsoDate(observation.window_end)
  ) {
    const inclusiveDays = daysBetween(observation.window_start, observation.window_end) + 1;
    if (inclusiveDays !== definition.window_days) {
      findings.push(
        `observation window must be exactly ${definition.window_days} inclusive days`,
      );
    }
  }
  if (
    isValidIsoDate(observation.window_end) &&
    isValidIsoDate(observation.evidence_date) &&
    observation.evidence_date < observation.window_end
  ) {
    findings.push("observation.evidence_date must not precede window_end");
  }
  if (
    isValidIsoDate(observation.evidence_date) &&
    isValidIsoDate(observation.as_of_date)
  ) {
    if (observation.evidence_date > observation.as_of_date) {
      findings.push("observation.evidence_date must not be after as_of_date");
    } else if (
      daysBetween(observation.evidence_date, observation.as_of_date) >
      definition.window_days
    ) {
      findings.push("observation evidence is stale: older than one metric window");
    }
  }
  if (
    isValidIsoDate(observation.window_end) &&
    isValidIsoDate(observation.as_of_date) &&
    daysBetween(observation.window_end, observation.as_of_date) >
      definition.window_days
  ) {
    findings.push("observation window is stale: ended more than one metric window ago");
  }
  if (
    Number.isInteger(observation.numerator_count) &&
    Number.isInteger(observation.denominator_count) &&
    observation.numerator_count > observation.denominator_count
  ) {
    findings.push("observation.numerator_count must not exceed denominator_count for a rate metric");
  }
  for (const field of ["window_start", "window_end", "evidence_date", "as_of_date"]) {
    if (isValidIsoDate(observation[field]) && observation[field] > todayIsoDate()) {
      findings.push(`observation.${field} must not be in the future`);
    }
  }
  if (isValidIsoDate(observation.as_of_date) && daysBetween(observation.as_of_date, todayIsoDate()) > definition.window_days) {
    findings.push("observation.as_of_date is stale: older than one metric window");
  }
  if (findings.length > 0) return blankResult(definition, "invalid", findings, null, observation);

  const { numerator_count: numerator, denominator_count: denominator } = observation;
  if (numerator === null || denominator === null) {
    return blankResult(definition, "blank", [
      "unknown count stays blank, never faked zero",
    ], denominator, observation);
  }
  if (denominator === 0) {
    return blankResult(definition, "blank", [
      "zero denominator has no rate; blank is not a zero rate",
    ], 0, observation);
  }

  const rate = numerator / denominator;
  const priorRate = observation.prior_rate;
  const change = priorRate === null ? null : rate - priorRate;
  const rateOfChange =
    priorRate === null || priorRate === 0 ? null : change / priorRate;
  const judgeable = denominator >= definition.minimum_sample;
  let verdict = "unjudged";
  if (judgeable && definition.bar !== null) {
    const meets =
      definition.direction === "higher-is-better"
        ? rate >= definition.bar
        : rate <= definition.bar;
    verdict = meets ? "meets-bar" : "misses-bar";
  }

  return Object.freeze({
    metric_id: definition.id,
    status: judgeable ? "judgeable" : "insufficient-sample",
    rate,
    level: rate,
    prior_rate: priorRate,
    change,
    rate_of_change: rateOfChange,
    sample_size: denominator,
    minimum_sample: definition.minimum_sample,
    window_days: definition.window_days,
    window_start: observation.window_start,
    window_end: observation.window_end,
    bar: definition.bar,
    direction: definition.direction,
    verdict,
    findings: Object.freeze(
      judgeable
        ? []
        : ["below minimum sample: one observation is a hypothesis, not a verdict"],
    ),
  });
}
