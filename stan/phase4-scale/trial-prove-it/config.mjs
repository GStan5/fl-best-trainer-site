// Trial prove-it + Keep Your Plan — profile config and registries.
//
// Preview-only pure logic. No database, network, payment, email, or site
// imports; nothing in the live site imports this. Every tunable value lives
// here (profile data) or arrives via the offer resolver — the logic modules
// hardcode no prices, thresholds, copy, or catalog lists.
//
// Decided shape encoded here (G73/G74/G87, adopted 2026-12-02): 4-week free
// Flagship trial (whole first block, 3 sessions/week, 12 sessions), baseline
// Day 1, retest Day 42, quiet Keep Your Plan panel + one value card at
// natural moments, optional proof taps (not the membership tracker).
//
// Still OPEN / OWED and therefore gated or key-only below: trial completer
// pricing, proof taps as guarantee evidence, founder eligibility, package
// composition (free side plan scope / free $147-plan branch), claim
// mechanics, all explanation/value/objection copy (copy keys only, status
// "owed"), ability concern thresholds (content owed — supplied by caller),
// side-plan catalog, level adaptation, duration-toggle mechanism.

export const TRIAL_CONFIG = {
  profileId: "profile-1",
  trialWeeks: 4,
  sessionsPerWeek: 3,
  // Session days inside each trial week (0 = first day of the week).
  sessionDayOffsets: [0, 2, 4],
  retestDay: 42,
  midpointDay: 14,
  finalWeekStartDay: 22,
  lastDaysCount: 3,
  postExpiryDays: 7, // Days 29-35 recap window after a 28-day trial.
  dismissalSuppressDays: 7,
  minSamplePerVariant: 100,
  abilities: [
    { id: "chair-stands", unit: "count", direction: "higher-better" },
    { id: "carry-seconds", unit: "seconds", direction: "higher-better" },
    { id: "balance-seconds", unit: "seconds", direction: "higher-better" },
  ],
  // Concern thresholds are program content (OWED). Null means "not authored
  // yet": the assessment then asserts no revealed problem for that ability
  // instead of inventing a band. A caller/test may supply real thresholds.
  abilityConcernBelow: {
    "chair-stands": null,
    "carry-seconds": null,
    "balance-seconds": null,
  },
  feltChoices: ["harder", "same", "easier"],
};

export function validateTrialConfig(config) {
  const errors = [];
  if (config === null || typeof config !== "object") {
    return ["config must be an object"];
  }
  const posInt = (field) => {
    if (!Number.isSafeInteger(config[field]) || config[field] <= 0) {
      errors.push(`${field} must be a positive safe integer`);
    }
  };
  for (const field of [
    "trialWeeks",
    "sessionsPerWeek",
    "retestDay",
    "midpointDay",
    "finalWeekStartDay",
    "lastDaysCount",
    "postExpiryDays",
    "dismissalSuppressDays",
    "minSamplePerVariant",
  ]) {
    posInt(field);
  }
  if (typeof config.profileId !== "string" || config.profileId.length === 0) {
    errors.push("profileId must be a non-empty string");
  }
  const trialDays = config.trialWeeks * 7;
  if (Number.isSafeInteger(config.retestDay) && config.retestDay <= trialDays) {
    errors.push("retestDay must fall after the trial ends");
  }
  if (
    Number.isSafeInteger(config.finalWeekStartDay) &&
    config.finalWeekStartDay !== trialDays - 6
  ) {
    errors.push("finalWeekStartDay must be the first day of the final week");
  }
  const offsets = config.sessionDayOffsets;
  if (!Array.isArray(offsets) || offsets.length !== config.sessionsPerWeek) {
    errors.push("sessionDayOffsets must list one offset per weekly session");
  } else {
    const sorted = [...offsets].sort((a, b) => a - b);
    if (
      offsets.some((o) => !Number.isSafeInteger(o) || o < 0 || o > 6) ||
      new Set(offsets).size !== offsets.length ||
      offsets.some((o, i) => o !== sorted[i])
    ) {
      errors.push("sessionDayOffsets must be unique, sorted, within 0..6");
    }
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
      if (ability && ability.direction !== "higher-better") {
        errors.push(
          `ability ${ability.id}: only higher-better is supported by the prove-it comparison`,
        );
      }
      const threshold =
        config.abilityConcernBelow && config.abilityConcernBelow[ability.id];
      if (
        threshold !== null &&
        threshold !== undefined &&
        (typeof threshold !== "number" ||
          !Number.isFinite(threshold) ||
          threshold <= 0)
      ) {
        errors.push(
          `abilityConcernBelow.${ability.id} must be null (owed) or a positive number`,
        );
      }
    }
  }
  if (
    !Array.isArray(config.feltChoices) ||
    config.feltChoices.length === 0 ||
    config.feltChoices.some((c) => typeof c !== "string" || c.length === 0)
  ) {
    errors.push("feltChoices must be a non-empty list of strings");
  }
  return errors;
}

