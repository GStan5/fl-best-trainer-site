// Offer grid / pricing eligibility resolver — pure logic.
//
// Preview-only simulation. No database, network, payment, email, or site
// imports; nothing in the live site imports this. All prices come from
// config.mjs; this module contains no price literals.
//
// What it does: given caller-asserted facts about one person and the
// current state of the open decisions, resolve the offer grid —
// membership rows, Starter rows, and Flagship routes — with eligibility,
// due amounts, credits, and path totals, or gated/null where a decision
// is open or a fact is missing. It determines no founder eligibility,
// lists no package contents, sets no eager-window timing, and makes no
// customer-facing claim: every row carries claimMade: false and the whole
// resolution is previewOnly.
//
// No-double-credit rule: Flagship routes never stack. Exactly one route
// applies in the summary, with at most one Starter credit and one
// completion bonus. A person who paid for Starter through both paths must
// name the completion path; otherwise the completer route is gated as
// ambiguous instead of guessing which credit applies.
//
// Open-decision rule: a gated route that could undercut the best known
// due makes the summary due null (gated), because asserting the known
// price as "the price" would silently decide the open question. If the
// best known due is already at or below anything the gated route could
// produce, the summary resolves and lists the gated route alongside.

import { requireValidOfferGridConfig } from "./config.mjs";

const FACT_KEYS = new Set([
  "ownedFlagship",
  "ownedMembership",
  "starter",
  "trialCompleted",
  "eagerWindowActive",
  "founderEligible",
  "foundingSpotsTaken",
]);
const STARTER_FACT_KEYS = new Set(["paidVia", "completed", "completionPath"]);
const DECISION_KEYS = new Set([
  "trialCompleterEarnsCompleterPrice",
  "starterShape",
]);
const STARTER_PATHS = ["standalone", "premiumFirstMonth"];
const VARIANTS = ["package", "programOnly"];

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function rejectUnknown(label, obj, allowed) {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      // Unknown keys are rejected, never ignored: a caller cannot smuggle
      // a price, discount, or eligibility override past the config.
      throw new TypeError(`${label} has unknown key: ${key}`);
    }
  }
}

function boolFact(label, value, fallback) {
  if (value === undefined) return fallback;
  if (value !== true && value !== false) {
    throw new TypeError(`${label} must be true or false`);
  }
  return value;
}

function normalizeFacts(facts) {
  if (facts === undefined) facts = {};
  if (!isPlainObject(facts)) throw new TypeError("facts must be an object");
  rejectUnknown("facts", facts, FACT_KEYS);

  const starterRaw = facts.starter === undefined ? {} : facts.starter;
  if (!isPlainObject(starterRaw)) {
    throw new TypeError("facts.starter must be an object");
  }
  rejectUnknown("facts.starter", starterRaw, STARTER_FACT_KEYS);

  const paidVia = starterRaw.paidVia === undefined ? null : starterRaw.paidVia;
  if (
    paidVia !== null &&
    paidVia !== "both" &&
    !STARTER_PATHS.includes(paidVia)
  ) {
    throw new TypeError(
      'facts.starter.paidVia must be null, "standalone", "premiumFirstMonth", or "both"',
    );
  }
  const completionPath =
    starterRaw.completionPath === undefined
      ? null
      : starterRaw.completionPath;
  if (completionPath !== null && !STARTER_PATHS.includes(completionPath)) {
    throw new TypeError(
      'facts.starter.completionPath must be null, "standalone", or "premiumFirstMonth"',
    );
  }

  const founderEligible =
    facts.founderEligible === undefined ? null : facts.founderEligible;
  if (
    founderEligible !== null &&
    founderEligible !== true &&
    founderEligible !== false
  ) {
    throw new TypeError(
      "facts.founderEligible must be true, false, or null (not determined)",
    );
  }

  const foundingSpotsTaken =
    facts.foundingSpotsTaken === undefined ? null : facts.foundingSpotsTaken;
  if (
    foundingSpotsTaken !== null &&
    (!Number.isSafeInteger(foundingSpotsTaken) || foundingSpotsTaken < 0)
  ) {
    throw new TypeError(
      "facts.foundingSpotsTaken must be null (unknown) or a non-negative safe integer",
    );
  }

  return {
    ownedFlagship: boolFact("facts.ownedFlagship", facts.ownedFlagship, false),
    ownedMembership: boolFact(
      "facts.ownedMembership",
      facts.ownedMembership,
      false,
    ),
    starter: {
      paidVia,
      completed: boolFact(
        "facts.starter.completed",
        starterRaw.completed,
        false,
      ),
      completionPath,
    },
    trialCompleted: boolFact(
      "facts.trialCompleted",
      facts.trialCompleted,
      false,
    ),
    eagerWindowActive: boolFact(
      "facts.eagerWindowActive",
      facts.eagerWindowActive,
      false,
    ),
    founderEligible,
    foundingSpotsTaken,
  };
}

