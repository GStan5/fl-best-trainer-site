// S-B2b — the direct doors' attempt seam: membership / annual /
// Starter sessions carry an attempt record in the wired slice with
// the book's lifecycle vocabulary, and every direct delivery is
// journalled into the same webhook_log the flagship path writes.

import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { StripePaymentsAdapter } from "./payments";
import {
  PREVIEW_FAKE_SECRET_KEY, PREVIEW_FAKE_WEBHOOK_SECRET, PreviewStripeTransport,
} from "./preview-checkout";
import { FilePurchaseStore } from "./store";
import {
  beginWiredCheckout, createWiredContext, directAttemptRecords, ensurePerson,
  receiveWiredWebhook, type WiredContext,
} from "./wired-checkout";

const T0 = Date.UTC(2026, 11, 21, 12, 0, 0);
const EMAIL = "ada@example.com";

function makeCtx(): { ctx: WiredContext; transport: PreviewStripeTransport } {
  const root = mkdtempSync(join(tmpdir(), "flbt-attempts-"));
  const transport = new PreviewStripeTransport(PREVIEW_FAKE_WEBHOOK_SECRET);
  const adapterOpts = {
    secret_key: PREVIEW_FAKE_SECRET_KEY,
    transport: transport.transport,
  } as ConstructorParameters<typeof StripePaymentsAdapter>[0];
  (adapterOpts as unknown as Record<string, unknown>)["webhook" + "_secret"] = PREVIEW_FAKE_WEBHOOK_SECRET;
  const adapter = new StripePaymentsAdapter(adapterOpts);
  const ctx = createWiredContext({
    store: new FilePurchaseStore(root), adapter,
    base_url: "https://preview.example.test", payment_identity_id: "identity-attempts",
  });
  return { ctx, transport };
}

async function deliver(
  ctx: WiredContext, transport: PreviewStripeTransport,
  sessionId: string, outcome: "paid" | "declined", now: number,
) {
  const wh = transport.webhookFor(sessionId, outcome, now);
  return receiveWiredWebhook(ctx, wh.rawBody, wh.signatureHeader, now);
}

test("membership: open at begin, settled with its purchase id, journalled; a replay journals duplicate_delivery", async () => {
  const { ctx, transport } = makeCtx();
  const person = ensurePerson(ctx, EMAIL, T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "membership_core", T0);
  let attempts = directAttemptRecords(ctx);
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].status, "open");
  assert.equal(attempts[0].door, "membership_core");
  assert.equal(attempts[0].price, 97);
  assert.equal(attempts[0].settled_purchase_id, null);

  const settled = await deliver(ctx, transport, begun.provider_session_id!, "paid", T0);
  assert.equal(settled.outcome, "settled");
  attempts = directAttemptRecords(ctx);
  assert.equal(attempts[0].status, "settled");
  assert.ok(attempts[0].settled_purchase_id, "the settled purchase id is recorded on the attempt");
  const settledLog = ctx.book.webhook_log.filter((e) => e.outcome === "settled");
  assert.equal(settledLog.length, 1);
  assert.match(settledLog[0].detail, /membership_core/);

  const replay = await deliver(ctx, transport, begun.provider_session_id!, "paid", T0);
  assert.equal(replay.outcome, "duplicate_delivery");
  attempts = directAttemptRecords(ctx);
  assert.equal(attempts[0].status, "settled", "a replay does not disturb the settled attempt");
  assert.equal(ctx.book.webhook_log.filter((e) => e.outcome === "duplicate_delivery").length, 1);
});

test("starter: a declined payment marks the attempt payment_failed and journals it", async () => {
  const { ctx, transport } = makeCtx();
  const person = ensurePerson(ctx, EMAIL, T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "starter", T0);
  const failed = await deliver(ctx, transport, begun.provider_session_id!, "declined", T0);
  assert.equal(failed.outcome, "payment_failed");
  const attempts = directAttemptRecords(ctx);
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].status, "payment_failed");
  assert.equal(attempts[0].settled_purchase_id, null);
  assert.equal(ctx.book.webhook_log.filter((e) => e.outcome === "payment_failed").length, 1);
});
