// Stan Core: registry schema and deterministic generator.
//
// The registry is a generated, thin index. It is never hand-edited.
// Sources of truth: framework definitions in ./frameworks.mjs and
// per-framework state in the business profile config. If the
// generated registry and a source disagree, the source wins and the
// registry is regenerated (stan/scripts/generate-registry.mjs).

/** Phase names in fixed order. Phases are taxonomy, not build order. */
import { daysBetween, isValidIsoDate, todayIsoDate } from "./dates.mjs";

export const PHASE_NAMES = Object.freeze({
  1: "Offer",
  2: "Leads",
  3: "Money",
  4: "Scale",
});

/** Maturity axis. Designed does not count as built. */
export const MATURITIES = Object.freeze([
  "absent",
  "designed",
  "built",
  "preview-proven",
  "operating",
  "proven",
]);

/** Applicability axis. Parked or blocked is not a failure. */
export const APPLICABILITIES = Object.freeze([
  "launch-required",
  "post-launch",
  "parked-until-trigger",
  "blocked-by-rule",
]);

/**
 * The only fields a generated registry entry may carry. Evidence
 * text and fix text live in their source documents, not here.
 */
export const REGISTRY_ENTRY_FIELDS = Object.freeze([
  "profile_id",
  "framework_id",
  "phase",
  "order",
  "maturity",
  "applicability",
  "owner_module",
  "evidence_date",
  "acceptance_test",
  "live_gate",
  "trigger",
  "canonical_ref",
  "minimum_stage",
  "needs_paying_customers",
  "touches_frontend",
]);

/**
 * @typedef {Object} RegistryEntry
 * @property {string} profile_id Owning profile; no cross-profile reads.
 * @property {string} framework_id Core framework definition id.
 * @property {number} phase Phase number, 1..4.
 * @property {number} order Global plan order, 1..175.
 * @property {string} maturity One of MATURITIES.
 * @property {string} applicability One of APPLICABILITIES.
 * @property {string|null} owner_module Exactly one canonical owner, or null for a stub.
 * @property {string|null} evidence_date ISO date the maturity claim was verified, or null.
 * @property {string|null} acceptance_test Named acceptance test, or null for a stub.
 * @property {string} live_gate Gate that must clear before this goes live.
 * @property {string|null} trigger What un-parks it; required when parked or blocked.
 * @property {string|null} canonical_ref Framework id owning shared work, or null.
 * @property {string} minimum_stage Earliest business stage this applies at.
 * @property {boolean} needs_paying_customers True when proof needs buyers.
 * @property {boolean} touches_frontend True when the visual gate applies.
 */

/**
 * @typedef {Object} FrameworkState
 * @property {string} maturity One of MATURITIES.
 * @property {string} applicability One of APPLICABILITIES.
 * @property {string} [owner_module] Canonical owner module/document/metric.
 * @property {string} [evidence_date] ISO date, required above "absent".
 * @property {string} [acceptance_test] Named acceptance test.
 * @property {string} [live_gate] Overrides the profile default live gate.
 * @property {string} [trigger] Required when parked or blocked.
 * @property {string} [canonical_ref] Framework id owning shared work.
 * @property {string} [minimum_stage] Earliest business stage.
 * @property {boolean} [needs_paying_customers]
 * @property {boolean} [touches_frontend]
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validate one generated registry entry. Returns a list of problems;
 * an empty list means valid.
 * @param {unknown} entry
 * @returns {string[]}
 */
