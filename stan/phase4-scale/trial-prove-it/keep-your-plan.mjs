// Keep Your Plan (Trial Value Proof), pure logic: quiet panel, one value
// card at natural moments, gated value stack, expiry choice screen, and
// objection answers. Structured view-models only — rendering and all
// customer copy are owed work; copy keys travel with the data.
//
// Rules encoded:
// - Prices come from the offer resolver input, never from this module.
//   Trial completer pricing is OPEN: when the resolver reports it undecided
//   (null), no completer price or claim is produced under either outcome.
// - Never pitch what the person already owns; conversion stops selling.
// - One card at a natural completion point; never during a workout; the
//   weekly card replaces that day's after-workout card; dismissal suppresses
//   that value item for the configured period, not the quiet panel.
// - Proof lines use only recorded data. No proof yet is said honestly.
//   Felt change is reported experience, never a measured improvement, and
//   no measured-improvement claim is made before the Day 42 retest.
// - The value stack shows only decided + deliverable + eligible items;
//   gated items are listed with their gate reason, and a stack total is
//   computed only from grounded values (otherwise null, flagged incomplete).

import { requireValidTrialConfig } from "./config.mjs";
import {
  addDaysIso,
  parseDateIso,
  proofSummary,
  trialDayOn,
  trialDays,
} from "./trial-state.mjs";

function requireResolver(resolver) {
  if (resolver === null || typeof resolver !== "object") {
    throw new TypeError("resolver must be an object from the offer grid");
  }
  const prices = resolver.prices;
  if (prices === null || typeof prices !== "object") {
    throw new TypeError("resolver.prices must be an object");
  }
  for (const field of [
    "packageMinor",
    "programOnlyMinor",
    "membershipCoreMinor",
    "membershipTopMinor",
    "starterMinor",
  ]) {
    if (!Number.isSafeInteger(prices[field]) || prices[field] <= 0) {
      throw new RangeError(
        `resolver.prices.${field} must be a positive safe integer (minor units)`,
      );
    }
  }
  if (
    resolver.completerEarnedByTrial !== true &&
    resolver.completerEarnedByTrial !== false &&
    resolver.completerEarnedByTrial !== null
  ) {
    throw new RangeError(
      "resolver.completerEarnedByTrial must be true, false, or null (open)",
    );
  }
  if (resolver.completerEarnedByTrial === true) {
    for (const field of ["completerPackageMinor", "completerProgramOnlyMinor"]) {
      if (!Number.isSafeInteger(prices[field]) || prices[field] <= 0) {
        throw new RangeError(
          `resolver.prices.${field} is required when trial completion earns completer pricing`,
        );
      }
    }
  }
  const owned = resolver.owned ?? {};
  return {
    prices,
    completerEarnedByTrial: resolver.completerEarnedByTrial,
    owned: {
      flagship: owned.flagship === true,
      membership: owned.membership === true,
    },
  };
}

function tradeLine(resolver) {
  if (resolver.completerEarnedByTrial === true) {
    return {
      kind: "completer-earned-on-trial-finish",
      completerPackageMinor: resolver.prices.completerPackageMinor,
      completerProgramOnlyMinor: resolver.prices.completerProgramOnlyMinor,
      completionRuleCopyKey: "keepyourplan.trade.completer-rule",
      copyStatus: "owed",
    };
  }
  if (resolver.completerEarnedByTrial === false) {
    return {
      kind: "list-at-conversion-starter-earns-completer",
      packageMinor: resolver.prices.packageMinor,
      programOnlyMinor: resolver.prices.programOnlyMinor,
      copyKey: "keepyourplan.trade.list-starter-earns",
      copyStatus: "owed",
    };
  }
  // Open decision: state the resolver's current prices as the trade without
  // asserting either completer outcome. No completer price appears.
  return {
    kind: "completer-rule-open",
    packageMinor: resolver.prices.packageMinor,
    programOnlyMinor: resolver.prices.programOnlyMinor,
    completerClaimMade: false,
    copyKey: "keepyourplan.trade.completer-open",
    copyStatus: "owed",
  };
}

