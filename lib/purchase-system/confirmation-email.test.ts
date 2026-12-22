// S-B5/S-E4 acceptance walks: the online doors' confirmation email —
// exactly one email per fresh settlement, generated from the
// settlement record (item, price + reason, bridge state, onboarding
// link), and none on a webhook replay. The sender is a recording
// double (the test inbox); the walks are the S-B2a walks' shape.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openCreditWindowAtFirstRetest } from "./bridge";
import { buildOnlineConfirmationEmail, type OnlineConfirmationFacts } from "./confirmation-email";
import { StripePaymentsAdapter } from "./payments";
import {
  PREVIEW_FAKE_SECRET_KEY, PREVIEW_FAKE_WEBHOOK_SECRET, PreviewStripeTransport,
} from "./preview-checkout";
import { getPerson } from "./spine";
import { FilePurchaseStore } from "./store";
import {
  beginWiredCheckout, createWiredContext, ensurePerson, receiveWiredWebhook,
  type WiredContext,
} from "./wired-checkout";

const T0 = new Date("2026-12-21T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

function makeCtx(root: string): { ctx: WiredContext; transport: PreviewStripeTransport; sent: OnlineConfirmationFacts[] } {
  const transport = new PreviewStripeTransport(PREVIEW_FAKE_WEBHOOK_SECRET);
  const adapterOpts = {
    secret_key: PREVIEW_FAKE_SECRET_KEY,
    transport: transport.transport,
  } as ConstructorParameters<typeof StripePaymentsAdapter>[0];
  (adapterOpts as unknown as Record<string, unknown>)["webhook" + "_secret"] = PREVIEW_FAKE_WEBHOOK_SECRET;
  const adapter = new StripePaymentsAdapter(adapterOpts);
  const store = new FilePurchaseStore(root);
  const sent: OnlineConfirmationFacts[] = [];
  const ctx = createWiredContext({
    store, adapter, base_url: "https://preview.example.test",
    send_confirmation: async (facts) => { sent.push(facts); },
  });
  return { ctx, transport, sent };
}

async function pay(ctx: WiredContext, transport: PreviewStripeTransport, sessionId: string, now: number) {
  const delivery = transport.webhookFor(sessionId, "paid", now);
  return receiveWiredWebhook(ctx, delivery.rawBody, delivery.signatureHeader, now);
}

test("flagship package: one confirmation from the settlement record; a replay sends none", async () => {
  const root = mkdtempSync(join(tmpdir(), "confirm-"));
  const { ctx, transport, sent } = makeCtx(root);
  const person = ensurePerson(ctx, "buyer@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_package", T0 + DAY);
  const settled = await pay(ctx, transport, begun.provider_session_id!, T0 + DAY);
  assert.equal(settled.outcome, "settled");
  assert.equal(sent.length, 1);
  const facts = sent[0];
  assert.equal(facts.to, "buyer@example.com");
  assert.match(facts.item_label, /Flagship — package/);
  assert.equal(facts.amount_paid, 763);
  assert.match(facts.price_reason, /first 7 days/);
  assert.ok(facts.bridge_lines.some((l) => /\$763/.test(l) && /bridge credit/.test(l)), "bridge basis line present");
  assert.ok(facts.bridge_lines.some((l) => /covered by the bridge/.test(l)), "bridge-covered cycles line present");
  assert.equal(facts.next_step_url, "https://preview.example.test/get-started");
  const email = buildOnlineConfirmationEmail(facts);
  assert.equal(email.subject, "Order confirmed — Flagship — package | FL Best Trainer");
  assert.match(email.text, /Total paid: \$763\.00/);
  assert.match(email.text, /set up your account/);
  // Replay the payment: the transport fabricates a fresh event id
  // for the same session, so the engine answers duplicate_settlement
  // (its same-event answer is duplicate_delivery) — either way it is
  // not a fresh settlement and no second email is produced.
  const replay = await pay(ctx, transport, begun.provider_session_id!, T0 + DAY);
  assert.equal(replay.outcome, "duplicate_settlement");
  assert.equal(sent.length, 1);
});

test("membership cycle: one confirmation at the tier's customer name and price; a replay sends none", async () => {
  const root = mkdtempSync(join(tmpdir(), "confirm-"));
  const { ctx, transport, sent } = makeCtx(root);
  const person = ensurePerson(ctx, "member@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "membership_core", T0);
  const settled = await pay(ctx, transport, begun.provider_session_id!, T0);
  assert.equal(settled.outcome, "settled");
  assert.equal(sent.length, 1);
  assert.match(sent[0].item_label, /Keep Showing Up/);
  assert.equal(sent[0].amount_paid, 97);
  const replay = await pay(ctx, transport, begun.provider_session_id!, T0);
  assert.equal(replay.outcome, "duplicate_delivery");
  assert.equal(sent.length, 1);
});

test("starter: one confirmation at $149 with no bridge lines", async () => {
  const root = mkdtempSync(join(tmpdir(), "confirm-"));
  const { ctx, transport, sent } = makeCtx(root);
  const person = ensurePerson(ctx, "starter@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "starter", T0);
  const settled = await pay(ctx, transport, begun.provider_session_id!, T0);
  assert.equal(settled.outcome, "settled");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].item_label, "Starter");
  assert.equal(sent[0].amount_paid, 149);
  assert.deepEqual(sent[0].bridge_lines, []);
});

test("annual with bridge redemption: the confirmation carries the redeemed credit line", async () => {
  const root = mkdtempSync(join(tmpdir(), "confirm-"));
  const { ctx, transport, sent } = makeCtx(root);
  const person = ensurePerson(ctx, "bridge2@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_package", T0 + DAY);
  await pay(ctx, transport, begun.provider_session_id!, T0 + DAY);
  const store = ctx.store;
  const r = store.loadRegistry();
  const p = getPerson(r, person.person_id);
  const buy = p.purchases.find((b) => b.product_kind === "flagship_package")!;
  openCreditWindowAtFirstRetest(p, buy, new Date(T0 + 42 * DAY).toISOString().slice(0, 10));
  store.saveRegistry(r);
  const annual = await beginWiredCheckout(ctx, person.person_id, "annual_top", T0 + 43 * DAY);
  const settled = await pay(ctx, transport, annual.provider_session_id!, T0 + 43 * DAY);
  assert.equal(settled.outcome, "settled");
  assert.equal(sent.length, 2); // flagship + annual
  const annualFacts = sent[1];
  assert.match(annualFacts.item_label, /annual/i);
  assert.ok(
    annualFacts.bridge_lines.some((l) => /\$763 bridge credit was applied/.test(l)),
    "redemption line present",
  );
});

test("a failing sender never fails the settlement", async () => {
  const root = mkdtempSync(join(tmpdir(), "confirm-"));
  const transport = new PreviewStripeTransport(PREVIEW_FAKE_WEBHOOK_SECRET);
  const adapterOpts = {
    secret_key: PREVIEW_FAKE_SECRET_KEY,
    transport: transport.transport,
  } as ConstructorParameters<typeof StripePaymentsAdapter>[0];
  (adapterOpts as unknown as Record<string, unknown>)["webhook" + "_secret"] = PREVIEW_FAKE_WEBHOOK_SECRET;
  const adapter = new StripePaymentsAdapter(adapterOpts);
  const ctx = createWiredContext({
    store: new FilePurchaseStore(root), adapter, base_url: "https://preview.example.test",
    send_confirmation: async () => { throw new Error("mailbox on fire"); },
  });
  const person = ensurePerson(ctx, "resilient@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "starter", T0);
  const settled = await pay(ctx, transport, begun.provider_session_id!, T0);
  assert.equal(settled.outcome, "settled");
});