export function validateRegistryEntry(entry) {
  const problems = [];
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
    return ["entry must be an object"];
  }
  for (const key of Object.keys(entry)) {
    if (!REGISTRY_ENTRY_FIELDS.includes(key)) {
      problems.push(`unknown field: ${key}`);
    }
  }
  for (const field of REGISTRY_ENTRY_FIELDS) {
    if (!(field in entry)) problems.push(`missing field: ${field}`);
  }
  if (typeof entry.profile_id !== "string" || entry.profile_id.trim().length === 0 || entry.profile_id !== entry.profile_id.trim()) {
    problems.push("profile_id must be a non-empty string");
  }
  if (typeof entry.framework_id !== "string" || entry.framework_id.trim().length === 0) {
    problems.push("framework_id must be a non-empty string");
  }
  if (![1, 2, 3, 4].includes(entry.phase)) {
    problems.push("phase must be 1, 2, 3, or 4");
  }
  if (!Number.isInteger(entry.order) || entry.order < 1 || entry.order > 175) {
    problems.push("order must be a positive integer");
  }
  if (!MATURITIES.includes(entry.maturity)) {
    problems.push(`maturity must be one of: ${MATURITIES.join(", ")}`);
  }
  if (!APPLICABILITIES.includes(entry.applicability)) {
    problems.push(`applicability must be one of: ${APPLICABILITIES.join(", ")}`);
  }
  for (const field of ["owner_module", "acceptance_test"]) {
    if (entry[field] !== null && (typeof entry[field] !== "string" || entry[field].trim().length === 0)) {
      problems.push(`${field} must be a non-empty string or null`);
    }
  }
  if (entry.evidence_date !== null && !isValidIsoDate(entry.evidence_date)) {
    problems.push("evidence_date must be an ISO date (YYYY-MM-DD) or null");
  }
  if (typeof entry.live_gate !== "string" || entry.live_gate.trim().length === 0) {
    problems.push("live_gate must be a non-empty string");
  }
  for (const field of ["trigger", "canonical_ref"]) {
    if (entry[field] !== null && (typeof entry[field] !== "string" || entry[field].trim().length === 0)) {
      problems.push(`${field} must be a non-empty string or null`);
    }
  }
  if (entry.applicability === "post-launch" && ["idea", "development", "pre-launch"].includes(entry.minimum_stage)) {
    problems.push("post-launch entry minimum_stage must be launched or later");
  }
  if (entry.applicability === "launch-required" && !["idea", "development", "pre-launch"].includes(entry.minimum_stage)) {
    problems.push("launch-required entry minimum_stage must be pre-launch or earlier");
  }
  if ((entry.applicability === "parked-until-trigger" || entry.applicability === "blocked-by-rule") && !entry.trigger) {
    problems.push("parked or blocked entry needs trigger naming what un-parks it");
  }
  if (!["idea","development","pre-launch","launched","growth","scale"].includes(entry.minimum_stage)) {
    problems.push("minimum_stage must be a known business stage");
  }
  for (const field of ["needs_paying_customers", "touches_frontend"]) {
    if (typeof entry[field] !== "boolean") problems.push(`${field} must be a boolean`);
  }
  // A launch-required entry is wired, not a stub: it names one owner,
  // one acceptance test, and dated evidence.
  if (entry.applicability === "launch-required") {
    if (!entry.owner_module) problems.push("launch-required entry needs owner_module");
    if (!entry.acceptance_test) problems.push("launch-required entry needs acceptance_test");
    if (!entry.evidence_date) problems.push("launch-required entry needs evidence_date");
  }
  if (isValidIsoDate(entry.evidence_date)) {
    if (entry.evidence_date > todayIsoDate()) problems.push("evidence_date must not be in the future");
    if (["preview-proven", "operating", "proven"].includes(entry.maturity) &&
        daysBetween(entry.evidence_date, todayIsoDate()) > 366) {
      problems.push("maturity preview-proven or above requires evidence within 366 days");
    }
  }
  if (["preview-proven", "operating", "proven"].includes(entry.maturity) && (!entry.owner_module || !entry.acceptance_test)) {
    problems.push("maturity preview-proven or above needs owner_module and acceptance_test");
  }
  // Any maturity claim above absent carries its evidence date.
  if (entry.maturity !== "absent" && MATURITIES.includes(entry.maturity) && !entry.evidence_date) {
    problems.push("maturity above absent needs evidence_date");
  }
  return problems;
}