function normalizeDecisions(config, decisions) {
  if (decisions === undefined) decisions = {};
  if (!isPlainObject(decisions)) {
    throw new TypeError("decisions must be an object");
  }
  rejectUnknown("decisions", decisions, DECISION_KEYS);

  const merged = { ...config.openDecisions };
  const supplied = [];
  for (const key of DECISION_KEYS) {
    if (Object.prototype.hasOwnProperty.call(decisions, key)) {
      merged[key] = decisions[key];
      supplied.push(key);
    }
  }
  if (
    merged.trialCompleterEarnsCompleterPrice !== null &&
    merged.trialCompleterEarnsCompleterPrice !== true &&
    merged.trialCompleterEarnsCompleterPrice !== false
  ) {
    throw new TypeError(
      "decisions.trialCompleterEarnsCompleterPrice must be null (open), true, or false",
    );
  }
  if (
    merged.starterShape !== null &&
    merged.starterShape !== "kept" &&
    merged.starterShape !== "cut"
  ) {
    throw new TypeError(
      'decisions.starterShape must be null (open), "kept", or "cut"',
    );
  }
  return { values: merged, suppliedByCaller: supplied };
}

function row(base) {
  return {
    contents: null,
    contentsStatus: "owed-not-in-this-slice",
    claimMade: false,
    ...base,
  };
}

function membershipRows(config, facts, anomalies) {
  const rows = [];
  const cap = config.membership.founding.cap;
  const spotsTaken = facts.foundingSpotsTaken;
  const spotsRemaining =
    spotsTaken === null ? null : Math.max(cap - spotsTaken, 0);
  if (spotsTaken !== null && spotsTaken > cap) {
    anomalies.push({
      code: "founding-spots-taken-exceeds-cap",
      detail:
        "caller-asserted founding spots taken exceeds the configured cap; founding is not offered",
    });
  }

  for (const tier of ["core", "top", "founding"]) {
    for (const period of ["cycle", "annual"]) {
      const priceMinor =
        period === "cycle"
          ? config.membership[tier].cycleMinor
          : config.membership[tier].annualMinor;
      const base = {
        id: `membership-${tier}-${period}`,
        kind: "membership",
        tier,
        billingPeriod: period === "cycle" ? "per-cycle" : "annual",
      };
      if (facts.ownedFlagship) {
        // Flagship package composition is open: whether membership is
        // already included for a flagship owner is not determined here,
        // so no separate membership price is asserted for them.
        rows.push(
          row({
            ...base,
            status: "gated-flagship-owner",
            eligible: null,
            priceMinor: null,
            gateReason: "flagship-package-composition-open",
          }),
        );
        continue;
      }
      if (facts.ownedMembership) {
        // Upgrade / switch / proration pricing is not decided in this
        // slice, so an existing member gets no invented switch price.
        rows.push(
          row({
            ...base,
            status: "gated-already-member",
            eligible: null,
            priceMinor: null,
            gateReason: "already-member-switch-pricing-not-decided",
          }),
        );
        continue;
      }
      if (tier !== "founding") {
        rows.push(
          row({ ...base, status: "eligible", eligible: true, priceMinor }),
        );
        continue;
      }
      // Founding: eligibility criteria are open. This module only checks
      // the caller-asserted eligibility fact and the configured cap.
      const foundingBase = {
        ...base,
        cap,
        spotsTaken,
        spotsRemaining,
        eligibilityDeterminedHere: false,
        spotConsumption: "one-spot-per-person-regardless-of-billing-period",
      };
      if (facts.founderEligible === null) {
        rows.push(
          row({
            ...foundingBase,
            status: "gated",
            eligible: null,
            priceMinor: null,
            gateReason: "founder-eligibility-open",
          }),
        );
      } else if (facts.founderEligible === false) {
        rows.push(
          row({
            ...foundingBase,
            status: "ineligible",
            eligible: false,
            priceMinor: null,
            gateReason: "founder-eligibility-asserted-false",
          }),
        );
      } else if (spotsTaken === null) {
        rows.push(
          row({
            ...foundingBase,
            status: "gated",
            eligible: null,
            priceMinor: null,
            gateReason: "founding-spots-taken-unknown",
          }),
        );
      } else if (spotsTaken >= cap) {
        rows.push(
          row({
            ...foundingBase,
            status: "unavailable-cap-full",
            eligible: false,
            priceMinor: null,
            gateReason: "founding-cap-full",
          }),
        );
      } else {
        rows.push(
          row({
            ...foundingBase,
            status: "eligible",
            eligible: true,
            priceMinor,
          }),
        );
      }
    }
  }
  return rows;
}

