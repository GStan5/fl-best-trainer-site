// Email-tracking store — PLAN-021 §3. The DB writers/readers behind
// core.ts's pure decisions. Every function takes the neon `sql` tag
// from its caller (the guide-signup pattern — no top-level DB
// import, so routes that degrade gracefully without a database keep
// degrading gracefully).

import {
  appendOpenPixel,
  normalizeEmail,
  withClickTracking,
  withUtm,
  type SqlTag,
} from "../newsletter";
import { EMAIL_TRACKING_CONFIG as C } from "./config";
import {
  attributePurchase,
  classifyProviderEvent,
  costPerBuyer,
  decideSuppression,
  eventMaySuppress,
  trackingWrapFor,
  validateSurveyJoin,
  type PieceClass,
  type ProviderEvent,
  type SuppressionDecision,
  type SuppressionScope,
} from "./core";

// ---------------------------------------------------------------------------
// ET-2 — the send-log writer, fail-loud behind its flag
// ---------------------------------------------------------------------------

export function sendlogFailLoud(): boolean {
  return process.env[C.sendlog_fail_loud_env] === "1";
}

export interface SendLogEntry {
  email: string;
  kind: string;
  subject: string;
  status: string;
  channel?: string;
  pieceId?: string | null;
  providerMessageId?: string | null;
  variationId?: string | null;
  slotId?: string | null;
  assignment?: string | null;
  testSnapshotRef?: string | null;
}

// Writes one complete send row. With EMAIL_SENDLOG_FAIL_LOUD=1 a
// failed write throws (the caller sees the alarm); without it, the
// failure is logged and swallowed — today's behaviour, kept as the
// degradation path so a writer defect can never stop a send.
export async function recordSend(
  sql: SqlTag | null,
  entry: SendLogEntry
): Promise<void> {
  if (!sql) return;
  try {
    await sql`
      INSERT INTO email_sends
        (email, kind, subject, status, channel, piece_id,
         provider_message_id, variation_id, slot_id, assignment,
         test_snapshot_ref)
      VALUES
        (${normalizeEmail(entry.email)}, ${entry.kind}, ${entry.subject},
         ${entry.status}, ${entry.channel ?? "email"},
         ${entry.pieceId ?? null}, ${entry.providerMessageId ?? null},
         ${entry.variationId ?? null}, ${entry.slotId ?? null},
         ${entry.assignment ?? null}, ${entry.testSnapshotRef ?? null})
    `;
  } catch (err) {
    if (sendlogFailLoud()) throw err;
    // Degradation path: a database where the ET-2 columns have not
    // landed yet still gets the legacy-shaped row.
    try {
      await sql`
        INSERT INTO email_sends (email, kind, subject, status, channel)
        VALUES (${normalizeEmail(entry.email)}, ${entry.kind}, ${entry.subject}, ${entry.status}, ${entry.channel ?? "email"})
      `;
    } catch {
      console.error("[email-tracking] email_sends log failed (continuing):", err);
    }
  }
}

// ---------------------------------------------------------------------------
// ET-1 — provider event intake (called by the webhook route AFTER the
// signature has been verified — an unverified payload never reaches
// this function)
// ---------------------------------------------------------------------------

export async function recordProviderEvent(
  sql: SqlTag,
  event: ProviderEvent
): Promise<{ state: "joined" | "quarantined"; suppressed: boolean }> {
  const sends = (await sql`
    SELECT id FROM email_sends
    WHERE provider_message_id = ${event.providerMessageId}
    LIMIT 1
  `) as Array<{ id: number }>;
  const sendId = sends.length > 0 ? sends[0].id : null;
  const state = classifyProviderEvent(event, sendId !== null);
  // Idempotent on (message ID + event type): a redelivery inserts
  // nothing and changes nothing.
  await sql`
    INSERT INTO email_provider_events
      (provider_message_id, event_type, occurred_at, send_id, state)
    VALUES
      (${event.providerMessageId}, ${event.eventType},
       ${event.occurredAt}, ${sendId}, ${state})
    ON CONFLICT (provider_message_id, event_type) DO NOTHING
  `;
  let suppressed = false;
  if (eventMaySuppress(event, state) && sendId !== null) {
    const sendRows = (await sql`
      SELECT email FROM email_sends WHERE id = ${sendId} LIMIT 1
    `) as Array<{ email: string }>;
    if (sendRows.length > 0) {
      await suppressAddress(sql, sendRows[0].email, "all_sends", "provider-complaint");
      suppressed = true;
    }
  }
  return { state, suppressed };
}

