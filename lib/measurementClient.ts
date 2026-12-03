// Client beacon for guide-download counting (2026-12-03, preview).
// Fire-and-forget: a failed beacon never blocks the download link.
// No cookies, no identifiers — surface + allowlisted tags only; the
// server derives source/cell and stores unknown attribution as null.

import type { DownloadSurface } from "./measurement";

export function trackGuideDownload(
  surface: DownloadSurface,
  tags?: {
    postId?: string;
    utm_source?: string;
    angle_tag?: string;
    headline_variant_id?: string;
  }
): void {
  try {
    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        page:
          typeof window !== "undefined" ? window.location.pathname : undefined,
        event: "guide_download",
        surface,
        postId: tags?.postId || undefined,
        utm_source: tags?.utm_source || undefined,
        angle_tag: tags?.angle_tag || undefined,
        headline_variant_id: tags?.headline_variant_id || undefined,
      }),
      keepalive: true,
    }).catch(() => {
      // Counting must never surface an error to the visitor.
    });
  } catch {
    // Same: silent by design.
  }
}
