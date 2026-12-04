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
import { hasPermission, validateAuditEntry, validateDecisionQueue } from "../core/contracts.mjs";
import { exportValidatedProfile } from "../core/data-portability.mjs";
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
    "Market selection", "Order-of-importance diagnostic", "First-avatar selection",
    "Commodity differentiation", "Value equation", "Premium pricing",
    "Three paths to growth", "Thought process: divergent/convergent", "Problems-to-solutions build",
    "Grand Slam build", "Sales-to-fulfillment continuum", "Delivery vehicles",
    "Trim and stack", "Desire and supply rationing", "Scarcity",
    "Urgency", "Bonuses", "Partner-bonus stack",
    "Guarantees", "Naming (MAGIC)", "Offer fatigue refresh",
    "Business-vehicle selection", "Structural advantage scorecard", "Delivery cube",
  ],
  2: [
    "Engaged leads", "Five lead stages", "Lead magnet types/delivery/creation/four-point test",
    "Core Four", "Warm outreach", "ACA reply framework",
    "Post free content", "Hook-Retain-Reward content unit", "Give-to-ask ratio",
    "Depth-then-width platform sequencing", "Puddles-ponds-lakes-oceans expansion", "Cold outreach",
    "Big Fast Value", "Paid ads What-Who-When / callout-value-CTA", "Paid ads LTGP:CAC math",
    "Paid ads track-lose-print phases", "More-Better-New", "Constraint test cycle",
    "Rule of 100", "One-Page Plan", "Lead getters: customers",
    "Lead getters: employees", "Internal Core Four", "3Ds training",
    "Lead getters: agencies", "Lead getters: affiliates/partners", "Whisper-Tease-Shout launch",
    "Referrals/goodwill", "Referral value and ask methods", "Qualification diagnostic",
    "Open to Goal", "Levels", "Brand association system",
    "Influence stack", "Lead nurture response system", "Presentation structure",
    "Funnel build checklist",
  ],
  3: [
    "Attraction stage", "Upsell stage", "Downsell stage",
    "Continuity stage", "Money model build order", "Value grid",
    "Advanced offer stacking", "30-day client-financed acquisition", "Three levers of client-financed acquisition",
    "Levels of client-financed acquisition", "CAC calculation", "LTGP calculation",
    "Payback period", "Crazy Eight", "Premium promotions",
    "Free promotions", "Discount promotions", "Decoy offer",
    "Giveaway", "Win-your-money-back", "Buy X get Y free",
    "Pay less now or pay more later", "Free goodwill offer", "Free presentations",
    "Freemium", "Free pick your price", "Classic upsell",
    "Menu upsell", "Anchor upsell", "Rollover upsell",
    "Free with alternate revenue stream", "Payment-plan downsell", "Trial with penalty",
    "Feature downsell", "Continuity bonus", "Continuity discount",
    "Waived-fee continuity", "Lifetime upgrades", "Lifetime discounts",
    "Discount plus one-time fee", "Churn reducers", "Price-raise process",
    "Fast-cash campaign",
  ],
  4: [
    "Constraint ladder and eight-function scan", "Stage 0 free-offer validation", "Stage 0 three objectives for a free offer",
    "Stage 0 hidden-costs audit", "Stage 0 serve free like paying", "Stage 1 proof before sale",
    "Stage 2 epiphany-bridge testimonials", "Stage 1 magic question", "Stage 1 five-sale price ladder",
    "Stage 1 result-vs-experience sort", "Stage 2 Core Four", "Stage 2 Rule of 100",
    "Stage 2 checkout CRO", "Stage 2 CLOSER sales process", "Stage 2 AAA setting questions",
    "Stage 2 HEAR complaints", "Stage 3 long-term nurture", "Stage 3 GROWTH onboarding",
    "Stage 3 RICE fix-first", "Stage 3 basic qualification", "Stage 3 job-description-as-ad",
    "Stage 3 resume criteria", "Performance Diamond diagnostic", "Maker-or-manager calendar",
    "Stage 4 niche refinement", "Stage 4 KPI tracking", "Stage 4 show-rate nurture system",
    "Stage 4 two-step interview", "Stage 5 second premium product", "Stage 5 ascension path",
    "Stage 5 CRO test order", "Stage 5 lead scoring and routing", "Stage 5 game-tape review",
    "Stage 5 service playbook and empowerment", "Stage 5 promotion trial", "Stage 5 termination process",
    "Stage 6 incremental improvement", "Stage 6 problems-vs-opportunities", "Stage 6 churn segmentation",
    "Stage 6 Five Ms activation", "Stage 6 feature pruning", "Stage 6 ad assembly",
    "Stage 6 sales training cadence", "Stage 6 four-way fit interviews", "Headhunting higher-level roles",
    "Stage 6 advanced compensation", "Stage 7 triage into buckets", "Stage 7 second channel",
    "Stage 7 four Rs triggers", "Stage 7 seven referral plays", "Stage 7 expense approval system",
    "Stage 7 ATS/HRIS selection", "Stage 8 specialize dedicated teams", "Stage 8 improve-through-deletion matrix",
    "Stage 8 blended customer journey", "Stage 8 brand-message standardization", "Stage 8 standardized selection",
    "Performance-management and culture system", "Stage 9 big-bet portfolio quadrant", "Stage 9 buy-vs-build decision",
    "Stage 9 brand-first blended measurement", "Marketing compliance checklist", "Stage 9 sale-ready preparation",
    "Stage 9 workforce planning and RACI", "First-customer proof sprint", "Sales team system",
    "Service standards and communication", "Investor valuation scorecard", "Owner wealth milestones",
    "Weekly planning hour", "Pay increase process",
  ],
};

