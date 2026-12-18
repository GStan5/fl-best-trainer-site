// S5 tests — the wired checkout flow (spec §6.2–6.3; criteria 2, 3,
// 5, and 21 re-proved against real sessions; criteria 9, 10, 13
// re-proved through the webhook trigger). The provider is the fake
// Adapter: signed events, idempotent sessions, no network, no keys.
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/checkout.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  completeTrial, createAccount, createRegistry, iso, startTrial,
} from "./spine";
import { checkout, refundPurchase } from "./resolver";
import { attributeAccountCreation } from "./referral";
import { FakePaymentsAdapter, type ProviderSession } from "./payments";
import {
  beginCheckout, checkoutReturnView, createCheckoutBook, expireStaleAttempts,
  receiveWebhook, retrySettlementEffects, runSettlementEffects,
  type CheckoutAttempt, type CheckoutBook,
} from "./checkout-flow";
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

// ——— Criterion 21, re-proved against real sessions ———

test("beginning a checkout creates nothing: no record, no entitlement, no window — the buyer prices at list", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });

  assert.equal(attempt.resolved.state, "list");
  assert.equal(attempt.resolved.price, 1200);
  assert.equal(attempt.door, "list");
  assert.equal(fake.requests.length, 1);
  assert.equal(fake.requests[0].amount, 1200); // the provider was asked for the resolver's figure
  assert.equal(p.purchases.length, 0);
  assert.equal(p.credits.length, 0);
  assert.equal(p.membership, null);
  assert.equal(p.window, null); // checkout opened no window (it never does)
});

test("beginCheckout retried with the attempt id reuses it: one resolver snapshot, one provider session", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const first = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  const second = await beginCheckout(book, r, fake, p.person_id, "package", T0 + 60_000, {
    base_url: BASE, attempt_id: first.attempt.attempt_id,
  });
  assert.equal(second.attempt.attempt_id, first.attempt.attempt_id);
  assert.equal(second.attempt.idempotency_key, first.attempt.idempotency_key);
  assert.equal(book.attempts.length, 1);
  assert.equal(fake.requests.length, 1);
});

// ——— Criterion 2: one figure, three places ———

test("summary amount = provider amount = amount_paid, from the one resolver call (window door)", async () => {
  const { r, book, fake } = setup();
  const p = createAccount(r, "acct-w@example.com", "w@example.com", T0); // the door opens the window
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0 + DAY, { base_url: BASE });

  assert.equal(attempt.resolved.price, 763);
  assert.equal(fake.requests[0].amount, 763);

  const res = await deliver(book, r, fake, settleEvent(fake, attempt), T0 + DAY);
  assert.equal(res.outcome, "settled");
  const buy = res.purchase!;
  assert.equal(buy.amount_paid, 763);
  assert.equal(buy.list_price, 1200);
  assert.equal(buy.door, "window");
  assert.equal(buy.price_reason, attempt.resolved.reason); // stored verbatim
  assert.equal(buy.window_reference, attempt.window_reference);
  assert.match(buy.window_reference ?? "", /window opened/);
  assert.equal(buy.provider_transaction_id, `fake_txn_${attempt.provider_session_id}`);
  assert.ok(p.window?.consumed_at); // settlement consumed the window — beginning it did not
});

// ——— Criterion 3: replayed settlements grant once ———

test("the settlement webhook replayed three times yields one record, one entitlement set, one credit set", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  const ev = settleEvent(fake, attempt);

  const first = await deliver(book, r, fake, ev, T0);
  assert.equal(first.outcome, "settled");
  const second = await deliver(book, r, fake, ev, T0 + 1000);
  assert.equal(second.outcome, "duplicate_delivery");
  // A distinct event id carrying the SAME transaction is also a no-op.
  const third = await deliver(book, r, fake, settleEvent(fake, attempt, { event_id: "fake_evt_other" }), T0 + 2000);
  assert.equal(third.outcome, "duplicate_settlement");

  assert.equal(p.purchases.length, 1);
  const buy = p.purchases[0];
  assert.deepEqual(
    buy.entitlements.map((x) => x.kind).sort(),
    ["free_side_plan", "host_unlock", "premium_months", "program_ownership"],
  );
  assert.equal(p.credits.filter((c) => c.type === "bridge").length, 1); // one credit set
  assert.equal(buy.events.filter((e) => e.type === "bridge_granted").length, 1);
});

