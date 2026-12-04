// Shared session-template engine (pure logic, preview only).
// Fail-closed: missing content => not trainable, not sellable, with
// named seams/blockers. Every nested object is deep-validated with an
// exact field set: unknown or missing fields anywhere are rejected,
// and every gated/open status is locked to its open value, so a
// decision in DECISION_QUEUE cannot be decided by flipping a status
// (or any other field) in config. Content seams accept only
// registry-issued opaque ids (reg:<kind>:<8-32 hex>) or labelled
// synthetic fixture ids (fixture:<kind>:<8-32 hex>); free authored
// names, cue text, copy, or prices cannot enter a template.
import { isValidIsoDate, isoDateToUtcMs } from "../../core/dates.mjs";

const DAY_MS = 86_400_000;
// Structural ids only (slot ids, movement patterns, option ids).
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;
// Seam ids: opaque registry/fixture ids per kind. The hex suffix
// carries no authored words, so a hyphenated exercise name (with or
// without a prefix word) can never pass as content.
const seamIdPattern = (kind) =>
  new RegExp(`^(?:reg|fixture):${kind}:[a-f0-9]{8,32}$`);
const SLOT_ID_PATTERN = /^(?:push|pull|legs|starter)\.slot-[123]$/;

const labelText = (label) => (typeof label === "string" ? label : String(label));

// Inherited-key guard for every dynamic lookup in this slice: a key
// like "__proto__", "constructor", "toString", or "hasOwnProperty"
// must never resolve through Object.prototype. Only an own property
// counts; anything else is absent (undefined), and the caller's
// allowlist check then rejects it uniformly.
const ownValue = (obj, key) =>
  obj !== null && obj !== undefined && Object.hasOwn(obj, key)
    ? obj[key] : undefined;

// The only program ids that exist. Every programId entry point
// checks this allowlist (and, at lookup sites, own-property) so an
// inherited key is uniformly RangeError "unknown program: <id>",
// never Object.prototype / a builtin function leaking downstream.
const PROGRAM_IDS = ["flagship", "starter"];
export function requireProgramId(programId) {
  if (typeof programId !== "string") {
    throw new RangeError("programId must be a string");
  }
  if (!PROGRAM_IDS.includes(programId)) {
    throw new RangeError(`unknown program: ${programId}`);
  }
  return programId;
}

// Strict plain-data clone for every entry point that clones first:
// symbol fields, array extra properties (incl. holes), non-enumerable
// fields, non-plain objects, cycles, and "__proto__" fields are
// REJECTED here, never silently dropped the way structuredClone (or
// a "__proto__" assignment, which sets the clone's prototype instead
// of adding a field) would drop them. Each property (and each array
// length) is read exactly once, and a shared reference is cloned
// once and reused, so a flipping getter is snapshotted once and the
// snapshot is what gets validated and used. Clone errors name the
// path of the offending value (e.g. config.programs.flagship.
// durationsMin) so a smuggled array property is still located.
export function clonePlain(value, label) {
  label = labelText(label);
  const active = new Set(); // in-progress: a repeat here is a cycle
  const completed = new Map(); // shared reference: clone once, reuse
  const clone = (v, path) => {
    if (v === null || typeof v !== "object") {
      if (typeof v === "function" || typeof v === "symbol" || typeof v === "bigint") {
        throw new RangeError(`${path} must be plain cloneable data`);
      }
      return v;
    }
    if (completed.has(v)) return completed.get(v);
    if (active.has(v)) {
      throw new RangeError(`${path} must be plain cloneable data (circular data rejected)`);
    }
    active.add(v);
    try {
      let out;
      if (Array.isArray(v)) {
        const length = v.length; // read exactly once
        const keys = Reflect.ownKeys(v);
        if (keys.length !== length + 1) {
          throw new RangeError(`${path}: array extra properties/holes rejected`);
        }
        for (const key of keys) {
          if (key === "length") continue;
          if (typeof key !== "string" || !/^(0|[1-9]\d*)$/.test(key) ||
              Number(key) >= length ||
              !Object.getOwnPropertyDescriptor(v, key)?.enumerable) {
            throw new RangeError(`${path}: unknown field "${String(key)}" rejected`);
          }
        }
        out = Array.from({ length }, (_, i) => clone(v[i], `${path}[${i}]`));
      } else {
        const proto = Object.getPrototypeOf(v);
        if (proto !== Object.prototype && proto !== null) {
          throw new RangeError(`${path} must be plain cloneable data`);
        }
        out = {};
        for (const key of Reflect.ownKeys(v)) {
          if (typeof key !== "string" || key === "__proto__" ||
              !Object.getOwnPropertyDescriptor(v, key)?.enumerable) {
            throw new RangeError(`${path}: unknown field "${String(key)}" rejected`);
          }
          out[key] = clone(v[key], `${path}.${key}`);
        }
      }
      completed.set(v, out);
      return out;
    } finally {
      active.delete(v);
    }
  };
  return clone(value, label);
}

function deepFreeze(value, seen = new Set()) {
  if (value !== null && typeof value === "object" && !seen.has(value)) {
    seen.add(value);
    for (const child of Object.values(value)) deepFreeze(child, seen);
    Object.freeze(value);
  }
  return value;
}

// The allowed/field list is itself an input: snapshot it strict-once
// too, so a flipping element getter cannot admit one key and then
// reject (or admit) the next under a different list.
function snapshotFieldList(fields, label) {
  const snapshot = clonePlain(fields, `${label} field list`);
  if (!Array.isArray(snapshot) ||
      snapshot.some((field) => typeof field !== "string")) {
    throw new RangeError(`${label}: field list must be a list of field names`);
  }
  return snapshot;
}

function rejectUnknownSnapshot(obj, allowedSnapshot, label) {
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) {
    throw new RangeError(`${label} must be an object`);
  }
  const proto = Object.getPrototypeOf(obj);
  if (proto !== Object.prototype && proto !== null) {
    throw new RangeError(`${label} must be a plain object`);
  }
  // Reflect.ownKeys also catches symbol and non-enumerable fields.
  for (const key of Reflect.ownKeys(obj)) {
    if (typeof key !== "string" || !allowedSnapshot.includes(key)) {
      throw new RangeError(`${label}: unknown field "${String(key)}" rejected`);
    }
  }
  return obj;
}

// Exported direct entry: snapshot obj and the field list once at
// entry and return the snapshot, never the caller's live object, so
// no caller can validate one read and use a flipped second read.
export function rejectUnknown(obj, allowed, label) {
  label = labelText(label);
  const objSnapshot = clonePlain(obj, label);
  const allowedSnapshot = snapshotFieldList(allowed, label);
  return rejectUnknownSnapshot(objSnapshot, allowedSnapshot, label);
}

