// Shared input validation for referral/proof. Pure; no clock — every date
// is caller-asserted ISO yyyy-mm-dd and validated as a real calendar date.

export function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

export function requireObject(v, name) {
  if (!isPlainObject(v)) throw new TypeError(`${name} must be an object`);
  return v;
}

export function requireId(v, name) {
  if (typeof v !== "string" || v.length === 0) {
    throw new TypeError(`${name} must be a non-empty string`);
  }
  return v;
}

export function requireEnum(v, allowed, name) {
  if (!allowed.includes(v)) {
    throw new TypeError(`${name} must be one of: ${allowed.join(", ")}`);
  }
  return v;
}

const DAY_MS = 86_400_000;

export function parseIsoDate(v, name) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    throw new TypeError(`${name} must be an ISO date (yyyy-mm-dd)`);
  }
  const [y, m, d] = v.split("-").map(Number);
  const ms = Date.UTC(y, m - 1, d);
  const dt = new Date(ms);
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new TypeError(`${name} is not a real calendar date: ${v}`);
  }
  return ms;
}

export function daysBetween(fromIso, toIso) {
  return Math.round(
    (parseIsoDate(toIso, "toIso") - parseIsoDate(fromIso, "fromIso")) / DAY_MS,
  );
}

export function copy(v) {
  return v === undefined ? undefined : structuredClone(v);
}

// Event-id registry shared by the stateful modules in this slice.
// - A replayed eventId (even mutated, even cross-method) is a no-op.
// - A call that throws consumes nothing: register only after validation.
// - A profile mismatch throws before the duplicate check, so one profile's
//   event can never silently no-op inside another profile's ledger.
export function createEventRegistry(profileId) {
  const seen = new Map();
  return {
    // Returns the stored receipt for a replay, or null for a fresh event.
    check(input) {
      requireObject(input, "input");
      requireId(input.eventId, "eventId");
      if (input.profileId !== undefined && input.profileId !== profileId) {
        throw new TypeError(
          `profileId mismatch: event is for ${String(input.profileId)}, this ledger is ${profileId}`,
        );
      }
      const prior = seen.get(input.eventId);
      return prior === undefined ? null : copy(prior);
    },
    record(eventId, receipt) {
      seen.set(eventId, copy(receipt));
      return copy(receipt);
    },
  };
}
