// Proof report view-models: level / rate / single-dot discipline.
//
// Structured data only — no authored customer copy (copy keys with an
// "owed" status), no rendering. The discipline, from the measurement
// system: every metric carries its level, its rate of change, its sample,
// and its time window; a rate with a zero denominator is blank (null),
// never a faked zero; one observation is a single dot — it may show a
// level, never a rate or a verdict — until a second dot (individual) or
// the configured minimum sample (aggregate) confirms it. No aggregate bar
// is invented: barRate is null unless config supplies a decided bar.

import { requireValidTrackerConfig } from "./config.mjs";
import { compareRetest } from "./retest.mjs";
import { diffDaysIso, evaluateWeeks, requireIsoDate } from "./tracker.mjs";

function seriesSummary(dots, config) {
  // dots: [{ recordedOn, value }] sorted by date.
  if (dots.length === 0) {
    return {
      dots: 0,
      level: null,
      priorLevel: null,
      changeFromPrior: null,
      ratePerWeek: null,
      windowDays: null,
      status: "no_data",
    };
  }
  const latest = dots[dots.length - 1];
  if (dots.length < config.minDotsForRate) {
    return {
      dots: dots.length,
      level: latest.value,
      priorLevel: null,
      changeFromPrior: null,
      ratePerWeek: null,
      windowDays: null,
      status: "single_dot",
    };
  }
  const prior = dots[dots.length - 2];
  const windowDays = diffDaysIso(prior.recordedOn, latest.recordedOn);
  const change = latest.value - prior.value;
  return {
    dots: dots.length,
    level: latest.value,
    priorLevel: prior.value,
    changeFromPrior: change,
    // Two dots on the same day carry no rate; blank, never infinite/zero.
    ratePerWeek:
      windowDays > 0 ? change / (windowDays / config.weekDays) : null,
    windowDays,
    status: windowDays > 0 ? "measured" : "same_day_dots",
  };
}

function abilityDots(state, abilityId) {
  const dots = [];
  if (state.baseline && abilityId in state.baseline.values) {
    dots.push({
      recordedOn: state.baseline.recordedOn,
      value: state.baseline.values[abilityId],
      kind: "baseline",
    });
  }
  const retests = [...state.retests].sort((a, b) =>
    a.recordedOn < b.recordedOn ? -1 : a.recordedOn > b.recordedOn ? 1 : 0,
  );
  for (const retest of retests) {
    if (abilityId in retest.values) {
      dots.push({
        recordedOn: retest.recordedOn,
        value: retest.values[abilityId],
        kind: "retest",
      });
    }
  }
  return dots;
}

function lastLoggedByExercise(state, asOfDateIso) {
  const byExercise = new Map();
  for (const log of state.sessionLogs) {
    for (const set of log.sets) {
      const current = byExercise.get(set.exerciseId);
      if (!current || set.loggedOn >= current.lastLoggedOn) {
        if (!current || set.loggedOn > current.lastLoggedOn || log.sessionId !== current.sessionId) {
          byExercise.set(set.exerciseId, {
            exerciseId: set.exerciseId,
            sessionId: log.sessionId,
            lastLoggedOn: set.loggedOn,
            sets: log.sets
              .filter((s) => s.exerciseId === set.exerciseId)
              .sort((a, b) => a.setNumber - b.setNumber)
              .map((s) => ({
                setNumber: s.setNumber,
                reps: s.reps,
                weight: s.weight,
                fullyLogged: s.reps !== null && s.weight !== null,
              })),
          });
        }
      }
    }
  }
  return [...byExercise.values()]
    .sort((a, b) => (a.exerciseId < b.exerciseId ? -1 : 1))
    .map((entry) => ({
      ...entry,
      daysAgo: diffDaysIso(entry.lastLoggedOn, asOfDateIso),
    }));
}

/**
 * Individual proof report: the member's own numbers only — ability levels
 * and rates, session completion with a named denominator, weigh-in series,
 * complete weeks, and the last logged sets per exercise with days ago.
 * asOfDateIso is caller-supplied (no clock in pure logic).
 */