// Canonical JSON (sorted keys) for deep-equality ties: key order in
// the caller's objects never changes the comparison result.
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value).sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

// Exact shape: no unknown fields, no missing/undefined fields.
// Snapshots obj and the field list once at entry and returns the
// snapshot (see rejectUnknown), so validation and any later use of
// the returned value see exactly the same single read.
export function requireExactFields(obj, fields, label) {
  label = labelText(label);
  const objSnapshot = clonePlain(obj, label);
  const fieldsSnapshot = snapshotFieldList(fields, label);
  rejectUnknownSnapshot(objSnapshot, fieldsSnapshot, label);
  for (const field of fieldsSnapshot) {
    if (!Object.hasOwn(objSnapshot, field) || objSnapshot[field] === undefined) {
      throw new RangeError(`${label}: missing field "${field}" rejected`);
    }
  }
  return objSnapshot;
}

function requireExactValue(actual, expected, label) {
  const same = Array.isArray(expected)
    ? Array.isArray(actual) && actual.length === expected.length &&
      // No extra properties smuggled on the array itself.
      Reflect.ownKeys(actual).length === expected.length + 1 &&
      actual.every((v, i) => v === expected[i])
    : actual === expected;
  if (!same) {
    throw new RangeError(
      `${label} must stay ${JSON.stringify(expected)} (gated/open decisions cannot be decided via config)`,
    );
  }
}

function requireSeamId(value, kind, label) {
  if (typeof value !== "string" || !seamIdPattern(kind).test(value)) {
    throw new RangeError(
      `${label} must be null (seam) or a registry-issued id reg:${kind}:<hex> ` +
      `(fixture:${kind}:<hex> for synthetic fixture), never authored text`,
    );
  }
}

const SLOT_FIELDS = [
  "slotId", "movementPattern", "contentId", "cueId", "demoId", "equipment",
  "substitutes", "priority", "sets", "reps", "restSeconds", "minutes",
];
const CONTENT_FIELDS = [
  "contentId", "cueId", "demoId", "equipment", "substitutes", "priority",
  "sets", "reps", "restSeconds", "minutes",
];
const EQUIPMENT_OPTIONS = ["none", "bands", "dumbbells", "gym"];
const LEVEL_OPTIONS = ["starting", "some-experience", "experienced"];
const FEEDBACK_CHOICES = ["too-hard", "about-right", "too-easy"];

function validateSlot(slot, label, equipmentOptions) {
  requireExactFields(slot, SLOT_FIELDS, label);
  if (typeof slot.slotId !== "string" || !SLOT_ID_PATTERN.test(slot.slotId)) {
    throw new RangeError(`${label}: slotId must be a structural slot id`);
  }
  if (typeof slot.movementPattern !== "string" || !ID_PATTERN.test(slot.movementPattern)) {
    throw new RangeError(`${label}: movementPattern must be a structural id`);
  }
  for (const [field, kind] of [["contentId", "content"], ["cueId", "cue"], ["demoId", "demo"]]) {
    if (slot[field] !== null) requireSeamId(slot[field], kind, `${label}: ${field}`);
  }
  if (slot.equipment !== null && !equipmentOptions.includes(slot.equipment)) {
    throw new RangeError(`${label}: equipment must be null (seam) or a known equipment option id`);
  }
  if (slot.substitutes !== null) {
    // Degenerate completeness is rejected: a filled substitutes seam
    // must name at least one substitute, never an empty list.
    if (!Array.isArray(slot.substitutes) || slot.substitutes.length === 0 ||
        Reflect.ownKeys(slot.substitutes).length !== slot.substitutes.length + 1) {
      throw new RangeError(`${label}: substitutes must be null (seam) or a non-empty list`);
    }
    const seen = new Set();
    for (const sub of slot.substitutes) {
      requireExactFields(sub, ["contentId", "equipment"], `${label} substitute`);
      requireSeamId(sub.contentId, "content", `${label}: substitute contentId`);
      if (!equipmentOptions.includes(sub.equipment)) {
        throw new RangeError(`${label}: substitute equipment must be a known equipment option id`);
      }
      if (sub.contentId === slot.contentId) {
        throw new RangeError(`${label}: substitute contentId must differ from the slot contentId`);
      }
      if (seen.has(sub.contentId)) {
        throw new RangeError(`${label}: duplicate substitute contentId rejected`);
      }
      seen.add(sub.contentId);
    }
  }
  if (slot.priority !== null && !["core", "optional"].includes(slot.priority)) {
    throw new RangeError(`${label}: priority must be null, core, or optional`);
  }
  if (slot.sets !== null &&
      (!Number.isSafeInteger(slot.sets) || slot.sets < 1 || slot.sets > 20)) {
    throw new RangeError(`${label}: sets must be null (seam) or an integer in 1..20`);
  }
  if (slot.reps !== null) requireSeamId(slot.reps, "reps", `${label}: reps`);
  // Degenerate zeroes are rejected: a filled duration/rest seam must
  // be a positive, bounded number (minutes 0 never completes).
  if (slot.restSeconds !== null &&
      (typeof slot.restSeconds !== "number" || !Number.isFinite(slot.restSeconds) ||
       slot.restSeconds <= 0 || slot.restSeconds > 3600)) {
    throw new RangeError(`${label}: restSeconds must be null (seam) or a number in (0, 3600]`);
  }
  if (slot.minutes !== null &&
      (typeof slot.minutes !== "number" || !Number.isFinite(slot.minutes) ||
       slot.minutes <= 0 || slot.minutes > 180)) {
    throw new RangeError(`${label}: minutes must be null (seam) or a number in (0, 180]`);
  }
}

