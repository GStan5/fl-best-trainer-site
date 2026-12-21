// Hero-flow config — the journey's view over the ONE purchase-system
// config (lib/purchase-system/config.ts, assembled from the Profile
// config rows in profile-config.ts).
//
// Every price, and every duration the purchase system also owns, is
// DERIVED here by import — never a copied literal — so the journey
// page and the purchase engine cannot drift apart again. The only
// values stated in this file are journey-only ones the purchase
// system does not own: the Day-42 retest's position in the journey
// copy, and the hero lock's source-window label.

import { MEMBERSHIP_TIERS, PURCHASE_CONFIG as P } from "../purchase-system/config";

const tierPrice = (id: string): number => {
  const row = MEMBERSHIP_TIERS.find((t) => t.id === id);
  if (!row) throw new Error(`membership tier ${id} is not in the purchase-system config`);
  return row.cycle_price;
};

const tierName = (id: string): string => {
  const row = MEMBERSHIP_TIERS.find((t) => t.id === id);
  if (!row) throw new Error(`membership tier ${id} is not in the purchase-system config`);
  return row.customer_name ?? row.descriptor;
};

export const FLOW_CONFIG = {
  // Prices — all derived from the purchase system's config rows.
  package_list_price: P.package_list_price, // Flagship package, list
  program_only_list_price: P.program_only_list_price, // Flagship program only, list
  window_package_price: P.window_package_price, // first-week window price, package
  window_program_only_price: P.program_only_window_price, // first-week window price, program only
  completer_package_price: P.completer_package_price, // finishing Starter, standalone road
  completer_program_only_price: P.completer_program_only_price, // finishing Starter, standalone road
  membership_core_price: tierPrice("core"), // per 4-week cycle
  membership_top_price: tierPrice("top"), // per 4-week cycle
  // Tier customer names (Decision 5, ruled 2026-12-21), read from
  // the same config rows — never literals here. Founding's name
  // is deliberately NOT exposed on the journey config: the
  // display rule keeps it off public pricing entirely.
  membership_core_name: tierName("core"), // Keep Showing Up
  membership_top_name: tierName("top"), // Never Miss a Block
  starter_standalone_price: P.starter_price, // Starter on its own
  premium_first_month_price: P.premium_first_month_price, // first month of premium; Starter is FREE with it
  // NOTE: the premium first-month price is NOT Starter's price. Copy
  // must never present it as the price of Starter — see
  // starterOfferLines() in flow.ts.

  // Durations the purchase system owns — derived the same way.
  window_days: P.window_days, // the first-week window
  trial_days: P.trial_days, // the free 4-week Flagship trial
  lock_return_hours: P.lock_return_hours, // the armed lock's post-trial return

  // Journey-only values (the purchase system owns no row for these).
  trial_retest_day: 42, // Day 42 retest — the trial's closing pitch, journey copy only

  // The one record shape for a price lock (review §2): a lock is a promise
  // the system must honor across later price changes and be able to count.
  lock_source_window: "hero_account_creation",
} as const;

export type FlowConfig = typeof FLOW_CONFIG;