export function buildProofReport(state, config, options = {}) {
  requireValidTrackerConfig(config);
  requireIsoDate(options.asOfDateIso, "asOfDateIso");
  // As-of semantics: facts dated after asOfDateIso do not exist yet in
  // this report (no negative days-ago, no future dots).
  const asOf = options.asOfDateIso;
  state = {
    ...state,
    baseline:
      state.baseline && state.baseline.recordedOn <= asOf ? state.baseline : null,
    retests: state.retests.filter((r) => r.recordedOn <= asOf),
    weighIns: state.weighIns.filter((w) => w.weighedOn <= asOf),
    sessionLogs: state.sessionLogs
      .map((log) => ({ ...log, sets: log.sets.filter((set) => set.loggedOn <= asOf) }))
      .filter((log) => log.sets.length > 0),
  };
  const { weeks, completeWeeks, completeWeekIndexes } = evaluateWeeks(
    state,
    config,
    { throughWeekIndex: options.throughWeekIndex },
  );
  const prescribedSessions = weeks.reduce((sum, w) => sum + w.prescribedSessions, 0);
  const fullyLoggedSessions = weeks.reduce(
    (sum, w) => sum + w.fullyLoggedSessions,
    0,
  );
  const comparison = compareRetest(state, config, { retestId: options.retestId });
  const weighInDots = [...state.weighIns]
    .sort((a, b) => (a.weighedOn < b.weighedOn ? -1 : a.weighedOn > b.weighedOn ? 1 : 0))
    .map((w) => ({ recordedOn: w.weighedOn, value: w.weight }));
  return {
    memberId: state.memberId,
    asOfDateIso: options.asOfDateIso,
    copyStatus: "owed",
    abilities: config.abilities.map((ability) => {
      const dots = abilityDots(state, ability.id);
      const summary = seriesSummary(dots, config);
      const variable = comparison.variables.find(
        (v) => v.abilityId === ability.id,
      );
      return {
        abilityId: ability.id,
        unit: ability.unit,
        direction: ability.direction,
        ...summary,
        baselineValue: dots.length > 0 ? dots[0].value : null,
        changeFromBaseline:
          dots.length >= config.minDotsForRate
            ? summary.level - dots[0].value
            : null,
        improvedVsBaseline: variable ? variable.improved : null,
      };
    }),
    retest: {
      status: comparison.status,
      retestId: comparison.retestId,
      nothingImproved: comparison.nothingImproved,
      improvedAbilityIds: comparison.improvedAbilityIds,
      missingAbilityIds: comparison.missingAbilityIds,
      // Decided screen shape when nothing improved: encouragement +
      // continue recommendation alongside the claim tap. Copy is owed;
      // only the structure is modeled, and no claim is decided here.
      nothingImprovedScreen:
        comparison.status === "nothing_improved"
          ? {
              encouragementCopyKey: "tracker.retest.nothing-improved.encouragement",
              continueCopyKey: "tracker.retest.nothing-improved.continue",
              claimTapPresent: true,
              copyStatus: "owed",
            }
          : null,
    },
    sessions: {
      fullyLoggedSessions,
      prescribedSessions,
      denominator: "prescribed_sessions",
      sample: prescribedSessions,
      completionRate:
        prescribedSessions > 0
          ? fullyLoggedSessions / prescribedSessions
          : null,
      status: prescribedSessions > 0 ? "measured" : "no_data",
    },
    weighIns: {
      unit: config.weightUnit,
      ...seriesSummary(weighInDots, config),
    },
    completeWeeks: {
      level: completeWeeks,
      completeWeekIndexes,
      prescribedWeeks: weeks.length,
      guaranteeRequiredCompleteWeeks: config.guaranteeRequiredCompleteWeeks,
      workBarMet: completeWeeks >= config.guaranteeRequiredCompleteWeeks,
      tenureQualifyingCompleteWeeks: config.tenureQualifyingCompleteWeeks,
      weeksTowardNextTenureBlock:
        completeWeeks % config.tenureQualifyingCompleteWeeks,
    },
    lastLoggedByExercise: lastLoggedByExercise(state, options.asOfDateIso),
  };
}

function rateOrNull(numerator, denominator) {
  return denominator > 0 ? numerator / denominator : null;
}

function validateOutcomes(outcomes, field) {
  if (!Array.isArray(outcomes)) {
    throw new TypeError(`${field} must be a list of member outcomes`);
  }
  for (const outcome of outcomes) {
    if (
      outcome === null ||
      typeof outcome !== "object" ||
      (outcome.improved !== true &&
        outcome.improved !== false &&
        outcome.improved !== null)
    ) {
      throw new RangeError(
        `${field} entries must carry improved: true | false | null (null = indeterminate, excluded from the denominator)`,
      );
    }
  }
  const determinate = outcomes.filter((o) => o.improved !== null);
  return {
    sample: determinate.length,
    improved: determinate.filter((o) => o.improved === true).length,
    indeterminate: outcomes.length - determinate.length,
  };
}

/**
 * Aggregate proof report over member retest outcomes: improved rate as the
 * level, prior-window level, and rate of change in percentage points, with
 * the denominator named and the sample shown. Below the configured minimum
 * sample the result is a single-dot hypothesis, never a verdict; with no
 * determinate outcomes the level is blank (null), never zero. Indeterminate
 * outcomes are counted and excluded from the denominator, never silently
 * scored as not improved.
 */
export function buildAggregateProofReport(config, input = {}) {
  requireValidTrackerConfig(config);
  const current = validateOutcomes(input.currentOutcomes, "currentOutcomes");
  const prior =
    input.priorOutcomes === undefined
      ? null
      : validateOutcomes(input.priorOutcomes, "priorOutcomes");
  const level = rateOrNull(current.improved, current.sample);
  const priorLevel = prior ? rateOrNull(prior.improved, prior.sample) : null;
  const barRate =
    config.aggregateProofBarRate === undefined
      ? null
      : config.aggregateProofBarRate;
  let status;
  if (current.sample === 0) status = "no_data";
  else if (current.sample < config.aggregateMinSample) {
    status = "single_dot_hypothesis";
  } else status = "judgeable";
  return {
    metric: "retest_improved_rate",
    denominator: "members_with_determinate_retest",
    level,
    priorLevel,
    // A change against a below-minimum prior window is a single dot
    // wearing a rate's clothes: blank until both windows are judgeable.
    changePercentagePoints:
      level !== null &&
      priorLevel !== null &&
      current.sample >= config.aggregateMinSample &&
      prior.sample >= config.aggregateMinSample
        ? level - priorLevel
        : null,
    priorStatus:
      prior === null
        ? null
        : prior.sample === 0
          ? "no_data"
          : prior.sample < config.aggregateMinSample
            ? "single_dot_hypothesis"
            : "judgeable",
    sample: current.sample,
    improvedCount: current.improved,
    indeterminateCount: current.indeterminate,
    priorSample: prior ? prior.sample : null,
    minSample: config.aggregateMinSample,
    barRate,
    judgedAgainstBar:
      status === "judgeable" && barRate !== null ? level >= barRate : null,
    status,
    copyStatus: "owed",
  };
}
