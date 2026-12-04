// Offer grid / pricing eligibility resolver — profile config.
//
// Preview-only pure logic. No database, network, payment, email, or site
// imports; nothing in the live site imports this. Every price, cap, credit,
// bonus, and expected path total lives here (profile data). The resolver
// and simulation modules hardcode no prices: they only do arithmetic and
// eligibility checks over this config, so a price change is a config row
// change, never a logic change.
//
// Decided numbers encoded here (task context, 2026-12-04):
// - Membership per 4-week cycle: core $97, top $196, founding $92.
//   Annuals: core $1,072, top $2,166, founding $1,017. Founding cap: 20.
// - Starter: $149 standalone, or $37 for the first premium month with the
//   plan included.
// - Flagship list: $1,200 package / $900 program-only.
// - Starter completer due: $763 / $463 after the $37 premium-first-month
//   path, $651 / $351 after the $149 standalone path. Both paths total
//   $800 package / $500 program-only (prior paid + completer due).
// - Eager-window due: $763 package / $463 program-only.
// - Completion bonus $400 and full credit of the Starter path price are
//   the arithmetic behind the completer dues:
//   list - bonus - credit = completer due, on both paths and variants.
//   Config validation re-checks that reconciliation and fails loud if a
//   future price edit breaks it.
//
// Still OPEN and therefore null / gated below, never invented here:
// - Trial completer pricing: whether completing the free trial earns the
//   completer price. Both branches are implemented in the resolver; the
//   shipped default is null (open) and produces no completer claim.
// - Starter shape: whether/how Starter is offered going forward. The
//   shipped default is null (open); "kept" and "cut" are caller-supplied
//   branch simulations only.
// - Founder eligibility criteria and package composition: this module
//   never determines who is founder-eligible and never lists package
//   contents. Eligibility arrives as a caller-asserted fact (or null,
//   gated); contents are null everywhere in this slice (content is later
//   development-phase work).
//
// All money is integer minor units. No floats, ever.

export const OFFER_GRID_CONFIG = Object.freeze({
  profileId: "profile-1",
  // Membership bills per 4-week cycle; annuals are explicit config prices
  // (never derived in logic from a discount percentage or rounding rule).
  cyclesPerYear: 13,
  membership: Object.freeze({
    core: Object.freeze({ cycleMinor: 9700, annualMinor: 107200 }),
    top: Object.freeze({ cycleMinor: 19600, annualMinor: 216600 }),
    founding: Object.freeze({
      cycleMinor: 9200,
      annualMinor: 101700,
      cap: 20,
    }),
  }),
  starter: Object.freeze({
    standaloneMinor: 14900,
    premiumFirstMonthMinor: 3700,
  }),
  flagship: Object.freeze({
    listMinor: Object.freeze({ package: 120000, programOnly: 90000 }),
    completionBonusMinor: 40000,
    // Credit applied on the Starter-completer route, by the path the
    // Starter was paid through. Exactly one credit ever applies.
    starterCreditMinor: Object.freeze({
      standalone: 14900,
      premiumFirstMonth: 3700,
    }),
    starterCompleterDueMinor: Object.freeze({
      standalone: Object.freeze({ package: 65100, programOnly: 35100 }),
      premiumFirstMonth: Object.freeze({
        package: 76300,
        programOnly: 46300,
      }),
    }),
    // Prior paid + completer due must reconcile to these totals on both
    // Starter paths, for both variants.
    expectedStarterPathTotalMinor: Object.freeze({
      package: 80000,
      programOnly: 50000,
    }),
    eagerWindowDueMinor: Object.freeze({
      package: 76300,
      programOnly: 46300,
    }),
    // Only used under the caller-supplied branch where trial completion
    // earns completer pricing. With the decision open (null) these values
    // never appear in resolver output.
    trialCompleterDueMinor: Object.freeze({
      package: 76300,
      programOnly: 46300,
    }),
  }),
  // Deterministic tie-break order when two eligible Flagship routes have
  // the same due and the same path total. Routes never stack: exactly one
  // route, one credit, and one bonus apply.
  flagshipRoutePrecedence: Object.freeze([
    "starter-completer",
    "eager-window",
    "trial-completer",
    "list",
  ]),
  // Open decisions. Shipped defaults are null (open). A caller may pass
  // branch values to the resolver for preview simulation; doing so is not
  // a decision and the resolver labels it caller-supplied.
  openDecisions: Object.freeze({
    trialCompleterEarnsCompleterPrice: null,
    starterShape: null,
  }),
});