function validateAdaptation(adaptation) {
  requireExactFields(adaptation, [
    "order", "equipmentOptions", "equipmentImplies", "levelOptions",
    "levelParameters", "feedbackChoices", "feedbackParameters",
    "feedbackMaxVolumeDelta",
  ], "adaptation");
  requireExactValue(adaptation.order, ["equipment", "level", "feedback"], "adaptation order");
  requireExactValue(adaptation.equipmentOptions, EQUIPMENT_OPTIONS, "adaptation equipmentOptions");
  requireExactValue(adaptation.levelOptions, LEVEL_OPTIONS, "adaptation levelOptions");
  requireExactValue(adaptation.feedbackChoices, FEEDBACK_CHOICES, "adaptation feedbackChoices");
  // Implications are shape-checked and locked to the structural set:
  // only gym implies lesser equipment; nothing else can be smuggled
  // in (no "none implies gym", no authored option ids, no extras).
  const implies = adaptation.equipmentImplies;
  if (implies === null || typeof implies !== "object" || Array.isArray(implies)) {
    throw new RangeError("adaptation equipmentImplies must be an object");
  }
  requireExactFields(implies, ["gym"], "adaptation equipmentImplies");
  if (!Array.isArray(implies.gym) ||
      Reflect.ownKeys(implies.gym).length !== implies.gym.length + 1 ||
      implies.gym.some((e) => !EQUIPMENT_OPTIONS.includes(e)) ||
      new Set(implies.gym).size !== implies.gym.length) {
    throw new RangeError("adaptation equipmentImplies.gym must list unique known equipment option ids");
  }
  requireExactValue([...implies.gym].sort(), ["bands", "dumbbells", "none"],
    "adaptation equipmentImplies.gym");
  // Feedback bound itself is bounded: finite, positive, never above
  // the decided 0.25 cap (NaN/Infinity/negative/huge all rejected).
  const bound = adaptation.feedbackMaxVolumeDelta;
  if (typeof bound !== "number" || !Number.isFinite(bound) || bound <= 0 || bound > 0.25) {
    throw new RangeError("adaptation feedbackMaxVolumeDelta must be a finite number in (0, 0.25]");
  }
  validateAdaptationParameters(adaptation.levelParameters, LEVEL_OPTIONS,
    "levelParameters", "volumeScale",
    (v) => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 2,
    "a finite number in (0, 2]");
  validateAdaptationParameters(adaptation.feedbackParameters, FEEDBACK_CHOICES,
    "feedbackParameters", "volumeScaleDelta",
    (v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= bound,
    `a finite number within +/-feedbackMaxVolumeDelta (${bound})`);
}

function validateAdaptationParameters(params, optionIds, label, numericField, inBounds, boundText) {
  if (params === null) return; // seam: parameters owed
  if (typeof params !== "object" || Array.isArray(params)) {
    throw new RangeError(`${label} must be null (seam) or an object`);
  }
  // Keys are option ids only; an authored key is an unknown field.
  rejectUnknown(params, optionIds, label);
  for (const [optionId, entry] of Object.entries(params)) {
    requireExactFields(entry, [numericField, "guidanceCopyKey"], `${label}.${optionId}`);
    if (!inBounds(entry[numericField])) {
      throw new RangeError(`${label}.${optionId} ${numericField} must be ${boundText}`);
    }
    if (entry.guidanceCopyKey !== null) {
      requireSeamId(entry.guidanceCopyKey, "copy", `${label}.${optionId} guidanceCopyKey`);
    }
  }
}

const FLAGSHIP_FIELDS = [
  "id", "kind", "sessionsPerWeek", "sessionKinds", "schedule",
  "durationsMin", "defaultDurationMin", "firstBlockWeeks",
  "trialRelationship", "access", "price", "founder", "claim",
  "sessionTemplates", "slotCountStatus",
];
const STARTER_FIELDS = [
  "id", "kind", "weeks", "sessionsTotal", "sessionsPerWeek", "schedule",
  "durationsMin", "defaultDurationMin", "completion", "placement",
  "completer", "access", "price", "founder", "claim",
  "sessionTemplates", "slotCountStatus",
];
const TEMPLATE_KINDS = {
  flagship: ["push", "pull", "legs"],
  starter: ["starter"],
};

function templateKindsFor(programId) {
  requireProgramId(programId);
  const kinds = ownValue(TEMPLATE_KINDS, programId);
  if (!kinds) throw new RangeError(`unknown program: ${programId}`);
  return kinds;
}

function validateSchedule(schedule, programId) {
  requireExactFields(schedule, [
    "anyThreeDays", "recommendationStatus", "recommendedRestDaysAfter",
    "recommendedGapPattern", "minWeekStartGapDays",
  ], `${programId} schedule`);
  requireExactValue(schedule.anyThreeDays, true, `${programId} schedule anyThreeDays`);
  requireExactValue(schedule.recommendationStatus, "recommendation-not-rule",
    `${programId} schedule recommendationStatus`);
  const expectedRest = programId === "flagship"
    ? { push: 1, pull: 1, legs: 2 } : { starter: 1 };
  // Exact keys and values: an extra field inside
  // recommendedRestDaysAfter (or a changed rest count) is rejected.
  requireExactFields(schedule.recommendedRestDaysAfter,
    Object.keys(expectedRest), `${programId} schedule recommendedRestDaysAfter`);
  for (const [kind, days] of Object.entries(expectedRest)) {
    requireExactValue(ownValue(schedule.recommendedRestDaysAfter, kind), days,
      `${programId} schedule recommendedRestDaysAfter.${kind}`);
  }
  requireExactValue(schedule.recommendedGapPattern, [1, 1, 2],
    `${programId} schedule recommendedGapPattern`);
  if (!Number.isSafeInteger(schedule.minWeekStartGapDays) ||
      schedule.minWeekStartGapDays < 7) {
    throw new RangeError(
      `${programId}: schedule minWeekStartGapDays must be an integer >= 7 (weeks cannot compress)`);
  }
}

function validateGateObjects(program, programId) {
  requireExactFields(program.access, ["bases", "status"], `${programId} access`);
  requireExactValue(program.access.bases, ["ownership", "membership"],
    `${programId} access bases`);
  requireExactValue(program.access.status, "seam", `${programId} access status`);
  requireExactFields(program.price, ["source", "status"], `${programId} price`);
  requireExactValue(program.price.source, "resolver", `${programId} price source`);
  requireExactValue(program.price.status, "gated-null", `${programId} price status`);
  requireExactFields(program.founder, ["status", "eligibility"], `${programId} founder`);
  requireExactValue(program.founder.status, "open-not-decided", `${programId} founder status`);
  requireExactValue(program.founder.eligibility, null, `${programId} founder eligibility`);
  requireExactFields(program.claim, ["status", "mechanics"], `${programId} claim`);
  requireExactValue(program.claim.status, "open-not-decided", `${programId} claim status`);
  requireExactValue(program.claim.mechanics, null, `${programId} claim mechanics`);
  requireExactValue(program.slotCountStatus,
    "structural-placeholder-owed-confirmation", `${programId} slotCountStatus`);
}

function validateProgram(program, programId, equipmentOptions, seenIds) {
  requireExactFields(program,
    programId === "flagship" ? FLAGSHIP_FIELDS : STARTER_FIELDS,
    `program ${programId}`);
  requireExactValue(program.id, programId, `program ${programId} id`);
  requireExactValue(program.sessionsPerWeek, 3, `${programId} sessionsPerWeek`);
  validateSchedule(program.schedule, programId);
  validateGateObjects(program, programId);
  if (programId === "flagship") {
    requireExactValue(program.kind, "lifelong", "flagship kind");
    requireExactValue(program.sessionKinds, ["push", "pull", "legs"], "flagship sessionKinds");
    requireExactValue(program.durationsMin, [30, 60], "flagship durationsMin");
    // Opening duration is an open decision: it cannot be decided by
    // filling this field in config.
    requireExactValue(program.defaultDurationMin, null, "flagship defaultDurationMin");
    requireExactValue(program.firstBlockWeeks, 4, "flagship firstBlockWeeks");
    requireExactFields(program.trialRelationship, ["status", "terms"],
      "flagship trialRelationship");
    requireExactValue(program.trialRelationship.status, "gated-open",
      "flagship trialRelationship status");
    requireExactValue(program.trialRelationship.terms, null,
      "flagship trialRelationship terms");
  } else {
    requireExactValue(program.kind, "fixed-term", "starter kind");
    requireExactValue(program.weeks, 6, "starter weeks");
    requireExactValue(program.sessionsTotal, 18, "starter sessionsTotal");
    requireExactValue(program.durationsMin, [30], "starter durationsMin");
    requireExactValue(program.defaultDurationMin, 30, "starter defaultDurationMin");
    requireExactFields(program.completion,
      ["requiredFullSessions", "partialCounts"], "starter completion");
    requireExactValue(program.completion.requiredFullSessions, 18,
      "starter completion requiredFullSessions");
    requireExactValue(program.completion.partialCounts, false,
      "starter completion partialCounts");
    requireExactFields(program.placement, ["status", "shape", "audience"],
      "starter placement");
    requireExactValue(program.placement.status, "open", "starter placement status");
    requireExactValue(program.placement.shape, null, "starter placement shape");
    requireExactValue(program.placement.audience, "quiet-beginner-or-refusal",
      "starter placement audience");
    requireExactFields(program.completer,
      ["status", "eligibility", "priceSource"], "starter completer");
    requireExactValue(program.completer.status, "open-not-decided",
      "starter completer status");
    requireExactValue(program.completer.eligibility, null,
      "starter completer eligibility");
    requireExactValue(program.completer.priceSource, "resolver",
      "starter completer priceSource");
  }
  const kinds = templateKindsFor(programId);
  requireExactFields(program.sessionTemplates, kinds, `${programId} sessionTemplates`);
  for (const kind of kinds) {
    const template = ownValue(program.sessionTemplates, kind);
    requireExactFields(template, ["kind", "slots"], `${programId} template ${kind}`);
    requireExactValue(template.kind, kind, `${programId} template ${kind} kind`);
    // Slot counts are a placeholder owed confirmation: exactly the 3
    // structural slots, in order, with structural ids/patterns.
    if (!Array.isArray(template.slots) || template.slots.length !== 3 ||
        Reflect.ownKeys(template.slots).length !== 4) {
      throw new RangeError(
        `${programId} ${kind}: exactly 3 structural slots (slot counts owed confirmation)`);
    }
    template.slots.forEach((slot, i) => {
      validateSlot(slot, `${programId} ${kind} slot`, equipmentOptions);
      requireExactValue(slot.slotId, `${kind}.slot-${i + 1}`,
        `${programId} ${kind} slot ${i + 1} slotId`);
      requireExactValue(slot.movementPattern, kind,
        `${programId} ${kind} slot ${i + 1} movementPattern`);
      for (const field of ["cueId", "demoId"]) {
        if (slot[field] !== null) {
          if (seenIds[field].has(slot[field])) {
            throw new RangeError(`duplicate ${field} ${slot[field]} rejected`);
          }
          seenIds[field].add(slot[field]);
        }
      }
      // contentId uniqueness spans every slot AND every substitute in
      // every program: a substitute may not reuse another slot's (or
      // another substitute's) contentId, and vice versa.
      const contentIds = [slot.contentId,
        ...(slot.substitutes ?? []).map((sub) => sub.contentId)]
        .filter((id) => id !== null);
      for (const id of contentIds) {
        if (seenIds.contentId.has(id)) {
          throw new RangeError(`duplicate contentId ${id} rejected`);
        }
        seenIds.contentId.add(id);
      }
    });
    // Degenerate priority fill: if every priority is filled, at
    // least one slot must be core (duration fit needs a core).
    if (template.slots.every((s) => s.priority !== null) &&
        !template.slots.some((s) => s.priority === "core")) {
      throw new RangeError(`${programId} ${kind}: at least one core slot required`);
    }
  }
}

// Validates an already-snapshotted plain config. Only ever called
// on the frozen snapshot below, never on the caller's live object:
// every field below may be read many times, and those reads must
// all see the same single-read state.
function validateTemplateConfigSnapshot(config) {
  requireExactFields(config, [
    "profileId", "configKind", "copyStatus", "logging",
    "adaptation", "measurement", "programs",
  ], "config");
  requireExactValue(config.profileId, "profile-1", "profileId");
  if (!["operating-template", "synthetic-fixture"].includes(config.configKind)) {
    throw new RangeError("configKind must be operating-template or synthetic-fixture");
  }
  requireExactValue(config.copyStatus, "owed", "copyStatus");
  requireExactFields(config.logging, ["minRepsPerFullSet"], "logging");
  if (!Number.isSafeInteger(config.logging.minRepsPerFullSet) ||
      config.logging.minRepsPerFullSet < 1) {
    throw new RangeError("logging minRepsPerFullSet must be an integer >= 1 (reps 0 never counts as full)");
  }
  validateAdaptation(config.adaptation);
  const measurement = requireExactFields(config.measurement, [
    "baselineDay", "retestDay", "protocolId", "laterCadence",
  ], "measurement");
  requireExactValue(measurement.baselineDay, 1, "measurement baselineDay");
  requireExactValue(measurement.retestDay, 42, "measurement retestDay");
  if (measurement.protocolId !== null) {
    requireSeamId(measurement.protocolId, "protocol", "measurement protocolId");
  }
  if (measurement.laterCadence !== null) {
    requireSeamId(measurement.laterCadence, "cadence", "measurement laterCadence");
  }
  requireExactFields(config.programs, ["flagship", "starter"], "programs");
  const seenIds = { contentId: new Set(), cueId: new Set(), demoId: new Set() };
  for (const programId of PROGRAM_IDS) {
    validateProgram(ownValue(config.programs, programId), programId,
      config.adaptation.equipmentOptions, seenIds);
  }
  // Synthetic labelling is tied to the ids themselves: fixture ids
  // require the synthetic label, and the synthetic label requires
  // every content seam filled with a fixture id. Neither direction
  // can be flipped to disguise fixture wiring as operating content
  // (or operating seams as synthetic).
  const seamIds = [];
  for (const program of Object.values(config.programs)) {
    for (const template of Object.values(program.sessionTemplates)) {
      for (const slot of template.slots) {
        for (const field of ["contentId", "cueId", "demoId", "reps"]) {
          if (slot[field] !== null) seamIds.push(slot[field]);
        }
        for (const sub of slot.substitutes ?? []) seamIds.push(sub.contentId);
      }
    }
  }
  for (const id of [measurement.protocolId, measurement.laterCadence]) {
    if (id !== null) seamIds.push(id);
  }
  for (const params of [config.adaptation.levelParameters, config.adaptation.feedbackParameters]) {
    for (const entry of Object.values(params ?? {})) {
      if (entry.guidanceCopyKey !== null) seamIds.push(entry.guidanceCopyKey);
    }
  }
  const hasFixtureIds = seamIds.some((id) => id.startsWith("fixture:"));
  if (hasFixtureIds && config.configKind !== "synthetic-fixture") {
    throw new RangeError("fixture seam ids require configKind synthetic-fixture");
  }
  if (config.configKind === "synthetic-fixture" &&
      seamIds.some((id) => id.startsWith("reg:"))) {
    throw new RangeError("synthetic-fixture config must not carry registry seam ids");
  }
  if (config.configKind === "synthetic-fixture") {
    const allFixtureFilled = Object.values(config.programs).every((program) =>
      Object.values(program.sessionTemplates).every((template) =>
        template.slots.every((slot) =>
          ["contentId", "cueId", "demoId", "reps"].every(
            (field) => typeof slot[field] === "string" && slot[field].startsWith("fixture:")))));
    if (!allFixtureFilled) {
      throw new RangeError(
        "synthetic-fixture config must fill every content seam with fixture ids");
    }
  }
}

// Direct entry: snapshot/clone the caller's config exactly once,
// deep-freeze that snapshot, validate the frozen snapshot, and
// RETURN the frozen snapshot. Each getter on the caller's config
// (configKind, programs, copyStatus, nested fields, shared
// references) is read exactly once, so a flipping getter can never
// mix two config states into a validation that neither state would
// pass alone (e.g. synthetic-fixture label over operating programs,
// or a decided copyStatus that flips to owed on the second read):
// the first-read state is the whole validation, and a first-read
// mixture throws. Returning the frozen snapshot (not the caller's
// live object) keeps the API safe for callers that use the result;
// callers that ignore the result are unaffected.
export function validateTemplateConfig(config) {
  const snapshot = deepFreeze(clonePlain(config, "config"));
  validateTemplateConfigSnapshot(snapshot);
  return snapshot;
}

// Deep-clone + deep-freeze + validate a config snapshot: exactly
// validateTemplateConfig. Used by every other entry point so
// post-entry mutation of the caller's config has no effect.
export function frozenConfigSnapshot(config) {
  return validateTemplateConfig(config);
}

// programId must be a plain string id on the flagship/starter
// allowlist, looked up own-property only: an object with a flipping
// toPrimitive conversion must never look up one program and then
// compare as another, and an inherited key must never resolve to
// Object.prototype or a builtin function.
function programFromSnapshot(configSnapshot, programId) {
  requireProgramId(programId);
  const program = ownValue(configSnapshot.programs, programId);
  if (!program) throw new RangeError(`unknown program: ${programId}`);
  return program;
}

// Synthetic labelling derived from config (validated label + ids),
// never hardcoded per screen. Reads a frozen snapshot, so configKind
// is read exactly once: a flipping configKind getter cannot pass
// validation as synthetic-fixture and then relabel the fixture as
// operating (or vice versa) on a second read.
export function isSyntheticConfig(config) {
  return frozenConfigSnapshot(config).configKind === "synthetic-fixture";
}

export function programOf(config, programId) {
  return programFromSnapshot(frozenConfigSnapshot(config), programId);
}

// Price only via resolver seam. Null/gated unless a resolver reports a
// decided price; an open/undecided resolver can never produce a price,
// a decided price is never zero, and currency is an ISO-style code,
// never authored text.
export function resolvePrice(resolver, programId) {
  // Allowlist before any resolver call/lookup: an inherited key is
  // unknown program here too, and a resolver function is never
  // invoked for a program that does not exist.
  requireProgramId(programId);
  if (resolver === null || resolver === undefined) {
    return { programId, priceMinor: null, currency: null, status: "gated-null" };
  }
  let result = typeof resolver === "function"
    ? resolver(programId) : ownValue(resolver, programId);
  if (result === null || result === undefined) {
    return { programId, priceMinor: null, currency: null, status: "gated-null" };
  }
  const snapshot = clonePlain(result, "price resolver result");
  rejectUnknown(snapshot, ["priceMinor", "currency", "status"], "price resolver result");
  result = { priceMinor: null, currency: null, ...snapshot };
  if (!["decided", "gated-null", "open", "open-not-decided"].includes(result.status)) {
    throw new RangeError("price resolver status must be decided, gated-null, open, or open-not-decided");
  }
  if (result.status !== "decided") {
    if (result.priceMinor !== null || result.currency !== null) {
      throw new RangeError("undecided price resolver must not carry a price or currency");
    }
    return { programId, priceMinor: null, currency: null, status: result.status };
  }
  if (!Number.isSafeInteger(result.priceMinor) || result.priceMinor <= 0) {
    throw new RangeError("decided price needs a positive integer priceMinor (price 0 rejected)");
  }
  if (typeof result.currency !== "string" || !/^[A-Z]{3}$/.test(result.currency)) {
    throw new RangeError("decided price currency must be a 3-letter ISO-style code, never authored text");
  }
  return { programId, priceMinor: result.priceMinor, currency: result.currency, status: "decided" };
}

function adaptationComplete(config) {
  const { levelParameters, feedbackParameters } = config.adaptation;
  const covers = (params, optionIds) => params !== null &&
    optionIds.every((id) => ownValue(params, id) && ownValue(params, id).guidanceCopyKey !== null);
  return covers(levelParameters, LEVEL_OPTIONS) &&
    covers(feedbackParameters, FEEDBACK_CHOICES);
}

// Completeness is fail-closed and names every missing seam. Sellable
// is true only when EVERY gate is closed — content, price, copy,
// adaptation, measurement, access, founder/claim, slot-count, and
// the program's own gated decisions — otherwise false with every
// blocker named. (Validation currently locks those decisions open,
// so sellable cannot be reached by editing config at all.)
export function templateCompleteness(config, programId, resolver = null) {
  config = frozenConfigSnapshot(config);
  const program = programFromSnapshot(config, programId);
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
  const synthetic = config.configKind === "synthetic-fixture";
  const sellableBlockers = [
    ...(synthetic ? ["synthetic-fixture-not-sellable"] : []),
    ...(contentComplete ? [] : ["content-seams-open"]),
    ...(price.priceMinor === null ? ["price-gated-null"] : []),
    ...(config.copyStatus === "owed" ? ["copy-owed"] : []),
    ...(adaptationComplete(config) ? [] : ["adaptation-parameters-owed"]),
    ...(config.measurement.protocolId === null || config.measurement.laterCadence === null
      ? ["measurement-protocol-owed"] : []),
    ...(program.access.status === "seam" ? ["access-basis-seam"] : []),
    ...(program.founder.status === "open-not-decided" ? ["founder-eligibility-open"] : []),
    ...(program.claim.status === "open-not-decided" ? ["claim-mechanics-open"] : []),
    ...(program.slotCountStatus === "structural-placeholder-owed-confirmation"
      ? ["slot-count-placeholder"] : []),
    ...(program.id === "flagship" && program.trialRelationship.status === "gated-open"
      ? ["trial-relationship-gated-open"] : []),
    ...(program.id === "flagship" && program.defaultDurationMin === null
      ? ["flagship-default-duration-open"] : []),
    ...(program.id === "starter" && program.placement.status === "open"
      ? ["starter-placement-open"] : []),
    ...(program.id === "starter" && program.completer.status === "open-not-decided"
      ? ["starter-completer-open"] : []),
  ];
  return {
    programId: program.id,
    synthetic,
    contentComplete,
    trainable: contentComplete,
    contentPriceReady: contentComplete && price.priceMinor !== null,
    sellable: sellableBlockers.length === 0,
    sellableBlockers,
    missingSeams,
    price,
    gateReasons: sellableBlockers,
  };
}

function addDays(iso, days) {
  return new Date(isoDateToUtcMs(iso) + days * DAY_MS).toISOString().slice(0, 10);
}

function requireDate(iso, label) {
  if (!isValidIsoDate(iso)) throw new RangeError(`${label} must be a valid YYYY-MM-DD date`);
  return iso;
}

// Day offsets, not weekday ids: offset 0 is the weekStartDateIso
// itself, offset 6 is six days later. Any 3 unique offsets in 0..6;
// kinds are assigned in offset order. (With a Monday week start,
// offsets 0/2/4 land Mon/Wed/Fri, but no weekday is assumed here.)
function requireDayOffsets(dayOffsets) {
  if (!Array.isArray(dayOffsets) || dayOffsets.length !== 3 ||
      Reflect.ownKeys(dayOffsets).length !== 4 ||
      new Set(dayOffsets).size !== 3 ||
      dayOffsets.some((d) => !Number.isSafeInteger(d) || d < 0 || d > 6)) {
    throw new RangeError("dayOffsets must be any 3 unique day offsets in 0..6");
  }
  return [...dayOffsets].sort((a, b) => a - b);
}

// Rest-day gaps between consecutive sessions (cyclic), in session order.
// dayOffsets is strict-cloned exactly once at entry, before any
// validation or use: element getters are read once, so a sequence
// that flips valid -> duplicate/out-of-range (or the reverse) can
// never validate one list and assess another (negative rest gaps);
// the first-read list is assessed, or throws. Extra/symbol
// properties and holes on the list reject in the strict clone.
export function scheduleAssessment(config, programId, dayOffsets) {
  const dayOffsetsSnapshot = clonePlain(dayOffsets, "dayOffsets");
  config = frozenConfigSnapshot(config);
  const program = programFromSnapshot(config, programId);
  const sorted = requireDayOffsets(dayOffsetsSnapshot);
  const kinds = program.id === "flagship" ? program.sessionKinds : ["starter", "starter", "starter"];
  const gaps = sorted.map((offset, i) => {
    const next = sorted[(i + 1) % 3] + (i === 2 ? 7 : 0);
    return { afterKind: kinds[i], restDays: next - offset - 1 };
  });
  const pattern = program.schedule.recommendedGapPattern;
  const recommendationMet = gaps.every((g, i) => g.restDays === pattern[i]);
  return {
    dayOffsets: sorted,
    gaps,
    recommendationMet,
    recommendationStatus: "recommendation-not-rule",
    allowed: true, // any 3 offsets; spacing never blocks
  };
}

function instantiateSession(program, { kind, weekIndex, sessionNumber, dateIso, dayOffset, durationMin }) {
  const template = typeof kind === "string"
    ? ownValue(program.sessionTemplates, kind) : undefined;
  if (!template) throw new RangeError(`unknown session kind: ${String(kind)}`);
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
    dayOffset,
    durationMin,
    slots: structuredClone(template.slots),
  };
}

