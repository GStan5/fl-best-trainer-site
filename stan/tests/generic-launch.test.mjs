// Stan generic launch-system tests.
// Run: node --test stan/tests/generic-launch.test.mjs
// No database, no network, no live anything, no frontend.

import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  CORE_METRIC_DEFINITIONS,
  evaluateMetricObservation,
  resolveMetricDefinitions,
  validateMetricDefinitions,
} from "../core/metrics.mjs";
import { validateProfile } from "../core/profile-schema.mjs";
import {
  deleteValidatedProfileCollections,
  exportValidatedProfile,
} from "../core/data-portability.mjs";
import {
  validateAdapterContract,
  validateAdapterContracts,
} from "../adapters/contracts.mjs";
import {
  loadRegistryProfile,
  parseRegistryArgs,
  resolveRegistryPaths,
} from "../scripts/generate-registry.mjs";
import { evaluateProposal, SCREEN_CLASSES, VISUAL_DIMENSIONS } from "../core/context.mjs";
import { idempotencyKey } from "../core/adapter-contracts.mjs";
import { scanStan } from "../scripts/scan.mjs";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FRAMEWORKS } from "../core/frameworks.mjs";
import { generateRegistry } from "../core/registry.mjs";
import { PROFILE_1 } from "../profile/profile-1.mjs";
import { PROFILE_2_FIXTURE } from "./fixtures/profile-2.mjs";

const STAN_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const clone = (value) => JSON.parse(JSON.stringify(value));

test("profile metric definitions: generic Core, funnel metrics owned by profile", () => {
  assert.deepEqual(
    CORE_METRIC_DEFINITIONS.map((definition) => definition.id),
    ["opt-in-rate", "lead-to-buyer-rate"],
  );
  assert.deepEqual(validateMetricDefinitions(CORE_METRIC_DEFINITIONS), []);

  const profile1 = resolveMetricDefinitions(PROFILE_1);
  assert.deepEqual(
    profile1.map((definition) => definition.id),
    [
      "opt-in-rate",
      "lead-to-buyer-rate",
      "trial-start-rate",
      "trial-to-buyer-rate",
      "retest-completion-rate",
    ],
  );
  assert.ok(profile1.every((definition) => definition.bar === null));

  const profile2 = resolveMetricDefinitions(PROFILE_2_FIXTURE);
  assert.deepEqual(
    profile2.map((definition) => definition.id),
    ["opt-in-rate", "lead-to-buyer-rate"],
    "no profile 1 funnel metric leaks into profile 2",
  );
  assert.deepEqual(PROFILE_2_FIXTURE.metric_definitions, []);

  const redefined = clone(PROFILE_1);
  redefined.metric_definitions.push({
    id: "opt-in-rate",
    numerator: "signups",
    denominator: "visitors",
    minimum_sample: 10,
    window_days: 7,
    bar: null,
    direction: "higher-is-better",
  });
  assert.ok(
    validateProfile(redefined).some((problem) => problem.includes("reserved metric")),
  );

  for (const mutate of [
    (profile) => { profile.metric_definitions[0].minimum_sample = 0; },
    (profile) => { profile.metric_definitions[0].window_days = 0; },
    (profile) => { profile.metric_definitions[0].bar = 1.1; },
    (profile) => { profile.metric_definitions[0].direction = "sideways"; },
    (profile) => {
      profile.metric_definitions[0].denominator =
        profile.metric_definitions[0].numerator;
    },
    (profile) => { profile.metric_definitions[0].surprise = true; },
  ]) {
    const bad = clone(PROFILE_1);
    mutate(bad);
    assert.ok(validateProfile(bad).length > 0);
  }
});

