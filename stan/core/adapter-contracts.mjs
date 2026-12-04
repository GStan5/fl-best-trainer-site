// Stan Core: adapter contracts only. No live integrations, no database.
//
// An adapter translates between Stan and an outside system; it never
// decides price, eligibility, or status. Every adapter declares its
// inputs, outputs, error behavior, and idempotency before any live
// use. Payments, email, and fulfillment adapters must prove that
// duplicate submissions and webhook replays cannot double-charge,
// double-send, or double-ship.

import { daysBetween, isValidIsoDate, todayIsoDate } from "./dates.mjs";

/** Adapter kinds Stan defines contracts for. */
export const ADAPTER_KINDS = Object.freeze([
  "site",
  "payments",
  "email",
  "analytics",
  "fulfillment",
  "support",
  "crm",
  "ai-operator",
  "inventory",
  "shipping",
]);

export const ADAPTER_STATUSES = Object.freeze([
  "declared-gated",
  "connected",
  "disabled",
]);

/** Kinds where a duplicate submission causes real-world harm. */
export const IDEMPOTENCY_CRITICAL_KINDS = Object.freeze([
  "payments",
  "email",
  "fulfillment",
  "crm",
  "ai-operator",
  "inventory",
  "shipping",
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
 * @property {string} id Unique adapter declaration id within the profile.
 * @property {string} kind One of ADAPTER_KINDS.
 * @property {string} profile_id Profile this adapter instance serves.
 * @property {string} status declared-gated, connected, or disabled.
 * @property {string|null} provider Provider name, or null while gated.
 * @property {string|null} credential_ref Reference to a credential stored
 *   outside Stan, never the credential value; null while gated.
 * @property {string|null} evidence_date Required only for connected.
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
  const allowed = [
    "id", "kind", "profile_id", "status", "provider", "credential_ref",
    "evidence_date", "operations", "idempotency", "error_behavior",
  ];
  for (const key of Object.keys(contract)) {
    if (!allowed.includes(key)) problems.push(`unknown field: ${key}`);
  }
  if (typeof contract.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(contract.id)) {
    problems.push("id must be a lowercase slug");
  }
  if (!ADAPTER_KINDS.includes(contract.kind)) {
    problems.push(`kind must be one of: ${ADAPTER_KINDS.join(", ")}`);
  }
  if (typeof contract.profile_id !== "string" || contract.profile_id.length === 0) {
    problems.push("profile_id must be a non-empty string");
  }
  if (!ADAPTER_STATUSES.includes(contract.status)) {
    problems.push(`status must be one of: ${ADAPTER_STATUSES.join(", ")}`);
  }
  for (const field of ["provider", "credential_ref"]) {
    if (
      contract[field] !== null &&
      (typeof contract[field] !== "string" || contract[field].trim().length === 0)
    ) {
      problems.push(`${field} must be null or a non-empty string`);
    }
  }
  const SECRET_SHAPE = /(sk[-_](live|test|proj)|password\s*[:=]\s*\S+|token\s*[:=]\s*\S+|apikey\s*[:=]\s*\S+|authorization\s*[:=]\s*(basic|bearer)\s+\S+|eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{5,}|BEGIN (RSA |EC )?PRIVATE KEY|rk[-_]live|whsec_|gho_|npm_|AIza[0-9A-Za-z_-]{20,}|api[_-]?key\s+\S+|bearer\s+[a-z0-9._-]{8,}|access[_-]?token\s+\S+|ghp_|github[-_]pat|xox[baprs]-|akia[0-9a-z]{16}|secret|password|passwd|private[-_]?key|[a-f0-9]{32,})/i;
  const scanSecrets = (value, path) => {
    if (path.endsWith(".credential_ref")) return;
    if (typeof value === "string" && SECRET_SHAPE.test(value)) {
      problems.push(`${path} must never contain a credential value`);
    } else if (Array.isArray(value)) value.forEach((v, i) => scanSecrets(v, `${path}[${i}]`));
    else if (value && typeof value === "object") Object.entries(value).forEach(([k, v]) => scanSecrets(v, `${path}.${k}`));
  };
  scanSecrets(contract, "contract");
  if (typeof contract.provider === "string" && SECRET_SHAPE.test(contract.provider)) {
    problems.push("provider must be a provider name, never a credential value");
  }
  if (
    typeof contract.credential_ref === "string" &&
    (!/^(vault\/[a-z0-9][a-z0-9._/-]{2,}|env:[A-Z][A-Z0-9_]{2,}|ref:[a-z0-9][a-z0-9._/-]{2,})$/.test(contract.credential_ref) ||
      /(sk[-_](live|test|proj)|ghp_|github[-_]pat|xox[baprs]-|akia[0-9a-z]{16}|[a-f0-9]{32,})/i.test(contract.credential_ref) ||
      contract.credential_ref.split(/[-/]/).length > 5)
  ) {
    problems.push("credential_ref must be a reference name, never a credential value");
  }
  if (
    contract.evidence_date !== null &&
    (typeof contract.evidence_date !== "string" ||
      !isValidIsoDate(contract.evidence_date))
  ) {
    problems.push("evidence_date must be null or an ISO date (YYYY-MM-DD)");
  }
  if (contract.status === "connected") {
    if (!contract.provider) problems.push("connected adapter must name its provider");
    if (!contract.credential_ref) {
      problems.push("connected adapter must name a credential_ref");
    }
    if (!contract.evidence_date) {
      problems.push("connected adapter must carry dated evidence");
    } else if (contract.evidence_date > todayIsoDate()) {
      problems.push("connected adapter evidence_date must not be in the future");
    } else if (daysBetween(contract.evidence_date, todayIsoDate()) > 90) {
      problems.push("connected adapter evidence_date is stale; re-verify within 90 days");
    }
  } else {
    // Gated or disabled asserts no connection: no provider, no
    // credential reference, no evidence date.
    for (const field of ["provider", "credential_ref", "evidence_date"]) {
      if (contract[field] !== null) {
        problems.push(`${field} must be null unless status is connected`);
      }
    }
  }
  if (
    !Array.isArray(contract.operations) ||
    contract.operations.length === 0 ||
    contract.operations.some(
      (op) => typeof op !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(op),
    )
  ) {
    problems.push("operations must be a non-empty array of lowercase slugs");
  } else if (new Set(contract.operations).size !== contract.operations.length) {
    problems.push("operations must not contain duplicates");
  }
  const idem = contract.idempotency;
  if (idem === null || typeof idem !== "object" || Array.isArray(idem)) {
    problems.push("idempotency must be an object");
  } else {
    for (const key of Object.keys(idem)) {
      if (!["key_source", "duplicate_behavior", "replay_behavior"].includes(key)) {
        problems.push(`idempotency: unknown field: ${key}`);
      }
    }
    for (const field of ["key_source", "duplicate_behavior", "replay_behavior"]) {
      if (typeof idem[field] !== "string" || idem[field].trim().length === 0) {
        problems.push(`idempotency.${field} must be a non-empty string`);
      }
    }
    // For critical kinds, "not applicable" is not an idempotency plan.
    if (IDEMPOTENCY_CRITICAL_KINDS.includes(contract.kind)) {
      for (const field of ["key_source", "duplicate_behavior", "replay_behavior"]) {
        if (typeof idem[field] !== "string") continue;
        const normalized = idem[field].toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const compact = normalized.replaceAll(" ", "");
        const positive = field === "key_source"
          ? /(caller|logical|stable|derived|idempotency|operation id|event id|order id)/.test(normalized)
          : /(original|ignored|acknowledged|rejected|dedupe|deduplicated|without .*twice|without .*again|only once|no second)/.test(normalized);
        if (
          idem[field].trim().length < 10 || !positive ||
          ["na", "notapplicable", "none", "noidempotency", "noop"].includes(compact) ||
          /(no duplicate|charge again|charges again|charge twice|charges twice|second time|new charge|no deduplication|deduplication disabled|processed again|replays charge|fresh random|random .*every|random .*each|random .*per |regenerated per|every attempt|each attempt|new key each|no handling)/.test(normalized)
        ) {
          problems.push(`idempotency.${field} must describe real behavior for kind ${contract.kind}`);
        }
      }
    }
  }
  if (typeof contract.error_behavior !== "string" || contract.error_behavior.trim().length === 0) {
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
  if (typeof message !== "string" || message.trim().length === 0 ||
      /(sk[-_](live|test|proj)|password\s*[:=]\s*\S+|token\s*[:=]\s*\S+|apikey\s*[:=]\s*\S+|authorization\s*[:=]\s*(basic|bearer)\s+\S+|eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{5,}|BEGIN (RSA |EC )?PRIVATE KEY|rk[-_]live|whsec_|gho_|npm_|AIza[0-9A-Za-z_-]{20,}|api[_-]?key\s+\S+|bearer\s+[a-z0-9._-]{8,}|access[_-]?token\s+\S+|ghp_|github[-_]pat|xox[baprs]-|akia[0-9a-z]{16}|[a-f0-9]{32,})/i.test(message)) {
    throw new Error("adapter error message must be non-empty and contain no credential value");
  }
  if (typeof retryable !== "boolean") throw new Error("adapter error retryable must be a boolean");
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
export function idempotencyKey(profileId, operation, logicalId, adapterKind = "adapter") {
  for (const [label, value] of [["profileId", profileId], ["operation", operation], ["logicalId", logicalId], ["adapterKind", adapterKind]]) {
    if (typeof value !== "string" || value.trim().length === 0 || /\s/.test(value)) {
      throw new Error(`${label} must be a non-empty string without whitespace`);
    }
  }
  return [adapterKind, profileId, operation, logicalId].map(encodeURIComponent).join(":");
}

/**
 * Validate every adapter declaration in one profile. Empty is honest:
 * no adapter has been decided yet. Declarations never connect anything.
 */
export function validateAdapterContracts(contracts, profileId) {
  if (!Array.isArray(contracts)) return ["adapters must be an array"];
  const problems = [];
  const seen = new Set();
  contracts.forEach((contract, index) => {
    const path = `adapters[${index}]`;
    for (const problem of validateAdapterContract(contract)) {
      problems.push(`${path}: ${problem}`);
    }
    if (contract && typeof contract === "object" && !Array.isArray(contract)) {
      if (contract.profile_id !== profileId) {
        problems.push(`${path}.profile_id must match the profile`);
      }
      if (seen.has(contract.id)) problems.push(`${path}.id duplicates an earlier adapter`);
      seen.add(contract.id);
    }
  });
  return problems;
}