export function instantiateWeek(config, options) {
  config = frozenConfigSnapshot(config);
  options = clonePlain(options, "instantiateWeek options");
  rejectUnknown(options,
    ["programId", "weekIndex", "weekStartDateIso", "dayOffsets", "durationMin"],
    "instantiateWeek options");
  for (const field of ["programId", "weekIndex", "weekStartDateIso", "dayOffsets"]) {
    if (!Object.hasOwn(options, field) || options[field] === undefined) {
      throw new RangeError(`instantiateWeek options: missing field "${field}" rejected`);
    }
  }
  const program = programFromSnapshot(config, options.programId);
  if (!Number.isSafeInteger(options.weekIndex) || options.weekIndex < 1) {
    throw new RangeError("weekIndex must be a positive integer");
  }
  if (program.id === "starter" && options.weekIndex > program.weeks) {
    throw new RangeError("starter has exactly 6 weeks");
  }
  requireDate(options.weekStartDateIso, "weekStartDateIso");
  const dayOffsets = requireDayOffsets(options.dayOffsets);
  const durationMin = options.durationMin ?? program.defaultDurationMin;
  if (durationMin === null || durationMin === undefined) {
    throw new RangeError(`${program.id} duration seam: choose one of ${program.durationsMin.join("/")}`);
  }
  const kinds = program.id === "flagship" ? program.sessionKinds : ["starter", "starter", "starter"];
  const sessions = dayOffsets.map((dayOffset, i) => instantiateSession(program, {
    kind: kinds[i],
    weekIndex: options.weekIndex,
    sessionNumber: program.id === "starter" ? (options.weekIndex - 1) * 3 + i + 1 : i + 1,
    dateIso: addDays(options.weekStartDateIso, dayOffset),
    dayOffset,
    durationMin,
  }));
  return {
    programId: program.id,
    weekIndex: options.weekIndex,
    weekStartDateIso: options.weekStartDateIso,
    dayOffsets,
    durationMin,
    lifelong: program.id === "flagship",
    firstBlock: program.id === "flagship" ? options.weekIndex <= program.firstBlockWeeks : null,
    trialRelationship: program.id === "flagship" ? { ...program.trialRelationship } : null,
    schedule: scheduleAssessment(config, program.id, dayOffsets),
    sessions,
  };
}

