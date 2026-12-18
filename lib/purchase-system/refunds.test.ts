// S7 tests — the refund rail, the guarantee payout, and chargebacks
// (spec §6.2.5–6, §6.5, §5.18; criterion 14's provider leg, 18;
// D4 and D6 as decided 2026-12-18; S4 open item 4's bridge-credit
// ruling). Every money path runs through the fake Adapter or a
// stubbed Stripe transport: no network, no keys, no database.
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/refunds.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createAccount, createRegistry, iso } from "./spine";
import { checkout, refundPurchase } from "./resolver";
import {
  openCreditWindowAtFirstRetest, redeemBridgeCredit,
} from "./bridge";
import {
  FakePaymentsAdapter, ProviderRefundRefused, StripePaymentsAdapter,
  createPaymentsAdapter, type ProviderSession, type StripeTransport,
} from "./payments";
import {
  beginCheckout, createCheckoutBook, receiveWebhook,
  type CheckoutAttempt, type CheckoutBook,
} from "./checkout-flow";
import { resolveAmountMismatch } from "./failures";
import {
  claimGuarantee, createGuaranteeBook, evaluateGuarantee,
  type GuaranteeBook, type TrainingEvidence,
} from "./guarantee";
import {
  accountStatement, attributeAccountCreation, redeemGrant,
} from "./referral";
import { bridgeEntryFor } from "./ledger";
import {
  applyChargebackClosed, assembleChargebackEvidence, executeGuaranteePayout,
  executeRefundRemedy, runRefundRail,
} from "./refunds";
import type { Person, Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;
const BASE = "https://preview.example.test";

const setup = () => ({
  r: createRegistry(),
  book: createCheckoutBook(),
  fake: new FakePaymentsAdapter("fake-fixture-secret"),
});

/** An account holder with no door behind them: buys at list. */
const listBuyer = (r: Registry, email: string, at = T0): Person => {
  const p = createAccount(r, `acct-${email}`, email, at);
  p.window = null; p.lock = null;
  return p;
};

const sessionOf = (attempt: CheckoutAttempt): ProviderSession => ({
  provider: "fake",
  provider_session_id: attempt.provider_session_id,
  url: attempt.session_url,
  status: "open",
});

const settleEvent = (
  fake: FakePaymentsAdapter, attempt: CheckoutAttempt,
  overrides: Parameters<FakePaymentsAdapter["settlementEvent"]>[2] = {},
) => fake.settlementEvent(sessionOf(attempt), {
  business_id: attempt.business_id,
  attempt_id: attempt.attempt_id,
  idempotency_key: attempt.idempotency_key,
  account_id: attempt.account_id,
  person_id: attempt.person_id,
  product_kind: attempt.product_kind,
  door: attempt.door,
  amount: attempt.resolved.price,
  currency: "USD",
  base_url: BASE,
}, overrides);

const deliver = (
  book: CheckoutBook, r: Registry, fake: FakePaymentsAdapter,
  ev: { rawBody: string; signatureHeader: string }, now: number,
) => receiveWebhook(book, r, fake, ev.rawBody, ev.signatureHeader, now);

/** A wired purchase: begin + settle through the signed webhook. */
async function wiredPurchase(ctx: ReturnType<typeof setup>, email: string, at = T0) {
  const p = listBuyer(ctx.r, email, at);
  const { attempt } = await beginCheckout(ctx.book, ctx.r, ctx.fake, p.person_id, "package", at, { base_url: BASE });
  const res = await deliver(ctx.book, ctx.r, ctx.fake, settleEvent(ctx.fake, attempt), at);
  assert.equal(res.outcome, "settled");
  return { p, attempt, purchase: res.purchase! };
}

// ——— Guarantee evidence (the Phase 2 fixtures' shape) ———

const full = (n: number) => Array.from({ length: n }, () => ({ prescribedSets: 9, loggedSets: 9, boundaryStop: false }));
const VARS = [
  { direction: "higher_better" as const, floor: null },
  { direction: "higher_better" as const, floor: null },
  { direction: "higher_better" as const, floor: null },
];
const flatEvidence = (retestAt: number): TrainingEvidence => ({
  baselineRecorded: true,
  blockSessions: full(12),
  retest: { submittedAt: iso(retestAt), isFirstRetest: true, variables: VARS, baseline: [6, 20, 30], retest: [6, 20, 30] },
});

/** A wired purchase carried to a settled guarantee claim. */
async function settledClaim(ctx: ReturnType<typeof setup>, email: string) {
  const { p, purchase } = await wiredPurchase(ctx, email);
  const gbook = createGuaranteeBook();
  const ev = flatEvidence(T0 + 42 * DAY);
  assert.equal(evaluateGuarantee(gbook, p, purchase.purchase_id, ev, T0 + 43 * DAY).status, "eligible");
  const claim = claimGuarantee(ctx.r, gbook, p.person_id, purchase.purchase_id, ev, T0 + 44 * DAY);
  assert.equal(claim.status, "settled");
  assert.equal(claim.payout_status, "pending"); // the claim settled; the money is the rail's step
  return { p, purchase, gbook, claim };
}

// ——— The rail executes S6's recorded remedies ———

test("duplicate-charge remedy: the rail refunds the duplicate in full, once, against the duplicate transaction", async () => {
  const ctx = setup();
  const { book, r, fake } = ctx;
  const { p, attempt } = await wiredPurchase(ctx, "dup@example.com");
  const dup = await deliver(book, r, fake,
    settleEvent(fake, attempt, { event_id: "fake_evt_dup_s7", transaction_id: "fake_txn_second" }), T0 + 60_000);
  assert.equal(dup.outcome, "duplicate_charge");
  const remedy = book.refund_remedies[0];
  assert.equal(remedy.status, "recorded");
  assert.equal(remedy.provider_refund_ref, null);

  const summary = await runRefundRail(book, r, fake, T0 + 120_000);
  assert.deepEqual(summary.executed, [remedy.remedy_id]);
  assert.equal(remedy.status, "executed");
  assert.equal(remedy.provider_refund_ref, "fake_re_1");
  assert.equal(fake.refundRequests.length, 1);
  assert.equal(fake.refundRequests[0].provider_transaction_id, "fake_txn_second"); // the DUPLICATE charge, not the standing one
  assert.equal(fake.refundRequests[0].amount, 1200);
  assert.equal(fake.refundRequests[0].reason, "duplicate");
  assert.equal(fake.refundRequests[0].idempotency_key, `${r.business_id}:refund:${remedy.remedy_id}`);
  assert.ok(p.purchases[0].events.some((e) => e.type === "refund_executed"));

  // Idempotent: a second pass sends nothing again.
  const again = await runRefundRail(book, r, fake, T0 + 180_000);
  assert.deepEqual(again.executed, []);
  assert.deepEqual(again.already_executed, [remedy.remedy_id]);
  assert.equal(fake.refundRequests.length, 1);
});

test("window-void remedy: the rail refunds the refused charge in full", async () => {
  const { r, book, fake } = setup();
  // The S6 farming fixture: a window purchase on a shared card, then
  // a second account sharing the email tries the window price on
  // the same card — void at settlement, refund recorded.
  const farmer1 = createAccount(r, "acct-f1", "f1@example.com", T0);
  checkout(r, farmer1.person_id, "package", "card-farm-s7", T0 + DAY);
  const farmer2 = createAccount(r, "acct-f2", "f2@example.com", T0 + 2 * DAY);
  farmer2.emails.push("f1@example.com");
  const { attempt } = await beginCheckout(book, r, fake, farmer2.person_id, "package", T0 + 2 * DAY, { base_url: BASE });
  const res = await deliver(book, r, fake, settleEvent(fake, attempt, { payment_identity_id: "card-farm-s7" }), T0 + 2 * DAY);
  assert.equal(res.outcome, "window_void_refused");
  const remedy = book.refund_remedies.find((x) => x.case_id !== null && x.purchase_id === null);
  assert.ok(remedy);

  const out = await executeRefundRemedy(book, r, fake, remedy.remedy_id, T0 + 3 * DAY);
  assert.equal(out.outcome, "executed");
  assert.equal(remedy.status, "executed");
  assert.ok(remedy.provider_refund_ref);
  assert.equal(fake.refundRequests[0].amount, remedy.amount); // the full refused charge
});

test("amount-mismatch refund remedy: execution closes the mismatch record as refunded", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "mm@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  const res = await deliver(book, r, fake, settleEvent(fake, attempt, { amount_minor: 119900 }), T0);
  assert.equal(res.outcome, "amount_mismatch");
  const purchase = res.purchase!;
  const failureCase = book.failure_cases.find((c) => c.state === "amount_mismatch")!;
  const resolution = resolveAmountMismatch(book, r, failureCase.case_id, "refund_settled_amount", T0 + DAY);
  assert.ok(resolution.remedy_record);
  assert.equal(purchase.failure_state, "amount_mismatch"); // stands until the rail runs (S6's hand-off)

  const out = await executeRefundRemedy(book, r, fake, resolution.remedy_record.remedy_id, T0 + 2 * DAY);
  assert.equal(out.outcome, "executed");
  assert.equal(fake.refundRequests[0].amount, 1199); // the full settled amount, not the resolver's
  assert.equal(purchase.failure_state, null);
  assert.equal(purchase.fulfilment_state, "refunded");
  assert.ok(purchase.refunded_at);
  assert.ok(purchase.events.some((e) => e.type === "refunded"));
});

