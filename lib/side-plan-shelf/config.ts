// Shelf Profile config (spec §4/§5): every tunable the shelf reads is a
// named row here — never a constant inside an engine file (Principle 25).
// Values are copied from the spec's §4 table and the decided record; a
// value a build needs that is not listed in the spec is OWED, not invented
// (spec §10/§11) — the defaults below are the spec's designed defaults,
// each labelled with its source.

export interface ShelfConfig {
  business_id: string;
  /** §5.1.4: selling requires maturity at or above this threshold; the
   *  derived availability state governs visibility and matching, and is
   *  the only step maturity gates. Builder-settleable config row (§9). */
  sellable_maturity: string;
  maturity_order: string[];
  /** §5.6.1/§4.1: baseline-to-finish never exceeds 14 weeks, pause or no
   *  pause — the absolute cap behind the pause math (criterion 12). */
  absolute_max_weeks: number;
  /** §5.6.3: earned fix credits expire after 6 months (standing rule). */
  written_fix_expiry_months: number;
  /** §5.3.3 designed default, config-flagged: completion + guarantee
   *  credits return the price paid ONCE. Gavin/legal confirm is
   *  outstanding (§11 sub-list); turning it off is data. */
  side_plan_no_double_recovery: boolean;
  /** §5.6.4: finish within this many months of purchase, inside an open
   *  promo window, earns the promo credit. */
  promo_completion_months: number;
  /** §5.6.4: seasonal windows, set by an operator action a few times a
   *  year — never hardcoded dates. Empty = no promo running. */
  promo_windows: { opens: string; closes: string }[];
  /** §5.2.2: one self-declared extension for symptom postponement. */
  retest_extension_days: number;
  /** The comparison rule every verdict cites (§5.2.4): DECIDED
   *  2026-11-30 — any one variable improving is progress; equal is not
   *  improvement. */
  comparison_rule: string;
  /** §5.2.1: the fields that make a session log "full" when a row does
   *  not carry its own log_fields[] (Core default set). */
  default_log_fields: string[];
}

export const SHELF_CONFIG: ShelfConfig = {
  business_id: "fl-best-trainer", // the purchase system's instance identity (profile-config instance_config)
  sellable_maturity: "designed",
  maturity_order: ["designed", "built", "preview-proven", "operating", "proven"],
  absolute_max_weeks: 14,
  written_fix_expiry_months: 6,
  side_plan_no_double_recovery: true,
  promo_completion_months: 3,
  promo_windows: [],
  retest_extension_days: 7,
  comparison_rule: "any-one-variable-improving (DECIDED 2026-11-30); equal is not improvement",
  default_log_fields: ["dose", "effort", "boundary_symptom"],
};
