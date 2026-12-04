// Checkout / webhook / access simulation — adversarial tests.
// Signature seam, replay, out-of-order delivery, profile isolation,
// smuggled fields, and amount tampering. Verifier is an injected test
// double; the simulation never fakes a verified signature.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

import { CHECKOUT_WEBHOOK_CONFIG } from "./config.mjs";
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
const verifySignature = ({ signature }) => signature === "sig-good";
function send(sim, event, signature = "sig-good", deps = { verifySignature }) {
  return sim.receiveProviderEvent({ rawBody: JSON.stringify(event), signature }, deps);
}
let seq = 0;
function evt(type, data, occurredAt = 100, profileId = "profile-1") {
  seq += 1;
  return { eventId: `evt_${seq}`, type, profileId, occurredAt, data };
}
function checkout(sim, itemId, amountMinor, requestId = `req_${++seq}`) {
  return sim.createCheckoutSession({
    checkoutRequestId: requestId,
    profileId: "profile-1",
    itemId,
    resolver: { status: "eligible", eligible: true, amountMinor, currency: "USD", gateReason: null, routeId: null },
  });
}
function payData(session, paymentId, extra = {}) {
  return {
    sessionId: session.sessionId, subscriptionId: null, invoiceId: null,
    paymentId, amountMinor: session.amountDueMinor, currency: "USD", ...extra,
  };
}

test("no verifier injected: event is rejected-unverified, never processed, id not consumed", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  const event = evt("payment_succeeded", payData(session, "pay_noverifier"));
  const rejected = sim.receiveProviderEvent({ rawBody: JSON.stringify(event), signature: "sig-good" }, {});
  assert.equal(rejected.status, "rejected-unverified");
  assert.equal(rejected.reason, "no-verifier-injected");
  assert.equal(rejected.signatureVerified, false);
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, false);
  // Correctly verified redelivery of the same event id still lands.
  const landed = send(sim, event);
  assert.equal(landed.status, "processed");
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, true);
});

test("bad signature, truthy-non-true verifier, and throwing verifier all reject", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  const event = evt("payment_succeeded", payData(session, "pay_badsig"));
  assert.equal(send(sim, event, "sig-bad").status, "rejected-unverified");
  assert.equal(send(sim, event, "sig-good", { verifySignature: () => "yes" }).status, "rejected-unverified");
  assert.equal(send(sim, event, "sig-good", { verifySignature: () => { throw new Error("boom"); } }).status, "rejected-unverified");
  assert.equal(send(sim, event, "sig-good", { verifySignature: async () => true }).status, "rejected-unverified");
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, false);
  assert.equal(send(sim, event).status, "processed");
});

test("event cannot self-assert verification: smuggled verified field is malformed", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  const event = evt("payment_succeeded", payData(session, "pay_selfassert"));
  event.verified = true;
  const result = send(sim, event);
  assert.equal(result.status, "rejected-malformed");
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, false);
  const dataSmuggle = evt("refund_issued", {
    paymentId: "pay_selfassert", refundId: "ref_cash", amountMinor: 100, currency: "USD", payoutMethod: "cash",
  });
  assert.equal(send(sim, dataSmuggle).status, "rejected-malformed");
});

test("signed body is the event: non-JSON raw body is malformed even when verified", () => {
  const sim = makeSim();
  const result = sim.receiveProviderEvent({ rawBody: "not json", signature: "sig-good" }, { verifySignature });
  assert.equal(result.status, "rejected-malformed");
  assert.equal(result.reason, "raw-body-not-json");
});

test("replay with mutated payload returns original outcome and changes nothing", () => {
  const sim = makeSim({}, { initialCreditBalanceMinor: 3000 });
  const { session } = checkout(sim, "flagship-package", 10000);
  const event = evt("payment_succeeded", payData(session, "pay_replay"));
  assert.equal(send(sim, event).status, "processed");
  const mutated = { ...event, data: { ...event.data, amountMinor: 1, paymentId: "pay_other" } };
  const replay = send(sim, mutated);
  assert.equal(replay.status, "duplicate");
  assert.equal(replay.detail.originalStatus, "processed");
  const snap = sim.getSnapshot();
  assert.equal(snap.payments.length, 1);
  assert.equal(snap.credit.balanceMinor, 0);
});

