// First-touch source persistence (website-additions spec §2,
// 2026-12-18). The general rule: the FIRST source that ever brought a
// visitor — blog post id and/or UTM set — is captured once, stored
// client-side, and sent with their guide signup, instead of only the
// signup URL's values being recorded (the analytics build's
// last-touch-at-signup behaviour). First touch is write-once: a later
// visit from a different source never overwrites it.
//
// One store, shared seam: the §1 partner tag is not a second store.
// A partner arrival IS a first touch whose utm_source is "partner";
// the partner tag is the utm_campaign of that touch, derived by
// partnerTag() below. §1's click/credit slice reads it from here
// rather than adding its own storage key.
//
// Consent posture (the codebase's existing pattern): the tracking
// stack is opt-out — _document.js loads the trackers unless the
// tracking_consent cookie says "denied", and CookieConsent applies
// opt-outs for denied visitors on every visit. Attribution storage
// follows the same rule: it persists unless consent is "denied".
// A denial stops everything — capture writes nothing, a previously
// stored touch is removed at the next capture, and reads return
// null so a stored touch is never submitted after a denial.
//
// Retention: DEFAULT-PENDING-GAVIN (spec §2 item A) — the store
// expires after FIRST_TOUCH_CONFIG.retentionDays, default pending
// 90 days, matching the §1 partner tag window (one window, one
// mechanism). The alternative (a longer first-touch window with the
// partner tag still at 90) is Gavin's call; this value is config,
// not a constant buried in logic.

export const FIRST_TOUCH_CONFIG = {
  // DEFAULT-PENDING-GAVIN (spec item A): 90 days, matching §1.
  retentionDays: 90,
  storageKey: "ifl_first_touch",
};

export interface FirstTouch {
  postId: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  capturedAt: number; // epoch ms, set at first capture
}

function readConsent(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|; )tracking_consent=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function consentDenied(): boolean {
  return readConsent() === "denied";
}

// Mirror the server's normalizers (pages/api/guide-signup.ts) so the
// stored set is already in the shape the lead record validates:
// UTM values are free text capped at 100 chars; post id capped at 80.
// The server re-validates regardless — a bogus post id stores as
// NULL there (spec §2 requirement 5).
function cleanUtm(raw: string | null): string | null {
  if (raw === null) return null;
  const v = raw.trim().slice(0, 100);
  return v === "" ? null : v;
}

function cleanPostId(raw: string | null): string | null {
  if (raw === null) return null;
  const v = raw.trim().slice(0, 80);
  return v === "" ? null : v;
}

function removeStored(): void {
  try {
    window.localStorage.removeItem(FIRST_TOUCH_CONFIG.storageKey);
  } catch {
    // storage unavailable (private mode, blocked): nothing to remove
  }
}

function readStored(): FirstTouch | null {
  if (typeof window === "undefined") return null;
  if (consentDenied()) return null;
  try {
    const raw = window.localStorage.getItem(FIRST_TOUCH_CONFIG.storageKey);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<FirstTouch>;
    if (typeof saved.capturedAt !== "number") return null;
    const ageMs = Date.now() - saved.capturedAt;
    if (ageMs < 0 || ageMs > FIRST_TOUCH_CONFIG.retentionDays * 86400000) {
      removeStored();
      return null;
    }
    return {
      postId: saved.postId ?? null,
      utmSource: saved.utmSource ?? null,
      utmMedium: saved.utmMedium ?? null,
      utmCampaign: saved.utmCampaign ?? null,
      capturedAt: saved.capturedAt,
    };
  } catch {
    return null;
  }
}

// Derive the source candidate from the page being landed on: the
// ?from=<post-id> param (stamped on guide links by the blog post
// view), the post id of a /blog/<id> page itself, and the UTM set.
// Only source identifiers are ever read — no browsing history, no
// page-by-page trail (spec §2, Must NOT do).
function candidateFromLocation(): Omit<FirstTouch, "capturedAt"> | null {
  const params = new URLSearchParams(window.location.search);
  let postId = cleanPostId(params.get("from"));
  if (!postId) {
    const blogMatch = window.location.pathname.match(/^\/blog\/([^/]+)\/?$/);
    // /blog/start-here is the hub page, not a post; the server would
    // store it as NULL anyway, but don't claim it as a touch.
    if (blogMatch && blogMatch[1] !== "start-here") {
      postId = cleanPostId(decodeURIComponent(blogMatch[1]));
    }
  }
  const candidate = {
    postId,
    utmSource: cleanUtm(params.get("utm_source")),
    utmMedium: cleanUtm(params.get("utm_medium")),
    utmCampaign: cleanUtm(params.get("utm_campaign")),
  };
  const hasSource =
    candidate.postId !== null ||
    candidate.utmSource !== null ||
    candidate.utmMedium !== null ||
    candidate.utmCampaign !== null;
  return hasSource ? candidate : null;
}

// Capture on landing (called from _app on first load and on every
// route change). Write-once: an unexpired stored touch ends the
// call, so the first sourced visit is the one that sticks. A clean
// visit (no source in the URL, not a post page) stores nothing and
// leaves the slot open for a later sourced first touch.
export function captureFirstTouch(): void {
  if (typeof window === "undefined") return;
  if (consentDenied()) {
    removeStored();
    return;
  }
  if (readStored()) return;
  const candidate = candidateFromLocation();
  if (!candidate) return;
  try {
    const touch: FirstTouch = { ...candidate, capturedAt: Date.now() };
    window.localStorage.setItem(
      FIRST_TOUCH_CONFIG.storageKey,
      JSON.stringify(touch)
    );
  } catch {
    // storage unavailable: signup-URL attribution still works
  }
}

// The stored first touch, or null when none is stored, it expired,
// or consent is denied.
export function getFirstTouch(): FirstTouch | null {
  return readStored();
}

// §1 seam: the partner tag carried by the first touch, if the first
// touch was a partner arrival. §1's credit rule (first partner tag
// wins, 90 days) is this store's write-once + retention, read here.
export function partnerTag(touch: FirstTouch | null): string | null {
  if (!touch || touch.utmSource !== "partner") return null;
  return touch.utmCampaign;
}

// The first-touch fields for a guide-signup payload, in the wire
// shape pages/api/guide-signup.ts validates (first_touch_* names the
// dedicated lead fields the spec requires — separate from the
// signup-URL attribution fields, which keep carrying the signup
// URL's own values). Stored first touch wins; with none stored, the
// signup URL's own values stand as the first touch too (spec §2
// requirement 4: first visit and signup on the same trip).
export function firstTouchPayload(signupAttribution: {
  postId?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
}): Record<string, string> {
  const touch = getFirstTouch();
  const pick = (
    stored: string | null | undefined,
    signup: string | undefined
  ): string | undefined => {
    const v = stored ?? (signup || undefined);
    return v === null ? undefined : v;
  };
  const payload: Record<string, string> = {};
  const postId = pick(touch?.postId, signupAttribution.postId);
  const utmSource = pick(touch?.utmSource, signupAttribution.utm_source);
  const utmMedium = pick(touch?.utmMedium, signupAttribution.utm_medium);
  const utmCampaign = pick(touch?.utmCampaign, signupAttribution.utm_campaign);
  if (postId) payload.first_touch_post_id = postId;
  if (utmSource) payload.first_touch_utm_source = utmSource;
  if (utmMedium) payload.first_touch_utm_medium = utmMedium;
  if (utmCampaign) payload.first_touch_utm_campaign = utmCampaign;
  if (touch) {
    payload.first_touch_at = new Date(touch.capturedAt).toISOString();
  }
  return payload;
}
