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
import { wallConsentFor } from "./founder-wall";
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
  // Founding doors are offer-scope only (display rule, 2026-12-21):
  // the public listing never carries them.
  assert.equal(wiredDoorOptions(ctx, person.person_id, T0).find((d) => d.door === "annual_founding"), undefined);
  const door = wiredDoorOptions(ctx, person.person_id, T0, "offer").find((d) => d.door === "annual_founding")!;
  assert.equal(door.price, 2166); // founding has not opened; top at its own price — never a hard refusal
  assert.match(door.note, /has not opened/);
  const begun = await beginWiredCheckout(ctx, person.person_id, "annual_founding", T0);
  assert.equal(begun.price, 2166);
  const settled = await pay(ctx, transport, begun.provider_session_id!, T0);
  assert.equal(settled.outcome, "settled");
});

test("B-11 Grand Slam walk: a Grand Slam founder-price holder settles the founding annual at $1,017 — no spot taken, no count moved", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const person = ensurePerson(ctx, "gs-annual@example.com", T0);
  // The holder flag is the Grand Slam purchase's mark (F4): the
  // founder price without a spot, outside the founding offer's
  // window and cap entirely.
  const store = ctx.store;
  const r0 = store.loadRegistry();
  getPerson(r0, person.person_id).grand_slam_founder = true;
  store.saveRegistry(r0);
  const door = wiredDoorOptions(ctx, person.person_id, T0, "offer").find((d) => d.door === "annual_founding")!;
  assert.equal(door.price, 1017); // the founding annual — not top's $2,166
  const begun = await beginWiredCheckout(ctx, person.person_id, "annual_founding", T0);
  assert.equal(begun.price, 1017);
  const settled = await pay(ctx, transport, begun.provider_session_id!, T0);
  assert.equal(settled.outcome, "settled");
  const after = getPerson(store.loadRegistry(), person.person_id);
  const buy = after.purchases.find((b) => b.product_kind === "membership_annual")!;
  assert.ok(buy);
  assert.equal(buy.amount_paid, 1017);
  const reg = store.loadRegistry();
  assert.equal(reg.founding_spots.length, 0); // no spot created, no count moved
});

