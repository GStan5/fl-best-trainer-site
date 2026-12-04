// Trial measurement, pure logic (design §9). Every rate names its
// numerator and denominator; a zero denominator is blank (null), never a
// faked zero. Below the minimum sample a rate is a single-dot hypothesis,
// not a verdict, and no variant winner or causal claim is produced —
// proof-tap users converting more does not prove a card caused it.

import { requireValidTrialConfig } from "./config.mjs";

function rate(config, numerator, denominator, denominatorName) {
  if (denominator === 0) {
    return {
      numerator,
      denominator,
      denominatorName,
      rate: null,
      status: "blank",
      judgeable: false,
    };
  }
  const judgeable = denominator >= config.minSamplePerVariant;
  return {
    numerator,
    denominator,
    denominatorName,
    rate: numerator / denominator,
    status: judgeable ? "judgeable" : "single-dot-hypothesis",
    judgeable,
  };
}

export function summarizeTrialEvents(config, events) {
  requireValidTrialConfig(config);
  if (!Array.isArray(events)) throw new TypeError("events must be a list");
  const count = (type, pred = () => true) =>
    events.filter((e) => e && e.type === type && pred(e)).length;

  const started = count("trial_started");
  const baseline = count("baseline_completed");
  const conversions = events.filter((e) => e && e.type === "converted");
  const retests = count("retest_submitted");
  const improved = count("retest_submitted", (e) => e.anyImproved === true);
  const claims = count("guarantee_claimed");
  const cardViews = count("value_moment_viewed");
  const cardDismissals = count("value_moment_dismissed");

  const timing = { early: 0, "final-week": 0, expiry: 0, "post-expiry": 0 };
  for (const conversion of conversions) {
    if (conversion.timing in timing) timing[conversion.timing] += 1;
  }

  return {
    counts: {
      trialStarted: started,
      baselineCompleted: baseline,
      converted: conversions.length,
      retestSubmitted: retests,
      guaranteeClaimed: claims,
      valueMomentViewed: cardViews,
      valueMomentDismissed: cardDismissals,
    },
    conversionTiming: timing,
    rates: {
      baselineCompletion: rate(config, baseline, started, "trial starts"),
      trialToConversion: rate(config, conversions.length, started, "trial starts"),
      retestRate: rate(config, retests, started, "trial starts"),
      anyImprovesRate: rate(config, improved, retests, "Day 42 retesters"),
      // Claim rate denominator is eligible retesters, per the monthly
      // review rule — here, retesters; eligibility refinement is adapter work.
      guaranteeClaimRate: rate(config, claims, retests, "eligible retesters"),
      cardDismissalRate: rate(config, cardDismissals, cardViews, "value card views"),
    },
  };
}

export function compareVariants(config, variantA, variantB) {
  requireValidTrialConfig(config);
  for (const [name, variant] of [
    ["variantA", variantA],
    ["variantB", variantB],
  ]) {
    if (
      variant === null ||
      typeof variant !== "object" ||
      !Number.isSafeInteger(variant.exposed) ||
      variant.exposed < 0 ||
      !Number.isSafeInteger(variant.converted) ||
      variant.converted < 0 ||
      variant.converted > variant.exposed
    ) {
      throw new RangeError(`${name} needs exposed/converted counts, converted <= exposed`);
    }
  }
  const enoughSample =
    variantA.exposed >= config.minSamplePerVariant &&
    variantB.exposed >= config.minSamplePerVariant;
  const harmWorse =
    (variantB.dismissalRate ?? 0) > (variantA.dismissalRate ?? 0) ||
    (variantB.unsubscribeRate ?? 0) > (variantA.unsubscribeRate ?? 0) ||
    (variantB.checkoutAbandonmentRate ?? 0) >
      (variantA.checkoutAbandonmentRate ?? 0);
  return {
    status: enoughSample ? "judgeable" : "insufficient-sample",
    // A touchpoint helps only if conversion rises without worse harm
    // signals, and causality needs a variant/holdout design flag.
    winner:
      enoughSample &&
      variantB.converted / variantB.exposed >
        variantA.converted / variantA.exposed &&
      !harmWorse
        ? "B"
        : null,
    causalClaimAllowed: enoughSample && variantB.holdoutDesign === true,
    harmSignalsWorse: harmWorse,
  };
}
