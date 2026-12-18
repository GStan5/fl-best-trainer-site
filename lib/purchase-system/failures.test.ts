// S6 tests — the failure states (spec §6.4; criteria 4, 6, 7, 8,
// plus the duplicate-charge and window-void remedies S5 handed
// over, and the bridge window-close sweep from S4's open item 5).
// Every state is reached through the fake Adapter: signed events,
// no network, no keys, no database.
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/failures.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { createAccount, createRegistry, iso } from "./spine";
import { checkout, refundPurchase } from "./resolver";
import { grantBridgeEntitlements, openCreditWindowAtFirstRetest, redeemBridgeCredit } from "./bridge";
import { FakePaymentsAdapter, type ProviderSession } from "./payments";
import {
  beginCheckout, createCheckoutBook, expireStaleAttempts, markPaymentConfirming,
  receiveWebhook, retrySettlementEffects, runSettlementEffects,
  type CheckoutAttempt, type CheckoutBook,
} from "./checkout-flow";
import {
  buyerFailureViews, failureCaseView, recheckAttemptPayment,
  resolveAmountMismatch, runFailureSweep,
} from "./failures";
import { FilePurchaseStore } from "./store";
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

const failedEvent = (fake: FakePaymentsAdapter, attempt: CheckoutAttempt, id = "fake_evt_failed") =>
  fake.buildEvent({ id, type: "payment_failed", data: { session_id: attempt.provider_session_id } });

// ——— Declined (criterion 4) ———

test("declined: no record, no entitlement, the buyer's state untouched — and the retry at the same price resolves the case", async () => {
  const { r, book, fake } = setup();
  const p = createAccount(r, "acct-w@example.com", "w@example.com", T0); // window open
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0 + DAY, { base_url: BASE });
  assert.equal(attempt.resolved.price, 763);

  const res = await deliver(book, r, fake, failedEvent(fake, attempt), T0 + DAY);
  assert.equal(res.outcome, "payment_failed");
  assert.equal(attempt.status, "payment_failed");
  assert.equal(p.purchases.length, 0);
  assert.equal(p.membership, null);
  assert.equal(p.window?.consumed_at, null); // the window was not consumed by failing

  const failureCase = book.failure_cases.find((c) => c.state === "declined");
  assert.ok(failureCase);
  assert.equal(failureCase.resolved_at, null); // the case stands open until the retry lands
  const view = failureCaseView(failureCase);
  assert.equal(view.headline, "Your payment didn't go through — no charge was made.");
  assert.match(view.action, /same price/);

  // The retry: a fresh attempt, priced by the resolver again — the
  // entitlement state never moved, so the price is the same $763.
  const retry = await beginCheckout(book, r, fake, p.person_id, "package", T0 + DAY + 3600_000, { base_url: BASE });
  assert.equal(retry.attempt.resolved.price, 763);
  const settled = await deliver(book, r, fake, settleEvent(fake, retry.attempt), T0 + DAY + 3600_000);
  assert.equal(settled.outcome, "settled");
  assert.equal(p.purchases.length, 1);
  assert.ok(failureCase.resolved_at); // the declined case closed on the retry's success
  assert.equal(failureCaseView(failureCase).resolved, true);
});

// ——— Abandoned (criterion 5's state side) ———

test("abandoned: TTL expiry and the provider's session-expired event both open the (born-resolved) case", async () => {
  const { r, book, fake } = setup();
  const a = listBuyer(r, "a@example.com");
  const first = await beginCheckout(book, r, fake, a.person_id, "package", T0, { base_url: BASE });
  expireStaleAttempts(book, T0 + 31 * 60_000);
  assert.equal(first.attempt.status, "abandoned");

  const b = listBuyer(r, "b@example.com");
  const second = await beginCheckout(book, r, fake, b.person_id, "package", T0, { base_url: BASE });
  const ev = fake.buildEvent({
    id: "fake_evt_expired", type: "session_expired", data: { session_id: second.attempt.provider_session_id },
  });
  await deliver(book, r, fake, ev, T0 + 60_000);
  assert.equal(second.attempt.status, "abandoned");

  const cases = book.failure_cases.filter((c) => c.state === "abandoned");
  assert.equal(cases.length, 2);
  for (const c of cases) {
    assert.ok(c.resolved_at); // born resolved: no charge, no remedy owed
    assert.match(c.resolution ?? "", /No charge was made/);
  }
  const views = buyerFailureViews(book, a.person_id);
  assert.equal(views.length, 1);
  assert.equal(views[0].headline, "This checkout wasn't finished — no charge was made.");
});