test("amount-mismatch completion remedy: the rail refunds only the excess, as an event on the standing record", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "over@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  const res = await deliver(book, r, fake, settleEvent(fake, attempt, { amount_minor: 125000 }), T0);
  assert.equal(res.outcome, "amount_mismatch");
  const failureCase = book.failure_cases.find((c) => c.state === "amount_mismatch")!;
  const resolution = resolveAmountMismatch(book, r, failureCase.case_id, "complete_at_entitled_price", T0 + DAY);
  assert.ok(resolution.remedy_record);
  assert.equal(resolution.remedy_record.amount, 50); // the excess only

  const out = await executeRefundRemedy(book, r, fake, resolution.remedy_record.remedy_id, T0 + 2 * DAY);
  assert.equal(out.outcome, "executed");
  const purchase = res.purchase!;
  assert.equal(purchase.fulfilment_state, "fulfilled"); // the purchase itself stands
  assert.equal(purchase.refunded_at, null);
  assert.ok(purchase.events.some((e) => e.type === "refund_executed"));
});

test("a refused refund leaves the remedy recorded with its error — and a later run executes it", async () => {
  const ctx = setup();
  const { book, r, fake } = ctx;
  const { attempt } = await wiredPurchase(ctx, "refuse@example.com");
  await deliver(book, r, fake,
    settleEvent(fake, attempt, { event_id: "fake_evt_dup_ref", transaction_id: "fake_txn_refused" }), T0 + 60_000);
  const remedy = book.refund_remedies[0];
  fake.setRefundRefusal("fake_txn_refused");

  const out = await executeRefundRemedy(book, r, fake, remedy.remedy_id, T0 + 120_000);
  assert.equal(out.outcome, "refused");
  assert.equal(remedy.status, "recorded"); // the debt stands, visible
  assert.equal(remedy.execution_attempts, 1);
  assert.match(remedy.execution_error ?? "", /refused to refund/);
  assert.equal(fake.refundRequests.length, 0);

  fake.clearRefundRefusal("fake_txn_refused");
  const retry = await executeRefundRemedy(book, r, fake, remedy.remedy_id, T0 + 180_000);
  assert.equal(retry.outcome, "executed");
  assert.equal(remedy.execution_error, null);
  assert.equal(fake.refundRequests.length, 1);
});

