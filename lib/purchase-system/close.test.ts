// S8 tests — reconciliation + the monthly close (spec §6.2.4,
// §5.14; criterion 17). The provider's settlement statement is
// fabricated per test (the feed is an input to the pass — the
// Adapter exposes no settlement listing); every purchase, case,
// dispute, and claim is built through the real flows of S3–S7:
// signed fake-Adapter events, no network, no keys, no database.
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts lib/hero-flow/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/close.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { createAccount, createRegistry, iso } from "./spine";
import { checkout } from "./resolver";
import { FakePaymentsAdapter, type ProviderSession } from "./payments";
import {
  beginCheckout, createCheckoutBook, expireStaleAttempts, markPaymentConfirming,
  receiveWebhook, type CheckoutAttempt, type CheckoutBook,
} from "./checkout-flow";
import {
  buildMonthlyClose, renderMonthlyClose, runReconciliation, runScheduledClosePass,
  type MonthlyCloseInput, type ProviderSettlement,
} from "./close";
import {
  claimGuarantee, createGuaranteeBook, evaluateGuarantee,
  type GuaranteeBook, type TrainingEvidence,
} from "./guarantee";
import type { Person, PurchaseRecord, Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;
const BASE = "https://preview.example.test";
const DEC: MonthlyCloseInput = {
  period_start: "2026-12-01T00:00:00Z", period_end: "2027-01-01T00:00:00Z", settlements: [],
};

const setup = () => ({
  r: createRegistry(),
  book: createCheckoutBook(),
  gbook: createGuaranteeBook(),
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

/** Settle one buyer cleanly through the wired flow; returns the purchase. */
async function settleClean(
  ctx: ReturnType<typeof setup>, email: string, at = T0,
): Promise<{ person: Person; attempt: CheckoutAttempt; purchase: PurchaseRecord }> {
  const person = listBuyer(ctx.r, email, at);
  const { attempt } = await beginCheckout(ctx.book, ctx.r, ctx.fake, person.person_id, "package", at, { base_url: BASE });
  const res = await deliver(ctx.book, ctx.r, ctx.fake, settleEvent(ctx.fake, attempt), at);
  assert.equal(res.outcome, "settled");
  const purchase = person.purchases.find((x) => x.purchase_id === attempt.settled_purchase_id);
  assert.ok(purchase);
  return { person, attempt, purchase };
}

/** The provider statement row for a settled purchase, as the
 *  provider's own report would carry it. */
const statementRow = (purchase: PurchaseRecord, attempt?: CheckoutAttempt): ProviderSettlement => ({
  provider_transaction_id: purchase.provider_transaction_id ?? "",
  provider_session_id: attempt?.provider_session_id ?? null,
  amount: purchase.amount_paid,
  currency: purchase.currency,
  settled_at: purchase.purchased_at,
});

const closeFor = (
  ctx: ReturnType<typeof setup>, settlements: ProviderSettlement[],
  over: Partial<MonthlyCloseInput> = {}, now = T0 + DAY,
) => {
  const input: MonthlyCloseInput = { ...DEC, settlements, ...over };
  const reconciliation = runReconciliation(ctx.book, ctx.r, settlements, now);
  return buildMonthlyClose(ctx.book, ctx.r, ctx.gbook, input, reconciliation, now);
};

// ——— Reconciliation: the clean tie-out (criterion 17's zero gaps) ———

test("reconciliation: a clean book ties out — every settlement matched, every credit traced, zero gaps", async () => {
  const ctx = setup();
  const a = await settleClean(ctx, "a@example.com");
  const b = await settleClean(ctx, "b@example.com");
  const settlements = [statementRow(a.purchase, a.attempt), statementRow(b.purchase, b.attempt)];

  const recon = runReconciliation(ctx.book, ctx.r, settlements, T0 + DAY);
  assert.equal(recon.exceptions.length, 0);
  assert.equal(recon.unexplained_gaps, 0);
  assert.equal(recon.settlements_checked, 2);
  assert.equal(recon.matched_settlements, 2);
  assert.equal(recon.matched_records, 2);
  assert.equal(recon.records_checked, 2);
  assert.ok(recon.credits_checked >= 2); // the two bridge entries, traced to their purchases

  const close = closeFor(ctx, settlements);
  assert.equal(close.totals.settled_amount, 2400);
  assert.equal(close.totals.recorded_amount, 2400);
  assert.equal(close.unexplained_gaps, 0);
  assert.match(renderMonthlyClose(close), /Everything ties/);
});

// ——— Reconciliation: the gap shapes ———

test("reconciliation: a settlement with no record and no attempt is an unexplained gap", async () => {
  const ctx = setup();
  const a = await settleClean(ctx, "a@example.com");
  const settlements = [
    statementRow(a.purchase, a.attempt),
    { provider_transaction_id: "fake_txn_never_seen", provider_session_id: null, amount: 500, currency: "USD", settled_at: iso(T0) },
  ];
  const recon = runReconciliation(ctx.book, ctx.r, settlements, T0 + DAY);
  assert.equal(recon.unexplained_gaps, 1);
  assert.equal(recon.exceptions[0].kind, "settlement_without_record");
  assert.equal(recon.exceptions[0].amount, 500);
  assert.equal(recon.exceptions[0].requires_ruling, false);
});

test("reconciliation: a record the provider statement omits is a gap in the other direction", async () => {
  const ctx = setup();
  const a = await settleClean(ctx, "a@example.com");
  const b = await settleClean(ctx, "b@example.com");
  const recon = runReconciliation(ctx.book, ctx.r, [statementRow(a.purchase, a.attempt)], T0 + DAY);
  assert.equal(recon.unexplained_gaps, 1);
  assert.equal(recon.exceptions[0].kind, "record_without_settlement");
  assert.equal(recon.exceptions[0].purchase_id, b.purchase.purchase_id);
});

test("reconciliation: money that moved on an already-closed checkout surfaces as an exception requiring a ruling", async () => {
  const ctx = setup();
  const person = listBuyer(ctx.r, "late@example.com");
  const { attempt } = await beginCheckout(ctx.book, ctx.r, ctx.fake, person.person_id, "package", T0, { base_url: BASE });
  expireStaleAttempts(ctx.book, T0 + 31 * 60_000); // the checkout closes unpaid
  assert.equal(attempt.status, "abandoned");

  // The settlement arrives anyway — S5/S6 log it already_final and
  // grant nothing. The money, however, moved.
  const res = await deliver(ctx.book, ctx.r, ctx.fake, settleEvent(ctx.fake, attempt), T0 + 32 * 60_000);
  assert.equal(res.outcome, "already_final");
  assert.equal(person.purchases.length, 0);

  const settlements: ProviderSettlement[] = [{
    provider_transaction_id: `fake_txn_${attempt.provider_session_id}`,
    provider_session_id: attempt.provider_session_id,
    amount: attempt.resolved.price, currency: "USD", settled_at: iso(T0 + 32 * 60_000),
  }];
  const recon = runReconciliation(ctx.book, ctx.r, settlements, T0 + DAY);
  assert.equal(recon.unexplained_gaps, 1);
  assert.equal(recon.exceptions[0].kind, "settlement_after_attempt_closed");
  assert.equal(recon.exceptions[0].requires_ruling, true);
  assert.equal(recon.exceptions[0].amount, attempt.resolved.price);

  const rendered = renderMonthlyClose(closeFor(ctx, settlements));
  assert.match(rendered, /already closed — this needs a decision/);
});

test("reconciliation: a duplicated statement row is an exception, and its money is never counted twice", async () => {
  const ctx = setup();
  const a = await settleClean(ctx, "a@example.com");
  const row = statementRow(a.purchase, a.attempt);
  const recon = runReconciliation(ctx.book, ctx.r, [row, { ...row }], T0 + DAY);
  assert.equal(recon.settlement_rows, 2);
  assert.equal(recon.settlements_checked, 1);
  assert.equal(recon.unexplained_gaps, 1);
  assert.equal(recon.exceptions[0].kind, "duplicate_settlement");

  const close = closeFor(ctx, [row, { ...row }]);
  assert.equal(close.totals.settled_count, 1);
  assert.equal(close.totals.settled_amount, a.purchase.amount_paid);
});

test("reconciliation: a duplicate charge's second settlement is explained by its case — not a gap", async () => {
  const ctx = setup();
  const a = await settleClean(ctx, "a@example.com");
  const dup = await deliver(ctx.book, ctx.r, ctx.fake,
    settleEvent(ctx.fake, a.attempt, { event_id: "fake_evt_dup_s8", transaction_id: "fake_txn_dup_s8" }), T0);
  assert.equal(dup.outcome, "duplicate_charge");

  const settlements = [
    statementRow(a.purchase, a.attempt),
    { provider_transaction_id: "fake_txn_dup_s8", provider_session_id: a.attempt.provider_session_id, amount: a.purchase.amount_paid, currency: "USD", settled_at: iso(T0) },
  ];
  const recon = runReconciliation(ctx.book, ctx.r, settlements, T0 + DAY);
  assert.equal(recon.unexplained_gaps, 0);
  assert.equal(recon.explained_settlements, 1);

  // The close lists the incident and the refund still owed.
  const close = closeFor(ctx, settlements);
  assert.ok(close.incidents.some((i) => i.state === "duplicate_charge"));
  assert.equal(close.totals.refunds_still_owed_count, 1);
  assert.equal(close.totals.refunds_still_owed_amount, a.purchase.amount_paid);
});

test("reconciliation: an amount-mismatch record ties to its settlement, its case explaining the snapshot difference", async () => {
  const ctx = setup();
  const person = listBuyer(ctx.r, "mm@example.com");
  const { attempt } = await beginCheckout(ctx.book, ctx.r, ctx.fake, person.person_id, "package", T0, { base_url: BASE });
  const res = await deliver(ctx.book, ctx.r, ctx.fake,
    settleEvent(ctx.fake, attempt, { amount_minor: Math.round(attempt.resolved.price * 100) + 500 }), T0);
  assert.equal(res.outcome, "amount_mismatch");
  const purchase = person.purchases[0];
  assert.equal(purchase.amount_paid, attempt.resolved.price + 5); // what actually moved

  const recon = runReconciliation(ctx.book, ctx.r, [statementRow(purchase, attempt)], T0 + DAY);
  assert.equal(recon.unexplained_gaps, 0);
  assert.equal(recon.matched_settlements, 1);

  const close = closeFor(ctx, [statementRow(purchase, attempt)]);
  const incident = close.incidents.find((i) => i.state === "amount_mismatch");
  assert.ok(incident);
  assert.equal(incident.expected_amount, attempt.resolved.price);
  assert.equal(incident.settled_amount, attempt.resolved.price + 5);
});

test("reconciliation: a credit that cannot trace to its source is an exception", async () => {
  const ctx = setup();
  const a = await settleClean(ctx, "a@example.com");
  a.person.credits.push({
    credit_id: "credit-orphan", type: "manual", amount: 40, status: "vested",
    reason: "A credit with no recorded source.", created_at: iso(T0), vested_at: iso(T0),
    source_ref: null, expires_at: null, authority_tier: null, issued_by: null,
    restricted_to: null, pair_person_id: null, pair_event_key: null,
    held_amount: 0, held_attempt_id: null, spent_amount: 0,
  });
  const bridgeEntry = a.person.credits.find((c) => c.type === "bridge");
  assert.ok(bridgeEntry);
  bridgeEntry.amount += 1; // the entry no longer matches its purchase's basis

  const recon = runReconciliation(ctx.book, ctx.r, [statementRow(a.purchase, a.attempt)], T0 + DAY);
  const kinds = recon.exceptions.map((e) => e.kind).sort();
  assert.deepEqual(kinds, ["credit_without_source", "credit_without_source"]);
});

test("reconciliation: a chargeback standing on an amount-mismatch record is detected — and nothing is improvised", async () => {
  const ctx = setup();
  const person = listBuyer(ctx.r, "both@example.com");
  const { attempt } = await beginCheckout(ctx.book, ctx.r, ctx.fake, person.person_id, "package", T0, { base_url: BASE });
  const res = await deliver(ctx.book, ctx.r, ctx.fake,
    settleEvent(ctx.fake, attempt, { amount_minor: Math.round(attempt.resolved.price * 100) - 1000 }), T0);
  assert.equal(res.outcome, "amount_mismatch");
  const purchase = person.purchases[0];

  const opened = await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackOpenedEvent({
    transaction_id: purchase.provider_transaction_id ?? "",
    dispute_id: "fake_dp_both", amount_minor: Math.round(purchase.amount_paid * 100),
    currency: "USD", deadline: iso(T0 + 7 * DAY),
  }), T0 + DAY);
  assert.equal(opened.outcome, "chargeback_opened");
  assert.equal(purchase.chargeback?.status, "open");
  assert.equal(purchase.failure_state, "amount_mismatch"); // the mismatch machinery still stands — untouched

  const recon = runReconciliation(ctx.book, ctx.r, [statementRow(purchase, attempt)], T0 + 2 * DAY);
  const hit = recon.exceptions.find((e) => e.kind === "chargeback_on_amount_mismatch");
  assert.ok(hit);
  assert.equal(hit.requires_ruling, true);
  assert.equal(hit.purchase_id, purchase.purchase_id);
});

// ——— The monthly close's own listings ———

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

test("monthly close: a settled guarantee claim shows as an outcome, its unpaid payout as an owed line", async () => {
  const ctx = setup();
  const p = createAccount(ctx.r, "acct-g", "g@example.com", T0);
  const purchase = checkout(ctx.r, p.person_id, "package", "card-g", T0 + DAY).purchase; // $763 in-window
  const ev = flatEvidence(T0 + 42 * DAY); // retest result lands Jan 21, 2027
  assert.equal(evaluateGuarantee(ctx.gbook, p, purchase.purchase_id, ev, T0 + 43 * DAY).status, "eligible");
  const claim = claimGuarantee(ctx.r, ctx.gbook, p.person_id, purchase.purchase_id, ev, T0 + 43 * DAY);
  assert.equal(claim.status, "settled");
  assert.equal(claim.payout_status, "pending");

  const jan: MonthlyCloseInput = {
    period_start: "2027-01-01T00:00:00Z", period_end: "2027-02-01T00:00:00Z", settlements: [],
  };
  const recon = runReconciliation(ctx.book, ctx.r, [], T0 + 44 * DAY);
  const close = buildMonthlyClose(ctx.book, ctx.r, ctx.gbook, jan, recon, T0 + 44 * DAY);
  assert.equal(close.guarantee_outcomes.length, 1);
  assert.equal(close.guarantee_outcomes[0].purchase_id, purchase.purchase_id);
  assert.equal(close.totals.guarantee_payouts_pending_count, 1);
  assert.equal(close.totals.guarantee_payouts_count, 0);
  const rendered = renderMonthlyClose(close);
  assert.match(rendered, /Guarantee refunds settled but not yet paid: 1/);
  assert.match(rendered, /waiting to be paid/);
});

test("monthly close: the log cross-check flag lists a flat-retest claim whose logs progressed — and only that mismatch", async () => {
  const ctx = setup();
  const p = createAccount(ctx.r, "acct-x", "x@example.com", T0);
  const purchase = checkout(ctx.r, p.person_id, "package", "card-x", T0 + DAY).purchase;
  const ev = flatEvidence(T0 + 42 * DAY);
  assert.equal(evaluateGuarantee(ctx.gbook, p, purchase.purchase_id, ev, T0 + 43 * DAY).status, "eligible");

  const jan = (signals: Record<string, boolean>): MonthlyCloseInput => ({
    period_start: "2027-01-01T00:00:00Z", period_end: "2027-02-01T00:00:00Z",
    settlements: [], log_progress_by_purchase: signals,
  });
  const recon = runReconciliation(ctx.book, ctx.r, [], T0 + 44 * DAY);

  const flagged = buildMonthlyClose(ctx.book, ctx.r, ctx.gbook, jan({ [purchase.purchase_id]: true }), recon, T0 + 44 * DAY);
  assert.equal(flagged.cross_check_flags.length, 1);
  assert.equal(flagged.cross_check_flags[0].purchase_id, purchase.purchase_id);
  assert.match(renderMonthlyClose(flagged), /For the monthly review only/);

  // Flat logs + flat retest is consistent — no flag. No signal at
  // all — no flag either: the close never assumes the second leg.
  const flat = buildMonthlyClose(ctx.book, ctx.r, ctx.gbook, jan({ [purchase.purchase_id]: false }), recon, T0 + 44 * DAY);
  assert.equal(flat.cross_check_flags.length, 0);
  const silent = buildMonthlyClose(ctx.book, ctx.r, ctx.gbook, jan({}), recon, T0 + 44 * DAY);
  assert.equal(silent.cross_check_flags.length, 0);
});

test("monthly close: a payment that waited on confirmation and then landed is listed as a resolution", async () => {
  const ctx = setup();
  const person = listBuyer(ctx.r, "conf@example.com");
  const { attempt } = await beginCheckout(ctx.book, ctx.r, ctx.fake, person.person_id, "package", T0, { base_url: BASE });
  markPaymentConfirming(ctx.book, attempt.attempt_id, T0);
  const res = await deliver(ctx.book, ctx.r, ctx.fake, settleEvent(ctx.fake, attempt), T0 + 5 * 60_000);
  assert.equal(res.outcome, "settled");

  const purchase = person.purchases[0];
  const close = closeFor(ctx, [statementRow(purchase, attempt)]);
  assert.equal(close.payment_confirming_resolutions.length, 1);
  assert.ok(close.incidents.some((i) => i.state === "payment_confirming" && i.still_open === false));
  assert.match(renderMonthlyClose(close), /waited on confirmation and then completed on their own: 1/);
});

test("monthly close: chargebacks and absorbed costs are listed with their amounts", async () => {
  const ctx = setup();
  const a = await settleClean(ctx, "cb@example.com");
  const opened = await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackOpenedEvent({
    transaction_id: a.purchase.provider_transaction_id ?? "",
    dispute_id: "fake_dp_close", amount_minor: Math.round(a.purchase.amount_paid * 100),
    currency: "USD", deadline: iso(T0 + 7 * DAY),
  }), T0 + DAY);
  assert.equal(opened.outcome, "chargeback_opened");

  // A D6-shaped cost event, recorded the way S7 records it (its
  // mechanics are proven in refunds.test.ts; the close lists it).
  ctx.book.cost_events.push({
    cost_event_id: "cost-test-1", business_id: ctx.r.business_id,
    kind: "referral_reward_kept_after_chargeback",
    person_id: a.person.person_id, source_purchase_id: a.purchase.purchase_id,
    amount: 269, detail: "fixture", at: iso(T0 + DAY),
  });
  ctx.book.cost_seq += 1;

  const close = closeFor(ctx, [statementRow(a.purchase, a.attempt)]);
  assert.equal(close.chargebacks.length, 1);
  assert.equal(close.chargebacks[0].status, "open");
  assert.equal(close.chargebacks[0].deadline, iso(T0 + 7 * DAY));
  assert.equal(close.totals.cost_events_count, 1);
  assert.equal(close.totals.cost_events_amount, 269);
  const rendered = renderMonthlyClose(close);
  assert.match(rendered, /Payment disputes/);
  assert.match(rendered, /evidence deadline is 2026-12-17/);
  assert.match(rendered, /\$269 — a referral reward that stays with the member/);
});

// ——— The scheduled runner: sweep → rail → reconcile → close ———

test("scheduled pass: the sweep settles a confirming payment, the rail pays a recorded refund, and the close reads the result", async () => {
  const ctx = setup();
  // A duplicate charge leaves a refund recorded for the rail.
  const a = await settleClean(ctx, "run@example.com");
  const dup = await deliver(ctx.book, ctx.r, ctx.fake,
    settleEvent(ctx.fake, a.attempt, { event_id: "fake_evt_dup_run", transaction_id: "fake_txn_dup_run" }), T0);
  assert.equal(dup.outcome, "duplicate_charge");

  // A second buyer stands in payment_confirming; the provider's
  // own record says the money landed.
  const person2 = listBuyer(ctx.r, "conf2@example.com");
  const begun = await beginCheckout(ctx.book, ctx.r, ctx.fake, person2.person_id, "package", T0, { base_url: BASE });
  markPaymentConfirming(ctx.book, begun.attempt.attempt_id, T0);
  ctx.fake.setSessionOutcome(begun.attempt.provider_session_id, {
    status: "complete", payment_status: "paid",
    provider_transaction_id: "fake_txn_recheck_run", amount_minor: Math.round(begun.attempt.resolved.price * 100),
    currency: "USD", payment_identity_id: "card-fake-1",
  });

  const settlements: ProviderSettlement[] = [
    statementRow(a.purchase, a.attempt),
    { provider_transaction_id: "fake_txn_dup_run", provider_session_id: a.attempt.provider_session_id, amount: a.purchase.amount_paid, currency: "USD", settled_at: iso(T0) },
    { provider_transaction_id: "fake_txn_recheck_run", provider_session_id: begun.attempt.provider_session_id, amount: begun.attempt.resolved.price, currency: "USD", settled_at: iso(T0 + 16 * 60_000) },
  ];
  const pass = await runScheduledClosePass(ctx.book, ctx.r, ctx.gbook, ctx.fake,
    { ...DEC, settlements }, T0 + 16 * 60_000);

  assert.deepEqual(pass.sweep.rechecked, [{ attempt_id: begun.attempt.attempt_id, outcome: "settled" }]);
  assert.equal(person2.purchases.length, 1);
  assert.deepEqual(pass.rail.executed.length, 1); // the duplicate's refund went back
  assert.equal(pass.reconciliation.unexplained_gaps, 0);
  assert.equal(pass.close.totals.refunds_executed_amount, a.purchase.amount_paid);
  assert.equal(pass.close.totals.refunds_still_owed_count, 0);
  assert.equal(pass.close.totals.recorded_count, 2);
  assert.match(pass.rendered, /Everything ties/);
});

// ——— Plain language: the rendered close, scanned like the buyer surfaces ———

test("the rendered close is plain language: no internal vocabulary, no tenancy wording", async () => {
  const ctx = setup();
  // One of each reachable shape, built through the real flows.
  const a = await settleClean(ctx, "scan-a@example.com");
  await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackOpenedEvent({
    transaction_id: a.purchase.provider_transaction_id ?? "",
    dispute_id: "fake_dp_scan", amount_minor: Math.round(a.purchase.amount_paid * 100),
    currency: "USD", deadline: iso(T0 + 7 * DAY),
  }), T0 + DAY); // a standing dispute

  const bPerson = listBuyer(ctx.r, "scan-b@example.com");
  const bBegun = await beginCheckout(ctx.book, ctx.r, ctx.fake, bPerson.person_id, "package", T0, { base_url: BASE });
  await deliver(ctx.book, ctx.r, ctx.fake,
    settleEvent(ctx.fake, bBegun.attempt, { amount_minor: Math.round(bBegun.attempt.resolved.price * 100) - 1000 }), T0); // mismatch
  const bPurchase = bPerson.purchases[0];
  await deliver(ctx.book, ctx.r, ctx.fake, ctx.fake.chargebackOpenedEvent({
    transaction_id: bPurchase.provider_transaction_id ?? "",
    dispute_id: "fake_dp_scan_b", amount_minor: Math.round(bPurchase.amount_paid * 100),
    currency: "USD", deadline: iso(T0 + 7 * DAY),
  }), T0 + DAY); // dispute on the mismatch — the double-touch exception

  const cPerson = listBuyer(ctx.r, "scan-c@example.com");
  const cBegun = await beginCheckout(ctx.book, ctx.r, ctx.fake, cPerson.person_id, "package", T0, { base_url: BASE });
  expireStaleAttempts(ctx.book, T0 + 31 * 60_000); // abandoned incident
  await deliver(ctx.book, ctx.r, ctx.fake, settleEvent(ctx.fake, cBegun.attempt), T0 + 32 * 60_000); // money on the closed checkout

  const dPerson = listBuyer(ctx.r, "scan-d@example.com");
  const dBegun = await beginCheckout(ctx.book, ctx.r, ctx.fake, dPerson.person_id, "package", T0, { base_url: BASE });
  await deliver(ctx.book, ctx.r, ctx.fake,
    ctx.fake.buildEvent({ id: "fake_evt_scan_failed", type: "payment_failed", data: { session_id: dBegun.attempt.provider_session_id } }), T0); // declined

  const e = await settleClean(ctx, "scan-e@example.com");
  await deliver(ctx.book, ctx.r, ctx.fake,
    settleEvent(ctx.fake, e.attempt, { event_id: "fake_evt_scan_dup", transaction_id: "fake_txn_scan_dup" }), T0); // duplicate charge

  const fPerson = listBuyer(ctx.r, "scan-f@example.com");
  const fBegun = await beginCheckout(ctx.book, ctx.r, ctx.fake, fPerson.person_id, "package", T0, { base_url: BASE });
  markPaymentConfirming(ctx.book, fBegun.attempt.attempt_id, T0); // still waiting on confirmation at the close

  const g = createAccount(ctx.r, "acct-scan-g", "scan-g@example.com", T0);
  const gPurchase = checkout(ctx.r, g.person_id, "package", "card-scan-g", T0 + DAY).purchase;
  const ev = flatEvidence(T0 + 42 * DAY);
  evaluateGuarantee(ctx.gbook, g, gPurchase.purchase_id, ev, T0 + 43 * DAY); // an eligible claim for the flag to ride on
  g.credits.push({
    credit_id: "credit-scan-orphan", type: "manual", amount: 25, status: "vested",
    reason: "A credit with no recorded source.", created_at: iso(T0), vested_at: iso(T0),
    source_ref: null, expires_at: null, authority_tier: null, issued_by: null,
    restricted_to: null, pair_person_id: null, pair_event_key: null,
    held_amount: 0, held_attempt_id: null, spent_amount: 0,
  });
  ctx.book.cost_events.push({
    cost_event_id: "cost-scan-1", business_id: ctx.r.business_id,
    kind: "referral_reward_kept_after_chargeback",
    person_id: a.person.person_id, source_purchase_id: a.purchase.purchase_id,
    amount: 269, detail: "fixture", at: iso(T0 + DAY),
  });

  const settlements: ProviderSettlement[] = [
    statementRow(a.purchase, a.attempt),
    statementRow(bPurchase, bBegun.attempt),
    statementRow(e.purchase, e.attempt),
    { provider_transaction_id: "fake_txn_scan_dup", provider_session_id: e.attempt.provider_session_id, amount: e.purchase.amount_paid, currency: "USD", settled_at: iso(T0) },
    { provider_transaction_id: `fake_txn_${cBegun.attempt.provider_session_id}`, provider_session_id: cBegun.attempt.provider_session_id, amount: cBegun.attempt.resolved.price, currency: "USD", settled_at: iso(T0 + 32 * 60_000) },
    { provider_transaction_id: "fake_txn_scan_unknown", provider_session_id: null, amount: 500, currency: "USD", settled_at: iso(T0) },
  ];
  const wide: MonthlyCloseInput = {
    period_start: "2026-12-01T00:00:00Z", period_end: "2027-03-01T00:00:00Z",
    settlements, log_progress_by_purchase: { [gPurchase.purchase_id]: true },
  };
  const recon = runReconciliation(ctx.book, ctx.r, settlements, T0 + 44 * DAY);
  const close = buildMonthlyClose(ctx.book, ctx.r, ctx.gbook, wide, recon, T0 + 44 * DAY);
  const text = renderMonthlyClose(close);

  // The fixture really does exercise the sections being scanned.
  assert.ok(close.incidents.length >= 5);
  assert.ok(close.chargebacks.length >= 2);
  assert.ok(close.cross_check_flags.length >= 1);
  assert.ok(recon.exceptions.some((x) => x.kind === "settlement_after_attempt_closed"));
  assert.ok(recon.exceptions.some((x) => x.kind === "chargeback_on_amount_mismatch"));
  assert.ok(recon.exceptions.some((x) => x.kind === "credit_without_source"));
  assert.ok(recon.exceptions.some((x) => x.kind === "settlement_without_record"));

  assert.doesNotMatch(text, /\brent(al)?\b|\blease\b/i);
  for (const token of [
    "payment_confirming", "grant_pending", "amount_mismatch", "duplicate_charge",
    "window_void", "provider_transaction_id", "failure_state", "credit_state",
    "pending_retest", "bridge_free", "flagship_package", "product_kind",
    "settlement_without_record", "settlement_after_attempt_closed", "record_without_settlement",
    "amount_disagreement", "duplicate_settlement", "record_amount_off_snapshot",
    "credit_without_source", "chargeback_on_amount_mismatch", "already_final",
    "idempotency", "webhook", "chargeback_opened", "chargeback_lost",
  ]) {
    assert.ok(!text.includes(token), `rendered close leaked internal token ${token}`);
  }
});