// ——— payment_confirming (criterion 6) ———

test("payment_confirming: the account shows confirming and grants nothing; the withheld webhook's delivery completes it, one charge", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });

  markPaymentConfirming(book, attempt.attempt_id, T0 + 60_000);
  assert.equal(attempt.status, "payment_confirming");
  assert.equal(p.purchases.length, 0); // grants nothing while confirming
  assert.equal(p.membership, null);
  const view = buyerFailureViews(book, p.person_id)[0];
  assert.equal(view.state, "payment_confirming");
  assert.equal(view.headline, "We're confirming your payment — you don't need to pay again.");

  const res = await deliver(book, r, fake, settleEvent(fake, attempt), T0 + 120_000);
  assert.equal(res.outcome, "settled");
  assert.equal(p.purchases.length, 1); // completed — with no second charge
  assert.equal(p.purchases[0].provider_transaction_id, `fake_txn_${attempt.provider_session_id}`);
  const failureCase = book.failure_cases.find((c) => c.state === "payment_confirming");
  assert.ok(failureCase?.resolved_at);
});

test("the provider status re-check settles a confirming attempt on the provider's own facts — no webhook needed", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  markPaymentConfirming(book, attempt.attempt_id, T0 + 60_000);
  fake.setSessionOutcome(attempt.provider_session_id, {
    status: "complete", payment_status: "paid",
    provider_transaction_id: "fake_txn_recheck", amount_minor: 120000,
    currency: "USD", payment_identity_id: "card-1",
  });

  const res = await recheckAttemptPayment(book, r, fake, attempt.attempt_id, T0 + 16 * 60_000);
  assert.equal(res.outcome, "settled");
  assert.equal(attempt.status, "settled");
  assert.equal(p.purchases.length, 1);
  assert.equal(p.purchases[0].provider_transaction_id, "fake_txn_recheck");
  assert.equal(p.purchases[0].entitlements.length, 4); // the grant ran, through the same leg
});

test("a re-check with money still in flight leaves the attempt confirming and grants nothing", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  markPaymentConfirming(book, attempt.attempt_id, T0 + 60_000);
  fake.setSessionOutcome(attempt.provider_session_id, { status: "complete", payment_status: "pending" });

  const res = await recheckAttemptPayment(book, r, fake, attempt.attempt_id, T0 + 16 * 60_000);
  assert.equal(res.outcome, "still_confirming");
  assert.equal(attempt.status, "payment_confirming");
  assert.equal(p.purchases.length, 0);
});

test("a re-check the provider answers 'no payment taken' closes the attempt as unpaid, by recorded event", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  markPaymentConfirming(book, attempt.attempt_id, T0 + 60_000);
  fake.setSessionOutcome(attempt.provider_session_id, { status: "expired", payment_status: "unpaid" });

  const res = await recheckAttemptPayment(book, r, fake, attempt.attempt_id, T0 + 16 * 60_000);
  assert.equal(res.outcome, "closed_unpaid");
  assert.equal(attempt.status, "abandoned");
  assert.equal(p.purchases.length, 0);
  const failureCase = book.failure_cases.find((c) => c.state === "payment_confirming");
  assert.ok(failureCase?.resolved_at);
  assert.match(failureCase.resolution ?? "", /no payment was taken/);
});

// ——— grant_pending (criterion 7) ———

/** A settled purchase whose bridge grant cannot run (it stands
 *  refunded), with an attempt whose effects are outstanding — the
 *  S5 fixture shape, driven at the state this time. */
