// Proof inventory + proof moments — permissioned, matched, fresh, specific.
//
// Rules:
// - Permissioned only: no grant, a revoked grant, or a grant that does not
//   cover the surface means the item is not usable there. Revocation takes
//   effect immediately and cannot be undone by re-adding the item.
// - Avatar/claim match is exact-tag: proof for one audience or claim never
//   stands in for another.
// - Freshness: stale or future-dated proof is not usable.
// - Specificity: vague praise is not proof for a claim. An item needs an
//   opaque textRef (content lives elsewhere; never invented here) plus a
//   concrete datum — a metric with before+after, or an outcome tag with a
//   timeframe.
// - Aggregate stats obey minimum-sample / single-dot discipline: below the
//   minimum, counts may show but the rate is blank (null), never faked.
// - Empty selection is an honest "no_proof_available" — this module never
//   fabricates a placeholder testimonial, name, or number.
// - Proof moments (retest improvement etc.) arrive as facts from other
//   systems and are not recomputed here. The only action a moment can
//   produce is a link (zero-contact): no reply, call, or message CTA.

import { assertValidReferralProofConfig, REFERRAL_PROOF_CONFIG } from "./config.mjs";
import {
  copy,
  createEventRegistry,
  daysBetween,
  parseIsoDate,
  requireEnum,
  requireId,
  requireObject,
} from "./validation.mjs";

function requireTagList(v, name) {
  if (
    !Array.isArray(v) ||
    v.some((x) => typeof x !== "string" || x.length === 0) ||
    new Set(v).size !== v.length
  ) {
    throw new TypeError(`${name} must be a list of unique non-empty strings`);
  }
  return [...v];
}

function validatePermission(p, config) {
  requireObject(p, "permission");
  requireEnum(p.status, ["granted", "revoked", "unknown"], "permission.status");
  const surfaces = requireTagList(p.surfaces ?? [], "permission.surfaces");
  for (const s of surfaces) requireEnum(s, config.proof.surfaces, "permission.surfaces[]");
  if (p.status === "granted") {
    parseIsoDate(p.grantedOn, "permission.grantedOn");
    if (surfaces.length === 0) {
      throw new TypeError("a granted permission must name at least one surface");
    }
  }
  if (p.status === "revoked") parseIsoDate(p.revokedOn, "permission.revokedOn");
  return {
    status: p.status,
    surfaces,
    grantedOn: p.grantedOn ?? null,
    revokedOn: p.revokedOn ?? null,
  };
}

function validateSpecific(s) {
  if (s === undefined || s === null) return null;
  requireObject(s, "specific");
  const out = {
    metricId: s.metricId === undefined ? null : requireId(s.metricId, "specific.metricId"),
    before: s.before === undefined ? null : s.before,
    after: s.after === undefined ? null : s.after,
    outcomeTag: s.outcomeTag === undefined ? null : requireId(s.outcomeTag, "specific.outcomeTag"),
    timeframeDays: s.timeframeDays === undefined ? null : s.timeframeDays,
  };
  for (const f of ["before", "after"]) {
    if (out[f] !== null && (typeof out[f] !== "number" || !Number.isFinite(out[f]))) {
      throw new TypeError(`specific.${f} must be a finite number or null`);
    }
  }
  if (
    out.timeframeDays !== null &&
    (!Number.isSafeInteger(out.timeframeDays) || out.timeframeDays <= 0)
  ) {
    throw new TypeError("specific.timeframeDays must be a positive safe integer or null");
  }
  return out;
}

function isSpecific(item) {
  if (!item.textRef || !item.specific) return false;
  const s = item.specific;
  const metricDatum = s.metricId !== null && s.before !== null && s.after !== null;
  const outcomeDatum = s.outcomeTag !== null && s.timeframeDays !== null;
  return metricDatum || outcomeDatum;
}

