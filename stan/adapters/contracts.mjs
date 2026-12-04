// Stan adapters: contracts only. No live integrations, no database.
//
// An adapter translates between Stan and an outside system; it never
// decides price, eligibility, or status. Every adapter declares its
// inputs, outputs, error behavior, and idempotency before any live
// use. Payments, email, and fulfillment adapters must prove that
// duplicate submissions and webhook replays cannot double-charge,
// double-send, or double-ship.

/** Adapter kinds Stan defines contracts for. */
export const ADAPTER_KINDS = Object.freeze([
  "site",
  "payments",
  "email",
  "analytics",
  "fulfillment",
  "support",
]);

/** Kinds where a duplicate submission causes real-world harm. */
export const IDEMPOTENCY_CRITICAL_KINDS = Object.freeze([
  "payments",
  "email",
  "fulfillment",
]);

/**
 * Error codes every adapter maps outside failures onto. Callers
 * branch on these, never on provider-specific error shapes.
 */
export const ADAPTER_ERROR_CODES = Object.freeze([
  "invalid_input",
  "unauthorized",
  "not_found",
  "conflict",
  "rate_limited",
  "provider_unavailable",
  "unknown",
]);

/**
 * @typedef {Object} AdapterError
 * @property {string} code One of ADAPTER_ERROR_CODES.
 * @property {string} message Human-readable summary, no secrets.
 * @property {boolean} retryable Whether retrying may succeed.
 */

/**
 * @typedef {Object} AdapterContract
 * @property {string} kind One of ADAPTER_KINDS.
 * @property {string} profile_id Profile this adapter instance serves.
 * @property {string[]} operations Operation names the adapter exposes.
 * @property {Object} idempotency Idempotency declaration.
 * @property {string} idempotency.key_source Where the idempotency key comes from.
 * @property {string} idempotency.duplicate_behavior What a duplicate submission does.
 * @property {string} idempotency.replay_behavior What a webhook replay does.
 * @property {string} error_behavior How failures map to ADAPTER_ERROR_CODES.
 */

/**
 * Validate an adapter contract declaration. Returns a list of
 * problems; an empty list means valid.
 * @param {unknown} contract
 * @returns {string[]}
 */
export function validateAdapterContract(contract) {
  const problems = [];
  if (contract === null || typeof contract !== "object" || Array.isArray(contract)) {
    return ["contract must be an object"];
  }
  const allowed = ["kind", "profile_id", "operations", "idempotency", "error_behavior"];
  for (const key of Object.keys(contract)) {
    if (!allowed.includes(key)) problems.push(`unknown field: ${key}`);
  }
  if (!ADAPTER_KINDS.includes(contract.kind)) {
    problems.push(`kind must be one of: ${ADAPTER_KINDS.join(", ")}`);
  }
  if (typeof contract.profile_id !== "string" || contract.profile_id.length === 0) {
    problems.push("profile_id must be a non-empty string");
  }
  if (
    !Array.isArray(contract.operations) ||
    contract.operations.length === 0 ||
    contract.operations.some((op) => typeof op !== "string" || op.length === 0)
  ) {
    problems.push("operations must be a non-empty array of non-empty strings");
  }
  const idem = contract.idempotency;
  if (idem === null || typeof idem !== "object" || Array.isArray(idem)) {
    problems.push("idempotency must be an object");
  } else {
    for (const field of ["key_source", "duplicate_behavior", "replay_behavior"]) {
      if (typeof idem[field] !== "string" || idem[field].length === 0) {
        problems.push(`idempotency.${field} must be a non-empty string`);
      }
    }
    // For critical kinds, "not applicable" is not an idempotency plan.
    if (IDEMPOTENCY_CRITICAL_KINDS.includes(contract.kind)) {
      for (const field of ["duplicate_behavior", "replay_behavior"]) {
        if (typeof idem[field] === "string" && /^n\/?a$/i.test(idem[field].trim())) {
          problems.push(`idempotency.${field} must describe real behavior for kind ${contract.kind}`);
        }
      }
    }
  }
  if (typeof contract.error_behavior !== "string" || contract.error_behavior.length === 0) {
    problems.push("error_behavior must be a non-empty string");
  }
  return problems;
}

/**
 * Build a contract-conforming adapter error.
 * @param {string} code One of ADAPTER_ERROR_CODES.
 * @param {string} message Human-readable summary, no secrets.
 * @param {boolean} [retryable]
 * @returns {AdapterError}
 */
export function adapterError(code, message, retryable = false) {
  if (!ADAPTER_ERROR_CODES.includes(code)) {
    throw new Error(`unknown adapter error code: ${code}`);
  }
  return Object.freeze({ code, message, retryable });
}

/**
 * Derive a stable idempotency key for one logical operation within
 * one profile. Same inputs, same key; different profile, different
 * key, so keys never collide across profiles.
 * @param {string} profileId
 * @param {string} operation
 * @param {string} logicalId Caller-chosen id for the logical operation.
 * @returns {string}
 */
export function idempotencyKey(profileId, operation, logicalId) {
  for (const [label, value] of [["profileId", profileId], ["operation", operation], ["logicalId", logicalId]]) {
    if (typeof value !== "string" || value.length === 0) {
      throw new Error(`${label} must be a non-empty string`);
    }
  }
  return `${profileId}:${operation}:${logicalId}`;
}