export function quietPanel(config, state, resolverInput, dateIso) {
  requireValidTrialConfig(config);
  const resolver = requireResolver(resolverInput);
  parseDateIso(dateIso);
  if (state.conversion) return { panel: null, suppressedReason: "converted" };
  if (resolver.owned.flagship) {
    return { panel: null, suppressedReason: "already-owns-flagship" };
  }
  if (!state.startDateIso) return { panel: null, suppressedReason: "not-started" };
  const day = trialDayOn(state, dateIso);
  if (day < 1) return { panel: null, suppressedReason: "before-start" };
  if (day > trialDays(config) + config.postExpiryDays) {
    return { panel: null, suppressedReason: "post-expiry-window-closed" };
  }
  const ctas = ["see-what-you-keep", "buy-flagship"];
  if (!resolver.owned.membership) ctas.push("join-membership");
  return {
    panel: {
      kind: "quiet-panel",
      copyKey: "keepyourplan.panel",
      copyStatus: "owed",
      expiryDateIso: state.expiryDateIso,
      retestDateIso: state.retestDateIso,
      trialDay: day,
      daysLeft: Math.max(0, trialDays(config) - day + 1),
      expired: day > trialDays(config),
      trade: tradeLine(resolver),
      ctas,
      interruptsWorkout: false,
    },
    suppressedReason: null,
  };
}

export function valueStack(config, valueRegistry, resolverInput, choice) {
  requireValidTrialConfig(config);
  const resolver = requireResolver(resolverInput);
  if (!["package", "program-only", "membership"].includes(choice)) {
    throw new RangeError(`unknown choice ${choice}`);
  }
  if (!Array.isArray(valueRegistry)) {
    throw new TypeError("valueRegistry must be a list");
  }
  const displayed = [];
  const gated = [];
  for (const item of valueRegistry) {
    if (!item.appliesTo.includes(choice)) continue;
    const eligible = item.eligible !== false;
    if (item.status === "decided" && item.deliverable === true && eligible) {
      displayed.push({
        id: item.id,
        copyKey: item.copyKey,
        valueMinor: item.valueMinor ?? null,
        eligibilityNoteCopyKey: item.eligibilityNoteCopyKey ?? null,
      });
    } else {
      gated.push({
        id: item.id,
        status: item.status,
        gateReason:
          item.gateReason ??
          (!eligible
            ? "not eligible for this buyer"
            : item.deliverable !== true
              ? "not deliverable yet"
              : `status ${item.status}`),
      });
    }
  }
  const allValued =
    displayed.length > 0 && displayed.every((i) => i.valueMinor !== null);
  return {
    choice,
    displayed,
    gated,
    // Never a stack total from invented or partial values.
    totalMinor: allValued
      ? displayed.reduce((sum, i) => sum + i.valueMinor, 0)
      : null,
    totalIncomplete: !allValued,
  };
}

function proofLine(config, state, dateIso, trigger) {
  const summary = proofSummary(state, config, dateIso);
  const felt = state.feltChecks[state.feltChecks.length - 1];
  // Weekly moments surface the member's own felt change first; consistency
  // is the after-workout/midpoint proof. Both are recorded data only.
  if (felt && (trigger === "end-of-week" || trigger === "end-of-week-3")) {
    return {
      kind: "felt",
      week: felt.week,
      answers: { ...felt.answers },
      copyKey: "keepyourplan.proof.felt",
      measuredImprovementClaimed: false,
    };
  }
  if (summary.sessionsDone > 0) {
    return {
      kind: "consistency",
      sessionsDone: summary.sessionsDone,
      sessionsScheduledSoFar: summary.sessionsScheduledSoFar,
      copyKey: "keepyourplan.proof.consistency",
      measuredImprovementClaimed: false,
    };
  }
  if (felt) {
    return {
      kind: "felt",
      week: felt.week,
      answers: { ...felt.answers },
      copyKey: "keepyourplan.proof.felt",
      // Their reported experience, quoted back — not a measured result.
      measuredImprovementClaimed: false,
    };
  }
  if (state.baseline) {
    return {
      kind: "future-appointment",
      retestDateIso: state.retestDateIso,
      copyKey: "keepyourplan.proof.retest-appointment",
      measuredImprovementClaimed: false,
    };
  }
  return {
    kind: "none-yet",
    honest: true,
    copyKey: "keepyourplan.proof.none-yet",
    measuredImprovementClaimed: false,
  };
}

