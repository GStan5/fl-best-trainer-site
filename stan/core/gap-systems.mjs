// Stan Core: gap systems beyond the framework map.
//
// The framework rows say what exists. These systems say whether a
// slice is ready, measurable, supportable, and worth continuing.
// Each is a named readiness checklist scored the same way: Core
// owns the system names, minimum business stage, and scoring
// math; the profile owns the checks, weights, and thresholds for
// its business. Later-stage systems are parked by stage, never
// built ahead of evidence. Unknown checks are null, never zero.

import { BUSINESS_STAGES } from "./context.mjs";

/**
 * Gap systems with the earliest business stage each is judged at.
 * Below that stage the system reports deferred, not failed.
 */
export const GAP_SYSTEMS = Object.freeze([
  { id: "channel-selection", minimum_stage: "development" },
  { id: "offer-product-readiness", minimum_stage: "development" },
  { id: "proof-inventory", minimum_stage: "development" },
  { id: "measurement-data-quality", minimum_stage: "development" },
  { id: "capacity-queue", minimum_stage: "development" },
  { id: "compliance-readiness", minimum_stage: "development" },
  { id: "support-readiness", minimum_stage: "pre-launch" },
  { id: "accessibility", minimum_stage: "development" },
  { id: "experiment-design", minimum_stage: "pre-launch" },
  { id: "kill-continue-rules", minimum_stage: "development" },
  { id: "decision-quality", minimum_stage: "development" },
  { id: "governance-continuity", minimum_stage: "development" },
].map((entry) => Object.freeze(entry)));

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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

/**
 * Validate a profile gap-systems config:
 * { systems: [{ id, ready_threshold, minimum_completeness,
 *               checks: [{ id, label, weight }] }] }
 * Every Core gap system must be configured exactly once, so a
 * profile cannot silently drop a system it finds inconvenient.
 */
export function validateGapSystemsConfig(config) {
  const problems = [];
  if (!isPlainObject(config)) return ["gap_systems must be an object"];
  checkExactKeys(config, ["systems"], "gap_systems", problems);
  if (!Array.isArray(config.systems)) {
    problems.push("gap_systems.systems must be an array");
    return problems;
  }
  const expected = GAP_SYSTEMS.map((s) => s.id);
  const seen = new Set();
  config.systems.forEach((system, i) => {
    const path = `gap_systems.systems[${i}]`;
    if (!isPlainObject(system)) {
      problems.push(`${path} must be an object`);
      return;
    }
    checkExactKeys(
      system,
      ["id", "ready_threshold", "minimum_completeness", "checks"],
      path,
      problems,
    );
    if (!expected.includes(system.id)) {
      problems.push(`${path}.id is not a core gap system: ${system.id}`);
    } else if (seen.has(system.id)) {
      problems.push(`${path}.id duplicates an earlier system: ${system.id}`);
    } else {
      seen.add(system.id);
    }
    if (
      typeof system.ready_threshold !== "number" ||
      system.ready_threshold < 0 ||
      system.ready_threshold > 100
    ) {
      problems.push(`${path}.ready_threshold must be a number from 0 to 100`);
    }
    if (
      typeof system.minimum_completeness !== "number" ||
      system.minimum_completeness < 0 ||
      system.minimum_completeness > 1
    ) {
      problems.push(`${path}.minimum_completeness must be a number from 0 to 1`);
    }
    if (!Array.isArray(system.checks) || system.checks.length === 0) {
      problems.push(`${path}.checks must be a non-empty array`);
      return;
    }
    const checkIds = new Set();
    system.checks.forEach((check, j) => {
      const checkPath = `${path}.checks[${j}]`;
      if (!isPlainObject(check)) {
        problems.push(`${checkPath} must be an object`);
        return;
      }
      checkExactKeys(check, ["id", "label", "weight"], checkPath, problems);
      if (typeof check.id !== "string" || !SLUG.test(check.id)) {
        problems.push(`${checkPath}.id must be a lowercase slug`);
      } else if (checkIds.has(check.id)) {
        problems.push(`${checkPath}.id duplicates an earlier check: ${check.id}`);
      } else {
        checkIds.add(check.id);
      }
      if (typeof check.label !== "string" || check.label.trim().length === 0) {
        problems.push(`${checkPath}.label must be a non-empty string`);
      }
      if (typeof check.weight !== "number" || !(check.weight > 0)) {
        problems.push(`${checkPath}.weight must be a positive number`);
      }
    });
  });
  for (const id of expected) {
    if (!seen.has(id)) problems.push(`gap_systems.systems is missing core system: ${id}`);
  }
  return problems;
}

/**
 * Score one gap system from check results.
 * Results: { [check_id]: 0..5 | null } — null is unknown and is
 * excluded, reported through completeness, never counted as zero.
 * Business stage below the system minimum returns deferred.
 * Returns { status, score, completeness, findings } with status
 * ready, not-ready, insufficient-evidence, deferred, or invalid.
 */
export function scoreGapSystem(systemId, results, config, businessStage) {
  const configProblems = validateGapSystemsConfig(config);
  if (configProblems.length > 0) {
    return { status: "invalid", score: null, findings: configProblems };
  }
  const definition = GAP_SYSTEMS.find((s) => s.id === systemId);
  if (!definition) {
    return { status: "invalid", score: null, findings: [`unknown gap system: ${systemId}`] };
  }
  const stageIndex = BUSINESS_STAGES.indexOf(businessStage);
  if (stageIndex === -1) {
    return {
      status: "invalid",
      score: null,
      findings: [`business stage must be one of: ${BUSINESS_STAGES.join(", ")}`],
    };
  }
  if (stageIndex < BUSINESS_STAGES.indexOf(definition.minimum_stage)) {
    return {
      status: "deferred",
      score: null,
      completeness: 0,
      findings: [
        `deferred: ${systemId} is judged from stage ${definition.minimum_stage}, business is at ${businessStage}`,
      ],
    };
  }
  const system = config.systems.find((s) => s.id === systemId);
  const problems = [];
  if (!isPlainObject(results)) {
    return { status: "invalid", score: null, findings: ["results must be an object"] };
  }
  checkExactKeys(results, system.checks.map((c) => c.id), "results", problems);
  for (const check of system.checks) {
    const value = results[check.id];
    if (value !== null && value !== undefined &&
        (typeof value !== "number" || value < 0 || value > 5)) {
      problems.push(`results.${check.id} must be null (unknown) or a number from 0 to 5`);
    }
  }
  if (problems.length > 0) return { status: "invalid", score: null, findings: problems };

  let weighted = 0;
  let weightTotal = 0;
  let known = 0;
  for (const check of system.checks) {
    const value = results[check.id];
    if (value === null || value === undefined) continue;
    weighted += value * check.weight;
    weightTotal += check.weight;
    known += 1;
  }
  const completeness = known / system.checks.length;
  if (weightTotal === 0 || completeness < system.minimum_completeness) {
    return {
      status: "insufficient-evidence",
      score: weightTotal > 0 ? Math.round((weighted / weightTotal / 5) * 1000) / 10 : null,
      completeness,
      findings: [
        `completeness ${completeness.toFixed(2)} below minimum ${system.minimum_completeness}; unknown checks are not zeros`,
      ],
    };
  }
  const score = Math.round((weighted / weightTotal / 5) * 1000) / 10;
  return {
    status: score >= system.ready_threshold ? "ready" : "not-ready",
    score,
    completeness,
    findings: [],
  };
}
