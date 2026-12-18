// S5 — the payments Adapter (spec §6.1–6.2; owed item 2's provider
// half). The Adapter TRANSLATES to the payment provider and decides
// nothing: every amount it carries came from the one resolver call
// the checkout flow made (checkout-flow.ts), never from a client,
// never from this file. Replacing the provider is a config-and-
// Adapter change (config: payments_provider), never a rewrite of
// the purchase logic.
//
// D1 (DECIDED 2026-12-18): the provider is Stripe — already in the
// business's stack. StripePaymentsAdapter below speaks Stripe's real
// Checkout Sessions API shape through an injected transport, and
// verifies webhook signatures by Stripe's documented scheme
// (HMAC-SHA256 over "<timestamp>.<raw body>" with the endpoint's
// signing secret, timestamp tolerance from config) — the same
// verification Stripe's own SDK performs. Verification FAILS
// CLOSED: a missing secret, a missing or malformed header, a stale
// timestamp, or a mismatched signature all return false, and any
// internal error is caught and returns false.
//
// SECRETS: this file holds none. Keys reach the Adapter only through
// the factory's env argument (names: STRIPE_SECRET_KEY,
// STRIPE_WEBHOOK_SECRET), supplied by the caller from the
// environment at wiring time. With either missing, the Adapter is
// `configured: false`: session creation throws PaymentsNotConfigured
// and every signature check fails. Supplying the real test-mode
// keys is the owner's gate (spec §9) — nothing here requests,
// generates, or stores a credential.
//
// TEST MODE ONLY: the transport is injected, and the test suites
// inject a recording stub — no network call and no real key exists
// anywhere in this slice. The default transport performs the real
// HTTPS call and is exercised only when a deploy wires it with real
// (test-mode, at this stage) keys.

import { createHmac, timingSafeEqual } from "node:crypto";
import { CHECKOUT_PATHS, PURCHASE_CONFIG as C, catalogueProduct } from "./config";
import type { Door, ProductKind } from "./types";

/** The provider is not wired: no keys were supplied at construction.
 *  Thrown by session creation; signature verification simply fails. */
export class PaymentsNotConfigured extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentsNotConfigured";
  }
}

// ——— The Adapter's vocabulary ———
// Dollars at this boundary are the resolver's dollars; the minor
// unit conversion happens inside each provider Adapter (Stripe
// counts cents), so the flow never thinks in cents except when it
// compares a settlement event's amount against the attempt.

export interface ProviderSessionRequest {
  business_id: string; // the instance this session belongs to (§5.1.1)
  attempt_id: string; // the instance's checkout attempt (checkout-flow.ts)
  idempotency_key: string; // minted by the instance BEFORE the session exists (§6.3)
  account_id: string;
  person_id: string;
  product_kind: ProductKind;
  door: Door;
  amount: number; // the resolver's amount — the only amount there is
  currency: string;
  base_url: string; // the site's own origin; return paths are config (CHECKOUT_PATHS)
}

export interface ProviderSession {
  provider: string;
  provider_session_id: string;
  url: string | null; // where the buyer pays, on the provider's hosted page element of the native flow
  status: string;
}

export type ProviderEventKind = "settlement" | "payment_failed" | "session_expired" | "other";

/** A provider webhook event, normalized by the Adapter. The flow
 *  (checkout-flow.ts) reads only this shape — provider JSON never
 *  crosses the Adapter boundary. */
export interface NormalizedProviderEvent {
  event_id: string;
  kind: ProviderEventKind;
  raw_type: string; // the provider's own event type, for the log
  provider_session_id: string | null;
  provider_transaction_id: string | null; // the settled charge's provider id (settlements)
  amount_minor: number | null; // settled amount in the provider's minor units (settlements)
  currency: string | null;
  // The payment identity the provider reports for the charge (a card
  // fingerprint where the provider surfaces one consistently).
  payment_identity_id: string | null;
}

/** The provider's own record of a session, normalized — what the
 *  S6 status re-check reads when the settlement webhook is delayed
 *  or lost (spec §6.4). `payment_status: "pending"` is the async
 *  case: the buyer finished at the provider, money is in flight,
 *  and there is no transaction to settle against yet. */
export interface ProviderSessionStatus {
  provider_session_id: string;
  status: "open" | "complete" | "expired";
  payment_status: "paid" | "unpaid" | "pending";
  provider_transaction_id: string | null;
  amount_minor: number | null;
  currency: string | null;
  payment_identity_id: string | null;
}

