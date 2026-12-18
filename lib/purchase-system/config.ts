// Purchase-system config — every price, duration, and switch the resolver,
// guarantee, referral, and promo machinery uses. No number lives in engine
// code or page copy; change it here, as data. Prices are the DECIDED figures
// from the ledger (see purchase-system-plan-2026-12-10.md).

export const PURCHASE_CONFIG = {
  // ——— Prices (decided) ———
  package_list_price: 1200, // Flagship package, list
  program_only_list_price: 900, // Flagship program only, list
  window_package_price: 763, // first-week window price, package (decided)
  // Starter-path completer prices — CORRECTED 2026-12-18 (S1 build):
  // these were 763/463, which merged the completer price with the
  // window/trial-lock price. The decided record separates them (Gavin
  // tap 2026-11-28; spec §4): the standalone Starter path pays $149 for
  // Starter, and the $149 counts — completer is $651 package / $351
  // program-only, so every path totals $800 / $500. $763/$463 remains
  // the window and trial-lock price (and the membership path's pair).
  completer_package_price: 651, // earned by finishing Starter — standalone path (decided)
  completer_program_only_price: 351, // earned by finishing Starter — standalone path (decided)
  // The SECOND completer pair (S2, decided record 2026-11-28): the
  // membership path into Starter. Starter free with the first premium
  // month ($37 below) → completer is $763 package / $463 program-only,
  // and the finisher's $463 never expires. Same totals as the
  // standalone path: $37 + $763 = $800, $37 + $463 = $500. The
  // resolver branches on StarterRecord.via; neither pair is a
  // discount on the other — they are the two roads' prices.
  completer_membership_package_price: 763, // membership path (decided)
  completer_membership_program_only_price: 463, // membership path (decided)
  premium_first_month_price: 37, // first premium month; Starter is free with it (decided record)
  promo_package_price: 999, // quarterly promo, package only in v1 (adopted)
  starter_price: 149, // Starter, standalone (decided record; spec §4)

  // ——— Program-only in the window (plan item 10 sub-item — DECIDED
  // 2026-12-11, Gavin, agreeing with the joint Grim/Alex/Stan
  // recommendation) ———
  // The first-week window discounts program-only to $463, the same
  // first-week deal the package carries ($763): in the first week both
  // versions carry the same deal. After the week, the window's $463 is
  // gone; finishing Starter earns the completer price instead ($351
  // program-only on the standalone path — see the correction note
  // above), and the finisher's price never expires, while the window's
  // does. Program-only stays an unadvertised product; the Flagship +
  // premium pair is the hero offer.
  program_only_window_price_enabled: true,
  program_only_window_price: 463, // value used only when the switch is ON

  // ——— Window / lock geometry (decided) ———
  window_days: 7, // first-week window, opened ONLY at a pre-purchase door
  lock_return_hours: 48, // armed lock's post-trial return window
  trial_days: 28, // the adopted free 4-week trial

  // ——— Guarantee (adopted 2026-12-10, guarantee review §8) ———
  guarantee_block_sessions: 12, // first block = 12 fully logged workouts
  guarantee_claim_days: 30, // one-tap claim window from the retest RESULT

  // ——— Referral (adopted 2026-12-10, winback design Part B) ———
  referral_thank_you_credit: 10, // $ to EACH side, vests on friend's 1st buy
  side_plan_list_value: 249, // accounting value of a granted side plan

  // ——— First-block credit (decided record; spec §4) ———
  // The first block's $147, credited ONCE toward the buyer's Flagship
  // purchase — never double-counted. S4 records it on the ledger
  // (ledger.ts); the resolver's price path consuming it is a door
  // machinery question, named in the S4 report.
  first_block_credit: 147,

  // ——— Promo price protection (adopted 2026-12-10, winback design §A5) ———
  // A list-price package buyer within this many days BEFORE a promo window
  // opens receives (list − promo) as membership credit, automatically.
  price_protection_days: 30,

  // ——— Bridge (Flagship offer setup, ADOPTED 2026-12-18; spec §5.2–5.4) ———
  bridge_premium_months: 3, // premium (top tier) months on EVERY flagship door
  // The credit window's length, in days from the buyer's first retest
  // result (D2, DECIDED 2026-12-18). A config row, never a code constant:
  // S9 moves it to Profile config; the grant step reads it from here.
  credit_window_days: 90,

  // ——— Payments (S5 — spec §6; D1 DECIDED 2026-12-18: Stripe) ———
  // The provider is a config row, never a code choice: replacing the
  // provider is a config-and-Adapter change (spec §6.1). The attempt
  // expiry mirrors the provider session's own lifetime; the webhook
  // tolerance is Stripe's signature-timestamp window.
  payments_provider: "stripe", // D1: Stripe, already in the business's stack
  checkout_attempt_expires_minutes: 30, // an unpaid attempt is abandoned after this
  webhook_tolerance_seconds: 300, // signed-event timestamps older than this are refused

  // ——— Failure states (S6 — spec §6.4) ———
  // A payment_confirming attempt is re-checked against the provider
  // once it has stood unconfirmed this long (the re-check cadence is
  // builder-settleable per spec §9; the sweep in failures.ts reads
  // it from here). Grant retries ride the same sweep — no separate
  // clock to tune.
  payment_confirming_recheck_minutes: 15,

  // ——— Membership cycle surface (S3 — the minimal surface the bridge
  // needs; see membership.ts). Prices live in MEMBERSHIP_TIERS below. ———
  membership_cycle_days: 28, // bills every 4 weeks, 13×/yr (decided)
  // Train 12, Get 4 Free (decided): this many WORKED weeks (counted from
  // training records, never from payments) earn this many free weeks;
  // payout is gated on top tier + Flagship ownership, and free weeks
  // shift later charge dates.
  tenure_worked_weeks_required: 12,
  tenure_free_weeks_earned: 4,
} as const;