test("unverified replay of a processed event is rejected, not answered as duplicate", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  const event = evt("payment_succeeded", payData(session, "pay_replay2"));
  send(sim, event);
  const replay = send(sim, event, "sig-bad");
  assert.equal(replay.status, "rejected-unverified");
});

test("event id reused across types is a duplicate (global idempotency)", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "membership-core", 5000);
  const paid = evt("payment_succeeded", payData(session, "pay_global", { subscriptionId: "sub_g" }));
  send(sim, paid);
  const cancelSameId = { ...evt("subscription_canceled", { subscriptionId: "sub_g", reason: null }, 200), eventId: paid.eventId };
  assert.equal(send(sim, cancelSameId).status, "duplicate");
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, true);
});

test("duplicate payment id under a fresh event id cannot double-grant or double-consume credit", () => {
  const sim = makeSim({}, { initialCreditBalanceMinor: 3000 });
  const a = checkout(sim, "flagship-package", 10000);
  send(sim, evt("payment_succeeded", payData(a.session, "pay_dup")));
  const b = checkout(sim, "membership-core", 8000);
  const result = send(sim, evt("payment_succeeded", payData(b.session, "pay_dup")));
  assert.equal(result.status, "anomaly");
  assert.equal(result.reason, "duplicate-payment");
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, false);
});

test("second payment for an already-paid session is flagged, not double-granted", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  send(sim, evt("payment_succeeded", payData(session, "pay_one")));
  const result = send(sim, evt("payment_succeeded", payData(session, "pay_two")));
  assert.equal(result.reason, "session-already-paid");
  assert.equal(sim.getSnapshot().payments.length, 1);
});

test("amount or currency tampering grants nothing and leaves the session open", () => {
  const sim = makeSim({}, { initialCreditBalanceMinor: 3000 });
  const { session } = checkout(sim, "flagship-package", 10000);
  const cheap = send(sim, evt("payment_succeeded", { ...payData(session, "pay_cheap"), amountMinor: 1 }));
  assert.equal(cheap.reason, "payment-amount-mismatch");
  const wrongCurrency = send(sim, evt("payment_succeeded", { ...payData(session, "pay_eur"), currency: "EUR" }));
  assert.equal(wrongCurrency.reason, "payment-amount-mismatch");
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, false);
  assert.equal(sim.getSnapshot().credit.balanceMinor, 3000);
  assert.equal(sim.getSnapshot().sessions[0].status, "open");
  assert.equal(send(sim, evt("payment_succeeded", payData(session, "pay_right"))).status, "processed");
});

test("payment_failed then payment_succeeded on the same session grants once", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  const failed = send(sim, evt("payment_failed", { ...payData(session, "pay_try1"), failureCode: "card_declined" }, 105));
  assert.equal(failed.status, "processed");
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, false);
  const succeeded = send(sim, evt("payment_succeeded", payData(session, "pay_try2"), 115));
  assert.equal(succeeded.status, "processed");
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, true);
});

test("late payment_failed after success never revokes access", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  send(sim, evt("payment_succeeded", payData(session, "pay_win"), 110));
  const late = send(sim, evt("payment_failed", { ...payData(session, "pay_latefail"), failureCode: null }, 90));
  assert.equal(late.status, "stale-ignored");
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, true);
});

test("refund delivered before its payment is deferred, then lands on redelivery", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  const refund = evt("refund_issued", { paymentId: "pay_ooo", refundId: "ref_ooo", amountMinor: 2000, currency: "USD" }, 130);
  assert.equal(send(sim, refund).status, "deferred-unknown-entity");
  send(sim, evt("payment_succeeded", payData(session, "pay_ooo"), 110));
  assert.equal(send(sim, refund).status, "processed");
  assert.equal(sim.getSnapshot().credit.balanceMinor, 2000);
});

test("cancel before created tombstones the subscription; late created cannot resurrect", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "membership-core", 5000);
  const cancel = send(sim, evt("subscription_canceled", { subscriptionId: "sub_ooo", reason: null }, 300));
  assert.equal(cancel.status, "processed");
  const created = send(sim, evt("subscription_created", { subscriptionId: "sub_ooo", sessionId: session.sessionId, status: "active" }, 120));
  assert.equal(created.status, "stale-ignored");
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, false);
  // Payment naming the tombstoned subscription grants no membership and
  // releases the credit reservation back to the customer.
  const paid = send(sim, evt("payment_succeeded", payData(session, "pay_ooo2", { subscriptionId: "sub_ooo" }), 310));
  assert.equal(paid.reason, "payment-for-canceled-subscription");
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, false);
});