test("metric observations: blank never zero, sample gates verdicts, level and rate", () => {
  const profile = clone(PROFILE_1);
  profile.metric_overrides = [
    { id: "lead-to-buyer-rate", bar: 0.2 },
  ];
  const observation = {
    numerator_count: 25,
    denominator_count: 100,
    prior_rate: 0.2,
    window_start: "2026-11-07",
    window_end: "2026-12-04",
    evidence_date: "2026-12-04",
    as_of_date: "2026-12-04",
  };
  const unknown = evaluateMetricObservation(profile, "lead-to-buyer-rate", {
    ...observation,
    numerator_count: null,
  });
  assert.equal(unknown.status, "blank");
  assert.equal(unknown.rate, null);
  assert.equal(unknown.verdict, "unjudged");

  const zeroDenominator = evaluateMetricObservation(profile, "lead-to-buyer-rate", {
    ...observation,
    numerator_count: 0,
    denominator_count: 0,
    prior_rate: null,
  });
  assert.equal(zeroDenominator.status, "blank");
  assert.equal(zeroDenominator.rate, null, "zero denominator is not a zero rate");

  const thin = evaluateMetricObservation(profile, "lead-to-buyer-rate", {
    ...observation,
    numerator_count: 1,
    denominator_count: 2,
    prior_rate: null,
  });
  assert.equal(thin.status, "insufficient-sample");
  assert.equal(thin.rate, 0.5);
  assert.equal(thin.verdict, "unjudged", "one dot cannot pass a bar");

  const judged = evaluateMetricObservation(
    profile,
    "lead-to-buyer-rate",
    observation,
  );
  assert.equal(judged.status, "judgeable");
  assert.equal(judged.level, 0.25);
  assert.ok(Math.abs(judged.change - 0.05) < 1e-12);
  assert.ok(Math.abs(judged.rate_of_change - 0.25) < 1e-12);
  assert.equal(judged.verdict, "meets-bar", "profile override sets the Core bar");

  const lowerProfile = clone(profile);
  lowerProfile.metric_overrides = [
    { id: "lead-to-buyer-rate", bar: 0.2, direction: "lower-is-better" },
  ];
  const lowerIsBetter = evaluateMetricObservation(
    lowerProfile,
    "lead-to-buyer-rate",
    { ...observation, prior_rate: 0 },
  );
  assert.equal(lowerIsBetter.verdict, "misses-bar");
  assert.equal(lowerIsBetter.rate_of_change, null, "zero prior has no rate of change");

  for (const badObservation of [
    { ...observation, numerator_count: 101 },
    { ...observation, evidence_date: "2026-02-99" },
    { ...observation, window_start: "2026-12-04" },
    { ...observation, evidence_date: "2026-11-01", as_of_date: "2026-12-04" },
    {
      ...observation,
      window_start: "2020-01-01",
      window_end: "2020-01-28",
      evidence_date: "2020-01-28",
      as_of_date: "2026-12-04",
    },
  ]) {
    assert.equal(
      evaluateMetricObservation(profile, "lead-to-buyer-rate", badObservation).status,
      "invalid",
    );
  }
  assert.throws(
    () => evaluateMetricObservation(profile, "caller-invented-rate", observation),
    /unknown metric id/,
  );
});

test("adapters live in validated profile config and gated means unconnected", () => {
  assert.deepEqual(validateProfile(PROFILE_1), []);
  assert.deepEqual(validateProfile(PROFILE_2_FIXTURE), []);
  assert.ok(PROFILE_1.adapters.every((adapter) => adapter.status === "declared-gated"));
  assert.ok(PROFILE_2_FIXTURE.adapters.every((adapter) => adapter.status === "declared-gated"));
  assert.deepEqual(
    validateAdapterContracts(PROFILE_1.adapters, PROFILE_1.profile_id),
    [],
  );

  const connectedWithoutEvidence = clone(PROFILE_1.adapters[0]);
  connectedWithoutEvidence.status = "connected";
  assert.ok(
    validateAdapterContract(connectedWithoutEvidence).some((problem) =>
      problem.includes("provider"),
    ),
  );

  const connected = {
    ...clone(PROFILE_1.adapters[0]),
    status: "connected",
    provider: "example-provider",
    credential_ref: "vault/example-provider",
    evidence_date: "2026-12-04",
  };
  assert.deepEqual(validateAdapterContract(connected), []);

  const wrongProfile = clone(PROFILE_1);
  wrongProfile.adapters[0].profile_id = "profile-2";
  assert.ok(
    validateProfile(wrongProfile).some((problem) => problem.includes("must match")),
  );

  const duplicate = clone(PROFILE_1);
  duplicate.adapters[1].id = duplicate.adapters[0].id;
  assert.ok(
    validateProfile(duplicate).some((problem) => problem.includes("duplicates")),
  );

  const secretValue = clone(PROFILE_1);
  secretValue.adapters[0].credential_ref = "not a reference value!";
  assert.ok(
    validateProfile(secretValue).some((problem) =>
      problem.includes("never a credential value"),
    ),
  );
});

