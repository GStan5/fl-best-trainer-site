// Email/contact arbitration — pure logic, preview only.
//
// Decides which queued email may go when several sequences collide for
// the same person in the same window. It decides; it never sends.
// Every queued item gets exactly one decision with reasons:
//   send  — may go now (simulated by the caller, never live here)
//   defer — held, not dropped; earliestAt says when to re-check
//   skip  — terminal; only for suppression / unsubscribe / consent
//           denied / send-gate blackout / bought-skip / duplicate /
//           expiry. Deferred is never silently dropped.
//
// Gate precedence (hard gates first, documented in README):
//   suppression > unsubscribe/consent > send gate > copy approval +
//   zero-contact CTA > deliverability gate > eligibility (bought /
//   ownership / update-live) > duplicate > due/expiry > sunset >
//   plan-update guard > caps/cooldown > collision priority.
//
// All tunables (priorities, caps, cooldowns, guards) live in config.
// Person facts are caller-asserted; blank (null) facts gate the
// decision instead of being assumed — gated data stays blank.

import { validateEmailLeadConfig } from "./config.mjs";
import {
  consentState,
  isPlainObject,
  optionalEpochMs,
  requireEpochMs,
  requireId,
  strictKeys,
  triState,
} from "./validation.mjs";

const ITEM_KEYS = [
  "id",
  "personId",
  "kind",
  "campaignId",
  "subjectId",
  "dueAt",
  "expiresAt",
  "copyApproved",
  "cta",
  "skipIfBoughtAnything",
  "skipIfBoughtBeyondPitchTarget",
  "onSkipAdvanceTo",
  "updateLive",
  "isFinalWinbackStep",
];

const PERSON_KEYS = [
  "personId",
  "marketingConsent",
  "deliveryConsent",
  "unsubscribed",
  "suppressed",
  "suppressionReason",
  "boughtAnything",
  "boughtBeyondPitchTarget",
  "silentDays",
  "ownedSubjectIds",
];

const HISTORY_KEYS = ["personId", "kind", "dedupeKey", "subjectId", "sentAt"];

// Zero-contact CTA validation seam. Exactly one CTA, resolving to a
// link with an opaque hrefRef. Reply / book-call / phone asks fail.
// No copy text is carried or inspected.
export function validateCta(config, cta) {
  const errors = [];
  if (cta === undefined || cta === null) {
    return ["cta-missing"];
  }
  const list = Array.isArray(cta) ? cta : [cta];
  if (config.cta.exactlyOne && list.length !== 1) {
    errors.push("cta-must-be-exactly-one");
  }
  for (const entry of list) {
    if (!isPlainObject(entry)) {
      errors.push("cta-entry-not-object");
      continue;
    }
    for (const key of Object.keys(entry)) {
      if (!["type", "hrefRef"].includes(key)) {
        errors.push(`cta-unknown-key-${key}`);
      }
    }
    if (config.cta.forbiddenTypes.includes(entry.type)) {
      errors.push(`cta-zero-contact-violation-${entry.type}`);
    } else if (!config.cta.allowedTypes.includes(entry.type)) {
      errors.push(`cta-type-not-allowed-${String(entry.type)}`);
    }
    if (typeof entry.hrefRef !== "string" || entry.hrefRef.trim() === "") {
      errors.push("cta-href-ref-missing");
    }
  }
  return errors;
}

