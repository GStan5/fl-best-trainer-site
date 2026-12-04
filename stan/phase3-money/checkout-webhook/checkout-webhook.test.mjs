// Checkout / webhook / access simulation — core flow tests.
// All amounts are synthetic test inputs via resolver/config; no real
// price, provider, payment, or signature is involved. The verifier below
// is an injected test double: the simulation itself never verifies.
import assert from "node:assert/strict";
import test from "node:test";

import { CHECKOUT_WEBHOOK_CONFIG, validateCheckoutWebhookConfig } from "./config.mjs";
import { createCheckoutWebhookSimulation } from "./simulation.mjs";

function testConfig(overrides = {}) {
  const config = structuredClone(CHECKOUT_WEBHOOK_CONFIG);
  config.currency = "USD";
  config.creditAutoApply.one_time = true;
  config.dunning = { maxRetryAttempts: 3, retryInterval: 10, accessDuringDunning: null };
  return { ...config, ...overrides };
}

function makeSim(overrides, seed) {
  return createCheckoutWebhookSimulation(testConfig(overrides), seed);
}

// Injected verifier test double: accepts exactly one test signature.
const verifySignature = ({ signature }) => signature === "sig-good";

function send(sim, event, signature = "sig-good") {
  return sim.receiveProviderEvent(
    { rawBody: JSON.stringify(event), signature },
    { verifySignature },
  );
}

let seq = 0;
function evt(type, data, occurredAt = 100) {
  seq += 1;
  return { eventId: `evt_${seq}`, type, profileId: "profile-1", occurredAt, data };
}

function checkout(sim, itemId, amountMinor, requestId = `req_${++seq}`) {
  return sim.createCheckoutSession({
    checkoutRequestId: requestId,
    profileId: "profile-1",
    itemId,
    resolver: { status: "eligible", eligible: true, amountMinor, currency: "USD", gateReason: null, routeId: "test-route" },
  });
}

function paySession(sim, session, paymentId = `pay_${++seq}`, occurredAt = 110, extra = {}) {
  return send(sim, evt("payment_succeeded", {
    sessionId: session.sessionId,
    subscriptionId: null,
    invoiceId: null,
    paymentId,
    amountMinor: session.amountDueMinor,
    currency: "USD",
    ...extra,
  }, occurredAt));
}

test("shipped config is valid, asserts no price and no currency, open policies null", () => {
  assert.deepEqual(validateCheckoutWebhookConfig(CHECKOUT_WEBHOOK_CONFIG), []);
  assert.equal(CHECKOUT_WEBHOOK_CONFIG.currency, null);
  for (const item of Object.values(CHECKOUT_WEBHOOK_CONFIG.items)) {
    assert.equal(item.priceMinor, null);
  }
  assert.equal(CHECKOUT_WEBHOOK_CONFIG.dunning.accessDuringDunning, null);
  assert.equal(CHECKOUT_WEBHOOK_CONFIG.creditAutoApply.one_time, null);
  assert.equal(CHECKOUT_WEBHOOK_CONFIG.items.starter.priceMode, "gated");
});

test("config validation rejects float prices, gated prices, unknown keys", () => {
  const bad = testConfig();
  bad.items["flagship-package"] = { kind: "one_time", grants: "ownership", exclusiveGroup: "flagship", priceMode: "config", priceMinor: 10.5, gateReason: null };
  assert.ok(validateCheckoutWebhookConfig(bad).length > 0);
  const gated = testConfig();
  gated.items.starter.priceMinor = 100;
  assert.ok(validateCheckoutWebhookConfig(gated).some((e) => e.includes("starter")));
  const unknown = testConfig();
  unknown.secretKey = "nope";
  assert.ok(validateCheckoutWebhookConfig(unknown).some((e) => e.includes("unknown key")));
  assert.throws(() => createCheckoutWebhookSimulation(unknown), /invalid checkout-webhook config/);
});

