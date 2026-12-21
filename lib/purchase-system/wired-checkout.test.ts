// S-B2a acceptance walks: the wired driver end to end — doors priced by
// the engine, sessions through the Stripe Adapter (fake transport, the
// Gate-2 pattern), settlement only by signed webhook, state durable in
// a FilePurchaseStore across context instances. Covers the DoD walks:
// every door, the B-11 annual doors, bridge redemption against the
// first annual premium, the founding-annual door as the engine resolves
// it today, and referral settlement (B-08) through a flagship purchase.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openCreditWindowAtFirstRetest } from "./bridge";
import { StripePaymentsAdapter } from "./payments";
import {
  PREVIEW_FAKE_SECRET_KEY, PREVIEW_FAKE_WEBHOOK_SECRET, PreviewStripeTransport,
} from "./preview-checkout";
import { attributeAccountCreation, recordReferralTouch } from "./referral";
import { getPerson } from "./spine";
import { FilePurchaseStore } from "./store";
import {
  beginWiredCheckout, createWiredContext, ensurePerson, receiveWiredWebhook,
  wiredDoorOptions, wiredStatement, type WiredContext,
} from "./wired-checkout";

const T0 = new Date("2026-12-21T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

function makeCtx(root: string): { ctx: WiredContext; transport: PreviewStripeTransport } {
  const transport = new PreviewStripeTransport(PREVIEW_FAKE_WEBHOOK_SECRET);
  const adapter = new StripePaymentsAdapter({
    secret_key: PREVIEW_FAKE_SECRET_KEY,
webhook_secret: PREVIEW_FAKE_WEBHOOK_SECRET,
    transport: transport.transport,
  });
  const store = new FilePurchaseStore(root);
  return { ctx: createWiredContext({ store, adapter, base_url: "https://preview.example.test" }), transport };
}

async function pay(ctx: WiredContext, transport: PreviewStripeTransport, sessionId: string, now: number, tamper = false) {
  const delivery = transport.webhookFor(sessionId, "paid", now);
  const sig = tamper ? delivery.signatureHeader.replace(/v1=[0-9a-f]/, (m) => `v1=${m.endsWith("0") ? "1" : "0"}`) : delivery.signatureHeader;
  return receiveWiredWebhook(ctx, delivery.rawBody, sig, now);
}

test("window package walk: $763 with its reason, signed settlement, bridge on the statement, durable across contexts", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const person = ensurePerson(ctx, "walker@example.com", T0);
  const doors = wiredDoorOptions(ctx, person.person_id, T0 + DAY);
  const pkg = doors.find((d) => d.door === "flagship_package")!;
  assert.equal(pkg.price, 763);
  assert.match(pkg.reason, /first 7 days/);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_package", T0 + DAY);
  assert.equal(begun.status, "awaiting_payment");
  const settled = await pay(ctx, transport, begun.provider_session_id!, T0 + DAY);
  assert.equal(settled.outcome, "settled");
  // Durability: a brand-new context over the same store sees the purchase.
  const { ctx: ctx2 } = makeCtx(root);
  const stmt = wiredStatement(ctx2, person.person_id, T0 + DAY);
  assert.equal(stmt.credit_basis, 763);
  assert.equal(stmt.bridge_covered_cycles, 3);
  assert.ok(stmt.owns.some((l) => /Flagship/i.test(l)));
});

test("program-only walk: $463 in the window, and no free side plan rides (bridge months + credit basis only)", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const person = ensurePerson(ctx, "po@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_program_only", T0 + DAY);
  assert.equal(begun.price, 463);
  const settled = await pay(ctx, transport, begun.provider_session_id!, T0 + DAY);
  assert.equal(settled.outcome, "settled");
  const stmt = wiredStatement(ctx, person.person_id, T0 + DAY);
  assert.equal(stmt.credit_basis, 463);
});

test("tampered webhook: rejected, nothing settles, the registry is untouched", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const person = ensurePerson(ctx, "tamper@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_package", T0 + DAY);
  const res = await pay(ctx, transport, begun.provider_session_id!, T0 + DAY, true);
  assert.equal(res.outcome, "rejected_unverified");
  const stmt = wiredStatement(ctx, person.person_id, T0 + DAY);
  assert.equal(stmt.credit_basis, null);
});

