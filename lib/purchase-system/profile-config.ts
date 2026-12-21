// S9 — the Profile config rows (spec §4, §7 criterion 22).
//
// Every business value the purchase system reads lives HERE, as a
// config ROW: key, value, the decided source the value comes from,
// and a status. The status is the honesty mechanism:
//
//   - "decided"       — the value is in the decided record; the
//                       row's `source` names where (a dated decision,
//                       an adopted setup, a spec decision D1–D6).
//   - "working_value" — the value is a preview working value, NOT a
//                       decided record (builder-settleable seams
//                       under spec §9, and the §5.13 authority
//                       amounts the owner still owes). A working
//                       value is labelled here, in the config, so
//                       no surface can ever present it as decided.
//
// config.ts ASSEMBLES its exports from these rows through
// loadProfileConfig() — the rows are the single source; the typed
// config objects the engine imports are a view over them. Changing
// a row changes behaviour with no code change (criterion 22, proven
// per class in config.test.ts: price, window length, credit).
//
// The loader is strict on purpose: a duplicate key, a missing key,
// an unknown key, a row with no source, or a value of the wrong
// shape throws at load. A config that cannot name where every value
// came from does not load at all.
//
// In the preview the rows live in this module because the preview
// has no Profile store to read them from (the production database
// is never a target — build plan §4; the schema that would carry
// these rows at go-live is the parked schema gate's). The row
// SHAPE is the production shape: key, value, source, status —
// moving the rows into the Profile's store is a data move, not a
// code change, when that gate opens.

export type ConfigRowStatus = "decided" | "working_value";

export interface ProfileConfigRow {
  key: string;
  value: unknown;
  /** Where the value comes from — a dated decision, an adopted
   *  setup, a spec section. Required: a row with no source throws. */
  source: string;
  status: ConfigRowStatus;
}

// ——— The scalar purchase config, as a typed view over the rows ———

export interface PurchaseConfigValues {
  package_list_price: number;
  program_only_list_price: number;
  window_package_price: number;
  completer_package_price: number;
  completer_program_only_price: number;
  completer_membership_package_price: number;
  completer_membership_program_only_price: number;
  premium_first_month_price: number;
  premium_first_month_side_plan_price: number;
  founding_offer_window_days: number;
  founding_window_opens_at: string;
  founding_spot_release_on_end: boolean;
  membership_guarantee_claim_days: number;
  membership_guarantee_cycles_per_window: number;
  membership_guarantee_complete_weeks: number;
  promo_package_price: number;
  starter_price: number;
  program_only_window_price_enabled: boolean;
  program_only_window_price: number;
  window_days: number;
  lock_return_hours: number;
  trial_days: number;
  guarantee_block_sessions: number;
  guarantee_claim_days: number;
  referral_thank_you_credit: number;
  side_plan_list_value: number;
  first_block_credit: number;
  price_protection_days: number;
  bridge_premium_months: number;
  credit_window_days: number;
  payments_provider: string;
  checkout_attempt_expires_minutes: number;
  webhook_tolerance_seconds: number;
  payment_confirming_recheck_minutes: number;
  membership_cycle_days: number;
  tenure_worked_weeks_required: number;
  tenure_free_weeks_earned: number;
}

// ——— Structured rows, typed ———

export interface TierRow {
  id: string;
  // DP-1 RULED, REVISED (Gavin, 2026-12-21 — G1 plan Decision 5):
  // Keep Showing Up = core · Never Miss a Block = top · Founding
  // Member = founding ("Keep Building" retired — the 18:02
  // mapping it belonged to was superseded at 18:05). The names live in this config row so they swap
  // without a code change. DISPLAY RULE (same day): founding is
  // offer-only — public pricing prints core and top names only;
  // the founding name prints only in the offer context and in a
  // founding member's own account (config.ts tierDisplayName is
  // the scoped accessor surfaces must use).
  customer_name: string | null;
  descriptor: string;
  cycle_price: number;
  annual_price: number;
  // One cycle's worth of the annual price — the membership
  // guarantee's payout amount for an annual member of this tier
  // (membership-flows spec §4, decided 2026-11-30).
  annual_cycle_value: number;
  premium: boolean;
  founding_cap: number | null;
}