test("stale subscription update older than the last event is ignored", () => {
  const sim = makeSim({}, {
    membership: { itemId: "membership-core", subscriptionId: "sub_stale", status: "active", priceMinor: 5000, currency: "USD" },
  });
  send(sim, evt("subscription_updated", { subscriptionId: "sub_stale", status: "active", cancelAtPeriodEnd: true, tierItemId: null }, 500));
  const stale = send(sim, evt("subscription_updated", { subscriptionId: "sub_stale", status: "past_due", cancelAtPeriodEnd: false, tierItemId: null }, 400));
  assert.equal(stale.status, "stale-ignored");
  const snap = sim.getSnapshot();
  assert.equal(snap.subscriptions[0].cancelAtPeriodEnd, true);
  assert.equal(snap.membership.status, "active");
});

test("stale renewal failure older than the last success does not start dunning", () => {
  const sim = makeSim({}, {
    membership: { itemId: "membership-core", subscriptionId: "sub_stale2", status: "active", priceMinor: 5000, currency: "USD" },
  });
  send(sim, evt("payment_succeeded", {
    sessionId: null, subscriptionId: "sub_stale2", invoiceId: "inv_a", paymentId: "pay_renew_a",
    amountMinor: 5000, currency: "USD",
  }, 600));
  const stale = send(sim, evt("payment_failed", {
    sessionId: null, subscriptionId: "sub_stale2", invoiceId: "inv_old", paymentId: "pay_old_fail",
    amountMinor: 5000, currency: "USD", failureCode: null,
  }, 550));
  assert.equal(stale.status, "stale-ignored");
  assert.equal(sim.getSnapshot().membership.status, "active");
  assert.equal(sim.getSnapshot().subscriptions[0].dunningAttempts, 0);
});

test("profile isolation: other profile's checkout and events are rejected before lookup", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  assert.throws(
    () => sim.createCheckoutSession({
      checkoutRequestId: "req-other", profileId: "profile-2", itemId: "flagship-package",
      resolver: { status: "eligible", eligible: true, amountMinor: 1, currency: "USD", gateReason: null, routeId: null },
    }),
    /does not match/,
  );
  const foreign = evt("payment_succeeded", payData(session, "pay_foreign"), 110, "profile-2");
  const result = send(sim, foreign);
  assert.equal(result.status, "rejected-profile-mismatch");
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, false);
  // The same event id under the right profile is not consumed by the rejection.
  const own = { ...foreign, profileId: "profile-1" };
  assert.equal(send(sim, own).status, "processed");
});

test("two profile instances are fully independent", () => {
  const a = makeSim();
  const b = createCheckoutWebhookSimulation(testConfig({ profileId: "profile-2" }));
  const { session } = checkout(a, "flagship-package", 10000);
  send(a, evt("payment_succeeded", payData(session, "pay_a")));
  assert.equal(a.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, true);
  assert.equal(b.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, false);
  assert.equal(b.getSnapshot().sessions.length, 0);
});

test("smuggled checkout fields are rejected: price override, eligibility override", () => {
  const sim = makeSim();
  assert.throws(() => sim.createCheckoutSession({
    checkoutRequestId: "req-smuggle", profileId: "profile-1", itemId: "flagship-package", priceMinor: 1,
    resolver: { status: "eligible", eligible: true, amountMinor: 10000, currency: "USD", gateReason: null, routeId: null },
  }), /unknown key/);
  assert.throws(() => sim.createCheckoutSession({
    checkoutRequestId: "req-smuggle2", profileId: "profile-1", itemId: "starter",
    resolver: { status: "eligible", eligible: true, amountMinor: 1, currency: "USD", gateReason: null, routeId: null, forceEligible: true },
  }), /unknown key/);
  assert.throws(() => checkout(sim, "__proto__", 1), /unknown itemId/);
  assert.equal({}.polluted, undefined);
});