test("checkout session opens from resolver input price; payment grants ownership", () => {
  const sim = makeSim();
  const { status, session } = checkout(sim, "flagship-package", 10000);
  assert.equal(status, "open");
  assert.equal(session.priceMinor, 10000);
  assert.equal(session.amountDueMinor, 10000);
  assert.equal(session.previewOnly, true);
  assert.equal(session.live, false);
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, false);
  const result = paySession(sim, session);
  assert.equal(result.status, "processed");
  assert.equal(result.signatureVerified, true);
  assert.equal(result.detail.accessGranted, "ownership");
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, true);
});

test("gated resolver result creates a gated session with no price that cannot be paid", () => {
  const sim = makeSim();
  const outcome = sim.createCheckoutSession({
    checkoutRequestId: "req-gated",
    profileId: "profile-1",
    itemId: "flagship-package",
    resolver: { status: "gated", eligible: null, amountMinor: null, currency: null, gateReason: "trial-completer-price-open", routeId: null },
  });
  assert.equal(outcome.status, "gated");
  assert.equal(outcome.session.priceMinor, null);
  assert.equal(outcome.session.amountDueMinor, null);
  const result = send(sim, evt("payment_succeeded", {
    sessionId: outcome.session.sessionId, subscriptionId: null, invoiceId: null,
    paymentId: "pay-gated", amountMinor: 1, currency: "USD",
  }));
  assert.equal(result.status, "anomaly");
  assert.equal(result.reason, "payment-for-gated-session");
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, false);
});

test("gated config item (starter shape open) cannot be opened by a priced resolver claim", () => {
  const sim = makeSim();
  const outcome = checkout(sim, "starter", 5000);
  assert.equal(outcome.status, "gated");
  assert.equal(outcome.gateReason, "starter-shape-open");
  assert.equal(outcome.session.amountDueMinor, null);
});

test("no currency configured or supplied gates the session", () => {
  const config = structuredClone(CHECKOUT_WEBHOOK_CONFIG);
  config.creditAutoApply.one_time = true;
  const sim = createCheckoutWebhookSimulation(config);
  const outcome = sim.createCheckoutSession({
    checkoutRequestId: "req-nocurrency",
    profileId: "profile-1",
    itemId: "flagship-package",
    resolver: { status: "eligible", eligible: true, amountMinor: 10000, currency: null, gateReason: null, routeId: null },
  });
  assert.equal(outcome.status, "gated");
  assert.equal(outcome.gateReason, "currency-not-configured");
});

test("config price mode cross-checks the resolver amount", () => {
  const config = testConfig();
  config.items["flagship-package"] = { kind: "one_time", grants: "ownership", exclusiveGroup: "flagship", priceMode: "config", priceMinor: 10000, gateReason: null };
  const sim = createCheckoutWebhookSimulation(config);
  assert.throws(() => checkout(sim, "flagship-package", 1), /does not match the configured item price/);
  // A thrown validation consumes nothing: the same request id can retry.
  const ok = sim.createCheckoutSession({
    checkoutRequestId: "req-retry",
    profileId: "profile-1",
    itemId: "flagship-package",
    resolver: { status: "eligible", eligible: true, amountMinor: 10000, currency: "USD", gateReason: null, routeId: null },
  });
  assert.equal(ok.status, "open");
});

test("checkout request replay returns the original session, mutated payload or not", () => {
  const sim = makeSim();
  const first = checkout(sim, "flagship-package", 10000, "req-same");
  const replay = checkout(sim, "membership-core", 1, "req-same");
  assert.equal(replay.duplicateRequest, true);
  assert.equal(replay.session.sessionId, first.session.sessionId);
  assert.equal(replay.session.itemId, "flagship-package");
  assert.equal(sim.getSnapshot().sessions.length, 1);
});

