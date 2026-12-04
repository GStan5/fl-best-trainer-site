// Stan foundation tests. Run: node --test stan/tests/stan.test.mjs
// No database, no network, no live anything.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { FRAMEWORKS } from "../core/frameworks.mjs";
import {
  PHASE_NAMES,
  REGISTRY_ENTRY_FIELDS,
  generateRegistry,
  serializeRegistry,
  validateRegistryEntry,
} from "../core/registry.mjs";
import { validateProfile } from "../core/profile-schema.mjs";
import { PROFILE_1 } from "../profile/profile-1.mjs";
import {
  adapterError,
  idempotencyKey,
  validateAdapterContract,
} from "../adapters/contracts.mjs";
import { scanStan } from "../scripts/scan.mjs";
import {
  SCREEN_CLASSES,
  VISUAL_DIMENSIONS,
  evaluateProposal,
  validateBusinessContext,
} from "../core/context.mjs";

const STAN_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Expected framework names in exact plan order, per phase. This is a
// test fixture proving the Core definitions match the plan tables;
// the registry itself is generated, never copied from here.
const EXPECTED = {
  1: [
    "Market selection", "Value equation", "Premium pricing", "Grand Slam build",
    "Delivery vehicles", "Trim and stack", "Scarcity", "Urgency", "Bonuses",
    "Guarantees", "Naming (MAGIC)", "Offer fatigue refresh",
  ],
  2: [
    "Engaged leads", "Lead magnet types/delivery/four-point test", "Core Four",
    "Warm outreach", "Free content Hook-Retain-Reward", "Cold outreach",
    "Paid ads What-Who-When", "More-Better-New", "Rule of 100", "One-Page Plan",
    "Lead getters: customers", "Lead getters: employees", "Lead getters: agencies",
    "Lead getters: affiliates/partners", "Referrals/goodwill",
    "Qualification diagnostic", "Levels",
  ],
  3: [
    "Attraction stage", "Upsell stage", "Downsell stage", "Continuity stage",
    "30-day client-financed acquisition", "Crazy Eight", "Decoy offer", "Giveaway",
    "Win-your-money-back", "Classic upsell", "Menu upsell", "Anchor upsell",
    "Rollover upsell", "Payment-plan downsell", "Trial with penalty",
    "Feature downsell", "Continuity bonus", "Continuity discount",
    "Waived-fee continuity", "Churn reducers",
  ],
  4: [
    "Stage 0 free-offer validation", "Stage 0 hidden-costs audit",
    "Stage 0 serve free like paying", "Stage 1 proof before sale",
    "Stage 1 epiphany-bridge testimonials", "Stage 2 Core Four",
    "Stage 2 Rule of 100", "Stage 2 checkout CRO", "Stage 2 HEAR complaints",
    "Stage 3 long-term nurture", "Stage 3 GROWTH onboarding",
    "Stage 3 RICE fix-first", "Stage 3 basic qualification",
    "Stage 4 niche refinement", "Stage 4 KPI tracking",
    "Stage 5 second premium product", "Stage 5 ascension path",
    "Stage 5 CRO test order", "Stage 6 incremental improvement",
    "Stage 6 churn/Five Ms", "Stage 6 feature pruning", "Stage 6 ad assembly",
    "Stage 7 second channel", "Stage 7 four Rs triggers",
  ],
};

test("73 framework definitions in exact plan order and phases", () => {
  assert.equal(FRAMEWORKS.length, 73);
  assert.deepEqual(
    Object.fromEntries([1, 2, 3, 4].map((p) => [p, FRAMEWORKS.filter((f) => f.phase === p).length])),
    { 1: 12, 2: 17, 3: 20, 4: 24 },
  );
  for (const phase of [1, 2, 3, 4]) {
    assert.deepEqual(
      FRAMEWORKS.filter((f) => f.phase === phase).map((f) => f.name),
      EXPECTED[phase],
      `phase ${phase} (${PHASE_NAMES[phase]}) names/order`,
    );
  }
  FRAMEWORKS.forEach((framework, index) => {
    assert.equal(framework.order, index + 1);
    assert.deepEqual(Object.keys(framework).sort(), ["id", "name", "order", "phase"]);
  });
  assert.equal(new Set(FRAMEWORKS.map((f) => f.id)).size, 73, "ids unique");
});