const TOP_LEVEL_KEYS = new Set([
  "profileId",
  "cyclesPerYear",
  "membership",
  "starter",
  "flagship",
  "flagshipRoutePrecedence",
  "openDecisions",
]);
const VARIANTS = ["package", "programOnly"];
const STARTER_PATHS = ["standalone", "premiumFirstMonth"];
const ROUTE_IDS = ["starter-completer", "eager-window", "trial-completer", "list"];

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function checkKeys(errors, label, obj, allowed) {
  if (!isPlainObject(obj)) {
    errors.push(`${label} must be an object`);
    return false;
  }
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) errors.push(`${label} has unknown key: ${key}`);
  }
  return true;
}

function posInt(errors, label, value) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    errors.push(`${label} must be a positive safe integer (minor units)`);
    return false;
  }
  return true;
}

export function validateOfferGridConfig(config) {
  const errors = [];
  if (!checkKeys(errors, "config", config, TOP_LEVEL_KEYS)) return errors;

  if (typeof config.profileId !== "string" || config.profileId.length === 0) {
    errors.push("profileId must be a non-empty string");
  }
  posInt(errors, "cyclesPerYear", config.cyclesPerYear);

  // Membership tiers.
  if (
    checkKeys(
      errors,
      "membership",
      config.membership,
      new Set(["core", "top", "founding"]),
    )
  ) {
    for (const tier of ["core", "top", "founding"]) {
      const row = config.membership[tier];
      const allowed =
        tier === "founding"
          ? new Set(["cycleMinor", "annualMinor", "cap"])
          : new Set(["cycleMinor", "annualMinor"]);
      if (!checkKeys(errors, `membership.${tier}`, row, allowed)) continue;
      const cycleOk = posInt(errors, `membership.${tier}.cycleMinor`, row.cycleMinor);
      const annualOk = posInt(
        errors,
        `membership.${tier}.annualMinor`,
        row.annualMinor,
      );
      if (
        cycleOk &&
        annualOk &&
        Number.isSafeInteger(config.cyclesPerYear) &&
        row.annualMinor >= row.cycleMinor * config.cyclesPerYear
      ) {
        errors.push(
          `membership.${tier}.annualMinor must be less than cycleMinor * cyclesPerYear`,
        );
      }
      if (tier === "founding") {
        posInt(errors, "membership.founding.cap", row.cap);
      }
    }
  }

  // Starter paths.
  if (
    checkKeys(
      errors,
      "starter",
      config.starter,
      new Set(["standaloneMinor", "premiumFirstMonthMinor"]),
    )
  ) {
    posInt(errors, "starter.standaloneMinor", config.starter.standaloneMinor);
    posInt(
      errors,
      "starter.premiumFirstMonthMinor",
      config.starter.premiumFirstMonthMinor,
    );
  }

  // Flagship routes and reconciliation.
  if (
    checkKeys(
      errors,
      "flagship",
      config.flagship,
      new Set([
        "listMinor",
        "completionBonusMinor",
        "starterCreditMinor",
        "starterCompleterDueMinor",
        "expectedStarterPathTotalMinor",
        "eagerWindowDueMinor",
        "trialCompleterDueMinor",
      ]),
    )
  ) {
    const f = config.flagship;
    posInt(errors, "flagship.completionBonusMinor", f.completionBonusMinor);

    const variantRows = [
      ["flagship.listMinor", f.listMinor],
      ["flagship.expectedStarterPathTotalMinor", f.expectedStarterPathTotalMinor],
      ["flagship.eagerWindowDueMinor", f.eagerWindowDueMinor],
      ["flagship.trialCompleterDueMinor", f.trialCompleterDueMinor],
    ];
    for (const [label, row] of variantRows) {
      if (!checkKeys(errors, label, row, new Set(VARIANTS))) continue;
      for (const variant of VARIANTS) {
        posInt(errors, `${label}.${variant}`, row[variant]);
      }
    }

    if (
      checkKeys(
        errors,
        "flagship.starterCreditMinor",
        f.starterCreditMinor,
        new Set(STARTER_PATHS),
      )
    ) {
      for (const path of STARTER_PATHS) {
        posInt(
          errors,
          `flagship.starterCreditMinor.${path}`,
          f.starterCreditMinor[path],
        );
      }
      // Full-credit shape: the credit equals what the path cost. A future
      // partial-credit decision must change this validation deliberately,
      // not slip in as a silent config edit.
      if (
        isPlainObject(config.starter) &&
        Number.isSafeInteger(f.starterCreditMinor.standalone) &&
        Number.isSafeInteger(config.starter.standaloneMinor) &&
        f.starterCreditMinor.standalone !== config.starter.standaloneMinor
      ) {
        errors.push(
          "flagship.starterCreditMinor.standalone must equal starter.standaloneMinor (full credit)",
        );
      }
      if (
        isPlainObject(config.starter) &&
        Number.isSafeInteger(f.starterCreditMinor.premiumFirstMonth) &&
        Number.isSafeInteger(config.starter.premiumFirstMonthMinor) &&
        f.starterCreditMinor.premiumFirstMonth !==
          config.starter.premiumFirstMonthMinor
      ) {
        errors.push(
          "flagship.starterCreditMinor.premiumFirstMonth must equal starter.premiumFirstMonthMinor (full credit)",
        );
      }
    }

    if (
      checkKeys(
        errors,
        "flagship.starterCompleterDueMinor",
        f.starterCompleterDueMinor,
        new Set(STARTER_PATHS),
      )
    ) {
      for (const path of STARTER_PATHS) {
        const row = f.starterCompleterDueMinor[path];
        if (
          !checkKeys(
            errors,
            `flagship.starterCompleterDueMinor.${path}`,
            row,
            new Set(VARIANTS),
          )
        ) {
          continue;
        }
        for (const variant of VARIANTS) {
          posInt(
            errors,
            `flagship.starterCompleterDueMinor.${path}.${variant}`,
            row[variant],
          );
        }
      }
    }

    // Reconciliation: only checked when every input is a valid integer, so
    // a broken config reports the broken field, not a cascade.
    const ints = (row) =>
      isPlainObject(row) &&
      VARIANTS.every((v) => Number.isSafeInteger(row[v]) && row[v] > 0);
    if (
      ints(f.listMinor) &&
      ints(f.expectedStarterPathTotalMinor) &&
      ints(f.eagerWindowDueMinor) &&
      ints(f.trialCompleterDueMinor) &&
      Number.isSafeInteger(f.completionBonusMinor) &&
      isPlainObject(f.starterCreditMinor) &&
      isPlainObject(f.starterCompleterDueMinor) &&
      isPlainObject(config.starter)
    ) {
      for (const variant of VARIANTS) {
        const list = f.listMinor[variant];
        if (f.eagerWindowDueMinor[variant] >= list) {
          errors.push(
            `flagship.eagerWindowDueMinor.${variant} must be below list`,
          );
        }
        if (f.trialCompleterDueMinor[variant] >= list) {
          errors.push(
            `flagship.trialCompleterDueMinor.${variant} must be below list`,
          );
        }
        for (const path of STARTER_PATHS) {
          const dueRow = f.starterCompleterDueMinor[path];
          const credit = f.starterCreditMinor[path];
          const priorPaid =
            path === "standalone"
              ? config.starter.standaloneMinor
              : config.starter.premiumFirstMonthMinor;
          if (!ints(dueRow) || !Number.isSafeInteger(credit)) continue;
          const due = dueRow[variant];
          if (due >= list) {
            errors.push(
              `flagship.starterCompleterDueMinor.${path}.${variant} must be below list`,
            );
          }
          if (list - f.completionBonusMinor - credit !== due) {
            errors.push(
              `flagship reconciliation failed for ${path}.${variant}: list - completionBonus - credit !== completer due`,
            );
          }
          if (
            Number.isSafeInteger(priorPaid) &&
            priorPaid + due !== f.expectedStarterPathTotalMinor[variant]
          ) {
            errors.push(
              `flagship path total failed for ${path}.${variant}: prior paid + completer due !== expected path total`,
            );
          }
        }
      }
    }
  }

  // Route precedence must name every route exactly once.
  const precedence = config.flagshipRoutePrecedence;
  if (
    !Array.isArray(precedence) ||
    precedence.length !== ROUTE_IDS.length ||
    new Set(precedence).size !== ROUTE_IDS.length ||
    precedence.some((id) => !ROUTE_IDS.includes(id))
  ) {
    errors.push(
      "flagshipRoutePrecedence must list every flagship route exactly once",
    );
  }

  // Open decisions: null (open) or an explicit branch value. Anything else
  // is rejected so an open decision cannot be smuggled into a decided one.
  if (
    checkKeys(
      errors,
      "openDecisions",
      config.openDecisions,
      new Set(["trialCompleterEarnsCompleterPrice", "starterShape"]),
    )
  ) {
    const d = config.openDecisions;
    if (
      d.trialCompleterEarnsCompleterPrice !== null &&
      d.trialCompleterEarnsCompleterPrice !== true &&
      d.trialCompleterEarnsCompleterPrice !== false
    ) {
      errors.push(
        "openDecisions.trialCompleterEarnsCompleterPrice must be null (open), true, or false",
      );
    }
    if (
      d.starterShape !== null &&
      d.starterShape !== "kept" &&
      d.starterShape !== "cut"
    ) {
      errors.push(
        'openDecisions.starterShape must be null (open), "kept", or "cut"',
      );
    }
  }

  return errors;
}

export function requireValidOfferGridConfig(config) {
  const errors = validateOfferGridConfig(config);
  if (errors.length > 0) {
    throw new RangeError(`invalid offer grid config: ${errors.join("; ")}`);
  }
  return config;
}
