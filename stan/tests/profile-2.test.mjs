// Stan Profile 2 code-validation tests.
// Run: node --test stan/tests/profile-2.test.mjs
// No database, no network, no live anything. The fixture under
// tests/fixtures/ proves a second, different business is expressible
// as profile config plus adapter declarations alone; it is not
// operating config and must never ship inside Profile 1's codebase.

import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { FRAMEWORKS } from "../core/frameworks.mjs";
import {
  generateRegistry,
  serializeRegistry,
  validateRegistryEntry,
} from "../core/registry.mjs";
import { validateProfile } from "../core/profile-schema.mjs";
import {
  hasPermission,
  validateAuditEntry,
} from "../core/contracts.mjs";
import { exportValidatedProfile } from "../core/data-portability.mjs";
import { evaluateProposal, validateBusinessContext } from "../core/context.mjs";
import {
  scorePartnerTarget,
  validatePartnerSelectionConfig,
} from "../core/partner-selection.mjs";
import {
  GAP_SYSTEMS,
  scoreGapSystem,
  validateGapSystemsConfig,
} from "../core/gap-systems.mjs";
import {
  IDEMPOTENCY_CRITICAL_KINDS,
  idempotencyKey,
  validateAdapterContract,
} from "../adapters/contracts.mjs";
import { scanStan } from "../scripts/scan.mjs";
import { PROFILE_1 } from "../profile/profile-1.mjs";
import { PROFILE_2_ADAPTERS, PROFILE_2_FIXTURE } from "./fixtures/profile-2.mjs";

const STAN_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const clone = (value) => JSON.parse(JSON.stringify(value));

const DECISION = {
  upside: "clearer next step",
  downside: "one day",
  probability: 0.5,
  reversibility: "flag rollback",
  ruin_possible: false,
  alternatives: ["build", "do-nothing"],
  builder_role: "builder",
  checker_role: "independent-checker",
  consequences: { first: "readability", second: "support load", third: "trust" },
};

test("profile 2 fixture validates on known facts only, unknowns null or gated", () => {
  assert.deepEqual(validateProfile(PROFILE_2_FIXTURE), []);
  assert.equal(PROFILE_2_FIXTURE.profile_id, "profile-2");
  assert.notEqual(PROFILE_2_FIXTURE.profile_id, PROFILE_1.profile_id);
  assert.deepEqual(PROFILE_2_FIXTURE.identity, {
    business_name: "Mikayla Klauber",
    legal_entity: null,
  });
  assert.equal(PROFILE_2_FIXTURE.avatar.description, null);
  assert.deepEqual(
    PROFILE_2_FIXTURE.offers.map((o) => o.price_amount),
    [15, 29, 49, 79],
  );
  for (const offer of PROFILE_2_FIXTURE.offers) {
    assert.equal(offer.currency, "USD");
    assert.equal(offer.interval, "one-time");
    assert.equal(offer.decision_status, "open", "open offer is not sellable");
    assert.equal(offer.contents, null, "contents never invented");
    assert.equal(offer.standalone_value_amount, null, "value never invented");
    assert.equal(offer.unit_cost_amount, null, "cost never invented");
    assert.match(offer.delivery, /physical fulfillment/);
    assert.match(offer.delivery, /gated/);
  }
  assert.deepEqual(PROFILE_2_FIXTURE.channels, ["guide", "blog", "shop", "newsletter"]);
  assert.equal(PROFILE_2_FIXTURE.capacity_caps.fulfillment_orders_per_week, null);
  assert.equal(PROFILE_2_FIXTURE.business_context.development_stage, "development");
  assert.equal(PROFILE_2_FIXTURE.business_context.paying_customers, null);
  assert.equal(PROFILE_2_FIXTURE.business_context.revenue_amount, null);
  assert.equal(PROFILE_2_FIXTURE.business_context.live_surfaces, null);
  assert.ok(
    PROFILE_2_FIXTURE.compliance_rules.some((r) => /no compliance claim/i.test(r)),
    "compliance is gated, never asserted",
  );
  assert.ok(PROFILE_2_FIXTURE.decision_queue.length >= 7);
  assert.ok(PROFILE_2_FIXTURE.decision_queue.every((d) => d.status === "open"));
  // No Profile 1 offer or channel shape leaks into the fixture.
  const surface = JSON.stringify({
    identity: PROFILE_2_FIXTURE.identity,
    offers: PROFILE_2_FIXTURE.offers,
    channels: PROFILE_2_FIXTURE.channels,
  });
  for (const leak of ["membership", "flagship", "side plan", "4 weeks"]) {
    assert.ok(!surface.toLowerCase().includes(leak), `no profile 1 leak: ${leak}`);
  }
});

