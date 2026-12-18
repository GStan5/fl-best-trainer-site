// Hero-flow config — every price and duration the merged hero flow uses
// (brief 2026-12-10 + lock-in review 2026-12-10, adopted by Gavin's tap
// 2026-12-10 10:08 EST). No number lives in page copy or engine code; change
// it here, as data. All prices are the DECIDED figures from the ledger —
// nothing here is new.

export const FLOW_CONFIG = {
  // Prices (decided; see idea-ledger / complete-online-system-plan)
  package_list_price: 1200, // Flagship package, list
  program_only_list_price: 900, // Flagship program only, list
  window_package_price: 763, // eager-buyer window price for the package
  window_program_only_price: 463, // DECIDED 2026-12-11 (Gavin): program-only carries the same first-week deal inside the window — mirrors lib/purchase-system (program_only_window_price). After the week, the window's $463 is gone; finishing Starter earns the completer price below.
  // CORRECTED 2026-12-18 (S1 build, mirroring lib/purchase-system):
  // completer is $651/$351 on the standalone Starter path — the $149
  // counts, every path totals $800/$500 (Gavin tap 2026-11-28; spec
  // §4). $763/$463 is the window/trial-lock pair, not the completer.
  completer_package_price: 651, // earned by finishing Starter — standalone path (decided)
  completer_program_only_price: 351, // earned by finishing Starter — standalone path (decided)
  membership_core_price: 97, // per 4-week cycle
  membership_top_price: 196, // per 4-week cycle
  starter_standalone_price: 149, // Starter on its own
  premium_first_month_price: 37, // first month of premium; Starter plan is FREE with it.
  // NOTE: $37 is NOT Starter's price. It is the first month of premium
  // membership (renews at membership_top_price). Copy must never present
  // $37 as the price of Starter — see starterOfferLines() in flow.ts.

  // Durations
  window_days: 7, // eager-buyer window, anchored to account creation (hero entry)
  trial_days: 28, // the adopted free 4-week Flagship trial
  trial_retest_day: 42, // Day 42 retest — the trial's closing pitch
  lock_return_hours: 48, // post-trial return of the locked price

  // The one record shape for a price lock (review §2): a lock is a promise
  // the system must honor across later price changes and be able to count.
  lock_source_window: "hero_account_creation",
} as const;

export type FlowConfig = typeof FLOW_CONFIG;
