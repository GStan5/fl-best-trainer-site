// Retest comparison + guarantee/tenure input derivation.
//
// Comparison rule (DECIDED 2026-11-30): if ANY one variable improves, that
// is progress. "Nothing improved" is asserted only when every configured
// variable was measured on the retest and none improved. A partial retest
// with no observed improvement is indeterminate — it proves neither
// progress nor its absence, so nothingImproved is null, never true.
//
// Derivation boundary: this module derives facts (complete weeks, work bar
// met, nothing-improved flag, tenure blocks earned by weeks) and echoes
// resolver-supplied eligibility/price inputs. It decides no claim, sets no
// price, and grants no free weeks — claim mechanics are OPEN and belong to
// the downstream money system once decided. Prices/eligibility arrive via
// the resolver input only; nothing is hardcoded here.

import { requireValidTrackerConfig } from "./config.mjs";
import { evaluateWeeks, weekWindow } from "./tracker.mjs";

function latestRetest(state) {
  if (state.retests.length === 0) return null;
  // Latest by recorded date; insertion order breaks a same-date tie so the
  // most recently recorded measurement is the current one.
  return state.retests.reduce((best, candidate) =>
    candidate.recordedOn >= best.recordedOn ? candidate : best,
  );
}

export function findRetest(state, retestId) {
  if (retestId === undefined || retestId === null) return latestRetest(state);
  const retest = state.retests.find((r) => r.retestId === retestId);
  if (!retest) {
    throw new RangeError(`unknown retestId: ${retestId}`);
  }
  return retest;
}

/**
 * Compare one retest (default: latest) against the baseline, variable by
 * variable. Status is one of:
 * - "improved": at least one measured variable improved (any-one rule);
 * - "nothing_improved": every variable measured, none improved;
 * - "indeterminate": no improvement observed, but at least one variable
 *   was not measured, so "nothing improved" cannot be asserted;
 * - "no_retest" / "no_baseline": nothing to compare yet.
 */
export function compareRetest(state, config, options = {}) {
  requireValidTrackerConfig(config);
  if (state.baseline === null) {
    return {
      status: "no_baseline",
      retestId: null,
      baselineRecordedOn: null,
      retestRecordedOn: null,
      variables: [],
      improvedAbilityIds: [],
      missingAbilityIds: config.abilities.map((a) => a.id),
      nothingImproved: null,
    };
  }
  const retest = findRetest(state, options.retestId);
  if (retest === null) {
    return {
      status: "no_retest",
      retestId: null,
      baselineRecordedOn: state.baseline.recordedOn,
      retestRecordedOn: null,
      variables: config.abilities.map((ability) => ({
        abilityId: ability.id,
        unit: ability.unit,
        direction: ability.direction,
        baselineValue: state.baseline.values[ability.id],
        retestValue: null,
        change: null,
        improved: null,
      })),
      improvedAbilityIds: [],
      missingAbilityIds: config.abilities.map((a) => a.id),
      nothingImproved: null,
    };
  }
  const variables = config.abilities.map((ability) => {
    const baselineValue = state.baseline.values[ability.id];
    const measured = ability.id in retest.values;
    const retestValue = measured ? retest.values[ability.id] : null;
    const change = measured ? retestValue - baselineValue : null;
    let improved = null;
    if (measured) {
      improved =
        ability.direction === "higher-better"
          ? change > ability.improvementEpsilon
          : change < -ability.improvementEpsilon;
    }
    return {
      abilityId: ability.id,
      unit: ability.unit,
      direction: ability.direction,
      baselineValue,
      retestValue,
      change,
      improved,
    };
  });
  const improvedAbilityIds = variables
    .filter((v) => v.improved === true)
    .map((v) => v.abilityId);
  const missingAbilityIds = variables
    .filter((v) => v.retestValue === null)
    .map((v) => v.abilityId);
  let status;
  let nothingImproved;
  if (improvedAbilityIds.length > 0) {
    status = "improved";
    nothingImproved = false;
  } else if (missingAbilityIds.length === 0) {
    status = "nothing_improved";
    nothingImproved = true;
  } else {
    status = "indeterminate";
    nothingImproved = null;
  }
  return {
    status,
    retestId: retest.retestId,
    baselineRecordedOn: state.baseline.recordedOn,
    retestRecordedOn: retest.recordedOn,
    variables,
    improvedAbilityIds,
    missingAbilityIds,
    nothingImproved,
  };
}

const RESOLVER_FIELDS = new Set([
  "guaranteeEligible",
  "tenureEligible",
  "guaranteePriceCents",
]);