test("S-C8: the founding wall's consent is captured at founding settlement — granted, refused, and never-asked are three different records", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const store = ctx.store;
  const slam = (email: string) => {
    const p = ensurePerson(ctx, email, T0);
    const r = store.loadRegistry();
    getPerson(r, p.person_id).grand_slam_founder = true;
    store.saveRegistry(r);
    return p;
  };
  // Granted at checkout → a granted record with the name.
  const g = slam("wall-granted@example.com");
  const begunG = await beginWiredCheckout(ctx, g.person_id, "annual_founding", T0, { wall: { granted: true, display_name: "Joan" } });
  await pay(ctx, transport, begunG.provider_session_id!, T0);
  const recG = wallConsentFor(store.loadRegistry(), g.person_id);
  assert.equal(recG?.consent, "granted");
  assert.equal(recG?.display_name, "Joan");
  assert.equal(recG?.source, "founding_settlement");
  // Explicitly declined → a refused record (the answer is kept).
  const d = slam("wall-refused@example.com");
  const begunD = await beginWiredCheckout(ctx, d.person_id, "annual_founding", T0, { wall: { granted: false } });
  await pay(ctx, transport, begunD.provider_session_id!, T0);
  assert.equal(wallConsentFor(store.loadRegistry(), d.person_id)?.consent, "refused");
  // Never asked → no record at all (default off).
  const n = slam("wall-unasked@example.com");
  const begunN = await beginWiredCheckout(ctx, n.person_id, "annual_founding", T0);
  await pay(ctx, transport, begunN.provider_session_id!, T0);
  assert.equal(wallConsentFor(store.loadRegistry(), n.person_id), null);
  // And a top-tier settlement captures nothing even if asked.
  const t = ensurePerson(ctx, "wall-top@example.com", T0);
  const begunT = await beginWiredCheckout(ctx, t.person_id, "annual_top", T0, { wall: { granted: true, display_name: "Top" } });
  await pay(ctx, transport, begunT.provider_session_id!, T0);
  assert.equal(wallConsentFor(store.loadRegistry(), t.person_id), null);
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

// ——— S-B2b: the refund rail + failure surface, wired ———

import {
  executeWiredRefund, wiredFailureViews, wiredRefundRemedies,
} from "./wired-checkout";

test("B2b duplicate charge: a second transaction for one session records a remedy; the wired rail refunds it exactly once", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const person = ensurePerson(ctx, "dup-wired@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_package", T0 + DAY);
  const first = await pay(ctx, transport, begun.provider_session_id!, T0 + DAY);
  assert.equal(first.outcome, "settled");

  // The provider reports the SAME session paid again under a second
  // transaction (a double charge): re-sign a cloned event with the
  // second transaction id, exactly as the provider would send it.
  const original = transport.webhookFor(begun.provider_session_id!, "paid", T0 + DAY);
  const body = JSON.parse(original.rawBody) as {
    id: string; data: { object: { payment_intent: string } };
  };
  body.id = "evt_preview_duplicate_second";
  body.data.object.payment_intent = "pi_preview_second_charge";
  const rawBody = JSON.stringify(body);
  const dup = await receiveWiredWebhook(ctx, rawBody, transport.sign(rawBody, T0 + DAY), T0 + DAY);
  assert.equal(dup.outcome, "duplicate_charge");

  const remedies = wiredRefundRemedies(ctx, person.person_id);
  assert.equal(remedies.length, 1);
  assert.equal(remedies[0].status, "recorded");
  assert.equal(remedies[0].amount, 763);
  assert.equal(remedies[0].provider_transaction_id, "pi_preview_second_charge");

  // The failure surface shows the case in customer words.
  const failures = wiredFailureViews(ctx, person.person_id);
  assert.ok(failures.length >= 1);

  const executed = await executeWiredRefund(ctx, person.person_id, remedies[0].remedy_id, T0 + DAY);
  assert.equal(executed.outcome, "executed");
  assert.equal(executed.remedy.status, "executed");
  assert.ok(executed.remedy.provider_refund_ref, "the provider's refund reference is recorded");

  const again = await executeWiredRefund(ctx, person.person_id, remedies[0].remedy_id, T0 + DAY);
  assert.equal(again.outcome, "already_executed");
});

test("B2b ownership: a remedy cannot be executed through another buyer's door", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const person = ensurePerson(ctx, "owner@example.com", T0);
  const other = ensurePerson(ctx, "other@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_package", T0 + DAY);
  await pay(ctx, transport, begun.provider_session_id!, T0 + DAY);
  const original = transport.webhookFor(begun.provider_session_id!, "paid", T0 + DAY);
  const body = JSON.parse(original.rawBody) as {
    id: string; data: { object: { payment_intent: string } };
  };
  body.id = "evt_preview_duplicate_owner";
  body.data.object.payment_intent = "pi_preview_second_owner";
  const rawBody = JSON.stringify(body);
  await receiveWiredWebhook(ctx, rawBody, transport.sign(rawBody, T0 + DAY), T0 + DAY);
  const remedy = wiredRefundRemedies(ctx, person.person_id)[0];
  await assert.rejects(
    () => executeWiredRefund(ctx, other.person_id, remedy.remedy_id, T0 + DAY),
    /does not belong/,
  );
  assert.equal(wiredRefundRemedies(ctx, person.person_id)[0].status, "recorded");
});

// ——— S-B5: reconciliation + monthly close as a wired job ———

import { runWiredClosePass } from "./wired-close";

