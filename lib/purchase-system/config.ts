// Purchase-system config — every price, duration, and switch the resolver,
// guarantee, referral, and promo machinery uses. No number lives in engine
// code or page copy; change it here, as data. Prices are the DECIDED figures
// from the ledger (see purchase-system-plan-2026-12-10.md).

export const PURCHASE_CONFIG = {
  // ——— Prices (decided) ———
  package_list_price: 1200, // Flagship package, list
  program_only_list_price: 900, // Flagship program only, list
  window_package_price: 763, // first-week window price, package (decided)
  completer_package_price: 763, // earned by finishing Starter (decided)
  completer_program_only_price: 463, // earned by finishing Starter (decided)
  promo_package_price: 999, // quarterly promo, package only in v1 (adopted)

  // ——— Program-only in the window (plan item 10 sub-item — DECIDED
  // 2026-12-11, Gavin, agreeing with the joint Grim/Alex/Stan
  // recommendation) ———
  // The first-week window discounts program-only to $463, the same
  // first-week deal the package carries ($763): in the first week both
  // versions carry the same deal. After the week, the only way back to
  // $463 is earning it by finishing Starter — and the finisher's $463
  // never expires, while the window's does. Program-only stays an
  // unadvertised product; the Flagship + premium pair is the hero offer.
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

  // ——— Promo price protection (adopted 2026-12-10, winback design §A5) ———
  // A list-price package buyer within this many days BEFORE a promo window
  // opens receives (list − promo) as membership credit, automatically.
  price_protection_days: 30,
} as const;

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

export type PurchaseConfig = typeof PURCHASE_CONFIG;