function normalizeItem(config, raw, index) {
  const label = `queue[${index}]`;
  strictKeys(raw, ITEM_KEYS, label);
  const kind = requireId(raw.kind, `${label}.kind`);
  if (!config.kinds[kind]) {
    throw new TypeError(`${label}.kind: unknown kind "${kind}"`);
  }
  const item = {
    id: requireId(raw.id, `${label}.id`),
    personId: requireId(raw.personId, `${label}.personId`),
    kind,
    campaignId: requireId(raw.campaignId, `${label}.campaignId`),
    subjectId:
      raw.subjectId === undefined || raw.subjectId === null
        ? null
        : requireId(raw.subjectId, `${label}.subjectId`),
    dueAt: requireEpochMs(raw.dueAt, `${label}.dueAt`),
    expiresAt: optionalEpochMs(raw.expiresAt, `${label}.expiresAt`),
    copyApproved: triState(raw.copyApproved, `${label}.copyApproved`),
    cta: raw.cta ?? null,
    skipIfBoughtAnything: triState(
      raw.skipIfBoughtAnything,
      `${label}.skipIfBoughtAnything`,
    ),
    skipIfBoughtBeyondPitchTarget: triState(
      raw.skipIfBoughtBeyondPitchTarget,
      `${label}.skipIfBoughtBeyondPitchTarget`,
    ),
    onSkipAdvanceTo:
      raw.onSkipAdvanceTo === undefined || raw.onSkipAdvanceTo === null
        ? null
        : requireId(raw.onSkipAdvanceTo, `${label}.onSkipAdvanceTo`),
    updateLive: triState(raw.updateLive, `${label}.updateLive`),
    isFinalWinbackStep:
      triState(raw.isFinalWinbackStep, `${label}.isFinalWinbackStep`) ?? false,
  };
  if (item.expiresAt !== null && item.expiresAt < item.dueAt) {
    throw new TypeError(`${label}: expiresAt is before dueAt`);
  }
  if (kind === "plan-update" && item.subjectId === null) {
    throw new TypeError(`${label}: plan-update needs a subjectId (the plan)`);
  }
  item.dedupeKey = `${item.personId}|${item.kind}|${item.campaignId}`;
  return item;
}

function normalizePerson(raw, index) {
  const label = `persons[${index}]`;
  strictKeys(raw, PERSON_KEYS, label);
  let ownedSubjectIds = null;
  if (raw.ownedSubjectIds !== undefined && raw.ownedSubjectIds !== null) {
    if (!Array.isArray(raw.ownedSubjectIds)) {
      throw new TypeError(`${label}.ownedSubjectIds must be an array or null`);
    }
    ownedSubjectIds = raw.ownedSubjectIds.map((v, i) =>
      requireId(v, `${label}.ownedSubjectIds[${i}]`),
    );
  }
  let silentDays = null;
  if (raw.silentDays !== undefined && raw.silentDays !== null) {
    if (!Number.isInteger(raw.silentDays) || raw.silentDays < 0) {
      throw new TypeError(`${label}.silentDays must be a non-negative integer or null`);
    }
    silentDays = raw.silentDays;
  }
  return {
    personId: requireId(raw.personId, `${label}.personId`),
    marketingConsent: consentState(raw.marketingConsent, `${label}.marketingConsent`),
    deliveryConsent: consentState(raw.deliveryConsent, `${label}.deliveryConsent`),
    unsubscribed: triState(raw.unsubscribed, `${label}.unsubscribed`),
    suppressed: triState(raw.suppressed, `${label}.suppressed`),
    suppressionReason:
      raw.suppressionReason === undefined || raw.suppressionReason === null
        ? null
        : requireId(raw.suppressionReason, `${label}.suppressionReason`),
    boughtAnything: triState(raw.boughtAnything, `${label}.boughtAnything`),
    boughtBeyondPitchTarget: triState(
      raw.boughtBeyondPitchTarget,
      `${label}.boughtBeyondPitchTarget`,
    ),
    silentDays,
    ownedSubjectIds,
  };
}

function normalizeHistory(config, rawList) {
  return rawList.map((raw, index) => {
    const label = `history[${index}]`;
    strictKeys(raw, HISTORY_KEYS, label);
    const kind = requireId(raw.kind, `${label}.kind`);
    if (!config.kinds[kind]) {
      throw new TypeError(`${label}.kind: unknown kind "${kind}"`);
    }
    const personId = requireId(raw.personId, `${label}.personId`);
    const dedupeKey = requireId(raw.dedupeKey, `${label}.dedupeKey`);
    if (!dedupeKey.startsWith(`${personId}|${kind}|`)) {
      throw new TypeError(
        `${label}.dedupeKey must start with personId|kind| (no cross-person dedupe)`,
      );
    }
    if (
      kind === "plan-update" &&
      (raw.subjectId === undefined || raw.subjectId === null)
    ) {
      throw new TypeError(`${label}: plan-update history needs a subjectId`);
    }
    return {
      personId,
      kind,
      dedupeKey,
      subjectId:
        raw.subjectId === undefined || raw.subjectId === null
          ? null
          : requireId(raw.subjectId, `${label}.subjectId`),
      sentAt: requireEpochMs(raw.sentAt, `${label}.sentAt`),
    };
  });
}

