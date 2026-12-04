// Grip on-ramp engine: baseline validity, counted weeks, pause, finish,
// retest window, comparison, and claim/award intents. Pure logic,
// preview only; no database, network, payment, email, or site imports.
//
// Rules encoded (catalog row values arrive via config; see config.mjs):
// - Baseline Day 1 starts the clock. Boundary-symptom days postpone and
//   are never recorded as zero. Both hands at the cap means the load was
//   too light: re-baseline heavier the next day, clock not started.
// - Trial load must land in the catalog band; adjustments are capped,
//   then baseline moves to the next day rather than starting fatigued.
//   The engine counts adjustment attempts itself, per calendar day, in
//   state; a caller-supplied adjustmentsUsed is never trusted.
// - Void attempts are narrow: a setup-slip drop inside the void window,
//   one redo, reason logged. Any other stop is the result.
// - Frequency locks at baseline. A counted week is a 7-day block from
//   Day 1 with at least the locked frequency of fully logged sessions
//   on different days. Extra sessions never bank into another block.
// - Finish: the configured counted weeks inside the configured calendar
//   window (missed blocks allowed), extended day-for-day by one pause
//   up to the configured maximum. Sessions during a pause do not count.
//   Finish date is the last day of the block completing the count. The
//   deadline is inclusive: baseline is day 1 of the window, so the last
//   permissible day is baseline + window days - 1 + pause days. (The
//   catalog prose "Day 1 + 70 days" is ambiguous against this; see the
//   README — prose correction/confirmation is owed, terms unchanged.)
//   A pause must be declared inside the window, overlap the window,
//   start no earlier than its declaration (minus configured grace),
//   and not be declared after it ends: no future pause extending the
//   deadline from outside the window, no retroactive resurrection.
// - Retest opens on the finish date, at least the configured hours
//   after the last counted session (catalog basis; later routine
//   sessions do not restart the gap, though training the same day
//   still invalidates), and closes after the configured
//   deadline days; one self-declared symptom extension. Comparison is
//   the tracker-retest slice's any-one-variable rule: nothing-improved
//   only when every variable was measured and none improved.
// - Awards are intents, materialized by the vertical into the money and
//   support slices: Written Fix on finish, premium completion credit on
//   finish, guarantee credit only after a nothing-improved retest and a
//   claim inside the claim window. Credit only, never cash. Claim
//   mechanics and credit stacking stay labelled recommendation seams.
//
// Idempotency: every well-formed event is consumed once by eventId;
// replays (even mutated) return the original receipt. Malformed events
// throw and consume nothing. One exception, by design: ordering-
// artifact rejections (a session/pause before any baseline, a retest
// or claim before its prerequisite exists) do NOT consume the eventId
// and do not mutate state, so replaying the same event after the
// prerequisite lands processes it fresh instead of being lost forever.
//
// As-of semantics: evaluateGrip(state, config, asOfDate) uses only
// facts dated on or before asOfDate — future-dated sessions never
// count early, and a baseline/pause/retest/claim dated after asOfDate
// does not exist yet in that evaluation (progress, finish, awards).
//
// Timestamps: an event atIso, when supplied, must be a UTC timestamp
// ending in Z (YYYY-MM-DDTHH:MM[:SS[.fraction]]Z) whose UTC calendar
// date equals the event date. Offset timestamps (including +00:00),
// timezone-less timestamps, and rollover times (T24:00) are malformed:
// they throw and consume nothing, so the caller/persistence adapter
// must convert to UTC Z first. Under this contract the written date
// and time are the UTC date and time everywhere below (last-session
// selection, exact gap, mixed-presence calendar guarantee), so the
// 48-hour rule cannot be bypassed by pairing an early date with a
// late timestamp or by hiding the real instant behind an offset.
// The gap check is exact when both the last counted session and
// the retest carry an atIso, and date-resolution when neither
// does. Mixed presence
// (exactly one atIso) is conservative: the unknown time of day could
// make a two-calendar-day gap shorter than the configured hours, so
// mixed presence requires one extra calendar day (three for 48
// hours), which guarantees the gap however the unknown time falls.
// A boundary-symptom retest attempt is judged for finish/window
// ordering first: pre-finish it is a transient ordering artifact
// (eventId not consumed), after the window closes it is too-late,
// and it postpones only inside the valid retest window.

import { requireValidGripConfig } from "./config.mjs";
import { addDaysIso, diffDaysIso, requireIsoDate } from "../tracker-retest/tracker.mjs";
import { compareRetest } from "../tracker-retest/retest.mjs";
import { TRACKER_CONFIG } from "../tracker-retest/config.mjs";

const clone = (value) => JSON.parse(JSON.stringify(value));

function requireId(value, field) {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`${field} must be a non-empty string`);
  }
  return value;
}

// An atIso timestamp must be UTC Z form and agree with its event's
// calendar date. Offset forms (+14:00, even +00:00), timezone-less
// forms (which Date.parse would read in the host timezone), and
// unparseable timestamps are malformed: they throw and consume no
// eventId. The round-trip UTC-date check also rejects rollover
// times such as T24:00:00Z, whose written date is not the UTC date
// of the instant it parses to. Callers and any future persistence
// adapter convert to UTC Z before the event reaches the engine, so
// stored atIso values are always canonical UTC.
function requireConsistentAtIso(atIso, date) {
  if (atIso === undefined || atIso === null) return null;
  if (typeof atIso !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/.test(atIso) ||
      !Number.isFinite(Date.parse(atIso))) {
    throw new TypeError(
      "atIso must be a UTC ISO timestamp ending in Z (convert offsets to UTC first)");
  }
  if (new Date(Date.parse(atIso)).toISOString().slice(0, 10) !== date) {
    throw new TypeError("atIso calendar date must equal the event date");
  }
  return atIso;
}