test("already-owned and already-member checkouts are refused; switch is gated", () => {
  const sim = makeSim({}, { ownedItemIds: ["flagship-package"] });
  assert.equal(checkout(sim, "flagship-package", 10000).status, "already-owned");

  const member = makeSim({}, {
    membership: { itemId: "membership-core", subscriptionId: "sub_seed", status: "active", priceMinor: 5000, currency: "USD" },
  });
  assert.equal(checkout(member, "membership-core", 5000).gateReason, "already-member");
  assert.equal(checkout(member, "membership-top", 9000).gateReason, "member-switch-proration-open");
});

test("second open checkout for the same item is gated to the existing session", () => {
  const sim = makeSim();
  const first = checkout(sim, "flagship-package", 10000);
  const second = checkout(sim, "flagship-package", 10000);
  assert.equal(second.status, "gated");
  assert.equal(second.gateReason, "open-checkout-exists");
  assert.equal(second.session.sessionId, first.session.sessionId);
});

test("credit is reserved at checkout, consumed only on payment success", () => {
  const sim = makeSim({}, { initialCreditBalanceMinor: 3000 });
  const { session } = checkout(sim, "flagship-package", 10000);
  assert.equal(session.creditReservedMinor, 3000);
  assert.equal(session.amountDueMinor, 7000);
  let snap = sim.getSnapshot();
  assert.equal(snap.credit.balanceMinor, 3000);
  assert.equal(snap.credit.availableMinor, 0);
  paySession(sim, session);
  snap = sim.getSnapshot();
  assert.equal(snap.credit.balanceMinor, 0);
  assert.equal(snap.credit.reservedMinor, 0);
});

test("expiring a checkout releases its credit reservation", () => {
  const sim = makeSim({}, { initialCreditBalanceMinor: 3000 });
  const { session } = checkout(sim, "flagship-package", 10000);
  const expired = sim.expireCheckoutSession({ eventId: "exp-1", profileId: "profile-1", sessionId: session.sessionId });
  assert.equal(expired.status, "expired");
  assert.equal(sim.getSnapshot().credit.availableMinor, 3000);
  const again = sim.expireCheckoutSession({ eventId: "exp-1", profileId: "profile-1", sessionId: session.sessionId });
  assert.equal(again.status, "duplicate");
  // Late payment for the expired session grants nothing.
  const late = paySession(sim, { ...session, amountDueMinor: 7000 });
  assert.equal(late.reason, "payment-for-expired-session");
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, false);
});

test("two open sessions cannot reserve the same credit twice", () => {
  const sim = makeSim({}, { initialCreditBalanceMinor: 3000 });
  const a = checkout(sim, "flagship-package", 10000);
  const b = checkout(sim, "membership-core", 8000);
  assert.equal(a.session.creditReservedMinor, 3000);
  assert.equal(b.session.creditReservedMinor, 0);
  assert.equal(b.session.amountDueMinor, 8000);
});

test("zero-due checkout (credit covers price) still requires a confirmed zero payment", () => {
  const sim = makeSim({}, { initialCreditBalanceMinor: 10000 });
  const { session } = checkout(sim, "flagship-package", 10000);
  assert.equal(session.amountDueMinor, 0);
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, false);
  const result = paySession(sim, session);
  assert.equal(result.status, "processed");
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, true);
  assert.equal(sim.getSnapshot().credit.balanceMinor, 0);
});

test("open one-time credit policy gates checkout when a balance exists, proceeds at zero", () => {
  const config = testConfig();
  config.creditAutoApply.one_time = null;
  const withCredit = createCheckoutWebhookSimulation(config, { initialCreditBalanceMinor: 100 });
  assert.equal(checkout(withCredit, "flagship-package", 10000).gateReason, "credit-auto-apply-policy-open");
  const noCredit = createCheckoutWebhookSimulation(structuredClone(config));
  assert.equal(checkout(noCredit, "flagship-package", 10000).status, "open");
});