test("profile 2 registry: same 175 definitions, explicit state, deterministic", () => {
  assert.equal(Object.keys(PROFILE_2_FIXTURE.framework_state).length, 175);
  const first = generateRegistry(FRAMEWORKS, PROFILE_2_FIXTURE);
  const second = generateRegistry(FRAMEWORKS, PROFILE_2_FIXTURE);
  assert.equal(first.length, 175);
  assert.equal(serializeRegistry(first), serializeRegistry(second));
  assert.deepEqual(
    first.map((e) => e.framework_id),
    FRAMEWORKS.map((f) => f.id),
    "same definitions, same order as profile 1",
  );
  for (const entry of first) {
    assert.deepEqual(validateRegistryEntry(entry), []);
    assert.equal(entry.profile_id, "profile-2");
    assert.equal(entry.maturity, "absent", "unmapped in fixture, no claim");
    assert.equal(entry.applicability, "parked-until-trigger");
    assert.ok(entry.trigger, "parked entry names its trigger");
    assert.match(entry.live_gate, /fixture/i);
  }
  const profile1Ids = generateRegistry(FRAMEWORKS, PROFILE_1).map((e) => e.framework_id);
  assert.deepEqual(first.map((e) => e.framework_id), profile1Ids);
});

test("isolation: export, permissions, audit, and keys never cross profiles", () => {
  const entries2 = generateRegistry(FRAMEWORKS, PROFILE_2_FIXTURE);
  const entries1 = generateRegistry(FRAMEWORKS, PROFILE_1);
  const collections = {
    events: [
      { profile_id: "profile-2", id: "e2" },
      { profile_id: "profile-1", id: "e1" },
      { profile_id: "profile-3", id: "e3" },
    ],
    customers: [{ profile_id: "profile-1", id: "c1" }],
    orders: [{ profile_id: "profile-2", id: "o2" }],
    content: [{ profile_id: "profile-2", id: "k2" }],
  };
  const exported2 = exportValidatedProfile(PROFILE_2_FIXTURE, [...entries1, ...entries2], collections);
  assert.equal(exported2.profile_id, "profile-2");
  assert.equal(exported2.registry.length, 175);
  assert.ok(exported2.registry.every((e) => e.profile_id === "profile-2"));
  assert.deepEqual(exported2.events.map((r) => r.id), ["e2"]);
  assert.deepEqual(exported2.customers, []);
  assert.deepEqual(exported2.orders.map((r) => r.id), ["o2"]);
  assert.deepEqual(exported2.content.map((r) => r.id), ["k2"]);
  assert.equal(exported2.deletion.supported, true);
  assert.equal(
    exported2.deletion.scope,
    "profile config, registry state, events, customers, orders, content",
  );
  assert.equal(exported2.diagnostics.complete, true);
  const exported1 = exportValidatedProfile(PROFILE_1, [...entries1, ...entries2], collections);
  assert.ok(exported1.registry.every((e) => e.profile_id === "profile-1"));
  assert.deepEqual(exported1.orders, []);

  const grants = [{ profile_id: "profile-1", role: "owner" }];
  assert.equal(hasPermission(grants, "profile-1", "owner"), true);
  assert.equal(hasPermission(grants, "profile-2", "owner"), false);
  assert.deepEqual(
    validateAuditEntry({
      profile_id: "profile-2",
      actor_role: "operator",
      action: "propose",
      target: "fixture",
      dry_run: true,
      approved_by: null,
      created_at: "2026-12-04",
    }),
    [],
  );
  assert.notEqual(
    idempotencyKey("profile-1", "charge", "order-1"),
    idempotencyKey("profile-2", "charge", "order-1"),
  );
});