export interface PromoWindowRow {
  id: string;
  opens_at: string; // ISO
  closes_at: string; // ISO
}

export interface CreditTypeRow {
  label: string;
  expires_days: number | null; // null = never expires
  // The type's spend restriction (shelf spec §5.6.4): "side_plans"
  // spends toward side-plan purchases only; "flagship" spends
  // toward Flagship purchases only (the first-block $147 —
  // credit-consumption spec A.3 step 1); null spends anywhere.
  restricted_to: "side_plans" | "flagship" | null;
}

/** The credit-consumption row (credit-consumption spec §5): the
 *  DP-1..DP-6 recommended defaults the build proceeds under, plus
 *  the A.5 buyer-visible copy. ALL of it is DEFAULT-PENDING-GAVIN:
 *  the defaults are recommendations the owner has not ruled on, and
 *  the copy is DRAFT wording that has not passed the wording gate.
 *  Both live here as data so a ruling changes behaviour and wording
 *  with no code change (the amendment's criterion 11). */
export interface CreditConsumptionRow {
  defaults: {
    first_block_auto_apply: boolean; // DP-1
    general_credit_auto_apply: boolean; // DP-2
    bridge_basis_rule: "resolver_minus_general_credit" | "full_resolver_amount"; // DP-3
    refund_restoration: "like_for_like"; // DP-4
    guarantee_payout_split: "cash_for_card_portion_credit_restored"; // DP-5
    bridge_excess: "stays_bridge_credit"; // DP-6
  };
  copy: {
    // A.5 order-summary lines — DRAFT copy, {amount} and {source}
    // are the only substitutions. No line calls credit a discount.
    first_block_line: string;
    applied_line: string; // every other type, with {source} naming where it came from
    remainder_line: string;
    covered_line: string; // the zero-remainder summary line
    // Where each type came from, in the buyer's words — the
    // {source} an applied line names. Never a type code.
    source_labels: Record<string, string>;
    // The statement's composition words (A.5): how a spent credit
    // line is named inside a purchase's payment split.
    composition_labels: Record<string, string>;
    card_word: string;
    // Restoration lines (A.6 / DP-4 / DP-5) — DRAFT copy.
    restored_line: string; // a credit line comes back onto the account
    card_portion_restored_line: string; // a refunded purchase's card portion returns as credit
    // The guarantee claim screen's split lines (DP-5) — DRAFT copy,
    // printed BEFORE the buyer confirms the claim.
    guarantee_split_cash_line: string;
    guarantee_split_credit_line: string;
  };
}

export interface AuthorityRow {
  tier: string;
  max_amount: number | null; // null = no cap (the owner tier)
}

export interface LoadedProfileConfig {
  purchase: PurchaseConfigValues;
  promo_calendar: PromoWindowRow[];
  membership_tiers: TierRow[];
  credit_type_config: Record<string, CreditTypeRow>;
  credit_consumption: CreditConsumptionRow;
  manual_credit_authority: AuthorityRow[];
  checkout_paths: { success_path: string; cancel_path: string };
  instance_config: { business_id: string; currency: string };
}

// ——— The rows ———
// One row per value. Prices and geometry first (all decided), then
// the structured sets. Working values are labelled where they sit.