function starterRows(config, facts, decisions) {
  const definitions = [
    {
      id: "starter-standalone",
      path: "standalone",
      priceMinor: config.starter.standaloneMinor,
      billingPeriod: "one-time",
      planIncluded: true,
    },
    {
      id: "starter-premium-first-month",
      path: "premiumFirstMonth",
      priceMinor: config.starter.premiumFirstMonthMinor,
      billingPeriod: "first-premium-month",
      planIncluded: true,
      // Renewal tier/price after the first premium month is not asserted
      // here; membership rows resolve separately.
      renewalPriceMinor: null,
    },
  ];
  return definitions.map((def) => {
    const { priceMinor, ...rest } = def;
    const base = { ...rest, kind: "starter" };
    if (facts.ownedFlagship) {
      return row({
        ...base,
        status: "suppressed-already-owns-flagship",
        eligible: false,
        priceMinor: null,
        gateReason: "already-owns-flagship",
      });
    }
    if (facts.starter.paidVia !== null) {
      // Already has Starter access through some path: never sell it twice.
      return row({
        ...base,
        status: "already-purchased",
        eligible: false,
        priceMinor: null,
        gateReason: "starter-already-purchased",
      });
    }
    if (def.path === "premiumFirstMonth" && facts.ownedMembership) {
      // The first premium month cannot be bought twice; upgrade pricing
      // for an existing member is not decided in this slice.
      return row({
        ...base,
        status: "gated-already-member",
        eligible: null,
        priceMinor: null,
        gateReason: "already-member-first-premium-month-not-applicable",
      });
    }
    if (decisions.starterShape === null) {
      return row({
        ...base,
        status: "gated",
        eligible: null,
        priceMinor: null,
        gateReason: "starter-shape-open",
      });
    }
    if (decisions.starterShape === "cut") {
      return row({
        ...base,
        status: "unavailable",
        eligible: false,
        priceMinor: null,
        gateReason: "starter-shape-cut-branch",
      });
    }
    return row({ ...base, status: "eligible", eligible: true, priceMinor });
  });
}