/**
 * Generate the thin registry for one profile from the Core framework
 * definitions plus the profile's per-framework state. Frameworks the
 * profile does not mention become stubs in plan order: absent,
 * post-launch, no owner/test/evidence wiring yet.
 *
 * Deterministic: same inputs always produce byte-identical output
 * when serialized with serializeRegistry.
 *
 * @param {ReadonlyArray<{id:string, order:number, phase:number, name:string}>} frameworks
 * @param {{profile_id:string, default_live_gate:string,
 *          framework_state?:Object<string, FrameworkState>}} profile
 * @returns {RegistryEntry[]}
 */
export function generateRegistry(frameworks, profile) {
  const state = profile.framework_state ?? {};
  const known = new Set(frameworks.map((f) => f.id));
  for (const id of Object.keys(state)) {
    if (!known.has(id)) {
      throw new Error(`profile framework_state names unknown framework id: ${id}`);
    }
  }
  const entries = [...frameworks]
    .sort((a, b) => a.order - b.order)
    .map((framework) => {
      const s = state[framework.id];
      if (!s) throw new Error(`profile framework_state missing explicit state for: ${framework.id}`);
      return {
        profile_id: profile.profile_id,
        framework_id: framework.id,
        phase: framework.phase,
        order: framework.order,
        maturity: s?.maturity ?? "absent",
        applicability: s?.applicability ?? "post-launch",
        owner_module: s?.owner_module ?? null,
        evidence_date: s?.evidence_date ?? null,
        acceptance_test: s?.acceptance_test ?? null,
        live_gate: s?.live_gate ?? profile.default_live_gate,
        trigger: s?.trigger ?? null,
        canonical_ref: s?.canonical_ref ?? null,
        minimum_stage: s?.minimum_stage ?? "development",
        needs_paying_customers: s?.needs_paying_customers ?? false,
        touches_frontend: s?.touches_frontend ?? false,
      };
    });
  for (const entry of entries) {
    if (entry.canonical_ref && !known.has(entry.canonical_ref)) {
      throw new Error(`invalid registry entry ${entry.framework_id}: canonical_ref names unknown framework id: ${entry.canonical_ref}`);
    }
    if (entry.canonical_ref && entry.maturity !== "absent") {
      const target = entries.find((e) => e.framework_id === entry.canonical_ref);
      if (target && target.maturity === "absent") throw new Error(`invalid registry entry ${entry.framework_id}: designed claim rests on absent canonical owner ${entry.canonical_ref}`);
    }
    if (entry.canonical_ref && entry.applicability === "launch-required") {
      throw new Error(`invalid registry entry ${entry.framework_id}: launch-required row owns its work; canonical_ref is for referencing rows`);
    }
    if (entry.canonical_ref === entry.framework_id) {
      throw new Error(`invalid registry entry ${entry.framework_id}: canonical_ref must not reference itself`);
    }
    const problems = validateRegistryEntry(entry);
    if (problems.length > 0) {
      throw new Error(`invalid registry entry ${entry.framework_id}: ${problems.join("; ")}`);
    }
  }
  const byId = new Map(entries.map((e) => [e.framework_id, e]));
  for (const entry of entries) {
    const seen = new Set([entry.framework_id]);
    let cur = entry;
    while (cur.canonical_ref) {
      if (seen.has(cur.canonical_ref)) throw new Error(`canonical_ref cycle at ${entry.framework_id}`);
      seen.add(cur.canonical_ref);
      cur = byId.get(cur.canonical_ref);
    }
  }
  return entries;
}

/**
 * Serialize a generated registry deterministically (stable field
 * order, two-space indent, trailing newline).
 * @param {RegistryEntry[]} entries
 * @returns {string}
 */
export function serializeRegistry(entries) {
  const ordered = entries.map((entry) => {
    const out = {};
    for (const field of REGISTRY_ENTRY_FIELDS) out[field] = entry[field];
    return out;
  });
  return `${JSON.stringify(ordered, null, 2)}\n`;
}
