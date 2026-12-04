// Shared session-template engine (pure logic, preview only).
// Fail-closed: missing content => not trainable, not sellable, with
// named seams. Unknown fields anywhere are rejected, so invented
// exercise names, cue text, copy, or prices cannot slip into a template.
import { isValidIsoDate, isoDateToUtcMs } from "../../core/dates.mjs";

const DAY_MS = 86_400_000;
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;

export function rejectUnknown(obj, allowed, label) {
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) {
    throw new RangeError(`${label} must be an object`);
  }
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      throw new RangeError(`${label}: unknown field "${key}" rejected`);
    }
  }
  return obj;
}

const SLOT_FIELDS = [
  "slotId", "movementPattern", "contentId", "cueId", "demoId", "equipment",
  "substitutes", "priority", "sets", "reps", "restSeconds", "minutes",
];
const CONTENT_FIELDS = [
  "contentId", "cueId", "demoId", "equipment", "substitutes", "priority",
  "sets", "reps", "restSeconds", "minutes",
];

function validateSlot(slot, label) {
  rejectUnknown(slot, SLOT_FIELDS, label);
  if (typeof slot.slotId !== "string" || !ID_PATTERN.test(slot.slotId)) {
    throw new RangeError(`${label}: slotId must be a structural id`);
  }
  if (typeof slot.movementPattern !== "string" || !ID_PATTERN.test(slot.movementPattern)) {
    throw new RangeError(`${label}: movementPattern must be a structural id`);
  }
  for (const field of ["contentId", "cueId", "demoId", "equipment"]) {
    const v = slot[field];
    if (v !== null && (typeof v !== "string" || !ID_PATTERN.test(v))) {
      throw new RangeError(`${label}: ${field} must be null (seam) or an id, never authored text`);
    }
  }
  if (slot.substitutes !== null) {
    if (!Array.isArray(slot.substitutes)) {
      throw new RangeError(`${label}: substitutes must be null (seam) or a list`);
    }
    for (const sub of slot.substitutes) {
      rejectUnknown(sub, ["contentId", "equipment"], `${label} substitute`);
      for (const field of ["contentId", "equipment"]) {
        if (typeof sub[field] !== "string" || !ID_PATTERN.test(sub[field])) {
          throw new RangeError(`${label}: substitute ${field} must be an id`);
        }
      }
    }
  }
  if (slot.priority !== null && !["core", "optional"].includes(slot.priority)) {
    throw new RangeError(`${label}: priority must be null, core, or optional`);
  }
  if (slot.sets !== null && (!Number.isSafeInteger(slot.sets) || slot.sets <= 0)) {
    throw new RangeError(`${label}: sets must be null (seam) or a positive integer`);
  }
  if (slot.reps !== null && (typeof slot.reps !== "string" || !ID_PATTERN.test(slot.reps))) {
    throw new RangeError(`${label}: reps must be null (seam) or an authored reps id`);
  }
  for (const field of ["restSeconds", "minutes"]) {
    const v = slot[field];
    if (v !== null && (typeof v !== "number" || !Number.isFinite(v) || v < 0)) {
      throw new RangeError(`${label}: ${field} must be null (seam) or a number >= 0`);
    }
  }
}

const PROGRAM_FIELDS = [
  "id", "kind", "sessionsPerWeek", "sessionKinds", "weeks", "sessionsTotal",
  "schedule", "durationsMin", "defaultDurationMin", "firstBlockWeeks",
  "trialRelationship", "completion", "placement", "completer", "access",
  "price", "founder", "claim", "sessionTemplates", "slotCountStatus",
];