export function createProofInventory(config = REFERRAL_PROOF_CONFIG) {
  assertValidReferralProofConfig(config);
  const events = createEventRegistry(config.profileId);
  const items = new Map(); // proofId -> item
  const aggregates = new Map(); // statId -> stat
  const moments = []; // recorded proof-moment asks

  function addProof(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    const proofId = requireId(input.proofId, "proofId");
    const subjectId = requireId(input.subjectId, "subjectId");
    parseIsoDate(input.capturedOn, "capturedOn");
    const item = {
      proofId,
      subjectId,
      capturedOn: input.capturedOn,
      // Opaque reference to content held elsewhere. Absent = no content,
      // and no content is ever invented to fill the gap.
      textRef: input.textRef === undefined ? null : requireId(input.textRef, "textRef"),
      claimTags: requireTagList(input.claimTags ?? [], "claimTags"),
      avatarTags: requireTagList(input.avatarTags ?? [], "avatarTags"),
      specific: validateSpecific(input.specific),
      permission: validatePermission(input.permission, config),
    };
    const existing = items.get(proofId);
    if (existing) {
      // Re-adding cannot flip permission, dates, or tags. Permission moves
      // only through updatePermission.
      return events.record(input.eventId, {
        status: "duplicate_proof_id_ignored",
        eventId: input.eventId,
        proofId,
      });
    }
    items.set(proofId, item);
    return events.record(input.eventId, {
      status: "proof_added",
      eventId: input.eventId,
      item: copy(item),
      specific: isSpecific(item),
    });
  }

  function updatePermission(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    const proofId = requireId(input.proofId, "proofId");
    const permission = validatePermission(input.permission, config);
    const item = items.get(proofId);
    if (!item) throw new TypeError(`unknown proofId: ${proofId}`);
    item.permission = permission;
    return events.record(input.eventId, {
      status: "permission_updated",
      eventId: input.eventId,
      proofId,
      permission: copy(permission),
    });
  }

  function evaluateItem(item, { surface, claimTag, avatarTag, asOfIso }) {
    const reasons = [];
    const p = item.permission;
    if (p.status !== "granted") reasons.push(`permission_${p.status}`);
    else if (!p.surfaces.includes(surface)) reasons.push("surface_not_permissioned");
    if (p.grantedOn !== null && daysBetween(p.grantedOn, asOfIso) < 0) {
      reasons.push("permission_not_yet_granted");
    }
    const ageDays = daysBetween(item.capturedOn, asOfIso);
    if (ageDays < 0) reasons.push("captured_in_future");
    else if (ageDays > config.proof.freshnessDays) reasons.push("stale");
    if (claimTag !== null && !item.claimTags.includes(claimTag)) reasons.push("claim_mismatch");
    if (avatarTag !== null && !item.avatarTags.includes(avatarTag)) reasons.push("avatar_mismatch");
    if (!isSpecific(item)) reasons.push("not_specific");
    return { proofId: item.proofId, usable: reasons.length === 0, reasons, ageDays };
  }

  function evaluateProof(proofId, query) {
    requireId(proofId, "proofId");
    requireObject(query, "query");
    const surface = requireEnum(query.surface, config.proof.surfaces, "surface");
    parseIsoDate(query.asOfIso, "asOfIso");
    const item = items.get(proofId);
    if (!item) return { proofId, usable: false, reasons: ["unknown_proof"], ageDays: null };
    return evaluateItem(item, {
      surface,
      claimTag: query.claimTag === undefined ? null : requireId(query.claimTag, "claimTag"),
      avatarTag: query.avatarTag === undefined ? null : requireId(query.avatarTag, "avatarTag"),
      asOfIso: query.asOfIso,
    });
  }

  // Only usable items, freshest first, deterministic tie-break. Empty is
  // reported honestly; nothing is fabricated to fill a slot.
  function selectProof(query) {
    requireObject(query, "query");
    const surface = requireEnum(query.surface, config.proof.surfaces, "surface");
    parseIsoDate(query.asOfIso, "asOfIso");
    const claimTag = query.claimTag === undefined ? null : requireId(query.claimTag, "claimTag");
    const avatarTag = query.avatarTag === undefined ? null : requireId(query.avatarTag, "avatarTag");
    const limit = query.limit === undefined ? null : query.limit;
    if (limit !== null && (!Number.isSafeInteger(limit) || limit <= 0)) {
      throw new TypeError("limit must be a positive safe integer");
    }
    const usable = [];
    for (const item of items.values()) {
      const ev = evaluateItem(item, { surface, claimTag, avatarTag, asOfIso: query.asOfIso });
      if (ev.usable) usable.push({ item, ageDays: ev.ageDays });
    }
    usable.sort(
      (a, b) => a.ageDays - b.ageDays || (a.item.proofId < b.item.proofId ? -1 : 1),
    );
    const chosen = (limit === null ? usable : usable.slice(0, limit)).map(({ item }) => copy(item));
    return {
      status: chosen.length > 0 ? "proof_available" : "no_proof_available",
      surface,
      claimTag,
      avatarTag,
      items: chosen,
    };
  }

  function addAggregate(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    const statId = requireId(input.statId, "statId");
    parseIsoDate(input.computedOn, "computedOn");
    for (const f of ["numerator", "denominator"]) {
      if (!Number.isSafeInteger(input[f]) || input[f] < 0) {
        throw new TypeError(`${f} must be a non-negative safe integer`);
      }
    }
    if (input.numerator > input.denominator) {
      throw new TypeError("numerator cannot exceed denominator");
    }
    const stat = {
      statId,
      numerator: input.numerator,
      denominator: input.denominator,
      computedOn: input.computedOn,
      windowLabel: input.windowLabel === undefined ? null : requireId(input.windowLabel, "windowLabel"),
      // Aggregate member data needs a stated basis; absent basis = unusable.
      dataBasis: input.dataBasis === undefined ? null : requireId(input.dataBasis, "dataBasis"),
      claimTags: requireTagList(input.claimTags ?? [], "claimTags"),
      avatarTags: requireTagList(input.avatarTags ?? [], "avatarTags"),
    };
    if (aggregates.has(statId)) {
      return events.record(input.eventId, {
        status: "duplicate_stat_id_ignored",
        eventId: input.eventId,
        statId,
      });
    }
    aggregates.set(statId, stat);
    return events.record(input.eventId, {
      status: "aggregate_added",
      eventId: input.eventId,
      stat: copy(stat),
    });
  }

  // Rate only at/above the minimum sample, with a data basis, fresh, and
  // tag-matched. Below the minimum: counts + single_dot_hypothesis, rate
  // null. A prior-window change needs BOTH windows at/above the minimum.
  function evaluateAggregate(statId, query = {}) {
    requireId(statId, "statId");
    requireObject(query, "query");
    parseIsoDate(query.asOfIso, "asOfIso");
    const stat = aggregates.get(statId);
    if (!stat) return { statId, usable: false, reasons: ["unknown_stat"], rate: null };
    const reasons = [];
    if (stat.dataBasis === null) reasons.push("no_data_basis");
    const ageDays = daysBetween(stat.computedOn, query.asOfIso);
    if (ageDays < 0) reasons.push("computed_in_future");
    else if (ageDays > config.proof.freshnessDays) reasons.push("stale");
    if (query.claimTag !== undefined && !stat.claimTags.includes(requireId(query.claimTag, "claimTag"))) {
      reasons.push("claim_mismatch");
    }
    if (query.avatarTag !== undefined && !stat.avatarTags.includes(requireId(query.avatarTag, "avatarTag"))) {
      reasons.push("avatar_mismatch");
    }
    const min = config.proof.aggregateMinSample;
    const sampleOk = stat.denominator >= min;
    let prior = null;
    if (query.priorStatId !== undefined) {
      const priorStat = aggregates.get(requireId(query.priorStatId, "priorStatId"));
      if (!priorStat) reasons.push("unknown_prior_stat");
      else {
        const priorOk = priorStat.denominator >= min && priorStat.dataBasis !== null;
        prior = {
          statId: priorStat.statId,
          numerator: priorStat.numerator,
          denominator: priorStat.denominator,
          rate: priorOk ? priorStat.numerator / priorStat.denominator : null,
          status: priorOk ? "rate" : "single_dot_hypothesis",
        };
      }
    }
    const usable = reasons.length === 0 && sampleOk;
    const rate = usable ? stat.numerator / stat.denominator : null;
    return {
      statId,
      usable,
      reasons: sampleOk ? reasons : [...reasons, "below_minimum_sample"],
      numerator: stat.numerator,
      denominator: stat.denominator,
      aggregateMinSample: min,
      rate,
      rateStatus: usable ? "rate" : sampleOk ? "not_usable" : "single_dot_hypothesis",
      prior,
      changeRatePoints:
        rate !== null && prior !== null && prior.rate !== null ? rate - prior.rate : null,
    };
  }

  // A proof moment is a fact from another system. Only a genuinely positive
  // fact asks; a flat retest never triggers a proof/share ask. Same member +
  // trigger + period asks once. The action is always a link (zero-contact).
  function recordProofMoment(input) {
    const replay = events.check(input);
    if (replay) return { ...replay, status: "duplicate_event" };
    const memberId = requireId(input.memberId, "memberId");
    const trigger = requireEnum(input.trigger, config.proof.momentTriggers, "trigger");
    const periodKey = requireId(input.periodKey, "periodKey");
    parseIsoDate(input.occurredOn, "occurredOn");
    requireObject(input.facts, "facts");

    const positive =
      trigger === "retest_improvement"
        ? input.facts.improved === true
        : trigger === "plan_completion"
          ? input.facts.completed === true
          : trigger === "tenure_block"
            ? Number.isSafeInteger(input.facts.blocksEarned) && input.facts.blocksEarned > 0
            : Number.isSafeInteger(input.facts.streakWeeks) && input.facts.streakWeeks > 0;

    const base = {
      eventId: input.eventId,
      memberId,
      trigger,
      periodKey,
      ctaKind: "link_only",
      contactAllowed: false,
      copyKey: "proof_moment_ask",
      copyStatus: "owed",
    };
    if (!positive) {
      return events.record(input.eventId, {
        ...base,
        status: "no_ask",
        ask: false,
        action: null,
        reasons: ["fact_not_positive"],
      });
    }
    const alreadyAsked = moments.some(
      (m) => m.memberId === memberId && m.trigger === trigger && m.periodKey === periodKey,
    );
    if (alreadyAsked) {
      return events.record(input.eventId, {
        ...base,
        status: "already_asked_this_period",
        ask: false,
        action: null,
        reasons: ["same_member_trigger_period"],
      });
    }
    const cooldown = config.proof.askCooldownDays;
    if (cooldown !== null && cooldown !== undefined) {
      const lastOn = moments
        .filter((m) => m.memberId === memberId)
        .reduce((max, m) => (max === null || m.occurredOn > max ? m.occurredOn : max), null);
      if (lastOn !== null && daysBetween(lastOn, input.occurredOn) < cooldown) {
        return events.record(input.eventId, {
          ...base,
          status: "cooldown",
          ask: false,
          action: null,
          reasons: ["ask_cooldown"],
        });
      }
    }
    moments.push({ memberId, trigger, periodKey, occurredOn: input.occurredOn });
    return events.record(input.eventId, {
      ...base,
      status: "ask",
      ask: true,
      // Share link carries the member's referral code downstream; proof
      // capture is a link too. Neither is a conversation.
      action: "show_share_and_proof_capture_links",
      reasons: [],
    });
  }

  function inventoryReport(asOfIso) {
    parseIsoDate(asOfIso, "asOfIso");
    let permissioned = 0;
    let specific = 0;
    let freshPermissionedSpecific = 0;
    for (const item of items.values()) {
      if (item.permission.status === "granted") permissioned += 1;
      if (isSpecific(item)) specific += 1;
      const ageDays = daysBetween(item.capturedOn, asOfIso);
      if (
        item.permission.status === "granted" &&
        isSpecific(item) &&
        ageDays >= 0 &&
        ageDays <= config.proof.freshnessDays
      ) {
        freshPermissionedSpecific += 1;
      }
    }
    return {
      profileId: config.profileId,
      proofItems: items.size,
      permissioned,
      specific,
      freshPermissionedSpecific,
      aggregates: aggregates.size,
      proofMomentAsks: moments.length,
    };
  }

  return {
    addProof,
    updatePermission,
    evaluateProof,
    selectProof,
    addAggregate,
    evaluateAggregate,
    recordProofMoment,
    inventoryReport,
  };
}

