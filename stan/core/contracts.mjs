// Stan Core: operating contracts the plan claims Core owns.
// Business-agnostic schemas and validators only; profile data and
// adapter implementations live outside Core.

import { isValidIsoDate, todayIsoDate } from "./dates.mjs";

export const DECISION_FIELDS = Object.freeze([
  "id", "question", "recommendation", "default_build_path", "blocks", "status",
]);

export function validateDecisionQueue(queue) {
  const problems = [];
  if (!Array.isArray(queue)) return ["decision_queue must be an array"];
  const seen = new Set();
  queue.forEach((d, i) => {
    const path = `decision_queue[${i}]`;
    if (!d || typeof d !== "object" || Array.isArray(d)) { problems.push(`${path} must be an object`); return; }
    for (const k of Object.keys(d)) if (!DECISION_FIELDS.includes(k)) problems.push(`${path}: unknown field: ${k}`);
    for (const f of DECISION_FIELDS) if (typeof d[f] !== "string" || !d[f].trim()) problems.push(`${path}.${f} must be a non-empty string`);
    const normalizedId = typeof d.id === "string" ? d.id.trim().toLowerCase() : d.id;
    if (seen.has(normalizedId)) problems.push(`${path}.id duplicates an earlier decision`);
    seen.add(normalizedId);
    for (const f of ["question", "recommendation", "default_build_path", "blocks"]) {
      if (typeof d[f] === "string" && d[f].trim().length < 3) problems.push(`${path}.${f} must be substantive`);
    }
    if (!["open", "decided"].includes(d.status)) problems.push(`${path}.status must be open or decided`);
  });
  return problems;
}

export const PROFILE_ROLES = Object.freeze(["owner", "operator", "viewer", "ai-operator"]);

/** Permissions are per profile, never global. */
export function hasPermission(grants, profileId, role) {
  return Array.isArray(grants) && grants.some((g) => g.profile_id === profileId && g.role === role);
}

export const AUDIT_LOG_FIELDS = Object.freeze([
  "profile_id", "actor_role", "action", "target", "dry_run", "approved_by", "created_at",
]);

export function validateAuditEntry(entry) {
  const problems = [];
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return ["audit entry must be an object"];
  for (const k of Object.keys(entry)) if (!AUDIT_LOG_FIELDS.includes(k)) problems.push(`audit entry unknown field: ${k}`);
  for (const f of AUDIT_LOG_FIELDS) if (!(f in entry)) problems.push(`audit entry missing field: ${f}`);
  for (const f of ["profile_id", "action", "target"]) {
    if (typeof entry[f] !== "string" || !entry[f].trim() || entry[f] !== entry[f].trim()) problems.push(`audit entry ${f} must be a non-empty unpadded string`);
  }
  if (!PROFILE_ROLES.includes(entry.actor_role)) problems.push("audit entry actor_role must be a profile role");
  if (typeof entry.dry_run !== "boolean") problems.push("audit entry dry_run must be a boolean");
  if (entry.approved_by !== null && (typeof entry.approved_by !== "string" || !entry.approved_by.trim())) problems.push("audit entry approved_by must be a non-empty string or null");
  const createdDate = typeof entry.created_at === "string" ? entry.created_at.slice(0, 10) : "";
  const timePart = typeof entry.created_at === "string" && entry.created_at.length > 10 ? entry.created_at.slice(11, 19) : null;
  if (timePart && !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(timePart)) problems.push("audit entry created_at time must be a valid time");
  if (!isValidIsoDate(createdDate) || (entry.created_at.length > 10 && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.test(entry.created_at))) problems.push("audit entry created_at must be a valid ISO date or datetime");
  else if (createdDate > todayIsoDate()) problems.push("audit entry created_at must not be in the future");
  return problems;
}

export const PROFILE_COLLECTIONS = Object.freeze([
  "registry",
  "events",
  "customers",
  "orders",
  "content",
]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Check collection shapes for data portability. Omitted is not
 * empty: omitted collections are reported so export/deletion can
 * never claim completeness for data they were not given. Null is
 * invalid, not empty.
 */
export function checkedProfileCollections(registryEntries, collections) {
  if (!Array.isArray(registryEntries)) throw new Error("registryEntries must be an array");
  if (!isPlainObject(collections)) throw new Error("collections must be an object");
  for (const key of Object.keys(collections)) {
    if (!PROFILE_COLLECTIONS.includes(key) || key === "registry") {
      throw new Error(`unknown collection: ${key}`);
    }
  }
  const checked = { registry: registryEntries };
  const omitted = [];
  for (const name of PROFILE_COLLECTIONS.slice(1)) {
    if (!(name in collections)) {
      omitted.push(name);
      checked[name] = [];
    } else if (!Array.isArray(collections[name])) {
      throw new Error(`collections.${name} must be an array`);
    } else {
      checked[name] = collections[name];
    }
  }
  for (const [name, rows] of Object.entries(checked)) {
    for (let index = 0; index < rows.length; index += 1) {
      if (!isPlainObject(rows[index])) throw new Error(`${name}[${index}] must be an object`);
    }
  }
  return { checked, omitted };
}

export function partitionProfileRows(profileId, rows) {
  const own = [];
  const other = [];
  const missingProfileId = [];
  for (const row of rows) {
    if (!row || typeof row !== "object" || typeof row.profile_id !== "string" || row.profile_id.length === 0) {
      missingProfileId.push(row);
    } else if (row.profile_id === profileId) {
      own.push(row);
    } else {
      other.push(row);
    }
  }
  return { own, other, missingProfileId };
}
