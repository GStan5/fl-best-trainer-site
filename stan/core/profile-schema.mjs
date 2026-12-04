// Stan Core: business profile schema.
//
// A profile is versioned config against this schema. Business-specific
// values (identity, avatar, offers, prices, channels, compliance,
// capacity, gates) live only in profile config. Unknown fields and
// missing required fields fail validation; a value that is not yet
// known is recorded as null where the schema allows it, never as an
// invented string, number, or empty claim. Secrets are never profile
// config values; config holds only references to credentials stored outside
// Stan, so secret-shaped keys are rejected anywhere in the config.

import { APPLICABILITIES, MATURITIES } from "./registry.mjs";
import { validateBusinessContext } from "./context.mjs";
import { validatePartnerSelectionConfig } from "./partner-selection.mjs";
import { validateGapSystemsConfig } from "./gap-systems.mjs";
import { validateDecisionQueue } from "./contracts.mjs";
import { FRAMEWORKS } from "./frameworks.mjs";

/** Top-level profile fields. Anything else is rejected. */
export const PROFILE_FIELDS = Object.freeze([
  "profile_id",
  "schema_version",
  "identity",
  "avatar",
  "offers",
  "channels",
  "compliance_rules",
  "capacity_caps",
  "live_gates",
  "default_live_gate",
  "business_context",
  "partner_selection",
  "gap_systems",
  "framework_state",
  "decision_queue",
]);

const SECRET_KEY = /(secret|password|passwd|token|api[_-]?key|private[_-]?key|credential)/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function checkExactKeys(obj, allowed, path, problems) {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) problems.push(`${path}: unknown field: ${key}`);
  }
  for (const key of allowed) {
    if (!(key in obj)) problems.push(`${path}: missing field: ${key}`);
  }
}

function checkNonEmptyString(value, path, problems) {
  if (typeof value !== "string" || value.trim().length === 0) {
    problems.push(`${path} must be a non-empty string`);
  }
}

function checkStringArray(value, path, problems) {
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || v.length === 0)) {
    problems.push(`${path} must be an array of non-empty strings`);
  }
}