const grantPendingFixture = () => {
  const ctx = setup();
  const { r, book } = ctx;
  const p = listBuyer(r, "a@example.com");
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  refundPurchase(r, p.person_id, buy.purchase_id, T0);
  const attempt: CheckoutAttempt = {
    attempt_id: "attempt-manual", business_id: r.business_id,
    person_id: p.person_id, account_id: p.account_ids[0],
    product: "package", product_kind: "flagship_package",
    resolved: { product: "package", price: 1200, list_price: 1200, state: "list", reason: "fixture" },
    door: "list", window_reference: null,
    idempotency_key: `${r.business_id}:attempt-manual`, provider: "fake",
    provider_session_id: "fake_cs_manual", session_url: null,
    status: "settled", created_at: iso(T0),
    settled_purchase_id: buy.purchase_id, settled_provider_transaction_id: "fake_txn_manual",
    referral_done: false, bridge_granted: false,
    credit_plan: null, provider_amount: 1200, credit_spent: true, // no credit on this fixture attempt
  };
  book.attempts.push(attempt);
  return { ...ctx, p, buy, attempt };
};

test("grant_pending: a failed grant stands the record in the state with an incident case; the retry completes it, no operator edit", () => {
  const { r, book, buy, attempt } = grantPendingFixture();

  const first = runSettlementEffects(book, r, attempt, T0);
  assert.deepEqual(first.failed, ["bridge grant"]);
  assert.equal(buy.failure_state, "grant_pending"); // the record SHOWS the state
  assert.ok(buy.events.some((e) => e.type === "grant_pending"));
  const incident = book.failure_cases.find((c) => c.state === "grant_pending");
  assert.ok(incident); // the incident exists — visible to the monthly close
  assert.equal(incident.resolved_at, null);
  assert.equal(failureCaseView(incident).headline,
    "Your payment went through — we're finishing setting up your purchase.");

  // The cause is corrected at the source; the RETRY — not an edit
  // to the record — completes the grant and clears the state.
  buy.refunded_at = null;
  buy.fulfilment_state = "fulfilled";
  const second = retrySettlementEffects(book, r, attempt.attempt_id, T0);
  assert.deepEqual(second.failed, []);
  assert.equal(buy.failure_state, null);
  assert.ok(buy.events.some((e) => e.type === "grant_completed"));
  assert.ok(incident.resolved_at);
  assert.equal(buy.entitlements.length, 4); // exactly one set, granted by the retry
});

// ——— amount_mismatch (criterion 8) ———

test("amount_mismatch: the record stands in the state, nothing grants, the window is not consumed, the case routes by the difference", async () => {
  const { r, book, fake } = setup();
  const p = createAccount(r, "acct-w@example.com", "w@example.com", T0); // window open, $763
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0 + DAY, { base_url: BASE });
  const res = await deliver(book, r, fake, settleEvent(fake, attempt, { amount_minor: 76200 }), T0 + DAY);
  assert.equal(res.outcome, "amount_mismatch");

  const buy = res.purchase!;
  assert.equal(buy.failure_state, "amount_mismatch");
  assert.equal(buy.amount_paid, 762); // what actually moved
  assert.equal(buy.entitlements.length, 0); // nothing granted
  assert.equal(buy.credit_basis, null);
  assert.equal(buy.fulfilment_state, "resolution_pending");
  assert.equal(p.window?.consumed_at, null); // the price was never honoured, so the window stands
  assert.equal(p.membership, null);

  const failureCase = book.failure_cases.find((c) => c.state === "amount_mismatch");
  assert.ok(failureCase);
  assert.equal(failureCase.routed_to_tier, "desk"); // a $1 difference routes to the desk tier
  const view = failureCaseView(failureCase);
  assert.match(view.detail, /\$763/);
  assert.match(view.detail, /\$762/);
});

test("amount_mismatch routes a large difference to the owner tier", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  // $1,200 expected, $800 settled: a $400 difference — above the
  // manager tier's cap, so the matrix routes it to the owner.
  await deliver(book, r, fake, settleEvent(fake, attempt, { amount_minor: 80000 }), T0);
  const failureCase = book.failure_cases.find((c) => c.state === "amount_mismatch");
  assert.equal(failureCase?.routed_to_tier, "owner");
});

