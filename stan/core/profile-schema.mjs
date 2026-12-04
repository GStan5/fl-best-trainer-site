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
import {
  CORE_METRIC_DEFINITIONS,
  validateMetricDefinitions,
  validateMetricOverrides,
} from "./metrics.mjs";
import { validateAdapterContracts } from "./adapter-contracts.mjs";
import { isValidIsoDate } from "./dates.mjs";
import { BUSINESS_STAGES } from "./context.mjs";

export const PROFILE_SCHEMA_VERSION = 2;
import { FRAMEWORKS } from "./frameworks.mjs";

/** Top-level profile fields. Anything else is rejected. */
export const PROFILE_FIELDS = Object.freeze([
  "profile_id",
  "schema_version",
  "compliance_status",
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
  "metric_definitions",
  "metric_overrides",
  "adapters",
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
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || v.trim().length === 0)) {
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
    // credential_ref is allowed only as an adapter declaration
    // field, where its value is validated as a reference scheme.
    // Anywhere else, secret-shaped keys fail.
    const isAdapterCredentialRef =
      /^profile\.adapters\[\d+\]\.credential_ref$/.test(`${path}.${key}`);
    if (!isAdapterCredentialRef && SECRET_KEY.test(key)) {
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
  const scanSecretValues = (value, path) => {
    if (typeof value === "string" && /(sk[-_](live|test|proj)|password\s*[:=]\s*\S+|token\s*[:=]\s*\S+|apikey\s*[:=]\s*\S+|authorization\s*[:=]\s*(basic|bearer)\s+\S+|eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{5,}|BEGIN (RSA |EC )?PRIVATE KEY|rk[-_]live|whsec_|gho_|npm_|AIza[0-9A-Za-z_-]{20,}|api[_-]?key\s+\S+|bearer\s+[a-z0-9._-]{8,}|access[_-]?token\s+\S+|ghp_|github[-_]pat|xox[baprs]-|akia[0-9a-z]{16}|[a-f0-9]{32,})/i.test(value)) {
      problems.push(`${path}: credential-shaped values are not allowed in profile config`);
    } else if (Array.isArray(value)) value.forEach((v, i) => scanSecretValues(v, `${path}[${i}]`));
    else if (isPlainObject(value)) Object.entries(value).forEach(([k, v]) => scanSecretValues(v, `${path}.${k}`));
  };
  scanSecretValues(profile, "profile");

  if (typeof profile.profile_id !== "string" || !SLUG.test(profile.profile_id)) {
    problems.push("profile.profile_id must be a lowercase slug");
  }
  if (!["gated", "confirmed"].includes(profile.compliance_status)) {
    problems.push("profile.compliance_status must be gated or confirmed");
  }
  if (profile.schema_version !== PROFILE_SCHEMA_VERSION) {
    problems.push(
      `profile.schema_version must be ${PROFILE_SCHEMA_VERSION}; older shapes must be migrated explicitly`,
    );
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
        if (!["id", "name", "price_amount", "currency", "interval", "cap", "decision_status", "sellable", "contents", "delivery", "standalone_value_amount", "unit_cost_amount", "guarantee_terms", "shipping_charge_amount", "inventory_status", "tax_treatment"].includes(key)) problems.push(`${path}: unknown field: ${key}`);
      }
      for (const key of ["id", "name", "price_amount", "currency", "interval", "decision_status", "sellable", "contents", "delivery", "standalone_value_amount", "unit_cost_amount", "guarantee_terms", "shipping_charge_amount", "inventory_status", "tax_treatment"]) {
        if (!(key in offer)) problems.push(`${path}: missing field: ${key}`);
      }
      if (offer.cap !== undefined && (!Number.isInteger(offer.cap) || offer.cap < 1)) problems.push(`${path}.cap must be a positive integer`);
      if (!["decided", "open"].includes(offer.decision_status)) problems.push(`${path}.decision_status is required and must be decided or open`);
      if (typeof offer.id !== "string" || !SLUG.test(offer.id)) {
        problems.push(`${path}.id must be a lowercase slug`);
      } else if (seen.has(offer.id)) {
        problems.push(`${path}.id duplicates an earlier offer id: ${offer.id}`);
      } else {
        seen.add(offer.id);
      }
      checkNonEmptyString(offer.name, `${path}.name`, problems);
      if (typeof offer.price_amount !== "number" || !Number.isFinite(offer.price_amount) || !(offer.price_amount > 0)) {
        problems.push(`${path}.price_amount must be a positive number`);
      }
      if (typeof offer.currency !== "string" || !/^[A-Z]{3}$/.test(offer.currency)) {
        problems.push(`${path}.currency must be a three-letter uppercase code`);
      }
      checkNonEmptyString(offer.interval, `${path}.interval`, problems);
      for (const field of ["contents", "delivery", "guarantee_terms", "tax_treatment"]) {
        if (offer[field] !== null) {
          checkNonEmptyString(offer[field], `${path}.${field}`, problems);
        }
      }
      for (const field of ["standalone_value_amount", "unit_cost_amount", "shipping_charge_amount"]) {
        if (offer[field] !== null &&
            (typeof offer[field] !== "number" || !Number.isFinite(offer[field]) || offer[field] < 0)) {
          problems.push(`${path}.${field} must be null (unknown) or a non-negative number`);
        }
      }
      if (
        offer.inventory_status !== null &&
        !["unknown", "in-stock", "out-of-stock", "not-applicable"].includes(offer.inventory_status)
      ) {
        problems.push(`${path}.inventory_status must be null, unknown, in-stock, out-of-stock, or not-applicable`);
      }
      if (typeof offer.sellable !== "boolean") {
        problems.push(`${path}.sellable must be a boolean`);
      } else if (offer.sellable) {
        // Unknown operating facts cannot be sold around. Content may
        // be built later in development, but sellable stays false
        // until every operating fact is recorded.
        const unknownFacts = [
          "contents", "delivery", "standalone_value_amount", "unit_cost_amount",
          "guarantee_terms", "shipping_charge_amount", "tax_treatment",
        ].filter((field) => offer[field] === null || offer[field] === undefined);
        if (offer.decision_status === "open") unknownFacts.push("decision_status");
        if (!["in-stock", "not-applicable"].includes(offer.inventory_status)) {
          unknownFacts.push("inventory_status");
        }
        for (const field of ["contents", "delivery", "guarantee_terms", "tax_treatment"]) {
          const value = typeof offer[field] === "string" ? offer[field].trim() : "";
          if (value.length < 10 || new Set(value.toLowerCase()).size < 5 || value.split(/\s+/).length < 2 ||
              value.split(/\s+/).some((word) => word.length >= 4 && new Set(word.toLowerCase()).size === 1)) {
            problems.push(`${path}.sellable cannot be true: ${field} is not substantively specified`);
          }
        }
        if (!(offer.standalone_value_amount >= offer.price_amount)) {
          problems.push(`${path}.sellable cannot be true: standalone_value_amount must cover price_amount`);
        }
        if (offer.unit_cost_amount > offer.price_amount) {
          problems.push(`${path}.sellable cannot be true: unit_cost_amount exceeds price_amount`);
        }
        if (!(offer.price_amount >= 1)) {
          problems.push(`${path}.sellable cannot be true: price_amount must be at least 1`);
        }
        if (!["USD", "EUR", "GBP", "CAD", "AUD", "JPY", "CHF", "NZD"].includes(offer.currency)) {
          problems.push(`${path}.sellable cannot be true: currency is not a supported code`);
        }
        if (!["one-time", "week", "4 weeks", "month", "year", "first month"].includes(offer.interval)) {
          problems.push(`${path}.sellable cannot be true: interval is not a known billing interval`);
        }
        if (unknownFacts.length > 0) {
          problems.push(
            `${path}.sellable cannot be true while operating facts are unknown: ${unknownFacts.join(", ")}`,
          );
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
  problems.push(
    ...validateMetricDefinitions(
      profile.metric_definitions,
      "profile.metric_definitions",
      CORE_METRIC_DEFINITIONS.map((definition) => definition.id),
    ),
  );
  problems.push(
    ...validateMetricOverrides(profile.metric_overrides, "profile.metric_overrides"),
  );
  problems.push(
    ...validateAdapterContracts(profile.adapters, profile.profile_id)
      .map((problem) => `profile.${problem}`),
  );
  if (Array.isArray(profile.adapters)) {
    const liveSurfaces = profile.business_context?.live_surfaces;
    profile.adapters.forEach((adapter, index) => {
      if (
        adapter?.status === "connected" &&
        (!Array.isArray(liveSurfaces) || liveSurfaces.length === 0)
      ) {
        problems.push(
          `profile.adapters[${index}] cannot be connected without a recorded live surface`,
        );
      }
    });
  }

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
      if (state.evidence_date !== undefined && !isValidIsoDate(state.evidence_date)) {
        problems.push(`${path}.evidence_date must be a valid ISO calendar date (YYYY-MM-DD)`);
      }
      for (const field of ["owner_module", "acceptance_test", "live_gate", "trigger", "canonical_ref", "minimum_stage"]) {
        if (state[field] !== undefined) checkNonEmptyString(state[field], `${path}.${field}`, problems);
      }
      if (state.minimum_stage !== undefined && !["idea","development","pre-launch","launched","growth","scale"].includes(state.minimum_stage)) problems.push(`${path}.minimum_stage must be a known business stage`);
      for (const field of ["needs_paying_customers", "touches_frontend"]) {
        if (state[field] !== undefined && typeof state[field] !== "boolean") problems.push(`${path}.${field} must be a boolean`);
      }
      if (state.evidence_date !== undefined && isValidIsoDate(state.evidence_date) && state.evidence_date > new Date().toISOString().slice(0,10)) problems.push(`${path}.evidence_date must not be in the future`);
      if (state.applicability === "launch-required" && (!state.owner_module || !state.acceptance_test || !state.evidence_date)) {
        problems.push(`${path} launch-required needs owner_module, acceptance_test, and evidence_date`);
      }
      if (["parked-until-trigger", "blocked-by-rule"].includes(state.applicability) && !state.trigger) {
        problems.push(`${path} parked or blocked needs trigger`);
      }
      if (state.applicability === "post-launch" && ["idea", "development", "pre-launch"].includes(state.minimum_stage)) {
        problems.push(`${path} post-launch minimum_stage must be launched or later`);
      }
      if (state.canonical_ref !== undefined && state.canonical_ref !== null) {
        if (!knownIds.has(state.canonical_ref)) problems.push(`${path}.canonical_ref is unknown`);
        if (state.canonical_ref === id) problems.push(`${path}.canonical_ref cannot reference itself`);
      }
      if (state.maturity !== "absent" && MATURITIES.includes(state.maturity) && !state.evidence_date) {
        problems.push(`${path} maturity above absent needs evidence_date`);
      }
      if (state.applicability === "launch-required" && !["idea", "development", "pre-launch"].includes(state.minimum_stage ?? "development")) {
        problems.push(`${path} launch-required minimum_stage must be pre-launch or earlier`);
      }
      if (["preview-proven", "operating", "proven"].includes(state.maturity) && (!state.owner_module || !state.acceptance_test)) {
        problems.push(`${path} maturity ${state.maturity} needs owner_module and acceptance_test`);
      }
      if (["preview-proven", "operating", "proven"].includes(state.maturity)) {
        const stage = profile.business_context?.development_stage;
        if (state.maturity === "proven" && !["launched", "growth", "scale"].includes(stage)) problems.push(`${path}.maturity proven requires launched stage or later`);
        if (!isValidIsoDate(state.evidence_date) || (Date.now() - Date.parse(state.evidence_date)) > 366 * 86400000) problems.push(`${path}.maturity ${state.maturity} requires evidence within 366 days`);
      }
    }
  }

  if (isPlainObject(profile.framework_state)) {
    for (const id of Object.keys(profile.framework_state)) {
      const seen = new Set([id]);
      let current = profile.framework_state[id]?.canonical_ref;
      while (current) {
        if (seen.has(current)) { problems.push(`profile.framework_state.${id}.canonical_ref cycle`); break; }
        seen.add(current);
        current = profile.framework_state[current]?.canonical_ref;
      }
    }
  }
  if (!Array.isArray(profile.live_gates) || profile.live_gates.length === 0 || !profile.live_gates.includes(profile.default_live_gate)) {
    problems.push("profile.default_live_gate must be one of profile.live_gates");
  }
  const anySellable = Array.isArray(profile.offers) && profile.offers.some((offer) => isPlainObject(offer) && offer.sellable === true);
  if (anySellable) {
    const live = profile.business_context?.live_surfaces;
    if (!Array.isArray(live) || live.length === 0 || live.some((v) => typeof v !== "string" || v.trim().length === 0)) {
      problems.push("profile cannot have a sellable offer without a recorded live surface");
    }
    const stage = profile.business_context?.development_stage;
    if (BUSINESS_STAGES.indexOf(stage) < BUSINESS_STAGES.indexOf("pre-launch")) {
      problems.push("profile cannot have a sellable offer before pre-launch stage");
    }
    if (!Array.isArray(profile.compliance_rules) || profile.compliance_rules.length === 0 ||
        profile.compliance_rules.some((rule) => typeof rule !== "string" || rule.trim().length < 10 || rule.trim().split(/\s+/).length < 2)) {
      problems.push("profile cannot have a sellable offer without substantive compliance rules");
    }
    if (Array.isArray(live) && live.some((surface) => typeof surface !== "string" || surface.trim().length < 3)) {
      problems.push("profile cannot have a sellable offer without a substantive live surface");
    }
    if (!profile.identity?.legal_entity) {
      problems.push("profile cannot have a sellable offer without a legal entity");
    }
    if (profile.compliance_status !== "confirmed") {
      problems.push("profile cannot have a sellable offer while compliance_status is not confirmed");
    }
    const adapters = Array.isArray(profile.adapters) ? profile.adapters : [];
    const requiredOps = { site: "publish-content", payments: "charge" };
    for (const kind of ["site", "payments"]) {
      if (!adapters.some((adapter) => isPlainObject(adapter) && adapter.kind === kind && adapter.status === "connected" && Array.isArray(adapter.operations) && adapter.operations.includes(requiredOps[kind]))) {
        problems.push(`profile cannot have a sellable offer without a connected ${kind} adapter exposing ${requiredOps[kind]}`);
      }
    }
  }
  problems.push(...validateDecisionQueue(profile.decision_queue));
  return problems;
}