test("gated resolver carrying a price is a leak and throws", () => {
  const sim = makeSim();
  assert.throws(() => sim.createCheckoutSession({
    checkoutRequestId: "req-leak", profileId: "profile-1", itemId: "flagship-package",
    resolver: { status: "gated", eligible: null, amountMinor: 76300, currency: "USD", gateReason: "open", routeId: null },
  }), /amountMinor: null/);
});

test("unknown provider event type is ignored and consumed; replay is duplicate", () => {
  const sim = makeSim();
  const event = evt("invoice.finalized", { anything: true });
  assert.equal(send(sim, event).status, "ignored-unknown-type");
  assert.equal(send(sim, event).status, "duplicate");
  assert.equal(sim.getSnapshot().payments.length, 0);
});

test("schema-invalid verified event is consumed as malformed and mutates nothing", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  const bad = evt("payment_succeeded", { ...payData(session, "pay_float"), amountMinor: 99.99 });
  assert.equal(send(sim, bad).status, "rejected-malformed");
  assert.equal(send(sim, bad).status, "duplicate");
  assert.equal(sim.getSnapshot().sessions[0].status, "open");
  assert.equal(sim.canAccess({ kind: "owned_item", itemId: "flagship-package" }).allowed, false);
});

test("subscription asserted active without payment never grants; update cannot activate unpaid", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "membership-core", 5000);
  send(sim, evt("subscription_created", { subscriptionId: "sub_unpaid", sessionId: session.sessionId, status: "active" }, 105));
  const updated = send(sim, evt("subscription_updated", { subscriptionId: "sub_unpaid", status: "active", cancelAtPeriodEnd: false, tierItemId: null }, 115));
  assert.equal(updated.detail.effectiveStatus, "incomplete");
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, false);
  // Subscription-only payment cannot bypass the checkout session either.
  const bypass = send(sim, evt("payment_succeeded", {
    sessionId: null, subscriptionId: "sub_unpaid", invoiceId: null, paymentId: "pay_bypass",
    amountMinor: 5000, currency: "USD",
  }, 125));
  assert.equal(bypass.reason, "payment-without-checkout-session");
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, false);
});

test("tier change via subscription update is gated; current tier and price kept", () => {
  const sim = makeSim({}, {
    membership: { itemId: "membership-core", subscriptionId: "sub_tier", status: "active", priceMinor: 5000, currency: "USD" },
  });
  const result = send(sim, evt("subscription_updated", {
    subscriptionId: "sub_tier", status: "active", cancelAtPeriodEnd: false, tierItemId: "membership-top",
  }, 200));
  assert.equal(result.detail.tierChangeGated, true);
  const sub = sim.getSnapshot().subscriptions[0];
  assert.equal(sub.itemId, "membership-core");
  assert.equal(sub.priceMinor, 5000);
});

test("duplicate refund id and duplicate dispute id are refused", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  send(sim, evt("payment_succeeded", payData(session, "pay_dupref")));
  send(sim, evt("refund_issued", { paymentId: "pay_dupref", refundId: "ref_dup", amountMinor: 1000, currency: "USD" }, 200));
  const again = send(sim, evt("refund_issued", { paymentId: "pay_dupref", refundId: "ref_dup", amountMinor: 1000, currency: "USD" }, 210));
  assert.equal(again.reason, "duplicate-refund");
  assert.equal(sim.getSnapshot().credit.balanceMinor, 1000);
  send(sim, evt("dispute_opened", { paymentId: "pay_dupref", disputeId: "dp_dup", amountMinor: 1000, currency: "USD" }, 220));
  const disputeAgain = send(sim, evt("dispute_opened", { paymentId: "pay_dupref", disputeId: "dp_dup", amountMinor: 1000, currency: "USD" }, 230));
  assert.equal(disputeAgain.reason, "duplicate-dispute");
});

test("refund of a failed or unknown payment never issues credit", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  send(sim, evt("payment_failed", { ...payData(session, "pay_failed1"), failureCode: null }, 105));
  const refund = send(sim, evt("refund_issued", { paymentId: "pay_failed1", refundId: "ref_failed", amountMinor: 100, currency: "USD" }, 200));
  assert.equal(refund.reason, "refund-for-unsucceeded-payment");
  assert.equal(sim.getSnapshot().credit.balanceMinor, 0);
});

