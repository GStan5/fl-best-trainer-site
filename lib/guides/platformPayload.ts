// S-NG3 (PLAN-006 §10.6, the Analytics Fix Plan's health fence) —
// the ONLY shape a platform-bound event may take. Condition-specific
// tokens never leave first-party: no guide slug, niche name,
// variation ID, or health signal. Platform events carry
// ad_category / item_family only (the CAPI suppression rule).

export interface PlatformEvent {
  event: string;
  ad_category: "fitness-guide";
  item_family: "free-guide";
}

const ALLOWED_EVENTS = new Set(["guide_signup", "checkout_start", "purchase", "trial_start"]);

/** Build a platform payload from a first-party event. Anything not
 *  on the allowed list, and every per-guide/per-variation field, is
 *  dropped — the payload is constructed from scratch, never filtered
 *  from the first-party record, so a new first-party field cannot
 *  leak by accident. */
export function platformPayload(firstPartyEvent: string): PlatformEvent | null {
  if (!ALLOWED_EVENTS.has(firstPartyEvent)) return null;
  return { event: firstPartyEvent, ad_category: "fitness-guide", item_family: "free-guide" };
}
