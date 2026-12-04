// Trial state machine, pure logic. No clock: every transition takes an ISO
// date from the caller. No database or site imports.
//
// Invariants encoded:
// - Sequence: guide -> eager-buyer window -> trial if no buy. A trial on
//   the guide path cannot be created before the window closes without a
//   buy. A direct entry is representable but flagged as the open decision
//   it is, never silently treated as decided.
// - Access is the real program for exactly the trial length, then it ends.
//   Day 1 is the start date; access runs through the last trial day;
//   expiry is the following day. Retest Day 42 is anchored to trial start
//   and survives conversion and expiry (baseline carryover, no restart).
// - Proof taps are not the membership tracker: session done/not-done plus
//   one weekly felt check only. Tracker fields (sets/reps/weights) are
//   rejected, page-opened is not a proof type, and proof taps credit no
//   complete weeks toward tenure or the membership guarantee work bar.
// - Conversion (early, at expiry, or post-expiry) preserves baseline,
//   schedule, proof history, and retest date, and stops all selling.
// - Every mutating call takes an eventId; replays are no-ops. A call that
//   throws consumes nothing (transitions are pure).

import { requireValidTrialConfig } from "./config.mjs";
import { assessBaseline } from "./prove-it.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;

export function addDaysIso(dateIso, days) {
  const ms = parseDateIso(dateIso) + days * DAY_MS;
  return new Date(ms).toISOString().slice(0, 10);
}