const decision = (item, action, reasonCode, extra = {}) => ({
  itemId: item.id,
  personId: item.personId,
  kind: item.kind,
  campaignId: item.campaignId,
  dedupeKey: item.dedupeKey,
  action,
  terminal: action !== "defer",
  reasonCode,
  reasons: extra.reasons ?? [reasonCode],
  earliestAt: extra.earliestAt ?? null,
  advanceTo: extra.advanceTo ?? null,
  previewOnly: true,
  live: false,
});

// Hard gates and eligibility. Returns a terminal/gated decision, or
// null when the item may compete for a send slot.
function gateDecision(config, item, person, ctx) {
  const kindDef = config.kinds[item.kind];

  // Suppression blocks everything, including transactional delivery:
  // a bounced/complained address must not be mailed again.
  if (person.suppressed === true) {
    return decision(item, "skip", "suppressed", {
      reasons: [
        "suppressed",
        ...(person.suppressionReason
          ? [`suppression-reason-${person.suppressionReason}`]
          : []),
      ],
    });
  }
  if (person.suppressed === null) {
    return decision(item, "defer", "suppression-state-blank-gated");
  }

  if (kindDef.marketing) {
    if (person.unsubscribed === true) {
      return decision(item, "skip", "unsubscribed");
    }
    if (person.unsubscribed === null) {
      return decision(item, "defer", "unsubscribe-state-blank-gated");
    }
    if (person.marketingConsent === "denied") {
      return decision(item, "skip", "marketing-consent-denied");
    }
    if (person.marketingConsent === null) {
      return decision(item, "defer", "marketing-consent-blank-gated");
    }
  } else {
    // Transactional delivery of an explicitly requested item: marketing
    // unsubscribe does not cancel the request, but delivery consent is
    // still required and blank consent gates.
    if (person.deliveryConsent === "denied") {
      return decision(item, "skip", "delivery-consent-denied");
    }
    if (person.deliveryConsent === null) {
      return decision(item, "defer", "delivery-consent-blank-gated");
    }
  }

  // Marketing send gate: terminal blackout skip, never a deferral.
  if (kindDef.sendGateApplies && config.sendGate.on) {
    if (ctx.allowlistPersonIds === null) {
      return decision(item, "defer", "send-gate-allowlist-blank-gated");
    }
    if (!ctx.allowlistPersonIds.includes(item.personId)) {
      return decision(item, "skip", "skipped-not-allowlisted");
    }
  }

  // Approved words only: unapproved copy never goes, and this slice
  // carries no copy to approve — the caller asserts approval.
  if (kindDef.requiresCopyApproval && item.copyApproved !== true) {
    return decision(item, "defer", "copy-not-approved-gated");
  }

  const ctaErrors = validateCta(config, item.cta);
  if (ctaErrors.length > 0) {
    return decision(item, "defer", "cta-zero-contact-invalid", {
      reasons: ctaErrors,
    });
  }

  // Deliverability deferred: blank/blocked defers marketing, never
  // fakes readiness. Transactional delivery is exempt (config).
  if (kindDef.deliverabilityApplies && config.deliverabilityGate.appliesToMarketing) {
    const status = config.deliverabilityGate.status;
    if (status === null) {
      return decision(item, "defer", "deliverability-gate-blank-gated");
    }
    if (status === "blocked") {
      return decision(item, "defer", "deliverability-gate-blocked");
    }
  }

  // Bought/skipped logic where documented.
  if (item.skipIfBoughtAnything === true) {
    if (person.boughtAnything === true) {
      return decision(item, "skip", "skipped-already-bought", {
        advanceTo: item.onSkipAdvanceTo,
      });
    }
    if (person.boughtAnything === null) {
      return decision(item, "defer", "bought-state-blank-gated");
    }
  }
  if (item.skipIfBoughtBeyondPitchTarget === true) {
    if (person.boughtBeyondPitchTarget === true) {
      return decision(item, "skip", "skipped-bought-beyond-pitch-target", {
        advanceTo: item.onSkipAdvanceTo,
      });
    }
    if (person.boughtBeyondPitchTarget === null) {
      return decision(item, "defer", "bought-beyond-target-blank-gated");
    }
  }

  // Plan-update: only owners, only after the update is live.
  if (item.kind === "plan-update") {
    if (person.ownedSubjectIds === null) {
      return decision(item, "defer", "ownership-blank-gated");
    }
    if (!person.ownedSubjectIds.includes(item.subjectId)) {
      return decision(item, "skip", "skipped-not-owner");
    }
    if (item.updateLive === null) {
      return decision(item, "defer", "update-live-state-blank-gated");
    }
    if (item.updateLive === false) {
      return decision(item, "defer", "update-not-live-yet-held");
    }
  }

  return null;
}