export function createGripState({ memberId, planId, memberTier, pricePaidMinor, ownershipSource }) {
  requireId(memberId, "memberId");
  requireId(planId, "planId");
  if (memberTier !== null && memberTier !== undefined) requireId(memberTier, "memberTier");
  if (pricePaidMinor !== null && pricePaidMinor !== undefined &&
      (!Number.isSafeInteger(pricePaidMinor) || pricePaidMinor < 0)) {
    throw new RangeError("pricePaidMinor must be null (unknown) or a non-negative integer");
  }
  return {
    memberId,
    planId,
    memberTier: memberTier ?? null,
    // Null = unknown, never a fake zero. Zero means a free grant.
    pricePaidMinor: pricePaidMinor ?? null,
    ownershipSource: ownershipSource ?? null,
    baseline: null,
    baselineAttempts: [],
    // Engine-counted trial load-adjustment attempts, by calendar date.
    // Never taken from a caller's self-report.
    trialAdjustmentsByDate: {},
    sessions: [],
    pause: null,
    retest: null,
    trackingOnlyRetests: [],
    retestExtension: null,
    claim: null,
    processedEvents: {}, // eventId -> original receipt
  };
}

// ---------- attempt validation ----------

function floorSeconds(value, field) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${field} must be a finite number >= 0`);
  }
  return Math.floor(value);
}

// One hand's attempt. Returns { seconds } or { invalid: reason }.
// A void claim outside the narrow rule invalidates the attempt rather
// than quietly becoming a redo.
function validateAttempt(config, attempt, variable) {
  if (attempt === null || typeof attempt !== "object" || Array.isArray(attempt)) {
    throw new TypeError(`attempts.${variable} must be an object`);
  }
  if (attempt.void !== undefined && attempt.void !== null) {
    const v = attempt.void;
    if (typeof v !== "object" || Array.isArray(v)) {
      throw new TypeError(`attempts.${variable}.void must be an object`);
    }
    const dropAt = floorSeconds(v.dropAtSeconds, `attempts.${variable}.void.dropAtSeconds`);
    if (dropAt > config.voidWindowSeconds) {
      return { invalid: "void-outside-window" };
    }
    if (!config.voidReasons.includes(v.reason)) {
      return { invalid: "void-reason-not-allowed" };
    }
    if (v.redoSeconds === undefined || v.redoSeconds === null) {
      return { invalid: "void-redo-missing" };
    }
    const redo = floorSeconds(v.redoSeconds, `attempts.${variable}.void.redoSeconds`);
    if (redo > config.capSeconds) return { invalid: "above-cap" };
    return { seconds: redo, voided: true };
  }
  if (attempt.seconds === undefined || attempt.seconds === null) {
    return { missing: true };
  }
  const seconds = floorSeconds(attempt.seconds, `attempts.${variable}.seconds`);
  if (seconds > config.capSeconds) return { invalid: "above-cap" };
  return { seconds, voided: false };
}

function validateLoad(config, load) {
  if (load === null || typeof load !== "object" || Array.isArray(load)) {
    throw new TypeError("load must be an object");
  }
  requireId(load.objectId, "load.objectId");
  if (!config.gripTypes.includes(load.gripType)) {
    throw new RangeError(`load.gripType must be one of ${config.gripTypes.join(", ")}`);
  }
  const weight = load.weightValue ?? null;
  if (weight !== null && (typeof weight !== "number" || !Number.isFinite(weight) || weight <= 0)) {
    throw new RangeError("load.weightValue must be null (unknown) or a positive number");
  }
  return {
    objectId: load.objectId,
    gripType: load.gripType,
    weightValue: weight,
    weightUnit: weight === null ? null : requireId(load.weightUnit, "load.weightUnit"),
  };
}

// ---------- derived evaluation ----------

function pauseDays(pause) {
  if (!pause) return 0;
  return diffDaysIso(pause.startDate, pause.endDate) + 1;
}

function windowDeadline(config, state, pause = state.pause) {
  if (!state.baseline) return null;
  const totalDays = config.maxCalendarWeeks * config.weekDays + pauseDays(pause);
  // Inclusive: baseline is day 1, so the last permissible day is
  // baseline + totalDays - 1.
  return addDaysIso(state.baseline.date, totalDays - 1);
}

function classifySession(config, state, session, deadline, pause = state.pause, asOfDate = null) {
  if (asOfDate !== null && session.date > asOfDate) return "excluded-after-as-of-date";
  if (session.boundarySymptoms) return "excluded-boundary-symptoms";
  if (!session.fullyLogged) return "excluded-not-fully-logged";
  if (session.date <= state.baseline.date) return "excluded-baseline-day-or-earlier";
  if (pause && session.date >= pause.startDate && session.date <= pause.endDate) {
    return "excluded-during-pause";
  }
  if (deadline && session.date > deadline) return "excluded-after-window";
  return "counted-candidate";
}

export function evaluateGrip(state, config, asOfDate) {
  requireValidGripConfig(config);
  requireIsoDate(asOfDate, "asOfDate");
  const base = {
    planId: state.planId,
    memberId: state.memberId,
    asOfDate,
    // As-of: a baseline dated after asOfDate does not exist yet here.
    baselineDate: state.baseline && state.baseline.date <= asOfDate
      ? state.baseline.date : null,
    frequencyPerWeek: state.baseline && state.baseline.date <= asOfDate
      ? state.baseline.frequencyPerWeek : null,
    countedWeeks: 0,
    countedWeeksRequired: config.countedWeeks,
    blocks: [],
    finishDate: null,
    finishPendingBlockEnd: false,
    windowDeadline: null,
    windowExpired: false,
    missedBlocks: 0,
    blocksRemaining: null,
    lastCountedSessionDate: null,
    lastCountedSessionAtIso: null,
    retestWindow: null,
    comparison: null,
    claimWindow: null,
    awards: awardIntents(state, config, null, null),
  };
  if (!state.baseline || state.baseline.date > asOfDate) {
    return { ...base, status: "no-baseline" };
  }
  // Facts dated after asOfDate do not exist yet in this evaluation.
  const pause = state.pause && state.pause.declaredOn <= asOfDate ? state.pause : null;
  const retest = state.retest && state.retest.date <= asOfDate ? state.retest : null;
  const claim = state.claim && state.claim.date <= asOfDate ? state.claim : null;
  const retestExtension = state.retestExtension &&
    state.retestExtension.declaredOn <= asOfDate ? state.retestExtension : null;

  const deadline = windowDeadline(config, state, pause);
  const totalDays = diffDaysIso(state.baseline.date, deadline) + 1;
  const blockCount = Math.ceil(totalDays / config.weekDays);
  const blocks = [];
  let countedWeeks = 0;
  let finishDate = null;
  let finishPending = false;
  let lastCounted = null;

  for (let index = 1; index <= blockCount; index += 1) {
    const start = addDaysIso(state.baseline.date, (index - 1) * config.weekDays);
    const naturalEnd = addDaysIso(start, config.weekDays - 1);
    const end = naturalEnd > deadline ? deadline : naturalEnd;
    const inBlock = state.sessions.filter((s) => s.date >= start && s.date <= end);
    const classified = inBlock.map((s) => ({
      sessionId: s.sessionId,
      date: s.date,
      classification: classifySession(config, state, s, deadline, pause, asOfDate),
    }));
    const countedDays = [...new Set(
      classified.filter((c) => c.classification === "counted-candidate").map((c) => c.date),
    )].sort();
    const counted = countedDays.length >= state.baseline.frequencyPerWeek;
    const elapsed = asOfDate > end;
    const inProgress = !elapsed && asOfDate >= start;
    if (counted && finishDate === null) {
      countedWeeks += 1;
      for (const c of classified) {
        if (c.classification !== "counted-candidate") continue;
        const session = state.sessions.find((s) => s.sessionId === c.sessionId);
        const atIso = session.atIso ?? null;
        if (lastCounted === null || c.date > lastCounted.date) {
          lastCounted = { date: c.date, atIso, timeUnknownOnDate: atIso === null };
        } else if (c.date === lastCounted.date) {
          if (atIso === null) {
            // A date-only counted session on the last counted date
            // could have happened after any timestamped one that
            // day, so the last session's time is unknown, not the
            // known timestamp. The gap check then treats presence
            // as mixed/neither instead of trusting the early time.
            lastCounted.atIso = null;
            lastCounted.timeUnknownOnDate = true;
          } else if (!lastCounted.timeUnknownOnDate &&
                     (lastCounted.atIso === null ||
                      Date.parse(atIso) > Date.parse(lastCounted.atIso))) {
            // Parsed-instant compare, never lexical: variable-
            // precision Z forms (T10:00Z vs T10:00:30Z, fractional
            // seconds) do not order correctly as strings.
            lastCounted.atIso = atIso;
          }
        }
      }
      if (countedWeeks === config.countedWeeks) {
        // Dose and duration both run: finish lands on the block's last
        // day, so a mid-block completion is pending, not finished.
        if (asOfDate >= end) finishDate = end;
        else finishPending = true;
      }
    } else if (counted) {
      // Blocks after the finish block are the lifelong routine continuing;
      // they never move the finish date or the counted total.
    }
    blocks.push({
      index,
      startDate: start,
      endDate: end,
      countedDays,
      distinctCountedDays: countedDays.length,
      requiredDays: state.baseline.frequencyPerWeek,
      counted: counted && countedWeeks <= config.countedWeeks,
      status: counted ? "counted" : elapsed ? "missed" : inProgress ? "in-progress" : "future",
      sessions: classified,
    });
    if (finishDate !== null || finishPending) {
      // Remaining blocks still listed for the account display, but the
      // counted total is capped at the requirement.
      for (let rest = index + 1; rest <= blockCount; rest += 1) {
        const restStart = addDaysIso(state.baseline.date, (rest - 1) * config.weekDays);
        const restNaturalEnd = addDaysIso(restStart, config.weekDays - 1);
        const restEnd = restNaturalEnd > deadline ? deadline : restNaturalEnd;
        blocks.push({
          index: rest, startDate: restStart, endDate: restEnd,
          countedDays: [], distinctCountedDays: 0,
          requiredDays: state.baseline.frequencyPerWeek, counted: false,
          status: asOfDate > restEnd ? "after-finish" : asOfDate >= restStart ? "in-progress" : "future",
          sessions: state.sessions
            .filter((s) => s.date >= restStart && s.date <= restEnd)
            .map((s) => ({
              sessionId: s.sessionId, date: s.date,
              classification: s.date > asOfDate
                ? "excluded-after-as-of-date" : "routine-after-finish",
            })),
        });
      }
      break;
    }
  }

  const missedBlocks = blocks.filter((b) => b.status === "missed").length;
  const windowExpired = finishDate === null && !finishPending && asOfDate > deadline;
  const comparison = compareGripRetest({ ...state, retest }, config);
  const retestWindow = finishDate === null ? null : {
    opensDate: finishDate,
    closesDate: addDaysIso(
      finishDate,
      config.retestDeadlineDays + (retestExtension ? config.retestExtensionDays : 0),
    ),
    extensionUsed: retestExtension !== null,
    minHoursAfterLastCountedSession: config.retestMinHoursAfterLastSession,
    gapBasis: config.retestGapBasis,
  };
  const claimWindow = retest && comparison?.status === "nothing_improved" ? {
    opensDate: retest.date,
    closesDate: addDaysIso(retest.date, config.claimWindowDays),
    claimMechanics: config.claimMechanics,
  } : null;

  return {
    ...base,
    status: finishDate ? "finished" : finishPending ? "finish-pending-block-end"
      : windowExpired ? "window-expired" : "in-progress",
    countedWeeks: Math.min(countedWeeks, config.countedWeeks),
    blocks,
    finishDate,
    finishPendingBlockEnd: finishPending,
    windowDeadline: deadline,
    windowExpired,
    missedBlocks,
    blocksRemaining: blocks.filter((b) => b.status === "in-progress" || b.status === "future").length,
    lastCountedSessionDate: lastCounted?.date ?? null,
    lastCountedSessionAtIso: lastCounted?.atIso ?? null,
    retestWindow,
    comparison,
    claimWindow,
    awards: awardIntents(state, config, finishDate, comparison, claim),
  };
}

// Award intents are derived, never stored: materializing them twice is
// the vertical's idempotency problem, solved with deterministic ids.
function awardIntents(state, config, finishDate, comparison, claim = state.claim) {
  const finished = finishDate !== null;
  const pricePaid = state.pricePaidMinor;
  const premium = state.memberTier === config.completionCreditTier;
  const completionAmount = finished && premium && pricePaid !== null ? pricePaid : null;
  const guaranteeEligible = finished && comparison?.status === "nothing_improved" &&
    claim !== null;
  // Recommendation seam: completion + guarantee return the price paid
  // once in total. The guarantee intent is only the remainder.
  const guaranteeAdditional = guaranteeEligible && pricePaid !== null
    ? Math.max(0, pricePaid - (completionAmount ?? 0))
    : null;
  return {
    writtenFix: {
      earned: finished,
      count: finished ? 1 : 0,
      issuedOn: finishDate,
      basis: "finish-regardless-of-improvement-or-retest",
    },
    premiumCompletionCredit: {
      earned: finished && premium,
      amountMinor: completionAmount,
      pricePaidMinor: pricePaid,
      payoutMethod: "credit",
      cashPaidMinor: 0,
      basis: finished && premium ? "premium-finish-price-paid-back-as-credit" : null,
    },
    guaranteeCredit: {
      eligible: guaranteeEligible,
      additionalAmountMinor: guaranteeAdditional,
      pricePaidMinor: pricePaid,
      payoutMethod: "credit",
      cashPaidMinor: 0,
      claimMechanics: config.claimMechanics,
      stacking: config.creditStacking,
      decision: null,
    },
  };
}

// Tracker-retest adapter: the comparison rule lives in that slice; this
// only shapes grip measurements into its state/config receipts.
export function trackerConfigForGrip(config) {
  return {
    profileId: TRACKER_CONFIG.profileId,
    testProtocolId: `${config.planId}-hold-v1`,
    weekDays: config.weekDays,
    weighInsRequiredPerWeek: TRACKER_CONFIG.weighInsRequiredPerWeek,
    guaranteeRequiredCompleteWeeks: config.countedWeeks,
    tenureQualifyingCompleteWeeks: config.countedWeeks,
    minDotsForRate: TRACKER_CONFIG.minDotsForRate,
    aggregateMinSample: TRACKER_CONFIG.aggregateMinSample,
    aggregateProofBarRate: TRACKER_CONFIG.aggregateProofBarRate,
    weightUnit: TRACKER_CONFIG.weightUnit,
    abilities: config.variables.map((id) => ({
      id,
      unit: "seconds",
      direction: config.variableDirections[id] === "higher" ? "higher-better" : "lower-better",
      minValue: 0,
      maxValue: config.capSeconds,
      improvementEpsilon: 0,
    })),
  };
}

export function trackerStateForGrip(state, config) {
  return {
    memberId: state.memberId,
    startDateIso: state.baseline?.date ?? "1970-01-01",
    baseline: state.baseline ? {
      eventId: state.baseline.eventId,
      recordedOn: state.baseline.date,
      protocolId: trackerConfigForGrip(config).testProtocolId,
      values: clone(state.baseline.values),
    } : null,
    retests: state.retest ? [{
      eventId: state.retest.eventId,
      retestId: state.retest.retestId,
      recordedOn: state.retest.date,
      protocolId: trackerConfigForGrip(config).testProtocolId,
      values: clone(state.retest.values),
    }] : [],
    prescriptions: [],
    sessionLogs: [],
    weighIns: [],
    processedEventIds: [],
  };
}

export function compareGripRetest(state, config) {
  if (!state.baseline) return null;
  const comparison = compareRetest(
    trackerStateForGrip(state, config),
    trackerConfigForGrip(config),
    {},
  );
  return {
    status: comparison.status,
    nothingImproved: comparison.nothingImproved,
    improvedVariables: comparison.improvedAbilityIds,
    missingVariables: comparison.missingAbilityIds,
    variables: comparison.variables.map((v) => ({
      variable: v.abilityId,
      baselineSeconds: v.baselineValue,
      retestSeconds: v.retestValue,
      changeSeconds: v.change,
      improved: v.improved,
    })),
  };
}

// ---------- events ----------

function recordReceipt(state, event, receipt) {
  const next = clone(state);
  next.processedEvents[event.eventId] = clone(receipt);
  return { state: next, receipt: clone(receipt), duplicate: false };
}

// Ordering-artifact rejection: the prerequisite fact has not landed
// yet, so the eventId is NOT consumed and state is not mutated.
// Replaying the same event after the prerequisite lands processes it
// fresh. Receipts say so explicitly.
function transientReceipt(state, receipt) {
  return {
    state,
    receipt: { ...clone(receipt), eventIdConsumed: false, orderingArtifact: true },
    duplicate: false,
  };
}

function baselineAttempt(state, config, event) {
  requireIsoDate(event.date, "date");
  const attemptLog = { eventId: event.eventId, date: event.date };
  const reject = (status, extra = {}, mutate = null) => {
    const next = clone(state);
    if (mutate) mutate(next);
    next.baselineAttempts.push({ ...attemptLog, status });
    const receipt = { status, date: event.date, baselineRecorded: false, values: null, ...extra };
    next.processedEvents[event.eventId] = clone(receipt);
    return { state: next, receipt, duplicate: false };
  };
  if (state.baseline) return reject("baseline-locked");
  // Ordering is judged against the latest attempt DATE on record, so a
  // rejected backdated attempt cannot lower the bar for the next one.
  const latestAttemptDate = state.baselineAttempts.reduce(
    (max, a) => (max === null || a.date > max ? a.date : max), null,
  );
  const latestAttempt = latestAttemptDate === null ? null
    : [...state.baselineAttempts].reverse().find((a) => a.date === latestAttemptDate);
  if (latestAttempt && event.date < latestAttemptDate) {
    // Backdated baseline: the load-adjustment exemption is same-date
    // only; an earlier date never records, whatever the last status.
    return reject("rejected-baseline-date-before-last-attempt", {
      earliestDate: latestAttempt.status === "load-adjustment-required"
        ? latestAttemptDate : addDaysIso(latestAttemptDate, 1),
    });
  }
  if (latestAttempt && event.date === latestAttemptDate &&
      latestAttempt.status !== "load-adjustment-required") {
    // Postponed / ceiling / load-postponed days retry the next day at
    // the earliest; a same-day retry is a fatigued or mis-loaded test.
    // The one same-day exemption is a load adjustment: adjust and
    // re-trial the same day, counted by the engine below.
    return reject("too-early-retry-next-day", { earliestDate: addDaysIso(latestAttemptDate, 1) });
  }
  if (event.boundarySymptoms === true) {
    // Postpone, never zero: no values are stored for this day.
    return reject("postponed-boundary-symptoms", { boundaryWording: config.boundaryWording });
  }
  if (!config.frequenciesPerWeek.includes(event.frequencyPerWeek)) {
    throw new RangeError(`frequencyPerWeek must be one of ${config.frequenciesPerWeek.join(", ")}`);
  }
  if (!config.positions.includes(event.position)) {
    throw new RangeError(`position must be one of ${config.positions.join(", ")}`);
  }
  const load = validateLoad(config, event.load);
  const trial = event.trial ?? {};
  const trialSeconds = floorSeconds(trial.seconds, "trial.seconds");
  if (trial.adjustmentsUsed !== undefined && trial.adjustmentsUsed !== null &&
      (!Number.isSafeInteger(trial.adjustmentsUsed) || trial.adjustmentsUsed < 0)) {
    throw new RangeError("trial.adjustmentsUsed must be a non-negative integer when supplied");
  }
  // The cap is enforced from the engine's own per-day count in state.
  // A caller self-report (trial.adjustmentsUsed) is validated for
  // shape when present and otherwise ignored: claiming 0 forever
  // cannot mint extra adjustments.
  const adjustmentsUsed = state.trialAdjustmentsByDate?.[event.date] ?? 0;
  const [bandLow, bandHigh] = config.loadBandSeconds;
  const trialInBand = trialSeconds >= bandLow && trialSeconds <= bandHigh;
  const trialTooHeavy = trialSeconds < config.trialTooHeavyBelowSeconds;
  if (!trialInBand && !trialTooHeavy && trialSeconds < bandLow) {
    // Between the too-heavy floor and the band: a legitimate easy start
    // for a weaker member; the band guides, it does not exclude.
  } else if (!trialInBand) {
    if (adjustmentsUsed < config.maxTrialAdjustments) {
      return reject("load-adjustment-required", {
        direction: trialSeconds > bandHigh ? "heavier" : "lighter",
        trialSeconds, loadBandSeconds: [...config.loadBandSeconds],
        adjustmentsUsed: adjustmentsUsed + 1,
        adjustmentsRemaining: config.maxTrialAdjustments - (adjustmentsUsed + 1),
        adjustmentsSource: "engine-counted",
      }, (next) => {
        next.trialAdjustmentsByDate ??= {};
        next.trialAdjustmentsByDate[event.date] = adjustmentsUsed + 1;
      });
    }
    return reject("baseline-postponed-load", {
      trialSeconds, loadBandSeconds: [...config.loadBandSeconds],
      adjustmentsUsed,
      adjustmentsRemaining: 0,
      adjustmentsSource: "engine-counted",
      earliestDate: addDaysIso(event.date, 1),
    });
  }
  if (config.restAfterTrialMinutes !== null &&
      (typeof event.restAfterTrialMinutes !== "number" ||
       event.restAfterTrialMinutes < config.restAfterTrialMinutes)) {
    return reject("invalid-protocol-rest-after-trial");
  }
  if (config.restBetweenHandsMinutes !== null &&
      (typeof event.restBetweenHandsMinutes !== "number" ||
       event.restBetweenHandsMinutes < config.restBetweenHandsMinutes)) {
    return reject("invalid-protocol-rest-between-hands");
  }
  const values = {};
  const voided = [];
  for (const variable of config.variables) {
    const result = validateAttempt(config, event.attempts?.[variable], variable);
    if (result.missing) return reject("invalid-attempt-missing-variable", { variable });
    if (result.invalid) return reject(`invalid-attempt-${result.invalid}`, { variable });
    values[variable] = result.seconds;
    if (result.voided) voided.push(variable);
  }
  if (config.variables.every((v) => values[v] >= config.capSeconds)) {
    return reject("rebaseline-required-ceiling", {
      earliestDate: addDaysIso(event.date, 1),
      reason: "both hands at cap: load too light to measure improvement",
    });
  }
  const next = clone(state);
  next.baseline = {
    eventId: event.eventId,
    date: event.date,
    frequencyPerWeek: event.frequencyPerWeek,
    position: event.position,
    load,
    values,
    voidedVariables: voided,
  };
  next.baselineAttempts.push({ ...attemptLog, status: "baseline-recorded" });
  const receipt = {
    status: "baseline-recorded",
    date: event.date,
    baselineRecorded: true,
    values: clone(values),
    frequencyPerWeek: event.frequencyPerWeek,
    position: event.position,
    load: clone(load),
    windowDeadline: windowDeadline(config, next),
  };
  next.processedEvents[event.eventId] = clone(receipt);
  return { state: next, receipt, duplicate: false };
}

function sessionLog(state, config, event) {
  requireIsoDate(event.date, "date");
  requireId(event.sessionId, "sessionId");
  if (typeof event.fullyLogged !== "boolean") {
    throw new TypeError("fullyLogged must be a boolean");
  }
  if (event.schedule !== undefined && event.schedule !== null &&
      !config.schedules.includes(event.schedule)) {
    throw new RangeError(`schedule must be one of ${config.schedules.join(", ")}`);
  }
  if (!state.baseline) {
    // Ordering artifact: do not consume the eventId (see header).
    return transientReceipt(state, { status: "rejected-no-baseline", sessionId: event.sessionId });
  }
  if (state.sessions.some((s) => s.sessionId === event.sessionId)) {
    return recordReceipt(state, event, { status: "duplicate-session-ignored", sessionId: event.sessionId });
  }
  const session = {
    eventId: event.eventId,
    sessionId: event.sessionId,
    date: event.date,
    atIso: event.atIso ?? null,
    fullyLogged: event.fullyLogged,
    boundarySymptoms: event.boundarySymptoms === true,
    schedule: event.schedule ?? null,
    contentRefId: event.contentRefId ?? null,
  };
  const next = clone(state);
  next.sessions.push(session);
  const deadline = windowDeadline(config, next);
  const receipt = {
    status: "session-logged",
    sessionId: event.sessionId,
    date: event.date,
    classification: classifySession(config, next, session, deadline),
  };
  next.processedEvents[event.eventId] = clone(receipt);
  return { state: next, receipt, duplicate: false };
}

function pauseDeclare(state, config, event) {
  requireIsoDate(event.declaredOn, "declaredOn");
  requireIsoDate(event.startDate, "startDate");
  requireIsoDate(event.endDate, "endDate");
  const reject = (status) => recordReceipt(state, event, { status });
  if (!state.baseline) {
    return transientReceipt(state, { status: "rejected-no-baseline" });
  }
  if (state.pause) return reject("rejected-pause-already-used");
  if (event.endDate < event.startDate) return reject("rejected-pause-end-before-start");
  const days = diffDaysIso(event.startDate, event.endDate) + 1;
  if (days > config.pauseMaxDays) return reject("rejected-pause-too-long");
  if (event.startDate < state.baseline.date) return reject("rejected-pause-before-baseline");
  if (event.declaredOn < state.baseline.date) {
    return reject("rejected-pause-declared-before-baseline");
  }
  const originalDeadline = addDaysIso(
    state.baseline.date, config.maxCalendarWeeks * config.weekDays - 1,
  );
  if (event.declaredOn > originalDeadline) {
    // A pause declared after the original window cannot resurrect an
    // expired on-ramp, however its period is dated.
    return reject("rejected-pause-declared-after-window");
  }
  if (event.startDate > originalDeadline) {
    // The pause period must overlap the window: a wholly future pause
    // cannot extend the deadline early from outside it.
    return reject("rejected-pause-outside-window");
  }
  if (event.declaredOn > event.endDate) {
    // Declared after the pause already ended: retroactive.
    return reject("rejected-pause-declared-after-end");
  }
  if (event.startDate < addDaysIso(event.declaredOn, -config.pauseDeclarationGraceDays)) {
    // No retroactive start beyond the configured grace (zero default):
    // days already lived cannot be reclassified as pause days.
    return reject("rejected-pause-start-before-declaration");
  }
  const evaluation = evaluateGrip(state, config, event.declaredOn);
  if (evaluation.finishDate || evaluation.finishPendingBlockEnd) return reject("rejected-already-finished");
  const next = clone(state);
  next.pause = {
    eventId: event.eventId,
    declaredOn: event.declaredOn,
    startDate: event.startDate,
    endDate: event.endDate,
    days,
  };
  const receipt = {
    status: "pause-declared",
    pauseDays: days,
    windowDeadline: windowDeadline(config, next),
  };
  next.processedEvents[event.eventId] = clone(receipt);
  return { state: next, receipt, duplicate: false };
}

function retestPostpone(state, config, event) {
  requireIsoDate(event.date, "date");
  const reject = (status) => recordReceipt(state, event, { status, values: null });
  const evaluation = evaluateGrip(state, config, event.date);
  if (!evaluation.finishDate) {
    return transientReceipt(state, { status: "rejected-not-finished", values: null });
  }
  if (state.retest && Object.keys(state.retest.values).length === config.variables.length) {
    return reject("rejected-retest-already-recorded");
  }
  if (event.date > evaluation.retestWindow.closesDate) return reject("rejected-after-retest-window");
  const next = clone(state);
  let extensionGranted = false;
  if (event.requestExtension === true && !state.retestExtension) {
    next.retestExtension = { eventId: event.eventId, declaredOn: event.date, reason: event.reason ?? null };
    extensionGranted = true;
  }
  const receipt = {
    status: "retest-postponed-never-zero",
    date: event.date,
    values: null,
    extensionGranted,
    closesDate: addDaysIso(
      evaluation.finishDate,
      config.retestDeadlineDays + (next.retestExtension ? config.retestExtensionDays : 0),
    ),
  };
  next.processedEvents[event.eventId] = clone(receipt);
  return { state: next, receipt, duplicate: false };
}

function retestAttempt(state, config, event) {
  requireIsoDate(event.date, "date");
  requireId(event.retestId, "retestId");
  const reject = (status, extra = {}) =>
    recordReceipt(state, event, { status, date: event.date, ...extra });
  // Finish/window ordering is judged before the boundary-symptom
  // branch: a boundary attempt before the finish exists is a
  // transient ordering artifact (eventId not consumed, replayed
  // fresh once the prerequisite lands), and one after the window
  // closes is too-late. It postpones only inside the valid window.
  const evaluation = evaluateGrip(state, config, event.date);
  if (!evaluation.finishDate) {
    return transientReceipt(state, {
      status: "rejected-not-finished", date: event.date,
    });
  }
  if (event.date < evaluation.retestWindow.opensDate) return reject("rejected-retest-too-early");
  if (event.date > evaluation.retestWindow.closesDate) return reject("rejected-retest-too-late");
  if (event.boundarySymptoms === true) {
    return reject("postponed-boundary-symptoms", { values: null });
  }
  // 48-hour rule, catalog basis: after the LAST COUNTED session (the
  // evaluation receipt's lastCountedSessionDate/AtIso), not after any
  // later routine session. Exact when both timestamps exist (each
  // atIso is UTC-Z and date-checked against its event date in
  // applyGripEvent, so written dates below are UTC dates).
  // Neither timestamp: date-resolution, a retest two calendar days
  // after the last counted session is the earliest satisfying date.
  // Mixed presence (exactly one timestamp): the unknown time of day
  // could shrink a two-day gap below the configured hours (a 23:00
  // session and a date-only retest two days later may be ~25 hours
  // apart), so mixed presence requires one extra calendar day --
  // ceil(minHours / 24) + 1, three days for 48 hours -- which
  // guarantees the gap however the unknown time falls.
  const lastCountedDate = evaluation.lastCountedSessionDate;
  const lastCountedAtIso = evaluation.lastCountedSessionAtIso;
  if (event.atIso && lastCountedAtIso) {
    const hours = (Date.parse(event.atIso) - Date.parse(lastCountedAtIso)) / 3600000;
    if (!Number.isFinite(hours)) throw new TypeError("atIso must be an ISO timestamp");
    if (hours < config.retestMinHoursAfterLastSession) return reject("rejected-retest-too-soon-after-session");
  } else if (lastCountedDate) {
    const mixedPresence = Boolean(event.atIso) !== Boolean(lastCountedAtIso);
    const minCalendarDays = Math.ceil(config.retestMinHoursAfterLastSession / 24) +
      (mixedPresence ? 1 : 0);
    if (diffDaysIso(lastCountedDate, event.date) < minCalendarDays) {
      return reject("rejected-retest-too-soon-after-session");
    }
  }
  if (event.position !== state.baseline.position) {
    return reject("invalid-retest-conditions-position");
  }
  if (event.afterTrainingThatDay === true) {
    return reject("invalid-retest-conditions-after-training");
  }
  const load = validateLoad(config, event.load);
  const baselineLoad = state.baseline.load;
  let substitution = false;
  if (load.objectId !== baselineLoad.objectId) {
    if (event.substituted !== true) return reject("invalid-retest-unlogged-substitution");
    substitution = true;
    if (baselineLoad.weightValue === null) {
      // Unknown original weight: tracking only, guarantee comparison
      // cannot run on this retest.
      const values = {};
      for (const variable of config.variables) {
        const result = validateAttempt(config, event.attempts?.[variable], variable);
        if (!result.missing && !result.invalid) values[variable] = result.seconds;
      }
      const next = clone(state);
      next.trackingOnlyRetests.push({ eventId: event.eventId, date: event.date, values });
      const receipt = { status: "tracking-only-retest", date: event.date, values, comparison: null };
      next.processedEvents[event.eventId] = clone(receipt);
      return { state: next, receipt, duplicate: false };
    }
    if (load.weightValue !== baselineLoad.weightValue ||
        load.weightUnit !== baselineLoad.weightUnit ||
        load.gripType !== baselineLoad.gripType) {
      return reject("invalid-retest-substitute-mismatch");
    }
  }
  if (state.retest && Object.keys(state.retest.values).length === config.variables.length) {
    return reject("rejected-retest-already-recorded");
  }
  if (state.retest && state.retest.retestId !== event.retestId) {
    return reject("rejected-retest-already-recorded");
  }
  const values = { ...(state.retest?.values ?? {}) };
  let measured = 0;
  for (const variable of config.variables) {
    const attempt = event.attempts?.[variable];
    if (attempt === undefined || attempt === null) continue;
    const result = validateAttempt(config, attempt, variable);
    if (result.missing) continue;
    if (result.invalid) return reject(`invalid-attempt-${result.invalid}`, { variable });
    if (variable in values && values[variable] !== result.seconds) {
      return reject("rejected-retest-variable-rewrite", { variable });
    }
    values[variable] = result.seconds;
    measured += 1;
  }
  if (measured === 0) return reject("invalid-retest-no-variables-measured");
  const next = clone(state);
  next.retest = {
    eventId: event.eventId,
    retestId: event.retestId,
    date: event.date,
    values,
    substitution,
  };
  const comparison = compareGripRetest(next, config);
  const receipt = {
    status: Object.keys(values).length === config.variables.length
      ? "retest-recorded" : "retest-recorded-partial",
    date: event.date,
    values: clone(values),
    substitution,
    comparison,
    encouragementSeam: comparison.status === "nothing_improved" ? {
      copyKey: config.encouragementCopyKey,
      continueCopyKey: config.continueCopyKey,
      copyStatus: config.copyStatus,
      claimTapPresent: true,
    } : null,
  };
  next.processedEvents[event.eventId] = clone(receipt);
  return { state: next, receipt, duplicate: false };
}

function claimRequest(state, config, event) {
  requireIsoDate(event.date, "date");
  const reject = (status) => recordReceipt(state, event, {
    status, claimMechanics: config.claimMechanics, decision: null,
  });
  if (state.claim) return reject("already-claimed");
  const evaluation = evaluateGrip(state, config, event.date);
  const transient = (status) => transientReceipt(state, {
    status, claimMechanics: config.claimMechanics, decision: null,
  });
  if (!evaluation.finishDate) return transient("rejected-not-finished");
  if (!state.retest) return transient("rejected-no-retest");
  if (event.date < state.retest.date) return reject("rejected-claim-before-retest");
  const comparison = evaluation.comparison;
  if (comparison.status === "improved") return reject("rejected-improved-no-guarantee");
  if (comparison.status !== "nothing_improved") {
    // A partial retest can still be completed by a later event dated
    // on or before this claim; do not consume the claim eventId.
    return transient("rejected-retest-indeterminate");
  }
  if (event.date > evaluation.claimWindow.closesDate) return reject("rejected-claim-window-closed");
  const next = clone(state);
  next.claim = { eventId: event.eventId, date: event.date };
  const after = evaluateGrip(next, config, event.date);
  const receipt = {
    status: "claim-recorded-preview-seam",
    date: event.date,
    claimMechanics: config.claimMechanics,
    decision: null,
    guaranteeCredit: after.awards.guaranteeCredit,
  };
  next.processedEvents[event.eventId] = clone(receipt);
  return { state: next, receipt, duplicate: false };
}

const HANDLERS = {
  baseline_attempt: baselineAttempt,
  session_log: sessionLog,
  pause_declare: pauseDeclare,
  retest_postpone: retestPostpone,
  retest_attempt: retestAttempt,
  claim_request: claimRequest,
};

export function applyGripEvent(state, config, event) {
  requireValidGripConfig(config);
  if (event === null || typeof event !== "object" || Array.isArray(event)) {
    throw new TypeError("event must be an object");
  }
  requireId(event.eventId, "eventId");
  if (state.processedEvents[event.eventId]) {
    return { state, receipt: clone(state.processedEvents[event.eventId]), duplicate: true };
  }
  const handler = HANDLERS[event.type];
  if (!handler) throw new TypeError(`unknown grip event type: ${event.type}`);
  if (event.date !== undefined) {
    requireIsoDate(event.date, "date");
    requireConsistentAtIso(event.atIso, event.date);
  } else if (event.atIso !== undefined && event.atIso !== null) {
    throw new TypeError("atIso requires an event date to agree with");
  }
  return handler(state, config, event);
}

export function applyGripEvents(state, config, events) {
  const receipts = [];
  let current = state;
  for (const event of events) {
    const result = applyGripEvent(current, config, event);
    current = result.state;
    receipts.push({ eventId: event.eventId, type: event.type, duplicate: result.duplicate, ...result.receipt });
  }
  return { state: current, receipts };
}
