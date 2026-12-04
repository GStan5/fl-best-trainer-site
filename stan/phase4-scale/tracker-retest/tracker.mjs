// Tracker core: baseline recording, week prescriptions, session/set
// logging, weigh-ins, and complete-week determination.
//
// Pure logic only: no database, network, or site imports, no clock. Dates
// are caller-asserted ISO dates; a real adapter owns persistence, identity,
// and any anti-backdating policy. State is plain JSON-shaped data and every
// mutating function returns a new state (inputs are never mutated).
//
// Idempotency: every mutating call carries a globally unique eventId.
// Replaying an eventId — same payload, mutated payload, or reused across
// methods — is a no-op returning { duplicate: true }. A call that throws
// consumes nothing: its eventId stays usable.
//
// History discipline: a recorded baseline, a fully recorded set value, and
// a prescription that already has logs are never rewritten by a later
// event. An incomplete set (missing reps or weight) can be completed by
// filling the missing field only. Correction mechanics beyond that are
// OPEN and deliberately not invented here.

import { requireValidTrackerConfig } from "./config.mjs";

// ---------- shared validation helpers ----------

export function requireIsoDate(value, field) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TypeError(`${field} must be an ISO date (YYYY-MM-DD), got ${value}`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new TypeError(`${field} must be a real calendar date, got ${value}`);
  }
  return value;
}

export function addDaysIso(dateIso, days) {
  requireIsoDate(dateIso, "dateIso");
  if (!Number.isSafeInteger(days)) {
    throw new RangeError(`days must be a safe integer, got ${days}`);
  }
  const parsed = new Date(`${dateIso}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  if (Number.isNaN(parsed.getTime())) {
    throw new RangeError(`date arithmetic out of range: ${dateIso} + ${days} days`);
  }
  return parsed.toISOString().slice(0, 10);
}

export function diffDaysIso(fromIso, toIso) {
  requireIsoDate(fromIso, "fromIso");
  requireIsoDate(toIso, "toIso");
  const ms =
    new Date(`${toIso}T00:00:00Z`).getTime() -
    new Date(`${fromIso}T00:00:00Z`).getTime();
  return Math.round(ms / 86400000);
}

function requireNonEmptyString(value, field) {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value;
}

function requirePositiveSafeInt(value, field) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${field} must be a positive safe integer, got ${value}`);
  }
  return value;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Duplicate gate, checked before payload validation (beyond the eventId
 * itself) so a mutated replay can neither throw nor flip an outcome.
 * Returns true when the event was already processed.
 */
function isDuplicate(state, input) {
  requireNonEmptyString(input && input.eventId, "eventId");
  return state.processedEventIds.includes(input.eventId);
}

function withEvent(state, eventId, patch) {
  return {
    ...clone(state),
    ...patch,
    processedEventIds: [...state.processedEventIds, eventId],
  };
}

// ---------- state ----------

export function createTrackerState(input) {
  requireNonEmptyString(input && input.memberId, "memberId");
  requireIsoDate(input && input.startDateIso, "startDateIso");
  return {
    memberId: input.memberId,
    startDateIso: input.startDateIso,
    baseline: null,
    retests: [],
    prescriptions: [], // [{ weekIndex, sessions: [{ sessionId, exercises }] }]
    sessionLogs: [], // [{ sessionId, weekIndex, firstLoggedOn, sets: [...] }]
    weighIns: [], // [{ eventId, weighedOn, weekIndex, weight }]
    processedEventIds: [],
  };
}

export function weekWindow(state, config, weekIndex) {
  requireValidTrackerConfig(config);
  requirePositiveSafeInt(weekIndex, "weekIndex");
  const startIso = addDaysIso(state.startDateIso, (weekIndex - 1) * config.weekDays);
  return {
    weekIndex,
    startIso,
    endIso: addDaysIso(startIso, config.weekDays - 1),
  };
}