// ——— Membership tiers (config rows, not code) ———
// Behaviour keys off the tier id and the `premium` flag — the bridge
// grants PREMIUM (top-tier) time, and the tenure payout gates on
// premium. Prices are the decided per-cycle figures (MEMORY: Core $97 /
// Top $196 / Founding $92 per 4-week cycle). The decided record lists
// the customer names "Keep Showing Up / Keep Building / Never Miss a
// Block" without mapping the third name to a tier unambiguously, so
// the founding row carries a descriptive label rather than a guessed
// customer name — flagged in the S3 build report as an open item.
export interface MembershipTier {
  id: "core" | "top" | "founding";
  customer_name: string;
  cycle_price: number;
  premium: boolean; // top-tier class: bridge premium time + tenure payout gate
  founding_cap: number | null; // founding is capped (20); cap enforcement is a sales surface, not this slice
}

export const MEMBERSHIP_TIERS: MembershipTier[] = [
  { id: "core", customer_name: "Keep Showing Up", cycle_price: 97, premium: false, founding_cap: null },
  { id: "top", customer_name: "Keep Building", cycle_price: 196, premium: true, founding_cap: null },
  { id: "founding", customer_name: "Founding (top tier)", cycle_price: 92, premium: true, founding_cap: 20 },
];

export const membershipTier = (id: MembershipTier["id"]): MembershipTier => {
  const row = MEMBERSHIP_TIERS.find((x) => x.id === id);
  if (!row) throw new Error(`membership tier ${id} is not in the Profile config`);
  return row;
};

/** The tier the bridge's premium months deliver (D3: premium time). */
export const PREMIUM_TIER_ID: MembershipTier["id"] = "top";

// ——— Side-plan shelf (config data, not code) ———
// The launch-required shelf rows. Content status is a launch gate (0 of 12
// shipped); the referral machinery only needs ids + ownership semantics.
// `sellable` mirrors the shelf's fail-closed rule: designed rows are not
// sellable until content ships — but a referral GRANT is an entitlement row,
// granted against the same catalog so an unowned-only check is real.
export interface ShelfPlan {
  id: string;
  name: string;
}

export const SIDE_PLAN_SHELF: ShelfPlan[] = [
  { id: "grip", name: "Grip" },
  { id: "balance", name: "Balance" },
  { id: "walking", name: "Walking" },
  { id: "calves", name: "Calves" },
  { id: "flexibility", name: "Flexibility" },
  { id: "floor-get-up", name: "Floor Get-Up" },
  { id: "sit-stand", name: "Sit-to-Stand" },
  { id: "stairs", name: "Stairs" },
  { id: "overhead-reach", name: "Overhead Reach" },
  { id: "pick-up-floor", name: "Pick Up from the Floor" },
  { id: "car-bed", name: "Car & Bed" },
  { id: "energy-mood", name: "Energy & Mood" },
];

// ——— Promo calendar (adopted: quarterly Jan/May/Sep/Nov, 7 days) ———
// Published a year ahead; a published window's dates never move. Preview
// shows this in the admin/driver surface ONLY — the calendar publishes to
// customers at launch (the day-after protection depends on it).
export interface PromoWindowConfig {
  id: string;
  opens_at: string; // ISO
  closes_at: string; // ISO (opens_at + 7 days)
}

export const PROMO_CALENDAR: PromoWindowConfig[] = [
  { id: "promo-2027-01", opens_at: "2027-01-04T00:00:00Z", closes_at: "2027-01-11T00:00:00Z" },
  { id: "promo-2027-05", opens_at: "2027-05-03T00:00:00Z", closes_at: "2027-05-10T00:00:00Z" },
  { id: "promo-2027-09", opens_at: "2027-09-06T00:00:00Z", closes_at: "2027-09-13T00:00:00Z" },
  { id: "promo-2027-11", opens_at: "2027-11-01T00:00:00Z", closes_at: "2027-11-08T00:00:00Z" },
];

