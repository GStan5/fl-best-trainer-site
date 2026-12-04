// Shared strict-input helpers for the email/lead pure-logic slice.
// Unknown keys are rejected everywhere so no price, copy, priority
// override, or eligibility claim can be smuggled past the config.

export const isPlainObject = (v) =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function strictKeys(value, allowed, label) {
  if (!isPlainObject(value)) {
    throw new TypeError(`${label} must be a plain object`);
  }
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new TypeError(`${label}: unknown key "${key}"`);
    }
  }
  return value;
}

export function requireId(value, label) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${label} must be a non-empty string id`);
  }
  return value;
}

export function requireEpochMs(value, label) {
  if (!Number.isInteger(value) || value < 0) {
    throw new TypeError(`${label} must be a non-negative integer epoch-ms`);
  }
  return value;
}

export function optionalEpochMs(value, label) {
  if (value === undefined || value === null) return null;
  return requireEpochMs(value, label);
}

// Tri-state fact: true / false / null (blank, gated — never assumed).
export function triState(value, label) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "boolean") {
    throw new TypeError(`${label} must be true, false, or null`);
  }
  return value;
}

export function consentState(value, label) {
  if (value === undefined || value === null) return null;
  if (value !== "granted" && value !== "denied") {
    throw new TypeError(`${label} must be "granted", "denied", or null`);
  }
  return value;
}

export function optionalCount(value, label) {
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || value < 0) {
    throw new TypeError(`${label} must be a non-negative integer or null`);
  }
  return value;
}

// Stable fingerprint for idempotent replay detection.
export function fingerprint(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map(fingerprint).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${fingerprint(value[k])}`)
    .join(",")}}`;
}