export function validateTemplateConfig(config) {
  rejectUnknown(config, ["profileId", "copyStatus", "adaptation", "measurement", "programs"], "config");
  if (typeof config.profileId !== "string" || config.profileId.length === 0) {
    throw new RangeError("profileId must be a non-empty string");
  }
  const adaptation = rejectUnknown(config.adaptation, [
    "order", "equipmentOptions", "equipmentImplies", "levelOptions",
    "levelParameters", "feedbackChoices", "feedbackParameters", "feedbackMaxVolumeDelta",
  ], "adaptation");
  if ((adaptation.order ?? []).join(",") !== "equipment,level,feedback") {
    throw new RangeError("adaptation order must be equipment,level,feedback");
  }
  for (const [field, valueFields] of [["levelParameters", ["volumeScale", "guidanceCopyKey"]], ["feedbackParameters", ["volumeScaleDelta", "guidanceCopyKey"]]]) {
    const params = adaptation[field];
    if (params !== null) {
      if (typeof params !== "object" || Array.isArray(params)) throw new RangeError(`${field} must be null (seam) or an object`);
      for (const entry of Object.values(params)) {
        rejectUnknown(entry, valueFields, field);
        if (entry.guidanceCopyKey != null && !ID_PATTERN.test(entry.guidanceCopyKey)) throw new RangeError(`${field} guidanceCopyKey must be an id`);
      }
    }
  }
  const measurement = rejectUnknown(config.measurement, [
    "baselineDay", "retestDay", "protocolId", "laterCadence",
  ], "measurement");
  if (measurement.baselineDay !== 1 || measurement.retestDay !== 42) {
    throw new RangeError("measurement must be baseline Day 1, retest Day 42");
  }
  if (measurement.protocolId !== null && !ID_PATTERN.test(measurement.protocolId ?? "")) {
    throw new RangeError("protocolId must be null (seam) or an id");
  }
  if (measurement.laterCadence !== null && !ID_PATTERN.test(measurement.laterCadence ?? "")) {
    throw new RangeError("laterCadence must be null (seam) or an id");
  }
  rejectUnknown(config.programs, ["flagship", "starter"], "programs");
  for (const programId of ["flagship", "starter"]) {
    const program = rejectUnknown(config.programs[programId], PROGRAM_FIELDS, `program ${programId}`);
    if (program.id !== programId) throw new RangeError(`program id must be ${programId}`);
    if (program.sessionsPerWeek !== 3) throw new RangeError(`${programId}: sessionsPerWeek must be 3`);
    if (!Array.isArray(program.durationsMin) || program.durationsMin.length === 0 ||
        program.durationsMin.some((d) => !Number.isSafeInteger(d) || d <= 0)) {
      throw new RangeError(`${programId}: durationsMin must be positive integers`);
    }
    if (program.defaultDurationMin !== null &&
        !program.durationsMin.includes(program.defaultDurationMin)) {
      throw new RangeError(`${programId}: defaultDurationMin must be null or one of durationsMin`);
    }
    rejectUnknown(program.schedule, ["anyThreeDays", "recommendationStatus", "recommendedRestDaysAfter", "recommendedGapPattern"], `${programId} schedule`);
    if (!Array.isArray(program.schedule.recommendedGapPattern) || program.schedule.recommendedGapPattern.length !== 3 || program.schedule.recommendedGapPattern.some((g) => !Number.isSafeInteger(g) || g < 0)) {
      throw new RangeError(`${programId}: recommendedGapPattern must be 3 rest-day counts`);
    }
    if (program.schedule.anyThreeDays !== true ||
        program.schedule.recommendationStatus !== "recommendation-not-rule") {
      throw new RangeError(`${programId}: any 3 days, spacing recommendation only`);
    }
    rejectUnknown(program.price, ["source", "status"], `${programId} price`);
    if (program.price.source !== "resolver") {
      throw new RangeError(`${programId}: price source must be the resolver seam`);
    }
    for (const gate of ["founder", "claim"]) {
      rejectUnknown(program[gate], ["status", "eligibility", "mechanics"].filter(
        (f) => f in program[gate]), `${programId} ${gate}`);
      const value = "eligibility" in program[gate]
        ? program[gate].eligibility : program[gate].mechanics;
      if (program[gate].status === "open-not-decided" && value !== null) {
        throw new RangeError(`${programId}: open ${gate} decision must stay null/gated`);
      }
    }
    const templates = program.sessionTemplates;
    if (templates === null || typeof templates !== "object" || Object.keys(templates).length === 0) {
      throw new RangeError(`${programId}: sessionTemplates required`);
    }
    const slotIds = new Set();
    for (const [kind, template] of Object.entries(templates)) {
      rejectUnknown(template, ["kind", "slots"], `${programId} template ${kind}`);
      if (template.kind !== kind) throw new RangeError(`${programId}: template kind must match its key`);
      if (!Array.isArray(template.slots) || template.slots.length === 0) {
        throw new RangeError(`${programId} ${kind}: at least one slot required`);
      }
      for (const slot of template.slots) {
        validateSlot(slot, `${programId} ${kind} slot`);
        if (slotIds.has(slot.slotId)) throw new RangeError(`duplicate slotId ${slot.slotId}`);
        slotIds.add(slot.slotId);
      }
    }
  }
  const flagship = config.programs.flagship;
  if (flagship.kind !== "lifelong" || (flagship.sessionKinds ?? []).join(",") !== "push,pull,legs") {
    throw new RangeError("flagship must be lifelong push/pull/legs");
  }
  if (flagship.durationsMin.join(",") !== "30,60" || flagship.firstBlockWeeks !== 4) {
    throw new RangeError("flagship durations 30/60 and first block 4 weeks");
  }
  rejectUnknown(flagship.trialRelationship, ["status", "terms"], "flagship trialRelationship");
  if (flagship.trialRelationship.status === "gated-open" &&
      flagship.trialRelationship.terms !== null) {
    throw new RangeError("gated trial relationship must carry no terms");
  }
  const starter = config.programs.starter;
  if (starter.kind !== "fixed-term" || starter.weeks !== 6 || starter.sessionsTotal !== 18 ||
      starter.durationsMin.join(",") !== "30") {
    throw new RangeError("starter must be 6 weeks, 18 sessions, 30 minutes");
  }
  rejectUnknown(starter.completion, ["requiredFullSessions", "partialCounts"], "starter completion");
  if (starter.completion.requiredFullSessions !== 18 || starter.completion.partialCounts !== false) {
    throw new RangeError("starter completion is the 18th full session; partial never counts");
  }
  rejectUnknown(starter.placement, ["status", "shape", "audience"], "starter placement");
  if (starter.placement.status === "open" && starter.placement.shape !== null) {
    throw new RangeError("open starter placement shape must stay null");
  }
  rejectUnknown(starter.completer, ["status", "eligibility", "priceSource"], "starter completer");
  if (starter.completer.status === "open-not-decided" && starter.completer.eligibility !== null) {
    throw new RangeError("open completer eligibility must stay null/gated");
  }
  return config;
}

