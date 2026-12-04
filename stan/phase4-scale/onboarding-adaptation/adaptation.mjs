// Adaptation pipeline: equipment first, level second, feedback third.
// Pure logic, preview only. A session template is content data supplied
// by the caller: slots carry movement ids (null while exercise content
// is owed), the equipment each movement needs, named substitutes, a
// core/optional priority, and a minutes estimate. This module invents
// no movements, substitutions, sets, reps, or loads — a slot it cannot
// fit is flagged as a seam, never filled with made-up content.
import { requireValidOnboardingConfig } from "./config.mjs";

export function availableEquipment(config, chosen) {
  const available = new Set(["none"]); // bodyweight is always available
  for (const id of chosen ?? []) {
    available.add(id);
    for (const implied of config.equipmentImplies[id] ?? []) {
      available.add(implied);
    }
  }
  return available;
}

function fitEquipment(config, slots, chosen) {
  const available = availableEquipment(config, chosen);
  const changes = [];
  const fitted = slots.map((slot) => {
    if (available.has(slot.equipment)) {
      return { ...slot, fittedMovementId: slot.movementId ?? null, substituted: false, seam: null };
    }
    const substitute = (slot.substitutes ?? []).find((s) =>
      available.has(s.equipment),
    );
    if (substitute) {
      changes.push({
        slotId: slot.slotId,
        fromMovementId: slot.movementId ?? null,
        toMovementId: substitute.movementId ?? null,
        reason: "equipment",
      });
      return {
        ...slot,
        fittedMovementId: substitute.movementId ?? null,
        fittedEquipment: substitute.equipment,
        substituted: true,
        seam: null,
      };
    }
    // No known substitute for this equipment: flag, never invent one.
    changes.push({ slotId: slot.slotId, fromMovementId: slot.movementId ?? null, toMovementId: null, reason: "equipment-no-substitute" });
    return { ...slot, fittedMovementId: null, substituted: false, seam: "substitution-catalog" };
  });
  return { slots: fitted, changes };
}

export function adaptSession(config, template, inputs, feedbackChoice = null) {
  requireValidOnboardingConfig(config);
  if (!template || !Array.isArray(template.slots) || template.slots.length === 0) {
    throw new RangeError("template needs at least one slot");
  }
  if (!inputs || !Array.isArray(inputs.equipment) || !inputs.level) {
    throw new RangeError("adaptation needs fitted inputs (equipment + level)");
  }
  const trace = [];

  // 1. Equipment first.
  const equipmentStage = fitEquipment(config, template.slots, inputs.equipment);
  trace.push({ stage: "equipment", changes: equipmentStage.changes });

  // 2. Level second. Parameters are owed content: null records the seam
  // and changes nothing rather than inventing volume/load rules.
  const levelParams = config.levelParameters?.[inputs.level] ?? null;
  trace.push({
    stage: "level",
    level: inputs.level,
    applied: levelParams !== null,
    seam: levelParams === null ? "level-parameters" : null,
    volumeScale: levelParams?.volumeScale ?? null,
    guidanceCopyKey: levelParams?.guidanceCopyKey ?? null,
  });

  // 3. Feedback third. Tunes the fitted session only; it runs last so it
  // can never undo the equipment fit. Delta is bounded by config.
  let feedbackStage = { stage: "feedback", choice: feedbackChoice, applied: false, seam: null, volumeScaleDelta: null, guidanceCopyKey: null };
  if (feedbackChoice !== null) {
    if (!config.feedbackChoices.includes(feedbackChoice)) {
      throw new RangeError(`unknown feedback choice: ${feedbackChoice}`);
    }
    const params = config.feedbackParameters?.[feedbackChoice] ?? null;
    if (params === null) {
      feedbackStage.seam = "feedback-parameters";
    } else {
      const bound = config.feedbackMaxVolumeDelta;
      feedbackStage = {
        ...feedbackStage,
        applied: true,
        volumeScaleDelta: Math.max(-bound, Math.min(bound, params.volumeScaleDelta ?? 0)),
        guidanceCopyKey: params.guidanceCopyKey ?? null,
      };
    }
  }
  trace.push(feedbackStage);

  return {
    sessionId: template.sessionId ?? null,
    kind: template.kind ?? null,
    slots: equipmentStage.slots,
    trace,
    seams: trace.filter((t) => t.seam).map((t) => t.seam)
      .concat(equipmentStage.slots.filter((s) => s.seam).map((s) => s.seam)),
  };
}

// Duration toggle: same workout, fitted to the day. Core slots always
// stay (an over-budget core is flagged, never silently dropped);
// optional slots fill the remaining minutes in template order.
export function fitDuration(config, adapted, durationMin) {
  requireValidOnboardingConfig(config);
  if (!config.durationsMin.includes(durationMin)) {
    throw new RangeError(`duration must be one of ${config.durationsMin.join("/")}`);
  }
  const core = adapted.slots.filter((s) => s.priority === "core");
  const optional = adapted.slots.filter((s) => s.priority !== "core");
  const minutesOf = (slots) =>
    slots.some((s) => typeof s.minutes !== "number")
      ? null
      : slots.reduce((sum, s) => sum + s.minutes, 0);
  const coreMinutes = minutesOf(core);
  const kept = [...core];
  const dropped = [];
  let used = coreMinutes;
  for (const slot of optional) {
    if (used === null || typeof slot.minutes !== "number" || used + slot.minutes <= durationMin) {
      kept.push(slot);
      if (used !== null && typeof slot.minutes === "number") used += slot.minutes;
    } else {
      dropped.push(slot.slotId);
    }
  }
  // Template order is the session order; duration never reorders it.
  const order = new Map(adapted.slots.map((s, i) => [s.slotId, i]));
  kept.sort((a, b) => order.get(a.slotId) - order.get(b.slotId));
  return {
    durationMin,
    slots: kept,
    droppedSlotIds: dropped,
    estimatedMinutes: minutesOf(kept),
    coreOverflow: coreMinutes !== null && coreMinutes > durationMin,
    estimateOwed: minutesOf(adapted.slots) === null,
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Last-time view-model (Gavin: each exercise shows last time's weight
// and reps for each set, and how many days ago). History is tracker data
// supplied by the caller; absent data renders as seams, never invented.
export function lastTimeView(history, slotId, todayIso) {
  const today = Date.parse(`${todayIso}T00:00:00Z`);
  if (Number.isNaN(today)) throw new RangeError(`invalid date: ${todayIso}`);
  const entries = (history ?? [])
    .filter((e) => e.slotId === slotId)
    .map((e) => ({ ...e, time: Date.parse(`${e.dateIso}T00:00:00Z`) }))
    .filter((e) => !Number.isNaN(e.time) && e.time <= today)
    .sort((a, b) => b.time - a.time);
  if (entries.length === 0) {
    return {
      slotId,
      hasHistory: false,
      daysAgo: null,
      sets: [],
      seam: "last-time",
    };
  }
  const latest = entries[0];
  return {
    slotId,
    hasHistory: true,
    dateIso: latest.dateIso,
    daysAgo: Math.round((today - latest.time) / DAY_MS),
    sets: (latest.sets ?? []).map((set) => ({
      weight: set.weight ?? null,
      unit: set.unit ?? null,
      reps: set.reps ?? null,
    })),
    seam: null,
  };
}