test("the bridge lands from the webhook: package doors bank the free side plan; program-only carries none", async () => {
  const { r, book, fake } = setup();
  const a = listBuyer(r, "a@example.com");
  const pkg = await beginCheckout(book, r, fake, a.person_id, "package", T0, { base_url: BASE });
  const resA = await deliver(book, r, fake, settleEvent(fake, pkg.attempt), T0);
  const sideRow = resA.purchase!.entitlements.find((x) => x.kind === "free_side_plan");
  assert.equal(sideRow?.state, "banked");
  assert.equal(a.membership?.state, "bridge_free");

  const b = listBuyer(r, "b@example.com");
  const po = await beginCheckout(book, r, fake, b.person_id, "program_only", T0, { base_url: BASE });
  const resB = await deliver(book, r, fake, settleEvent(fake, po.attempt), T0);
  assert.equal(resB.purchase!.amount_paid, 900);
  assert.equal(resB.purchase!.entitlements.some((x) => x.kind === "free_side_plan"), false);
  assert.equal(resB.purchase!.entitlements.some((x) => x.kind === "premium_months"), true);
});

test("criterion 10 through the wire: a trial-lock purchase lands with the window-package composition", async () => {
  const { r, book, fake } = setup();
  const p = createAccount(r, "acct-t@example.com", "t@example.com", T0);
  startTrial(r, p, T0); // in-window start arms the lock
  completeTrial(r, p, T0 + 28 * DAY); // finishing opens the 48-hour return
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0 + 28 * DAY + 3600_000, { base_url: BASE });
  assert.equal(attempt.resolved.state, "lock_return");
  assert.equal(attempt.resolved.price, 763);

  const res = await deliver(book, r, fake, settleEvent(fake, attempt), T0 + 28 * DAY + 3600_000);
  assert.equal(res.outcome, "settled");
  assert.equal(res.purchase!.door, "trial_lock");
  assert.equal(res.purchase!.entitlements.find((x) => x.kind === "free_side_plan")?.state, "banked");
  assert.equal(res.purchase!.entitlements.find((x) => x.kind === "premium_months")?.state, "active");
  assert.equal(p.lock?.status, "spent");
});

test("criterion 13 through the wire: the referred friend's settled purchase vests both $10s and grants the referrer", async () => {
  const { r, book, fake } = setup();
  const referrer = listBuyer(r, "member@example.com");
  const friend = createAccount(r, "acct-friend@example.com", "friend@example.com", T0);
  attributeAccountCreation(r, friend, referrer.referral.code, T0);

  const { attempt } = await beginCheckout(book, r, fake, friend.person_id, "package", T0 + DAY, { base_url: BASE });
  const res = await deliver(book, r, fake, settleEvent(fake, attempt), T0 + DAY);
  assert.equal(res.outcome, "settled");

  assert.equal(referrer.referral.referred_buyers, 1);
  assert.equal(referrer.referral.grants.length, 1);
  for (const side of [referrer, friend]) {
    const thankYou = side.credits.find((c) => c.type === "referral");
    assert.equal(thankYou?.status, "vested");
  }
});

test("a wired settlement persists through the durable store with its provider transaction id", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  await deliver(book, r, fake, settleEvent(fake, attempt), T0);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ps-s5-store-"));
  const store = new FilePurchaseStore(dir);
  store.saveRegistry(r);
  const reloaded = new FilePurchaseStore(dir).loadRegistry();
  const rp = reloaded.persons[p.person_id];
  assert.equal(rp.purchases.length, 1);
  assert.equal(rp.purchases[0].provider_transaction_id, `fake_txn_${attempt.provider_session_id}`);
  assert.equal(rp.purchases[0].amount_paid, 1200);
  assert.equal(rp.credits.filter((c) => c.type === "bridge").length, 1);
});

// ——— Criterion 5: abandonment ———