test("new membership checkout after cancel binds to the new subscription, old events cannot touch it", () => {
  const sim = makeSim();
  const first = checkout(sim, "membership-core", 5000);
  send(sim, evt("payment_succeeded", payData(first.session, "pay_m1", { subscriptionId: "sub_old" }), 110));
  send(sim, evt("subscription_canceled", { subscriptionId: "sub_old", reason: null }, 200));
  const second = checkout(sim, "membership-core", 5000);
  assert.equal(second.status, "open");
  send(sim, evt("payment_succeeded", payData(second.session, "pay_m2"), 300));
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, true);
  assert.equal(sim.getSnapshot().membership.subscriptionId, null);
  const oldRenewal = send(sim, evt("payment_succeeded", {
    sessionId: null, subscriptionId: "sub_old", invoiceId: null, paymentId: "pay_old_renew",
    amountMinor: 5000, currency: "USD",
  }, 400));
  assert.equal(oldRenewal.reason, "payment-for-canceled-subscription");
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, true);
});

test("logic modules contain no site/db/network imports, no clock, no randomness, no price literals", () => {
  const dir = new URL(".", import.meta.url).pathname;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".mjs") && !f.endsWith(".test.mjs"))) {
    const source = readFileSync(dir + file, "utf8");
    for (const banned of ["fetch(", "process.env", "Date.now", "Math.random", "node:http", "node:net", "prisma", "stripe"]) {
      assert.ok(!source.toLowerCase().includes(banned.toLowerCase()), `${file} must not contain ${banned}`);
    }
    const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    for (const specifier of imports) {
      assert.ok(specifier.startsWith("./"), `${file} imports only relative modules, got ${specifier}`);
    }
  }
  const simulation = readFileSync(dir + "simulation.mjs", "utf8");
  // No money-sized literals in logic: amounts arrive via resolver/config.
  assert.ok(!/\b(9700|19600|9200|14900|3700|120000|90000|76300|46300)\b/.test(simulation));
});

// --- derived owner-lens audit round 1 regressions ---
test("audit: open checkout for one variant blocks the other variant (no double charge)", () => {
  const sim = makeSim();
  checkout(sim, "membership-core", 5000);
  const second = checkout(sim, "membership-top", 9000);
  assert.equal(second.status, "gated");
  assert.equal(second.gateReason, "open-checkout-exists");
  const sim2 = makeSim();
  checkout(sim2, "flagship-package", 10000);
  assert.equal(checkout(sim2, "flagship-program-only", 8000).gateReason, "open-checkout-exists");
});

test("audit: owning one Flagship variant blocks buying the other", () => {
  const sim = makeSim({}, { ownedItemIds: ["flagship-package"] });
  assert.equal(checkout(sim, "flagship-program-only", 8000).status, "already-owned");
  assert.throws(
    () => makeSim({}, { ownedItemIds: ["flagship-package", "flagship-program-only"] }),
    /two variants/,
  );
});

test("audit: checkout replay after payment shows current session state, not stale open", () => {
  const sim = makeSim();
  const first = checkout(sim, "flagship-package", 10000, "req-paid-replay");
  send(sim, evt("payment_succeeded", payData(first.session, "pay_replay_state")));
  const replay = checkout(sim, "flagship-package", 10000, "req-paid-replay");
  assert.equal(replay.duplicateRequest, true);
  assert.equal(replay.session.status, "paid");
});

test("audit: expired unpaid membership checkout does not block a fresh checkout forever", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "membership-core", 5000);
  send(sim, evt("subscription_created", { subscriptionId: "sub_stuck", sessionId: session.sessionId, status: "incomplete" }, 105));
  sim.expireCheckoutSession({ eventId: "exp-stuck", profileId: "profile-1", sessionId: session.sessionId });
  assert.equal(sim.getSnapshot().membership.status, "none");
  assert.equal(checkout(sim, "membership-core", 5000).status, "open");
});