test("amount_mismatch remedy — refund: the full settled amount is recorded for the rail and the case resolves", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  const res = await deliver(book, r, fake, settleEvent(fake, attempt, { amount_minor: 119900 }), T0);
  const failureCase = book.failure_cases.find((c) => c.state === "amount_mismatch")!;

  const out = resolveAmountMismatch(book, r, failureCase.case_id, "refund_settled_amount", T0 + DAY);
  assert.equal(out.remedy_record?.amount, 1199);
  assert.equal(out.remedy_record?.status, "recorded"); // execution is S7's rail
  assert.equal(out.remedy_record?.provider_transaction_id, res.purchase!.provider_transaction_id);
  assert.ok(failureCase.resolved_at);
  assert.ok(res.purchase!.events.some((e) => e.type === "amount_mismatch_resolved"));
  // The record keeps the state until the rail executes the refund
  // and closes it — the case (the decision) is what resolved here.
  assert.equal(res.purchase!.failure_state, "amount_mismatch");
});

test("amount_mismatch remedy — complete at the entitled price: the purchase completes, the excess is refunded, the basis is set once", async () => {
  const { r, book, fake } = setup();
  const p = createAccount(r, "acct-w@example.com", "w@example.com", T0); // window open, $763
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0 + DAY, { base_url: BASE });
  const res = await deliver(book, r, fake, settleEvent(fake, attempt, { amount_minor: 80000 }), T0 + DAY);
  const buy = res.purchase!;
  const failureCase = book.failure_cases.find((c) => c.state === "amount_mismatch")!;

  // Persist the mismatch record first: the completion then sets
  // credit_basis under the store's fill-once guard (S6's amendment).
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ps-s6-store-"));
  new FilePurchaseStore(dir).saveRegistry(r);

  const out = resolveAmountMismatch(book, r, failureCase.case_id, "complete_at_entitled_price", T0 + 2 * DAY);
  assert.deepEqual(out.failed_effects, []);
  assert.equal(buy.failure_state, null);
  assert.equal(buy.fulfilment_state, "fulfilled");
  assert.equal(buy.credit_basis, 763); // the entitled amount — set exactly once
  assert.equal(buy.credit_state, "pending_retest");
  assert.equal(buy.guarantee_state, "in_block");
  assert.deepEqual(
    buy.entitlements.map((x) => x.kind).sort(),
    ["free_side_plan", "host_unlock", "premium_months", "program_ownership"],
  );
  assert.ok(p.window?.consumed_at); // the honoured price consumed its window
  assert.equal(out.remedy_record?.amount, 37); // the $800 − $763 excess, refunded via the rail
  assert.ok(failureCase.resolved_at);
  assert.ok(buy.events.some((e) => e.type === "amount_mismatch_resolved"));

  new FilePurchaseStore(dir).saveRegistry(r); // the fill-once guard lets the completed record persist
});

test("amount_mismatch remedy — completing an underpayment is refused; the refund remedy stands instead", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  await deliver(book, r, fake, settleEvent(fake, attempt, { amount_minor: 119900 }), T0);
  const failureCase = book.failure_cases.find((c) => c.state === "amount_mismatch")!;
  assert.throws(
    () => resolveAmountMismatch(book, r, failureCase.case_id, "complete_at_entitled_price", T0 + DAY),
    /does not cover the entitled/,
  );
  assert.equal(failureCase.resolved_at, null); // the refusal recorded nothing — the case still stands
});

// ——— Duplicate charge (§6.4) ———

test("duplicate charge: a second settlement for one intent grants nothing twice and records a full refund of the duplicate", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  const first = await deliver(book, r, fake, settleEvent(fake, attempt), T0);
  assert.equal(first.outcome, "settled");

  const dup = await deliver(book, r, fake,
    settleEvent(fake, attempt, { event_id: "fake_evt_dup", transaction_id: "fake_txn_second" }), T0 + 60_000);
  assert.equal(dup.outcome, "duplicate_charge");
  assert.equal(p.purchases.length, 1); // one purchase, one entitlement set
  assert.equal(p.purchases[0].entitlements.length, 4);
  assert.ok(p.purchases[0].events.some((e) => e.type === "duplicate_charge_detected"));

  const failureCase = book.failure_cases.find((c) => c.state === "duplicate_charge");
  assert.ok(failureCase);
  const remedy = book.refund_remedies.find((x) => x.remedy_id === failureCase.remedy_id);
  assert.equal(remedy?.amount, 1200); // the duplicate, in full
  assert.equal(remedy?.provider_transaction_id, "fake_txn_second"); // against the DUPLICATE charge
  assert.equal(remedy?.status, "recorded"); // S7's rail executes it
  assert.equal(failureCaseView(failureCase).headline,
    "You were charged twice for the same purchase — the second charge is being refunded.");
});