function checkNoSecretKeys(value, path, problems) {
  if (Array.isArray(value)) {
    value.forEach((item, i) => checkNoSecretKeys(item, `${path}[${i}]`, problems));
    return;
  }
  if (!isPlainObject(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (SECRET_KEY.test(key)) {
      problems.push(`${path}.${key}: secret-shaped keys are not allowed in profile config`);
    }
    checkNoSecretKeys(child, `${path}.${key}`, problems);
  }
}

/**
 * Validate a business profile config. Returns a list of problems;
 * an empty list means valid.
 * @param {unknown} profile
 * @returns {string[]}
 */
export function validateProfile(profile) {
  const problems = [];
  if (!isPlainObject(profile)) return ["profile must be an object"];

  checkExactKeys(profile, PROFILE_FIELDS, "profile", problems);
  checkNoSecretKeys(profile, "profile", problems);

  if (typeof profile.profile_id !== "string" || !SLUG.test(profile.profile_id)) {
    problems.push("profile.profile_id must be a lowercase slug");
  }
  if (!Number.isInteger(profile.schema_version) || profile.schema_version < 1) {
    problems.push("profile.schema_version must be a positive integer");
  }

  if (!isPlainObject(profile.identity)) {
    problems.push("profile.identity must be an object");
  } else {
    checkExactKeys(profile.identity, ["business_name", "legal_entity"], "profile.identity", problems);
    checkNonEmptyString(profile.identity.business_name, "profile.identity.business_name", problems);
    if (profile.identity.legal_entity !== null) {
      checkNonEmptyString(profile.identity.legal_entity, "profile.identity.legal_entity", problems);
    }
  }

  if (!isPlainObject(profile.avatar)) {
    problems.push("profile.avatar must be an object");
  } else {
    checkExactKeys(profile.avatar, ["description"], "profile.avatar", problems);
    if (profile.avatar.description !== null) {
      checkNonEmptyString(profile.avatar.description, "profile.avatar.description", problems);
    }
  }

  if (!Array.isArray(profile.offers) || profile.offers.length === 0) {
    problems.push("profile.offers must be a non-empty array");
  } else {
    const seen = new Set();
    profile.offers.forEach((offer, i) => {
      const path = `profile.offers[${i}]`;
      if (!isPlainObject(offer)) {
        problems.push(`${path} must be an object`);
        return;
      }
      for (const key of Object.keys(offer)) {
        if (!["id", "name", "price_amount", "currency", "interval", "cap", "decision_status", "contents", "delivery", "standalone_value_amount", "unit_cost_amount"].includes(key)) problems.push(`${path}: unknown field: ${key}`);
      }
      for (const key of ["id", "name", "price_amount", "currency", "interval"]) {
        if (!(key in offer)) problems.push(`${path}: missing field: ${key}`);
      }
      if (offer.cap !== undefined && (!Number.isInteger(offer.cap) || offer.cap < 1)) problems.push(`${path}.cap must be a positive integer`);
      if (offer.decision_status !== undefined && !["decided", "open"].includes(offer.decision_status)) problems.push(`${path}.decision_status must be decided or open`);
      if (typeof offer.id !== "string" || !SLUG.test(offer.id)) {
        problems.push(`${path}.id must be a lowercase slug`);
      } else if (seen.has(offer.id)) {
        problems.push(`${path}.id duplicates an earlier offer id: ${offer.id}`);
      } else {
        seen.add(offer.id);
      }
      checkNonEmptyString(offer.name, `${path}.name`, problems);
      if (typeof offer.price_amount !== "number" || !(offer.price_amount > 0)) {
        problems.push(`${path}.price_amount must be a positive number`);
      }
      if (typeof offer.currency !== "string" || !/^[A-Z]{3}$/.test(offer.currency)) {
        problems.push(`${path}.currency must be a three-letter uppercase code`);
      }
      checkNonEmptyString(offer.interval, `${path}.interval`, problems);
      for (const field of ["contents", "delivery"]) {
        if (offer[field] !== undefined && offer[field] !== null) {
          checkNonEmptyString(offer[field], `${path}.${field}`, problems);
        }
      }
      for (const field of ["standalone_value_amount", "unit_cost_amount"]) {
        if (offer[field] !== undefined && offer[field] !== null &&
            (typeof offer[field] !== "number" || !Number.isFinite(offer[field]) || offer[field] < 0)) {
          problems.push(`${path}.${field} must be null (unknown) or a non-negative number`);
        }
      }
    });
  }

  checkStringArray(profile.channels, "profile.channels", problems);
  checkStringArray(profile.compliance_rules, "profile.compliance_rules", problems);
  checkStringArray(profile.live_gates, "profile.live_gates", problems);
  checkNonEmptyString(profile.default_live_gate, "profile.default_live_gate", problems);
  problems.push(...validateBusinessContext(profile.business_context));
  problems.push(...validatePartnerSelectionConfig(profile.partner_selection));
  problems.push(...validateGapSystemsConfig(profile.gap_systems));

  if (!isPlainObject(profile.capacity_caps)) {
    problems.push("profile.capacity_caps must be an object");
  } else {
    for (const [key, value] of Object.entries(profile.capacity_caps)) {
      if (value !== null && (typeof value !== "number" || !Number.isFinite(value) || value < 0)) {
        problems.push(`profile.capacity_caps.${key} must be null (unknown) or a non-negative number`);
      }
    }
  }

  if (!isPlainObject(profile.framework_state)) {
    problems.push("profile.framework_state must be an object");
  } else {
    const knownIds = new Set(FRAMEWORKS.map((f) => f.id));
    for (const id of Object.keys(profile.framework_state)) {
      if (!knownIds.has(id)) problems.push(`profile.framework_state: unknown framework id: ${id}`);
    }
    for (const id of knownIds) {
      if (!(id in profile.framework_state)) {
        problems.push(`profile.framework_state: missing explicit state for: ${id}`);
      }
    }
    for (const [id, state] of Object.entries(profile.framework_state)) {
      const path = `profile.framework_state.${id}`;
      if (!isPlainObject(state)) {
        problems.push(`${path} must be an object`);
        continue;
      }
      for (const key of Object.keys(state)) {
        const allowed = ["maturity", "applicability", "owner_module", "evidence_date", "acceptance_test", "live_gate", "trigger", "canonical_ref", "minimum_stage", "needs_paying_customers", "touches_frontend"];
        if (!allowed.includes(key)) problems.push(`${path}: unknown field: ${key}`);
      }
      if (!MATURITIES.includes(state.maturity)) {
        problems.push(`${path}.maturity must be one of: ${MATURITIES.join(", ")}`);
      }
      if (!APPLICABILITIES.includes(state.applicability)) {
        problems.push(`${path}.applicability must be one of: ${APPLICABILITIES.join(", ")}`);
      }
      if (state.evidence_date !== undefined && !ISO_DATE.test(state.evidence_date ?? "")) {
        problems.push(`${path}.evidence_date must be an ISO date (YYYY-MM-DD)`);
      }
      for (const field of ["owner_module", "acceptance_test", "live_gate", "trigger", "canonical_ref", "minimum_stage"]) {
        if (state[field] !== undefined) checkNonEmptyString(state[field], `${path}.${field}`, problems);
      }
      if (state.minimum_stage !== undefined && !["idea","development","pre-launch","launched","growth","scale"].includes(state.minimum_stage)) problems.push(`${path}.minimum_stage must be a known business stage`);
      for (const field of ["needs_paying_customers", "touches_frontend"]) {
        if (state[field] !== undefined && typeof state[field] !== "boolean") problems.push(`${path}.${field} must be a boolean`);
      }
      if (state.evidence_date !== undefined && ISO_DATE.test(state.evidence_date) && state.evidence_date > new Date().toISOString().slice(0,10)) problems.push(`${path}.evidence_date must not be in the future`);
    }
  }

  problems.push(...validateDecisionQueue(profile.decision_queue));
  return problems;
}