// Reconciliation counts for one read: provider totals are passed in
// by the caller (from the provider's own reporting); joined and
// quarantined counts are ours.
export async function providerEventCounts(
  sql: SqlTag
): Promise<{ joined: Record<string, number>; quarantined: Record<string, number> }> {
  const rows = (await sql`
    SELECT event_type, state, COUNT(*)::int AS n
    FROM email_provider_events
    GROUP BY event_type, state
  `) as Array<{ event_type: string; state: string; n: number }>;
  const joined: Record<string, number> = {};
  const quarantined: Record<string, number> = {};
  for (const r of rows) {
    if (r.state === "joined") joined[r.event_type] = r.n;
    else quarantined[r.event_type] = r.n;
  }
  return { joined, quarantined };
}

// ---------------------------------------------------------------------------
// ET-9 — the suppression registry
// ---------------------------------------------------------------------------

export async function suppressAddress(
  sql: SqlTag,
  email: string,
  scope: SuppressionScope,
  source: string
): Promise<void> {
  await sql`
    INSERT INTO suppression_registry (email, scope, source, active)
    VALUES (${normalizeEmail(email)}, ${scope}, ${source}, true)
    ON CONFLICT (email, scope)
    DO UPDATE SET active = true, source = EXCLUDED.source
  `;
}

export async function checkSuppression(
  sql: SqlTag | null,
  email: string,
  pieceClass: "marketing" | "transactional" | "safety"
): Promise<SuppressionDecision> {
  if (!sql) {
    return decideSuppression({
      pieceClass,
      activeScopes: [],
      registryReachable: false,
    });
  }
  try {
    const rows = (await sql`
      SELECT scope FROM suppression_registry
      WHERE email = ${normalizeEmail(email)} AND active = true
    `) as Array<{ scope: SuppressionScope }>;
    return decideSuppression({
      pieceClass,
      activeScopes: rows.map((r) => r.scope),
      registryReachable: true,
    });
  } catch {
    return decideSuppression({
      pieceClass,
      activeScopes: [],
      registryReachable: false,
    });
  }
}

// ET-9's cold half, our side only: pre-clean a send file against the
// registry BEFORE upload. A suppressed address never leaves our
// store — there is no suppression export in any form, and no
// fallback path around this function.
export async function preCleanSendFile(
  sql: SqlTag,
  recipients: string[]
): Promise<{ allowed: string[]; removed: string[] }> {
  const allowed: string[] = [];
  const removed: string[] = [];
  for (const r of recipients) {
    const decision = await checkSuppression(sql, r, "marketing");
    (decision.allowed ? allowed : removed).push(r);
  }
  return { allowed, removed };
}

// ---------------------------------------------------------------------------
// ET-4 — consent + attribution records
// ---------------------------------------------------------------------------

export interface ConsentRecord {
  email: string;
  source?: string | null;
  pieceId?: string | null;
  partnerId?: string | null;
  postId?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  offerText?: string | null;
  toldReceive?: string | null;
  confirmationState?: string; // 'confirmed' | 'platform-sourced, unconfirmed' | …
}

export async function recordConsent(
  sql: SqlTag,
  rec: ConsentRecord
): Promise<void> {
  await sql`
    INSERT INTO consent_records
      (email, source, piece_id, partner_id, post_id, utm_source,
       utm_medium, utm_campaign, offer_text, told_receive,
       confirmation_state)
    VALUES
      (${normalizeEmail(rec.email)}, ${rec.source ?? null},
       ${rec.pieceId ?? null}, ${rec.partnerId ?? null},
       ${rec.postId ?? null}, ${rec.utmSource ?? null},
       ${rec.utmMedium ?? null}, ${rec.utmCampaign ?? null},
       ${rec.offerText ?? null}, ${rec.toldReceive ?? null},
       ${rec.confirmationState ?? "confirmed"})
  `;
}

