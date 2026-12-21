// Preview demo driver data for /purchase-preview — scripted people so Gavin
// can walk the whole purchase system in one sitting: doors, direct buy,
// checkout enforcement, the guarantee, referrals, and the promo admin
// surface. "now" is simulated; the page's clock buttons advance it, which
// is what lets one sitting show a 7-day window, a 48-hour return, a Day-42
// retest, and a January promo week. Mock state only — no database, no real
// email, no real payments.

import { INSTANCE_CONFIG } from "./config";
import type { Person } from "./types";

export const PS_DEMO_NOW = new Date("2026-12-10T15:00:00Z").getTime();
export const PS_DEMO_EMAIL = "visitor@example.com";
export const PS_MEMBER_EMAIL = "member@example.com";
export const PS_FRIEND_EMAIL = "friend@example.com";
// The farming demo (overlook M2): a second account the spine ties to the
// SAME human as the visitor (shared email signal), reusing the visitor's
// card — the trigger state for the payment-time VOID.
export const PS_FARMER_EMAIL = "farmer@example.com";
export const PS_FARMER_ALT_EMAIL = "farmer-alt@example.com";
// The household demo: a genuinely different person on a shared card —
// the benefit-of-the-doubt path.
export const PS_SPOUSE_EMAIL = "spouse@example.com";

/**
 * A TRUE direct buyer (overlook M1): an account holder with NO door
 * behind them — no window, no lock, no trial, no Starter, no purchases.
 * The direct-buy panel prices THIS person, never the live visitor, so
 * the panel can only ever show list + doors. Deliberately NOT in any
 * registry: nothing can open a window for them from this page.
 */
export function createDirectBuyer(now: number): Person {
  return {
    person_id: "person-direct-buyer",
    business_id: INSTANCE_CONFIG.business_id,
    account_ids: ["acct-direct-buyer"],
    emails: ["direct-buyer@example.com"],
    payment_identity_ids: [],
    window: null,
    lock: null,
    starter: null,
    trial: null,
    membership: null,
    purchases: [],
    credits: [],
    referral: {
      code: "ref-direct-buyer", referred_buyers: 0,
      pending_thank_you_keys: [], grants: [], owned_plan_ids: [],
    },
    referred_by_person_id: null,
    referred_via_code: null,
    grand_slam_founder: false,
    created_at: new Date(now).toISOString(),
  };
}
