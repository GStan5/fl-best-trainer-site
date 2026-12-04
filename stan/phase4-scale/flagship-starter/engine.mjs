// Program session engine: prescribed sessions + logging receipts.
// Pure logic, preview only. Receipts are tracker-compatible (prescribed
// sessions with prescribed sets per slot). Rules: partial never counts
// as full; extra sets never substitute for prescribed work; a session
// cannot bank toward another; recorded values and their first recorded
// date are never rewritten (later logs fill missing fields only and
// keep the original date, so as-of completion can never be erased by
// a later log); reps 0 is logged but never counts toward full (config
// logging.minRepsPerFullSet >= 1), weight 0 is logged and counts;
// every event is idempotent by
// eventId (mutated replay is a no-op); a fill-missing log therefore
// completes a session as of its FIRST recorded log date (backdated
// completion — whether completer eligibility/pricing uses that date
// is a DECISION_QUEUE decision owed before completer pricing);
// future-dated facts do not exist
// as-of an earlier date; unknown is null, never a faked zero rate.
import { isValidIsoDate } from "../../core/dates.mjs";
import {
  clonePlain, frozenConfigSnapshot, instantiateWeek, rejectUnknown,
  requireProgramId, templateCompleteness,
} from "./templates.mjs";

export function createProgramEngine(config, options) {
  // Snapshot both inputs exactly once at entry, before any field is
  // validated or used: strict-clone options (symbol/array-extra
  // properties, e.g. on dayOffsets, are rejected, never silently
  // dropped) and deep-clone/validate/deep-freeze config. Each
  // getter (programId, memberId, dayOffsets, configKind, ...) is
  // read once, so a flipping options getter can never pass the
  // missing-field check as one value and build the engine as
  // another; post-creation mutation has no effect on this engine.
  options = clonePlain(options, "engine options");
  const frozenConfig = frozenConfigSnapshot(config);
  rejectUnknown(options, ["programId", "memberId", "startDateIso", "dayOffsets", "durationMin"], "engine options");
  for (const field of ["programId", "memberId", "startDateIso", "dayOffsets"]) {
    if (!Object.hasOwn(options, field) || options[field] === undefined) {
      throw new RangeError(`engine options: missing field "${field}" rejected`);
    }
  }
  // Allowlist + own-property: an inherited key ("__proto__",
  // "constructor", ...) is unknown program, never a builtin.
  requireProgramId(options.programId);
  const program = Object.hasOwn(frozenConfig.programs, options.programId)
    ? frozenConfig.programs[options.programId] : undefined;
  if (!program) throw new RangeError(`unknown program: ${options.programId}`);
  if (typeof options.memberId !== "string" || options.memberId.length === 0) {
    throw new RangeError("memberId must be a non-empty string");
  }
  if (!isValidIsoDate(options.startDateIso)) {
    throw new RangeError("startDateIso must be a valid YYYY-MM-DD date");
  }
  const completeness = templateCompleteness(frozenConfig, program.id);
  const prescribed = new Map(); // sessionId -> session
  const logs = new Map(); // sessionId -> Map slotId -> Map setIndex -> {reps,weight,dateIso}
  const seenEvents = new Set();
  const receipts = [];

  let nextWeekIndex = 1;
  let lastWeekStartDateIso = null;
  let lastSessionDateIso = null;
  function prescribeWeek(weekIndex, weekStartDateIso) {
    if (weekIndex !== nextWeekIndex) {
      throw new RangeError(`weeks prescribe in order: next week is ${nextWeekIndex}`);
    }
    if (!isValidIsoDate(weekStartDateIso)) {
      throw new RangeError("weekStartDateIso must be a valid YYYY-MM-DD date");
    }
    // Week dates are monotonic and non-overlapping as prescription
    // validity (spacing within a week stays a recommendation, any 3
    // day offsets allowed): a new week starts after every prior
    // session and at least schedule.minWeekStartGapDays after the
    // prior week start, so weeks cannot go backwards, overlap, or
    // compress 6 sessions into a shorter span.
    if (lastWeekStartDateIso !== null) {
      const gapDays = Math.round(
        (Date.parse(`${weekStartDateIso}T00:00:00Z`) -
         Date.parse(`${lastWeekStartDateIso}T00:00:00Z`)) / 86_400_000);
      if (weekStartDateIso <= lastSessionDateIso) {
        throw new RangeError(
          "week start must be after prior week sessions (no backwards/overlapping weeks)");
      }
      if (gapDays < program.schedule.minWeekStartGapDays) {
        throw new RangeError(
          `week start gap ${gapDays}d below minWeekStartGapDays ` +
          `${program.schedule.minWeekStartGapDays} (no 6-in-span compression)`);
      }
    }
    const week = instantiateWeek(frozenConfig, {
      programId: program.id, weekIndex, weekStartDateIso,
      dayOffsets: options.dayOffsets, durationMin: options.durationMin,
    });
    for (const session of week.sessions) {
      if (prescribed.has(session.sessionId)) {
        throw new RangeError(`session already prescribed: ${session.sessionId}`);
      }
      prescribed.set(session.sessionId, session);
    }
    lastWeekStartDateIso = weekStartDateIso;
    lastSessionDateIso = week.sessions
      .map((session) => session.dateIso).sort().at(-1);
    nextWeekIndex += 1;
    return structuredClone(week);
  }

  // Starter prescribes all 18 up front; Flagship prescribes week by
  // week (lifelong — there is no final week to pre-prescribe).
  if (program.id === "starter") {
    for (let week = 1; week <= program.weeks; week += 1) {
      const start = new Date(`${options.startDateIso}T00:00:00Z`);
      start.setUTCDate(start.getUTCDate() + (week - 1) * 7);
      prescribeWeek(week, start.toISOString().slice(0, 10));
    }
  } else {
    prescribeWeek(1, options.startDateIso);
  }

  function sessionStatus(session, asOfDateIso) {
    const slotLogs = logs.get(session.sessionId) ?? new Map();
    let prescribedSets = 0;
    let completeSets = 0;
    let loggedSets = 0;
    let fullOn = null;
    for (const slot of session.slots) {
      prescribedSets += slot.sets ?? 0;
      const setLogs = slotLogs.get(slot.slotId) ?? new Map();
      for (const [setIndex, entry] of setLogs) {
        if (asOfDateIso && entry.dateIso > asOfDateIso) continue;
        loggedSets += 1;
        const isPrescribed = setIndex >= 1 && setIndex <= (slot.sets ?? 0);
        // Full requires reps >= config minimum (>= 1): reps 0 is a
        // logged value but never completes a set. Weight 0 counts.
        if (isPrescribed && entry.reps !== null &&
            entry.reps >= frozenConfig.logging.minRepsPerFullSet &&
            entry.weight !== null) {
          completeSets += 1;
          if (fullOn === null || entry.dateIso > fullOn) fullOn = entry.dateIso;
        }
      }
    }
    const full = prescribedSets > 0 && completeSets >= prescribedSets;
    return {
      sessionId: session.sessionId,
      kind: session.kind,
      weekIndex: session.weekIndex,
      sessionNumber: session.sessionNumber,
      dateIso: session.dateIso,
      prescribedSets,
      loggedSets,
      completeSets,
      status: full ? "full" : loggedSets > 0 ? "partial" : "not-started",
      fullOn: full ? fullOn : null,
    };
  }

  function logSession(event) {
    // Strict clone first: symbol/array-extra properties on the event
    // or its sets list are rejected, never silently dropped.
    event = clonePlain(event, "session log event");
    rejectUnknown(event, ["eventId", "type", "sessionId", "dateIso", "sets"], "session log event");
    if (typeof event.eventId !== "string" || event.eventId.length === 0) {
      throw new RangeError("eventId must be a non-empty string");
    }
    if (seenEvents.has(event.eventId)) {
      return { eventId: event.eventId, type: "session_log", duplicate: true, applied: false };
    }
    if (event.type !== "session_log") throw new RangeError("event type must be session_log");
    if (!completeness.trainable) {
      throw new RangeError(
        `not trainable: content seams open (${completeness.missingSeams.slice(0, 3).map((s) => s.seam).join(", ")}...)`,
      );
    }
    const session = prescribed.get(event.sessionId);
    if (!session) throw new RangeError(`unknown sessionId (not prescribed): ${event.sessionId}`);
    if (!isValidIsoDate(event.dateIso)) throw new RangeError("dateIso must be a valid YYYY-MM-DD date");
    if (event.dateIso < session.dateIso) {
      throw new RangeError("session cannot be logged before its prescribed date (no banking ahead)");
    }
    if (!Array.isArray(event.sets) || event.sets.length === 0 ||
        Reflect.ownKeys(event.sets).length !== event.sets.length + 1) {
      throw new RangeError("sets must be a non-empty list");
    }
    const slotIds = new Set(session.slots.map((s) => s.slotId));
    for (const set of event.sets) {
      rejectUnknown(set, ["slotId", "setIndex", "reps", "weight"], "logged set");
      if (!slotIds.has(set.slotId)) {
        throw new RangeError(`unknown slotId for this session (no substitution): ${set.slotId}`);
      }
      if (!Number.isSafeInteger(set.setIndex) || set.setIndex < 1) {
        throw new RangeError("setIndex must be a positive integer");
      }
      if (set.reps !== null && set.reps !== undefined &&
          (!Number.isSafeInteger(set.reps) || set.reps < 0)) {
        throw new RangeError("logged set reps must be null or an integer >= 0");
      }
      if (set.weight !== null && set.weight !== undefined &&
          (typeof set.weight !== "number" || !Number.isFinite(set.weight) || set.weight < 0)) {
        throw new RangeError("logged set weight must be null or a number >= 0");
      }
      // Normalize -0 to 0 before recording (weight 0 counts as logged).
      if (Object.is(set.weight, -0)) set.weight = 0;
    }
    // All validation passed; only now consume the event id, so a thrown
    // call can be corrected and retried under the same id.
    seenEvents.add(event.eventId);
    if (!logs.has(session.sessionId)) logs.set(session.sessionId, new Map());
    const slotLogs = logs.get(session.sessionId);
    for (const set of event.sets) {
      if (!slotLogs.has(set.slotId)) slotLogs.set(set.slotId, new Map());
      const setLogs = slotLogs.get(set.slotId);
      const existing = setLogs.get(set.setIndex);
      if (!existing) {
        setLogs.set(set.setIndex, {
          reps: set.reps ?? null, weight: set.weight ?? null, dateIso: event.dateIso,
        });
      } else {
        // Fill missing fields only; recorded values AND the first
        // recorded date never move. A later log can neither rewrite
        // a set's date nor erase as-of completion already earned.
        if (existing.reps === null && set.reps != null) existing.reps = set.reps;
        if (existing.weight === null && set.weight != null) existing.weight = set.weight;
      }
    }
    const status = sessionStatus(session, null);
    const receipt = {
      eventId: event.eventId,
      type: "session_log",
      programId: program.id,
      memberId: options.memberId,
      sessionId: session.sessionId,
      dateIso: event.dateIso,
      duplicate: false,
      applied: true,
      prescribedSession: true,
      status: status.status,
      prescribedSets: status.prescribedSets,
      completeSets: status.completeSets,
      loggedSets: status.loggedSets,
    };
    receipts.push(receipt);
    return { ...receipt };
  }

  function evaluate(asOfDateIso) {
    if (!isValidIsoDate(asOfDateIso)) throw new RangeError("asOfDateIso must be a valid YYYY-MM-DD date");
    const sessions = [...prescribed.values()]
      .sort((a, b) => a.dateIso.localeCompare(b.dateIso) || a.sessionId.localeCompare(b.sessionId))
      .map((s) => sessionStatus(s, asOfDateIso));
    const due = sessions.filter((s) => s.dateIso <= asOfDateIso);
    const fullSessions = sessions.filter((s) => s.status === "full");
    const partialSessions = sessions.filter((s) => s.status === "partial");
    const result = {
      programId: program.id,
      memberId: options.memberId,
      asOfDateIso,
      trainable: completeness.trainable,
      prescribedSessions: sessions.length,
      dueSessions: due.length,
      fullSessions: fullSessions.length,
      partialSessions: partialSessions.length,
      // Unknown rate stays null at zero denominator, never faked zero.
      fullRateOfDue: due.length === 0 ? null : fullSessions.filter((s) => s.dateIso <= asOfDateIso).length / due.length,
      sessions,
    };
    if (program.id === "starter") {
      const required = program.completion.requiredFullSessions;
      const completed = fullSessions.length >= required;
      const ordered = [...fullSessions].sort((a, b) =>
        a.fullOn.localeCompare(b.fullOn) || a.sessionNumber - b.sessionNumber);
      result.completion = {
        requiredFullSessions: required,
        fullSessions: fullSessions.length,
        completed,
        completedOn: completed ? ordered[required - 1].fullOn : null,
        // Receipt only: completer eligibility/price stay gated open.
        completer: {
          status: program.completer.status,
          eligible: null,
          priceMinor: null,
        },
      };
    }
    return result;
  }

  // Tracker-compatible prescription shape: prescribed sessions with
  // prescribed sets per slot (exerciseId is the content id seam).
  function trackerPrescription() {
    return [...prescribed.values()]
      .sort((a, b) => a.dateIso.localeCompare(b.dateIso))
      .map((session) => ({
        sessionId: session.sessionId,
        dateIso: session.dateIso,
        exercises: session.slots.map((slot) => ({
          exerciseId: slot.contentId,
          slotId: slot.slotId,
          prescribedSets: slot.sets,
        })),
      }));
  }

  return {
    programId: program.id,
    memberId: options.memberId,
    completeness: structuredClone(completeness),
    prescribeWeek,
    logSession,
    evaluate,
    trackerPrescription,
    prescribedSessions: () => [...prescribed.values()]
      .sort((a, b) => a.dateIso.localeCompare(b.dateIso))
      .map((s) => structuredClone(s)),
    receipts: () => receipts.map((r) => ({ ...r })),
  };
}