test("audit: asserted-active update cannot reactivate past-due without a newer payment", () => {
  const sim = makeSim({}, {
    membership: { itemId: "membership-core", subscriptionId: "sub_reactivate", status: "active", priceMinor: 5000, currency: "USD" },
  });
  send(sim, evt("payment_succeeded", {
    sessionId: null, subscriptionId: "sub_reactivate", invoiceId: "inv_r", paymentId: "pay_r1",
    amountMinor: 5000, currency: "USD",
  }, 100));
  send(sim, evt("payment_failed", {
    sessionId: null, subscriptionId: "sub_reactivate", invoiceId: "inv_r2", paymentId: "pay_r2",
    amountMinor: 5000, currency: "USD", failureCode: null,
  }, 200));
  const updated = send(sim, evt("subscription_updated", {
    subscriptionId: "sub_reactivate", status: "active", cancelAtPeriodEnd: false, tierItemId: null,
  }, 210));
  assert.equal(updated.detail.effectiveStatus, "past_due");
  assert.notEqual(sim.canAccess({ kind: "membership" }).allowed, true);
});

test("audit: terminal sessions cannot be resurrected by failure or subscription-created events", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "membership-core", 5000);
  send(sim, evt("subscription_created", { subscriptionId: "sub_term", sessionId: session.sessionId, status: "incomplete" }, 105));
  send(sim, evt("subscription_canceled", { subscriptionId: "sub_term", reason: null }, 110));
  assert.equal(sim.getSnapshot().sessions[0].status, "canceled_by_subscription");
  const failed = send(sim, evt("payment_failed", { ...payData(session, "pay_term"), failureCode: null }, 120));
  assert.equal(failed.reason, "payment-failed-for-canceled_by_subscription-session");
  assert.equal(sim.getSnapshot().sessions[0].status, "canceled_by_subscription");
  const created = send(sim, evt("subscription_created", { subscriptionId: "sub_term2", sessionId: session.sessionId, status: "active" }, 130));
  assert.equal(created.reason, "subscription-for-canceled_by_subscription-session");
  assert.equal(sim.canAccess({ kind: "membership" }).allowed, false);
});

test("audit: refund while a dispute is open is flagged as double-recovery risk", () => {
  const sim = makeSim();
  const { session } = checkout(sim, "flagship-package", 10000);
  send(sim, evt("payment_succeeded", payData(session, "pay_both")));
  send(sim, evt("dispute_opened", { paymentId: "pay_both", disputeId: "dp_both", amountMinor: 10000, currency: "USD" }, 200));
  const refund = send(sim, evt("refund_issued", { paymentId: "pay_both", refundId: "ref_both", amountMinor: 10000, currency: "USD" }, 210));
  assert.equal(refund.detail.disputeOpen, true);
  assert.ok(sim.getSnapshot().flags.some((f) => f.code === "refund-while-dispute-open"));
});

test("audit2: second successful payment for the same invoice cannot re-apply credit", () => {
  const sim = makeSim({}, {
    initialCreditBalanceMinor: 4000,
    membership: { itemId: "membership-core", subscriptionId: "sub_inv", status: "active", priceMinor: 5000, currency: "USD" },
  });
  const first = send(sim, evt("payment_succeeded", {
    sessionId: null, subscriptionId: "sub_inv", invoiceId: "inv_dup", paymentId: "pay_inv1",
    amountMinor: 1000, currency: "USD",
  }, 100));
  assert.equal(first.detail.creditAppliedMinor, 4000);
  const second = send(sim, evt("payment_succeeded", {
    sessionId: null, subscriptionId: "sub_inv", invoiceId: "inv_dup", paymentId: "pay_inv2",
    amountMinor: 5000, currency: "USD",
  }, 110));
  assert.equal(second.reason, "duplicate-invoice-payment");
  assert.equal(sim.getSnapshot().credit.balanceMinor, 0);
  assert.equal(sim.getSnapshot().payments.length, 1);
});

test("audit2: unimplemented dispute/refund policies cannot be configured as decided", async () => {
  const { validateCheckoutWebhookConfig } = await import("./config.mjs");
  const config = testConfig({ disputeAccessPolicy: true });
  assert.ok(validateCheckoutWebhookConfig(config).some((e) => e.includes("disputeAccessPolicy")));
  const config2 = testConfig({ refundOwnershipPolicy: false });
  assert.ok(validateCheckoutWebhookConfig(config2).some((e) => e.includes("refundOwnershipPolicy")));
});