export function weekIndexForDate(state, config, dateIso) {
  requireValidTrackerConfig(config);
  requireIsoDate(dateIso, "dateIso");
  const offset = diffDaysIso(state.startDateIso, dateIso);
  if (offset < 0) return null;
  return Math.floor(offset / config.weekDays) + 1;
}

// ---------- ability measurements (baseline / retest values) ----------

/**
 * Validate a measurement values object against the config abilities.
 * With requireAll, every ability must be present (baseline). Without it a
 * subset is allowed (partial retest), but at least one value is required.
 * Unknown abilities and out-of-range / non-finite values are rejected.
 */
export function validateAbilityValues(config, values, { requireAll }) {
  if (values === null || typeof values !== "object" || Array.isArray(values)) {
    throw new TypeError("values must be an object keyed by ability id");
  }
  const known = new Map(config.abilities.map((a) => [a.id, a]));
  const present = Object.keys(values);
  for (const id of present) {
    if (!known.has(id)) {
      throw new RangeError(`unknown ability id: ${id}`);
    }
    const value = values[id];
    const ability = known.get(id);
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new RangeError(`values.${id} must be a finite number, got ${value}`);
    }
    if (value < ability.minValue) {
      throw new RangeError(
        `values.${id} must be >= ${ability.minValue}, got ${value}`,
      );
    }
    if (ability.maxValue !== null && ability.maxValue !== undefined && value > ability.maxValue) {
      throw new RangeError(
        `values.${id} must be <= ${ability.maxValue}, got ${value}`,
      );
    }
  }
  if (requireAll) {
    const missing = config.abilities.map((a) => a.id).filter((id) => !(id in values));
    if (missing.length > 0) {
      throw new RangeError(
        `values must record every ability; missing: ${missing.join(", ")}`,
      );
    }
  } else if (present.length === 0) {
    throw new RangeError("values must record at least one ability");
  }
  return clone(values);
}

function requireProtocol(config, input) {
  const protocolId =
    input.protocolId === undefined ? config.testProtocolId : input.protocolId;
  if (protocolId !== config.testProtocolId) {
    throw new RangeError(
      `protocolId must be ${config.testProtocolId} (same test both times), got ${protocolId}`,
    );
  }
  return protocolId;
}

/**
 * Record the baseline. Exactly once: a second distinct baseline event is
 * rejected rather than rewriting the starting point every later comparison
 * depends on. Replaying the original eventId is a duplicate no-op.
 */
export function recordBaseline(state, config, input) {
  requireValidTrackerConfig(config);
  if (isDuplicate(state, input)) return { state, duplicate: true };
  requireIsoDate(input.recordedOn, "recordedOn");
  if (diffDaysIso(state.startDateIso, input.recordedOn) < 0) {
    throw new RangeError("baseline recordedOn must not precede the tracker start date");
  }
  if (state.baseline !== null) {
    throw new RangeError("baseline already recorded; it is never rewritten");
  }
  if (state.sessionLogs.length > 0) {
    throw new RangeError(
      "baseline must be recorded before training starts; sets are already logged",
    );
  }
  const protocolId = requireProtocol(config, input);
  const values = validateAbilityValues(config, input.values, { requireAll: true });
  const baseline = {
    eventId: input.eventId,
    recordedOn: input.recordedOn,
    protocolId,
    values,
  };
  return {
    state: withEvent(state, input.eventId, { baseline }),
    duplicate: false,
    baseline: clone(baseline),
  };
}

/**
 * Record a retest measurement. Requires a baseline, a date after the
 * baseline, the same protocol, and a fresh retestId — a duplicate retestId
 * under a new event is rejected so an outcome can never be flipped by
 * re-recording. Partial values are allowed; the comparison layer decides
 * what a partial retest can and cannot prove.
 */