const PROMINENT_TRIGGERS = new Set([
  "baseline-result",
  "midpoint",
  "final-week",
  "last-3-days",
  "expiry",
]);

export function selectValueMoment(config, state, input) {
  requireValidTrialConfig(config);
  const {
    dateIso,
    trigger,
    momentRegistry,
    valueRegistry,
    resolver: resolverInput,
    choice = "package",
  } = input ?? {};
  const resolver = requireResolver(resolverInput);
  parseDateIso(dateIso);
  if (trigger === "workout-in-progress") {
    return { card: null, reason: "never-interrupt-a-workout" };
  }
  if (state.conversion) return { card: null, reason: "converted-selling-stopped" };
  if (resolver.owned.flagship) {
    return { card: null, reason: "already-owns-flagship" };
  }
  if (!state.startDateIso) return { card: null, reason: "not-started" };
  const day = trialDayOn(state, dateIso);
  if (day < 1) return { card: null, reason: "before-start" };
  if (day > trialDays(config) + config.postExpiryDays) {
    return { card: null, reason: "post-expiry-window-closed" };
  }
  const moment = (momentRegistry ?? [])
    .filter((m) => m.trigger === trigger)
    .sort((a, b) => b.priority - a.priority)[0];
  if (!moment) return { card: null, reason: "no-moment-for-trigger" };
  if (moment.prominence === "prominent" && !PROMINENT_TRIGGERS.has(trigger)) {
    return { card: null, reason: "prominent-ask-not-allowed-here" };
  }
  // Trigger/day agreement: a moment only fires in its part of the journey.
  const total = trialDays(config);
  const inWindow =
    trigger === "baseline-result"
      ? state.baseline !== null
      : trigger === "midpoint"
        ? day >= config.midpointDay && day < config.finalWeekStartDay
        : trigger === "final-week"
          ? day >= config.finalWeekStartDay && day <= total - config.lastDaysCount
          : trigger === "last-3-days"
            ? day > total - config.lastDaysCount && day <= total
            : trigger === "expiry"
              ? day === total + 1
              : trigger === "post-expiry"
                ? day > total + 1 && day <= total + config.postExpiryDays
                : trigger === "end-of-week"
                  ? day % 7 === 0 && day < total
                  : trigger === "end-of-week-3"
                    ? day === total - 7
                    : day <= total;
  if (!inWindow) return { card: null, reason: "outside-moment-window" };

  // A prominent ask fires once per moment; repeating it daily is nagging,
  // and nagging that reduces training is the named failure mode.
  if (
    moment.prominence === "prominent" &&
    state.momentEvents.some(
      (e) => e.momentId === moment.id && e.action === "view",
    )
  ) {
    return { card: null, reason: "prominent-moment-already-shown" };
  }

  // At most one card per natural completion point; the weekly card replaces
  // that day's after-workout card rather than stacking on it.
  const shownToday = state.momentEvents.filter(
    (e) => e.dateIso === dateIso && e.action === "view",
  );
  if (shownToday.length > 0) {
    return { card: null, reason: "one-card-per-completion-point" };
  }

  const problems = state.baseline?.assessment.problems ?? [];
  const seenProblemIds = new Set(
    state.momentEvents.map((e) => e.problemId).filter(Boolean),
  );
  const problem =
    problems.find((p) => !seenProblemIds.has(p.problemId)) ?? problems[0] ?? null;

  const suppressedUntil = new Map();
  for (const dismissal of state.dismissals) {
    suppressedUntil.set(
      dismissal.valueItemId,
      addDaysIso(dismissal.dateIso, config.dismissalSuppressDays),
    );
  }
  const seenValueIds = new Set(
    state.momentEvents.map((e) => e.valueItemId).filter(Boolean),
  );
  const stack = valueStack(config, valueRegistry, resolverInput, choice);
  const valueItem =
    stack.displayed.find(
      (i) =>
        !seenValueIds.has(i.id) &&
        !(suppressedUntil.get(i.id) > dateIso),
    ) ??
    stack.displayed.find((i) => !(suppressedUntil.get(i.id) > dateIso)) ??
    null;
  if (!valueItem) return { card: null, reason: "no-display-allowed-value-item" };

  return {
    card: {
      kind: "value-card",
      momentId: moment.id,
      prominence: moment.prominence,
      trialDay: day,
      // Three-line shape: problem -> proof -> what owning keeps.
      problem: problem
        ? {
            problemId: problem.problemId,
            problemKind: problem.kind,
            explainCopyKey: problem.explainCopyKey,
            fixCopyKey: problem.fixCopyKey,
            copyReady: problem.copyReady,
          }
        : null,
      proof: proofLine(config, state, dateIso, trigger),
      keeps: {
        valueItemId: valueItem.id,
        copyKey: valueItem.copyKey,
        copyStatus: "owed",
      },
      primaryCta: "keep-my-plan",
      secondaryCta: trigger === "baseline-result" ? "start-first-workout" : null,
      trade: tradeLine(resolver),
    },
    reason: null,
  };
}

