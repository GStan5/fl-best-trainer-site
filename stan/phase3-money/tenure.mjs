// Pure tenure / free-weeks logic. No database, network, or provider imports.
// Week counts, free-week counts, caps, and dates all arrive via config and
// inputs; nothing about a specific offer is hardcoded here.
//
// Invariants proven by money-spine.test.mjs:
// - every `qualifyingWeeks` complete weeks earns `freeWeeks` free weeks,
//   repeating (config supplies the numbers, e.g. 12 earns 4)
// - each earn shifts the next charge date exactly once, however many times
//   the earn event or the shift is replayed
// - only complete weeks count; fractional weeks are rejected
// - an optional banked-free-weeks cap, when configured, bounds the grant

/**
 * @typedef {object} TenureConfig
 * @property {number} qualifyingWeeks complete weeks required per earn
 * @property {number} freeWeeks free weeks granted per earn
 * @property {number} [maxBankedFreeWeeks] optional cap on banked free weeks;
 *   a config seam only — unset means no cap. When set, a grant is reduced
 *   so the banked total never exceeds the cap.
 */

export function initialTenureState(nextChargeDateIso) {
  requireIsoDate(nextChargeDateIso, "nextChargeDateIso");
  return {
    weeksTowardNextEarn: 0,
    totalCompleteWeeks: 0,
    bankedFreeWeeks: 0,
    nextChargeDateIso,
    earns: [],
    processedEventIds: [],
  };
}

function requireIsoDate(value, field) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError(`${field} must be an ISO date (YYYY-MM-DD), got ${value}`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new TypeError(`${field} must be a real calendar date, got ${value}`);
  }
}

/** Add whole days to an ISO date, in UTC, returning an ISO date. */
export function addDaysIso(dateIso, days) {
  requireIsoDate(dateIso, "dateIso");
  if (!Number.isInteger(days)) {
    throw new RangeError(`days must be an integer, got ${days}`);
  }
  const parsed = new Date(`${dateIso}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

function requireConfig(config) {
  if (!Number.isInteger(config.qualifyingWeeks) || config.qualifyingWeeks <= 0) {
    throw new RangeError("qualifyingWeeks must be a positive integer");
  }
  if (!Number.isInteger(config.freeWeeks) || config.freeWeeks <= 0) {
    throw new RangeError("freeWeeks must be a positive integer");
  }
  if (
    config.maxBankedFreeWeeks !== undefined &&
    (!Number.isInteger(config.maxBankedFreeWeeks) || config.maxBankedFreeWeeks < 0)
  ) {
    throw new RangeError("maxBankedFreeWeeks must be a non-negative integer");
  }
}

/**
 * Record complete weeks from one event. Replaying the event changes
 * nothing. Earns are created (pending shift) once per qualifying block;
 * leftover weeks bank toward the next earn.
 */
export function recordCompleteWeeks(state, config, input) {
  requireConfig(config);
  if (typeof input.eventId !== "string" || input.eventId.length === 0) {
    throw new TypeError("eventId must be a non-empty string");
  }
  if (!Number.isInteger(input.completeWeeks) || input.completeWeeks < 0) {
    throw new RangeError(
      `completeWeeks must be a non-negative integer (only complete weeks count), got ${input.completeWeeks}`,
    );
  }
  if (state.processedEventIds.includes(input.eventId)) {
    return { state, duplicate: true, newEarns: [] };
  }

  const banked = state.weeksTowardNextEarn + input.completeWeeks;
  const earnCount = Math.floor(banked / config.qualifyingWeeks);
  const weeksTowardNextEarn = banked - earnCount * config.qualifyingWeeks;

  let bankedFreeWeeks = state.bankedFreeWeeks;
  const newEarns = [];
  for (let i = 0; i < earnCount; i += 1) {
    let granted = config.freeWeeks;
    if (config.maxBankedFreeWeeks !== undefined) {
      granted = Math.max(0, Math.min(granted, config.maxBankedFreeWeeks - bankedFreeWeeks));
    }
    bankedFreeWeeks += granted;
    newEarns.push({
      earnId: `${input.eventId}:earn:${i}`,
      sourceEventId: input.eventId,
      freeWeeksGranted: granted,
      shiftApplied: false,
    });
  }

  return {
    state: {
      weeksTowardNextEarn,
      totalCompleteWeeks: state.totalCompleteWeeks + input.completeWeeks,
      bankedFreeWeeks,
      nextChargeDateIso: state.nextChargeDateIso,
      earns: [...state.earns, ...newEarns],
      processedEventIds: [...state.processedEventIds, input.eventId],
    },
    duplicate: false,
    newEarns,
  };
}

/**
 * Apply one earn's billing-date shift. Exactly once per earn: replaying the
 * shift for an earn that already shifted changes nothing.
 */
export function applyEarnShift(state, earnId) {
  const earn = state.earns.find((candidate) => candidate.earnId === earnId);
  if (!earn) {
    throw new RangeError(`unknown earnId: ${earnId}`);
  }
  if (earn.shiftApplied) {
    return { state, applied: false, duplicate: true };
  }
  return {
    state: {
      ...state,
      nextChargeDateIso: addDaysIso(state.nextChargeDateIso, earn.freeWeeksGranted * 7),
      earns: state.earns.map((candidate) =>
        candidate.earnId === earnId ? { ...candidate, shiftApplied: true } : candidate,
      ),
    },
    applied: true,
    duplicate: false,
  };
}

/**
 * Advance the next charge date by a whole number of weeks (a billed cycle
 * moving the schedule forward). Idempotent by event id: replaying the same
 * advance never moves the date twice. This is the ordinary billing advance;
 * tenure earns shift the same date through applyEarnShift, so both compose
 * on one schedule instead of two competing dates.
 */
export function advanceChargeDate(state, input) {
  if (typeof input.eventId !== "string" || input.eventId.length === 0) {
    throw new TypeError("eventId must be a non-empty string");
  }
  if (!Number.isInteger(input.weeks) || input.weeks <= 0) {
    throw new RangeError(`weeks must be a positive integer, got ${input.weeks}`);
  }
  if (state.processedEventIds.includes(input.eventId)) {
    return { state, duplicate: true };
  }
  return {
    state: {
      ...state,
      nextChargeDateIso: addDaysIso(state.nextChargeDateIso, input.weeks * 7),
      processedEventIds: [...state.processedEventIds, input.eventId],
    },
    duplicate: false,
  };
}

/**
 * Record weeks and immediately apply every resulting earn's shift.
 * Replaying the whole event is a no-op, so the charge date moves exactly
 * once per earn even under webhook replay / duplicate submission.
 */
export function processTenureEvent(state, config, input) {
  const recorded = recordCompleteWeeks(state, config, input);
  let nextState = recorded.state;
  for (const earn of recorded.newEarns) {
    nextState = applyEarnShift(nextState, earn.earnId).state;
  }
  return {
    state: nextState,
    duplicate: recorded.duplicate,
    newEarns: nextState.earns.filter((earn) =>
      recorded.newEarns.some((created) => created.earnId === earn.earnId),
    ),
  };
}