export function programOf(config, programId) {
  validateTemplateConfig(config);
  const program = config.programs[programId];
  if (!program) throw new RangeError(`unknown program: ${programId}`);
  return program;
}

// Price only via resolver seam. Null/gated unless a resolver reports a
// decided price; an open/undecided resolver can never produce a price.
export function resolvePrice(resolver, programId) {
  if (resolver === null || resolver === undefined) {
    return { programId, priceMinor: null, currency: null, status: "gated-null" };
  }
  const result = typeof resolver === "function" ? resolver(programId) : resolver[programId];
  if (result === null || result === undefined) {
    return { programId, priceMinor: null, currency: null, status: "gated-null" };
  }
  rejectUnknown(result, ["priceMinor", "currency", "status"], "price resolver result");
  if (result.status !== "decided") {
    if (result.priceMinor !== null && result.priceMinor !== undefined) {
      throw new RangeError("undecided price resolver must not carry a price");
    }
    return { programId, priceMinor: null, currency: null, status: result.status ?? "gated-null" };
  }
  if (!Number.isSafeInteger(result.priceMinor) || result.priceMinor < 0 ||
      typeof result.currency !== "string" || result.currency.length === 0) {
    throw new RangeError("decided price needs non-negative integer priceMinor and currency");
  }
  return { programId, priceMinor: result.priceMinor, currency: result.currency, status: "decided" };
}

// Completeness is fail-closed and names every missing seam.
export function templateCompleteness(config, programId, resolver = null) {
  const program = programOf(config, programId);
  const missingSeams = [];
  for (const template of Object.values(program.sessionTemplates)) {
    for (const slot of template.slots) {
      for (const field of CONTENT_FIELDS) {
        if (slot[field] === null) {
          missingSeams.push({ slotId: slot.slotId, field, seam: `${slot.slotId}.${field}` });
        }
      }
    }
  }
  const contentComplete = missingSeams.length === 0;
  const price = resolvePrice(resolver, programId);
  const sellable = contentComplete && price.priceMinor !== null;
  return {
    programId,
    contentComplete,
    trainable: contentComplete,
    sellable,
    missingSeams,
    price,
    gateReasons: [
      ...(contentComplete ? [] : ["content-seams-open"]),
      ...(price.priceMinor === null ? ["price-gated-null"] : []),
    ],
  };
}