export function recordRetest(state, config, input) {
  requireValidTrackerConfig(config);
  if (isDuplicate(state, input)) return { state, duplicate: true };
  requireNonEmptyString(input.retestId, "retestId");
  requireIsoDate(input.recordedOn, "recordedOn");
  if (state.baseline === null) {
    throw new RangeError("a retest requires a recorded baseline first");
  }
  if (diffDaysIso(state.baseline.recordedOn, input.recordedOn) <= 0) {
    throw new RangeError("retest recordedOn must fall after the baseline date");
  }
  if (state.retests.some((r) => r.retestId === input.retestId)) {
    throw new RangeError(`retestId already recorded: ${input.retestId}`);
  }
  const protocolId = requireProtocol(config, input);
  const values = validateAbilityValues(config, input.values, { requireAll: false });
  const retest = {
    eventId: input.eventId,
    retestId: input.retestId,
    recordedOn: input.recordedOn,
    protocolId,
    values,
  };
  return {
    state: withEvent(state, input.eventId, {
      retests: [...state.retests, retest],
    }),
    duplicate: false,
    retest: clone(retest),
  };
}

// ---------- prescriptions ----------

function validatePrescriptionSessions(sessions) {
  if (!Array.isArray(sessions) || sessions.length === 0) {
    throw new RangeError(
      "sessions must be a non-empty list (a week with no prescribed workout can never be complete)",
    );
  }
  const sessionIds = new Set();
  return sessions.map((session) => {
    requireNonEmptyString(session && session.sessionId, "sessionId");
    if (sessionIds.has(session.sessionId)) {
      throw new RangeError(`duplicate sessionId in prescription: ${session.sessionId}`);
    }
    sessionIds.add(session.sessionId);
    if (!Array.isArray(session.exercises) || session.exercises.length === 0) {
      throw new RangeError(
        `session ${session.sessionId}: exercises must be a non-empty list`,
      );
    }
    const exerciseIds = new Set();
    const exercises = session.exercises.map((exercise) => {
      requireNonEmptyString(exercise && exercise.exerciseId, "exerciseId");
      if (exerciseIds.has(exercise.exerciseId)) {
        throw new RangeError(
          `session ${session.sessionId}: duplicate exerciseId ${exercise.exerciseId}`,
        );
      }
      exerciseIds.add(exercise.exerciseId);
      requirePositiveSafeInt(
        exercise.prescribedSets,
        `session ${session.sessionId} exercise ${exercise.exerciseId} prescribedSets`,
      );
      return {
        exerciseId: exercise.exerciseId,
        prescribedSets: exercise.prescribedSets,
      };
    });
    return { sessionId: session.sessionId, exercises };
  });
}

/**
 * Prescribe one week's workouts. Session ids are globally unique across
 * weeks. A week may be re-prescribed only before any set is logged against
 * it; once logging starts the prescription is locked, so the complete-week
 * bar can never be lowered (or raised) after the fact.
 */
export function prescribeWeek(state, config, input) {
  requireValidTrackerConfig(config);
  if (isDuplicate(state, input)) return { state, duplicate: true };
  requirePositiveSafeInt(input.weekIndex, "weekIndex");
  weekWindow(state, config, input.weekIndex); // rejects out-of-range weeks
  const sessions = validatePrescriptionSessions(input.sessions);
  const otherWeeks = state.prescriptions.filter(
    (p) => p.weekIndex !== input.weekIndex,
  );
  const takenIds = new Set(
    otherWeeks.flatMap((p) => p.sessions.map((s) => s.sessionId)),
  );
  for (const session of sessions) {
    if (takenIds.has(session.sessionId)) {
      throw new RangeError(
        `sessionId already prescribed in another week: ${session.sessionId}`,
      );
    }
  }
  const existing = state.prescriptions.find((p) => p.weekIndex === input.weekIndex);
  if (existing) {
    const loggedIds = new Set(state.sessionLogs.map((l) => l.sessionId));
    if (existing.sessions.some((s) => loggedIds.has(s.sessionId))) {
      throw new RangeError(
        `week ${input.weekIndex} prescription is locked: logging has started`,
      );
    }
  }
  const prescriptions = [
    ...otherWeeks,
    { weekIndex: input.weekIndex, sessions },
  ].sort((a, b) => a.weekIndex - b.weekIndex);
  return {
    state: withEvent(state, input.eventId, { prescriptions }),
    duplicate: false,
    weekIndex: input.weekIndex,
  };
}

