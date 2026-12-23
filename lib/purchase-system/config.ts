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
// Top $196 / Founding $92). DP-1 RULED (Gavin, 2026-12-21 — G1 plan
// Decision 5, revised 18:05 EST): Keep Showing Up = core ·
// Never Miss a Block = top · Founding Member = founding
// ("Keep Building" retired), carried on the rows'
// customer_name. DISPLAY RULE (Gavin, 2026-12-21): founding is
// offer-only — public pricing shows core and top only; the
// founding name/price appear only in the offer context and in a
// founding member's own account. Surfaces must read names through
// tierDisplayName with their scope, never off the row directly.
export interface MembershipTier {
  id: "core" | "top" | "founding";
  customer_name: string | null;
  descriptor: string;
  cycle_price: number;
  annual_price: number;
  annual_cycle_value: number; // one cycle's worth of the annual — the annual member's guarantee payout (flows spec §4)
  premium: boolean; // top-tier class: bridge premium time + tenure payout gate
  founding_cap: number | null; // founding is capped (20); the cap is enforced by membership-flows.ts (F4)
}

export const MEMBERSHIP_TIERS: MembershipTier[] =
  PROFILE.membership_tiers as unknown as MembershipTier[];

export const membershipTier = (id: MembershipTier["id"]): MembershipTier => {
  const row = MEMBERSHIP_TIERS.find((x) => x.id === id);
  if (!row) throw new Error(`membership tier ${id} is not in the Profile config`);
  return row;
};

/** The scoped display name for a tier (Decision 5 + the display
 *  ruling, Gavin 2026-12-21):
 *  - "public": public pricing — core and top print their customer
 *    names; founding returns NULL (it must not appear at all).
 *  - "offer": the founding offer/invite context — every tier
 *    prints its customer name.
 *  - "own_account": the member's own account — the member's own
 *    tier prints its customer name (a founding member sees theirs).
 *  Falls back to the plain descriptor if a name is ever unset. */
export function tierDisplayName(
  id: MembershipTier["id"], scope: "public" | "offer" | "own_account",
): string | null {
  const row = membershipTier(id);
  if (scope === "public" && id === "founding") return null;
  return row.customer_name ?? row.descriptor;
}

/** The tier the bridge's premium months deliver (D3: premium time). */
export const PREMIUM_TIER_ID: MembershipTier["id"] = "top";

// ——— Side-plan shelf (config data, not code) ———
//
// THE ID SEAM (reconciliation slice, 2026-12-18). There is ONE plan
// vocabulary in this system: the side-plan CATALOG's ids
// (side-plan-grip, side-plan-balance, …). The catalog
// (side-plan-catalog-DRAFT.json, Stan side-plan shelf spec §5.1) is
// the authority for which plans exist and for each plan's
// AVAILABILITY — derived there from the row's applicability plus
// its open items' blocks_sale flags (blocked-by-rule → "blocked";
// any blocks_sale item → "parked"; otherwise "available" — the same
// derivation the shelf engine's shelfState performs). This table is
// the purchase system's mirror of that derivation, owned HERE and
// nowhere else: when a catalog row's availability changes, this
// table is the one place the purchase system updates. The
// onboarding/quiz build consumes THIS table (through
// catalogPlanId/shelfPlanById below) — it must not grow a second
// vocabulary or a second availability rule.
//
// Before this slice the purchase system carried its own short ids
// (grip, car-bed, energy-mood, …) and let grants offer every row —
// including the BLOCKED energy-mood plan. SIDE_PLAN_ID_MAP keeps the
// short ids working at the boundary only: entry points translate an
// incoming short id to the catalog id, and every stored record
// (owned_plan_ids, grant plan_id, entitlement plan_id) carries the
// catalog id, so the shelf's ownership read and the purchase
// system's records finally name the same plans.
//
// Fail-closed rule: a plan whose availability is not "available"
// can never be granted or chosen through the purchase system — a
// blocked or parked choice leaves the entitlement BANKED (shelf
// spec §5.3.4), never substituted silently and never granted.
export interface ShelfPlan {
  id: string; // the catalog id — the only id stored anywhere
  name: string; // short display label for driver/admin surfaces
  availability: "available" | "parked" | "blocked"; // mirrored from the catalog derivation
}