test("offer operating unknowns are explicit and validated in both profiles", () => {
  for (const offer of PROFILE_2_FIXTURE.offers) {
    assert.equal(offer.guarantee_terms, null);
    assert.equal(offer.shipping_charge_amount, null);
    assert.equal(offer.inventory_status, "unknown");
    assert.equal(offer.tax_treatment, null);
    assert.equal(offer.decision_status, "open", "unknown operating facts stay unsellable");
  }
  for (const source of [PROFILE_1, PROFILE_2_FIXTURE]) {
    const badShipping = clone(source);
    badShipping.offers[0].shipping_charge_amount = -1;
    assert.ok(
      validateProfile(badShipping).some((problem) =>
        problem.includes("shipping_charge_amount"),
      ),
    );
    const badInventory = clone(source);
    badInventory.offers[0].inventory_status = "plenty";
    assert.ok(
      validateProfile(badInventory).some((problem) =>
        problem.includes("inventory_status"),
      ),
    );
  }
});

test("validated export reports missing profile ids instead of dropping silently", () => {
  const exported = exportValidatedProfile(PROFILE_1, [], {
    customers: [],
    orders: [],
    content: [],
    events: [
      { profile_id: "profile-1", id: "own" },
      { profile_id: "profile-2", id: "other" },
      { id: "missing" },
    ],
  });
  assert.deepEqual(exported.events.map((row) => row.id), ["own"]);
  assert.equal(exported.diagnostics.missing_profile_id_rows.events, 1);
  assert.equal(exported.diagnostics.complete, false);

  const invalidProfile = clone(PROFILE_1);
  delete invalidProfile.metric_definitions;
  assert.throws(
    () => exportValidatedProfile(invalidProfile, []),
    /profile validation FAILED/,
  );
  assert.throws(
    () => exportValidatedProfile(PROFILE_1, [], { surprise: [] }),
    /unknown collection/,
  );
});

test("deletion contract verifies remaining rows and incomplete ownership", () => {
  const collections = {
    customers: [],
    content: [],
    events: [
      { profile_id: "profile-1", id: "own" },
      { profile_id: "profile-2", id: "other" },
    ],
    orders: [{ profile_id: "profile-1", id: "order" }],
  };
  const deleted = deleteValidatedProfileCollections(
    PROFILE_1,
    generateRegistry(FRAMEWORKS, PROFILE_1),
    collections,
    { confirmation_profile_id: "profile-1", requested_at: "2026-12-04" },
  );
  assert.equal(deleted.tombstone.deleted_counts.events, 1);
  assert.equal(deleted.tombstone.deleted_counts.orders, 1);
  assert.deepEqual(deleted.remaining.events.map((row) => row.id), ["other"]);
  assert.equal(deleted.verification.remaining_profile_rows, 0);
  assert.equal(deleted.verification.complete, true);

  const incomplete = deleteValidatedProfileCollections(
    PROFILE_1,
    [],
    { events: [{ id: "missing-owner" }], customers: [], orders: [], content: [] },
    { confirmation_profile_id: "profile-1", requested_at: "2026-12-04" },
  );
  assert.equal(incomplete.verification.complete, false);
  assert.equal(incomplete.verification.missing_profile_id_rows.events, 1);

  assert.throws(
    () =>
      deleteValidatedProfileCollections(PROFILE_1, [], {}, {
        confirmation_profile_id: "profile-2",
        requested_at: "2026-12-04",
      }),
    /confirmation must exactly match/,
  );
});

