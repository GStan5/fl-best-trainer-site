// Purchase-system config — ASSEMBLED FROM THE PROFILE CONFIG ROWS
// (profile-config.ts, S9; spec §4, criterion 22).
//
// Every price, duration, switch, tier, calendar window, credit
// rule, and authority amount the purchase system reads comes from
// a config row that names its decided source — or is labelled a
// WORKING VALUE in the row itself, never presented as decided.
// This module holds no values of its own: it loads the rows once
// and re-exports them in the typed shapes the engine has always
// imported. Changing a row changes behaviour with no code change
// (proven per class in config.test.ts).
//
// Two structural catalogues stay in this file because they are not
// tunables: the side-plan shelf (ids + names the referral machinery
// checks ownership against; content status is a launch gate) and
// the product catalogue — whose list prices DERIVE from the price
// rows above, so a price can never be stated twice.

import {
  loadProfileConfig, PROFILE_CONFIG_ROWS,
  type PurchaseConfigValues,
} from "./profile-config";

const PROFILE = loadProfileConfig(PROFILE_CONFIG_ROWS);

// ——— The scalar purchase config (prices, geometry, switches) ———
export const PURCHASE_CONFIG: PurchaseConfigValues = PROFILE.purchase;

export type PurchaseConfig = PurchaseConfigValues;

// ——— Membership tiers (config rows, not code) ———
// Behaviour keys off the tier id and the `premium` flag — the bridge
// grants PREMIUM (top-tier) time, and the tenure payout gates on
// premium. Prices are the decided per-cycle figures (Core $97 /
// Top $196 / Founding $92). The founding row's customer_name is a
// descriptive label, NOT a guessed name: the decided record does
// not map the third customer name to a tier unambiguously (see the
// membership_tiers row's source in profile-config.ts — an owner
// ruling is owed before any customer surface prints tier names).
export interface MembershipTier {
  id: "core" | "top" | "founding";
  customer_name: string;
  cycle_price: number;
  premium: boolean; // top-tier class: bridge premium time + tenure payout gate
  founding_cap: number | null; // founding is capped (20); cap enforcement is a sales surface, not this slice
}

export const MEMBERSHIP_TIERS: MembershipTier[] =
  PROFILE.membership_tiers as unknown as MembershipTier[];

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

// ——— Promo calendar (a config row: profile-config.ts) ———
// The pattern is adopted (quarterly Jan/May/Sep/Nov, 7 days,
// published a year ahead; a published window's dates never move);
// the row is labelled a working value because the specific dates
// are the current publication. Preview shows the calendar in the
// admin/driver surface ONLY — it publishes to customers at launch
// (the day-after price protection depends on it).
export interface PromoWindowConfig {
  id: string;
  opens_at: string; // ISO
  closes_at: string; // ISO (opens_at + 7 days)
}

export const PROMO_CALENDAR: PromoWindowConfig[] = PROFILE.promo_calendar;

// ——— Credit types (a config row: profile-config.ts) ———
// Every credit type the decided record names, with the label the
// account statement prints and the type's expiry as a CONFIG VALUE:
// credit never expires (standing rule) unless a specific adopted
// rule says otherwise for a specific type — so every expires_days
// is null today, and changing one is a config change, never a code
// change (criterion 22's credit class). The bridge type's null is
// deliberate: its usable life is the credit WINDOW on the purchase
// record (the credit_window_days row), not a per-type expiry — the
// statement prints the window's own dates for bridge lines.
import type { CreditType } from "./types";

export interface CreditTypeConfigRow {
  label: string; // the words the statement prints for this type
  expires_days: number | null; // null = never expires
}

export const CREDIT_TYPE_CONFIG: Record<CreditType, CreditTypeConfigRow> =
  PROFILE.credit_type_config as Record<CreditType, CreditTypeConfigRow>;

export type CreditTypeConfig = typeof CREDIT_TYPE_CONFIG;

// ——— The resolution authority matrix, money tier (a config row) ———
// Manual credits are pre-authorised in tiers: a credit at or under
// a tier's amount is issued by the desk under that tier, recorded
// with its citation on the entry; above the top capped tier, only
// the owner tier issues. §5.13 is explicit that the AMOUNTS are
// Profile values the business owner sets — the row in
// profile-config.ts is labelled a WORKING VALUE (desk $50 /
// manager $250 / owner uncapped are this preview's figures, not a
// decided record; flagged in the S4 build report and the S9 proof
// pack). The enforcement reads the row, so the owner's real values
// are a config change.
export interface ManualCreditAuthorityTier {
  tier: string;
  max_amount: number | null; // null = no cap (the owner tier)
}

export const MANUAL_CREDIT_AUTHORITY: ManualCreditAuthorityTier[] =
  PROFILE.manual_credit_authority;

// ——— Checkout return paths (a config row: profile-config.ts) ———
// The buyer pays on the business's own site and returns to it; the
// Adapter joins these paths to the caller's origin. Paths are data:
// a surface redesign changes the row, never the Adapter.
export const CHECKOUT_PATHS = PROFILE.checkout_paths;

// ——— Instance identity (a config row; spec §5.1.1, S1) ———
// Every record the purchase system creates carries the instance's
// business identity, so Profile 1's store can never be confused
// with another business's. Instance data, not a tunable: it
// changes only when a new instance is stood up, never as a pricing
// decision.
export const INSTANCE_CONFIG = PROFILE.instance_config;

// ——— Product catalogue (spec §5.2, S1) ———
// The Profile's product catalogue is CONFIG-DEFINED, not a code
// list: adding a product is a config change here, never a code
// change in the record model. `list_price` is null where the
// decided record carries no single list price for the kind
// (membership is tier-priced) — and every non-null list price
// DERIVES from a price row in profile-config.ts, so no price is
// ever stated in two places. Only the two flagship kinds are
// priced by the resolver today; the rest exist so purchase records
// can carry them from day one.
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