// Session shape validation for adaptSession/fitDuration: exact fields,
// ids/kinds/numbers consistent with the template, slots exactly the
// template's structural slots. An authored session cannot smuggle
// invented slots, kinds, or extra fields into adaptation/duration fit.
const SESSION_FIELDS = [
  "sessionId", "programId", "kind", "weekIndex", "sessionNumber",
  "dateIso", "dayOffset", "durationMin", "slots",
];

export function validateSessionShape(config, session) {
  config = frozenConfigSnapshot(config);
  session = clonePlain(session, "session");
  requireExactFields(session, SESSION_FIELDS, "session");
  const program = programFromSnapshot(config, session.programId);
  const kinds = templateKindsFor(program.id);
  if (!kinds.includes(session.kind)) {
    throw new RangeError(`session kind must be one of ${kinds.join("/")}`);
  }
  if (!Number.isSafeInteger(session.weekIndex) || session.weekIndex < 1 ||
      (program.id === "starter" && session.weekIndex > program.weeks)) {
    throw new RangeError("session weekIndex out of range");
  }
  const expectedNumbers = program.id === "starter"
    ? [(session.weekIndex - 1) * 3 + 1, (session.weekIndex - 1) * 3 + 2, (session.weekIndex - 1) * 3 + 3]
    : [1, 2, 3];
  if (!expectedNumbers.includes(session.sessionNumber)) {
    throw new RangeError("session sessionNumber inconsistent with weekIndex");
  }
  requireExactValue(session.sessionId,
    `${program.id}-w${session.weekIndex}-${session.kind}-${session.sessionNumber}`,
    "session sessionId");
  requireDate(session.dateIso, "session dateIso");
  if (!Number.isSafeInteger(session.dayOffset) || session.dayOffset < 0 || session.dayOffset > 6) {
    throw new RangeError("session dayOffset must be an integer in 0..6");
  }
  if (!program.durationsMin.includes(session.durationMin)) {
    throw new RangeError(`${program.id} duration must be one of ${program.durationsMin.join("/")}`);
  }
  if (!Array.isArray(session.slots) || session.slots.length !== 3 ||
      Reflect.ownKeys(session.slots).length !== 4) {
    throw new RangeError("session slots must be the 3 structural template slots");
  }
  session.slots.forEach((slot, i) => {
    validateSlot(slot, `session slot ${i + 1}`, config.adaptation.equipmentOptions);
    requireExactValue(slot.slotId, `${session.kind}.slot-${i + 1}`,
      `session slot ${i + 1} slotId`);
    requireExactValue(slot.movementPattern, session.kind,
      `session slot ${i + 1} movementPattern`);
  });
  // Kind/number must agree: Flagship kinds are numbered in order
  // (push 1, pull 2, legs 3); a push session numbered 2 is rejected.
  if (program.id === "flagship" &&
      session.sessionNumber !== kinds.indexOf(session.kind) + 1) {
    throw new RangeError(
      `session kind/sessionNumber mismatch: ${session.kind} is session ` +
      `${kinds.indexOf(session.kind) + 1}, not ${session.sessionNumber}`);
  }
  // Core-required: fully-prioritised slots must include a core slot.
  if (session.slots.every((slot) => slot.priority !== null) &&
      !session.slots.some((slot) => slot.priority === "core")) {
    throw new RangeError("session slots: at least one core slot required");
  }
  // The session is tied to THIS config's template: slots must match
  // the config template exactly, so synthetic fixture ids can never
  // be adapted/fitted under operating config (or registry ids under
  // a synthetic config, or any other config's content).
  const template = ownValue(program.sessionTemplates, session.kind);
  if (!template || canonical(session.slots) !== canonical(template.slots)) {
    throw new RangeError(
      `session slots must match the config template for ${session.kind} ` +
      "(session tied to config; mismatched content rejected)");
  }
  return session;
}