test("an unconfigured Adapter refuses everything: the remedy stands recorded, nothing is sent", async () => {
  const ctx = setup();
  const { book, r, fake } = ctx;
  const { attempt } = await wiredPurchase(ctx, "unconf@example.com");
  await deliver(book, r, fake,
    settleEvent(fake, attempt, { event_id: "fake_evt_dup_unconf", transaction_id: "fake_txn_unconf" }), T0 + 60_000);
  const remedy = book.refund_remedies[0];
  const unconfigured = createPaymentsAdapter({}); // no keys — the owner's gate (spec §9)
  assert.equal(unconfigured.configured, false);
  const out = await executeRefundRemedy(book, r, unconfigured, remedy.remedy_id, T0 + 120_000);
  assert.equal(out.outcome, "failed");
  assert.equal(remedy.status, "recorded");
  assert.match(remedy.execution_error ?? "", /owner's gate/);
});

// ——— The guarantee payout (criterion 14's provider leg; §6.5; D4) ———

test("guarantee payout: the settled claim pays through the provider against the original transaction, reference on the claim", async () => {
  const ctx = setup();
  const { p, purchase, gbook, claim } = await settledClaim(ctx, "pay@example.com");
  assert.equal(claim.refund_amount, 1200);

  const res = await executeGuaranteePayout(ctx.r, gbook, ctx.fake, p.person_id, purchase.purchase_id, T0 + 45 * DAY);
  assert.equal(res.outcome, "paid");
  assert.equal(claim.payout_status, "paid");
  assert.equal(claim.payout_rail, "provider_refund");
  assert.equal(claim.payout_ref, "fake_re_1");
  assert.equal(ctx.fake.refundRequests.length, 1);
  assert.equal(ctx.fake.refundRequests[0].provider_transaction_id, purchase.provider_transaction_id);
  assert.equal(ctx.fake.refundRequests[0].amount, 1200); // the amount actually paid — never more
  assert.equal(ctx.fake.refundRequests[0].reason, "guarantee");
  assert.ok(purchase.events.some((e) => e.type === "refund_executed"));

  const again = await executeGuaranteePayout(ctx.r, gbook, ctx.fake, p.person_id, purchase.purchase_id, T0 + 46 * DAY);
  assert.equal(again.outcome, "already_paid"); // pays once
  assert.equal(ctx.fake.refundRequests.length, 1);
});

test("guarantee payout, D4: a provider refusal routes to the cash fallback — recorded on the claim, never credit", async () => {
  const ctx = setup();
  const { p, purchase, gbook, claim } = await settledClaim(ctx, "d4@example.com");
  ctx.fake.setRefundRefusal(purchase.provider_transaction_id!);

  const waiting = await executeGuaranteePayout(ctx.r, gbook, ctx.fake, p.person_id, purchase.purchase_id, T0 + 45 * DAY);
  assert.equal(waiting.outcome, "awaiting_fallback");
  assert.equal(claim.payout_status, "pending"); // the money has NOT moved yet, and the claim says why
  assert.match(claim.payout_note ?? "", /never swapped for credit/);

  const done = await executeGuaranteePayout(ctx.r, gbook, ctx.fake, p.person_id, purchase.purchase_id, T0 + 46 * DAY,
    { fallback_reference: "bank-trace-2027-001" });
  assert.equal(done.outcome, "fallback_paid");
  assert.equal(claim.payout_status, "fallback_paid");
  assert.equal(claim.payout_rail, "fallback_cash");
  assert.equal(claim.payout_ref, "bank-trace-2027-001");
  // Never credit: no vested ledger entry anywhere carries the refund.
  assert.ok(!p.credits.some((c) => c.status === "vested" && c.amount === claim.refund_amount));
  assert.equal(ctx.fake.refundRequests.length, 0); // the provider never took a refund
});

test("guarantee payout, D4: no provider transaction at all (the preview seam) — the fallback is the rail", async () => {
  const r = createRegistry();
  const p = listBuyer(r, "seam@example.com");
  const purchase = checkout(r, p.person_id, "package", "card-1", T0 + 45 * DAY).purchase; // outside the promo window: $1,200 list
  assert.equal(purchase.provider_transaction_id, null);
  const gbook = createGuaranteeBook();
  const ev = flatEvidence(T0 + 87 * DAY);
  const claim = claimGuarantee(r, gbook, p.person_id, purchase.purchase_id, ev, T0 + 88 * DAY);
  const res = await executeGuaranteePayout(r, gbook, new FakePaymentsAdapter("s"), p.person_id, purchase.purchase_id,
    T0 + 89 * DAY, { fallback_reference: "cash-app-trace-9" });
  assert.equal(res.outcome, "fallback_paid");
  assert.equal(claim.payout_rail, "fallback_cash");
  assert.equal(claim.payout_ref, "cash-app-trace-9");
});

test("guarantee payout: a plain provider failure is retried, never routed to the fallback", async () => {
  const ctx = setup();
  const { p, purchase, gbook, claim } = await settledClaim(ctx, "retry@example.com");
  ctx.fake.setRefundFailure(purchase.provider_transaction_id!);
  const res = await executeGuaranteePayout(ctx.r, gbook, ctx.fake, p.person_id, purchase.purchase_id, T0 + 45 * DAY,
    { fallback_reference: "must-not-be-used" });
  assert.equal(res.outcome, "failed");
  assert.equal(claim.payout_status, "pending");
  assert.equal(claim.payout_rail, null);
  ctx.fake.clearRefundFailure(purchase.provider_transaction_id!);
  const retry = await executeGuaranteePayout(ctx.r, gbook, ctx.fake, p.person_id, purchase.purchase_id, T0 + 46 * DAY);
  assert.equal(retry.outcome, "paid");
});

// ——— Bridge credit after a full refund (S4 open item 4) ———

test("bridge credit: a settled guarantee claim voids the unspent credit — the buyer holds the cash, not both", async () => {
  const ctx = setup();
  const { p, purchase } = await wiredPurchase(ctx, "void@example.com");
  // The window opened at the first retest inside settledClaim's
  // evidence path; here, open it directly to isolate the voiding.
  openCreditWindowAtFirstRetest(p, purchase, iso(T0 + 42 * DAY));
  assert.equal(purchase.credit_state, "open");
  const entry = bridgeEntryFor(p, purchase.purchase_id);
  assert.equal(entry?.status, "open");

  const gbook = createGuaranteeBook();
  const claim = claimGuarantee(ctx.r, gbook, p.person_id, purchase.purchase_id, flatEvidence(T0 + 42 * DAY), T0 + 44 * DAY);
  assert.equal(claim.status, "settled");
  assert.equal(purchase.credit_state, "voided"); // cannot be spent on top of the cash
  assert.equal(bridgeEntryFor(p, purchase.purchase_id)?.status, "voided");
  assert.ok(purchase.events.some((e) => e.type === "bridge_credit_voided"));
  assert.throws(() => redeemBridgeCredit(ctx.r, p.person_id, purchase.purchase_id, "annual-1", T0 + 45 * DAY), /voided/);
  const stmt = accountStatement(p, T0 + 45 * DAY);
  assert.equal(stmt.paid_toward.bridge_credit_total, 0);
  assert.equal(stmt.bridge_lines[0].status_word, "Ended — this purchase was refunded in full");
});

test("bridge credit: a REDEEMED credit is never clawed back by a later claim", async () => {
  const ctx = setup();
  const { p, purchase } = await wiredPurchase(ctx, "redeemed@example.com");
  openCreditWindowAtFirstRetest(p, purchase, iso(T0 + 42 * DAY));
  redeemBridgeCredit(ctx.r, p.person_id, purchase.purchase_id, "annual-purchase-1", T0 + 50 * DAY);
  assert.equal(purchase.credit_state, "redeemed");
  const gbook = createGuaranteeBook();
  claimGuarantee(ctx.r, gbook, p.person_id, purchase.purchase_id, flatEvidence(T0 + 42 * DAY), T0 + 51 * DAY);
  assert.equal(purchase.credit_state, "redeemed"); // spent is spent — the annual purchase stands
});

test("bridge credit: the desk full-refund seam voids an open window's credit too", async () => {
  const ctx = setup();
  const { p, purchase } = await wiredPurchase(ctx, "desk@example.com");
  // (The webhook's grant step already ran at settlement.)
  openCreditWindowAtFirstRetest(p, purchase, iso(T0 + 42 * DAY));
  refundPurchase(ctx.r, p.person_id, purchase.purchase_id, T0 + 50 * DAY);
  assert.equal(purchase.credit_state, "voided");
  assert.equal(bridgeEntryFor(p, purchase.purchase_id)?.status, "voided");
});

// ——— Chargebacks (§6.2.6, §5.18; criterion 18; D6) ———

/** A referred friend's wired purchase: the referrer's grant stands
 *  granted and both $10 thank-yous are vested. */
async function referredPurchase(ctx: ReturnType<typeof setup>) {
  const { r, book, fake } = ctx;
  const referrer = listBuyer(r, "referrer@example.com");
  const friend = createAccount(r, "acct-friend", "friend@example.com", T0);
  friend.window = null; friend.lock = null;
  attributeAccountCreation(r, friend, referrer.referral.code, T0);
  const { attempt } = await beginCheckout(book, r, fake, friend.person_id, "package", T0, { base_url: BASE });
  const res = await deliver(book, r, fake, settleEvent(fake, attempt), T0);
  assert.equal(res.outcome, "settled");
  const grant = referrer.referral.grants.find((g) => g.source_purchase_id === res.purchase!.purchase_id);
  assert.ok(grant);
  assert.equal(grant.status, "granted");
  assert.equal(referrer.referral.referred_buyers, 1);
  return { referrer, friend, purchase: res.purchase!, grant };
}

const DEADLINE = "2027-01-20T00:00:00.000Z";

test("chargeback intake: the state opens with the provider deadline stored, and the evidence pack assembles from the record", async () => {
  const ctx = setup();
  const { purchase } = await referredPurchase(ctx);
  const opened = await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackOpenedEvent({
    transaction_id: purchase.provider_transaction_id!, dispute_id: "dp_1",
    amount_minor: 120000, currency: "USD", deadline: DEADLINE,
  }), T0 + 10 * DAY);
  assert.equal(opened.outcome, "chargeback_opened");
  assert.equal(purchase.chargeback?.status, "open");
  assert.equal(purchase.chargeback?.deadline, DEADLINE); // stored at intake (criterion 18)
  assert.equal(purchase.refunded_at, null); // intake alone reverses nothing

  const pack = assembleChargebackEvidence(ctx.r, purchase.purchase_id);
  assert.equal(pack.dispute_id, "dp_1");
  assert.equal(pack.evidence_deadline, DEADLINE);
  assert.equal(pack.amount_paid, 1200);
  assert.equal(pack.price_reason, purchase.price_reason);
  assert.ok(pack.events.some((e) => e.type === "purchased"));
  assert.ok(pack.events.some((e) => e.type === "chargeback_opened"));
  assert.equal(pack.entitlements.length, purchase.entitlements.length);

  // A redelivery of the same intake is a logged no-op.
  const again = await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackOpenedEvent({
    transaction_id: purchase.provider_transaction_id!, dispute_id: "dp_1",
    amount_minor: 120000, currency: "USD", deadline: DEADLINE,
  }), T0 + 11 * DAY);
  assert.equal(again.outcome, "duplicate_delivery");
  assert.equal(purchase.events.filter((e) => e.type === "chargeback_opened").length, 1);
});