export const PROFILE_CONFIG_ROWS: ProfileConfigRow[] = [
  // ——— Prices (decided record; spec §4) ———
  { key: "package_list_price", value: 1200, status: "decided",
    source: "Decided record 2026-12-10/11 (spec §4) — Flagship package, list" },
  { key: "program_only_list_price", value: 900, status: "decided",
    source: "Decided record 2026-12-10/11 (spec §4) — Flagship program only, list (quiet, unadvertised)" },
  { key: "window_package_price", value: 763, status: "decided",
    source: "Decided record 2026-12-10 (spec §4) — first-week window price, package" },
  { key: "completer_package_price", value: 651, status: "decided",
    source: "Decided record; Gavin tap 2026-11-28 (spec §4) — standalone Starter path completer, package; the $149 counts, every path totals $800" },
  { key: "completer_program_only_price", value: 351, status: "decided",
    source: "Decided record; Gavin tap 2026-11-28 (spec §4) — standalone Starter path completer, program only; every path totals $500" },
  { key: "completer_membership_package_price", value: 763, status: "decided",
    source: "Decided record 2026-11-28 — membership path into Starter (Starter free with the first premium month), package" },
  { key: "completer_membership_program_only_price", value: 463, status: "decided",
    source: "Decided record 2026-11-28 — membership path completer, program only; the finisher's $463 never expires" },
  { key: "premium_first_month_price", value: 37, status: "decided",
    source: "Decided record — first premium month; Starter is free with it (the $37 is the month, never Starter's price)" },
  { key: "premium_first_month_side_plan_price", value: 49, status: "decided",
    source: "Decided record (membership-flows spec §4) — premium-first-month road with a side plan: first premium month $49, the side plan free with it; the $49 is never refunded" },
  { key: "founding_offer_window_days", value: 30, status: "decided",
    source: "Decided record (membership-flows spec §4) — the founding offer ends when the 20 spots fill or 30 days after launch, whichever comes first" },
  { key: "founding_window_opens_at", value: "", status: "working_value",
    source: "WORKING VALUE — the business is not launched (membership-flows spec §3); the founding window opens at launch, a date the owner declares. Empty means the window has not opened; go-live wiring sets the launch timestamp here — a data move, never a code change" },
  { key: "founding_spot_release_on_end", value: false, status: "working_value",
    source: "DEFAULT-PENDING-GAVIN (membership-flows spec §11, DP-2) — recommended default implemented: a departed founder's spot does NOT return to the pool (the 20 are the founding cohort; a returned founder enrols at the regular top price unless spots remain unfilled). False = spots retire; true = spots release back to the pool. Both behaviours are built and tested (criterion F4-4)" },
  { key: "membership_guarantee_claim_days", value: 30, status: "working_value",
    source: "DEFAULT-PENDING-GAVIN (membership-flows spec §11, DP-6) — recommended default implemented: the membership-guarantee claim window is 30 days from the retest result, matching the flagship guarantee's decided 30 days. No length is recorded for the membership claim itself; the owner's number is a config change" },
  { key: "membership_guarantee_cycles_per_window", value: 3, status: "decided",
    source: "Adopted 2026-11-30 (membership-flows spec §9.1) — the membership guarantee retests every 3 cycles on the three-ability test" },
  { key: "membership_guarantee_complete_weeks", value: 12, status: "decided",
    source: "Adopted 2026-11-30 (membership-flows spec §9.1) — did-the-work means 12 complete weeks in the 3-cycle window, under the training system's own completeness definition (the one tenure counting uses)" },
  { key: "promo_package_price", value: 999, status: "decided",
    source: "Adopted 2026-12-10 — quarterly winback promo, package only" },
  { key: "starter_price", value: 149, status: "decided",
    source: "Decided record (spec §4) — Starter, standalone" },
  { key: "program_only_window_price_enabled", value: true, status: "decided",
    source: "DECIDED 2026-12-11 (Gavin) — program-only carries the same first-week deal as the package" },
  { key: "program_only_window_price", value: 463, status: "decided",
    source: "DECIDED 2026-12-11 (Gavin) — program-only first-week window price, used only while the switch above is on" },

  // ——— Window / lock / trial geometry (decided) ———
  { key: "window_days", value: 7, status: "decided",
    source: "Decided record — the first-week window, opened only at a pre-purchase door" },
  { key: "lock_return_hours", value: 48, status: "decided",
    source: "Adopted 2026-12-10 — the armed lock's post-trial return window" },
  { key: "trial_days", value: 28, status: "decided",
    source: "Adopted — the free 4-week trial (whole first Flagship block)" },

  // ——— Guarantee (adopted 2026-12-10) ———
  { key: "guarantee_block_sessions", value: 12, status: "decided",
    source: "Adopted 2026-12-10 — the guarantee hoop: 12 fully logged workouts in the first block" },
  { key: "guarantee_claim_days", value: 30, status: "decided",
    source: "Adopted 2026-12-10 — one-tap claim window from the retest result" },

  // ——— Referral + side-plan value (adopted 2026-12-10) ———
  { key: "referral_thank_you_credit", value: 10, status: "decided",
    source: "Adopted 2026-12-10 — $10 to EACH side, vesting only on the referred friend's first Flagship purchase" },
  { key: "side_plan_list_value", value: 249, status: "decided",
    source: "Decided record — side plan list price; also the accounting value of a granted side plan" },

  // ——— First-block credit + price protection ———
  { key: "first_block_credit", value: 147, status: "decided",
    source: "Decided record (spec §4) — the first block's $147, credited once, never double-counted" },
  { key: "price_protection_days", value: 30, status: "decided",
    source: "Adopted 2026-12-10 — a list-price package buyer within 30 days before a promo window receives (list − promo) as membership credit" },

  // ——— Bridge (Flagship offer setup, ADOPTED 2026-12-18) ———
  { key: "bridge_premium_months", value: 3, status: "decided",
    source: "ADOPTED 2026-12-18 — 3 months of premium (top tier) free on every Flagship door" },
  { key: "credit_window_days", value: 90, status: "decided",
    source: "DECIDED 2026-12-18 (Gavin tap) — spec §10 D2: the bridge credit window's length from the first retest; never closes while the free premium months run" },

  // ——— Payments (spec §6; D1 DECIDED 2026-12-18: Stripe) ———
  { key: "payments_provider", value: "stripe", status: "decided",
    source: "DECIDED 2026-12-18 (Gavin tap) — spec §10 D1: Stripe, already in the business's stack; replacing the provider is a config-and-Adapter change" },
  { key: "checkout_attempt_expires_minutes", value: 30, status: "working_value",
    source: "WORKING VALUE — builder-settleable seam (spec §9): mirrors the provider session's own lifetime; an unpaid attempt is abandoned after this" },
  { key: "webhook_tolerance_seconds", value: 300, status: "working_value",
    source: "WORKING VALUE — Stripe's documented signature-timestamp tolerance, read as data so the Adapter never hardcodes it (spec §6.2.3)" },

  // ——— Failure states (spec §6.4) ———
  { key: "payment_confirming_recheck_minutes", value: 15, status: "working_value",
    source: "WORKING VALUE — builder-settleable (spec §9): a payment_confirming attempt is re-checked against the provider once it has stood unconfirmed this long" },

  // ——— Membership cycle surface (decided record) ———
  { key: "membership_cycle_days", value: 28, status: "decided",
    source: "Decided record — membership bills every 4 weeks, 13 cycles/year" },
  { key: "tenure_worked_weeks_required", value: 12, status: "decided",
    source: "Decided record — Train 12, Get 4 Free: worked weeks counted from training records, never from payments" },
  { key: "tenure_free_weeks_earned", value: 4, status: "decided",
    source: "Decided record — Train 12, Get 4 Free: free weeks insert as added time and shift later charge dates" },

  // ——— Structured sets ———
  {
    key: "membership_tiers",
    value: [
      { id: "core", customer_name: "Keep Showing Up", descriptor: "core tier", cycle_price: 97, annual_price: 1072, annual_cycle_value: 82.46, premium: false, founding_cap: null },
      { id: "top", customer_name: "Never Miss a Block", descriptor: "top tier", cycle_price: 196, annual_price: 2166, annual_cycle_value: 166.62, premium: true, founding_cap: null },
      { id: "founding", customer_name: "Founding Member", descriptor: "founding tier", cycle_price: 92, annual_price: 1017, annual_cycle_value: 78.23, premium: true, founding_cap: 20 },
    ],
    status: "decided",
    source: "Decided record — Core $97 / Top $196 / Founding $92 per 4-week cycle; founding capped at 20, top tier only. DP-1 RULED then REVISED (Gavin, 2026-12-21 — G1 plan Decision 5): the 18:02 mapping (Keep Building = top · Never Miss a Block = founding) is SUPERSEDED by the 18:05 revision — Keep Showing Up = core · Never Miss a Block = top · Founding Member = founding, and 'Keep Building' is retired unused. Rationale of record: Never Miss a Block names what the top tier rewards (Train 12, Get 4 Free — finishing blocks); founding is a status and gets a status name. The names live here in config so they swap without a code change. DISPLAY RULE (Gavin, 2026-12-21 18:01 EST): founding is offer-only — its name and price never appear on public pricing (public surfaces show core and top only); the founding name appears only in the offer/invite context and in a founding member's own account.",
  },
  {
    key: "promo_calendar",
    value: [
      { id: "promo-2027-05", opens_at: "2027-05-03T00:00:00Z", closes_at: "2027-05-10T00:00:00Z" },
      { id: "promo-2027-09", opens_at: "2027-09-06T00:00:00Z", closes_at: "2027-09-13T00:00:00Z" },
      { id: "promo-2027-11", opens_at: "2027-11-01T00:00:00Z", closes_at: "2027-11-08T00:00:00Z" },
    ],
    status: "working_value",
    source: "WORKING VALUE — the pattern is ADOPTED 2026-12-10 (quarterly, 7 days, published a year ahead; a published window's dates never move); the 2027 publication follows the 2027 master plan of record, which supersedes the old Jan/May/Sep/Nov pattern for 2027: January 2027 does not run; May/Sep/Nov, post-launch only (promo-2027-01 row deleted by S-B9, G1 completion plan 2026-12-21). The calendar publishes to customers at launch (the day-after price protection depends on it)",
  },
  {
    key: "credit_type_config",
    value: {
      bridge: { label: "Bridge credit — toward your first annual premium", expires_days: null, restricted_to: null },
      membership_guarantee: { label: "Membership guarantee credit", expires_days: null, restricted_to: null },
      completion: { label: "Completion credit", expires_days: null, restricted_to: null },
      side_plan_guarantee: { label: "Side-plan guarantee credit", expires_days: null, restricted_to: null },
      side_plan_promo: { label: "Side-plan promo credit — toward another side plan", expires_days: null, restricted_to: "side_plans" },
      price_protection: { label: "Price-protection credit", expires_days: null, restricted_to: null },
      referral: { label: "Referral credit", expires_days: null, restricted_to: null },
      first_block: { label: "First-block credit", expires_days: null, restricted_to: "flagship" },
      refund_credit: { label: "Refund credit", expires_days: null, restricted_to: null },
      manual: { label: "Credit added by our team", expires_days: null, restricted_to: null },
    },
    status: "decided",
    source: "Standing rule (spec §5.3): credit never expires unless a specific adopted rule says otherwise for a specific type — every expires_days is null today, and any expiry is a config value printed on the statement. Labels are the account statement's copy (S4). The bridge type's null is deliberate: its usable life is the credit WINDOW on the purchase record (credit_window_days), not a per-type expiry. The two side-plan rows are the shelf spec's types (§5.3.3 guarantee, §5.6.4 promo): the promo credit is RESTRICTED to side-plan purchases (restricted_to), never expiring — the restriction is data on the type row and on every entry, enforced by the ledger's spend guard. The first-block row's restriction is the credit-consumption amendment (A.3 step 1): the $147 spends toward Flagship purchases only. The refund_credit row is that amendment's A.6.1 type: a refunded purchase's card portion, returned as general credit under the standing never-cash rule",
  },
  {
    key: "credit_consumption",
    value: {
      defaults: {
        first_block_auto_apply: true,
        general_credit_auto_apply: true,
        bridge_basis_rule: "resolver_minus_general_credit",
        refund_restoration: "like_for_like",
        guarantee_payout_split: "cash_for_card_portion_credit_restored",
        bridge_excess: "stays_bridge_credit",
      },
      copy: {
        first_block_line: "Your ${amount} first-block credit is applied — you paid for your first block, and it counts toward Flagship.",
        applied_line: "Your ${amount} credit from {source} is applied.",
        remainder_line: "Left to pay today: ${amount}.",
        covered_line: "Your credit covers the full price — there is no card charge today.",
        source_labels: {
          completion: "finishing {plan}",
          side_plan_promo: "finishing a side plan, saved for your next one",
          referral: "your referral thank-you",
          membership_guarantee: "your membership guarantee",
          side_plan_guarantee: "your side-plan guarantee",
          price_protection: "price protection on an earlier purchase",
          refund_credit: "a refunded purchase",
          manual: "our team",
          first_block: "your first block",
        },
        composition_labels: {
          first_block: "first-block credit",
          completion: "completion credit",
          side_plan_promo: "side-plan promo credit",
          referral: "referral credit",
          membership_guarantee: "membership guarantee credit",
          side_plan_guarantee: "side-plan guarantee credit",
          price_protection: "price-protection credit",
          refund_credit: "refund credit",
          manual: "credit from our team",
          bridge: "bridge credit",
        },
        card_word: "card",
        restored_line: "Your ${amount} {source} credit is back on your account — the purchase it paid toward was refunded.",
        card_portion_restored_line: "The ${amount} you paid by card for the refunded purchase is back on your account as credit.",
        guarantee_split_cash_line: "${amount} of what you paid comes back to your card as cash.",
        guarantee_split_credit_line: "The other ${amount} — credit you paid with — goes back onto your account as credit, in the same kinds you paid with.",
      },
    },
    status: "working_value",
    source: "DEFAULT-PENDING-GAVIN (credit-consumption spec §5, DP-1..DP-6) — the RECOMMENDED defaults, implemented until the owner rules: DP-1 first-block auto-apply, DP-2 general credit auto-apply (no opt-out toggle), DP-3 bridge basis = resolver amount minus the general-credit portion (the first-block portion counts), DP-4 like-for-like refund restoration, DP-5 the guarantee split (cash for the card portion, credit restored as credit, printed before confirmation), DP-6 bridge excess stays bridge credit in its window. The copy block is the amendment's A.5 DRAFT wording — draft, not approved; the wording gate is the owner's. Nothing in this row is a decided record",
  },
  {
    key: "manual_credit_authority",
    value: [
      { tier: "desk", max_amount: 50 },
      { tier: "manager", max_amount: 250 },
      { tier: "owner", max_amount: null },
    ],
    status: "working_value",
    source: "WORKING VALUE — §5.13 is explicit that the authority AMOUNTS are Profile values the business owner sets: desk $50 / manager $250 / owner uncapped are this preview's working values, NOT a decided record. The enforcement reads them from here, so the owner's real numbers are a config change — owed before launch",
  },
  {
    key: "checkout_paths",
    value: { success_path: "/purchase-preview/return", cancel_path: "/purchase-preview/cancelled" },
    status: "working_value",
    source: "WORKING VALUE — the preview surfaces' return paths (S5, spec §6.2.2): the buyer pays on the business's own site and returns to it; a surface redesign changes the paths here, never in the Adapter",
  },
  {
    key: "instance_config",
    value: { business_id: "fl-best-trainer", currency: "USD" },
    status: "decided",
    source: "Spec §5.1.1 — Profile 1's instance identity, carried on every record. Instance data, not a tunable: it changes only when a new instance is stood up, never as a pricing decision",
  },
];