// One Flagship route for one variant. `possibleDueMinor` is internal: the
// lowest due a gated route could produce if its open question resolved in
// the buyer's favour. It is used only to decide whether the summary may
// assert a best price, and is stripped from output so a gated price never
// leaks as a claim.
function flagshipRoute(config, facts, decisions, routeId, variant, anomalies) {
  const f = config.flagship;
  const list = f.listMinor[variant];
  const base = {
    id: `flagship-${variant}-${routeId}`,
    kind: "flagship-route",
    variant,
    routeId,
    listMinor: list,
  };
  const priced = (fields) =>
    row({
      ...base,
      status: "eligible",
      eligible: true,
      creditAppliedMinor: 0,
      bonusAppliedMinor: 0,
      ...fields,
    });
  const unpriced = (fields) =>
    row({
      ...base,
      dueMinor: null,
      priorPaidMinor: null,
      pathTotalMinor: null,
      creditAppliedMinor: 0,
      bonusAppliedMinor: 0,
      discountMinor: null,
      ...fields,
    });

  if (facts.ownedFlagship) {
    return unpriced({
      status: "suppressed-already-owns-flagship",
      eligible: false,
      gateReason: "already-owns-flagship",
      possibleDueMinor: null,
    });
  }

  if (routeId === "list") {
    return priced({
      dueMinor: list,
      priorPaidMinor: 0,
      pathTotalMinor: list,
      discountMinor: 0,
      possibleDueMinor: null,
    });
  }

  if (routeId === "eager-window") {
    if (!facts.eagerWindowActive) {
      return unpriced({
        status: "ineligible",
        eligible: false,
        gateReason: "eager-window-not-active",
        possibleDueMinor: null,
      });
    }
    const due = f.eagerWindowDueMinor[variant];
    return priced({
      dueMinor: due,
      priorPaidMinor: 0,
      pathTotalMinor: due,
      discountMinor: list - due,
      possibleDueMinor: null,
    });
  }

  if (routeId === "trial-completer") {
    if (!facts.trialCompleted) {
      return unpriced({
        status: "ineligible",
        eligible: false,
        gateReason: "trial-not-completed",
        possibleDueMinor: null,
      });
    }
    if (decisions.trialCompleterEarnsCompleterPrice === null) {
      return unpriced({
        status: "gated",
        eligible: null,
        gateReason: "trial-completer-price-open",
        possibleDueMinor: f.trialCompleterDueMinor[variant],
      });
    }
    if (decisions.trialCompleterEarnsCompleterPrice === false) {
      // Decided branch: trial completion earns no completer price. The
      // list route carries the price; this route claims nothing.
      return unpriced({
        status: "not-earned-decided-branch",
        eligible: false,
        gateReason: "trial-completion-earns-no-completer-price-branch",
        possibleDueMinor: null,
      });
    }
    const due = f.trialCompleterDueMinor[variant];
    return priced({
      dueMinor: due,
      priorPaidMinor: 0,
      pathTotalMinor: due,
      discountMinor: list - due,
      possibleDueMinor: null,
    });
  }

  // starter-completer
  const starter = facts.starter;
  if (!starter.completed) {
    return unpriced({
      status: "ineligible",
      eligible: false,
      gateReason: "starter-not-completed",
      possibleDueMinor: null,
    });
  }
  if (starter.paidVia === null) {
    anomalies.push({
      code: "starter-completed-without-payment",
      detail:
        "starter completion asserted with no payment path; completer route gated until facts reconcile",
    });
    return unpriced({
      status: "gated-anomaly",
      eligible: null,
      gateReason: "starter-completed-without-payment",
      possibleDueMinor: Math.min(
        f.starterCompleterDueMinor.standalone[variant],
        f.starterCompleterDueMinor.premiumFirstMonth[variant],
      ),
    });
  }
  let path = starter.completionPath;
  if (starter.paidVia === "both") {
    if (path === null) {
      // Paid through both paths, completion path unnamed: applying either
      // credit would be a guess, applying both would double-credit.
      return unpriced({
        status: "gated-ambiguous",
        eligible: null,
        gateReason: "starter-completion-path-ambiguous-no-double-credit",
        possibleDueMinor: Math.min(
          f.starterCompleterDueMinor.standalone[variant],
          f.starterCompleterDueMinor.premiumFirstMonth[variant],
        ),
      });
    }
  } else if (path === null) {
    path = starter.paidVia;
  } else if (path !== starter.paidVia) {
    anomalies.push({
      code: "starter-completion-path-mismatch",
      detail:
        "starter completion path does not match the payment path; completer route gated until facts reconcile",
    });
    return unpriced({
      status: "gated-anomaly",
      eligible: null,
      gateReason: "starter-completion-path-mismatch",
      possibleDueMinor: Math.min(
        f.starterCompleterDueMinor.standalone[variant],
        f.starterCompleterDueMinor.premiumFirstMonth[variant],
      ),
    });
  }
  const due = f.starterCompleterDueMinor[path][variant];
  const priorPaid =
    path === "standalone"
      ? config.starter.standaloneMinor
      : config.starter.premiumFirstMonthMinor;
  const credit = f.starterCreditMinor[path];
  return priced({
    starterPath: path,
    dueMinor: due,
    priorPaidMinor: priorPaid,
    pathTotalMinor: priorPaid + due,
    creditAppliedMinor: credit,
    bonusAppliedMinor: f.completionBonusMinor,
    discountMinor: list - due,
    possibleDueMinor: null,
  });
}

