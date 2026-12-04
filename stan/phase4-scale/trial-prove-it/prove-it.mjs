// Prove-it flow, pure logic: baseline assessment (steps 1-3 structure) and
// Day 42 retest comparison (step 5). The explanation/mapping copy itself is
// OWED content — this module structures which problems exist, of which kind,
// in which order, and whether finished copy exists for each. It never
// fabricates a problem, a band, a meaning, or a fix.
//
// Rules encoded:
// - BOTH problem kinds surface: revealed by the test (score below the
//   authored concern threshold) and already known (reported by the member),
//   each mapped to the program work that addresses it via the registry.
// - A missing threshold (content owed) asserts nothing for that ability.
// - Any one ability improving is progress; the guarantee-relevant outcome
//   "nothing improved" requires every ability flat or declined.
// - A nothing-improved retest requires the encouragement screen AND keeps
//   the claim tap visible (decided 2026-11-30).

import { requireValidTrialConfig } from "./config.mjs";

function requireScores(config, scores, field) {
  if (scores === null || typeof scores !== "object" || Array.isArray(scores)) {
    throw new TypeError(`${field} must be an object of ability scores`);
  }
  for (const ability of config.abilities) {
    const value = scores[ability.id];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new RangeError(
        `${field}.${ability.id} must be a finite number >= 0, got ${value}`,
      );
    }
  }
  for (const key of Object.keys(scores)) {
    if (!config.abilities.some((a) => a.id === key)) {
      throw new RangeError(`${field} has unknown ability ${key}`);
    }
  }
}

export function assessBaseline(config, input) {
  requireValidTrialConfig(config);
  const { scores, reportedIssues = [], problemRegistry } = input ?? {};
  requireScores(config, scores, "scores");
  if (!Array.isArray(reportedIssues)) {
    throw new TypeError("reportedIssues must be a list of problem ids");
  }
  if (!Array.isArray(problemRegistry)) {
    throw new TypeError("problemRegistry must be a list");
  }

  const abilities = config.abilities.map((ability) => {
    const threshold = config.abilityConcernBelow?.[ability.id] ?? null;
    const score = scores[ability.id];
    return {
      id: ability.id,
      unit: ability.unit,
      score,
      concernBelow: threshold,
      band:
        threshold === null ? "unknown" : score < threshold ? "concern" : "ok",
      // Relative shortfall ranks revealed problems worst-first. Null when
      // no authored threshold exists — never ranked on an invented band.
      shortfallRatio: threshold === null ? null : score / threshold,
    };
  });

  const problems = [];
  for (const ability of abilities) {
    if (ability.band !== "concern") continue;
    const entry = problemRegistry.find(
      (p) => p.source === "baseline" && p.abilityId === ability.id,
    );
    problems.push({
      problemId: entry ? entry.id : `unmapped-baseline-${ability.id}`,
      kind: "revealed",
      abilityId: ability.id,
      shortfallRatio: ability.shortfallRatio,
      explainCopyKey: entry ? entry.explainCopyKey : null,
      fixCopyKey: entry ? entry.fixCopyKey : null,
      copyReady: Boolean(entry) && entry.copyStatus === "ready",
    });
  }
  // Worst revealed problem first; known problems follow in reported order.
  problems.sort((a, b) => a.shortfallRatio - b.shortfallRatio);

  const seenReported = new Set();
  for (const problemId of reportedIssues) {
    if (typeof problemId !== "string" || problemId.length === 0) {
      throw new TypeError("reportedIssues entries must be non-empty strings");
    }
    if (seenReported.has(problemId)) continue;
    seenReported.add(problemId);
    const entry = problemRegistry.find(
      (p) => p.source === "reported" && p.id === problemId,
    );
    problems.push({
      problemId,
      kind: "known",
      abilityId: entry?.abilityId ?? null,
      shortfallRatio: null,
      explainCopyKey: entry ? entry.explainCopyKey : null,
      fixCopyKey: entry ? entry.fixCopyKey : null,
      copyReady: Boolean(entry) && entry.copyStatus === "ready",
    });
  }

  return {
    abilities,
    problems,
    bothKindsPresent:
      problems.some((p) => p.kind === "revealed") &&
      problems.some((p) => p.kind === "known"),
    // Honest gaps: problems structured but not renderable as finished copy,
    // and abilities whose band cannot be asserted until content is authored.
    copyOwedProblemIds: problems.filter((p) => !p.copyReady).map((p) => p.problemId),
    unknownBandAbilityIds: abilities
      .filter((a) => a.band === "unknown")
      .map((a) => a.id),
    retestDay: config.retestDay,
  };
}

export function compareRetest(config, baselineScores, retestScores) {
  requireValidTrialConfig(config);
  requireScores(config, baselineScores, "baselineScores");
  requireScores(config, retestScores, "retestScores");

  const abilities = config.abilities.map((ability) => {
    const baseline = baselineScores[ability.id];
    const retest = retestScores[ability.id];
    const delta = retest - baseline;
    return {
      id: ability.id,
      unit: ability.unit,
      baseline,
      retest,
      delta,
      direction: delta > 0 ? "improved" : delta < 0 ? "declined" : "flat",
    };
  });
  const anyImproved = abilities.some((a) => a.direction === "improved");
  const nothingImproved = !anyImproved;
  return {
    abilities,
    anyImproved,
    nothingImproved,
    outcome: anyImproved ? "improved" : "nothing-improved",
    // Decided no-improvement screen: encouragement + reasons/examples, with
    // the claim tap still right there. Copy/examples are owed content.
    encouragementRequired: nothingImproved,
    claimTapVisible: nothingImproved,
    // A member may share their own result (opt-in is the permission). The
    // aggregate improve-rate stays gated until real data + minimum sample.
    proofShareOptInAvailable: true,
    aggregateProofDisplayAllowed: false,
  };
}