test("175 framework definitions in exact plan order and phases", () => {
  assert.equal(FRAMEWORKS.length, 175);
  assert.deepEqual(
    Object.fromEntries([1, 2, 3, 4].map((p) => [p, FRAMEWORKS.filter((f) => f.phase === p).length])),
    { 1: 24, 2: 37, 3: 43, 4: 71 },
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
  assert.equal(new Set(FRAMEWORKS.map((f) => f.id)).size, 175, "ids unique");
});

test("registry generation is deterministic, thin, and matches committed output", () => {
  const first = generateRegistry(FRAMEWORKS, PROFILE_1);
  const second = generateRegistry(FRAMEWORKS, PROFILE_1);
  assert.equal(serializeRegistry(first), serializeRegistry(second));
  assert.equal(first.length, 175);
  for (const entry of first) {
    assert.deepEqual(Object.keys(entry), [...REGISTRY_ENTRY_FIELDS], "thin: only registry fields");
    assert.deepEqual(validateRegistryEntry(entry), []);
    assert.equal(entry.profile_id, PROFILE_1.profile_id);
  }
  const committed = readFileSync(resolve(STAN_DIR, "generated/registry.json"), "utf8");
  assert.equal(committed, serializeRegistry(first), "committed registry is fresh; regenerate it");
});

test("launch-critical entries are wired; every framework has explicit state", () => {
  const entries = generateRegistry(FRAMEWORKS, PROFILE_1);
  const wired = entries.filter((e) => e.applicability === "launch-required");
  assert.ok(wired.length >= 10, "launch-critical set is wired");
  for (const entry of wired) {
    assert.ok(entry.owner_module, `${entry.framework_id} owner`);
    assert.ok(entry.acceptance_test, `${entry.framework_id} acceptance test`);
    assert.match(entry.evidence_date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(entry.live_gate.length > 0);
  }
  // No silent defaults: profile state covers all 175 explicitly, so
  // registry maturity/applicability match the plan rollup instead of
  // defaulting designed/parked/blocked rows to absent/post-launch.
  assert.equal(Object.keys(PROFILE_1.framework_state).length, 175);
  assert.equal(entries.filter((e) => e.maturity === "designed").length >= 50, true);
  assert.ok(entries.filter((e) => e.applicability === "blocked-by-rule").length >= 7);
  for (const e of entries.filter((x) => x.applicability === "parked-until-trigger" || x.applicability === "blocked-by-rule")) assert.ok(e.trigger, `${e.framework_id} trigger`);
  for (const e of entries.filter((x) => x.canonical_ref)) assert.ok(entries.some((y) => y.framework_id === e.canonical_ref), `${e.framework_id} canonical_ref`);
  assert.ok(entries.some((e) => e.touches_frontend), "visual gate rows flagged");
  assert.equal(entries.filter((e) => e.applicability === "parked-until-trigger").length >= 60, true);
  assert.deepEqual(entries.map((e) => e.order), Array.from({ length: 175 }, (_, i) => i + 1));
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
    id: "payments-primary",
    kind: "payments",
    profile_id: "profile-1",
    status: "declared-gated",
    provider: null,
    credential_ref: null,
    evidence_date: null,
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
  assert.equal(idempotencyKey("profile-1", "charge", "order-1"), "adapter:profile-1:charge:order-1");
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

  const decisionFixture = {
    upside: "first buyers", downside: "two weeks", probability: 0.5,
    reversibility: "flag rollback", ruin_possible: false,
    alternatives: ["build", "do-nothing"],
    builder_role: "builder", checker_role: "independent-checker",
    consequences: { first: "trial starts", second: "support load", third: "referral proof" },
  };
  const base = {
    id: "slice",
    touches_frontend: false,
    minimum_stage: "development",
    requires_paying_customers: false,
    requires_live_surface: false,
    decision: decisionFixture,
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

  const decision = decisionFixture;
  assert.equal(evaluateProposal({ ...base, decision }, PROFILE_1.business_context).status, "pass");
  const ruin = evaluateProposal(
    { ...base, decision: { ...decision, ruin_possible: true, probability: 0.01 } },
    PROFILE_1.business_context,
  );
  assert.equal(ruin.status, "fail", "ruin fails at any probability");
  const noAlternative = evaluateProposal(
    { ...base, decision: { ...decision, alternatives: ["build"] } },
    PROFILE_1.business_context,
  );
  assert.equal(noAlternative.status, "fail", "do-nothing alternative required");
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
    decision: {
      upside: "clearer page", downside: "one day", probability: 0.7,
      reversibility: "flag rollback", ruin_possible: false,
      alternatives: ["build", "do-nothing"],
      builder_role: "builder", checker_role: "independent-checker",
      consequences: { first: "readability", second: "support questions", third: "trust" },
    },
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

import {
  rankPartnerTargets,
  scorePartnerTarget,
  validatePartnerSelectionConfig,
} from "../core/partner-selection.mjs";
import {
  GAP_SYSTEMS,
  scoreGapSystem,
  validateGapSystemsConfig,
} from "../core/gap-systems.mjs";

test("partner selection: type weights, negatives, unknown is not zero", () => {
  assert.deepEqual(validatePartnerSelectionConfig(PROFILE_1.partner_selection), []);
  const strong = {
    id: "example-community",
    type_id: "senior-living-community",
    positive: { audience_fit: 5, reach: 4, channel: 4, contact_quality: 4, warm_intro: 3 },
    negative: { existing_internal_solution: 0, corporate_approval: 1, no_current_audience: 0, wrong_decision_maker: 0, no_clickable_channel: 0 },
    evidence_date: "2026-12-03",
  };
  const blocked = {
    id: "blocked-community",
    type_id: "senior-living-community",
    positive: { audience_fit: 5, reach: 5, channel: 1, contact_quality: 2, warm_intro: 0 },
    negative: { existing_internal_solution: 5, corporate_approval: 5, no_current_audience: 4, wrong_decision_maker: 4, no_clickable_channel: 5 },
    evidence_date: "2026-12-03",
  };
  const thin = {
    id: "thin-evidence",
    type_id: "local-business",
    positive: { audience_fit: 5, reach: null, channel: null, contact_quality: null, warm_intro: null },
    negative: { existing_internal_solution: null, corporate_approval: null, no_current_audience: null, wrong_decision_maker: null, no_clickable_channel: null },
    evidence_date: "2026-12-03",
  };
  assert.equal(scorePartnerTarget(strong, PROFILE_1.partner_selection).status, "pursue");
  assert.equal(scorePartnerTarget(blocked, PROFILE_1.partner_selection).status, "pass");
  const thinResult = scorePartnerTarget(thin, PROFILE_1.partner_selection);
  assert.equal(thinResult.status, "insufficient-evidence");
  assert.ok(thinResult.completeness < 0.7);
  const ranked = rankPartnerTargets([thin, blocked, strong], PROFILE_1.partner_selection);
  assert.deepEqual(ranked.map((r) => r.target.id), ["example-community", "blocked-community", "thin-evidence"]);
  const badConfig = JSON.parse(JSON.stringify(PROFILE_1.partner_selection));
  delete badConfig.types[0].positive_weights.reach;
  assert.ok(validatePartnerSelectionConfig(badConfig).some((p) => p.includes("reach")));
});

test("gap systems: stage deferral, readiness, unknown is not zero", () => {
  assert.deepEqual(validateGapSystemsConfig(PROFILE_1.gap_systems), []);
  assert.equal(GAP_SYSTEMS.length, 12);
  const channel = PROFILE_1.gap_systems.systems.find((s) => s.id === "channel-selection");
  const allKnown = Object.fromEntries(channel.checks.map((c) => [c.id, 5]));
  assert.equal(
    scoreGapSystem("channel-selection", allKnown, PROFILE_1.gap_systems, "development").status,
    "ready",
  );
  const mostlyUnknown = Object.fromEntries(channel.checks.map((c) => [c.id, null]));
  mostlyUnknown[channel.checks[0].id] = 5;
  assert.equal(
    scoreGapSystem("channel-selection", mostlyUnknown, PROFILE_1.gap_systems, "development").status,
    "insufficient-evidence",
  );
  const support = PROFILE_1.gap_systems.systems.find((s) => s.id === "support-readiness");
  const supportKnown = Object.fromEntries(support.checks.map((c) => [c.id, 5]));
  assert.equal(
    scoreGapSystem("support-readiness", supportKnown, PROFILE_1.gap_systems, "development").status,
    "deferred",
    "later-stage system parked, not failed",
  );
  const missingSystem = JSON.parse(JSON.stringify(PROFILE_1.gap_systems));
  missingSystem.systems = missingSystem.systems.filter((s) => s.id !== "accessibility");
  assert.ok(validateGapSystemsConfig(missingSystem).some((p) => p.includes("accessibility")));
});

test("core contracts: decision queue, permissions, audit log, export isolation", () => {
  assert.deepEqual(validateDecisionQueue(PROFILE_1.decision_queue), []);
  assert.equal(hasPermission([{ profile_id: "profile-1", role: "owner" }], "profile-1", "owner"), true);
  assert.equal(hasPermission([{ profile_id: "profile-1", role: "owner" }], "profile-2", "owner"), false);
  assert.deepEqual(validateAuditEntry({ profile_id: "profile-1", actor_role: "ai-operator", action: "propose", target: "slice", dry_run: true, approved_by: null, created_at: "2026-12-03" }), []);
  const entries = generateRegistry(FRAMEWORKS, PROFILE_1);
  assert.equal(exportValidatedProfile(PROFILE_1, entries, { events: [], customers: [], orders: [], content: [] }).registry.length, 175);
  assert.throws(() => generateRegistry(FRAMEWORKS, { ...PROFILE_1, framework_state: {} }), /missing explicit state/);
});
