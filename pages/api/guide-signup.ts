import { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";
import {
  ensureNewsletterTables,
  upsertSubscriber,
  sendMarketingEmail,
  normalizeEmail,
  type SqlTag,
} from "../../lib/newsletter";
import { ensureEmailTrackingTables } from "../../lib/email-tracking/schema";
import { recordConsent } from "../../lib/email-tracking/store";
import { NEWSLETTER_SEND_GATE_ON } from "../../lib/ladder";
import { getPostById } from "../../utils/markdown";
import { mailerConfigured } from "../../lib/mailer";

// NOTE: lib/database is imported lazily inside saveLead, not at the top
// level. The shared module throws at import time when DATABASE_URL is
// unset (pre-existing repo behavior), and this route must still return
// success with no DB env so the on-page download chain never breaks.

// Independent for Life — free 7-day guide signup (Phase 1).
// New route; does not touch any existing API. The DB table is created
// additively (CREATE TABLE IF NOT EXISTS) and no existing table is read
// or modified. If DATABASE_URL or Gmail env is missing, we log and still
// return success: the on-page download is the chain that must never break.

const GUIDE_PDF_URL =
  "https://www.flbesttrainer.com/downloads/independent-for-life-guide.pdf";

// Signup sources (Phase 2: flagship waitlist joins through this same
// route; waitlist members also receive the free guide. Phase 5: the
// niche founding lists join as "niche-<slug>" sources, one per plan in
// lib/nichePrograms.ts — the per-plan slug is what the admin hub reads
// as member pull). Anything off the allowlist / niche pattern falls
// back to "guide" rather than being rejected.
const ALLOWED_SOURCES = ["guide", "starter", "flagship", "plans"];
const NICHE_SOURCE_RE = /^niche-[a-z0-9-]+$/;

function normalizeSource(raw: unknown): string {
  if (typeof raw === "string") {
    if (ALLOWED_SOURCES.includes(raw)) return raw;
    if (raw.length <= 60 && NICHE_SOURCE_RE.test(raw)) return raw;
  }
  return "guide";
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Attribution for the analytics build (2026-11-24): which post sent
// the reader, and which channel (UTM) they arrived with. postId must
// be a real blog post id — a made-up ?from= value stores as null, so
// junk never pollutes the per-post numbers. UTM values are free text
// (they come from ad platforms), capped at 100 chars.
function normalizePostId(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 80) return null;
  return getPostById(raw) ? raw : null;
}

function normalizeUtm(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().slice(0, 100);
  return v === "" ? null : v;
}

// First touch (website-additions spec §2): the source of the
// visitor's FIRST arrival, captured client-side (utils/firstTouch.ts)
// and sent as first_touch_* fields, separate from the signup-URL
// attribution above. Validated with the same normalizers — a bogus
// first-touch post id becomes null here, never stored junk.
function normalizeFirstTouchAt(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = Date.parse(raw);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString();
}

type FirstTouchAttribution = {
  postId: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  capturedAt: string | null;
};

async function saveLead(
  firstName: string,
  email: string,
  source: string,
  attribution?: {
    postId?: string | null;
    utmSource?: string | null;
    utmMedium?: string | null;
    utmCampaign?: string | null;
  },
  firstTouch?: FirstTouchAttribution
): Promise<void> {
  // SCHEMA NOTE (spec §2 build, 2026-12-18): the validated first-touch
  // set arrives here in full, but the leads table has no first-touch
  // columns yet, and this build makes NO database changes. Persisting
  // it needs one additive migration, in this file's existing
  // ADD COLUMN IF NOT EXISTS shape:
  //   first_touch_post_id text, first_touch_utm_source text,
  //   first_touch_utm_medium text, first_touch_utm_campaign text,
  //   first_touch_at timestamptz
  // When those columns land (Gavin-gated, DB safety rules), the
  // INSERT below gains them in one line — saveLead already receives
  // the complete normalized set. Until then the set is logged (no
  // email, source identifiers only) so the seam stays observable,
  // and the signup-URL attribution on the record is untouched.
  if (
    firstTouch &&
    (firstTouch.postId ||
      firstTouch.utmSource ||
      firstTouch.utmMedium ||
      firstTouch.utmCampaign)
  ) {
    console.log(
      "[guide-signup] first touch received (validated; persistence pending first-touch columns):",
      JSON.stringify(firstTouch)
    );
  }
  if (!process.env.DATABASE_URL) {
    console.log(
      "[guide-signup] DATABASE_URL not set — skipping lead save for",
      email
    );
    return;
  }
  try {
    const { default: sql } = await import("../../lib/database");
    await sql`
      CREATE TABLE IF NOT EXISTS leads (
        id serial primary key,
        first_name text,
        email text,
        source text,
        created_at timestamptz default now()
      )
    `;
    // Attribution columns (analytics, 2026-11-24): ADD COLUMN IF
    // NOT EXISTS so the live table (created before these existed)
    // gains them on the next signup — same safe additive shape as
    // the newsletter tables.
    await sql`ALTER TABLE leads ADD COLUMN IF NOT EXISTS post_id text`;
    await sql`ALTER TABLE leads ADD COLUMN IF NOT EXISTS utm_source text`;
    await sql`ALTER TABLE leads ADD COLUMN IF NOT EXISTS utm_medium text`;
    await sql`ALTER TABLE leads ADD COLUMN IF NOT EXISTS utm_campaign text`;
    await sql`
      INSERT INTO leads (first_name, email, source, post_id, utm_source, utm_medium, utm_campaign)
      VALUES (${firstName}, ${email}, ${source}, ${attribution?.postId ?? null}, ${attribution?.utmSource ?? null}, ${attribution?.utmMedium ?? null}, ${attribution?.utmCampaign ?? null})
    `;
  } catch (err) {
    console.error("[guide-signup] Lead save failed (continuing):", err);
  }
}

async function saveSubscriber(
  firstName: string,
  email: string,
  source: string
): Promise<void> {
  // Same lazy pattern as saveLead: this route must still return success
  // with no DB env so the on-page download chain never breaks.
  if (!process.env.DATABASE_URL) return;
  try {
    const { default: sql } = (await import("../../lib/database")) as {
      default: SqlTag;
    };
    await ensureNewsletterTables(sql);
    // Only guide signups enroll in the follow-up sequence (design doc,
    // gap 2). Flagship / niche / plans signups land on the list only.
    // Send gate (Gavin 2026-11-23): while the gate is ON, NOBODY
    // enrolls — new guide signups land on the list at step 0 with no
    // sequence and no next_send_at (like the flagship lead today), so
    // nobody silently queues up for the day the gate lifts. The guide
    // email itself still sends (transactional — the PDF they asked
    // for); only the sequence enrollment is gated.
    await upsertSubscriber(sql, {
      email,
      firstName,
      source,
      enrollSequence: source === "guide" && !NEWSLETTER_SEND_GATE_ON,
    });
  } catch (err) {
    console.error("[guide-signup] Subscriber save failed (continuing):", err);
  }
}

// ET-4 (PLAN-021): the full consent record (PLAN-020 §10.2) for
// every guide-signup capture — address, source, partner ID where a
// partner carried her, first-touch UTM, the exact offer text she
// responded to, and what she was told she would receive. The
// surface may send the offer/told-receive lines it actually showed
// (body fields offer_text / told_receive, capped); the fallback for
// the guide source is the promise email 0 itself makes, in this
// file above: the guide now, three short tips over the next week,
// then one useful idea a week. Best-effort like every save here —
// a failed consent write never breaks the download chain, but it is
// logged, and §7b's gate treats an unproducible record as
// unconsented.
function normalizeShortText(raw: unknown, cap: number): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().slice(0, cap);
  return v === "" ? null : v;
}