test("registry generator is profile-parameterized and path-confined", async () => {
  assert.deepEqual(
    parseRegistryArgs([
      "--profile-module", "tests/fixtures/profile-2.mjs",
      "--export-name", "PROFILE_2_FIXTURE",
      "--output", "generated/registry-profile-2.json",
    ]),
    {
      profileModule: "tests/fixtures/profile-2.mjs",
      exportName: "PROFILE_2_FIXTURE",
      output: "generated/registry-profile-2.json",
    },
  );
  const profile = await loadRegistryProfile({
    stanDir: STAN_DIR,
    profileModule: "tests/fixtures/profile-2.mjs",
    exportName: "PROFILE_2_FIXTURE",
  });
  assert.equal(profile.profile_id, "profile-2");
  assert.throws(
    () => resolveRegistryPaths({ stanDir: STAN_DIR, profileModule: "../outside.mjs" }),
    /must stay inside/,
  );
  assert.throws(
    () => resolveRegistryPaths({ stanDir: STAN_DIR, output: "profile/registry.json" }),
    /must stay inside/,
  );
  assert.throws(() => parseRegistryArgs(["--surprise", "x"]), /unknown argument/);
});

test("checker regressions: gated secrets, sellability, omitted data, schema version", () => {
  const gatedSecret = clone(PROFILE_1);
  gatedSecret.adapters[1].provider = "example-provider";
  gatedSecret.adapters[1].credential_ref = "vault/example-provider";
  assert.ok(
    validateProfile(gatedSecret).some((problem) =>
      problem.includes("must be null unless status is connected"),
    ),
  );

  const slugSecret = clone(PROFILE_1.adapters[1]);
  slugSecret.status = "connected";
  slugSecret.provider = "example-provider";
  slugSecret.credential_ref = "fake-slug-shaped-key";
  slugSecret.evidence_date = "2026-12-04";
  assert.ok(
    validateAdapterContract(slugSecret).some((problem) =>
      problem.includes("never a credential value"),
    ),
  );

  const misplacedRef = clone(PROFILE_1);
  misplacedRef.capacity_caps.credential_ref = "vault/example";
  assert.ok(
    validateProfile(misplacedRef).some((problem) =>
      problem.includes("secret-shaped"),
    ),
  );

  const sellableUnknown = clone(PROFILE_2_FIXTURE);
  sellableUnknown.offers[0].decision_status = "decided";
  sellableUnknown.offers[0].sellable = true;
  assert.ok(
    validateProfile(sellableUnknown).some((problem) =>
      problem.includes("sellable cannot be true"),
    ),
  );

  const omittedExport = exportValidatedProfile(PROFILE_1, [], {});
  assert.equal(omittedExport.diagnostics.complete, false);
  assert.deepEqual(omittedExport.diagnostics.omitted_collections, [
    "events",
    "customers",
    "orders",
    "content",
  ]);

  const omittedDeletion = deleteValidatedProfileCollections(
    PROFILE_1,
    [],
    {},
    { confirmation_profile_id: "profile-1", requested_at: "2026-12-04" },
  );
  assert.equal(omittedDeletion.verification.complete, false);
  assert.equal(omittedDeletion.tombstone.config_deleted, false);
  assert.throws(
    () =>
      deleteValidatedProfileCollections(PROFILE_1, [], {}, {
        confirmation_profile_id: "profile-1",
        requested_at: "2999-02-99",
      }),
    /valid ISO calendar date/,
  );

  const oldSchema = clone(PROFILE_1);
  oldSchema.schema_version = 1;
  assert.ok(
    validateProfile(oldSchema).some((problem) => problem.includes("schema_version must be 2")),
  );
  const infinitePrice = clone(PROFILE_1);
  infinitePrice.offers[0].price_amount = Infinity;
  assert.ok(
    validateProfile(infinitePrice).some((problem) => problem.includes("price_amount")),
  );
});