test("chargeback lost BEFORE redemption (D6): the grant reverses, the counter steps back, no cost event", async () => {
  const ctx = setup();
  const { referrer, friend, purchase, grant } = await referredPurchase(ctx);
  await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackOpenedEvent({
    transaction_id: purchase.provider_transaction_id!, dispute_id: "dp_2",
    amount_minor: 120000, currency: "USD", deadline: DEADLINE,
  }), T0 + 10 * DAY);
  const closed = await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackClosedEvent({
    transaction_id: purchase.provider_transaction_id!, dispute_id: "dp_2", status: "lost",
  }), T0 + 20 * DAY);
  assert.equal(closed.outcome, "chargeback_closed");
  assert.equal(purchase.chargeback?.status, "lost");
  assert.ok(purchase.refunded_at); // the purchase is undone
  assert.ok(purchase.ownership_ended_at);
  assert.equal(purchase.fulfilment_state, "refunded");
  assert.equal(grant.status, "revoked"); // D6: before redemption, the grant reverses
  assert.equal(referrer.referral.referred_buyers, 0);
  assert.ok(!referrer.referral.owned_plan_ids.includes(grant.plan_id!));
  for (const side of [referrer, friend]) {
    assert.ok(side.credits.filter((c) => c.type === "referral").every((c) => c.status === "revoked"));
  }
  assert.equal(ctx.book.cost_events.length, 0); // nothing stands, so nothing is a cost
});