async function saveConsentRecord(
  email: string,
  source: string,
  attribution: {
    postId?: string | null;
    utmSource?: string | null;
    utmMedium?: string | null;
    utmCampaign?: string | null;
  },
  partnerId: string | null,
  offerText: string | null,
  toldReceive: string | null
): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  try {
    const { default: sql } = (await import("../../lib/database")) as {
      default: SqlTag;
    };
    await ensureEmailTrackingTables(sql);
    await recordConsent(sql, {
      email,
      source,
      partnerId,
      postId: attribution.postId ?? null,
      utmSource: attribution.utmSource ?? null,
      utmMedium: attribution.utmMedium ?? null,
      utmCampaign: attribution.utmCampaign ?? null,
      offerText:
        offerText ??
        (source === "guide"
          ? "Your free Independent for Life 7-Day Starter Guide"
          : null),
      toldReceive:
        toldReceive ??
        (source === "guide"
          ? "The guide now; three short tips over the next week; then one useful idea a week."
          : null),
      confirmationState: "confirmed",
    });
  } catch (err) {
    console.error("[guide-signup] Consent record failed (continuing):", err);
  }
}

async function sendGuideEmail(
  firstName: string,
  email: string,
  source: string
): Promise<void> {
  // Guide email goes through the marketing sender, which picks the
  // active transport (Resend when its key is set, Gmail otherwise).
  // Gate on the shared mailer check, not the Gmail env directly —
  // a Gmail-only gate would silently skip the guide email on the
  // Resend transport.
  if (!mailerConfigured()) {
    console.log(
      "[guide-signup] No mail transport configured — skipping guide email for",
      email
    );
    return;
  }
  try {
    const pdfPath = path.join(
      process.cwd(),
      "public/downloads/independent-for-life-guide.pdf"
    );
    const attachments = fs.existsSync(pdfPath)
      ? [
          {
            filename: "Independent-for-Life-7-Day-Guide.pdf",
            path: pdfPath,
          },
        ]
      : [];

    // Guide email = email 0 of the sequence: it goes through the
    // marketing sender, so it carries the footer, the unsubscribe link,
    // and the List-Unsubscribe header like every other sequence email.
    // The DB log is best-effort — without DATABASE_URL the email still
    // sends and the download chain never breaks.
    let sql: SqlTag | null = null;
    if (process.env.DATABASE_URL) {
      try {
        const mod = (await import("../../lib/database")) as {
          default: SqlTag;
        };
        sql = mod.default;
        await ensureNewsletterTables(sql);
      } catch {
        sql = null;
      }
    }

    await sendMarketingEmail(sql, {
      to: email,
      firstName,
      subject: "Your free 7-Day Starter Guide is here",
      // Guide email = email 0, restructured per Hormozi and APPROVED
      // by Gavin 2026-11-23 ~14:32 ("guide email 0 good") — that
      // approval covered the copy as it stood then. The reply prompt
      // was removed 2026-11-24 under the zero-contact rule (Gavin
      // 2026-11-24): the email now ends with a link to the
      // start-here hub instead. Those new words are NOT approved
      // until Gavin says so from the exact renders. Headline is the
      // immediate reward; the PS restates the setup. No sign-off
      // paragraph — the template's signature block closes the letter.
      // Water-bottle line (Gavin ~14:32): "water bottles or your
      // preferred dumbbell weight". Expectation line unchanged (audit
      // M6): the sequence and the weekly are promised here, never a
      // surprise.
      bodyHtml: `
        <p>Hi {first_name},</p>
        <p>Thanks for requesting the <strong>Independent for Life 7-Day Starter Guide</strong>, it's attached to this email as a PDF.</p>
        <p>You can also download it any time here:<br/>
        <a href="${GUIDE_PDF_URL}">${GUIDE_PDF_URL}</a></p>
        <p>Start with Day 1 whenever you're ready. All you need is a sturdy chair, a clear wall, and water bottles or your preferred dumbbell weight.</p>
        <p>When you finish Day 1, here is what to read next: <a href="https://www.flbesttrainer.com/blog/start-here">start here</a>. It is every idea from the blog, grouped by what you need.</p>
        <p>Over the next week I'll send you three short tips. After that, one useful idea a week.</p>
      `,
      kind: "guide",
      campaign: "guide",
      cta: { label: "Download your guide", url: GUIDE_PDF_URL },
      headline: "Your guide is attached. Start with Day 1.",
      ps: "Start with Day 1 when you are ready. A chair, a wall, and water bottles or your preferred dumbbell weight is all you need.",
      // Audit M6: email 0 sets the expectation for the sequence and the
      // weekly. Audit S1: no review ask in email 0 — value first.
      // No hero photo — Hormozi's no-images rule (research Part B):
      // the template renders the signature headshot only.
      preheader: "Your free guide is attached. Start with Day 1.",
      showReview: false,
      source,
      attachments,
    });
  } catch (err) {
    console.error("[guide-signup] Guide email failed (continuing):", err);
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

  const firstName =
    typeof req.body?.firstName === "string" ? req.body.firstName.trim() : "";
  // One address, one spelling: emails are normalized (trim +
  // lowercase) at every entry point, so GavinStanifer@live.com and
  // gavinstanifer@live.com land on the same row. Covers the lead
  // save, the subscriber upsert, and the guide email below.
  const email =
    typeof req.body?.email === "string"
      ? normalizeEmail(req.body.email)
      : "";
  const source = normalizeSource(req.body?.source);
  // Attribution (analytics, 2026-11-24): the post that sent the
  // reader (?from= on the /start link, added by the blog post view)
  // and the UTM channel (ad URLs carry utm_source=facebook /
  // instagram / google). Validated, never trusted raw.
  const attribution = {
    postId: normalizePostId(req.body?.postId),
    utmSource: normalizeUtm(req.body?.utm_source),
    utmMedium: normalizeUtm(req.body?.utm_medium),
    utmCampaign: normalizeUtm(req.body?.utm_campaign),
  };
  // First touch (spec §2): the visitor's first-ever source, sent by
  // the form from the client-side store (utils/firstTouch.ts). Kept
  // strictly separate from the signup-URL attribution above — both
  // facts are real and neither overwrites the other.
  const firstTouch: FirstTouchAttribution = {
    postId: normalizePostId(req.body?.first_touch_post_id),
    utmSource: normalizeUtm(req.body?.first_touch_utm_source),
    utmMedium: normalizeUtm(req.body?.first_touch_utm_medium),
    utmCampaign: normalizeUtm(req.body?.first_touch_utm_campaign),
    capturedAt: normalizeFirstTouchAt(req.body?.first_touch_at),
  };

  if (!firstName || !email || !isValidEmail(email)) {
    return res
      .status(400)
      .json({ error: "Please provide your first name and a valid email." });
  }

  // ET-4: partner ID (PLAN-020 §4.0 — a partner who carried her is
  // credited on the record) and the offer lines the surface showed.
  const partnerId = normalizeShortText(req.body?.partner_id, 60);
  const offerText = normalizeShortText(req.body?.offer_text, 500);
  const toldReceive = normalizeShortText(req.body?.told_receive, 500);

  await saveLead(firstName, email, source, attribution, firstTouch);
  await saveSubscriber(firstName, email, source);
  await saveConsentRecord(
    email,
    source,
    attribution,
    partnerId,
    offerText,
    toldReceive
  );
  await sendGuideEmail(firstName, email, source);

  return res.status(200).json({
    ok: true,
    downloadUrl: "/downloads/independent-for-life-guide.pdf",
  });
}