test("membership: created-before-payment stays incomplete, payment activates, cancel revokes membership only", () => {
  const sim = makeSim({}, { ownedItemIds: ["flagship-program-only"] });
  const { session } = checkout(sim, "membership-core", 5000);
  const created = send(sim, evt("subscription_created", { subscriptionId: "sub_1", sessionId: session.sessionId, status: "active" }, 105));
  assert.equal(created.detail.effectiveStatus, "incomplete");
  assert.equal(created.detail.accessGranted, null);
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, false);
  paySession(sim, session, "pay_sub1", 110, { subscriptionId: "sub_1" });
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, true);
  const canceled = send(sim, evt("subscription_canceled", { subscriptionId: "sub_1", reason: null }, 200));
  assert.equal(canceled.detail.accessRevoked, "membership");
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, false);
  // Ownership survives membership cancellation.
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-program-only" }).allowed, true);
});

test("membership: payment before subscription_created grants, created then links active", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "membership-core", 5000);
  paySession(sim, session, "pay_first", 110);
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, true);
  const created = send(sim, evt("subscription_created", { subscriptionId: "sub_2", sessionId: session.sessionId, status: "incomplete" }, 120));
  assert.equal(created.detail.effectiveStatus, "active");
  assert.equal(sim.getSnapshot().membership.subscriptionId, "sub_2");
});

test("cancel_at_period_end keeps access until the canceled event lands", () => {
  const sim = makeSim({}, {
    membership: { itemId: "membership-core", subscriptionId: "sub_3", status: "active", priceMinor: 5000, currency: "USD" },
  });
  send(sim, evt("subscription_updated", { subscriptionId: "sub_3", status: "active", cancelAtPeriodEnd: true, tierItemId: null }, 150));
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, true);
  send(sim, evt("subscription_canceled", { subscriptionId: "sub_3", reason: null }, 300));
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, false);
});

test("renewal payment succeeds, clears dunning, and auto-applies credit when amount is discounted", () => {
  const sim = makeSim({}, {
    initialCreditBalanceMinor: 2000,
    membership: { itemId: "membership-core", subscriptionId: "sub_4", status: "past_due", priceMinor: 5000, currency: "USD" },
  });
  const result = send(sim, evt("payment_succeeded", {
    sessionId: null, subscriptionId: "sub_4", invoiceId: "inv_1", paymentId: "pay_renew",
    amountMinor: 3000, currency: "USD",
  }, 400));
  assert.equal(result.status, "processed");
  assert.equal(result.detail.creditAppliedMinor, 2000);
  assert.equal(sim.getSnapshot().credit.balanceMinor, 0);
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, true);
});

test("renewal charged at full price keeps the credit for the next cycle", () => {
  const sim = makeSim({}, {
    initialCreditBalanceMinor: 2000,
    membership: { itemId: "membership-core", subscriptionId: "sub_5", status: "active", priceMinor: 5000, currency: "USD" },
  });
  const result = send(sim, evt("payment_succeeded", {
    sessionId: null, subscriptionId: "sub_5", invoiceId: "inv_2", paymentId: "pay_full",
    amountMinor: 5000, currency: "USD",
  }, 400));
  assert.equal(result.detail.creditAppliedMinor, 0);
  assert.equal(sim.getSnapshot().credit.balanceMinor, 2000);
});

test("dunning: failures record attempts and retry time, exhaust at config max, access gated while policy open", () => {
  const sim = makeSim({}, {
    membership: { itemId: "membership-core", subscriptionId: "sub_6", status: "active", priceMinor: 5000, currency: "USD" },
  });
  for (let i = 1; i <= 3; i += 1) {
    const result = send(sim, evt("payment_failed", {
      sessionId: null, subscriptionId: "sub_6", invoiceId: "inv_3", paymentId: `pay_fail_${i}`,
      amountMinor: 5000, currency: "USD", failureCode: "card_declined",
    }, 500 + i * 10));
    assert.equal(result.detail.dunningAttempts, i);
    if (i < 3) {
      assert.equal(result.detail.nextRetryAt, 500 + i * 10 + 10);
      const access = sim.canAccess({ kind: "membership" });
      assert.equal(access.allowed, null);
      assert.equal(access.gatedReason, "access-during-dunning-open");
    }
  }
  assert.equal(sim.getSnapshot().membership.status, "dunning_exhausted");
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, false);
});