export const SIDE_PLAN_SHELF: ShelfPlan[] = [
  { id: "side-plan-grip", name: "Grip", availability: "available" },
  { id: "side-plan-balance", name: "Balance", availability: "available" },
  { id: "side-plan-walking", name: "Walking", availability: "available" },
  { id: "side-plan-calves", name: "Calves", availability: "available" },
  { id: "side-plan-flexibility", name: "Flexibility", availability: "available" },
  { id: "side-plan-floor-get-up", name: "Floor Get-Up", availability: "parked" },
  { id: "side-plan-sit-stand", name: "Sit-to-Stand", availability: "parked" },
  { id: "side-plan-stairs", name: "Stairs", availability: "available" },
  { id: "side-plan-overhead-reach", name: "Overhead Reach", availability: "available" },
  { id: "side-plan-pick-up-floor", name: "Pick Up from the Floor", availability: "parked" },
  { id: "side-plan-car-bed", name: "Car & Bed", availability: "available" },
  { id: "side-plan-energy-mood", name: "Energy & Mood", availability: "blocked" },
];

/** The legacy short ids → catalog ids. Boundary translation ONLY:
 *  nothing stores a short id after this slice. */
export const SIDE_PLAN_ID_MAP: Record<string, string> = {
  "grip": "side-plan-grip",
  "balance": "side-plan-balance",
  "walking": "side-plan-walking",
  "calves": "side-plan-calves",
  "flexibility": "side-plan-flexibility",
  "floor-get-up": "side-plan-floor-get-up",
  "sit-stand": "side-plan-sit-stand",
  "stairs": "side-plan-stairs",
  "overhead-reach": "side-plan-overhead-reach",
  "pick-up-floor": "side-plan-pick-up-floor",
  "car-bed": "side-plan-car-bed",
  "energy-mood": "side-plan-energy-mood",
};

/** Translate any plan id a caller hands in (catalog id or legacy
 *  short id) to the catalog id, or null when it names no plan. */
export function catalogPlanId(id: string): string | null {
  if (SIDE_PLAN_SHELF.some((s) => s.id === id)) return id;
  return SIDE_PLAN_ID_MAP[id] ?? null;
}

/** The shelf row for any accepted id form, or null. */
export function shelfPlanById(id: string): ShelfPlan | null {
  const catalogId = catalogPlanId(id);
  return SIDE_PLAN_SHELF.find((s) => s.id === catalogId) ?? null;
}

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
  restricted_to: "side_plans" | "flagship" | null; // the type's spend restriction (shelf spec §5.6.4; consumption spec A.3)
}

export const CREDIT_TYPE_CONFIG: Record<CreditType, CreditTypeConfigRow> =
  PROFILE.credit_type_config as Record<CreditType, CreditTypeConfigRow>;

export type CreditTypeConfig = typeof CREDIT_TYPE_CONFIG;

// ——— Credit consumption (a config row: profile-config.ts) ———
// The consumption amendment's DP-1..DP-6 defaults and its A.5
// DRAFT copy, assembled from the credit_consumption row. The
// defaults are DECIDED (2026-12-23, Gavin's tap — Decision 10,
// ruled as implemented); the row's status stays working_value on
// the copy's account alone: no surface may present the A.5 copy
// as approved wording. Behaviour reads the defaults from here,
// so an owner's ruling is a row edit (criterion 11).
import type { CreditConsumptionRow } from "./profile-config";

export const CREDIT_CONSUMPTION: CreditConsumptionRow = PROFILE.credit_consumption;

export type CreditConsumptionConfig = CreditConsumptionRow;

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