test("an abandoned checkout leaves no record and does not open, extend, or consume any window or lock", async () => {
  const { r, book, fake } = setup();
  const p = createAccount(r, "acct-w@example.com", "w@example.com", T0);
  const windowBefore = JSON.stringify(p.window);
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0 + DAY, { base_url: BASE });

  const expired = expireStaleAttempts(book, T0 + DAY + 31 * 60_000);
  assert.deepEqual(expired.map((a) => a.attempt_id), [attempt.attempt_id]);
  assert.equal(attempt.status, "abandoned");
  assert.equal(p.purchases.length, 0);
  assert.equal(JSON.stringify(p.window), windowBefore);
  assert.equal(p.lock?.status, "claimed_unarmed");
});

test("a provider session-expired event abandons the attempt the same way", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  const ev = fake.buildEvent({
    id: "fake_evt_expired", type: "session_expired", data: { session_id: attempt.provider_session_id },
  });
  const res = await deliver(book, r, fake, ev, T0 + 60_000);
  assert.equal(res.outcome, "attempt_expired");
  assert.equal(attempt.status, "abandoned");
  assert.equal(p.purchases.length, 0);
});

// ——— Return handling: display only (§6.2.2) ———

test("the return view grants nothing and changes nothing — before or after settlement", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });

  const before = JSON.stringify({ book, r });
  const view = checkoutReturnView(book, attempt.attempt_id);
  assert.equal(view.status, "open");
  assert.match(view.headline, /confirming/);
  assert.equal(JSON.stringify({ book, r }), before);
  assert.equal(p.purchases.length, 0);

  await deliver(book, r, fake, settleEvent(fake, attempt), T0);
  assert.equal(checkoutReturnView(book, attempt.attempt_id).status, "settled");
});

// ——— Signature discipline (rules ported from the retired simulation) ———

test("an unverified delivery is rejected and logged, does NOT consume the event id — the signed redelivery lands", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  const ev = settleEvent(fake, attempt);
  const eventId = (JSON.parse(ev.rawBody) as { id: string }).id;

  const bad = await receiveWebhook(book, r, fake, ev.rawBody, "f".repeat(64), T0);
  assert.equal(bad.outcome, "rejected_unverified");
  assert.equal(p.purchases.length, 0);
  assert.equal(book.processed_events[eventId], undefined); // not consumed
  assert.equal(book.webhook_log.at(-1)?.outcome, "rejected_unverified");
  assert.equal(book.webhook_log.at(-1)?.signature_verified, false);

  const good = await deliver(book, r, fake, ev, T0 + 1000);
  assert.equal(good.outcome, "settled");
  assert.equal(p.purchases.length, 1);
});

test("unknown event types are ignored-and-consumed; malformed verified bodies mutate nothing", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const unknown = fake.buildEvent({ id: "fake_evt_x", type: "provider.newsletter", data: {} });
  const res = await deliver(book, r, fake, unknown, T0);
  assert.equal(res.outcome, "ignored");
  const again = await deliver(book, r, fake, unknown, T0 + 1000);
  assert.equal(again.outcome, "duplicate_delivery");

  const garbageBody = "{not an event";
  const malformed = await receiveWebhook(book, r, fake, garbageBody, fake.sign(garbageBody), T0);
  assert.equal(malformed.outcome, "malformed");
  assert.equal(p.purchases.length, 0);
});

test("a settlement for a session this instance never created is deferred — not consumed, nothing granted", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const ghost = fake.buildEvent({
    id: "fake_evt_ghost", type: "payment_settled",
    data: {
      session_id: "fake_cs_999", transaction_id: "fake_txn_ghost",
      amount_minor: 120000, currency: "USD", payment_identity_id: "card-ghost",
    },
  });
  const res = await deliver(book, r, fake, ghost, T0);
  assert.equal(res.outcome, "deferred_unknown_session");
  assert.equal(book.processed_events["fake_evt_ghost"], undefined);
  assert.equal(p.purchases.length, 0);
});

// ——— Refusals that grant nothing (S6 owns their states) ———

