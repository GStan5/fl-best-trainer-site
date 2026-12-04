// Grip side-plan vertical — config built from the catalog row.
//
// Preview-only pure logic. No database, network, payment, email, or site
// imports; nothing in the live site imports this.
//
// Every operational value the catalog carries (shape, test, finish rule)
// is read from the caller-supplied catalog row, never restated in logic.
// Values the catalog states only in prose, plus recommendation defaults
// the draft names, live in GRIP_RECOMMENDATION_DEFAULTS below, labelled
// as recommendations: changing them is a config change after the owner
// decides, never a logic change. Open decisions stay open here: claim
// mechanics, credit stacking, the price-paid definition, and which test
// carries the guarantee are seams, not decisions made by this slice.

export const GRIP_RECOMMENDATION_DEFAULTS = Object.freeze({
  // Prose values from the catalog row / draft, as data.
  // Catalog wording: "48+ hours after last counted session" — the basis
  // is the last session that counted toward the finish, not any later
  // routine session (a same-day-training retest is still invalid).
  // Timestamp presence rule, derived from this value in grip.mjs:
  // exact when both sides carry atIso; date-resolution (two calendar
  // days) when neither does; mixed presence (exactly one atIso)
  // requires ceil(hours / 24) + 1 calendar days (three here), because
  // the unknown time of day could otherwise shrink the real gap
  // below the configured hours.
  // atIso contract (enforced in grip.mjs, not a tunable): UTC Z form
  // only, UTC calendar date equal to the event date. Offset forms
  // (including +00:00), timezone-less forms, and rollover times are
  // malformed and consume nothing; a caller/persistence adapter
  // converts to UTC Z first, so stored timestamps stay canonical.
  retestMinHoursAfterLastSession: 48,
  retestGapBasis: "last-counted-session",
  retestExtensionDays: 7,
  // A pause may not start before it is declared, beyond this grace.
  // Zero = no retroactive pause start. Changing it is a config change.
  pauseDeclarationGraceDays: 0,
  trialTooHeavyBelowSeconds: 10,
  voidWindowSeconds: 3,
  voidReasons: Object.freeze(["setup-slip"]),
  positions: Object.freeze(["standing-supported", "seated"]),
  gripTypes: Object.freeze(["handle", "no-handle"]),
  weekDays: 7,
  // Recommendation seams (not decided): one-tap claim is proposed only,
  // completion + guarantee credits return the price paid once in total,
  // price paid means the amount actually paid for the plan.
  claimMechanics: "open_not_decided",
  creditStacking: "recommendation_price_paid_once_total",
  pricePaidDefinition: "recommendation_amount_actually_paid",
  guaranteeTest: "recommendation_no_purchase_hold",
  // Overridden by the vertical from the side-plan match config receipt.
  completionCreditTier: "premium",
  // Copy/content seams: keys only, status owed. No copy is authored here.
  copyStatus: "owed",
  encouragementCopyKey: "grip.retest.nothing-improved.encouragement",
  continueCopyKey: "grip.retest.nothing-improved.continue",
  contentSeams: Object.freeze([
    "moves-and-cues",
    "demo-standing-and-seated",
    "entry-bands-and-load-steps",
    "customer-name-and-shelf-copy",
    "encouragement-copy-and-examples",
    "legal-review",
  ]),
});

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function posInt(errors, label, value) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    errors.push(`${label} must be a positive safe integer`);
    return false;
  }
  return true;
}

/**
 * Build the grip config from one catalog row. Fails closed (throws) on a
 * malformed or internally inconsistent row: a vertical built on guessed
 * finish values would misstate the guarantee terms.
 */