test("re-check regressions: sellability, freshness, deletion, scan, residuals", () => {
  // Sellable requires live surface, confirmed compliance, connected
  // site+payments, decided status, substantive operating facts.
  const junk = clone(PROFILE_2_FIXTURE);
  Object.assign(junk.offers[0], {
    sellable: true, contents: "x", delivery: "x", standalone_value_amount: 0,
    unit_cost_amount: 0, guarantee_terms: "x", shipping_charge_amount: 0,
    inventory_status: "in-stock", tax_treatment: "x",
  });
  delete junk.offers[0].decision_status;
  junk.business_context.live_surfaces = null;
  const junkProblems = validateProfile(junk);
  for (const needle of ["decision_status", "live surface", "compliance_status", "connected site", "connected payments", "substantively"]) {
    assert.ok(junkProblems.some((problem) => problem.includes(needle)), needle);
  }

  // Ancient window with fresh evidence is stale; window identity kept.
  const stale = evaluateMetricObservation(PROFILE_1, "opt-in-rate", {
    numerator_count: 50, denominator_count: 100, prior_rate: null,
    window_start: "2020-01-01", window_end: "2020-01-28",
    evidence_date: "2026-12-04", as_of_date: "2026-12-04",
  });
  assert.equal(stale.status, "invalid");
  assert.ok(stale.findings.some((finding) => finding.includes("window is stale")));
  const fresh = evaluateMetricObservation(PROFILE_1, "opt-in-rate", {
    numerator_count: 50, denominator_count: 100, prior_rate: null,
    window_start: "2026-11-07", window_end: "2026-12-04",
    evidence_date: "2026-12-04", as_of_date: "2026-12-04",
  });
  assert.equal(fresh.window_start, "2026-11-07");
  assert.equal(fresh.window_end, "2026-12-04");

  // Deletion symmetric with export: nested cross-profile + future date.
  assert.throws(
    () => deleteValidatedProfileCollections(
      PROFILE_1, [],
      { events: [{ profile_id: "profile-1", nested: { profile_id: "profile-2" } }], customers: [], orders: [], content: [] },
      { confirmation_profile_id: "profile-1", requested_at: "2026-12-04" },
    ),
    /cross-profile|profile-2/,
  );
  assert.throws(
    () => deleteValidatedProfileCollections(
      PROFILE_1, [], {},
      { confirmation_profile_id: "profile-1", requested_at: "2999-01-01" },
    ),
    /future/,
  );

  // Scan bypasses: concatenated banned name, .txt file, camelCase metric.
  const dir = mkdtempSync(join(tmpdir(), "stan-scan-"));
  mkdirSync(join(dir, "core"), { recursive: true });
  mkdirSync(join(dir, "profile"), { recursive: true });
  writeFileSync(join(dir, "profile", "profile-1.mjs"),
    "export const P = { metric_definitions: [{ id: 'trial-start-rate' }], metric_overrides: [] };");
  const banned = ["al", "ex"].join("");
  writeFileSync(join(dir, "core", "a.txt"), `${banned}123\n`);
  writeFileSync(join(dir, "core", "b.mjs"), "const trialStartRate = 1;\n");
  const hits = scanStan(dir);
  assert.ok(hits.some((hit) => hit.file.endsWith("a.txt") && hit.kind === "banned-name"));
  assert.ok(hits.some((hit) => hit.file.endsWith("b.mjs") && hit.kind.includes("profile-metric")));

  // Adapter residuals.
  assert.notEqual(idempotencyKey("a:b", "c", "d"), idempotencyKey("a", "b:c", "d"));
  const payments = clone(PROFILE_1.adapters.find((adapter) => adapter.kind === "payments"));
  payments.status = "connected";
  payments.provider = "provider-x";
  payments.credential_ref = "vault/sk-live-" + "a".repeat(32);
  payments.evidence_date = "2026-12-04";
  payments.idempotency.duplicate_behavior = "N/A - duplicates charge again";
  const adapterProblems = validateAdapterContract(payments);
  assert.ok(adapterProblems.some((problem) => problem.includes("credential_ref")));
  assert.ok(adapterProblems.some((problem) => problem.includes("duplicate_behavior")));

  // Visual gate: core dimensions cannot be not-applicable; captures distinct.
  const weakEvidence = Object.fromEntries(SCREEN_CLASSES.map((screen) => [screen, {
    capture: "x",
    checks: Object.fromEntries(VISUAL_DIMENSIONS.map((d) => [d, d === "spacing" ? "unchanged" : "not-applicable"])),
  }]));
  const weak = evaluateProposal({
    id: "weak-frontend", touches_frontend: true, minimum_stage: "development",
    requires_paying_customers: false, requires_live_surface: false,
    decision: {
      upside: "clearer", downside: "one day", probability: 0.7,
      reversibility: "flag rollback", ruin_possible: false,
      alternatives: ["build", "do-nothing"],
      builder_role: "builder", checker_role: "independent-checker",
      consequences: { first: "readability", second: "support", third: "trust" },
    },
    visual_evidence: weakEvidence,
  }, PROFILE_1.business_context);
  assert.equal(weak.status, "fail");
  assert.ok(weak.findings.some((finding) => finding.includes("cannot be not-applicable")));
  assert.ok(weak.findings.some((finding) => finding.includes("distinct")));
});


