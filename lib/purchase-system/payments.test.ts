// S5 tests — the payments Adapter (spec §6.1–6.2; D1: Stripe).
// The Stripe Adapter is exercised through a RECORDING STUB TRANSPORT:
// no network, no real key anywhere. Signature verification uses
// Stripe's real documented scheme (HMAC-SHA256 over
// "<timestamp>.<body>"), computed here with synthetic fixture
// secrets — a fixture string is not a credential and authenticates
// to nothing.
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/payments.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  FakePaymentsAdapter, PaymentsNotConfigured, StripePaymentsAdapter,
  createPaymentsAdapter, type ProviderSessionRequest, type StripeTransport,
} from "./payments";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const FIXTURE_KEY = "sk_test_synthetic_fixture_not_a_key";
const FIXTURE_SECRET = "whsec_synthetic_fixture_not_a_secret";

const sessionRequest = (overrides: Partial<ProviderSessionRequest> = {}): ProviderSessionRequest => ({
  business_id: "fl-best-trainer",
  attempt_id: "attempt-1",
  idempotency_key: "fl-best-trainer:attempt-1",
  account_id: "acct-1",
  person_id: "person-1",
  product_kind: "flagship_package",
  door: "window",
  amount: 763,
  currency: "USD",
  base_url: "https://preview.example.test",
  ...overrides,
});

/** A stub transport that records the request and answers like Stripe. */
const recordingTransport = (captured: { req?: Parameters<StripeTransport>[0] }): StripeTransport =>
  async (req) => {
    captured.req = req;
    return {
      status: 200,
      body: { id: "cs_test_fixture123", url: "https://checkout.stripe.com/c/pay/cs_test_fixture123", status: "open" },
    };
  };

test("Stripe session creation carries the resolver's amount and the instance's keys — from one input, unchanged", async () => {
  const captured: { req?: Parameters<StripeTransport>[0] } = {};
  const adapter = new StripePaymentsAdapter({
    secret_key: FIXTURE_KEY, webhook_secret: FIXTURE_SECRET, transport: recordingTransport(captured),
  });
  const session = await adapter.createCheckoutSession(sessionRequest());

  assert.equal(session.provider_session_id, "cs_test_fixture123");
  const form = captured.req!.form;
  assert.equal(captured.req!.path, "/checkout/sessions");
  assert.equal(captured.req!.idempotency_key, "fl-best-trainer:attempt-1");
  assert.equal(captured.req!.secret_key, FIXTURE_KEY); // the key travels to the transport only, never into a record
  assert.equal(form["mode"], "payment");
  assert.equal(form["line_items[0][price_data][unit_amount]"], "76300"); // $763, converted once, here
  assert.equal(form["line_items[0][price_data][currency]"], "usd");
  assert.equal(form["client_reference_id"], "attempt-1");
  assert.equal(form["metadata[attempt_id]"], "attempt-1");
  assert.equal(form["metadata[business_id]"], "fl-best-trainer");
  assert.equal(form["metadata[account_id]"], "acct-1");
  assert.equal(form["metadata[person_id]"], "person-1");
  assert.equal(form["metadata[product_kind]"], "flagship_package");
  assert.equal(form["metadata[door]"], "window");
  assert.match(form["success_url"], /^https:\/\/preview\.example\.test\/purchase-preview\/return/);
  assert.match(form["cancel_url"], /^https:\/\/preview\.example\.test\/purchase-preview\/cancelled$/);
});

test("an unconfigured adapter fails closed: no session, and no signature ever verifies", async () => {
  const adapter = createPaymentsAdapter({}); // no keys supplied — the owner's gate is still shut
  assert.equal(adapter.configured, false);
  await assert.rejects(() => adapter.createCheckoutSession(sessionRequest()), PaymentsNotConfigured);
  const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed", data: { object: {} } });
  const t = Math.floor(T0 / 1000);
  const sig = createHmac("sha256", FIXTURE_SECRET).update(`${t}.${body}`).digest("hex");
  assert.equal(adapter.verifyWebhookSignature(body, `t=${t},v1=${sig}`, T0), false);
});