export function choiceScreen(config, state, resolverInput, dateIso) {
  requireValidTrialConfig(config);
  const resolver = requireResolver(resolverInput);
  parseDateIso(dateIso);
  if (state.conversion) return { screen: null, reason: "converted" };
  if (resolver.owned.flagship) {
    return { screen: null, reason: "already-owns-flagship" };
  }
  const day = trialDayOn(state, dateIso);
  if (day === null || day < 1) return { screen: null, reason: "not-started" };
  const completer = resolver.completerEarnedByTrial === true;
  const options = [
    {
      id: "package",
      priceMinor: completer
        ? resolver.prices.completerPackageMinor
        : resolver.prices.packageMinor,
      priceKind: completer ? "completer" : "list",
      copyKey: "keepyourplan.choice.package",
    },
    {
      id: "program-only",
      priceMinor: completer
        ? resolver.prices.completerProgramOnlyMinor
        : resolver.prices.programOnlyMinor,
      priceKind: completer ? "completer" : "list",
      copyKey: "keepyourplan.choice.program-only",
    },
  ];
  if (!resolver.owned.membership) {
    options.push({
      id: "membership",
      priceMinor: resolver.prices.membershipCoreMinor,
      topPriceMinor: resolver.prices.membershipTopMinor,
      priceKind: "per-cycle",
      copyKey: "keepyourplan.choice.membership",
    });
  }
  options.push(
    {
      id: "starter",
      priceMinor: resolver.prices.starterMinor,
      priceKind: "downsell",
      copyKey: "keepyourplan.choice.starter",
    },
    { id: "do-nothing", priceMinor: null, priceKind: "none", copyKey: "keepyourplan.choice.do-nothing" },
  );
  // The $147 first block is deliberately NOT an option: the trial user
  // already did those weeks. No option id for it exists in this module.
  return {
    screen: {
      kind: "choice-screen",
      trialDay: day,
      expired: day > trialDays(config),
      options,
      trade: tradeLine(resolver),
      baselineCarriedOver: state.baseline !== null,
      noRestart: true,
      retestDateIso: state.retestDateIso,
      guarantee: {
        copyKey: "keepyourplan.guarantee.conditions",
        copyStatus: "owed",
        conditions: {
          finishFirstBlock: true,
          retestDay: config.retestDay,
          nothingImproves: true,
          anyOneImprovesIsProgress: true,
          remedy: "credit-toward-membership",
          // Open decision: copy must not claim proof taps count until decided.
          proofTapsCountAsEvidence: "open",
          claimMechanics: "open",
        },
      },
    },
    reason: null,
  };
}

export function objectionAnswer(objectionRegistry, objectionId, openRules = []) {
  const entry = (objectionRegistry ?? []).find((o) => o.id === objectionId);
  if (!entry) return { answer: null, reason: "unknown-objection" };
  if (entry.dependsOnOpenRule && openRules.includes(entry.dependsOnOpenRule)) {
    return {
      answer: null,
      reason: `depends-on-open-rule:${entry.dependsOnOpenRule}`,
    };
  }
  return {
    answer: {
      id: entry.id,
      copyKey: entry.copyKey,
      copyStatus: "owed",
      surface: entry.surface,
      contactAsk: null, // zero-contact: every CTA is a link, never a reply/call
    },
    reason: null,
  };
}
