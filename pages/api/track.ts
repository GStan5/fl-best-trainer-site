import { NextApiRequest, NextApiResponse } from "next";
import { TRACKED_PAGES } from "../../lib/programs";
import {
  normalizeMeasurementEvent,
  normalizeDownloadSurface,
  deriveMeasurementSource,
} from "../../lib/measurement";
import {
  normalizeHeadlineVariant,
  normalizeAngleTag,
  deriveCoreFourCell,
} from "../../lib/angleTags";
import { getPostById } from "../../utils/markdown";

// Independent for Life — first-party funnel tracking beacon (Phase 5).
// Receives page-view + checkout-success events from
// components/FunnelTracker.tsx and guide-download clicks from the
// /start success card and the guide popup, into the additive `events`
// table. No cookies, no identifiers, no PII.
// Measurement tags (2026-12-03, lib/measurement.ts): event, surface,
// angle, and headline are allowlist-validated; source and Core Four
// cell are derived server-side from attribution. Unknown attribution
// stores null — never a faked source or cell, and an unknown event is
// a no-op rather than a faked page view.
// Fire-and-forget semantics: ALWAYS 200 { ok: true }; DB errors are
// logged and swallowed so tracking can never break a page.

// Tiny in-memory rate limit: 60 requests/min/IP per instance.
const hits = new Map<string, { count: number; windowStart: number }>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || now - entry.windowStart > 60_000) {
    hits.set(ip, { count: 1, windowStart: now });
    return false;
  }
  entry.count += 1;
  return entry.count > 60;
}

function normalizePostId(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 80) return null;
  return getPostById(raw) ? raw : null;
}

function normalizeUtmSource(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().slice(0, 100);
  return v === "" ? null : v;
}

interface EventTags {
  source: string | null;
  angleTag: string | null;
  headlineVariant: string | null;
  coreFourCell: string | null;
  postId: string | null;
  utmSource: string | null;
  surface: string | null;
}

async function recordEvent(
  page: string | null,
  event: string,
  tags: EventTags
): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  try {
    const { getSql, ensureProgramTables } = await import(
      "../../lib/programAdmin"
    );
    const sql = await getSql();
    if (!sql) return;
    await ensureProgramTables(sql);
    await sql`
      INSERT INTO events (page, event, source, angle_tag, headline_variant, core_four_cell, post_id, utm_source, surface)
      VALUES (${page}, ${event}, ${tags.source}, ${tags.angleTag}, ${tags.headlineVariant}, ${tags.coreFourCell}, ${tags.postId}, ${tags.utmSource}, ${tags.surface})
    `;
  } catch (err) {
    console.error("[track] event insert failed (ignored):", err);
  }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const forwarded = req.headers["x-forwarded-for"];
  const ip =
    (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim() ||
    req.socket.remoteAddress ||
    "unknown";

  if (rateLimited(ip)) {
    return res.status(200).json({ ok: true });
  }

  // Allowlist only: an unknown/missing event stores nothing (it must
  // not inflate the visitors denominator as a faked view). A bare
  // { page } beacon from older clients still counts as a view.
  const event =
    req.body?.event === undefined
      ? "view"
      : normalizeMeasurementEvent(req.body?.event);
  if (!event) {
    return res.status(200).json({ ok: true });
  }

  const rawPage = typeof req.body?.page === "string" ? req.body.page : "";
  const surface =
    event === "guide_download"
      ? normalizeDownloadSurface(req.body?.surface)
      : null;

  // Page rules: views/checkout only on allowlisted funnel pages. A
  // guide download counts from its allowlisted surface; the page is
  // stored only when allowlisted (the popup can sit on any page —
  // elsewhere page is null, unknown, never invented).
  let page: string | null = null;
  if (event === "guide_download") {
    if (!surface) return res.status(200).json({ ok: true });
    page = TRACKED_PAGES.includes(rawPage) ? rawPage : null;
  } else {
    if (!TRACKED_PAGES.includes(rawPage)) {
      return res.status(200).json({ ok: true });
    }
    page = rawPage;
  }

  const postId = normalizePostId(req.body?.postId);
  const utmSource = normalizeUtmSource(req.body?.utm_source);
  const tags: EventTags = {
    source: deriveMeasurementSource({ postId, utm_source: utmSource }),
    angleTag: normalizeAngleTag(req.body?.angle_tag),
    headlineVariant: normalizeHeadlineVariant(
      req.body?.headline_variant_id ?? req.body?.headline_variant
    ),
    coreFourCell: deriveCoreFourCell({ postId, utm_source: utmSource }),
    postId,
    utmSource,
    surface,
  };

  await recordEvent(page, event, tags);

  return res.status(200).json({ ok: true });
}