// Adaptation seams: equipment > level > feedback. Missing parameters or
// substitutes are named seams; nothing is invented to fill them.
export function adaptSession(config, session, inputs) {
  config = frozenConfigSnapshot(config);
  // Snapshot session and inputs once at entry, before either is
  // validated, so every getter is read exactly once even when the
  // other input then throws.
  session = clonePlain(session, "session");
  inputs = clonePlain(inputs, "adaptation inputs");
  session = validateSessionShape(config, session);
  rejectUnknown(inputs, ["equipment", "level", "feedback"], "adaptation inputs");
  if (!Object.hasOwn(inputs, "equipment") || !Object.hasOwn(inputs, "level")) {
    throw new RangeError("adaptation inputs: missing field \"equipment\"/\"level\" rejected");
  }
  const adaptation = config.adaptation;
  if (!Array.isArray(inputs.equipment) ||
      Reflect.ownKeys(inputs.equipment).length !== inputs.equipment.length + 1 ||
      new Set(inputs.equipment).size !== inputs.equipment.length ||
      inputs.equipment.some((e) => !adaptation.equipmentOptions.includes(e))) {
    throw new RangeError("equipment must list unique known equipment option ids");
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
    for (const implied of ownValue(adaptation.equipmentImplies, id) ?? []) available.add(implied);
  }
  const trace = [];
  const slots = session.slots.map((slot) => {
    const copy = structuredClone(slot);
    // Every unfitted slot names its seams, including the
    // missing-content seam whenever contentId itself is owed — an
    // equipment fit with no content is still unfitted, never a
    // silent null.
    const seams = [];
    let fittedContentId = null;
    let substituted = false;
    let fittedEquipment;
    if (slot.equipment === null) {
      if (slot.contentId === null) seams.push(`${slot.slotId}.contentId`);
      seams.push(`${slot.slotId}.equipment`);
    } else if (available.has(slot.equipment)) {
      if (slot.contentId === null) seams.push(`${slot.slotId}.contentId`);
      else fittedContentId = slot.contentId;
    } else {
      const substitute = (slot.substitutes ?? []).find((s) => available.has(s.equipment));
      if (substitute) {
        fittedContentId = substitute.contentId;
        fittedEquipment = substitute.equipment;
        substituted = true;
      } else {
        if (slot.contentId === null) seams.push(`${slot.slotId}.contentId`);
        seams.push(`${slot.slotId}.substitutes`);
      }
    }
    return {
      ...copy, fittedContentId, substituted,
      ...(substituted ? { fittedEquipment } : {}),
      seam: seams[0] ?? null, seams,
    };
  });
  trace.push({ stage: "equipment", seams: slots.flatMap((s) => s.seams) });
  const levelParams = ownValue(adaptation.levelParameters, inputs.level) ?? null;
  trace.push({
    stage: "level", level: inputs.level, applied: levelParams !== null,
    seam: levelParams === null ? "level-parameters" : null,
    volumeScale: levelParams?.volumeScale ?? null,
  });
  let feedbackStage = { stage: "feedback", choice: inputs.feedback ?? null, applied: false, seam: null, volumeScaleDelta: null };
  if (inputs.feedback) {
    const params = ownValue(adaptation.feedbackParameters, inputs.feedback) ?? null;
    if (params === null) {
      feedbackStage.seam = "feedback-parameters";
    } else {
      const bound = adaptation.feedbackMaxVolumeDelta;
      feedbackStage = {
        ...feedbackStage, applied: true,
        // Validation already bounds the parameter; clamp is defense
        // in depth so the applied delta can never exceed the bound.
        volumeScaleDelta: Math.max(-bound, Math.min(bound, params.volumeScaleDelta)),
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
  config = frozenConfigSnapshot(config);
  session = validateSessionShape(config, session);
  const program = programFromSnapshot(config, session.programId);
  if (!program.durationsMin.includes(durationMin)) {
    throw new RangeError(`${program.id} duration must be one of ${program.durationsMin.join("/")}`);
  }
  const slots = structuredClone(session.slots);
  const estimateOwed = slots.some((s) => s.priority === null || s.minutes === null);
  if (estimateOwed) {
    return {
      durationMin, slots, droppedSlotIds: [],
      estimatedMinutes: null, coreOverflow: null, estimateOwed: true,
    };
  }
  const core = slots.filter((s) => s.priority === "core");
  const optional = slots.filter((s) => s.priority !== "core");
  const coreMinutes = core.reduce((sum, s) => sum + s.minutes, 0);
  const kept = [...core];
  const dropped = [];
  let used = coreMinutes;
  for (const slot of optional) {
    if (used + slot.minutes <= durationMin) { kept.push(slot); used += slot.minutes; }
    else dropped.push(slot.slotId);
  }
  const order = new Map(slots.map((s, i) => [s.slotId, i]));
  kept.sort((a, b) => order.get(a.slotId) - order.get(b.slotId));
  return {
    durationMin, slots: kept, droppedSlotIds: dropped,
    estimatedMinutes: kept.reduce((sum, s) => sum + s.minutes, 0),
    coreOverflow: coreMinutes > durationMin, estimateOwed: false,
  };
}

// Last-time view-model (G88 proposed, labelled as such): last weight and
// reps for each set, plus days ago. Future facts do not exist as-of the
// given date; unknown stays null, never zero. An entry with empty sets
// (or only null values) carries no last-time information and never
// masks earlier history. Same-date ties break deterministically on
// the canonical set content, independent of input order.
export function lastTimeView(history, slotId, asOfDateIso) {
  // Strict-clone history once at entry, before any other check:
  // element/entry getters are read once, and extra/symbol
  // properties or holes on the history list itself reject in the
  // clone instead of being pre-read here.
  history = clonePlain(history, "history");
  requireDate(asOfDateIso, "asOfDateIso");
  if (typeof slotId !== "string" || !SLOT_ID_PATTERN.test(slotId)) {
    throw new RangeError("slotId must be a structural slot id");
  }
  if (!Array.isArray(history)) {
    throw new RangeError("history must be a list");
  }
  const entries = history.map((entry) => {
    requireExactFields(entry, ["slotId", "dateIso", "sets"], "history entry");
    if (typeof entry.slotId !== "string" || !SLOT_ID_PATTERN.test(entry.slotId)) {
      throw new RangeError("history slotId must be a structural slot id");
    }
    requireDate(entry.dateIso, "history dateIso");
    if (!Array.isArray(entry.sets) ||
        Reflect.ownKeys(entry.sets).length !== entry.sets.length + 1) {
      throw new RangeError("history sets must be a list");
    }
    for (const set of entry.sets) {
      rejectUnknown(set, ["weight", "unit", "reps"], "history set");
      set.weight = set.weight ?? null;
      set.unit = set.unit ?? null;
      set.reps = set.reps ?? null;
      if (set.unit !== null && !["lb", "kg"].includes(set.unit)) {
        throw new RangeError("history set unit must be null, lb, or kg");
      }
      if (set.weight !== null &&
          (typeof set.weight !== "number" || !Number.isFinite(set.weight) || set.weight < 0)) {
        throw new RangeError("history set weight must be null or a number >= 0");
      }
      // Normalize -0 to 0: a logged zero weight is +0 everywhere
      // (output and the same-date tie-break), never negative zero.
      if (Object.is(set.weight, -0)) set.weight = 0;
      if (set.reps !== null &&
          (!Number.isSafeInteger(set.reps) || set.reps < 0)) {
        throw new RangeError("history set reps must be null or an integer >= 0");
      }
    }
    return entry;
  }).filter((e) => e.slotId === slotId && e.dateIso <= asOfDateIso &&
      e.sets.some((s) => s.weight !== null || s.reps !== null))
    .sort((a, b) => {
      if (a.dateIso !== b.dateIso) return a.dateIso < b.dateIso ? 1 : -1;
      // Canonical set content (fixed field order): the caller's key
      // order never changes the tie-break.
      const keyOf = (e) => JSON.stringify(e.sets.map((s) => [s.weight, s.unit, s.reps]));
      const keyA = keyOf(a);
      const keyB = keyOf(b);
      return keyA < keyB ? 1 : keyA > keyB ? -1 : 0;
    });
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
      weight: set.weight, unit: set.unit, reps: set.reps,
    })),
    seam: null,
  };
}

