import type { NextApiRequest, NextApiResponse } from "next";
import { verifySvixSignature } from "../../../lib/email-tracking/core";
import type { ProviderEventType } from "../../../lib/email-tracking/config";
import { ensureEmailTrackingTables } from "../../../lib/email-tracking/schema";
import { recordProviderEvent } from "../../../lib/email-tracking/store";
import type { SqlTag } from "../../../lib/newsletter";

// ET-1 (PLAN-021) — the provider-event join. Resend posts delivery
// events here (Svix-signed); each verified event joins to its
// email_sends row by provider message ID, or lands in the
// unmatched/quarantine state — counted, never suppression-driving.
//
// Security is the step, not a follow-up: the Svix signature is
// verified over the RAW body before anything is parsed; an unsigned
// or mis-signed payload is rejected and logged, and never reaches
// the store. There is no admin/inspection surface on this route.
//
// lib/database is imported lazily inside the handler (the
// guide-signup pattern — the shared module throws at import time
// when DATABASE_URL is unset, and this route must answer 500, not
// crash the build, in an env without a database).

export const config = { api: { bodyParser: false } };

function readRawBody(req: NextApiRequest): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const TYPE_MAP: Record<string, ProviderEventType> = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
  "email.complained": "complained",
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "method not allowed" });
  }
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[resend-events] RESEND_WEBHOOK_SECRET not set — rejecting");
    return res.status(500).json({ error: "webhook not configured" });
  }
  const rawBody = await readRawBody(req);
  const msgId = req.headers["svix-id"];
  const timestamp = req.headers["svix-timestamp"];
  const signature = req.headers["svix-signature"];
  if (
    typeof msgId !== "string" ||
    typeof timestamp !== "string" ||
    typeof signature !== "string" ||
    !verifySvixSignature({
      secret,
      msgId,
      timestamp,
      signatureHeader: signature,
      rawBody,
      nowSeconds: Math.floor(Date.now() / 1000),
    })
  ) {
    // Rejected and logged — a forged complaint can never suppress
    // anyone, because it never reaches the store.
    console.error("[resend-events] signature verification failed — rejected");
    return res.status(400).json({ error: "invalid signature" });
  }

  let payload: {
    type?: string;
    created_at?: string;
    data?: { email_id?: string };
  };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return res.status(400).json({ error: "invalid json" });
  }
  const eventType = payload.type ? TYPE_MAP[payload.type] : undefined;
  const messageId = payload.data?.email_id;
  if (!eventType || !messageId) {
    // A signed event outside the stored set (opened/clicked are
    // first-party here, not provider-stored): acknowledged, not
    // stored — storage is minimised to the configured types.
    return res.status(200).json({ stored: false });
  }

  try {
    const db = (await import("../../../lib/database")).default;
    const sql = db as unknown as SqlTag;
    await ensureEmailTrackingTables(sql);
    const result = await recordProviderEvent(sql, {
      providerMessageId: messageId,
      eventType,
      occurredAt: payload.created_at ?? new Date().toISOString(),
    });
    return res.status(200).json({ stored: true, ...result });
  } catch (err) {
    console.error("[resend-events] store failed:", err);
    return res.status(500).json({ error: "store failed" });
  }
}