function findPrescribedSession(state, sessionId) {
  for (const prescription of state.prescriptions) {
    const session = prescription.sessions.find((s) => s.sessionId === sessionId);
    if (session) return { weekIndex: prescription.weekIndex, session };
  }
  return null;
}

// ---------- session / set logging ----------

function validateSetField(value, field, { integer }) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RangeError(`${field} must be a finite number or null, got ${value}`);
  }
  if (integer && !Number.isSafeInteger(value)) {
    throw new RangeError(`${field} must be a safe integer, got ${value}`);
  }
  return value;
}

/**
 * Log one set of a prescribed session. reps and/or weight may be null
 * (logged partially — the set then does not count toward a fully logged
 * session until completed), but not both. Weight 0 is a real logged value
 * (bodyweight work), distinct from missing. Extra exercises and extra sets
 * beyond the prescription are recorded as the member's raw log; they never
 * substitute for a prescribed exercise/set. The set date must fall inside
 * the prescribed week; the session counts on the day it started.
 */
export function logSet(state, config, input) {
  requireValidTrackerConfig(config);
  if (isDuplicate(state, input)) return { state, duplicate: true };
  requireNonEmptyString(input.sessionId, "sessionId");
  requireNonEmptyString(input.exerciseId, "exerciseId");
  requirePositiveSafeInt(input.setNumber, "setNumber");
  requireIsoDate(input.loggedOn, "loggedOn");
  const reps = validateSetField(input.reps, "reps", { integer: true });
  const weight = validateSetField(input.weight, "weight", { integer: false });
  if (reps !== null && reps <= 0) {
    throw new RangeError(`reps must be positive when recorded, got ${reps}`);
  }
  if (weight !== null && weight < 0) {
    throw new RangeError(`weight must be >= 0 when recorded, got ${weight}`);
  }
  if (reps === null && weight === null) {
    throw new RangeError("a logged set must record reps, weight, or both");
  }
  const found = findPrescribedSession(state, input.sessionId);
  if (!found) {
    throw new RangeError(`unknown sessionId (not prescribed): ${input.sessionId}`);
  }
  const window = weekWindow(state, config, found.weekIndex);
  if (input.loggedOn < window.startIso || input.loggedOn > window.endIso) {
    throw new RangeError(
      `loggedOn ${input.loggedOn} falls outside week ${found.weekIndex} (${window.startIso}..${window.endIso})`,
    );
  }
  const prescribedExercise = found.session.exercises.find(
    (e) => e.exerciseId === input.exerciseId,
  );
  const existingLog = state.sessionLogs.find((l) => l.sessionId === input.sessionId);
  if (
    existingLog &&
    existingLog.sets.some(
      (s) => s.exerciseId === input.exerciseId && s.setNumber === input.setNumber,
    )
  ) {
    throw new RangeError(
      `set already logged: ${input.sessionId} ${input.exerciseId} set ${input.setNumber} (complete it instead of re-logging)`,
    );
  }
  const set = {
    eventId: input.eventId,
    exerciseId: input.exerciseId,
    setNumber: input.setNumber,
    reps,
    weight,
    loggedOn: input.loggedOn,
    prescribed: Boolean(prescribedExercise),
  };
  const sessionLogs = existingLog
    ? state.sessionLogs.map((log) =>
        log.sessionId === input.sessionId
          ? {
              ...clone(log),
              // The session counts on the day it started: the earliest
              // set date, even when sets are logged out of order.
              firstLoggedOn:
                input.loggedOn < log.firstLoggedOn
                  ? input.loggedOn
                  : log.firstLoggedOn,
              sets: [...log.sets, set],
            }
          : clone(log),
      )
    : [
        ...clone(state.sessionLogs),
        {
          sessionId: input.sessionId,
          weekIndex: found.weekIndex,
          firstLoggedOn: input.loggedOn,
          sets: [set],
        },
      ];
  return {
    state: withEvent(state, input.eventId, { sessionLogs }),
    duplicate: false,
    set: clone(set),
  };
}