// ——— Credit types (S4 — spec §5.3) ———
// Every credit type the decided record names, with the label the
// account statement prints and the type's expiry as a CONFIG VALUE:
// credit never expires (standing rule) unless a specific adopted rule
// says otherwise for a specific type — so every expires_days is null
// today, and changing one is a config change, never a code change
// (criterion 22's credit class). The bridge type's null is deliberate:
// its usable life is the credit WINDOW on the purchase record
// (credit_window_days above), not a per-type expiry — the statement
// prints the window's own dates for bridge lines.
import type { CreditType } from "./types";

export interface CreditTypeConfigRow {
  label: string; // the words the statement prints for this type
  expires_days: number | null; // null = never expires
}

export const CREDIT_TYPE_CONFIG: Record<CreditType, CreditTypeConfigRow> = {
  bridge: { label: "Bridge credit — toward your first annual premium", expires_days: null },
  membership_guarantee: { label: "Membership guarantee credit", expires_days: null },
  completion: { label: "Completion credit", expires_days: null },
  price_protection: { label: "Price-protection credit", expires_days: null },
  referral: { label: "Referral credit", expires_days: null },
  first_block: { label: "First-block credit", expires_days: null },
  manual: { label: "Credit added by our team", expires_days: null },
};

export type CreditTypeConfig = typeof CREDIT_TYPE_CONFIG;

// ——— The resolution authority matrix, money tier (S4 — §5.13) ———
// Manual credits are pre-authorised in tiers: a credit at or under a
// tier's amount is issued by the desk under that tier, recorded with
// its citation on the entry; above the top capped tier, only the
// owner tier issues. §5.13 is explicit that the AMOUNTS are Profile
// values the business owner sets — the figures below are this
// preview's working values, not a decided record (flagged as an open
// item in the S4 build report); the enforcement reads them from here,
// so the owner's real values are a config change.
export interface ManualCreditAuthorityTier {
  tier: string;
  max_amount: number | null; // null = no cap (the owner tier)
}

export const MANUAL_CREDIT_AUTHORITY: ManualCreditAuthorityTier[] = [
  { tier: "desk", max_amount: 50 },
  { tier: "manager", max_amount: 250 },
  { tier: "owner", max_amount: null },
];

// ——— Checkout return paths (S5 — spec §6.2.2) ———
// The buyer pays on the business's own site and returns to it; the
// Adapter joins these paths to the caller's origin. Paths are data:
// a surface redesign changes them here, never in the Adapter.
export const CHECKOUT_PATHS = {
  success_path: "/purchase-preview/return", // display-only landing after payment
  cancel_path: "/purchase-preview/cancelled", // display-only landing after backing out
} as const;

export type PurchaseConfig = typeof PURCHASE_CONFIG;

// ——— Instance identity (spec §5.1.1, S1) ———
// Every record the purchase system creates carries the instance's
// business identity, so Profile 1's store can never be confused with
// another business's. Instance data, not a tunable: it changes only
// when a new instance is stood up, never as a pricing decision.
export const INSTANCE_CONFIG = {
  business_id: "fl-best-trainer", // Profile 1's instance identity
  currency: "USD", // the currency every transaction in this instance settles in
} as const;

// ——— Product catalogue (spec §5.2, S1) ———
// The Profile's product catalogue is CONFIG-DEFINED, not a code list:
// adding a product is a config change here, never a code change in the
// record model. `list_price` is null where the decided record carries
// no single list price for the kind (membership is tier-priced).
// Only the two flagship kinds are priced by the resolver today; the
// rest exist so purchase records can carry them from day one.
import type { ProductKind } from "./types";

export interface CatalogueProduct {
  kind: ProductKind;
  label: string;
  list_price: number | null;
}

export const PRODUCT_CATALOGUE: CatalogueProduct[] = [
  { kind: "flagship_package", label: "Flagship — package", list_price: PURCHASE_CONFIG.package_list_price },
  { kind: "flagship_program_only", label: "Flagship — program only", list_price: PURCHASE_CONFIG.program_only_list_price },
  { kind: "starter", label: "Starter", list_price: PURCHASE_CONFIG.starter_price },
  { kind: "side_plan", label: "Side plan", list_price: PURCHASE_CONFIG.side_plan_list_value },
  { kind: "membership_cycle", label: "Membership — 4-week cycle", list_price: null },
  { kind: "membership_annual", label: "Membership — annual", list_price: null },
];

export const catalogueProduct = (kind: ProductKind): CatalogueProduct => {
  const row = PRODUCT_CATALOGUE.find((x) => x.kind === kind);
  if (!row) throw new Error(`product kind ${kind} is not in the Profile catalogue`);
  return row;
};