test("round-4 regressions: junk sellable, visual flag, nested variants, scan concat", () => {
  const junk = clone(PROFILE_2_FIXTURE);
  junk.business_context.development_stage = "idea";
  junk.business_context.live_surfaces = [" "];
  junk.compliance_rules = [];
  junk.identity.legal_entity = null;
  junk.compliance_status = "confirmed";
  Object.assign(junk.offers[0], {
    sellable: true, decision_status: "decided", price_amount: 0.001,
    currency: "XXX", interval: "banana", contents: "xxxxxxxxxx",
    delivery: "xxxxxxxxxx", standalone_value_amount: 0.01,
    unit_cost_amount: 99999, guarantee_terms: "xxxxxxxxxx",
    shipping_charge_amount: 0, inventory_status: "in-stock",
    tax_treatment: "xxxxxxxxxx",
  });
  for (const adapter of junk.adapters) {
    if (["site", "payments"].includes(adapter.kind)) {
      adapter.status = "connected"; adapter.provider = "x";
      adapter.credential_ref = "vault/xxx"; adapter.evidence_date = "2026-12-04";
      adapter.operations = ["foo"];
    }
  }
  assert.ok(validateProfile(junk).length >= 6, validateProfile(junk).join("; "));

  const proposal = {
    id: "x", touches_frontend: "yes", minimum_stage: "development",
    requires_paying_customers: false, requires_live_surface: false,
    decision: {
      upside: "u", downside: "d", probability: Number.NaN,
      reversibility: "r", ruin_possible: false,
      alternatives: ["do-nothing", "do-nothing"],
      builder_role: "builder", checker_role: "builder ",
      consequences: { first: "a", second: "b", third: "c" },
    },
  };
  const judged = evaluateProposal(proposal, PROFILE_1.business_context);
  assert.equal(judged.status, "fail");
  assert.ok(judged.findings.some((f) => f.includes("touches_frontend must be")));
  assert.ok(judged.findings.some((f) => f.includes("probability")));
  assert.ok(judged.findings.some((f) => f.includes("checker is never")));

  for (const nested of [{ profileId: "profile-2" }, { owner_profile_id: "profile-2" }, { profile_id: "" }, { profile_id: 2 }]) {
    assert.throws(() => exportValidatedProfile(PROFILE_1, [{ profile_id: "profile-1" }], {
      events: [{ profile_id: "profile-1", nested }], customers: [], orders: [], content: [],
    }), /cross-profile/);
  }
  const emptyRegistry = exportValidatedProfile(PROFILE_1, [], {
    events: [], customers: [], orders: [], content: [],
  });
  assert.equal(emptyRegistry.diagnostics.complete, false);
  assert.throws(() => deleteValidatedProfileCollections(PROFILE_1, [], {}, {
    confirmation_profile_id: "profile-1", requested_at: "1900-01-01",
  }), /stale/);

  const future = evaluateMetricObservation(PROFILE_1, "opt-in-rate", {
    numerator_count: 50, denominator_count: 100, prior_rate: null,
    window_start: "2999-01-01", window_end: "2999-01-28",
    evidence_date: "2999-01-28", as_of_date: "2999-01-28",
  });
  assert.equal(future.status, "invalid");
  const erased = clone(PROFILE_1);
  erased.metric_overrides = [{ id: "opt-in-rate", minimum_sample: 1, window_days: 1, bar: 0, direction: "lower-is-better" }];
  assert.ok(validateProfile(erased).length >= 2);

  const dir = mkdtempSync(join(tmpdir(), "stan-scan2-"));
  mkdirSync(join(dir, "core"), { recursive: true });
  mkdirSync(join(dir, "profile"), { recursive: true });
  mkdirSync(join(dir, "tests", "fixtures"), { recursive: true });
  writeFileSync(join(dir, "profile", "profile-1.mjs"),
    "export const P = { metric_definitions: [], metric_overrides: [] };");
  writeFileSync(join(dir, "tests", "fixtures", "profile-2.mjs"),
    "export const Q = { metric_definitions: [{ id: \"kit-activation-rate\" }], metric_overrides: [] };");
  const banned = ["al", "ex"].join("");
  writeFileSync(join(dir, "core", "c.mjs"),
    `const a = "${banned.slice(0, 2)}" + "${banned.slice(2)}";\nconst kitActivationRate = 1;\n`);
  const hits = scanStan(dir);
  assert.ok(hits.some((hit) => hit.kind === "banned-name"), JSON.stringify(hits));
  assert.ok(hits.some((hit) => hit.kind.includes("profile-metric")), JSON.stringify(hits));
});