/**
 * Complete a partially logged set by filling its missing reps and/or
 * weight. Fields already recorded can never be changed here (a conflicting
 * value is rejected); correction mechanics are OPEN, not invented.
 */
export function completeSet(state, config, input) {
  requireValidTrackerConfig(config);
  if (isDuplicate(state, input)) return { state, duplicate: true };
  requireNonEmptyString(input.sessionId, "sessionId");
  requireNonEmptyString(input.exerciseId, "exerciseId");
  requirePositiveSafeInt(input.setNumber, "setNumber");
  const log = state.sessionLogs.find((l) => l.sessionId === input.sessionId);
  const set =
    log &&
    log.sets.find(
      (s) => s.exerciseId === input.exerciseId && s.setNumber === input.setNumber,
    );
  if (!set) {
    throw new RangeError(
      `no logged set to complete: ${input.sessionId} ${input.exerciseId} set ${input.setNumber}`,
    );
  }
  const reps = validateSetField(input.reps, "reps", { integer: true });
  const weight = validateSetField(input.weight, "weight", { integer: false });
  if (reps !== null && reps <= 0) {
    throw new RangeError(`reps must be positive when recorded, got ${reps}`);
  }
  if (weight !== null && weight < 0) {
    throw new RangeError(`weight must be >= 0 when recorded, got ${weight}`);
  }
  if (set.reps !== null && reps !== null && reps !== set.reps) {
    throw new RangeError("recorded reps are never rewritten by completeSet");
  }
  if (set.weight !== null && weight !== null && weight !== set.weight) {
    throw new RangeError("recorded weight is never rewritten by completeSet");
  }
  const nextReps = set.reps !== null ? set.reps : reps;
  const nextWeight = set.weight !== null ? set.weight : weight;
  if (nextReps === set.reps && nextWeight === set.weight) {
    throw new RangeError("completeSet must fill at least one missing field");
  }
  const sessionLogs = state.sessionLogs.map((candidate) =>
    candidate.sessionId !== input.sessionId
      ? clone(candidate)
      : {
          ...clone(candidate),
          sets: candidate.sets.map((s) =>
            s.exerciseId === input.exerciseId && s.setNumber === input.setNumber
              ? { ...clone(s), reps: nextReps, weight: nextWeight }
              : clone(s),
          ),
        },
  );
  return {
    state: withEvent(state, input.eventId, { sessionLogs }),
    duplicate: false,
  };
}

// ---------- weigh-ins ----------

/**
 * Record a weigh-in. Its week is derived from the tracker start date; a
 * weigh-in before the start date is rejected. Multiple weigh-ins in a week
 * are recorded; the complete-week rule needs the configured count.
 */
export function recordWeighIn(state, config, input) {
  requireValidTrackerConfig(config);
  if (isDuplicate(state, input)) return { state, duplicate: true };
  requireIsoDate(input.weighedOn, "weighedOn");
  if (
    typeof input.weight !== "number" ||
    !Number.isFinite(input.weight) ||
    input.weight <= 0
  ) {
    throw new RangeError(`weight must be a positive finite number, got ${input.weight}`);
  }
  const weekIndex = weekIndexForDate(state, config, input.weighedOn);
  if (weekIndex === null) {
    throw new RangeError("weighedOn must not precede the tracker start date");
  }
  const weighIn = {
    eventId: input.eventId,
    weighedOn: input.weighedOn,
    weekIndex,
    weight: input.weight,
  };
  return {
    state: withEvent(state, input.eventId, {
      weighIns: [...state.weighIns, weighIn],
    }),
    duplicate: false,
    weighIn: clone(weighIn),
  };
}

// ---------- complete-week determination ----------

/**
 * A session is fully logged when every prescribed exercise has at least its
 * prescribed number of sets each carrying both reps and weight. Extra
 * exercises/sets never substitute for a missing prescribed set.
 */