// ——— Window void at settlement (S5's remedy, built) ———

test("window void at settlement: nothing grants, the attempt is refused, and the charge's full refund is recorded", async () => {
  const { r, book, fake } = setup();
  const first = createAccount(r, "acct-farmer@example.com", "farmer@example.com", T0);
  checkout(r, first.person_id, "package", "card-farm", T0 + DAY); // window consumed on card-farm

  const second = createAccount(r, "acct-2", "farmer-alt@example.com", T0 + 2 * DAY);
  second.emails.push("farmer@example.com"); // the spine's shared-email signal, as in checkout.test
  const { attempt } = await beginCheckout(book, r, fake, second.person_id, "package", T0 + 2 * DAY, { base_url: BASE });
  assert.equal(attempt.resolved.state, "window");

  const res = await deliver(book, r, fake,
    settleEvent(fake, attempt, { payment_identity_id: "card-farm" }), T0 + 2 * DAY);
  assert.equal(res.outcome, "window_void_refused");
  assert.equal(second.purchases.length, 0);
  assert.equal(attempt.status, "refused");
  const failureCase = book.failure_cases.find((c) => c.state === "window_void");
  assert.ok(failureCase);
  const remedy = book.refund_remedies.find((x) => x.remedy_id === failureCase.remedy_id);
  assert.equal(remedy?.amount, 763); // the voided charge, refunded in full
  assert.equal(failureCaseView(failureCase).headline, "This payment is being refunded in full.");
});

// ——— The bridge window-close sweep (S4 open item 5) ———

test("window-close sweep: an open bridge window past its close expires and the ledger mirrors it; redeemed and unexpired windows stand", async () => {
  const r = createRegistry();
  const p = listBuyer(r, "a@example.com");
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  grantBridgeEntitlements(r, p.person_id, buy.purchase_id, T0);
  openCreditWindowAtFirstRetest(p, buy, iso(T0));
  assert.equal(buy.credit_state, "open");
  const closesAt = new Date(buy.credit_window_closes_at!).getTime();

  const q = listBuyer(r, "b@example.com");
  const buy2 = checkout(r, q.person_id, "package", "card-2", T0).purchase;
  grantBridgeEntitlements(r, q.person_id, buy2.purchase_id, T0);
  openCreditWindowAtFirstRetest(q, buy2, iso(T0));
  redeemBridgeCredit(r, q.person_id, buy2.purchase_id, "purchase-annual-1", T0 + DAY);
  assert.equal(buy2.credit_state, "redeemed");

  const book = createCheckoutBook();
  const fake = new FakePaymentsAdapter("s");
  const early = await runFailureSweep(book, r, fake, closesAt - DAY);
  assert.deepEqual(early.expired_window_purchase_ids, []); // not yet
  assert.equal(buy.credit_state, "open");
  const late = await runFailureSweep(book, r, fake, closesAt + DAY);
  assert.deepEqual(late.expired_window_purchase_ids, [buy.purchase_id]);
  assert.equal(buy.credit_state, "expired");
  assert.ok(buy.events.some((e) => e.type === "credit_window_expired"));
  const entry = p.credits.find((c) => c.type === "bridge");
  assert.equal(entry?.status, "expired"); // the ledger renders the same fact
  assert.equal(buy2.credit_state, "redeemed"); // a redeemed window never expires
});

// ——— The sweep as one pass ———

