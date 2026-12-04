// Tracker / retest — profile config.
//
// Preview-only pure logic. No database, network, payment, email, or site
// imports; nothing in the live site imports this. Every tunable value lives
// here (profile data) or arrives via the resolver input — the logic modules
// hardcode no prices, thresholds, week counts, or catalog lists.
//
// Decided shape encoded here:
// - A complete week = every prescribed workout that week fully logged
//   (every prescribed set with reps AND weight) plus the configured number
//   of weigh-ins that week (weigh-in gate DECIDED 2026-11-30).
// - Retest comparison (DECIDED 2026-11-30): if ANY one variable improves,
//   that is progress; the guarantee side only ever sees "nothing improved"
//   when every variable was measured and none improved.
// - Membership retesting every 3 cycles / 12 complete weeks is the
//   guarantee work bar exercised by this profile; other plans supply their
//   own config (per-plan finish rules are config, not code).
//
// Still OPEN / OWED and therefore not decided here: guarantee claim
// mechanics (one-tap claim is proposed, not decided), work-bar looseness,
// first-window baseline rule, log-correction mechanics, all customer copy
// (copy keys only, status "owed"), persistence, and rendering. Prices and
// eligibility never live here — they arrive via the resolver input.

export const TRACKER_CONFIG = {
  profileId: "profile-1",
  // Identity of the test protocol. Baseline and retest must be recorded
  // under the same protocol: a retest that changes the test is not a retest.
  testProtocolId: "three-ability-v1",
  weekDays: 7,
  weighInsRequiredPerWeek: 1,
  // Guarantee / tenure derivation inputs (facts for downstream systems;
  // this module decides no claim and grants no free weeks).
  guaranteeRequiredCompleteWeeks: 12,
  tenureQualifyingCompleteWeeks: 12,
  // Proof-report discipline: a rate needs at least this many dots; an
  // aggregate rate is a single-dot hypothesis below the minimum sample.
  minDotsForRate: 2,
  aggregateMinSample: 100,
  // No aggregate proof bar is decided; null means "judge against nothing"
  // rather than inventing a bar. A caller may supply a real bar.
  aggregateProofBarRate: null,
  weightUnit: "lb",
  abilities: [
    {
      id: "chair-stands",
      unit: "count",
      direction: "higher-better",
      minValue: 0,
      maxValue: null,
      improvementEpsilon: 0,
    },
    {
      id: "carry-seconds",
      unit: "seconds",
      direction: "higher-better",
      minValue: 0,
      maxValue: null,
      improvementEpsilon: 0,
    },
    {
      id: "balance-seconds",
      unit: "seconds",
      direction: "higher-better",
      minValue: 0,
      maxValue: null,
      improvementEpsilon: 0,
    },
  ],
};

const DIRECTIONS = new Set(["higher-better", "lower-better"]);

export function validateTrackerConfig(config) {
  const errors = [];
  if (config === null || typeof config !== "object" || Array.isArray(config)) {
    return ["config must be an object"];
  }
  const posInt = (field) => {
    if (!Number.isSafeInteger(config[field]) || config[field] <= 0) {
      errors.push(`${field} must be a positive safe integer`);
    }
  };
  for (const field of [
    "weekDays",
    "weighInsRequiredPerWeek",
    "guaranteeRequiredCompleteWeeks",
    "tenureQualifyingCompleteWeeks",
    "minDotsForRate",
    "aggregateMinSample",
  ]) {
    posInt(field);
  }
  if (Number.isSafeInteger(config.minDotsForRate) && config.minDotsForRate < 2) {
    errors.push("minDotsForRate must be at least 2 (one dot is never a rate)");
  }
  for (const field of ["profileId", "testProtocolId", "weightUnit"]) {
    if (typeof config[field] !== "string" || config[field].length === 0) {
      errors.push(`${field} must be a non-empty string`);
    }
  }
  const bar = config.aggregateProofBarRate;
  if (
    bar !== null &&
    bar !== undefined &&
    (typeof bar !== "number" || !Number.isFinite(bar) || bar < 0 || bar > 1)
  ) {
    errors.push("aggregateProofBarRate must be null (none decided) or a rate in 0..1");
  }
  if (!Array.isArray(config.abilities) || config.abilities.length === 0) {
    errors.push("abilities must be a non-empty list");
  } else {
    const ids = config.abilities.map((a) => a && a.id);
    if (ids.some((id) => typeof id !== "string" || id.length === 0)) {
      errors.push("every ability needs a non-empty id");
    }
    if (new Set(ids).size !== ids.length) {
      errors.push("ability ids must be unique");
    }
    for (const ability of config.abilities) {
      if (!ability || typeof ability !== "object") continue;
      if (typeof ability.unit !== "string" || ability.unit.length === 0) {
        errors.push(`ability ${ability.id}: unit must be a non-empty string`);
      }
      if (!DIRECTIONS.has(ability.direction)) {
        errors.push(
          `ability ${ability.id}: direction must be higher-better or lower-better`,
        );
      }
      if (
        typeof ability.minValue !== "number" ||
        !Number.isFinite(ability.minValue)
      ) {
        errors.push(`ability ${ability.id}: minValue must be a finite number`);
      }
      if (
        ability.maxValue !== null &&
        ability.maxValue !== undefined &&
        (typeof ability.maxValue !== "number" ||
          !Number.isFinite(ability.maxValue) ||
          (Number.isFinite(ability.minValue) &&
            ability.maxValue <= ability.minValue))
      ) {
        errors.push(
          `ability ${ability.id}: maxValue must be null or greater than minValue`,
        );
      }
      if (
        typeof ability.improvementEpsilon !== "number" ||
        !Number.isFinite(ability.improvementEpsilon) ||
        ability.improvementEpsilon < 0
      ) {
        errors.push(
          `ability ${ability.id}: improvementEpsilon must be a finite number >= 0`,
        );
      }
    }
  }
  return errors;
}

export function requireValidTrackerConfig(config) {
  const errors = validateTrackerConfig(config);
  if (errors.length > 0) {
    throw new RangeError(`invalid tracker config: ${errors.join("; ")}`);
  }
  return config;
}