test("adapter declarations cover the known surfaces and stay unconnected", () => {
  assert.deepEqual(
    PROFILE_2_ADAPTERS.map((a) => a.kind).sort(),
    ["email", "fulfillment", "payments", "site"],
  );
  for (const contract of PROFILE_2_ADAPTERS) {
    assert.deepEqual(validateAdapterContract(contract), []);
    assert.equal(contract.profile_id, PROFILE_2_FIXTURE.profile_id);
    if (IDEMPOTENCY_CRITICAL_KINDS.includes(contract.kind)) {
      assert.ok(!/^n\/?a$/i.test(contract.idempotency.duplicate_behavior));
      assert.ok(!/^n\/?a$/i.test(contract.idempotency.replay_behavior));
    }
    // Declaration only: gated status, no provider, no credential
    // reference, and no evidence date asserting a connection.
    assert.equal(contract.status, "declared-gated");
    assert.equal(contract.provider, null);
    assert.equal(contract.credential_ref, null);
    assert.equal(contract.evidence_date, null);
  }
});

test("partner selection: no type decided means no invented weights or verdict", () => {
  assert.deepEqual(validatePartnerSelectionConfig(PROFILE_2_FIXTURE.partner_selection), []);
  assert.deepEqual(PROFILE_2_FIXTURE.partner_selection.types, []);
  const target = {
    id: "example-target",
    type_id: "anything",
    positive: { audience_fit: 5, reach: 5, channel: 5, contact_quality: 5, warm_intro: 5 },
    negative: {
      existing_internal_solution: 0,
      corporate_approval: 0,
      no_current_audience: 0,
      wrong_decision_maker: 0,
      no_clickable_channel: 0,
    },
    evidence_date: "2026-12-04",
  };
  const unconfigured = scorePartnerTarget(target, PROFILE_2_FIXTURE.partner_selection);
  assert.equal(unconfigured.status, "invalid");
  assert.ok(unconfigured.findings.some((f) => f.includes("not a configured type")));

  // The scoring mechanism itself is profile-agnostic: a synthetic
  // type in test data only, with every factor unknown, can never
  // produce a pursue verdict.
  const synthetic = {
    types: [
      {
        id: "synthetic-type",
        label: "Synthetic type (test data only)",
        positive_weights: { audience_fit: 1, reach: 1, channel: 1, contact_quality: 1, warm_intro: 1 },
        negative_weights: {
          existing_internal_solution: 1,
          corporate_approval: 1,
          no_current_audience: 1,
          wrong_decision_maker: 1,
          no_clickable_channel: 1,
        },
        pursue_threshold: 35,
        watch_threshold: 10,
        minimum_completeness: 0.7,
      },
    ],
  };
  const unknown = {
    ...target,
    type_id: "synthetic-type",
    positive: { audience_fit: null, reach: null, channel: null, contact_quality: null, warm_intro: null },
    negative: {
      existing_internal_solution: null,
      corporate_approval: null,
      no_current_audience: null,
      wrong_decision_maker: null,
      no_clickable_channel: null,
    },
  };
  const thin = scorePartnerTarget(unknown, synthetic);
  assert.equal(thin.status, "insufficient-evidence");
  assert.equal(thin.completeness, 0);
  // Profile 1 partner config is untouched by the empty-types rule.
  assert.deepEqual(validatePartnerSelectionConfig(PROFILE_1.partner_selection), []);
  assert.ok(PROFILE_1.partner_selection.types.length > 0);
});

test("gap systems: all 12 configured, strict defaults, unknown is not zero", () => {
  assert.deepEqual(validateGapSystemsConfig(PROFILE_2_FIXTURE.gap_systems), []);
  assert.equal(PROFILE_2_FIXTURE.gap_systems.systems.length, GAP_SYSTEMS.length);
  for (const system of PROFILE_2_FIXTURE.gap_systems.systems) {
    assert.equal(system.ready_threshold, 100, "strict fixture default");
    assert.equal(system.minimum_completeness, 1, "nothing ready on partial evidence");
    const unknown = Object.fromEntries(system.checks.map((c) => [c.id, null]));
    const result = scoreGapSystem(
      system.id,
      unknown,
      PROFILE_2_FIXTURE.gap_systems,
      PROFILE_2_FIXTURE.business_context.development_stage,
    );
    assert.ok(
      ["insufficient-evidence", "deferred"].includes(result.status),
      `${system.id} unknown checks never read as ready or failed`,
    );
  }
  assert.deepEqual(validateGapSystemsConfig(PROFILE_1.gap_systems), []);
});