export function parseDateIso(dateIso) {
  if (typeof dateIso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    throw new TypeError(`date must be YYYY-MM-DD, got ${dateIso}`);
  }
  const ms = Date.parse(`${dateIso}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== dateIso) {
    throw new RangeError(`date is not a real calendar date: ${dateIso}`);
  }
  return ms;
}

function requireId(value, field) {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
}

function clone(state) {
  return structuredClone(state);
}

function withEvent(state, eventId, apply) {
  requireId(eventId, "eventId");
  if (state.processedEventIds.includes(eventId)) {
    return { state, duplicate: true };
  }
  const next = clone(state);
  const result = apply(next) ?? {};
  next.processedEventIds.push(eventId);
  return { state: next, duplicate: false, ...result };
}

export function trialDays(config) {
  return config.trialWeeks * 7;
}

export function createTrial(config, input) {
  requireValidTrialConfig(config);
  const { trialId, entryPath, eagerWindowOutcome = null } = input ?? {};
  requireId(trialId, "trialId");
  if (entryPath === "guide-eager-window") {
    if (eagerWindowOutcome !== "closed-no-buy") {
      throw new RangeError(
        "guide-path trial requires the eager-buyer window to have closed without a buy",
      );
    }
  } else if (entryPath !== "direct") {
    throw new RangeError(`unknown entryPath ${entryPath}`);
  }
  return {
    profileId: config.profileId,
    trialId,
    status: "offered",
    entryPath,
    // Direct stranger-to-trial entry remains proposed/open; flagged, not
    // silently decided.
    entryPathDecisionOpen: entryPath === "direct",
    startDateIso: null,
    expiryDateIso: null,
    retestDateIso: null,
    baseline: null,
    reportedIssues: [],
    equipmentFitRecorded: false,
    proofEvents: [],
    feltChecks: [],
    dismissals: [],
    momentEvents: [],
    conversion: null,
    processedEventIds: [],
  };
}

export function startTrial(state, config, input) {
  requireValidTrialConfig(config);
  const { eventId, startDateIso, screeningAcknowledged } = input ?? {};
  return withEvent(state, eventId, (next) => {
    if (next.status !== "offered") {
      throw new RangeError(`cannot start a trial in status ${next.status}`);
    }
    parseDateIso(startDateIso);
    if (screeningAcknowledged !== true) {
      throw new RangeError(
        "trial onboarding requires the screening/disclaimer step before the first workout",
      );
    }
    next.status = "baseline-pending";
    next.startDateIso = startDateIso;
    // Access through the last trial day; expiry is the day after.
    next.expiryDateIso = addDaysIso(startDateIso, trialDays(config));
    next.retestDateIso = addDaysIso(startDateIso, config.retestDay - 1);
  });
}

export function recordBaseline(state, config, input) {
  requireValidTrialConfig(config);
  const { eventId, scores, reportedIssues = [], problemRegistry } = input ?? {};
  return withEvent(state, eventId, (next) => {
    if (next.status !== "baseline-pending") {
      throw new RangeError(
        `baseline can only be recorded once, before training (status ${next.status})`,
      );
    }
    const assessment = assessBaseline(config, {
      scores,
      reportedIssues,
      problemRegistry,
    });
    next.baseline = { scores: { ...scores }, assessment };
    next.reportedIssues = [...new Set(reportedIssues)];
    next.status = "active";
    return { assessment };
  });
}

export function trialDayOn(state, dateIso) {
  if (!state.startDateIso) return null;
  const diff = Math.round(
    (parseDateIso(dateIso) - parseDateIso(state.startDateIso)) / DAY_MS,
  );
  return diff + 1;
}

export function scheduledSessions(config, state) {
  requireValidTrialConfig(config);
  if (!state.startDateIso) return [];
  const sessions = [];
  let n = 0;
  for (let week = 1; week <= config.trialWeeks; week += 1) {
    for (const offset of config.sessionDayOffsets) {
      n += 1;
      const day = (week - 1) * 7 + offset + 1;
      sessions.push({
        sessionId: `s${n}`,
        week,
        day,
        dateIso: addDaysIso(state.startDateIso, day - 1),
      });
    }
  }
  return sessions;
}

export function accessOn(state, config, dateIso) {
  const day = trialDayOn(state, dateIso);
  if (day === null) return { hasAccess: false, reason: "not-started", day };
  if (state.conversion) {
    // Ownership/membership access replaces trial access immediately; the
    // member loses no remaining days and repeats no sessions.
    return { hasAccess: true, reason: "converted", day };
  }
  if (day < 1) return { hasAccess: false, reason: "before-start", day };
  if (day <= trialDays(config) && state.status === "active") {
    return { hasAccess: true, reason: "trial", day };
  }
  if (day > trialDays(config)) {
    return { hasAccess: false, reason: "expired", day };
  }
  if (state.status === "baseline-pending") {
    return { hasAccess: false, reason: "baseline-pending", day };
  }
  return { hasAccess: false, reason: "expired", day };
}

const TRACKER_FIELDS = [
  "sets",
  "reps",
  "weight",
  "weights",
  "exercises",
  "analytics",
  "prescribedVsActual",
];

export function recordProofTap(state, config, input) {
  requireValidTrialConfig(config);
  const { eventId, sessionId, dateIso, ...rest } = input ?? {};
  for (const field of TRACKER_FIELDS) {
    if (field in rest) {
      throw new RangeError(
        `proof taps are not the membership tracker: ${field} is not accepted`,
      );
    }
  }
  return withEvent(state, eventId, (next) => {
    if (next.status !== "active") {
      throw new RangeError(
        `proof taps exist only during an active trial (status ${next.status})`,
      );
    }
    const session = scheduledSessions(config, next).find(
      (s) => s.sessionId === sessionId,
    );
    if (!session) throw new RangeError(`unknown session ${sessionId}`);
    parseDateIso(dateIso);
    if (dateIso < session.dateIso) {
      throw new RangeError("a future scheduled session cannot be marked done");
    }
    if (trialDayOn(next, dateIso) > trialDays(config)) {
      throw new RangeError("proof taps end with the trial");
    }
    if (next.proofEvents.some((e) => e.sessionId === sessionId)) {
      // Same session tapped again under a fresh event id: still one proof.
      return { alreadyRecorded: true };
    }
    next.proofEvents.push({ sessionId, week: session.week, dateIso });
    return { alreadyRecorded: false };
  });
}

export function recordFeltCheck(state, config, input) {
  requireValidTrialConfig(config);
  const { eventId, week, answers, dateIso } = input ?? {};
  return withEvent(state, eventId, (next) => {
    if (next.status !== "active") {
      throw new RangeError(
        `felt checks exist only during an active trial (status ${next.status})`,
      );
    }
    if (!Number.isSafeInteger(week) || week < 1 || week > config.trialWeeks) {
      throw new RangeError(`week must be 1..${config.trialWeeks}`);
    }
    parseDateIso(dateIso);
    const day = trialDayOn(next, dateIso);
    if (day < (week - 1) * 7 + 1 || day > trialDays(config)) {
      throw new RangeError("felt check date is outside its trial week window");
    }
    if (answers === null || typeof answers !== "object" || Array.isArray(answers)) {
      throw new TypeError("answers must be an object of ability choices");
    }
    const entries = Object.entries(answers);
    if (entries.length === 0) {
      throw new RangeError("a felt check needs at least one answer");
    }
    for (const [abilityId, choice] of entries) {
      if (!config.abilities.some((a) => a.id === abilityId)) {
        throw new RangeError(`unknown ability ${abilityId}`);
      }
      if (!config.feltChoices.includes(choice)) {
        throw new RangeError(
          `felt choice must be one of ${config.feltChoices.join("/")}, got ${choice}`,
        );
      }
    }
    if (next.feltChecks.some((c) => c.week === week)) {
      return { alreadyRecorded: true };
    }
    next.feltChecks.push({ week, answers: { ...answers }, dateIso });
    return { alreadyRecorded: false };
  });
}

export function dismissValueItem(state, config, input) {
  requireValidTrialConfig(config);
  const { eventId, valueItemId, dateIso } = input ?? {};
  requireId(valueItemId, "valueItemId");
  return withEvent(state, eventId, (next) => {
    parseDateIso(dateIso);
    next.dismissals.push({ valueItemId, dateIso });
  });
}

export function recordMomentEvent(state, config, input) {
  requireValidTrialConfig(config);
  const { eventId, momentId, valueItemId = null, problemId = null, dateIso, action } =
    input ?? {};
  requireId(momentId, "momentId");
  if (!["view", "dismiss", "click"].includes(action)) {
    throw new RangeError(`unknown moment action ${action}`);
  }
  return withEvent(state, eventId, (next) => {
    parseDateIso(dateIso);
    next.momentEvents.push({ momentId, valueItemId, problemId, dateIso, action });
  });
}

export function proofSummary(state, config, dateIso) {
  requireValidTrialConfig(config);
  const sessions = scheduledSessions(config, state);
  const day = trialDayOn(state, dateIso);
  const scheduledSoFar =
    day === null ? 0 : sessions.filter((s) => s.day <= Math.min(day, trialDays(config))).length;
  return {
    sessionsDone: state.proofEvents.length,
    sessionsScheduledSoFar: scheduledSoFar,
    sessionsTotal: sessions.length,
    feltChecks: structuredClone(state.feltChecks),
    // Proof taps never credit complete weeks and are not tracker evidence.
    completeWeeksCredited: false,
    trackerEquivalent: false,
  };
}

export function nextSession(config, state, dateIso) {
  const done = new Set(state.proofEvents.map((e) => e.sessionId));
  return (
    scheduledSessions(config, state).find(
      (s) => !done.has(s.sessionId) && s.dateIso >= dateIso,
    ) ?? null
  );
}

const CONVERSION_KINDS = ["package", "program-only", "membership", "starter"];

export function convertTrial(state, config, input) {
  requireValidTrialConfig(config);
  const { eventId, kind, dateIso } = input ?? {};
  return withEvent(state, eventId, (next) => {
    if (!CONVERSION_KINDS.includes(kind)) {
      throw new RangeError(`unknown conversion kind ${kind}`);
    }
    if (next.conversion) {
      throw new RangeError("trial already converted; selling has stopped");
    }
    if (next.status !== "active" && next.status !== "expired") {
      throw new RangeError(`cannot convert from status ${next.status}`);
    }
    parseDateIso(dateIso);
    const day = trialDayOn(next, dateIso);
    if (day === null || day < 1) {
      throw new RangeError("conversion date is before trial start");
    }
    if (day > trialDays(config) + config.postExpiryDays) {
      throw new RangeError("post-expiry conversion window has closed");
    }
    // No restart: baseline, schedule, proof history, and the Day 42 retest
    // anchor are untouched by conversion.
    next.conversion = {
      kind,
      dateIso,
      trialDay: day,
      timing:
        day < config.finalWeekStartDay
          ? "early"
          : day <= trialDays(config)
            ? "final-week"
            : day === trialDays(config) + 1
              ? "expiry"
              : "post-expiry",
      baselineCarriedOver: next.baseline !== null,
      retestDateIso: next.retestDateIso,
    };
    next.status = "converted";
    return { conversion: structuredClone(next.conversion) };
  });
}

export function expireTrial(state, config, input) {
  requireValidTrialConfig(config);
  const { eventId, dateIso } = input ?? {};
  return withEvent(state, eventId, (next) => {
    parseDateIso(dateIso);
    const day = trialDayOn(next, dateIso);
    if (day === null) throw new RangeError("trial has not started");
    if (next.conversion) return { status: next.status };
    if (day > trialDays(config) + config.postExpiryDays) {
      next.status = "closed";
    } else if (day > trialDays(config) && next.status === "active") {
      next.status = "expired";
    }
    return { status: next.status };
  });
}
