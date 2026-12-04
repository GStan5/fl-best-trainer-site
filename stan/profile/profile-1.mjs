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
  // Partner target selection: types and weights are profile data.
  // Core owns factor names and scoring math only. No target is
  // scored here; targets are records with dated evidence.
  partner_selection: {
    types: [
      {
        id: "senior-living-community",
        label: "Senior living community",
        positive_weights: { audience_fit: 3, reach: 2, channel: 2, contact_quality: 2, warm_intro: 1 },
        negative_weights: { existing_internal_solution: 3, corporate_approval: 3, no_current_audience: 3, wrong_decision_maker: 2, no_clickable_channel: 2 },
        pursue_threshold: 35,
        watch_threshold: 10,
        minimum_completeness: 0.7,
      },
      {
        id: "community-organization",
        label: "Community organization",
        positive_weights: { audience_fit: 3, reach: 2, channel: 2, contact_quality: 1, warm_intro: 2 },
        negative_weights: { existing_internal_solution: 2, corporate_approval: 1, no_current_audience: 3, wrong_decision_maker: 2, no_clickable_channel: 2 },
        pursue_threshold: 35,
        watch_threshold: 10,
        minimum_completeness: 0.7,
      },
      {
        id: "local-business",
        label: "Local business",
        positive_weights: { audience_fit: 2, reach: 2, channel: 3, contact_quality: 2, warm_intro: 1 },
        negative_weights: { existing_internal_solution: 2, corporate_approval: 2, no_current_audience: 2, wrong_decision_maker: 2, no_clickable_channel: 3 },
        pursue_threshold: 30,
        watch_threshold: 5,
        minimum_completeness: 0.7,
      },
      {
        id: "professional-referral-source",
        label: "Professional referral source",
        positive_weights: { audience_fit: 3, reach: 1, channel: 2, contact_quality: 3, warm_intro: 3 },
        negative_weights: { existing_internal_solution: 2, corporate_approval: 1, no_current_audience: 2, wrong_decision_maker: 3, no_clickable_channel: 2 },
        pursue_threshold: 35,
        watch_threshold: 10,
        minimum_completeness: 0.7,
      },
    ],
  },
  // Gap systems: checks and thresholds are profile data. Core
  // owns system names, minimum stages, and scoring math.
  gap_systems: {
    systems: [
      { id: "channel-selection", ready_threshold: 60, minimum_completeness: 0.75, checks: [
        { id: "audience-presence", label: "Avatar is actually present in the channel", weight: 3 },
        { id: "clickable-path", label: "Clickable path to guide or trial exists", weight: 3 },
        { id: "measurement", label: "Source and angle tagging measurable", weight: 2 },
        { id: "capacity-cost", label: "Weekly human cost fits capacity cap", weight: 2 },
      ]},
      { id: "offer-product-readiness", ready_threshold: 80, minimum_completeness: 1, checks: [
        { id: "content-exists", label: "Promised content exists and is deliverable", weight: 3 },
        { id: "test-exists", label: "Baseline and retest exist for the promise", weight: 2 },
        { id: "terms-complete", label: "Price, guarantee, and terms stated in full", weight: 2 },
        { id: "support-path", label: "Support and failure path named", weight: 1 },
      ]},
      { id: "proof-inventory", ready_threshold: 60, minimum_completeness: 0.75, checks: [
        { id: "permissioned", label: "Proof use is permissioned and recorded", weight: 3 },
        { id: "matched", label: "Proof matches the avatar and outcome claimed", weight: 2 },
        { id: "fresh", label: "Proof is dated and not stale", weight: 1 },
        { id: "specific", label: "Proof names numbers, not adjectives", weight: 2 },
      ]},
      { id: "measurement-data-quality", ready_threshold: 70, minimum_completeness: 0.75, checks: [
        { id: "denominators", label: "Every metric names numerator and denominator", weight: 3 },
        { id: "blank-not-zero", label: "Unknown data stays blank, never faked zero", weight: 3 },
        { id: "evidence-dates", label: "Claims carry evidence dates", weight: 2 },
        { id: "attribution", label: "Source attribution survives to purchase", weight: 2 },
      ]},
      { id: "capacity-queue", ready_threshold: 70, minimum_completeness: 0.75, checks: [
        { id: "owner-role", label: "Human work names an owner role", weight: 2 },
        { id: "weekly-cap", label: "Weekly cap named and costed per cycle", weight: 3 },
        { id: "queue-behavior", label: "Queue behavior at cap is defined", weight: 2 },
        { id: "no-key-person", label: "No step depends on one named person", weight: 2 },
      ]},
      { id: "compliance-readiness", ready_threshold: 80, minimum_completeness: 1, checks: [
        { id: "claims-clean", label: "No medical or unproven claims in copy", weight: 3 },
        { id: "boundary-wording", label: "Safety boundary wording present where it applies", weight: 2 },
        { id: "email-rules", label: "Email identification and opt-out present", weight: 2 },
        { id: "lawyer-gate", label: "Lawyer review gate tracked before launch", weight: 2 },
      ]},
      { id: "support-readiness", ready_threshold: 70, minimum_completeness: 0.75, checks: [
        { id: "failure-paths", label: "Failure paths answered by link, no contact needed", weight: 3 },
        { id: "complaint-log", label: "Complaint log and resolve process ready", weight: 2 },
        { id: "refund-credit-path", label: "Refund-as-credit path tested end to end", weight: 2 },
        { id: "access-revoke", label: "Access grant and revoke tested", weight: 2 },
      ]},
      { id: "accessibility", ready_threshold: 70, minimum_completeness: 0.75, checks: [
        { id: "all-screen-sizes", label: "Captures pass at phone, tablet, desktop, wide", weight: 3 },
        { id: "large-targets", label: "Large tap targets and plain copy", weight: 2 },
        { id: "contrast", label: "Color contrast passes on every surface", weight: 2 },
        { id: "keyboard-reader", label: "Keyboard and screen-reader path works", weight: 2 },
      ]},
      { id: "experiment-design", ready_threshold: 70, minimum_completeness: 0.75, checks: [
        { id: "hypothesis", label: "One hypothesis and one primary metric named", weight: 3 },
        { id: "sample-rule", label: "Minimum sample before judging is named", weight: 2 },
        { id: "stop-rule", label: "Stop rule and decision date named", weight: 2 },
        { id: "one-variable", label: "One variable changes at a time", weight: 2 },
      ]},
      { id: "kill-continue-rules", ready_threshold: 70, minimum_completeness: 0.75, checks: [
        { id: "kill-threshold", label: "Kill threshold named before spend or build", weight: 3 },
        { id: "continue-threshold", label: "Continue and scale threshold named", weight: 2 },
        { id: "review-date", label: "Review date set when the work starts", weight: 2 },
        { id: "sunk-cost-rule", label: "Sunk cost does not count in the decision", weight: 1 },
      ]},
    ],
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