test("the failure sweep re-checks a stale confirming payment and retries a pending grant in one pass", async () => {
  const fixture = grantPendingFixture();
  const { r, book, fake, buy, attempt } = fixture;
  const first = runSettlementEffects(book, r, attempt, T0);
  assert.deepEqual(first.failed, ["bridge grant"]); // grant_pending stands

  const p2 = listBuyer(r, "c@example.com");
  const begun = await beginCheckout(book, r, fake, p2.person_id, "package", T0, { base_url: BASE });
  markPaymentConfirming(book, begun.attempt.attempt_id, T0);
  fake.setSessionOutcome(begun.attempt.provider_session_id, {
    status: "complete", payment_status: "paid",
    provider_transaction_id: "fake_txn_sweep", amount_minor: 120000,
    currency: "USD", payment_identity_id: "card-9",
  });

  // Repair the grant's cause, then sweep past the re-check age.
  buy.refunded_at = null;
  buy.fulfilment_state = "fulfilled";
  const summary = await runFailureSweep(book, r, fake, T0 + 16 * 60_000);
  assert.deepEqual(summary.rechecked, [{ attempt_id: begun.attempt.attempt_id, outcome: "settled" }]);
  assert.deepEqual(summary.grant_retries, [{ attempt_id: attempt.attempt_id, failed: [] }]);
  assert.equal(buy.failure_state, null);
  assert.equal(p2.purchases.length, 1);
});

// ——— Plain language, everywhere the buyer reads ———

test("every failure view and resolution is plain language: no internal vocabulary, no tenancy wording", async () => {
  const { r, book, fake } = setup();
  // One case of each state, built through the real flows.
  const a = listBuyer(r, "a@example.com");
  const attA = await beginCheckout(book, r, fake, a.person_id, "package", T0, { base_url: BASE });
  expireStaleAttempts(book, T0 + 31 * 60_000); // abandoned

  const b = listBuyer(r, "b@example.com");
  const attB = await beginCheckout(book, r, fake, b.person_id, "package", T0, { base_url: BASE });
  await deliver(book, r, fake, failedEvent(fake, attB.attempt, "fake_evt_f1"), T0); // declined

  const c = listBuyer(r, "c@example.com");
  const attC = await beginCheckout(book, r, fake, c.person_id, "package", T0, { base_url: BASE });
  markPaymentConfirming(book, attC.attempt.attempt_id, T0); // payment_confirming

  const fixture = grantPendingFixture(); // grant_pending (its own book — scanned below too)
  runSettlementEffects(fixture.book, fixture.r, fixture.attempt, T0);

  const d = listBuyer(r, "d@example.com");
  const attD = await beginCheckout(book, r, fake, d.person_id, "package", T0, { base_url: BASE });
  await deliver(book, r, fake, settleEvent(fake, attD.attempt, { amount_minor: 119900 }), T0); // amount_mismatch

  const e = listBuyer(r, "e@example.com");
  const attE = await beginCheckout(book, r, fake, e.person_id, "package", T0, { base_url: BASE });
  await deliver(book, r, fake, settleEvent(fake, attE.attempt), T0);
  await deliver(book, r, fake,
    settleEvent(fake, attE.attempt, { event_id: "fake_evt_dup2", transaction_id: "fake_txn_dup2" }), T0); // duplicate_charge

  const farmer1 = createAccount(r, "acct-f1", "f1@example.com", T0);
  checkout(r, farmer1.person_id, "package", "card-farm2", T0 + DAY);
  const farmer2 = createAccount(r, "acct-f2", "f2@example.com", T0 + 2 * DAY);
  farmer2.emails.push("f1@example.com");
  const attF = await beginCheckout(book, r, fake, farmer2.person_id, "package", T0 + 2 * DAY, { base_url: BASE });
  await deliver(book, r, fake, settleEvent(fake, attF.attempt, { payment_identity_id: "card-farm2" }), T0 + 2 * DAY); // window_void

  const allCases = [...book.failure_cases, ...fixture.book.failure_cases];
  assert.deepEqual(
    [...new Set(allCases.map((x) => x.state))].sort(),
    ["abandoned", "amount_mismatch", "declined", "duplicate_charge", "grant_pending", "payment_confirming", "window_void"],
  );
  const text = allCases.flatMap((failureCase) => {
    const v = failureCaseView(failureCase);
    return [v.headline, v.detail, v.action, failureCase.resolution ?? ""];
  }).join("\n");
  assert.doesNotMatch(text, /\brent(al)?\b|\blease\b/i);
  for (const token of [
    "payment_confirming", "grant_pending", "amount_mismatch", "duplicate_charge",
    "window_void", "provider_transaction_id", "failure_state", "credit_state",
    "pending_retest", "bridge_free", "flagship_package", "product_kind",
  ]) {
    assert.ok(!text.includes(token), `failure view leaked internal token ${token}`);
  }
});