test("chargeback lost AFTER redemption (D6): the reward stands, and the loss is a monthly-close cost event", async () => {
  const ctx = setup();
  const { referrer, friend, purchase, grant } = await referredPurchase(ctx);
  redeemGrant(ctx.r, referrer.person_id, grant.grant_id, T0 + DAY);
  assert.equal(grant.status, "redeemed");
  await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackOpenedEvent({
    transaction_id: purchase.provider_transaction_id!, dispute_id: "dp_3",
    amount_minor: 120000, currency: "USD", deadline: DEADLINE,
  }), T0 + 10 * DAY);
  await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackClosedEvent({
    transaction_id: purchase.provider_transaction_id!, dispute_id: "dp_3", status: "lost",
  }), T0 + 20 * DAY);

  assert.equal(grant.status, "redeemed"); // never clawed back
  assert.ok(referrer.referral.owned_plan_ids.includes(grant.plan_id!));
  assert.equal(referrer.referral.referred_buyers, 1); // the counter does not step back either
  assert.ok(referrer.credits.some((c) => c.type === "referral" && c.status === "vested"));
  assert.ok(friend.credits.some((c) => c.type === "referral" && c.status === "vested"));
  assert.ok(purchase.refunded_at); // but the friend's purchase is still reversed

  assert.equal(ctx.book.cost_events.length, 1);
  const cost = ctx.book.cost_events[0];
  assert.equal(cost.kind, "referral_reward_kept_after_chargeback");
  assert.equal(cost.person_id, referrer.person_id);
  assert.equal(cost.source_purchase_id, purchase.purchase_id);
  assert.equal(cost.amount, 249 + 2 * 10); // the plan's list value + both vested thank-yous (config)
});