export function arbitrate(config, input) {
  const configErrors = validateEmailLeadConfig(config);
  if (configErrors.length > 0) {
    throw new TypeError(`invalid config: ${configErrors.join("; ")}`);
  }
  strictKeys(
    input,
    ["now", "queue", "persons", "history", "allowlistPersonIds"],
    "input",
  );
  const now = requireEpochMs(input.now, "input.now");
  if (!Array.isArray(input.queue)) throw new TypeError("input.queue must be an array");
  if (!Array.isArray(input.persons)) {
    throw new TypeError("input.persons must be an array");
  }
  const history = normalizeHistory(config, input.history ?? []);
  for (const entry of history) {
    if (entry.sentAt > now) {
      throw new TypeError("input.history: sentAt is in the future");
    }
  }
  let allowlistPersonIds = null;
  if (input.allowlistPersonIds !== undefined && input.allowlistPersonIds !== null) {
    if (!Array.isArray(input.allowlistPersonIds)) {
      throw new TypeError("input.allowlistPersonIds must be an array or null");
    }
    allowlistPersonIds = input.allowlistPersonIds.map((v, i) =>
      requireId(v, `input.allowlistPersonIds[${i}]`),
    );
  }

  const persons = new Map();
  input.persons.forEach((raw, index) => {
    const person = normalizePerson(raw, index);
    if (persons.has(person.personId)) {
      throw new TypeError(`duplicate personId "${person.personId}"`);
    }
    persons.set(person.personId, person);
  });

  const items = input.queue.map((raw, index) => normalizeItem(config, raw, index));
  const itemIds = new Set();
  for (const item of items) {
    if (itemIds.has(item.id)) {
      throw new TypeError(`duplicate queue item id "${item.id}"`);
    }
    itemIds.add(item.id);
    if (!persons.has(item.personId)) {
      throw new TypeError(`queue item "${item.id}": unknown personId "${item.personId}"`);
    }
  }

  const sentDedupeKeys = new Set(history.map((h) => h.dedupeKey));
  const ctx = { allowlistPersonIds };

  // Deterministic collision order: priority rank, then dueAt, then id.
  const ordered = [...items].sort((a, b) => {
    const rankDiff =
      config.kinds[a.kind].priorityRank - config.kinds[b.kind].priorityRank;
    if (rankDiff !== 0) return rankDiff;
    if (a.dueAt !== b.dueAt) return a.dueAt - b.dueAt;
    return a.id < b.id ? -1 : 1;
  });

  // Marketing sends that count toward caps: history plus sends decided
  // in this run, per person.
  const marketingSendTimes = new Map();
  const noteMarketingSend = (personId, sentAt) => {
    if (!marketingSendTimes.has(personId)) marketingSendTimes.set(personId, []);
    marketingSendTimes.get(personId).push(sentAt);
  };
  for (const entry of history) {
    if (config.kinds[entry.kind].marketing) {
      noteMarketingSend(entry.personId, entry.sentAt);
    }
  }
  const planUpdateSendTimes = history
    .filter((h) => h.kind === "plan-update")
    .map((h) => ({ personId: h.personId, subjectId: h.subjectId, sentAt: h.sentAt }));

  const decisions = [];
  const seenQueuedDedupe = new Set();

  for (const item of ordered) {
    const person = persons.get(item.personId);
    const kindDef = config.kinds[item.kind];

    // Expiry trumps deferral gates: a held item that passes its expiry
    // drops instead of deferring forever behind a blank gate.
    if (item.expiresAt !== null && now > item.expiresAt) {
      decisions.push(decision(item, "skip", "expired"));
      continue;
    }
    const gated = gateDecision(config, item, person, ctx);
    if (gated) {
      decisions.push(gated);
      continue;
    }

    if (sentDedupeKeys.has(item.dedupeKey)) {
      decisions.push(decision(item, "skip", "duplicate-already-sent"));
      continue;
    }
    if (seenQueuedDedupe.has(item.dedupeKey)) {
      decisions.push(decision(item, "skip", "duplicate-queued"));
      continue;
    }
    seenQueuedDedupe.add(item.dedupeKey);

    if (now < item.dueAt) {
      decisions.push(
        decision(item, "defer", "not-due-yet", { earliestAt: item.dueAt }),
      );
      continue;
    }

    // Sunset: silent past the threshold, sequence/weekly mail defers
    // to the winback path instead of mailing a cold address.
    if (kindDef.sunsetApplies) {
      if (person.silentDays === null) {
        decisions.push(decision(item, "defer", "engagement-state-blank-gated"));
        continue;
      }
      if (person.silentDays >= config.sunset.silentDays) {
        decisions.push(decision(item, "defer", "sunset-winback-required"));
        continue;
      }
    }

    // Plan-update frequency guard: held and folded into the next one,
    // never dropped.
    if (item.kind === "plan-update") {
      const guardMs = config.planUpdateGuard.days * config.time.dayMs;
      const last = planUpdateSendTimes
        .filter((h) => h.personId === item.personId && h.subjectId === item.subjectId)
        .reduce((max, h) => Math.max(max, h.sentAt), -Infinity);
      if (last !== -Infinity && now - last < guardMs) {
        decisions.push(
          decision(item, "defer", "plan-update-frequency-guard-held", {
            earliestAt: last + guardMs,
          }),
        );
        continue;
      }
    }

    // Caps / cooldown (marketing only; transactional exempt by config).
    if (kindDef.marketing && !kindDef.exemptFromCaps) {
      const times = (marketingSendTimes.get(item.personId) ?? [])
        .filter((t) => t <= now)
        .sort((a, b) => a - b);
      const dayMs = config.time.dayMs;
      const inDay = times.filter((t) => now - t < dayMs);
      if (inDay.length >= config.caps.maxMarketingPerRollingDay) {
        decisions.push(
          decision(item, "defer", "cap-marketing-per-day", {
            earliestAt: inDay[inDay.length - config.caps.maxMarketingPerRollingDay] + dayMs,
          }),
        );
        continue;
      }
      const windowMs = config.caps.rollingWindowDays * dayMs;
      const inWindow = times.filter((t) => now - t < windowMs);
      if (inWindow.length >= config.caps.maxMarketingPerRollingWindow) {
        decisions.push(
          decision(item, "defer", "cap-marketing-per-window", {
            earliestAt:
              inWindow[inWindow.length - config.caps.maxMarketingPerRollingWindow] +
              windowMs,
          }),
        );
        continue;
      }
      const cooldownMs = config.caps.minHoursBetweenMarketing * config.time.hourMs;
      const lastSend = times.length > 0 ? times[times.length - 1] : null;
      if (lastSend !== null && now - lastSend < cooldownMs) {
        decisions.push(
          decision(item, "defer", "cooldown-between-marketing", {
            earliestAt: lastSend + cooldownMs,
          }),
        );
        continue;
      }
    }

    decisions.push(decision(item, "send", "send-allowed"));
    if (kindDef.marketing) noteMarketingSend(item.personId, now);
    if (item.kind === "plan-update") {
      planUpdateSendTimes.push({
        personId: item.personId,
        subjectId: item.subjectId,
        sentAt: now,
      });
    }
  }

  // Decisions are returned in the caller's queue order; the collision
  // order only decided who won.
  const byItemId = new Map(decisions.map((d) => [d.itemId, d]));
  return {
    previewOnly: true,
    live: false,
    claimMade: false,
    sendPerformed: false,
    now,
    decisions: items.map((item) => byItemId.get(item.id)),
  };
}