export function requireValidTrialConfig(config) {
  const errors = validateTrialConfig(config);
  if (errors.length > 0) {
    throw new RangeError(`invalid trial config: ${errors.join("; ")}`);
  }
  return config;
}

// Problem registry (design §5.1). Copy is OWED: entries carry copy keys and
// a copy status, never authored customer copy. A problem whose copy is not
// "ready" may be structured in a card but must not render as finished copy.
export const PROBLEM_REGISTRY = [
  {
    id: "baseline-chair-stands",
    source: "baseline",
    abilityId: "chair-stands",
    explainCopyKey: "proveit.baseline.chair-stands.explain",
    fixCopyKey: "proveit.baseline.chair-stands.fix",
    copyStatus: "owed",
  },
  {
    id: "baseline-carry",
    source: "baseline",
    abilityId: "carry-seconds",
    explainCopyKey: "proveit.baseline.carry.explain",
    fixCopyKey: "proveit.baseline.carry.fix",
    copyStatus: "owed",
  },
  {
    id: "baseline-balance",
    source: "baseline",
    abilityId: "balance-seconds",
    explainCopyKey: "proveit.baseline.balance.explain",
    fixCopyKey: "proveit.baseline.balance.fix",
    copyStatus: "owed",
  },
  {
    id: "reported-sore-back",
    source: "reported",
    explainCopyKey: "proveit.reported.sore-back.explain",
    fixCopyKey: "proveit.reported.sore-back.fix",
    copyStatus: "owed",
  },
  {
    id: "reported-weakness",
    source: "reported",
    explainCopyKey: "proveit.reported.weakness.explain",
    fixCopyKey: "proveit.reported.weakness.fix",
    copyStatus: "owed",
  },
  {
    id: "reported-cant-lift",
    source: "reported",
    explainCopyKey: "proveit.reported.cant-lift.explain",
    fixCopyKey: "proveit.reported.cant-lift.fix",
    copyStatus: "owed",
  },
];

// Value-item registry (design §6). Display-allowed only when the item is
// decided AND deliverable AND eligible for this buyer. Open/owed/gated rows
// stay in the registry so the gate is data, not a code branch someone can
// forget. valueMinor is null unless a grounded standalone value exists —
// a stack total is never computed from invented values.
export const VALUE_REGISTRY = [
  {
    id: "own-flagship-forever",
    appliesTo: ["package", "program-only"],
    status: "decided",
    deliverable: true,
    copyKey: "keepyourplan.value.own-forever",
    valueMinor: null,
  },
  {
    id: "same-plan-no-restart",
    appliesTo: ["package", "program-only", "membership"],
    status: "decided",
    deliverable: true,
    copyKey: "keepyourplan.value.no-restart",
    valueMinor: null,
  },
  {
    id: "first-block-guarantee",
    appliesTo: ["package", "program-only"],
    status: "decided",
    deliverable: true,
    copyKey: "keepyourplan.value.guarantee",
    valueMinor: null,
  },
  {
    id: "free-year-premium",
    appliesTo: ["package"],
    status: "decided",
    deliverable: true,
    copyKey: "keepyourplan.value.free-year",
    valueMinor: null,
  },
  {
    id: "membership-tracker-tools",
    appliesTo: ["membership"],
    status: "decided",
    deliverable: true,
    copyKey: "keepyourplan.value.tracker-tools",
    valueMinor: null,
  },
  {
    id: "train-12-get-4-free",
    appliesTo: ["membership"],
    status: "decided",
    deliverable: true,
    copyKey: "keepyourplan.value.tenure",
    valueMinor: null,
    eligibilityNoteCopyKey: "keepyourplan.value.tenure.eligibility",
  },
  {
    id: "duration-toggle",
    appliesTo: ["package", "program-only", "membership"],
    status: "decided",
    deliverable: false, // mechanism/default/steps owed
    copyKey: "keepyourplan.value.duration",
    valueMinor: null,
    gateReason: "duration mechanism not built",
  },
  {
    id: "equipment-adaptation",
    appliesTo: ["package", "program-only", "membership"],
    status: "designed",
    deliverable: false,
    copyKey: "keepyourplan.value.equipment-fit",
    valueMinor: null,
    gateReason: "equipment content/build dependencies remain",
  },
  {
    id: "level-adaptation",
    appliesTo: ["package", "program-only", "membership"],
    status: "designed",
    deliverable: false,
    copyKey: "keepyourplan.value.level-adaptation",
    valueMinor: null,
    gateReason: "level system and suggestion engine owed",
  },
  {
    id: "video-review-credits",
    appliesTo: ["package"],
    status: "decided",
    deliverable: false, // redemption queue gated/parked
    copyKey: "keepyourplan.value.video-credits",
    valueMinor: null,
    gateReason: "redemption path does not exist yet",
  },
  {
    id: "free-147-plan-branch",
    appliesTo: ["package"],
    status: "gated",
    deliverable: false,
    copyKey: "keepyourplan.value.free-plan-branch",
    valueMinor: null,
    gateReason: "no distinct $147 plan; overlap with free side plan open",
  },
  {
    id: "free-side-plan",
    appliesTo: ["package"],
    status: "decided",
    deliverable: false, // catalog content/tests owed; scope open
    copyKey: "keepyourplan.value.free-side-plan",
    valueMinor: null,
    gateReason: "side-plan catalog content/tests owed, scope open",
  },
  {
    id: "founder-rate",
    appliesTo: ["package", "membership"],
    status: "open",
    deliverable: false,
    copyKey: "keepyourplan.value.founder-rate",
    valueMinor: null,
    gateReason: "founder eligibility for trial buyers unresolved",
  },
  {
    id: "aggregate-improve-rate",
    appliesTo: ["package", "program-only", "membership"],
    status: "proposed",
    deliverable: false,
    copyKey: "keepyourplan.value.improve-rate",
    valueMinor: null,
    gateReason: "no real retest data, wording, or minimum sample yet",
  },
];