test("B5 close pass: the provider statement ties to the records (zero exceptions); a missing settlement is named, never repaired", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const person = ensurePerson(ctx, "close@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_package", T0 + DAY);
  const settled = await pay(ctx, transport, begun.provider_session_id!, T0 + DAY);
  assert.equal(settled.outcome, "settled");
  const purchase = getPerson(ctx.store.loadRegistry(), person.person_id).purchases.at(-1)!;
  const period = {
    period_start: new Date(T0).toISOString(),
    period_end: new Date(T0 + 40 * DAY).toISOString(),
  };
  const statement = [{
    provider_transaction_id: purchase.provider_transaction_id!,
    provider_session_id: begun.provider_session_id,
    amount: 763, currency: "USD", settled_at: new Date(T0 + DAY).toISOString(),
  }];
  const tied = await runWiredClosePass(ctx, { ...period, settlements: statement }, T0 + 2 * DAY);
  assert.equal(tied.reconciliation.unexplained_gaps, 0);
  assert.match(tied.rendered, /None — the provider's statement, the purchase records, and the credit accounts all tie\./);

  const gapped = await runWiredClosePass(ctx, { ...period, settlements: [] }, T0 + 2 * DAY);
  assert.ok(gapped.reconciliation.unexplained_gaps >= 1, "the missing settlement surfaces as an exception");
});

// ——— S-E4: money-path hardening on the wired path ———

test("E4 replay: the same signed delivery twice settles once — the replay is a duplicate, the record count never moves", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const person = ensurePerson(ctx, "replay@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_package", T0 + DAY);
  const delivery = transport.webhookFor(begun.provider_session_id!, "paid", T0 + DAY);
  const first = await receiveWiredWebhook(ctx, delivery.rawBody, delivery.signatureHeader, T0 + DAY);
  assert.equal(first.outcome, "settled");
  const second = await receiveWiredWebhook(ctx, delivery.rawBody, delivery.signatureHeader, T0 + DAY);
  assert.notEqual(second.outcome, "settled");
  const purchases = getPerson(ctx.store.loadRegistry(), person.person_id).purchases
    .filter((p) => p.product_kind === "flagship_package");
  assert.equal(purchases.length, 1);
});

test("E4 stale signature: a correctly signed event outside the timestamp tolerance is rejected unverified", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const person = ensurePerson(ctx, "stale@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_package", T0 + DAY);
  const delivery = transport.webhookFor(begun.provider_session_id!, "paid", T0 + DAY);
  const res = await receiveWiredWebhook(ctx, delivery.rawBody, delivery.signatureHeader, T0 + 3 * DAY);
  assert.equal(res.outcome, "rejected_unverified");
  assert.equal(getPerson(ctx.store.loadRegistry(), person.person_id).purchases.length, 0);
});

test("E4 amount forgery: a signed event naming a different amount settles nothing and opens the mismatch case", async () => {
  const root = mkdtempSync(join(tmpdir(), "wired-"));
  const { ctx, transport } = makeCtx(root);
  const person = ensurePerson(ctx, "forge@example.com", T0);
  const begun = await beginWiredCheckout(ctx, person.person_id, "flagship_package", T0 + DAY);
  const original = transport.webhookFor(begun.provider_session_id!, "paid", T0 + DAY);
  const body = JSON.parse(original.rawBody) as { data: { object: { amount_total: number } } };
  body.data.object.amount_total = 100; // $1 instead of $763
  const rawBody = JSON.stringify(body);
  const res = await receiveWiredWebhook(ctx, rawBody, transport.sign(rawBody, T0 + DAY), T0 + DAY);
  assert.notEqual(res.outcome, "settled");
  assert.equal(getPerson(ctx.store.loadRegistry(), person.person_id).purchases.length, 0);
  const views = wiredFailureViews(ctx, person.person_id);
  assert.ok(views.some((v) => v.state === "amount_mismatch"), "the mismatch is a named failure case, not a silent drop");
});
