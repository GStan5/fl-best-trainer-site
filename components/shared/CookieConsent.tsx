import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";

const GA_MEASUREMENT_ID = "G-G1B5Z6XR42";

declare global {
  interface Window {
    fbq?: (...args: any[]) => void;
    clarity?: (...args: any[]) => void;
    ttq?: { revokeConsent?: () => void };
    __loadDeferredTrackers?: () => void;
  }
}

function readConsentCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|; )tracking_consent=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function applyOptOuts() {
  if (typeof window === "undefined") return;
  // Google Analytics official opt-out flag.
  (window as any)[`ga-disable-${GA_MEASUREMENT_ID}`] = true;
  // Meta Pixel consent API.
  if (typeof window.fbq === "function") {
    window.fbq("consent", "revoke");
  }
  // Microsoft Clarity consent API.
  if (typeof window.clarity === "function") {
    window.clarity("consent", false);
  }
  // TikTok Pixel consent API.
  if (typeof window.ttq?.revokeConsent === "function") {
    window.ttq.revokeConsent();
  }
  // Pinterest Tag has no consent API; its script is only loaded when
  // consent has not been denied (see pages/_document.js).
}

export default function CookieConsent() {
  const [visible, setVisible] = useState(false);
  const router = useRouter();
  // The banner never pops up over the Privacy Policy itself: a visitor
  // reading the policy does not need the notice on top of it. Consent
  // gating for the tracking tools applies on every page regardless.
  const suppressBanner = router.pathname === "/privacy";

  useEffect(() => {
    const choice = readConsentCookie();
    if (choice === "denied") {
      // Re-apply opt-outs on every visit for visitors who declined.
      applyOptOuts();
    }
    if (!choice && !suppressBanner) {
      setVisible(true);
    }
  }, [suppressBanner]);

  const choose = (value: "granted" | "denied") => {
    const oneYear = 60 * 60 * 24 * 365;
    document.cookie = `tracking_consent=${value}; path=/; max-age=${oneYear}; SameSite=Lax`;
    if (value === "denied") {
      applyOptOuts();
    }
    if (value === "granted") {
      // Speed pass F2 (2026-12-18): trackers load deferred (see
      // pages/_document.js); an explicit Accept loads them now rather
      // than waiting for the next interaction or idle slot. Banner
      // wording and behaviour are otherwise unchanged.
      window.__loadDeferredTrackers?.();
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:max-w-md z-50 bg-[#111111] border border-white/15 rounded-2xl shadow-2xl shadow-black/60 p-6"
      role="dialog"
      aria-live="polite"
      aria-label="Cookie notice"
    >
      <p className="text-white/70 text-sm mb-4">
        We use cookies to improve your experience and see how visitors use
        our site. See our{" "}
        <Link href="/privacy" className="text-royal-light underline">
          Privacy Policy
        </Link>{" "}
        for details.
      </p>
      <div className="flex gap-3">
        <button
          onClick={() => choose("granted")}
          className="bg-royal hover:bg-royal-light text-white text-sm font-semibold px-4 py-2 rounded-lg transition-colors"
        >
          Accept
        </button>
        <button
          onClick={() => choose("denied")}
          className="border border-white/25 hover:border-white/50 text-white text-sm font-semibold px-4 py-2 rounded-lg transition-colors"
        >
          Decline
        </button>
      </div>
    </div>
  );
}