function addDays(iso, days) {
  return new Date(isoDateToUtcMs(iso) + days * DAY_MS).toISOString().slice(0, 10);
}

function requireDate(iso, label) {
  if (!isValidIsoDate(iso)) throw new RangeError(`${label} must be a valid YYYY-MM-DD date`);
  return iso;
}

function requireDays(days) {
  if (!Array.isArray(days) || days.length !== 3 || new Set(days).size !== 3 ||
      days.some((d) => !Number.isSafeInteger(d) || d < 0 || d > 6)) {
    throw new RangeError("days must be any 3 unique day ids in 0..6");
  }
  return [...days].sort((a, b) => a - b);
}

// Rest-day gaps between consecutive sessions (cyclic), in session order.
export function scheduleAssessment(config, programId, days) {
  const program = programOf(config, programId);
  const sorted = requireDays(days);
  const kinds = programId === "flagship" ? program.sessionKinds : ["starter", "starter", "starter"];
  const gaps = sorted.map((day, i) => {
    const next = sorted[(i + 1) % 3] + (i === 2 ? 7 : 0);
    return { afterKind: kinds[i], restDays: next - day - 1 };
  });
  const pattern = program.schedule.recommendedGapPattern;
  const recommendationMet = gaps.every((g, i) => g.restDays === pattern[i]);
  return {
    days: sorted,
    gaps,
    recommendationMet,
    recommendationStatus: "recommendation-not-rule",
    allowed: true, // any 3 days; spacing never blocks
  };
}

function instantiateSession(config, program, { kind, weekIndex, sessionNumber, dateIso, dayId, durationMin }) {
  const template = program.sessionTemplates[kind];
  if (!template) throw new RangeError(`unknown session kind: ${kind}`);
  if (!program.durationsMin.includes(durationMin)) {
    throw new RangeError(`${program.id} duration must be one of ${program.durationsMin.join("/")}`);
  }
  return {
    sessionId: `${program.id}-w${weekIndex}-${kind}-${sessionNumber}`,
    programId: program.id,
    kind,
    weekIndex,
    sessionNumber,
    dateIso,
    dayId,
    durationMin,
    slots: template.slots.map((s) => ({ ...s, substitutes: s.substitutes?.map((x) => ({ ...x })) ?? null })),
  };
}

export function instantiateWeek(config, options) {
  rejectUnknown(options, ["programId", "weekIndex", "weekStartDateIso", "days", "durationMin"], "instantiateWeek options");
  const program = programOf(config, options.programId);
  if (!Number.isSafeInteger(options.weekIndex) || options.weekIndex < 1) {
    throw new RangeError("weekIndex must be a positive integer");
  }
  if (program.id === "starter" && options.weekIndex > program.weeks) {
    throw new RangeError("starter has exactly 6 weeks");
  }
  requireDate(options.weekStartDateIso, "weekStartDateIso");
  const days = requireDays(options.days);
  const durationMin = options.durationMin ?? program.defaultDurationMin;
  if (durationMin === null || durationMin === undefined) {
    throw new RangeError(`${program.id} duration seam: choose one of ${program.durationsMin.join("/")}`);
  }
  const kinds = program.id === "flagship" ? program.sessionKinds : ["starter", "starter", "starter"];
  const sessions = days.map((dayId, i) => instantiateSession(config, program, {
    kind: kinds[i],
    weekIndex: options.weekIndex,
    sessionNumber: program.id === "starter" ? (options.weekIndex - 1) * 3 + i + 1 : i + 1,
    dateIso: addDays(options.weekStartDateIso, dayId),
    dayId,
    durationMin,
  }));
  return {
    programId: program.id,
    weekIndex: options.weekIndex,
    weekStartDateIso: options.weekStartDateIso,
    durationMin,
    lifelong: program.id === "flagship",
    firstBlock: program.id === "flagship" ? options.weekIndex <= program.firstBlockWeeks : null,
    trialRelationship: program.id === "flagship" ? { ...program.trialRelationship } : null,
    schedule: scheduleAssessment(config, program.id, days),
    sessions,
  };
}