function flagshipSummary(config, routes, variant) {
  const variantRoutes = routes.filter((r) => r.variant === variant);
  const precedence = config.flagshipRoutePrecedence;
  const eligible = variantRoutes.filter((r) => r.status === "eligible");
  const gated = variantRoutes.filter(
    (r) => r.eligible === null && r.possibleDueMinor !== null,
  );

  if (eligible.length === 0) {
    return {
      variant,
      status: gated.length > 0 ? "gated" : "unavailable",
      dueMinor: null,
      appliedRouteId: null,
      creditAppliedMinor: 0,
      bonusAppliedMinor: 0,
      routesStacked: false,
      gatedRouteIds: gated.map((r) => r.routeId),
      gateReason:
        gated.length > 0 ? "no-eligible-route-and-gated-route-open" : null,
    };
  }

  const sorted = [...eligible].sort((a, b) => {
    if (a.dueMinor !== b.dueMinor) return a.dueMinor - b.dueMinor;
    if (a.pathTotalMinor !== b.pathTotalMinor) {
      return a.pathTotalMinor - b.pathTotalMinor;
    }
    return precedence.indexOf(a.routeId) - precedence.indexOf(b.routeId);
  });
  const best = sorted[0];
  const undercutting = gated.filter((r) => r.possibleDueMinor < best.dueMinor);
  if (undercutting.length > 0) {
    // A gated route could produce a lower due. Asserting the known best
    // as the price would silently decide the open question against the
    // buyer, so the summary due is gated/null.
    return {
      variant,
      status: "gated",
      dueMinor: null,
      appliedRouteId: null,
      creditAppliedMinor: 0,
      bonusAppliedMinor: 0,
      routesStacked: false,
      gatedRouteIds: undercutting.map((r) => r.routeId),
      gateReason: "gated-route-could-undercut-best-known-due",
    };
  }
  return {
    variant,
    status: "eligible",
    dueMinor: best.dueMinor,
    appliedRouteId: best.routeId,
    priorPaidMinor: best.priorPaidMinor,
    pathTotalMinor: best.pathTotalMinor,
    creditAppliedMinor: best.creditAppliedMinor,
    bonusAppliedMinor: best.bonusAppliedMinor,
    routesStacked: false,
    gatedRouteIds: gated.map((r) => r.routeId),
    gateReason: null,
  };
}