// The consent record must be producible per address (§7b): this is
// the read the readiness gate samples.
export async function consentRecordFor(sql: SqlTag, email: string) {
  return sql`
    SELECT * FROM consent_records
    WHERE email = ${normalizeEmail(email)}
    ORDER BY captured_at DESC
  `;
}

export async function recordEddmRoute(
  sql: SqlTag,
  route: {
    routeId: string;
    dropDate: string | null;
    pieceCount: number | null;
    printPostageCostCents: number | null;
  }
): Promise<void> {
  await sql`
    INSERT INTO eddm_route_records
      (route_id, drop_date, piece_count, print_postage_cost_cents)
    VALUES
      (${route.routeId}, ${route.dropDate}, ${route.pieceCount},
       ${route.printPostageCostCents})
  `;
}

// A Meta lead-ad record joins to first-party attribution as a
// consent record in the platform-sourced, unconfirmed state
// (PLAN-021 §2 T2) — the address is real, the consent is the
// platform's until she confirms on our surface.
export async function recordMetaLead(
  sql: SqlTag,
  lead: { email: string; metaLeadId: string; pieceId?: string | null }
): Promise<void> {
  await recordConsent(sql, {
    email: lead.email,
    source: "meta-lead-ad",
    pieceId: lead.pieceId ?? null,
    confirmationState: "platform-sourced, unconfirmed",
    offerText: `meta-lead:${lead.metaLeadId}`,
  });
}

// ---------------------------------------------------------------------------
// ET-5b — purchase attribution
// ---------------------------------------------------------------------------

export async function recordPurchaseAttribution(
  sql: SqlTag,
  purchase: { ref: string; product: string; email: string; purchasedAt: string }
): Promise<{ attributed: boolean }> {
  const since = new Date(
    Date.parse(purchase.purchasedAt) -
      C.attribution_window_days * 24 * 60 * 60 * 1000
  ).toISOString();
  const candidates = (await sql`
    SELECT id, piece_id, email, sent_at FROM email_sends
    WHERE lower(email) = ${normalizeEmail(purchase.email)}
      AND sent_at <= ${purchase.purchasedAt}
      AND sent_at >= ${since}
    ORDER BY sent_at DESC
  `) as Array<{ id: number; piece_id: string | null; email: string; sent_at: string }>;
  const match = attributePurchase({
    purchaseEmail: purchase.email,
    purchasedAt: purchase.purchasedAt,
    candidates: candidates.map((c) => ({
      sendId: c.id,
      pieceId: c.piece_id,
      email: c.email,
      sentAt: new Date(c.sent_at).toISOString(),
    })),
  });
  await sql`
    INSERT INTO purchase_attributions
      (purchase_ref, product, email, send_id, piece_id, attributed, reason)
    VALUES
      (${purchase.ref}, ${purchase.product}, ${normalizeEmail(purchase.email)},
       ${match?.sendId ?? null}, ${match?.pieceId ?? null},
       ${match !== null},
       ${match ? "window + identity key (PLAN-002)" : "no send inside the attribution window — recorded unattributed, never force-matched"})
    ON CONFLICT (purchase_ref) DO NOTHING
  `;
  return { attributed: match !== null };
}

// ET-10's buyer counts read off ET-5b's join — one join, two readers.
export async function attributedBuyersByChannel(
  sql: SqlTag
): Promise<Record<string, number>> {
  const rows = (await sql`
    SELECT COALESCE(es.channel, 'email') AS channel, COUNT(*)::int AS n
    FROM purchase_attributions pa
    JOIN email_sends es ON es.id = pa.send_id
    WHERE pa.attributed = true
    GROUP BY es.channel
  `) as Array<{ channel: string; n: number }>;
  const out: Record<string, number> = {};
  for (const r of rows) out[r.channel] = r.n;
  return out;
}