test("Stripe signature verification: the real scheme passes, and every anomaly fails closed", () => {
  const adapter = new StripePaymentsAdapter({
    secret_key: FIXTURE_KEY, webhook_secret: FIXTURE_SECRET, transport: recordingTransport({}),
  });
  const body = JSON.stringify({ id: "evt_9", type: "checkout.session.completed", data: { object: { id: "cs_1" } } });
  const t = Math.floor(T0 / 1000);
  const sign = (secret: string, ts: number, payload: string) =>
    createHmac("sha256", secret).update(`${ts}.${payload}`).digest("hex");

  // The genuine article: correct secret, correct body, fresh timestamp.
  assert.equal(adapter.verifyWebhookSignature(body, `t=${t},v1=${sign(FIXTURE_SECRET, t, body)}`, T0), true);
  // A second, valid v1 among invalid ones (key rotation) still verifies.
  assert.equal(
    adapter.verifyWebhookSignature(body, `t=${t},v1=${"0".repeat(64)},v1=${sign(FIXTURE_SECRET, t, body)}`, T0),
    true,
  );
  // Tampered body, wrong secret, stale timestamp, missing pieces, garbage.
  assert.equal(adapter.verifyWebhookSignature(`${body} `, `t=${t},v1=${sign(FIXTURE_SECRET, t, body)}`, T0), false);
  assert.equal(adapter.verifyWebhookSignature(body, `t=${t},v1=${sign("whsec_other_fixture", t, body)}`, T0), false);
  const stale = t - 301; // one second past the 300s tolerance in config
  assert.equal(adapter.verifyWebhookSignature(body, `t=${stale},v1=${sign(FIXTURE_SECRET, stale, body)}`, T0), false);
  assert.equal(adapter.verifyWebhookSignature(body, null, T0), false);
  assert.equal(adapter.verifyWebhookSignature(body, "", T0), false);
  assert.equal(adapter.verifyWebhookSignature(body, "not-a-stripe-header", T0), false);
  assert.equal(adapter.verifyWebhookSignature(body, `t=${t}`, T0), false);
  assert.equal(adapter.verifyWebhookSignature(body, `v1=${sign(FIXTURE_SECRET, t, body)}`, T0), false);
});

test("Stripe event parsing: paid completes settle; unpaid completes do not; unknown types ride as other", () => {
  const adapter = new StripePaymentsAdapter({
    secret_key: FIXTURE_KEY, webhook_secret: FIXTURE_SECRET, transport: recordingTransport({}),
  });
  const paid = adapter.parseWebhookEvent(JSON.stringify({
    id: "evt_paid", type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_1", payment_status: "paid", payment_intent: "pi_123",
        amount_total: 76300, currency: "usd", metadata: { attempt_id: "attempt-1" },
      },
    },
  }));
  assert.equal(paid?.kind, "settlement");
  assert.equal(paid?.provider_session_id, "cs_1");
  assert.equal(paid?.provider_transaction_id, "pi_123");
  assert.equal(paid?.amount_minor, 76300);
  assert.equal(paid?.currency, "usd");
  assert.equal(paid?.payment_identity_id, "stripe-payment:pi_123");

  const unpaid = adapter.parseWebhookEvent(JSON.stringify({
    id: "evt_unpaid", type: "checkout.session.completed",
    data: { object: { id: "cs_2", payment_status: "unpaid", payment_intent: "pi_9", amount_total: 76300, currency: "usd" } },
  }));
  assert.equal(unpaid?.kind, "other"); // a completed-but-unpaid session settles nothing

  const expired = adapter.parseWebhookEvent(JSON.stringify({
    id: "evt_exp", type: "checkout.session.expired", data: { object: { id: "cs_3" } },
  }));
  assert.equal(expired?.kind, "session_expired");

  const other = adapter.parseWebhookEvent(JSON.stringify({
    id: "evt_x", type: "invoice.paid", data: { object: { id: "in_1" } },
  }));
  assert.equal(other?.kind, "other");
  assert.equal(adapter.parseWebhookEvent("{not json"), null);
  assert.equal(adapter.parseWebhookEvent(JSON.stringify({ type: "no.id.here" })), null);
});

test("the fake adapter honours idempotency keys and its signatures verify — and fail closed", async () => {
  const fake = new FakePaymentsAdapter("fake-fixture-secret");
  const req = sessionRequest();
  const s1 = await fake.createCheckoutSession(req);
  const s2 = await fake.createCheckoutSession(req); // same idempotency key
  assert.equal(s2.provider_session_id, s1.provider_session_id);
  assert.equal(fake.requests.length, 1); // the provider was asked once

  const { rawBody, signatureHeader } = fake.settlementEvent(s1, req);
  assert.equal(fake.verifyWebhookSignature(rawBody, signatureHeader, T0), true);
  assert.equal(fake.verifyWebhookSignature(`${rawBody} `, signatureHeader, T0), false);
  assert.equal(fake.verifyWebhookSignature(rawBody, null, T0), false);
  assert.equal(fake.verifyWebhookSignature(rawBody, "0".repeat(64), T0), false);
});
