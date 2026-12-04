// Shared strict-input helpers for the membership/community slice.
// Preview-only pure logic: no database, network, email, payment, or
// site imports. Inputs are snapshotted once so later caller mutation
// (or accessor tricks) cannot rewrite a decision already made.

export function isPlainObject(v) {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

export function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

export function isPosInt(v) {
  return Number.isSafeInteger(v) && v > 0;
}

export function isNonNegativeInt(v) {
  return Number.isSafeInteger(v) && v >= 0;
}

/**
 * Deep-clone plain JSON-shaped data, rejecting functions, symbols,
 * bigints, class instances, accessors, symbol keys, and cycles.
 * Returns null when the value is not plain data.
 */
export function snapshotPlain(value, seen = new Set()) {
  if (value === null || value === undefined
    || typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== "object") return null;
  if (seen.has(value)) return null;
  seen.add(value);
  try {
    if (Object.getOwnPropertySymbols(value).length > 0) return null;
    if (Array.isArray(value)) {
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const desc = Object.getOwnPropertyDescriptor(value, String(i));
        if (!desc || !("value" in desc)) return null;
        const cloned = snapshotPlain(desc.value, seen);
        if (cloned === null && desc.value !== null) return null;
        out.push(cloned);
      }
      return out;
    }
    if (!isPlainObject(value)) return null;
    const out = {};
    for (const key of Object.keys(value)) {
      if (key === "__proto__" || key === "constructor" || key === "prototype") return null;
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (!desc || !("value" in desc)) return null;
      const cloned = snapshotPlain(desc.value, seen);
      if (cloned === null && desc.value !== null) return null;
      out[key] = cloned;
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

export function deepFreeze(value) {
  if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

/** Canonical fingerprint for idempotency conflict detection. */
export function fingerprint(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(fingerprint).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${fingerprint(value[k])}`).join(",")}}`;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(v) {
  if (typeof v !== "string" || !DATE_RE.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function addDays(dateString, days) {
  const [y, m, d] = dateString.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function daysBetween(a, b) {
  const toMs = (s) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toMs(b) - toMs(a)) / 86400000);
}

/** Reject unknown keys against an allowlist. Returns error strings. */
export function unknownKeys(obj, allowed, label) {
  const errors = [];
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) errors.push(`${label} has unknown key: ${key}`);
  }
  return errors;
}

export function uniqueStringList(v) {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every(isNonEmptyString) &&
    new Set(v).size === v.length
  );
}