export function evaluateSession(state, config, sessionId) {
  requireValidTrackerConfig(config);
  requireNonEmptyString(sessionId, "sessionId");
  const found = findPrescribedSession(state, sessionId);
  if (!found) {
    throw new RangeError(`unknown sessionId (not prescribed): ${sessionId}`);
  }
  const log = state.sessionLogs.find((l) => l.sessionId === sessionId);
  const exercises = found.session.exercises.map((exercise) => {
    const sets = log
      ? log.sets.filter((s) => s.exerciseId === exercise.exerciseId)
      : [];
    const fullyLoggedSets = sets.filter(
      (s) => s.reps !== null && s.weight !== null,
    ).length;
    return {
      exerciseId: exercise.exerciseId,
      prescribedSets: exercise.prescribedSets,
      loggedSets: sets.length,
      fullyLoggedSets,
      complete: fullyLoggedSets >= exercise.prescribedSets,
    };
  });
  return {
    sessionId,
    weekIndex: found.weekIndex,
    started: Boolean(log),
    firstLoggedOn: log ? log.firstLoggedOn : null,
    exercises,
    fullyLogged: exercises.every((e) => e.complete),
  };
}

/**
 * Complete-week determination for one week: a prescription exists, every
 * prescribed session is fully logged, and the configured weigh-in count is
 * met inside the week window. No prescription is never vacuously complete.
 */
export function evaluateWeek(state, config, weekIndex) {
  requireValidTrackerConfig(config);
  const window = weekWindow(state, config, weekIndex);
  const prescription = state.prescriptions.find((p) => p.weekIndex === weekIndex);
  const weighIns = state.weighIns.filter((w) => w.weekIndex === weekIndex).length;
  if (!prescription) {
    return {
      ...window,
      prescribedSessions: 0,
      fullyLoggedSessions: 0,
      missingSessionIds: [],
      partialSessionIds: [],
      weighIns,
      weighInsRequired: config.weighInsRequiredPerWeek,
      complete: false,
      reasons: ["no_prescription"],
    };
  }
  const sessions = prescription.sessions.map((session) =>
    evaluateSession(state, config, session.sessionId),
  );
  const missingSessionIds = sessions
    .filter((s) => !s.started)
    .map((s) => s.sessionId);
  const partialSessionIds = sessions
    .filter((s) => s.started && !s.fullyLogged)
    .map((s) => s.sessionId);
  const reasons = [];
  if (missingSessionIds.length > 0) reasons.push("sessions_not_logged");
  if (partialSessionIds.length > 0) reasons.push("sessions_partially_logged");
  if (weighIns < config.weighInsRequiredPerWeek) reasons.push("weigh_in_missing");
  return {
    ...window,
    prescribedSessions: sessions.length,
    fullyLoggedSessions: sessions.filter((s) => s.fullyLogged).length,
    missingSessionIds,
    partialSessionIds,
    weighIns,
    weighInsRequired: config.weighInsRequiredPerWeek,
    complete: reasons.length === 0,
    reasons,
  };
}

/**
 * Evaluate every prescribed week (optionally through a week index) and
 * count complete weeks. The count is cumulative — complete weeks bank;
 * an incomplete week never subtracts.
 */
export function evaluateWeeks(state, config, options = {}) {
  requireValidTrackerConfig(config);
  const throughWeekIndex = options.throughWeekIndex;
  if (throughWeekIndex !== undefined) {
    requirePositiveSafeInt(throughWeekIndex, "throughWeekIndex");
  }
  const weekIndexes = state.prescriptions
    .map((p) => p.weekIndex)
    .filter((w) => throughWeekIndex === undefined || w <= throughWeekIndex)
    .sort((a, b) => a - b);
  const weeks = weekIndexes.map((w) => evaluateWeek(state, config, w));
  const completeWeekIndexes = weeks.filter((w) => w.complete).map((w) => w.weekIndex);
  return {
    weeks,
    completeWeeks: completeWeekIndexes.length,
    completeWeekIndexes,
  };
}