export function gripConfigFromCatalog(row, defaults = GRIP_RECOMMENDATION_DEFAULTS) {
  const errors = [];
  if (!isPlainObject(row)) throw new TypeError("catalog row must be an object");
  if (typeof row.id !== "string" || row.id.length === 0) errors.push("row.id required");
  const shape = isPlainObject(row.shape) ? row.shape : {};
  const test = isPlainObject(row.test) ? row.test : {};
  const finish = isPlainObject(row.finish_rule) ? row.finish_rule : {};
  if (!Array.isArray(shape.days_per_week) || shape.days_per_week.length === 0 ||
      shape.days_per_week.some((d) => !Number.isSafeInteger(d) || d <= 0)) {
    errors.push("shape.days_per_week must be positive integers");
  }
  if (!Array.isArray(shape.session_minutes) || shape.session_minutes.length !== 2) {
    errors.push("shape.session_minutes must be [min, max]");
  }
  if (!Array.isArray(shape.schedules) || shape.schedules.length === 0) {
    errors.push("shape.schedules required");
  }
  posInt(errors, "shape.on_ramp_weeks", shape.on_ramp_weeks);
  if (!Array.isArray(test.variables) || test.variables.length === 0) {
    errors.push("test.variables required");
  }
  const directions = isPlainObject(test.variable_directions) ? test.variable_directions : {};
  for (const variable of test.variables ?? []) {
    if (directions[variable] !== "higher" && directions[variable] !== "lower") {
      errors.push(`test.variable_directions.${variable} must be higher or lower`);
    }
  }
  posInt(errors, "test.cap_seconds", test.cap_seconds);
  if (!Array.isArray(test.load_band_seconds) || test.load_band_seconds.length !== 2 ||
      !(test.load_band_seconds[0] > 0) || !(test.load_band_seconds[1] > test.load_band_seconds[0])) {
    errors.push("test.load_band_seconds must be [low, high] with 0 < low < high");
  }
  posInt(errors, "test.attempts_per_hand", test.attempts_per_hand);
  if (!Number.isSafeInteger(test.max_trial_adjustments) || test.max_trial_adjustments < 0) {
    errors.push("test.max_trial_adjustments must be a non-negative integer");
  }
  posInt(errors, "finish_rule.counted_weeks", finish.counted_weeks);
  posInt(errors, "finish_rule.max_calendar_weeks", finish.max_calendar_weeks);
  if (!Number.isSafeInteger(finish.missed_weeks_allowed) || finish.missed_weeks_allowed < 0) {
    errors.push("finish_rule.missed_weeks_allowed must be a non-negative integer");
  }
  posInt(errors, "finish_rule.pause_max_weeks", finish.pause_max_weeks);
  posInt(errors, "finish_rule.retest_deadline_days", finish.retest_deadline_days);
  posInt(errors, "finish_rule.claim_window_days", finish.claim_window_days);
  if (finish.frequency_locks_at_baseline !== true) {
    errors.push("finish_rule.frequency_locks_at_baseline must be true for this vertical");
  }
  if (Number.isSafeInteger(finish.counted_weeks) &&
      Number.isSafeInteger(finish.missed_weeks_allowed) &&
      Number.isSafeInteger(finish.max_calendar_weeks) &&
      finish.counted_weeks + finish.missed_weeks_allowed !== finish.max_calendar_weeks) {
    errors.push("counted_weeks + missed_weeks_allowed must equal max_calendar_weeks");
  }
  if (shape.on_ramp_weeks !== finish.counted_weeks) {
    errors.push("shape.on_ramp_weeks must equal finish_rule.counted_weeks");
  }
  if (errors.length > 0) {
    throw new RangeError(`invalid grip catalog row: ${errors.join("; ")}`);
  }
  return Object.freeze({
    planId: row.id,
    problem: row.problem ?? null,
    boundaryWording: row.boundary_wording ?? null,
    frequenciesPerWeek: Object.freeze([...shape.days_per_week]),
    sessionMinutes: Object.freeze([...shape.session_minutes]),
    schedules: Object.freeze([...shape.schedules]),
    onRampWeeks: shape.on_ramp_weeks,
    variables: Object.freeze([...test.variables]),
    variableDirections: Object.freeze({ ...directions }),
    capSeconds: test.cap_seconds,
    loadBandSeconds: Object.freeze([...test.load_band_seconds]),
    attemptsPerHand: test.attempts_per_hand,
    maxTrialAdjustments: test.max_trial_adjustments,
    restAfterTrialMinutes: test.rest_after_trial_minutes ?? null,
    restBetweenHandsMinutes: test.rest_between_hands_minutes ?? null,
    countedWeeks: finish.counted_weeks,
    maxCalendarWeeks: finish.max_calendar_weeks,
    missedWeeksAllowed: finish.missed_weeks_allowed,
    pauseMaxDays: finish.pause_max_weeks * defaults.weekDays,
    retestDeadlineDays: finish.retest_deadline_days,
    claimWindowDays: finish.claim_window_days,
    ...defaults,
  });
}

export function validateGripConfig(config) {
  const errors = [];
  if (!isPlainObject(config)) return ["config must be an object"];
  for (const field of ["countedWeeks", "maxCalendarWeeks", "capSeconds",
    "retestDeadlineDays", "claimWindowDays", "pauseMaxDays", "weekDays"]) {
    posInt(errors, field, config[field]);
  }
  if (!Array.isArray(config.variables) || config.variables.length === 0) {
    errors.push("variables required");
  }
  if (!Number.isSafeInteger(config.pauseDeclarationGraceDays) ||
      config.pauseDeclarationGraceDays < 0) {
    errors.push("pauseDeclarationGraceDays must be a non-negative integer");
  }
  if (config.retestGapBasis !== "last-counted-session") {
    errors.push("retestGapBasis must be last-counted-session (catalog wording)");
  }
  posInt(errors, "retestMinHoursAfterLastSession", config.retestMinHoursAfterLastSession);
  if (config.claimMechanics !== "open_not_decided") {
    errors.push("claimMechanics must stay open_not_decided until decided");
  }
  return errors;
}

export function requireValidGripConfig(config) {
  const errors = validateGripConfig(config);
  if (errors.length > 0) throw new RangeError(`invalid grip config: ${errors.join("; ")}`);
  return config;
}