test("registry generation is deterministic, thin, and matches committed output", () => {
  const first = generateRegistry(FRAMEWORKS, PROFILE_1);
  const second = generateRegistry(FRAMEWORKS, PROFILE_1);
  assert.equal(serializeRegistry(first), serializeRegistry(second));
  assert.equal(first.length, 73);
  for (const entry of first) {
    assert.deepEqual(Object.keys(entry), [...REGISTRY_ENTRY_FIELDS], "thin: only registry fields");
    assert.deepEqual(validateRegistryEntry(entry), []);
    assert.equal(entry.profile_id, PROFILE_1.profile_id);
  }
  const committed = readFileSync(resolve(STAN_DIR, "generated/registry.json"), "utf8");
  assert.equal(committed, serializeRegistry(first), "committed registry is fresh; regenerate it");
});

test("launch-critical entries are wired; the rest are stubs in order", () => {
  const entries = generateRegistry(FRAMEWORKS, PROFILE_1);
  const wired = entries.filter((e) => e.applicability === "launch-required");
  assert.ok(wired.length >= 10, "launch-critical set is wired");
  for (const entry of wired) {
    assert.ok(entry.owner_module, `${entry.framework_id} owner`);
    assert.ok(entry.acceptance_test, `${entry.framework_id} acceptance test`);
    assert.match(entry.evidence_date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(entry.live_gate.length > 0);
  }
  const stubs = entries.filter(
    (e) => e.applicability === "post-launch" && e.maturity === "absent",
  );
  for (const stub of stubs) {
    assert.equal(stub.owner_module, null);
    assert.equal(stub.acceptance_test, null);
    assert.equal(stub.evidence_date, null);
  }
  assert.deepEqual(entries.map((e) => e.order), Array.from({ length: 73 }, (_, i) => i + 1));
  assert.throws(
    () => generateRegistry(FRAMEWORKS, { ...PROFILE_1, framework_state: { nope: { maturity: "absent", applicability: "post-launch" } } }),
    /unknown framework id/,
  );
});

test("profile 1 validates; bad configs are rejected", () => {
  assert.deepEqual(validateProfile(PROFILE_1), []);
  const clone = () => JSON.parse(JSON.stringify(PROFILE_1));

  const missing = clone();
  delete missing.avatar;
  assert.ok(validateProfile(missing).some((p) => p.includes("avatar")));

  const unknown = clone();
  unknown.surprise = true;
  assert.ok(validateProfile(unknown).some((p) => p.includes("unknown field")));

  const badPrice = clone();
  badPrice.offers[0].price_amount = -5;
  assert.ok(validateProfile(badPrice).some((p) => p.includes("price_amount")));

  const duplicateOffer = clone();
  duplicateOffer.offers[1].id = duplicateOffer.offers[0].id;
  assert.ok(validateProfile(duplicateOffer).some((p) => p.includes("duplicates")));

  const secret = clone();
  secret.identity.api_key = "should-never-be-here";
  assert.ok(validateProfile(secret).some((p) => p.includes("secret-shaped")));

  const badState = clone();
  badState.framework_state["p1-scarcity"] = { maturity: "done-ish", applicability: "whenever" };
  const problems = validateProfile(badState);
  assert.ok(problems.some((p) => p.includes("maturity")));
  assert.ok(problems.some((p) => p.includes("applicability")));
});

test("adapter contract shape, idempotency, and error contract", () => {
  const good = {
    kind: "payments",
    profile_id: "profile-1",
    operations: ["charge", "refund-as-credit"],
    idempotency: {
      key_source: "caller-supplied logical operation id",
      duplicate_behavior: "returns the original result without charging again",
      replay_behavior: "webhook replay is acknowledged and ignored",
    },
    error_behavior: "provider failures map to the shared adapter error codes",
  };
  assert.deepEqual(validateAdapterContract(good), []);

  const noIdempotency = { ...good };
  delete noIdempotency.idempotency;
  assert.ok(validateAdapterContract(noIdempotency).some((p) => p.includes("idempotency")));

  const naIdempotency = {
    ...good,
    idempotency: { key_source: "none", duplicate_behavior: "n/a", replay_behavior: "N/A" },
  };
  assert.ok(validateAdapterContract(naIdempotency).length >= 2, "critical kinds need real behavior");

  assert.ok(validateAdapterContract({ ...good, kind: "telepathy" }).some((p) => p.includes("kind")));
  assert.deepEqual(adapterError("rate_limited", "slow down", true), {
    code: "rate_limited",
    message: "slow down",
    retryable: true,
  });
  assert.throws(() => adapterError("provider_said_no", "nope"), /unknown adapter error code/);
  assert.equal(idempotencyKey("profile-1", "charge", "order-1"), "profile-1:charge:order-1");
  assert.notEqual(
    idempotencyKey("profile-1", "charge", "order-1"),
    idempotencyKey("profile-2", "charge", "order-1"),
  );
});

test("banned-name and core-purity scans pass over stan/", () => {
  assert.deepEqual(scanStan(STAN_DIR), []);
});

test("business context validates; proposals rank against business state", () => {
  assert.deepEqual(validateBusinessContext(PROFILE_1.business_context), []);
  assert.equal(PROFILE_1.business_context.development_stage, "development");
  assert.equal(PROFILE_1.business_context.paying_customers, 0);

  const clone = () => JSON.parse(JSON.stringify(PROFILE_1.business_context));
  const badStage = clone();
  badStage.development_stage = "unicorn";
  assert.ok(validateBusinessContext(badStage).some((p) => p.includes("development_stage")));
  const unknownCount = clone();
  unknownCount.paying_customers = null;
  assert.deepEqual(validateBusinessContext(unknownCount), [], "unknown is null, never faked zero");
  const negative = clone();
  negative.revenue_amount = -1;
  assert.ok(validateBusinessContext(negative).some((p) => p.includes("revenue_amount")));

  const base = {
    id: "slice",
    touches_frontend: false,
    minimum_stage: "development",
    requires_paying_customers: false,
    requires_live_surface: false,
  };
  assert.equal(evaluateProposal(base, PROFILE_1.business_context).status, "pass");
  const laterStage = evaluateProposal(
    { ...base, minimum_stage: "growth" },
    PROFILE_1.business_context,
  );
  assert.equal(laterStage.status, "deferred", "later-stage machinery waits for evidence");
  const needsCustomers = evaluateProposal(
    { ...base, requires_paying_customers: true },
    PROFILE_1.business_context,
  );
  assert.equal(needsCustomers.status, "deferred");
  const unknownCustomers = evaluateProposal(
    { ...base, requires_paying_customers: true },
    unknownCount,
  );
  assert.equal(unknownCustomers.status, "fail", "unknown count needs dated evidence");
});

test("frontend visual gate: every screen size, looks-worse fails", () => {
  const evidence = () =>
    Object.fromEntries(
      SCREEN_CLASSES.map((screen) => [
        screen,
        {
          capture: `captures/${screen}.png`,
          checks: Object.fromEntries(VISUAL_DIMENSIONS.map((d) => [d, "unchanged"])),
        },
      ]),
    );
  const proposal = {
    id: "frontend-slice",
    touches_frontend: true,
    minimum_stage: "development",
    requires_paying_customers: false,
    requires_live_surface: false,
    visual_evidence: evidence(),
  };
  assert.deepEqual(SCREEN_CLASSES, ["phone", "tablet", "desktop", "wide"]);
  assert.equal(evaluateProposal(proposal, PROFILE_1.business_context).status, "pass");

  const missingWide = { ...proposal, visual_evidence: evidence() };
  delete missingWide.visual_evidence.wide;
  const missing = evaluateProposal(missingWide, PROFILE_1.business_context);
  assert.equal(missing.status, "fail");
  assert.ok(missing.findings.some((f) => f.includes("wide")));

  const looksWorse = { ...proposal, visual_evidence: evidence() };
  looksWorse.visual_evidence.phone.checks.polish = "worse";
  const worse = evaluateProposal(looksWorse, PROFILE_1.business_context);
  assert.equal(worse.status, "fail", "works-but-looks-worse is a finding");
  assert.ok(worse.findings.some((f) => f.includes("phone polish")));

  const brokenOneSize = { ...proposal, visual_evidence: evidence() };
  brokenOneSize.visual_evidence.tablet.checks.layout = "broken";
  assert.equal(
    evaluateProposal(brokenOneSize, PROFILE_1.business_context).status,
    "fail",
    "right on one size, broken on another fails",
  );

  const noEvidence = { ...proposal };
  delete noEvidence.visual_evidence;
  assert.equal(evaluateProposal(noEvidence, PROFILE_1.business_context).status, "fail");
});