test("chargeback won: the purchase stands exactly as it was", async () => {
  const ctx = setup();
  const { purchase } = await referredPurchase(ctx);
  await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackOpenedEvent({
    transaction_id: purchase.provider_transaction_id!, dispute_id: "dp_4",
    amount_minor: 120000, currency: "USD", deadline: DEADLINE,
  }), T0 + 10 * DAY);
  const closed = await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackClosedEvent({
    transaction_id: purchase.provider_transaction_id!, dispute_id: "dp_4", status: "won",
  }), T0 + 20 * DAY);
  assert.equal(closed.outcome, "chargeback_closed");
  assert.equal(purchase.chargeback?.status, "won");
  assert.equal(purchase.refunded_at, null);
  assert.equal(purchase.ownership_ended_at, null);
  assert.equal(purchase.fulfilment_state, "fulfilled");
  assert.equal(ctx.book.cost_events.length, 0);
});

test("chargeback discipline: unverified events are rejected, unknown transactions ignored, a lost purchase's credit voids", async () => {
  const ctx = setup();
  const { p, purchase } = await wiredPurchase(ctx, "cb@example.com");
  openCreditWindowAtFirstRetest(p, purchase, iso(T0 + 42 * DAY));

  const ev = ctx.fake.chargebackOpenedEvent({
    transaction_id: purchase.provider_transaction_id!, dispute_id: "dp_5",
    amount_minor: 120000, currency: "USD", deadline: DEADLINE,
  });
  const rejected = await receiveWebhook(ctx.book, ctx.r, ctx.fake, ev.rawBody, "bad-signature", T0 + 10 * DAY);
  assert.equal(rejected.outcome, "rejected_unverified");
  assert.equal(purchase.chargeback, null);

  const unknown = await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackOpenedEvent({
    transaction_id: "fake_txn_someone_else", dispute_id: "dp_other",
    amount_minor: 5000, currency: "USD", deadline: DEADLINE,
  }), T0 + 10 * DAY);
  assert.equal(unknown.outcome, "ignored"); // the provider account serves other systems; not ours, not an error

  await deliver(ctx.book, ctx.r, ctx.fake, ev, T0 + 10 * DAY);
  const closed = await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackClosedEvent({
    transaction_id: purchase.provider_transaction_id!, dispute_id: "dp_5", status: "lost",
  }), T0 + 20 * DAY);
  assert.equal(closed.outcome, "chargeback_closed");
  assert.equal(purchase.credit_state, "voided"); // the reversal voids the unspent credit like any full refund
  // A redelivered close changes nothing twice.
  const direct = applyChargebackClosed(ctx.book, ctx.r, {
    dispute_id: "dp_5", provider_transaction_id: purchase.provider_transaction_id!, outcome: "lost",
  }, T0 + 21 * DAY);
  assert.equal(direct.events.filter((e) => e.type === "chargeback_lost").length, 1);
});