// ET-10 — the monthly cost-per-buyer read. Spend comes from
// ad_spend (entered the day it is incurred, per the plan's spend
// discipline — including platform/subscription costs as their own
// category); buyers come from ET-5b's join for the same period.
// A channel with spend and no attributed buyers reads null —
// not measured, never a zero dressed as a fact. First-party half
// only until AG-1 lands the Google-side reads.
export async function monthlyCostPerBuyerRead(
  sql: SqlTag,
  period: string // 'YYYY-MM', ad_spend's period shape
) {
  const spendRows = (await sql`
    SELECT channel, spend_cents FROM ad_spend WHERE period = ${period}
  `) as Array<{ channel: string; spend_cents: number }>;
  const buyerRows = (await sql`
    SELECT COALESCE(es.channel, 'email') AS channel, COUNT(*)::int AS n
    FROM purchase_attributions pa
    JOIN email_sends es ON es.id = pa.send_id
    WHERE pa.attributed = true
      AND to_char(pa.created_at, 'YYYY-MM') = ${period}
    GROUP BY es.channel
  `) as Array<{ channel: string; n: number }>;
  const buyersByChannel: Record<string, number> = {};
  for (const r of buyerRows) buyersByChannel[r.channel] = r.n;
  return costPerBuyer(
    spendRows.map((r) => ({ channel: r.channel, spendCents: Number(r.spend_cents) })),
    buyersByChannel
  );
}

// ---------------------------------------------------------------------------
// ET-6 / ET-7 — button outcomes + survey responses
// ---------------------------------------------------------------------------

export async function recordButtonStage(
  sql: SqlTag,
  row: { jobId: string; variantId: string; stage: string; email?: string | null }
): Promise<void> {
  await sql`
    INSERT INTO button_outcome_rows (job_id, variant_id, stage, email)
    VALUES (${row.jobId}, ${row.variantId}, ${row.stage}, ${row.email ?? null})
  `;
}

export async function recordSurveyResponse(
  sql: SqlTag,
  response: {
    instrumentId: string;
    anonymous: boolean;
    sendId?: number | null;
    batchId?: string | null;
    batchSize?: number | null;
    answers: Record<string, unknown>;
  }
): Promise<void> {
  const guard = validateSurveyJoin({
    anonymous: response.anonymous,
    sendId: response.sendId ?? null,
    batchId: response.batchId ?? null,
    batchSize: response.batchSize ?? null,
  });
  if (!guard.ok) throw new Error(guard.reason);
  await sql`
    INSERT INTO survey_responses
      (instrument_id, send_id, batch_id, batch_size, answers)
    VALUES
      (${response.instrumentId}, ${response.sendId ?? null},
       ${response.batchId ?? null}, ${response.batchSize ?? null},
       ${JSON.stringify(response.answers)}::jsonb)
  `;
}

// ---------------------------------------------------------------------------
// ET-3 — class-lane piece dispatch (the inheritance seam)
// ---------------------------------------------------------------------------

export interface ClassLanePiece {
  pieceId: string;
  pieceClass: PieceClass;
  to: string;
  subject: string;
  html: string;
  campaign: string;
}

// Sends one class-lane piece through the piece-class rule: a piece
// designated marketing inherits the newsletter path's wrapping by
// construction (UTM + per-link redirect + open pixel + send log); a
// factual/transactional or safety piece inherits the send log ONLY.
// Suppression is checked first, with the piece's own class — a
// marketing piece to a suppressed address is refused here, and a
// safety message is never refused by a marketing suppression.
// The transport is injected so the conformance fixtures in
// store.test.ts prove the records without sending anything.
export async function dispatchClassLanePiece(
  sql: SqlTag | null,
  piece: ClassLanePiece,
  transport: (opts: { to: string; subject: string; html: string }) => Promise<void>
): Promise<{ sent: boolean; reason: string }> {
  const decision = await checkSuppression(sql, piece.to, piece.pieceClass);
  if (!decision.allowed) return { sent: false, reason: decision.reason };
  const wrap = trackingWrapFor(piece.pieceClass);
  let html = piece.html;
  if (wrap.perLinkRedirect) {
    html = withClickTracking(withUtm(html, piece.campaign), piece.to, piece.campaign);
  }
  if (wrap.pixel) {
    html = appendOpenPixel(html, piece.to, piece.campaign);
  }
  await transport({ to: piece.to, subject: piece.subject, html });
  await recordSend(sql, {
    email: piece.to,
    kind: piece.pieceId,
    subject: piece.subject,
    status: "sent",
    pieceId: piece.pieceId,
  });
  return { sent: true, reason: "sent" };
}

