// Stan Core: the 73 framework definitions in fixed plan order.
// Business-agnostic by construction: each entry carries only
// id, order, phase, and name. Evidence, maturity, applicability,
// prices, and copy are profile data and never live here.

/**
 * @typedef {Object} FrameworkDefinition
 * @property {string} id Stable slug, prefixed with its phase number.
 * @property {number} order Global position, 1..73, in plan order.
 * @property {number} phase Phase number, 1..4.
 * @property {string} name Framework name exactly as in the plan tables.
 */

/** @type {ReadonlyArray<FrameworkDefinition>} */
export const FRAMEWORKS = Object.freeze([
  // Phase 1 — Offer (12)
  { id: "p1-market-selection", order: 1, phase: 1, name: "Market selection" },
  { id: "p1-value-equation", order: 2, phase: 1, name: "Value equation" },
  { id: "p1-premium-pricing", order: 3, phase: 1, name: "Premium pricing" },
  { id: "p1-grand-slam-build", order: 4, phase: 1, name: "Grand Slam build" },
  { id: "p1-delivery-vehicles", order: 5, phase: 1, name: "Delivery vehicles" },
  { id: "p1-trim-and-stack", order: 6, phase: 1, name: "Trim and stack" },
  { id: "p1-scarcity", order: 7, phase: 1, name: "Scarcity" },
  { id: "p1-urgency", order: 8, phase: 1, name: "Urgency" },
  { id: "p1-bonuses", order: 9, phase: 1, name: "Bonuses" },
  { id: "p1-guarantees", order: 10, phase: 1, name: "Guarantees" },
  { id: "p1-naming-magic", order: 11, phase: 1, name: "Naming (MAGIC)" },
  { id: "p1-offer-fatigue-refresh", order: 12, phase: 1, name: "Offer fatigue refresh" },

  // Phase 2 — Leads (17)
  { id: "p2-engaged-leads", order: 13, phase: 2, name: "Engaged leads" },
  { id: "p2-lead-magnet-types-delivery-four-point-test", order: 14, phase: 2, name: "Lead magnet types/delivery/four-point test" },
  { id: "p2-core-four", order: 15, phase: 2, name: "Core Four" },
  { id: "p2-warm-outreach", order: 16, phase: 2, name: "Warm outreach" },
  { id: "p2-free-content-hook-retain-reward", order: 17, phase: 2, name: "Free content Hook-Retain-Reward" },
  { id: "p2-cold-outreach", order: 18, phase: 2, name: "Cold outreach" },
  { id: "p2-paid-ads-what-who-when", order: 19, phase: 2, name: "Paid ads What-Who-When" },
  { id: "p2-more-better-new", order: 20, phase: 2, name: "More-Better-New" },
  { id: "p2-rule-of-100", order: 21, phase: 2, name: "Rule of 100" },
  { id: "p2-one-page-plan", order: 22, phase: 2, name: "One-Page Plan" },
  { id: "p2-lead-getters-customers", order: 23, phase: 2, name: "Lead getters: customers" },
  { id: "p2-lead-getters-employees", order: 24, phase: 2, name: "Lead getters: employees" },
  { id: "p2-lead-getters-agencies", order: 25, phase: 2, name: "Lead getters: agencies" },
  { id: "p2-lead-getters-affiliates-partners", order: 26, phase: 2, name: "Lead getters: affiliates/partners" },
  { id: "p2-referrals-goodwill", order: 27, phase: 2, name: "Referrals/goodwill" },
  { id: "p2-qualification-diagnostic", order: 28, phase: 2, name: "Qualification diagnostic" },
  { id: "p2-levels", order: 29, phase: 2, name: "Levels" },

  // Phase 3 — Money (20)
  { id: "p3-attraction-stage", order: 30, phase: 3, name: "Attraction stage" },
  { id: "p3-upsell-stage", order: 31, phase: 3, name: "Upsell stage" },
  { id: "p3-downsell-stage", order: 32, phase: 3, name: "Downsell stage" },
  { id: "p3-continuity-stage", order: 33, phase: 3, name: "Continuity stage" },
  { id: "p3-30-day-client-financed-acquisition", order: 34, phase: 3, name: "30-day client-financed acquisition" },
  { id: "p3-crazy-eight", order: 35, phase: 3, name: "Crazy Eight" },
  { id: "p3-decoy-offer", order: 36, phase: 3, name: "Decoy offer" },
  { id: "p3-giveaway", order: 37, phase: 3, name: "Giveaway" },
  { id: "p3-win-your-money-back", order: 38, phase: 3, name: "Win-your-money-back" },
  { id: "p3-classic-upsell", order: 39, phase: 3, name: "Classic upsell" },
  { id: "p3-menu-upsell", order: 40, phase: 3, name: "Menu upsell" },
  { id: "p3-anchor-upsell", order: 41, phase: 3, name: "Anchor upsell" },
  { id: "p3-rollover-upsell", order: 42, phase: 3, name: "Rollover upsell" },
  { id: "p3-payment-plan-downsell", order: 43, phase: 3, name: "Payment-plan downsell" },
  { id: "p3-trial-with-penalty", order: 44, phase: 3, name: "Trial with penalty" },
  { id: "p3-feature-downsell", order: 45, phase: 3, name: "Feature downsell" },
  { id: "p3-continuity-bonus", order: 46, phase: 3, name: "Continuity bonus" },
  { id: "p3-continuity-discount", order: 47, phase: 3, name: "Continuity discount" },
  { id: "p3-waived-fee-continuity", order: 48, phase: 3, name: "Waived-fee continuity" },
  { id: "p3-churn-reducers", order: 49, phase: 3, name: "Churn reducers" },

  // Phase 4 — Scale (24)
  { id: "p4-stage-0-free-offer-validation", order: 50, phase: 4, name: "Stage 0 free-offer validation" },
  { id: "p4-stage-0-hidden-costs-audit", order: 51, phase: 4, name: "Stage 0 hidden-costs audit" },
  { id: "p4-stage-0-serve-free-like-paying", order: 52, phase: 4, name: "Stage 0 serve free like paying" },
  { id: "p4-stage-1-proof-before-sale", order: 53, phase: 4, name: "Stage 1 proof before sale" },
  { id: "p4-stage-1-epiphany-bridge-testimonials", order: 54, phase: 4, name: "Stage 1 epiphany-bridge testimonials" },
  { id: "p4-stage-2-core-four", order: 55, phase: 4, name: "Stage 2 Core Four" },
  { id: "p4-stage-2-rule-of-100", order: 56, phase: 4, name: "Stage 2 Rule of 100" },
  { id: "p4-stage-2-checkout-cro", order: 57, phase: 4, name: "Stage 2 checkout CRO" },
  { id: "p4-stage-2-hear-complaints", order: 58, phase: 4, name: "Stage 2 HEAR complaints" },
  { id: "p4-stage-3-long-term-nurture", order: 59, phase: 4, name: "Stage 3 long-term nurture" },
  { id: "p4-stage-3-growth-onboarding", order: 60, phase: 4, name: "Stage 3 GROWTH onboarding" },
  { id: "p4-stage-3-rice-fix-first", order: 61, phase: 4, name: "Stage 3 RICE fix-first" },
  { id: "p4-stage-3-basic-qualification", order: 62, phase: 4, name: "Stage 3 basic qualification" },
  { id: "p4-stage-4-niche-refinement", order: 63, phase: 4, name: "Stage 4 niche refinement" },
  { id: "p4-stage-4-kpi-tracking", order: 64, phase: 4, name: "Stage 4 KPI tracking" },
  { id: "p4-stage-5-second-premium-product", order: 65, phase: 4, name: "Stage 5 second premium product" },
  { id: "p4-stage-5-ascension-path", order: 66, phase: 4, name: "Stage 5 ascension path" },
  { id: "p4-stage-5-cro-test-order", order: 67, phase: 4, name: "Stage 5 CRO test order" },
  { id: "p4-stage-6-incremental-improvement", order: 68, phase: 4, name: "Stage 6 incremental improvement" },
  { id: "p4-stage-6-churn-five-ms", order: 69, phase: 4, name: "Stage 6 churn/Five Ms" },
  { id: "p4-stage-6-feature-pruning", order: 70, phase: 4, name: "Stage 6 feature pruning" },
  { id: "p4-stage-6-ad-assembly", order: 71, phase: 4, name: "Stage 6 ad assembly" },
  { id: "p4-stage-7-second-channel", order: 72, phase: 4, name: "Stage 7 second channel" },
  { id: "p4-stage-7-four-rs-triggers", order: 73, phase: 4, name: "Stage 7 four Rs triggers" },
].map((entry) => Object.freeze(entry)));