// Value-moment registry (design §4). Prominent asks only at baseline,
// midpoint, final week, last 3 days, and expiry. Everything else is a quiet
// card at a natural completion point, or nothing.
export const MOMENT_REGISTRY = [
  { id: "baseline-result", trigger: "baseline-result", prominence: "prominent", priority: 100 },
  { id: "after-workout", trigger: "after-workout", prominence: "quiet", priority: 40 },
  { id: "end-of-week", trigger: "end-of-week", prominence: "quiet", priority: 60 },
  { id: "midpoint", trigger: "midpoint", prominence: "prominent", priority: 80 },
  { id: "end-of-week-3", trigger: "end-of-week-3", prominence: "quiet", priority: 70 },
  { id: "final-week", trigger: "final-week", prominence: "prominent", priority: 90 },
  { id: "last-3-days", trigger: "last-3-days", prominence: "prominent", priority: 95 },
  { id: "expiry", trigger: "expiry", prominence: "prominent", priority: 100 },
  { id: "post-expiry", trigger: "post-expiry", prominence: "quiet", priority: 50 },
];

// Objection registry (design §8): one honest line (copy key, owed) and a
// link surface per objection. An answer that depends on an open rule is
// gated until that rule is decided.
export const OBJECTION_REGISTRY = [
  { id: "price", copyKey: "keepyourplan.objection.price", surface: "choice-screen", dependsOnOpenRule: null },
  { id: "time", copyKey: "keepyourplan.objection.time", surface: "midpoint", dependsOnOpenRule: null },
  { id: "equipment", copyKey: "keepyourplan.objection.equipment", surface: "baseline-result", dependsOnOpenRule: null },
  { id: "safety-fear", copyKey: "keepyourplan.objection.safety", surface: "trial-start", dependsOnOpenRule: null },
  { id: "already-know-exercises", copyKey: "keepyourplan.objection.know-exercises", surface: "final-week", dependsOnOpenRule: null },
  { id: "membership-vs-ownership", copyKey: "keepyourplan.objection.membership-vs-ownership", surface: "choice-screen", dependsOnOpenRule: null },
  { id: "no-improvement-yet", copyKey: "keepyourplan.objection.no-improvement", surface: "final-week", dependsOnOpenRule: null },
  { id: "missed-workouts", copyKey: "keepyourplan.objection.missed", surface: "after-workout", dependsOnOpenRule: null },
  { id: "completer-price", copyKey: "keepyourplan.objection.completer-price", surface: "choice-screen", dependsOnOpenRule: "trial-completer-price" },
  { id: "founder-rate", copyKey: "keepyourplan.objection.founder-rate", surface: "choice-screen", dependsOnOpenRule: "founder-eligibility" },
];