// ---------------------------------------------------------------------------
// ET-5 — the chain read: send → click → signup, on the records
// ---------------------------------------------------------------------------

// Returns which links of the chain exist for one address + campaign.
// A missing link is reported by name — the gap is the finding
// (Measurement Standard §8.1), never smoothed over.
export async function chainRead(
  sql: SqlTag,
  email: string,
  campaign: string
): Promise<{ sendRow: boolean; click: boolean; signup: boolean; missing: string[] }> {
  const addr = normalizeEmail(email);
  const sends = (await sql`
    SELECT id FROM email_sends WHERE email = ${addr} LIMIT 1
  `) as Array<{ id: number }>;
  const clicks = (await sql`
    SELECT id FROM email_events
    WHERE email = ${addr} AND campaign_id = ${campaign} AND event_type = 'click'
    LIMIT 1
  `) as Array<{ id: number }>;
  const signups = (await sql`
    SELECT id FROM consent_records
    WHERE email = ${addr} AND utm_campaign = ${campaign}
    LIMIT 1
  `) as Array<{ id: number }>;
  const result = {
    sendRow: sends.length > 0,
    click: clicks.length > 0,
    signup: signups.length > 0,
    missing: [] as string[],
  };
  if (!result.sendRow) result.missing.push("send row");
  if (!result.click) result.missing.push("click event");
  if (!result.signup) result.missing.push("attributed signup");
  return result;
}

// ---------------------------------------------------------------------------
// ET-11b — cold-lane firing record import
// ---------------------------------------------------------------------------

export interface ColdFiringRecord {
  sourceId: string;
  sequenceVersion: string;
  recipient: string;
  status: "sent" | "bounced" | "complained" | "unsubscribed" | "replied" | "opted_in";
  partnerId?: string | null;
  occurredAt?: string | null;
}

// Idempotent import: re-importing the same tool export inserts
// nothing twice. A tool-side opt-out or complaint ALSO lands in the
// suppression registry in the same pass — ET-9's return leg reads
// from this import, at the same cadence.
export async function importColdFiringRecords(
  sql: SqlTag,
  records: ColdFiringRecord[]
): Promise<{ inserted: number }> {
  let inserted = 0;
  for (const r of records) {
    const before = (await sql`
      SELECT COUNT(*)::int AS n FROM cold_firing_records
      WHERE source_id = ${r.sourceId}
        AND sequence_version = ${r.sequenceVersion}
        AND recipient = ${r.recipient}
        AND status = ${r.status}
    `) as Array<{ n: number }>;
    await sql`
      INSERT INTO cold_firing_records
        (source_id, sequence_version, recipient, status, partner_id, occurred_at)
      VALUES
        (${r.sourceId}, ${r.sequenceVersion}, ${r.recipient}, ${r.status},
         ${r.partnerId ?? null}, ${r.occurredAt ?? null})
      ON CONFLICT (source_id, sequence_version, recipient, status) DO NOTHING
    `;
    const after = (await sql`
      SELECT COUNT(*)::int AS n FROM cold_firing_records
      WHERE source_id = ${r.sourceId}
        AND sequence_version = ${r.sequenceVersion}
        AND recipient = ${r.recipient}
        AND status = ${r.status}
    `) as Array<{ n: number }>;
    if (after[0].n > before[0].n) inserted++;
    if (r.status === "unsubscribed" || r.status === "complained") {
      await suppressAddress(
        sql,
        r.recipient,
        r.status === "complained" ? "all_sends" : "marketing",
        `cold-tool:${r.sourceId}`
      );
    }
  }
  return { inserted };
}