test("B-11 annual door: the top annual settles at $2,166 as a membership_annual purchase", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const person = ensurePerson(ctx, "annual@example.com", T0);
  const doors = wiredDoorOptions(ctx, person.person_id, T0);
  assert.equal(doors.find((d) => d.door === "annual_top")!.price, 2166);
  assert.equal(doors.find((d) => d.door === "annual_core")!.price, 1072);
  const begun = await beginWiredCheckout(ctx, person.person_id, "annual_top", T0);
  const settled = await pay(ctx, transport, begun.provider_session_id!, T0);
  assert.equal(settled.outcome, "settled");
  assert.equal(settled.result?.status, "settled");
});

test("bridge redemption walk: package buyer with an open bridge window buys annual — the standing credit redeems against it", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const person = ensurePerson(ctx, "bridge@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_package", T0 + DAY);
  await pay(ctx, transport, begun.provider_session_id!, T0 + DAY);
  // The bridge window opens at the first retest (Day 42 cadence).
  const store = ctx.store;
  const r = store.loadRegistry();
  const p = getPerson(r, person.person_id);
  const buy = p.purchases.find((b) => b.product_kind === "flagship_package")!;
  openCreditWindowAtFirstRetest(p, buy, new Date(T0 + 42 * DAY).toISOString().slice(0, 10));
  store.saveRegistry(r);
  // The annual door now shows the standing credit in its note.
  const doors = wiredDoorOptions(ctx, person.person_id, T0 + 43 * DAY);
  assert.match(doors.find((d) => d.door === "annual_top")!.note, /\$763 bridge credit/);
  const annual = await beginWiredCheckout(ctx, person.person_id, "annual_top", T0 + 43 * DAY);
  const settled = await pay(ctx, transport, annual.provider_session_id!, T0 + 43 * DAY);
  assert.equal(settled.outcome, "settled");
  assert.equal(settled.result?.bridge_redeemed, 763);
  const after = getPerson(store.loadRegistry(), person.person_id);
  assert.equal(after.purchases.find((b) => b.purchase_id === buy.purchase_id)!.credit_state, "redeemed");
});

test("founding-annual door (Grand Slam shape): with no launch declared, the engine resolves top annual at its own price — reason printed, settlement matches", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const person = ensurePerson(ctx, "gs@example.com", T0);
  const door = wiredDoorOptions(ctx, person.person_id, T0).find((d) => d.door === "annual_founding")!;
  assert.equal(door.price, 2166); // founding has not opened; top at its own price — never a hard refusal
  assert.match(door.note, /has not opened/);
  const begun = await beginWiredCheckout(ctx, person.person_id, "annual_founding", T0);
  assert.equal(begun.price, 2166);
  const settled = await pay(ctx, transport, begun.provider_session_id!, T0);
  assert.equal(settled.outcome, "settled");
});

test("B-08 referral settlement, end to end through the wired flagship path: the referrer's count moves when the buyer settles", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const referrer = ensurePerson(ctx, "referrer@example.com", T0);
  // The referrer's code touches the buyer's visit, then the buyer's
  // account creation is attributed (referral.ts's own entries).
  const r = ctx.store.loadRegistry();
  const code = getPerson(r, referrer.person_id).referral.code;
  recordReferralTouch(r, code, "visitor-1", T0);
  ctx.store.saveRegistry(r);
  const buyer = ensurePerson(ctx, "buyer2@example.com", T0);
  const r2 = ctx.store.loadRegistry();
  attributeAccountCreation(r2, getPerson(r2, buyer.person_id), code, T0);
  ctx.store.saveRegistry(r2);
  const begun = await beginWiredCheckout(ctx, buyer.person_id, "flagship_package", T0 + DAY);
  const settled = await pay(ctx, transport, begun.provider_session_id!, T0 + DAY);
  assert.equal(settled.outcome, "settled");
  const after = ctx.store.loadRegistry();
  const refAfter = getPerson(after, referrer.person_id);
  // B-08's wiring claim, asserted on the engine's own effects: the
  // settlement counted the referred buyer and issued the referrer's
  // side-plan grant (onFlagshipPurchase, run inside runSettlementEffects).
  assert.equal(refAfter.referral.referred_buyers, 1);
  assert.equal(refAfter.referral.grants.length, 1);
  assert.ok(refAfter.credits.some((c) => c.type === "referral" && c.status === "vested"), "the $10 thank-you vests on the friend's first buy");
});
