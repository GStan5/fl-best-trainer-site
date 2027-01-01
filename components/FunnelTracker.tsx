import { useEffect } from "react";
import { useRouter } from "next/router";
import { TRACKED_PAGES } from "../lib/programs";

// Independent for Life — first-party funnel tracker (Phase 5), extended
// with the journey layer (Traffic Truth, 2027-01-01 — catalogue:
// stan/journey-event-catalogue.json).
// Mounted once in components/shared/Layout next to the guide popup.
// Sends a tiny view beacon to /api/track for the funnel pages, plus a
// "checkout_success" event when a buyer lands back on /self-study or
// /monthly with ?checkout=success. Renders nothing.
//
// Journey layer: on the same tracked pages it also records, per visit,
// the page sequence with time on each page (page_leave + dwell_ms),
// scroll-depth milestones, clicks on named doors (elements carrying
// data-journey-click), hover-intent on named doors (data-journey-hover,
// 800ms rest), and form starts/abandons (forms carrying
// data-journey-form). The visit is keyed by a pseudonymous session id
// held in sessionStorage only — no cookie, no fingerprint, no identity,
// nothing personal in any payload.

let lastSentUrl = "";

// --- journey session state (module-level; one tab, one visit) ---
let jSid: string | null = null;
let jSeq = 0;
let jPage: string | null = null;
let jPageSince = 0;
let jScrollFired = new Set<number>();
let jHoverFired = new Set<string>();
let jFormStarted: string | null = null;
let jFormSubmitted = false;

function journeySid(): string {
  if (jSid) return jSid;
  try {
    const existing = window.sessionStorage.getItem("ifl_sid");
    if (existing) {
      jSid = existing;
      return existing;
    }
    const fresh =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem("ifl_sid", fresh);
    jSid = fresh;
    return fresh;
  } catch {
    if (!jSid) jSid = `s-${Date.now().toString(36)}-ephemeral`;
    return jSid;
  }
}

function beacon(body: Record<string, unknown>) {
  try {
    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {
      // Tracking must never surface an error to the visitor.
    });
  } catch {
    // Same: silent by design.
  }
}

function jSend(page: string, event: string, extra?: Record<string, unknown>) {
  jSeq += 1;
  beacon({ page, event, sid: journeySid(), seq: jSeq, ...extra });
}

function closePage(at: number) {
  if (!jPage) return;
  const page = jPage;
  jPage = null; // closed once — pagehide + route change must not double-send
  jSend(page, "page_leave", { dwell_ms: Math.max(0, at - jPageSince) });
  if (jFormStarted && !jFormSubmitted) {
    jSend(page, "form_abandon", { detail: jFormStarted });
  }
  jFormStarted = null;
  jFormSubmitted = false;
}

export default function FunnelTracker() {
  const router = useRouter();

  useEffect(() => {
    const url = router.asPath;
    if (url === lastSentUrl) return;
    lastSentUrl = url;

    const [path, query] = url.split("?");

    const now = Date.now();
    // Close the previous tracked page (its dwell + any form abandon)
    // before anything else, so the sequence stays ordered even when
    // the next page is outside the tracked set.
    closePage(now);
    if (!TRACKED_PAGES.includes(path)) return;

    jPage = path;
    jPageSince = now;
    jScrollFired = new Set<number>();
    jHoverFired = new Set<string>();

    const send = (page: string, event?: string) => {
      if (event) {
        jSend(page, event);
      } else {
        // The plain view beacon keeps its historical shape server-side
        // (page, event='view') and gains the journey keys.
        jSeq += 1;
        beacon({ page, sid: journeySid(), seq: jSeq });
      }
    };

    send(path);

    if (
      (path === "/self-study" || path === "/monthly") &&
      query &&
      new URLSearchParams(query).get("checkout") === "success"
    ) {
      send(path, "checkout_success");
    }
  }, [router.asPath]);

  // Journey listeners — installed once; they act only while the current
  // page is a tracked page (jPage set).
  useEffect(() => {
    const onScroll = () => {
      if (!jPage) return;
      const doc = document.documentElement;
      const total = doc.scrollHeight - window.innerHeight;
      if (total <= 0) return;
      const pct = Math.min(100, Math.round((window.scrollY / total) * 100));
      for (const milestone of [25, 50, 75, 100]) {
        if (pct >= milestone && !jScrollFired.has(milestone)) {
          jScrollFired.add(milestone);
          jSend(jPage, "scroll_depth", { detail: String(milestone) });
        }
      }
    };

    const onClick = (e: MouseEvent) => {
      if (!jPage) return;
      const target = e.target as HTMLElement | null;
      const el = target?.closest?.("[data-journey-click]") as HTMLElement | null;
      const name = el?.getAttribute("data-journey-click");
      if (name) jSend(jPage, "door_click", { detail: name });
    };

    let hoverTimer: number | null = null;
    let hoverEl: HTMLElement | null = null;
    const onPointerOver = (e: PointerEvent) => {
      if (!jPage) return;
      const target = e.target as HTMLElement | null;
      const el = target?.closest?.("[data-journey-hover]") as HTMLElement | null;
      if (!el || el === hoverEl) return;
      hoverEl = el;
      if (hoverTimer) window.clearTimeout(hoverTimer);
      hoverTimer = window.setTimeout(() => {
        if (!jPage || !hoverEl) return;
        const name = hoverEl.getAttribute("data-journey-hover");
        if (name && !jHoverFired.has(name)) {
          jHoverFired.add(name);
          jSend(jPage, "door_hover", { detail: name });
        }
      }, 800);
    };

    const onFocusIn = (e: FocusEvent) => {
      if (!jPage || jFormStarted) return;
      const target = e.target as HTMLElement | null;
      const form = target?.closest?.("form[data-journey-form]") as HTMLElement | null;
      const name = form?.getAttribute("data-journey-form");
      if (name) {
        jFormStarted = name;
        jSend(jPage, "form_start", { detail: name });
      }
    };

    const onSubmit = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target?.hasAttribute?.("data-journey-form")) jFormSubmitted = true;
    };

    const onLeave = () => closePage(Date.now());

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("click", onClick, true);
    document.addEventListener("pointerover", onPointerOver, true);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("pagehide", onLeave);
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("pointerover", onPointerOver, true);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("pagehide", onLeave);
    };
  }, []);

  return null;
}