test("a settled amount that differs from the resolver's amount grants nothing — and (S6) the record stands in amount_mismatch", async () => {
  // S6 SUPERSEDES S5's expectation here: S5 refused and recorded
  // nothing; spec §6.4 creates the purchase record in state
  // amount_mismatch so the case has somewhere to stand. What S5
  // pinned still holds — nothing grants, no membership, no
  // entitlement — and the full state/case/remedy behaviour is
  // proven in failures.test.ts.
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  const res = await deliver(book, r, fake, settleEvent(fake, attempt, { amount_minor: 119900 }), T0);
  assert.equal(res.outcome, "amount_mismatch");
  assert.equal(p.purchases.length, 1); // the mismatch record — created to carry the case
  assert.equal(res.purchase!.failure_state, "amount_mismatch");
  assert.equal(res.purchase!.amount_paid, 1199); // what actually moved, not the resolver's $1,200
  assert.equal(res.purchase!.entitlements.length, 0); // nothing granted
  assert.equal(res.purchase!.credit_basis, null);
  assert.equal(p.membership, null);
  assert.equal(book.webhook_log.at(-1)?.outcome, "amount_mismatch");
});

test("a window price void at settlement is refused: the farming card grants nothing twice", async () => {
  const { r, book, fake } = setup();
  const first = createAccount(r, "acct-farmer@example.com", "farmer@example.com", T0);
  checkout(r, first.person_id, "package", "card-farm", T0 + DAY); // window consumed on card-farm

  // A second spine record the spine ties to the same human (shared
  // email signal), holding its own fresh window, paying with the
  // same card — the resolver.test farming case, through the wire.
  const second = createAccount(r, "acct-2", "farmer-alt@example.com", T0 + 2 * DAY);
  second.emails.push("farmer@example.com");
  const { attempt } = await beginCheckout(book, r, fake, second.person_id, "package", T0 + 2 * DAY, { base_url: BASE });
  assert.equal(attempt.resolved.state, "window");

  const res = await deliver(book, r, fake, settleEvent(fake, attempt, { payment_identity_id: "card-farm" }), T0 + 2 * DAY);
  assert.equal(res.outcome, "window_void_refused");
  assert.equal(second.purchases.length, 0);
  assert.equal(second.membership, null);
});

test("a payment-failed event closes the attempt with no record and no entitlement", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "a@example.com");
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  const ev = fake.buildEvent({
    id: "fake_evt_failed", type: "payment_failed", data: { session_id: attempt.provider_session_id },
  });
  const res = await deliver(book, r, fake, ev, T0 + 60_000);
  assert.equal(res.outcome, "payment_failed");
  assert.equal(attempt.status, "payment_failed");
  assert.equal(p.purchases.length, 0);
});

// ——— The grant retry seam (grant_pending state itself is S6) ———

test("a failed grant is retryable: the retry completes it, once, with no operator edit to the record", () => {
  const { r, book } = setup();
  const p = listBuyer(r, "a@example.com");
  // A settled purchase whose grant cannot run yet (it stands
  // refunded — the grant step refuses a refunded record), with an
  // attempt whose effects are outstanding.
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

  const first = runSettlementEffects(book, r, attempt, T0);
  assert.deepEqual(first.failed, ["bridge grant"]); // refused: refunded
  assert.equal(attempt.bridge_granted, false);

  // The refund is reversed at the source (fixture correction); the
  // retry — not an edit to the record — completes the grant.
  buy.refunded_at = null;
  buy.fulfilment_state = "fulfilled";
  const second = retrySettlementEffects(book, r, attempt.attempt_id, T0);
  assert.deepEqual(second.failed, []);
  assert.equal(attempt.bridge_granted, true);
  assert.deepEqual(
    buy.entitlements.map((x) => x.kind).sort(),
    ["free_side_plan", "host_unlock", "premium_months", "program_ownership"],
  );

  const third = retrySettlementEffects(book, r, attempt.attempt_id, T0);
  assert.deepEqual(third.failed, []);
  assert.equal(buy.entitlements.length, 4); // still exactly one set
  assert.equal(p.credits.filter((c) => c.type === "bridge").length, 1);
});