// Adaptation seams: equipment > level > feedback. Missing parameters or
// substitutes are named seams; nothing is invented to fill them.
export function adaptSession(config, session, inputs) {
  validateTemplateConfig(config);
  rejectUnknown(inputs, ["equipment", "level", "feedback"], "adaptation inputs");
  const adaptation = config.adaptation;
  if (!Array.isArray(inputs.equipment) ||
      inputs.equipment.some((e) => !adaptation.equipmentOptions.includes(e))) {
    throw new RangeError("equipment must list known equipment option ids");
  }
  if (!adaptation.levelOptions.includes(inputs.level)) {
    throw new RangeError("level must be a known level option id");
  }
  if (inputs.feedback !== null && inputs.feedback !== undefined &&
      !adaptation.feedbackChoices.includes(inputs.feedback)) {
    throw new RangeError("feedback must be a known feedback choice id or null");
  }
  const available = new Set(["none"]);
  for (const id of inputs.equipment) {
    available.add(id);
    for (const implied of adaptation.equipmentImplies[id] ?? []) available.add(implied);
  }
  const trace = [];
  const slots = session.slots.map((slot) => {
    if (slot.equipment === null) {
      return { ...slot, fittedContentId: null, substituted: false, seam: `${slot.slotId}.equipment` };
    }
    if (available.has(slot.equipment)) {
      return { ...slot, fittedContentId: slot.contentId, substituted: false, seam: null };
    }
    const substitute = (slot.substitutes ?? []).find((s) => available.has(s.equipment));
    if (substitute) {
      return { ...slot, fittedContentId: substitute.contentId, fittedEquipment: substitute.equipment, substituted: true, seam: null };
    }
    return { ...slot, fittedContentId: null, substituted: false, seam: `${slot.slotId}.substitutes` };
  });
  trace.push({ stage: "equipment", seams: slots.filter((s) => s.seam).map((s) => s.seam) });
  const levelParams = adaptation.levelParameters?.[inputs.level] ?? null;
  trace.push({
    stage: "level", level: inputs.level, applied: levelParams !== null,
    seam: levelParams === null ? "level-parameters" : null,
    volumeScale: levelParams?.volumeScale ?? null,
  });
  let feedbackStage = { stage: "feedback", choice: inputs.feedback ?? null, applied: false, seam: null, volumeScaleDelta: null };
  if (inputs.feedback) {
    const params = adaptation.feedbackParameters?.[inputs.feedback] ?? null;
    if (params === null) {
      feedbackStage.seam = "feedback-parameters";
    } else {
      const bound = adaptation.feedbackMaxVolumeDelta;
      feedbackStage = {
        ...feedbackStage, applied: true,
        volumeScaleDelta: Math.max(-bound, Math.min(bound, params.volumeScaleDelta ?? 0)),
      };
    }
  }
  trace.push(feedbackStage);
  return {
    sessionId: session.sessionId, kind: session.kind, slots, trace,
    seams: trace.flatMap((t) => t.seams ?? (t.seam ? [t.seam] : [])),
  };
}

// Duration toggle: same workout fitted to the day. With priority/minutes
// seams open it keeps every slot and flags the estimate owed — it never
// invents or drops exercises to fit a number.
export function fitDuration(config, session, durationMin) {
  const program = programOf(config, session.programId);
  if (!program.durationsMin.includes(durationMin)) {
    throw new RangeError(`${program.id} duration must be one of ${program.durationsMin.join("/")}`);
  }
  const estimateOwed = session.slots.some((s) => s.priority === null || s.minutes === null);
  if (estimateOwed) {
    return {
      durationMin, slots: session.slots, droppedSlotIds: [],
      estimatedMinutes: null, coreOverflow: null, estimateOwed: true,
    };
  }
  const core = session.slots.filter((s) => s.priority === "core");
  const optional = session.slots.filter((s) => s.priority !== "core");
  const coreMinutes = core.reduce((sum, s) => sum + s.minutes, 0);
  const kept = [...core];
  const dropped = [];
  let used = coreMinutes;
  for (const slot of optional) {
    if (used + slot.minutes <= durationMin) { kept.push(slot); used += slot.minutes; }
    else dropped.push(slot.slotId);
  }
  const order = new Map(session.slots.map((s, i) => [s.slotId, i]));
  kept.sort((a, b) => order.get(a.slotId) - order.get(b.slotId));
  return {
    durationMin, slots: kept, droppedSlotIds: dropped,
    estimatedMinutes: kept.reduce((sum, s) => sum + s.minutes, 0),
    coreOverflow: coreMinutes > durationMin, estimateOwed: false,
  };
}