function validateResolverInput(resolver) {
  if (resolver === undefined || resolver === null) {
    return {
      guaranteeEligible: null,
      tenureEligible: null,
      guaranteePriceCents: null,
    };
  }
  if (typeof resolver !== "object" || Array.isArray(resolver)) {
    throw new TypeError("resolver input must be an object");
  }
  for (const field of Object.keys(resolver)) {
    if (!RESOLVER_FIELDS.has(field)) {
      throw new RangeError(`unknown resolver field: ${field}`);
    }
  }
  const boolOrNull = (field) => {
    const value = resolver[field];
    if (value === undefined || value === null) return null;
    if (typeof value !== "boolean") {
      throw new RangeError(`resolver.${field} must be a boolean or null`);
    }
    return value;
  };
  const price = resolver.guaranteePriceCents;
  if (
    price !== undefined &&
    price !== null &&
    (!Number.isSafeInteger(price) || price < 0)
  ) {
    throw new RangeError(
      "resolver.guaranteePriceCents must be a non-negative safe integer (cents) or null",
    );
  }
  return {
    guaranteeEligible: boolOrNull("guaranteeEligible"),
    tenureEligible: boolOrNull("tenureEligible"),
    guaranteePriceCents: price === undefined ? null : price,
  };
}

/**
 * Derive the guarantee/tenure inputs downstream systems consume:
 * - complete weeks banked (cumulative) and their week indexes;
 * - guarantee facts: required complete weeks (config), work bar met,
 *   retest status, nothing-improved flag (true/false/null);
 * - tenure facts: qualifying weeks per block (config), blocks earned by
 *   weeks, weeks toward the next block;
 * - resolver inputs echoed verbatim (eligibility + price), null when the
 *   resolver has not supplied them — never invented here.
 *
 * Complete weeks bank regardless of tenure eligibility (eligibility gates
 * collecting, not banking). No claim decision is produced:
 * guarantee.decision is always null and claimMechanics stays
 * "open_not_decided" until Gavin decides it.
 */
export function deriveGuaranteeTenureInputs(state, config, options = {}) {
  requireValidTrackerConfig(config);
  const resolver = validateResolverInput(options.resolver);
  const { completeWeeks, completeWeekIndexes } = evaluateWeeks(state, config, {
    throughWeekIndex: options.throughWeekIndex,
  });
  // Retest timing vs the work bar is flagged, not decided: whether a
  // retest inside/before the final work-bar week counts is claim-window
  // mechanics (OPEN), but downstream must never pair a pre-work retest
  // with later weeks unknowingly.
  const workBarWeekIndex =
    completeWeekIndexes.length >= config.guaranteeRequiredCompleteWeeks
      ? completeWeekIndexes[config.guaranteeRequiredCompleteWeeks - 1]
      : null;
  const workBarWeekEndIso =
    workBarWeekIndex === null
      ? null
      : weekWindow(state, config, workBarWeekIndex).endIso;
  const comparison = compareRetest(state, config, { retestId: options.retestId });
  const tenureBlocks = Math.floor(
    completeWeeks / config.tenureQualifyingCompleteWeeks,
  );
  return {
    memberId: state.memberId,
    completeWeeks,
    completeWeekIndexes,
    guarantee: {
      requiredCompleteWeeks: config.guaranteeRequiredCompleteWeeks,
      workBarMet: completeWeeks >= config.guaranteeRequiredCompleteWeeks,
      retestStatus: comparison.status,
      retestId: comparison.retestId,
      retestRecordedOn: comparison.retestRecordedOn,
      workBarWeekEndIso,
      retestTiming:
        comparison.retestRecordedOn === null
          ? "no_retest"
          : workBarWeekEndIso === null
            ? "work_bar_not_met"
            : comparison.retestRecordedOn > workBarWeekEndIso
              ? "after_work_bar_week"
              : "on_or_before_work_bar_week_end",
      nothingImproved: comparison.nothingImproved,
      resolverEligible: resolver.guaranteeEligible,
      resolverPriceCents: resolver.guaranteePriceCents,
      claimMechanics: "open_not_decided",
      decision: null,
    },
    tenure: {
      qualifyingCompleteWeeks: config.tenureQualifyingCompleteWeeks,
      blocksEarnedByWeeks: tenureBlocks,
      weeksTowardNextBlock:
        completeWeeks - tenureBlocks * config.tenureQualifyingCompleteWeeks,
      resolverEligible: resolver.tenureEligible,
    },
  };
}
