import { useEffect } from "react";
import { useRouter } from "next/router";
import { TRACKED_PAGES } from "../lib/programs";
import { START_ANGLE_TAGS } from "../lib/angleTags";

// Independent for Life — first-party funnel tracker (Phase 5).
// Mounted once in components/shared/Layout next to the guide popup.
// Sends a tiny view beacon to /api/track for the funnel pages, plus a
// "checkout_success" event when a buyer lands back on /self-study or
// /monthly with ?checkout=success. No cookies, no identifiers.
// Measurement (2026-12-03): the /start view — the visitors
// denominator — carries its attribution (from/utm_source) and the
// /start angle/headline tags so visitors break down by source/angle
// the same way opt-ins and downloads do. Renders nothing.

let lastSentUrl = "";

export default function FunnelTracker() {
  const router = useRouter();

  useEffect(() => {
    const url = router.asPath;
    if (url === lastSentUrl) return;
    lastSentUrl = url;

    const [path, query] = url.split("?");
    if (!TRACKED_PAGES.includes(path)) return;

    const send = (page: string, event?: string) => {
      try {
        const params = new URLSearchParams(query ?? "");
        const tags =
          page === "/start" && !event
            ? {
                postId: params.get("from") || undefined,
                utm_source: params.get("utm_source") || undefined,
                angle_tag: START_ANGLE_TAGS.angle_tag,
                headline_variant_id: START_ANGLE_TAGS.headline_variant_id,
              }
            : {};
        fetch("/api/track", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            event ? { page, event, ...tags } : { page, ...tags }
          ),
          keepalive: true,
        }).catch(() => {
          // Tracking must never surface an error to the visitor.
        });
      } catch {
        // Same: silent by design.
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

  return null;
}