// ——— The loader ———

const SCALAR_SHAPES: Record<string, "number" | "boolean" | "string"> = {
  package_list_price: "number",
  program_only_list_price: "number",
  window_package_price: "number",
  completer_package_price: "number",
  completer_program_only_price: "number",
  completer_membership_package_price: "number",
  completer_membership_program_only_price: "number",
  premium_first_month_price: "number",
  premium_first_month_side_plan_price: "number",
  founding_offer_window_days: "number",
  founding_window_opens_at: "string",
  founding_spot_release_on_end: "boolean",
  membership_guarantee_claim_days: "number",
  membership_guarantee_cycles_per_window: "number",
  membership_guarantee_complete_weeks: "number",
  promo_package_price: "number",
  starter_price: "number",
  program_only_window_price_enabled: "boolean",
  program_only_window_price: "number",
  window_days: "number",
  lock_return_hours: "number",
  trial_days: "number",
  guarantee_block_sessions: "number",
  guarantee_claim_days: "number",
  referral_thank_you_credit: "number",
  side_plan_list_value: "number",
  first_block_credit: "number",
  price_protection_days: "number",
  bridge_premium_months: "number",
  credit_window_days: "number",
  payments_provider: "string",
  checkout_attempt_expires_minutes: "number",
  webhook_tolerance_seconds: "number",
  payment_confirming_recheck_minutes: "number",
  membership_cycle_days: "number",
  tenure_worked_weeks_required: "number",
  tenure_free_weeks_earned: "number",
};