test("business context and visual gate judge profile 2 the same way", () => {
  assert.deepEqual(validateBusinessContext(PROFILE_2_FIXTURE.business_context), []);
  const base = {
    id: "slice",
    touches_frontend: false,
    minimum_stage: "development",
    requires_paying_customers: false,
    requires_live_surface: false,
    decision: DECISION,
  };
  assert.equal(evaluateProposal(base, PROFILE_2_FIXTURE.business_context).status, "pass");
  assert.equal(
    evaluateProposal({ ...base, minimum_stage: "growth" }, PROFILE_2_FIXTURE.business_context).status,
    "deferred",
  );
  const needsCustomers = evaluateProposal(
    { ...base, requires_paying_customers: true },
    PROFILE_2_FIXTURE.business_context,
  );
  assert.equal(needsCustomers.status, "fail", "unknown count needs dated evidence");
  const needsLive = evaluateProposal(
    { ...base, requires_live_surface: true },
    PROFILE_2_FIXTURE.business_context,
  );
  assert.equal(needsLive.status, "fail", "unknown live surfaces need dated evidence");
  const frontend = evaluateProposal(
    { ...base, touches_frontend: true },
    PROFILE_2_FIXTURE.business_context,
  );
  assert.equal(frontend.status, "fail", "no screens built, so no visual evidence can pass");
  assert.ok(frontend.findings.some((f) => f.includes("visual_evidence")));
});

test("generic core rules hold for both profiles, not only profile 2", () => {
  // Unknown-as-null is a Core rule, so Profile 1 shapes may use it too.
  const p1Nulls = clone(PROFILE_1);
  p1Nulls.identity.legal_entity = null;
  p1Nulls.avatar.description = null;
  p1Nulls.capacity_caps = { weekly_slots: null };
  p1Nulls.business_context.live_surfaces = null;
  p1Nulls.offers[0].contents = null;
  p1Nulls.offers[0].delivery = null;
  p1Nulls.offers[0].standalone_value_amount = null;
  p1Nulls.offers[0].unit_cost_amount = null;
  assert.deepEqual(validateProfile(p1Nulls), []);
  assert.deepEqual(validateProfile(PROFILE_1), [], "profile 1 unchanged and valid");

  // Invented or malformed economics are rejected in both profiles.
  for (const source of [PROFILE_1, PROFILE_2_FIXTURE]) {
    const badCost = clone(source);
    badCost.offers[0].unit_cost_amount = -1;
    assert.ok(
      validateProfile(badCost).some((p) => p.includes("unit_cost_amount")),
      `${source.profile_id} negative cost rejected`,
    );
    const badValue = clone(source);
    badValue.offers[0].standalone_value_amount = "lots";
    assert.ok(validateProfile(badValue).some((p) => p.includes("standalone_value_amount")));
    const unknownField = clone(source);
    unknownField.offers[0].surprise = true;
    assert.ok(validateProfile(unknownField).some((p) => p.includes("unknown field")));
    const secret = clone(source);
    secret.identity.api_key = "should-never-be-here";
    assert.ok(validateProfile(secret).some((p) => p.includes("secret-shaped")));
  }

  // Explicit framework state is enforced by profile validation
  // itself, for both profiles, not only by registry generation.
  for (const source of [PROFILE_1, PROFILE_2_FIXTURE]) {
    const missing = clone(source);
    delete missing.framework_state[FRAMEWORKS[0].id];
    assert.ok(
      validateProfile(missing).some((p) => p.includes("missing explicit state")),
      `${source.profile_id} missing framework state rejected`,
    );
    const unknown = clone(source);
    unknown.framework_state["p9-nope"] = {
      maturity: "absent",
      applicability: "parked-until-trigger",
      trigger: "never",
    };
    assert.ok(validateProfile(unknown).some((p) => p.includes("unknown framework id")));
  }

  // Live-surface handling: null is unknown (fail), empty is none
  // yet (deferred), recorded surfaces pass. Same rule both profiles.
  const proposal = {
    id: "needs-live",
    touches_frontend: false,
    minimum_stage: "development",
    requires_paying_customers: false,
    requires_live_surface: true,
    decision: DECISION,
  };
  const p1UnknownLive = clone(PROFILE_1.business_context);
  p1UnknownLive.live_surfaces = null;
  assert.equal(evaluateProposal(proposal, p1UnknownLive).status, "fail");
  const p2NoLive = clone(PROFILE_2_FIXTURE.business_context);
  p2NoLive.live_surfaces = [];
  assert.equal(evaluateProposal(proposal, p2NoLive).status, "deferred");
  assert.equal(evaluateProposal(proposal, PROFILE_1.business_context).status, "pass");
});

test("banned-name and core-purity scans pass with the fixture present", () => {
  assert.deepEqual(scanStan(STAN_DIR), []);
});