// ——— The Stripe Adapter: refunds + dispute parsing, stub transport ———

test("Stripe Adapter: createRefund posts the rail's shape, and a provider refusal throws ProviderRefundRefused", async () => {
  const calls: { path: string; form: Record<string, string>; idempotency_key: string }[] = [];
  const okTransport: StripeTransport = async (req) => {
    calls.push(req);
    return { status: 200, body: { id: "re_test_123", status: "succeeded" } };
  };
  const stripe = new StripePaymentsAdapter({
    secret_key: "sk_test_synthetic", webhook_secret: "whsec_synthetic", transport: okTransport,
  });
  const refund = await stripe.createRefund({
    provider_transaction_id: "pi_test_1", amount: 763, currency: "USD",
    idempotency_key: "fl-best-trainer:refund:remedy-1", reason: "remedy",
  });
  assert.equal(refund.provider_refund_ref, "re_test_123");
  assert.equal(calls[0].path, "/refunds");
  assert.equal(calls[0].form.payment_intent, "pi_test_1");
  assert.equal(calls[0].form.amount, "76300");
  assert.equal(calls[0].idempotency_key, "fl-best-trainer:refund:remedy-1");

  const refusingTransport: StripeTransport = async () => ({
    status: 400,
    body: { error: { code: "charge_already_refunded", message: "This charge has already been refunded in full." } },
  });
  const refusing = new StripePaymentsAdapter({
    secret_key: "sk_test_synthetic", webhook_secret: "whsec_synthetic", transport: refusingTransport,
  });
  await assert.rejects(
    refusing.createRefund({
      provider_transaction_id: "pi_test_1", amount: 763, currency: "USD",
      idempotency_key: "k", reason: "guarantee",
    }),
    (e: unknown) => e instanceof ProviderRefundRefused,
  );
});

