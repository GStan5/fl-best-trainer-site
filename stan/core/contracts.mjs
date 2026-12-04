// Stan Core: operating contracts the plan claims Core owns.
// Business-agnostic schemas and validators only; profile data and
// adapter implementations live outside Core.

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
    for (const f of DECISION_FIELDS) if (typeof d[f] !== "string" || !d[f]) problems.push(`${path}.${f} must be a non-empty string`);
    if (seen.has(d.id)) problems.push(`${path}.id duplicates an earlier decision`);
    seen.add(d.id);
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
  if (!entry || typeof entry !== "object") return ["audit entry must be an object"];
  for (const f of AUDIT_LOG_FIELDS) if (!(f in entry)) problems.push(`audit entry missing field: ${f}`);
  if (!PROFILE_ROLES.includes(entry.actor_role)) problems.push("audit entry actor_role must be a profile role");
  if (typeof entry.dry_run !== "boolean") problems.push("audit entry dry_run must be a boolean");
  return problems;
}

/** Metric definitions name numerator, denominator, minimum sample. */
export const METRIC_DEFINITIONS = Object.freeze([
  { id: "opt-in-rate", numerator: "opt-ins", denominator: "visitors", minimum_sample: 100 },
  { id: "lead-to-buyer-rate", numerator: "buyers", denominator: "leads", minimum_sample: 100 },
  { id: "trial-start-rate", numerator: "trial starts", denominator: "leads", minimum_sample: 100 },
  { id: "trial-to-buyer-rate", numerator: "buyers", denominator: "trial starts", minimum_sample: 30 },
  { id: "retest-completion-rate", numerator: "retests", denominator: "baselines due", minimum_sample: 30 },
]);

/** Export shape: owner can take config, registry, events, records. */
export function exportProfile(profile, registryEntries) {
  return {
    profile_id: profile.profile_id,
    schema_version: profile.schema_version,
    config: profile,
    registry: registryEntries.filter((e) => e.profile_id === profile.profile_id),
  };
}