const STRUCTURED_KEYS = [
  "membership_tiers", "promo_calendar", "credit_type_config", "credit_consumption",
  "manual_credit_authority", "checkout_paths", "instance_config",
] as const;

const ALL_KEYS = new Set([...Object.keys(SCALAR_SHAPES), ...STRUCTURED_KEYS]);

/**
 * Assemble the typed config from config rows. Strict: every known
 * key exactly once, no unknown keys, every row sourced, every
 * scalar the right shape, every structured row carrying its
 * required fields. Any violation throws — a config that cannot
 * prove where its values came from does not load.
 */
export function loadProfileConfig(rows: ProfileConfigRow[]): LoadedProfileConfig {
  const byKey = new Map<string, ProfileConfigRow>();
  for (const row of rows) {
    if (!ALL_KEYS.has(row.key)) {
      throw new Error(`profile config: unknown row key "${row.key}" — a value no code reads is not a config row`);
    }
    if (byKey.has(row.key)) {
      throw new Error(`profile config: duplicate row for key "${row.key}" — one key, one row, one value`);
    }
    if (!row.source || !row.source.trim()) {
      throw new Error(`profile config: row "${row.key}" has no source — every value names where it was decided`);
    }
    if (row.status !== "decided" && row.status !== "working_value") {
      throw new Error(`profile config: row "${row.key}" has status "${String(row.status)}" — a value is either decided or a labelled working value`);
    }
    byKey.set(row.key, row);
  }
  for (const key of ALL_KEYS) {
    if (!byKey.has(key)) {
      throw new Error(`profile config: missing row for key "${key}" — every value the system reads is a row`);
    }
  }

  const purchase = {} as Record<string, unknown>;
  for (const [key, shape] of Object.entries(SCALAR_SHAPES)) {
    const value = byKey.get(key)!.value;
    if (typeof value !== shape || (shape === "number" && !Number.isFinite(value as number))) {
      throw new Error(`profile config: row "${key}" must be a ${shape}, got ${typeof value}`);
    }
    purchase[key] = value;
  }

  const tiers = byKey.get("membership_tiers")!.value as TierRow[];
  if (!Array.isArray(tiers) || tiers.length === 0
    || tiers.some((t) => !t.id || typeof t.cycle_price !== "number" || typeof t.premium !== "boolean"
      || typeof t.annual_price !== "number" || typeof t.annual_cycle_value !== "number"
      || typeof t.descriptor !== "string" || (t.customer_name !== null && typeof t.customer_name !== "string"))) {
    throw new Error("profile config: membership_tiers must be a non-empty array of tier rows (id, cycle_price, annual_price, annual_cycle_value, premium, descriptor, customer_name|null)");
  }
  const calendar = byKey.get("promo_calendar")!.value as PromoWindowRow[];
  if (!Array.isArray(calendar)
    || calendar.some((w) => !w.id || !w.opens_at || !w.closes_at)) {
    throw new Error("profile config: promo_calendar must be an array of window rows (id, opens_at, closes_at)");
  }
  const creditTypes = byKey.get("credit_type_config")!.value as Record<string, CreditTypeRow>;
  if (!creditTypes || typeof creditTypes !== "object"
    || Object.values(creditTypes).some((t) => typeof t.label !== "string" || (t.expires_days !== null && typeof t.expires_days !== "number"))) {
    throw new Error("profile config: credit_type_config must map each credit type to { label, expires_days }");
  }
  const consumption = byKey.get("credit_consumption")!.value as CreditConsumptionRow;
  if (!consumption || typeof consumption !== "object" || !consumption.defaults || !consumption.copy
    || typeof consumption.defaults.first_block_auto_apply !== "boolean"
    || typeof consumption.defaults.general_credit_auto_apply !== "boolean"
    || consumption.defaults.bridge_basis_rule !== "resolver_minus_general_credit"
      && consumption.defaults.bridge_basis_rule !== "full_resolver_amount"
    || typeof consumption.copy.first_block_line !== "string"
    || typeof consumption.copy.applied_line !== "string"
    || typeof consumption.copy.remainder_line !== "string"
    || typeof consumption.copy.covered_line !== "string"
    || !consumption.copy.source_labels || !consumption.copy.composition_labels) {
    throw new Error("profile config: credit_consumption must carry the DP defaults (two auto-apply switches, the bridge basis rule) and the A.5 draft copy block (summary lines, source labels, composition labels)");
  }
  const authority = byKey.get("manual_credit_authority")!.value as AuthorityRow[];
  if (!Array.isArray(authority) || authority.length === 0
    || authority.some((t) => !t.tier || (t.max_amount !== null && typeof t.max_amount !== "number"))
    || !authority.some((t) => t.max_amount === null)) {
    throw new Error("profile config: manual_credit_authority must be tier rows with exactly the uncapped (owner) tier present");
  }
  const paths = byKey.get("checkout_paths")!.value as LoadedProfileConfig["checkout_paths"];
  if (!paths || typeof paths.success_path !== "string" || typeof paths.cancel_path !== "string") {
    throw new Error("profile config: checkout_paths must carry success_path and cancel_path");
  }
  const instance = byKey.get("instance_config")!.value as LoadedProfileConfig["instance_config"];
  if (!instance || !instance.business_id || !instance.currency) {
    throw new Error("profile config: instance_config must carry business_id and currency");
  }

  return {
    purchase: purchase as unknown as PurchaseConfigValues,
    promo_calendar: calendar,
    membership_tiers: tiers,
    credit_type_config: creditTypes,
    credit_consumption: consumption,
    manual_credit_authority: authority,
    checkout_paths: paths,
    instance_config: instance,
  };
}

/** One row by key (for reports and the proof pack's accounting). */
export function profileConfigRow(key: string): ProfileConfigRow {
  const row = PROFILE_CONFIG_ROWS.find((x) => x.key === key);
  if (!row) throw new Error(`profile config: no row for key "${key}"`);
  return row;
}

/** The keys whose values are working values, not decided record —
 *  the list the proof pack and any owner surface must never blur. */
export function workingValueKeys(rows: ProfileConfigRow[] = PROFILE_CONFIG_ROWS): string[] {
  return rows.filter((x) => x.status === "working_value").map((x) => x.key);
}