export function baselineRetestSeam(config, programId, startDateIso) {
  config = frozenConfigSnapshot(config);
  const program = programFromSnapshot(config, programId);
  requireDate(startDateIso, "startDateIso");
  const m = config.measurement;
  return {
    programId: program.id,
    baseline: { day: m.baselineDay, dateIso: addDays(startDateIso, m.baselineDay - 1) },
    retest: { day: m.retestDay, dateIso: addDays(startDateIso, m.retestDay - 1) },
    protocolId: m.protocolId,
    laterCadence: m.laterCadence,
    status: m.protocolId === null || m.laterCadence === null ? "seam-owed" : "ready",
  };
}

// Ownership vs membership access seam. Unknown input stays unknown
// (null), never silently false or granted.
export function accessView(config, programId, inputs) {
  config = frozenConfigSnapshot(config);
  // Snapshot inputs once at entry, before the program check, so
  // input getters are read exactly once even on an unknown program.
  inputs = clonePlain(inputs, "access inputs");
  const program = programFromSnapshot(config, programId);
  rejectUnknown(inputs, ["ownership", "membership", "trial"], "access inputs");
  for (const field of ["ownership", "membership", "trial"]) {
    inputs[field] = inputs[field] ?? null;
    if (inputs[field] !== null && typeof inputs[field] !== "boolean") {
      throw new RangeError(`access ${field} must be boolean or null (unknown)`);
    }
  }
  let basis = null;
  if (inputs.ownership === true) basis = "ownership";
  else if (inputs.membership === true) basis = "membership";
  else if (inputs.ownership === false && inputs.membership === false) basis = "none";
  return {
    programId: program.id,
    bases: [...program.access.bases],
    basis,
    trial: program.id === "flagship"
      ? { status: program.trialRelationship.status, active: inputs.trial }
      : null,
  };
}