export interface PaymentsAdapter {
  readonly provider: string;
  readonly configured: boolean;
  createCheckoutSession(req: ProviderSessionRequest): Promise<ProviderSession>;
  /** Fail closed: anything but a positively verified signature is false. */
  verifyWebhookSignature(rawBody: string, signatureHeader: string | null, now: number): boolean;
  /** Parse a VERIFIED body into the normalized shape; null when the
   *  body is not a well-formed event envelope at all. */
  parseWebhookEvent(rawBody: string): NormalizedProviderEvent | null;
  /** Ask the provider what became of a session (S6's re-check).
   *  Read-only: asking settles nothing by itself. */
  retrieveCheckoutSession(provider_session_id: string): Promise<ProviderSessionStatus>;
}

// ——— Stripe (D1) ———

/** The one network seam. The default performs the real call; tests
 *  inject a recording stub and no network is touched. */
export type StripeTransport = (req: {
  method: string;
  path: string;
  form: Record<string, string>;
  idempotency_key: string;
  secret_key: string;
}) => Promise<{ status: number; body: unknown }>;

const defaultStripeTransport: StripeTransport = async (req) => {
  const res = await fetch(`https://api.stripe.com/v1${req.path}`, {
    method: req.method,
    headers: {
      Authorization: `Bearer ${req.secret_key}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": req.idempotency_key,
    },
    // A GET (the S6 session re-check) carries no body.
    body: req.method === "GET" ? undefined : new URLSearchParams(req.form).toString(),
  });
  const body: unknown = await res.json().catch(() => null);
  return { status: res.status, body };
};

export interface StripeAdapterOptions {
  secret_key: string | null;
  webhook_secret: string | null;
  transport?: StripeTransport;
  tolerance_seconds?: number; // defaults to config's webhook_tolerance_seconds
}

export class StripePaymentsAdapter implements PaymentsAdapter {
  readonly provider = "stripe";
  private readonly secretKey: string | null;
  private readonly webhookSecret: string | null;
  private readonly transport: StripeTransport;
  private readonly toleranceSeconds: number;

  constructor(opts: StripeAdapterOptions) {
    this.secretKey = opts.secret_key;
    this.webhookSecret = opts.webhook_secret;
    this.transport = opts.transport ?? defaultStripeTransport;
    this.toleranceSeconds = opts.tolerance_seconds ?? C.webhook_tolerance_seconds;
  }

  get configured(): boolean {
    return this.secretKey !== null && this.webhookSecret !== null;
  }

  async createCheckoutSession(req: ProviderSessionRequest): Promise<ProviderSession> {
    if (!this.secretKey) {
      throw new PaymentsNotConfigured(
        "Stripe is not wired: no secret key was supplied (STRIPE_SECRET_KEY) — supplying the test-mode key is the owner's gate",
      );
    }
    // The form Stripe's Checkout Sessions API expects. The amount is
    // the resolver's, converted once, here, to minor units; the
    // metadata carries the instance's own keys so the settlement
    // event can be matched back to the attempt without trusting
    // anything the buyer touched.
    const form: Record<string, string> = {
      mode: "payment",
      success_url: `${req.base_url}${CHECKOUT_PATHS.success_path}?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${req.base_url}${CHECKOUT_PATHS.cancel_path}`,
      client_reference_id: req.attempt_id,
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": req.currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]": String(Math.round(req.amount * 100)),
      "line_items[0][price_data][product_data][name]": catalogueProduct(req.product_kind).label,
      "metadata[attempt_id]": req.attempt_id,
      "metadata[business_id]": req.business_id,
      "metadata[account_id]": req.account_id,
      "metadata[person_id]": req.person_id,
      "metadata[product_kind]": req.product_kind,
      "metadata[door]": req.door,
    };
    const res = await this.transport({
      method: "POST",
      path: "/checkout/sessions",
      form,
      idempotency_key: req.idempotency_key,
      secret_key: this.secretKey,
    });
    const body = res.body as { id?: string; url?: string; status?: string } | null;
    if (res.status < 200 || res.status >= 300 || !body || typeof body.id !== "string") {
      throw new Error(`Stripe session creation failed (HTTP ${res.status})`);
    }
    return {
      provider: this.provider,
      provider_session_id: body.id,
      url: typeof body.url === "string" ? body.url : null,
      status: typeof body.status === "string" ? body.status : "open",
    };
  }

  /**
   * Stripe's signature scheme, verified exactly as documented:
   * the header carries `t=<unix seconds>` and one or more
   * `v1=<hex HMAC-SHA256>` over the string "<t>.<raw body>", keyed
   * by the endpoint's signing secret; the timestamp must sit inside
   * the tolerance window. Any anomaly — no secret configured, no
   * header, no timestamp, no signature, a stale timestamp, a
   * malformed signature, a mismatch — is a refusal. Timing-safe
   * comparison, and the whole check is wrapped so an internal error
   * can only ever refuse.
   */
  /**
   * The provider status re-check (S6, spec §6.4): read the
   * session's own record back from Stripe. Paid is paid; a complete
   * session whose payment has not landed is "pending" (the async
   * case — money in flight, no transaction yet); anything else
   * unpaid is unpaid. Throws when unconfigured, like session
   * creation — a re-check that cannot ask must fail loudly to its
   * caller, never guess.
   */
  async retrieveCheckoutSession(provider_session_id: string): Promise<ProviderSessionStatus> {
    if (!this.secretKey) {
      throw new PaymentsNotConfigured(
        "Stripe is not wired: no secret key was supplied (STRIPE_SECRET_KEY) — supplying the test-mode key is the owner's gate",
      );
    }
    const res = await this.transport({
      method: "GET",
      path: `/checkout/sessions/${encodeURIComponent(provider_session_id)}`,
      form: {},
      idempotency_key: `recheck:${provider_session_id}`,
      secret_key: this.secretKey,
    });
    const obj = (res.body ?? {}) as Record<string, unknown>;
    if (res.status < 200 || res.status >= 300 || typeof obj.id !== "string") {
      throw new Error(`Stripe session retrieval failed (HTTP ${res.status})`);
    }
    const paid = obj.payment_status === "paid";
    const status = obj.status === "complete" || obj.status === "expired" ? obj.status : "open";
    const metadata = (typeof obj.metadata === "object" && obj.metadata !== null
      ? obj.metadata
      : {}) as Record<string, unknown>;
    return {
      provider_session_id: obj.id,
      status,
      payment_status: paid ? "paid" : status === "complete" ? "pending" : "unpaid",
      provider_transaction_id: paid && typeof obj.payment_intent === "string" ? obj.payment_intent : null,
      amount_minor: paid && typeof obj.amount_total === "number" ? obj.amount_total : null,
      currency: typeof obj.currency === "string" ? obj.currency : null,
      payment_identity_id: typeof metadata.payment_identity_id === "string"
        ? metadata.payment_identity_id
        : paid && typeof obj.payment_intent === "string"
          ? `stripe-payment:${obj.payment_intent}`
          : null,
    };
  }

  verifyWebhookSignature(rawBody: string, signatureHeader: string | null, now: number): boolean {
    try {
      if (!this.webhookSecret || !signatureHeader) return false;
      let timestamp: string | null = null;
      const signatures: string[] = [];
      for (const part of signatureHeader.split(",")) {
        const eq = part.indexOf("=");
        if (eq < 0) continue;
        const key = part.slice(0, eq).trim();
        const value = part.slice(eq + 1).trim();
        if (key === "t") timestamp = value;
        else if (key === "v1") signatures.push(value);
      }
      if (timestamp === null || signatures.length === 0) return false;
      const ts = Number(timestamp);
      if (!Number.isFinite(ts)) return false;
      if (Math.abs(now / 1000 - ts) > this.toleranceSeconds) return false;
      const expected = createHmac("sha256", this.webhookSecret)
        .update(`${timestamp}.${rawBody}`, "utf8")
        .digest();
      return signatures.some((sig) => {
        if (!/^[0-9a-fA-F]+$/.test(sig)) return false;
        const given = Buffer.from(sig, "hex");
        return given.length === expected.length && timingSafeEqual(given, expected);
      });
    } catch {
      return false; // fail closed — an error is a refusal, never a pass
    }
  }

  parseWebhookEvent(rawBody: string): NormalizedProviderEvent | null {
    let evt: unknown;
    try {
      evt = JSON.parse(rawBody);
    } catch {
      return null;
    }
    if (typeof evt !== "object" || evt === null) return null;
    const e = evt as { id?: unknown; type?: unknown; data?: { object?: unknown } };
    if (typeof e.id !== "string" || typeof e.type !== "string") return null;
    const obj = (typeof e.data?.object === "object" && e.data.object !== null
      ? e.data.object
      : {}) as Record<string, unknown>;
    const base: NormalizedProviderEvent = {
      event_id: e.id,
      kind: "other",
      raw_type: e.type,
      provider_session_id: typeof obj.id === "string" ? obj.id : null,
      provider_transaction_id: null,
      amount_minor: null,
      currency: null,
      payment_identity_id: null,
    };
    switch (e.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        // A completed session that is not PAID settles nothing — it
        // is not a settlement, whatever the session's status says.
        if (e.type === "checkout.session.completed" && obj.payment_status !== "paid") return base;
        const metadata = (typeof obj.metadata === "object" && obj.metadata !== null
          ? obj.metadata
          : {}) as Record<string, unknown>;
        return {
          ...base,
          kind: "settlement",
          provider_transaction_id: typeof obj.payment_intent === "string" ? obj.payment_intent : null,
          amount_minor: typeof obj.amount_total === "number" ? obj.amount_total : null,
          currency: typeof obj.currency === "string" ? obj.currency : null,
          // The identity the one-per-person check compares. A real
          // card fingerprint requires fetching the PaymentMethod —
          // a go-live seam (named in the S5 report); until then the
          // payment intent is the identity token, and a provider
          // that surfaces a fingerprint in metadata wins.
          payment_identity_id: typeof metadata.payment_identity_id === "string"
            ? metadata.payment_identity_id
            : typeof obj.payment_intent === "string"
              ? `stripe-payment:${obj.payment_intent}`
              : null,
        };
      }
      case "checkout.session.async_payment_failed":
        return { ...base, kind: "payment_failed" };
      case "checkout.session.expired":
        return { ...base, kind: "session_expired" };
      default:
        return base;
    }
  }
}

// ——— The factory ———

export interface PaymentsEnv {
  STRIPE_SECRET_KEY?: string | null;
  STRIPE_WEBHOOK_SECRET?: string | null;
}

/**
 * Build the configured provider's Adapter (config: payments_provider;
 * D1: Stripe). Secrets arrive ONLY through `env`, from the caller's
 * environment — this file reads no environment itself, so tests are
 * hermetic and no credential ever sits in code or config.
 */
export function createPaymentsAdapter(env: PaymentsEnv, transport?: StripeTransport): PaymentsAdapter {
  switch (C.payments_provider as string) {
    case "stripe":
      return new StripePaymentsAdapter({
        secret_key: env.STRIPE_SECRET_KEY ?? null,
        webhook_secret: env.STRIPE_WEBHOOK_SECRET ?? null,
        transport,
      });
    default:
      throw new Error(`payments_provider "${C.payments_provider}" has no Adapter — add one beside payments.ts`);
  }
}

// ——— The fake Adapter (tests + offline preview) ———
// Implements the same interface with the same discipline — its own
// HMAC signing scheme over the raw body, fail-closed verification,
// provider-side idempotency (one idempotency key → one session) —
// so the checkout flow's tests exercise the real contract, not a
// shortcut. Its event payloads use a small fake envelope; the flow
// only ever sees the normalized shape above.

interface FakeEventEnvelope {
  id: string;
  type: string;
  data: {
    session_id?: string;
    transaction_id?: string;
    amount_minor?: number;
    currency?: string;
    payment_identity_id?: string;
  };
}

export class FakePaymentsAdapter implements PaymentsAdapter {
  readonly provider = "fake";
  readonly configured = true;
  /** Every session-creation request that reached the "provider". */
  readonly requests: ProviderSessionRequest[] = [];
  private readonly secret: string;
  private readonly byIdempotency = new Map<string, ProviderSession>();
  private readonly requestBySession = new Map<string, ProviderSessionRequest>();
  private readonly outcomeBySession = new Map<string, Partial<ProviderSessionStatus>>();
  private seq = 0;

  constructor(secret: string) {
    this.secret = secret;
  }

  async createCheckoutSession(req: ProviderSessionRequest): Promise<ProviderSession> {
    const existing = this.byIdempotency.get(req.idempotency_key);
    if (existing) return existing; // the provider honours the idempotency key
    this.requests.push(req);
    const session: ProviderSession = {
      provider: this.provider,
      provider_session_id: `fake_cs_${++this.seq}`,
      url: `https://pay.fake.test/session/${this.seq}`,
      status: "open",
    };
    this.byIdempotency.set(req.idempotency_key, session);
    this.requestBySession.set(session.provider_session_id, req);
    return session;
  }

  /** Test-side: what the provider's own record says about a session
   *  (S6's re-check reads it). Until a test says otherwise, a fake
   *  session stands open and unpaid. */
  setSessionOutcome(provider_session_id: string, outcome: Partial<ProviderSessionStatus>): void {
    this.outcomeBySession.set(provider_session_id, outcome);
  }

  async retrieveCheckoutSession(provider_session_id: string): Promise<ProviderSessionStatus> {
    const req = this.requestBySession.get(provider_session_id);
    if (!req) throw new Error(`fake provider has no session ${provider_session_id}`);
    const o = this.outcomeBySession.get(provider_session_id) ?? {};
    return {
      provider_session_id,
      status: o.status ?? "open",
      payment_status: o.payment_status ?? "unpaid",
      provider_transaction_id: o.provider_transaction_id ?? null,
      amount_minor: o.amount_minor ?? Math.round(req.amount * 100),
      currency: o.currency ?? req.currency,
      payment_identity_id: o.payment_identity_id ?? "card-fake-1",
    };
  }

  /** The fake's signature over a body — what its "webhooks" carry. */
  sign(rawBody: string): string {
    return createHmac("sha256", this.secret).update(rawBody, "utf8").digest("hex");
  }

  verifyWebhookSignature(rawBody: string, signatureHeader: string | null, _now: number): boolean {
    try {
      if (!signatureHeader) return false;
      const expected = Buffer.from(this.sign(rawBody), "utf8");
      const given = Buffer.from(signatureHeader, "utf8");
      return given.length === expected.length && timingSafeEqual(given, expected);
    } catch {
      return false;
    }
  }

  parseWebhookEvent(rawBody: string): NormalizedProviderEvent | null {
    let evt: unknown;
    try {
      evt = JSON.parse(rawBody);
    } catch {
      return null;
    }
    if (typeof evt !== "object" || evt === null) return null;
    const e = evt as Partial<FakeEventEnvelope>;
    if (typeof e.id !== "string" || typeof e.type !== "string" || typeof e.data !== "object" || e.data === null) {
      return null;
    }
    const d = e.data;
    const base: NormalizedProviderEvent = {
      event_id: e.id,
      kind: "other",
      raw_type: e.type,
      provider_session_id: typeof d.session_id === "string" ? d.session_id : null,
      provider_transaction_id: null,
      amount_minor: null,
      currency: null,
      payment_identity_id: null,
    };
    switch (e.type) {
      case "payment_settled":
        return {
          ...base,
          kind: "settlement",
          provider_transaction_id: typeof d.transaction_id === "string" ? d.transaction_id : null,
          amount_minor: typeof d.amount_minor === "number" ? d.amount_minor : null,
          currency: typeof d.currency === "string" ? d.currency : null,
          payment_identity_id: typeof d.payment_identity_id === "string" ? d.payment_identity_id : null,
        };
      case "payment_failed":
        return { ...base, kind: "payment_failed" };
      case "session_expired":
        return { ...base, kind: "session_expired" };
      default:
        return base;
    }
  }

  // ——— Test-side event builders ———
  // What the fake provider would POST to the webhook endpoint: a raw
  // body plus its signature. Tests deliver these to receiveWebhook.

  buildEvent(evt: FakeEventEnvelope): { rawBody: string; signatureHeader: string } {
    const rawBody = JSON.stringify(evt);
    return { rawBody, signatureHeader: this.sign(rawBody) };
  }

  settlementEvent(
    session: ProviderSession,
    req: ProviderSessionRequest,
    overrides: Partial<FakeEventEnvelope["data"]> & { event_id?: string } = {},
  ): { rawBody: string; signatureHeader: string } {
    const { event_id, ...data } = overrides;
    return this.buildEvent({
      id: event_id ?? `fake_evt_${session.provider_session_id}`,
      type: "payment_settled",
      data: {
        session_id: session.provider_session_id,
        transaction_id: `fake_txn_${session.provider_session_id}`,
        amount_minor: Math.round(req.amount * 100),
        currency: req.currency,
        payment_identity_id: "card-fake-1",
        ...data,
      },
    });
  }
}