export function resolveOfferGrid(config, facts, decisions) {
  requireValidOfferGridConfig(config);
  const normalizedFacts = normalizeFacts(facts);
  const normalizedDecisions = normalizeDecisions(config, decisions);
  const anomalies = [];

  const membership = membershipRows(config, normalizedFacts, anomalies);
  const starter = starterRows(
    config,
    normalizedFacts,
    normalizedDecisions.values,
  );

  const routes = [];
  for (const variant of VARIANTS) {
    for (const routeId of config.flagshipRoutePrecedence) {
      routes.push(
        flagshipRoute(
          config,
          normalizedFacts,
          normalizedDecisions.values,
          routeId,
          variant,
          anomalies,
        ),
      );
    }
  }
  // Anomaly entries are per-route; report each code once.
  const seenAnomalies = new Set();
  const uniqueAnomalies = anomalies.filter((a) => {
    if (seenAnomalies.has(a.code)) return false;
    seenAnomalies.add(a.code);
    return true;
  });

  const summary = {};
  for (const variant of VARIANTS) {
    summary[variant] = flagshipSummary(config, routes, variant);
  }

  // Strip the internal possible-due field: gated prices never leak.
  const publicRoutes = routes.map(({ possibleDueMinor, ...rest }) => rest);

  return {
    previewOnly: true,
    live: false,
    claimMade: false,
    profileId: config.profileId,
    decisions: {
      values: { ...normalizedDecisions.values },
      suppliedByCaller: [...normalizedDecisions.suppliedByCaller],
      // Caller-supplied branch values are simulation inputs, not decisions.
      source:
        normalizedDecisions.suppliedByCaller.length > 0
          ? "caller-supplied-branch-simulation"
          : "config-defaults",
    },
    membership,
    starter,
    flagship: {
      routes: publicRoutes,
      summary,
      contents: null,
      contentsStatus: "owed-not-in-this-slice",
    },
    anomalies: uniqueAnomalies,
  };
}

// Adapter for the trial prove-it module's resolver input shape. Returns a
// gated/null result instead of prices when the Starter shape is open or
// cut, because that module presents Starter as a downsell option and
// feeding it a price would claim an offer whose shape is undecided.
// Completer prices are included only under the branch where trial
// completion earns them; under the open default no completer price is
// emitted.
export function toTrialResolverInput(config, facts, decisions) {
  const resolution = resolveOfferGrid(config, facts, decisions);
  const normalizedFacts = normalizeFacts(facts);
  const shape = resolution.decisions.values.starterShape;
  if (normalizedFacts.starter.paidVia !== null) {
    // The trial module presents Starter as a downsell; feeding it a price
    // for someone who already bought Starter would pitch it twice.
    return {
      status: "gated",
      resolverInput: null,
      gateReason: "starter-already-purchased",
      claimMade: false,
    };
  }
  if (normalizedFacts.ownedMembership) {
    // starterMinor in that shape is the first-premium-month price, which
    // does not apply to an existing member.
    return {
      status: "gated",
      resolverInput: null,
      gateReason: "starter-premium-price-not-applicable-to-existing-member",
      claimMade: false,
    };
  }
  if (shape !== "kept") {
    return {
      status: "gated",
      resolverInput: null,
      gateReason:
        shape === null ? "starter-shape-open" : "starter-shape-cut-branch",
      claimMade: false,
    };
  }
  const prices = {
    packageMinor: config.flagship.listMinor.package,
    programOnlyMinor: config.flagship.listMinor.programOnly,
    membershipCoreMinor: config.membership.core.cycleMinor,
    membershipTopMinor: config.membership.top.cycleMinor,
    starterMinor: config.starter.premiumFirstMonthMinor,
  };
  if (resolution.decisions.values.trialCompleterEarnsCompleterPrice === true) {
    prices.completerPackageMinor =
      config.flagship.trialCompleterDueMinor.package;
    prices.completerProgramOnlyMinor =
      config.flagship.trialCompleterDueMinor.programOnly;
  }
  return {
    status: "eligible",
    resolverInput: {
      prices,
      completerEarnedByTrial:
        resolution.decisions.values.trialCompleterEarnsCompleterPrice,
      owned: {
        flagship: normalizedFacts.ownedFlagship,
        membership: normalizedFacts.ownedMembership,
      },
    },
    gateReason: null,
    claimMade: false,
  };
}
