// Stan Profile 1 config: this business only.
//
// Business-specific values live here and nowhere else in stan/.
// Prices are the dated plan snapshot (2026-12-03); this config is
// the truth code reads, and open decisions stay marked open.
// No secrets: credential references only, never credential values.

/** @type {import("../core/profile-schema.mjs")} */
export const PROFILE_1 = Object.freeze({
  profile_id: "profile-1",
  schema_version: 1,
  identity: {
    business_name: "FL Best Trainer",
    legal_entity: "FL Best Trainer LLC",
  },
  avatar: {
    description:
      "Adults over 50 who want to lift weights correctly and safely, at home or in a gym, and stay independent for life.",
  },
  offers: [
    { id: "membership-core", name: "Membership core", price_amount: 97, currency: "USD", interval: "4 weeks" },
    { id: "membership-top", name: "Membership top", price_amount: 196, currency: "USD", interval: "4 weeks" },
    { id: "membership-founding", name: "Membership founding (top tier, cap 20)", price_amount: 92, currency: "USD", interval: "4 weeks" },
    { id: "membership-core-annual", name: "Membership core annual", price_amount: 1072, currency: "USD", interval: "year" },
    { id: "membership-top-annual", name: "Membership top annual", price_amount: 2166, currency: "USD", interval: "year" },
    { id: "membership-founding-annual", name: "Membership founding annual", price_amount: 1017, currency: "USD", interval: "year" },
    { id: "flagship-package", name: "Flagship package", price_amount: 1200, currency: "USD", interval: "one-time" },
    { id: "flagship-package-completer", name: "Flagship package completer price", price_amount: 763, currency: "USD", interval: "one-time" },
    { id: "flagship-program-only", name: "Flagship program-only", price_amount: 900, currency: "USD", interval: "one-time" },
    { id: "flagship-program-only-completer", name: "Flagship program-only completer price", price_amount: 463, currency: "USD", interval: "one-time" },
    { id: "starter-open-shape", name: "Starter (shape open, undecided)", price_amount: 149, currency: "USD", interval: "one-time" },
    { id: "starter-first-premium-month-open", name: "Starter first premium month (shape open, undecided)", price_amount: 37, currency: "USD", interval: "first month" },
    { id: "side-plan", name: "Side plan", price_amount: 249, currency: "USD", interval: "one-time" },
    { id: "side-plan-premium", name: "Side plan premium member price", price_amount: 149, currency: "USD", interval: "one-time" },
  ],
  channels: [
    "blog (live)",
    "free guide (live)",
    "partner outreach (built, nothing sent)",
    "email (test recipients only)",
  ],
  compliance_rules: [
    "No medical claims; safety boundary wording present where safety applies.",
    "Testimonial and proof use is permissioned only.",
    "Email carries identification and opt-out; no home address in footers.",
    "Zero customer contact online: no calls, no 1-to-1 messages, no replies.",
    "In-person clients are off-limits for pilot outreach; sharing the free guide is the only approved contact.",
    "Lawyer review is a launch gate, not post-launch cleanup.",
  ],
  capacity_caps: {},
  live_gates: [
    "Preview only until Gavin says the whole online business is complete; launch is all at once.",
    "Blog and free guide are the only live exceptions.",
    "No sends, spend, or secrets without Gavin's tap.",
    "Search Console verification, partner tracking, and email deliverability are Gavin-gated and tracked separately.",
  ],
  default_live_gate:
    "Preview only; nothing live until Gavin says the whole online business is complete.",
  // Business-state context: proposals are ranked against this, and
  // later-stage machinery is deferred until the state reaches it.
  business_context: {
    development_stage: "development",
    paying_customers: 0,
    revenue_amount: 0,
    live_surfaces: ["blog", "free guide", "existing class signup"],
    constraints: [
      "Preview only; no live website or database changes.",
      "Zero customer contact online.",
      "Nothing sells until the whole online business is complete.",
    ],
    capacity: {
      human_hours_per_week: null,
      notes: ["Solo operator; human work must name its weekly cap."],
    },
    evidence_date: "2026-12-03",
  },
  // Per-framework state. Launch-critical entries are wired with one
  // canonical owner, one acceptance test, and dated evidence. The
  // rest generate as stubs unless blocked or parked below.
  framework_state: {
    "p1-grand-slam-build": {
      maturity: "designed",
      applicability: "launch-required",
      owner_module: "offer grid config (preview)",
      evidence_date: "2026-12-03",
      acceptance_test: "deliverable-content check: no offer presented whose content and test do not exist",
    },
    "p1-delivery-vehicles": {
      maturity: "designed",
      applicability: "launch-required",
      owner_module: "trial, tracker, retest, membership delivery (preview)",
      evidence_date: "2026-12-03",
      acceptance_test: "trial-to-membership delivery end-to-end on preview",
    },
    "p1-guarantees": {
      maturity: "designed",
      applicability: "launch-required",
      owner_module: "retest and guarantee claim flow (preview)",
      evidence_date: "2026-12-03",
      acceptance_test: "nothing-improves retest claim issues one credit, applied once",
    },
    "p2-engaged-leads": {
      maturity: "built",
      applicability: "launch-required",
      owner_module: "guide signup and source/angle tagging (preview)",
      evidence_date: "2026-12-03",
      acceptance_test: "opt-in to consumption to trial to purchase measurable by source",
      live_gate:
        "Blog/guide live exception only; Search Console and deliverability gates tracked separately, never faked as zeros.",
    },
    "p2-lead-magnet-types-delivery-four-point-test": {
      maturity: "built",
      applicability: "launch-required",
      owner_module: "free guide and trial magnet (preview)",
      evidence_date: "2026-12-03",
      acceptance_test: "four-point test scored; magnets ranked by lead-to-buyer rate",
    },
    "p2-free-content-hook-retain-reward": {
      maturity: "built",
      applicability: "launch-required",
      owner_module: "blog system and Angle Bank (live blog, preview system)",
      evidence_date: "2026-12-03",
      acceptance_test: "posts judged by engaged leads with named denominators",
      live_gate: "Blog is a live exception; new online-business routes stay preview-only.",
    },
    "p2-cold-outreach": {
      maturity: "designed",
      applicability: "launch-required",
      owner_module: "partner outreach system (built, unsent)",
      evidence_date: "2026-12-03",
      acceptance_test: "partner tracking proven before any send; opt-outs honored",
      live_gate: "No partner send before tracking is proven and Gavin approves wording and batch.",
    },
    "p3-attraction-stage": {
      maturity: "designed",
      applicability: "launch-required",
      owner_module: "eager-buyer window then trial path (preview)",
      evidence_date: "2026-12-03",
      acceptance_test: "one measured attraction path from guide to trial to purchase",
    },
    "p3-continuity-stage": {
      maturity: "designed",
      applicability: "launch-required",
      owner_module: "membership billing and tenure free weeks (preview)",
      evidence_date: "2026-12-03",
      acceptance_test: "billing, free-week date shift, renewal, and cancellation proven on preview",
    },
    "p3-trial-with-penalty": {
      maturity: "designed",
      applicability: "launch-required",
      owner_module: "free 4-week trial signup (preview)",
      evidence_date: "2026-12-03",
      acceptance_test: "trial terms explicit before signup; card terms decided by Gavin",
      live_gate: "Preview only; trial card terms are an open Gavin decision.",
    },
    "p4-stage-0-free-offer-validation": {
      maturity: "designed",
      applicability: "launch-required",
      owner_module: "trial prove-it with baseline and retest (preview)",
      evidence_date: "2026-12-03",
      acceptance_test: "baseline, retest, and feedback recorded for trial cohort",
    },
    "p4-stage-1-proof-before-sale": {
      maturity: "designed",
      applicability: "launch-required",
      owner_module: "Keep Your Plan proof surface (preview)",
      evidence_date: "2026-12-03",
      acceptance_test: "measured trial proof shown before scaling claims",
    },
    "p4-stage-2-checkout-cro": {
      maturity: "designed",
      applicability: "launch-required",
      owner_module: "money/ownership spine: checkout, credits, access (preview)",
      evidence_date: "2026-12-03",
      acceptance_test: "purchase, credit, refund-as-credit, and access proven end-to-end on preview",
    },
    "p4-stage-4-kpi-tracking": {
      maturity: "designed",
      applicability: "launch-required",
      owner_module: "slim scoreboard: visits, opt-ins, trials, purchases, retests",
      evidence_date: "2026-12-03",
      acceptance_test: "every metric names numerator, denominator, and minimum sample",
    },
    // Blocked by rule: no build slice until the rule changes.
    "p2-warm-outreach": { maturity: "absent", applicability: "blocked-by-rule" },
    "p2-lead-getters-employees": { maturity: "absent", applicability: "blocked-by-rule" },
    "p2-lead-getters-agencies": { maturity: "absent", applicability: "blocked-by-rule" },
    // Parked until first-cohort signals exist.
    "p4-stage-4-niche-refinement": { maturity: "absent", applicability: "parked-until-trigger" },
    "p4-stage-5-second-premium-product": { maturity: "absent", applicability: "parked-until-trigger" },
    "p4-stage-5-ascension-path": { maturity: "absent", applicability: "parked-until-trigger" },
    "p4-stage-5-cro-test-order": { maturity: "absent", applicability: "parked-until-trigger" },
    "p4-stage-6-incremental-improvement": { maturity: "absent", applicability: "parked-until-trigger" },
    "p4-stage-6-churn-five-ms": { maturity: "absent", applicability: "parked-until-trigger" },
    "p4-stage-6-feature-pruning": { maturity: "absent", applicability: "parked-until-trigger" },
    "p4-stage-6-ad-assembly": { maturity: "absent", applicability: "parked-until-trigger" },
    "p4-stage-7-second-channel": { maturity: "absent", applicability: "parked-until-trigger" },
    "p4-stage-7-four-rs-triggers": { maturity: "absent", applicability: "parked-until-trigger" },
  },
});