test("dunning access policy from config resolves true/false", () => {
  for (const policy of [true, false]) {
    const config = testConfig();
    config.dunning.accessDuringDunning = policy;
    const sim = createCheckoutWebhookSimulation(config, {
      membership: { itemId: "membership-core", subscriptionId: "sub_7", status: "past_due", priceMinor: 5000, currency: "USD" },
    });
    assert.equal(sim.canAccess({ kind: "membership" }).allowed, policy);
  }
});

test("refund issues credit only, never cash, ownership unchanged and flagged", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  paySession(sim, session, "pay_refundable");
  const result = send(sim, evt("refund_issued", {
    paymentId: "pay_refundable", refundId: "ref_1", amountMinor: 4000, currency: "USD",
  }, 600));
  assert.equal(result.detail.payoutMethod, "credit");
  assert.equal(result.detail.cashPaidMinor, 0);
  assert.equal(sim.getSnapshot().credit.balanceMinor, 4000);
  const access = sim.canAccess({ kind: "owned_item", itemId: "flagship-package" });
  assert.equal(access.allowed, true);
  assert.deepEqual(access.warnings, ["refund-issued-ownership-review-open"]);
  const entry = sim.getSnapshot().credit.entries.find((e) => e.creditId === "ref_1");
  assert.equal(entry.expiresAt, null);
});

test("partial refunds accumulate up to the payment amount, excess is refused", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  paySession(sim, session, "pay_partial");
  send(sim, evt("refund_issued", { paymentId: "pay_partial", refundId: "ref_a", amountMinor: 6000, currency: "USD" }, 600));
  const excess = send(sim, evt("refund_issued", { paymentId: "pay_partial", refundId: "ref_b", amountMinor: 5000, currency: "USD" }, 610));
  assert.equal(excess.status, "anomaly");
  assert.equal(excess.reason, "refund-exceeds-payment");
  assert.equal(sim.getSnapshot().credit.balanceMinor, 6000);
  const rest = send(sim, evt("refund_issued", { paymentId: "pay_partial", refundId: "ref_c", amountMinor: 4000, currency: "USD" }, 620));
  assert.equal(rest.status, "processed");
  assert.equal(sim.getSnapshot().credit.balanceMinor, 10000);
});

test("dispute flags the payment, changes no access, moves no cash", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  paySession(sim, session, "pay_disputed");
  const result = send(sim, evt("dispute_opened", {
    paymentId: "pay_disputed", disputeId: "dp_1", amountMinor: 10000, currency: "USD",
  }, 700));
  assert.equal(result.detail.accessChanged, false);
  assert.equal(result.detail.cashPaidMinor, 0);
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, true);
  assert.equal(sim.getSnapshot().payments[0].disputed, true);
  assert.ok(sim.getSnapshot().flags.some((f) => f.code === "dispute-opened"));
});

test("audit log records every outcome in order without raw body or signature", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  paySession(sim, session, "pay_audit");
  const log = sim.getAuditLog();
  assert.ok(log.length >= 2);
  assert.deepEqual(log.map((e) => e.seq), log.map((_, i) => i + 1));
  assert.ok(log.some((e) => e.outcome === "session-open"));
  assert.ok(log.some((e) => e.outcome === "payment-succeeded" && e.signatureVerified === true));
  const serialized = JSON.stringify(sim.getSnapshot()) + JSON.stringify(log);
  assert.ok(!serialized.includes("sig-good"));
  assert.ok(!serialized.includes("rawBody"));
});

test("snapshots are frozen clones; mutating them cannot reach internal state", () => {
  const sim = makeSim();
  checkout(sim, "flagship-package", 10000);
  const snap = sim.getSnapshot();
  assert.ok(Object.isFrozen(snap));
  assert.ok(Object.isFrozen(snap.sessions));
  assert.throws(() => { snap.sessions[0].status = "paid"; }, TypeError);
  assert.equal(sim.getSnapshot().sessions[0].status, "open");
});