// Last-time view-model (G88 proposed, labelled as such): last weight and
// reps for each set, plus days ago. Future facts do not exist as-of the
// given date; unknown stays null, never zero.
export function lastTimeView(history, slotId, asOfDateIso) {
  requireDate(asOfDateIso, "asOfDateIso");
  if (!Array.isArray(history)) throw new RangeError("history must be a list");
  const entries = history.map((entry) => {
    rejectUnknown(entry, ["slotId", "dateIso", "sets"], "history entry");
    requireDate(entry.dateIso, "history dateIso");
    if (!Array.isArray(entry.sets)) throw new RangeError("history sets must be a list");
    for (const set of entry.sets) {
      rejectUnknown(set, ["weight", "unit", "reps"], "history set");
      if (set.unit !== null && set.unit !== undefined && !ID_PATTERN.test(set.unit)) {
        throw new RangeError("history set unit must be null or an id");
      }
      for (const field of ["weight", "reps"]) {
        if (set[field] !== null && set[field] !== undefined &&
            (typeof set[field] !== "number" || !Number.isFinite(set[field]) || set[field] < 0)) {
          throw new RangeError(`history set ${field} must be null or a number >= 0`);
        }
      }
    }
    return entry;
  }).filter((e) => e.slotId === slotId && e.dateIso <= asOfDateIso)
    .sort((a, b) => (a.dateIso < b.dateIso ? 1 : -1));
  if (entries.length === 0) {
    return { slotId, status: "proposed-g88", hasHistory: false, dateIso: null, daysAgo: null, sets: [], seam: "last-time" };
  }
  const latest = entries[0];
  return {
    slotId,
    status: "proposed-g88",
    hasHistory: true,
    dateIso: latest.dateIso,
    daysAgo: Math.round((isoDateToUtcMs(asOfDateIso) - isoDateToUtcMs(latest.dateIso)) / DAY_MS),
    sets: latest.sets.map((set) => ({
      weight: set.weight ?? null, unit: set.unit ?? null, reps: set.reps ?? null,
    })),
    seam: null,
  };
}

export function baselineRetestSeam(config, programId, startDateIso) {
  programOf(config, programId);
  requireDate(startDateIso, "startDateIso");
  const m = config.measurement;
  return {
    programId,
    baseline: { day: m.baselineDay, dateIso: addDays(startDateIso, m.baselineDay - 1) },
    retest: { day: m.retestDay, dateIso: addDays(startDateIso, m.retestDay - 1) },
    protocolId: m.protocolId,
    laterCadence: m.laterCadence,
    status: m.protocolId === null ? "seam-owed" : "ready",
  };
}

// Ownership vs membership access seam. Unknown input stays unknown
// (null), never silently false or granted.
export function accessView(config, programId, inputs) {
  const program = programOf(config, programId);
  rejectUnknown(inputs, ["ownership", "membership", "trial"], "access inputs");
  for (const field of ["ownership", "membership", "trial"]) {
    if (inputs[field] !== null && inputs[field] !== undefined && typeof inputs[field] !== "boolean") {
      throw new RangeError(`access ${field} must be boolean or null (unknown)`);
    }
  }
  let basis = null;
  if (inputs.ownership === true) basis = "ownership";
  else if (inputs.membership === true) basis = "membership";
  else if (inputs.ownership === false && inputs.membership === false) basis = "none";
  return {
    programId,
    bases: [...program.access.bases],
    basis,
    trial: programId === "flagship"
      ? { status: program.trialRelationship.status, active: inputs.trial ?? null }
      : null,
  };
}