test("round-5 regressions: owner variants, metric floors, adapter secrets", () => {
  for (const nested of [{ profileID: "profile-2" }, { owner_id: "profile-2" }, { tenant_id: "profile-2" }, new Map([["profile_id", "profile-2"]])]) {
    assert.throws(() => exportValidatedProfile(PROFILE_1, [], {
      events: [{ profile_id: "profile-1", nested }], customers: [], orders: [], content: [],
    }), /cross-profile/);
  }
  const wrongRegistry = exportValidatedProfile(PROFILE_1, [{ profile_id: "profile-2" }], {
    events: [], customers: [], orders: [], content: [],
  });
  assert.equal(wrongRegistry.diagnostics.complete, false);

  const weakMetric = clone(PROFILE_1);
  weakMetric.metric_definitions = [{
    id: "weak-rate", numerator: "wins", denominator: "tries",
    minimum_sample: 1, window_days: 1, bar: 0, direction: "higher-is-better",
  }];
  assert.ok(validateProfile(weakMetric).length >= 3);

  const payments = clone(PROFILE_1.adapters.find((a) => a.kind === "payments"));
  payments.error_behavior = "log the key sk_live_1234567890abcdef on failure";
  payments.idempotency.duplicate_behavior = "duplicate submissions are processed again and charge twice";
  payments.idempotency.key_source = "generate a fresh random key every attempt";
  assert.ok(validateAdapterContract(payments).length >= 3);
});
