// Preview demo driver data for /purchase-preview — scripted people so Gavin
// can walk the whole purchase system in one sitting: doors, direct buy,
// checkout enforcement, the guarantee, referrals, and the promo admin
// surface. "now" is simulated; the page's clock buttons advance it, which
// is what lets one sitting show a 7-day window, a 48-hour return, a Day-42
// retest, and a January promo week. Mock state only — no database, no real
// email, no real payments.

export const PS_DEMO_NOW = new Date("2026-12-10T15:00:00Z").getTime();
export const PS_DEMO_EMAIL = "visitor@example.com";
export const PS_MEMBER_EMAIL = "member@example.com";
export const PS_FRIEND_EMAIL = "friend@example.com";
