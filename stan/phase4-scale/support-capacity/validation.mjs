// Shared input validation + date math for support/capacity. Pure; no
// clock — every date is caller-asserted ISO yyyy-mm-dd, validated as a real
// calendar date. Week buckets are ISO weeks derived from the date itself,
// so a caller cannot game capacity by naming a different week.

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

export function requireBool(v, name) {
  if (typeof v !== "boolean") throw new TypeError(`${name} must be a boolean`);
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

function toIso(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function daysBetween(fromIso, toIsoDate) {
  return Math.round(
    (parseIsoDate(toIsoDate, "toIso") - parseIsoDate(fromIso, "fromIso")) / DAY_MS,
  );
}

// Calendar-month addition with month-end clamping (Aug 31 + 6 months ->
// Feb 28/29, never Mar 2/3). Credit expiry depends on this being exact.
export function addMonthsIso(iso, months) {
  const ms = parseIsoDate(iso, "iso");
  const dt = new Date(ms);
  const targetMonth = dt.getUTCMonth() + months;
  const year = dt.getUTCFullYear() + Math.floor(targetMonth / 12);
  const month = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(dt.getUTCDate(), lastDay);
  return toIso(Date.UTC(year, month, day));
}

// ISO-8601 week key, e.g. "2026-W03". Monday-start; week 1 holds Jan 4.
export function isoWeekKey(iso) {
  const ms = parseIsoDate(iso, "iso");
  const dt = new Date(ms);
  const dayNum = (dt.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  const thursday = new Date(ms + (3 - dayNum) * DAY_MS);
  const isoYear = thursday.getUTCFullYear();
  const jan4 = Date.UTC(isoYear, 0, 4);
  const jan4DayNum = (new Date(jan4).getUTCDay() + 6) % 7;
  const firstThursday = jan4 + (3 - jan4DayNum) * DAY_MS;
  const week = 1 + Math.round((thursday.getTime() - firstThursday) / (7 * DAY_MS));
  return `${isoYear}-W${String(week).padStart(2, "0")}`;
}

export function copy(v) {
  return v === undefined ? undefined : structuredClone(v);
}

// Same registry discipline as the referral/proof slice: replayed eventId
// (mutated or cross-method) is a no-op, a thrown call consumes nothing,
// and a profile mismatch throws before the duplicate check.
export function createEventRegistry(profileId) {
  const seen = new Map();
  return {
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
