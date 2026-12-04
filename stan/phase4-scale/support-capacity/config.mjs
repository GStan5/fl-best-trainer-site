// Support / capacity — profile config.
//
// Preview-only pure logic. No database, network, payment, email, or site
// imports; nothing in the live site imports this. Every tunable lives here
// (profile data) — the logic modules hardcode no caps, expiries, or costs.
//
// Decided shape encoded (profile values, re-decide only by changing config):
// - Free Written Fix redemptions capped at 2/week so free never crowds out
//   paid (DECIDED 2026-11-28).
// - Fulfillment capped at 5/week total, at most 2 of them premium tier.
// - All fix credits expire 6 months after issue — free, bonus, and paid
//   alike (DECIDED 2026-11-29, universal).
// - Refunds are credit, never cash (credit rule); the amount/decision is
//   downstream in the money spine, never decided here.
// - Zero-contact: support routes to links and logs, never to a promised
//   1-to-1 reply, call, or message.
//
// OPEN / OWED, therefore null seams rather than invented numbers: human
// minutes per item, cost per hour, staff count, support SLA, per-member
// weekly cap, and whether bonus credits count against the free cap beyond
// the configured source list.

export const SUPPORT_CAPACITY_CONFIG = {
  profileId: "profile-1",
  queue: {
    kinds: ["written_fix", "video_review"],
    sources: ["free", "bonus", "paid"],
    // Caps per ISO week.
    freeRedemptionPerWeek: 2,
    fulfillmentPerWeek: 5,
    premiumPerWeek: 2,
    creditExpiryMonths: 6,
    // Which sources count against the free-redemption cap, and for which
    // kinds. Default encodes the decided wording (free Written Fixes);
    // widening it to bonus/video is a config decision, not a code change.
    freeCapSources: ["free"],
    freeCapKinds: ["written_fix"],
    // OPEN: no per-member weekly cap is decided in this slice. null = none;
    // a supplied positive integer enforces it across kinds.
    perMemberPerWeek: null,
    // Human-capacity cost seam. All null = unknown, reported as null —
    // never an invented minutes or money figure.
    humanCapacity: {
      minutesPerKind: { written_fix: null, video_review: null },
      costPerHourCents: null,
      staffCount: null,
    },
  },
  support: {
    categories: ["access", "billing", "complaint", "refund_request", "other"],
    // OPEN: no support SLA is decided. null = no promise is made or implied.
    slaDays: null,
  },
};

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isPosInt(v) {
  return Number.isSafeInteger(v) && v > 0;
}

export function validateSupportCapacityConfig(config) {
  const errors = [];
  if (!isPlainObject(config)) return ["config must be an object"];
  if (typeof config.profileId !== "string" || config.profileId.length === 0) {
    errors.push("profileId must be a non-empty string");
  }
  const q = config.queue;
  if (!isPlainObject(q)) {
    errors.push("queue must be an object");
  } else {
    for (const field of ["kinds", "sources", "freeCapSources", "freeCapKinds"]) {
      const v = q[field];
      if (
        !Array.isArray(v) ||
        v.length === 0 ||
        v.some((x) => typeof x !== "string" || x.length === 0) ||
        new Set(v).size !== v.length
      ) {
        errors.push(`queue.${field} must be a non-empty list of unique strings`);
      }
    }
    if (Array.isArray(q.sources) && Array.isArray(q.freeCapSources)) {
      for (const s of q.freeCapSources) {
        if (!q.sources.includes(s)) errors.push(`queue.freeCapSources entry not a source: ${s}`);
      }
    }
    if (Array.isArray(q.kinds) && Array.isArray(q.freeCapKinds)) {
      for (const k of q.freeCapKinds) {
        if (!q.kinds.includes(k)) errors.push(`queue.freeCapKinds entry not a kind: ${k}`);
      }
    }
    for (const field of [
      "freeRedemptionPerWeek",
      "fulfillmentPerWeek",
      "premiumPerWeek",
      "creditExpiryMonths",
    ]) {
      if (!isPosInt(q[field])) errors.push(`queue.${field} must be a positive safe integer`);
    }
    if (
      isPosInt(q.freeRedemptionPerWeek) &&
      isPosInt(q.fulfillmentPerWeek) &&
      q.freeRedemptionPerWeek > q.fulfillmentPerWeek
    ) {
      errors.push("queue.freeRedemptionPerWeek cannot exceed fulfillmentPerWeek");
    }
    if (
      isPosInt(q.premiumPerWeek) &&
      isPosInt(q.fulfillmentPerWeek) &&
      q.premiumPerWeek > q.fulfillmentPerWeek
    ) {
      errors.push("queue.premiumPerWeek cannot exceed fulfillmentPerWeek");
    }
    if (q.perMemberPerWeek !== null && q.perMemberPerWeek !== undefined && !isPosInt(q.perMemberPerWeek)) {
      errors.push("queue.perMemberPerWeek must be null (open) or a positive safe integer");
    }
    const h = q.humanCapacity;
    if (!isPlainObject(h)) {
      errors.push("queue.humanCapacity must be an object");
    } else {
      if (!isPlainObject(h.minutesPerKind)) {
        errors.push("queue.humanCapacity.minutesPerKind must be an object");
      } else if (Array.isArray(q.kinds)) {
        for (const kind of q.kinds) {
          const v = h.minutesPerKind[kind];
          if (v !== null && v !== undefined && !(typeof v === "number" && Number.isFinite(v) && v > 0)) {
            errors.push(`queue.humanCapacity.minutesPerKind.${kind} must be null (unknown) or a positive number`);
          }
        }
      }
      for (const field of ["costPerHourCents", "staffCount"]) {
        const v = h[field];
        if (v !== null && v !== undefined && !isPosInt(v)) {
          errors.push(`queue.humanCapacity.${field} must be null (unknown) or a positive safe integer`);
        }
      }
    }
  }
  const s = config.support;
  if (!isPlainObject(s)) {
    errors.push("support must be an object");
  } else {
    const v = s.categories;
    if (
      !Array.isArray(v) ||
      v.length === 0 ||
      v.some((x) => typeof x !== "string" || x.length === 0) ||
      new Set(v).size !== v.length
    ) {
      errors.push("support.categories must be a non-empty list of unique strings");
    }
    if (s.slaDays !== null && s.slaDays !== undefined && !isPosInt(s.slaDays)) {
      errors.push("support.slaDays must be null (open) or a positive safe integer");
    }
  }
  return errors;
}

export function assertValidSupportCapacityConfig(config) {
  const errors = validateSupportCapacityConfig(config);
  if (errors.length > 0) {
    throw new TypeError(`invalid support/capacity config: ${errors.join("; ")}`);
  }
  return config;
}