test("Stripe dispute events ride the signed webhook into the chargeback state, deadline converted and stored", async () => {
  const ctx = setup();
  const { purchase } = await wiredPurchase(ctx, "stripe-cb@example.com");
  const stripe = new StripePaymentsAdapter({
    secret_key: "sk_test_synthetic", webhook_secret: "whsec_synthetic",
    transport: async () => { throw new Error("no network in this test"); },
  });
  const dueBy = Math.floor((T0 + 30 * DAY) / 1000);
  const body = JSON.stringify({
    id: "evt_dispute_1",
    type: "charge.dispute.created",
    data: {
      object: {
        id: "dp_stripe_1",
        charge: "ch_test_1",
        payment_intent: purchase.provider_transaction_id,
        amount: 120000,
        currency: "usd",
        evidence_details: { due_by: dueBy },
      },
    },
  });
  const t = Math.floor(T0 / 1000);
  const sig = createHmac("sha256", "whsec_synthetic").update(`${t}.${body}`, "utf8").digest("hex");
  const res = await receiveWebhook(ctx.book, ctx.r, stripe, body, `t=${t},v1=${sig}`, T0);
  assert.equal(res.outcome, "chargeback_opened");
  assert.equal(purchase.chargeback?.dispute_id, "dp_stripe_1");
  assert.equal(purchase.chargeback?.deadline, new Date(dueBy * 1000).toISOString());
});

// ——— Plain language on the new customer-facing lines ———

test("the new statement lines are plain language: no internal vocabulary, no tenancy wording", async () => {
  const ctx = setup();
  const { p, purchase } = await wiredPurchase(ctx, "plain@example.com");
  await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackOpenedEvent({
    transaction_id: purchase.provider_transaction_id!, dispute_id: "dp_6",
    amount_minor: 120000, currency: "USD", deadline: DEADLINE,
  }), T0 + 10 * DAY);
  const stmt = accountStatement(p, T0 + 11 * DAY);
  const text = [
    ...stmt.purchase_lines.map((l) => l.status_line),
    ...stmt.bridge_lines.map((l) => `${l.status_word} ${l.reason}`),
    ...purchase.events.map((e) => e.reason),
  ].join("\n");
  assert.match(text, /payment dispute is open/);
  assert.doesNotMatch(text, /\brent(al)?\b|\blease\b/i);
  for (const token of [
    "chargeback_opened", "chargeback_lost", "provider_transaction_id", "credit_state",
    "pending_retest", "bridge_free", "flagship_package", "product_kind", "fulfilment_state",
  ]) {
    assert.ok(!text.includes(token), `statement/event text leaked internal token ${token}`);
  }
});
