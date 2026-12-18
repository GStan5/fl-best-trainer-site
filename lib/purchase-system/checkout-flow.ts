// S5 — the wired checkout (spec §6.2–6.3; owed item 2's flow half).
//
// THE SHAPE, end to end:
//   beginCheckout  — ONE resolver call prices the buyer; the attempt
//                    stores that result; the Adapter opens a provider
//                    session carrying exactly that amount. Beginning
//                    a checkout creates NO purchase record, grants NO
//                    entitlement, and opens / extends / consumes NO
//                    window or lock (criteria 5, 21).
//   return view    — the buyer's return from payment is DISPLAY
//                    ONLY (§6.2.2): it reads the attempt and changes
//                    nothing. It never grants, never settles.
//   receiveWebhook — the provider's SIGNED settlement event is the
//                    ONLY trigger that creates a purchase record and
//                    runs the grant step (§6.2.3). Signature first,
//                    before parsing, before any idempotency shortcut;
//                    unverified deliveries are rejected, logged, and
//                    do NOT consume the event id, so a correctly
//                    signed redelivery can still land. Duplicate
//                    deliveries and duplicate settlements are logged
//                    no-ops: one transaction yields one record, one
//                    entitlement set, one credit set (criterion 3).
//
// WHAT THIS SLICE DELIBERATELY DOES NOT BUILD (named, not silent):
// the failure STATES of §6.4 — payment_confirming, grant_pending,
// amount_mismatch as a record state, the duplicate-charge refund —
// are S6's. Where a settlement cannot be honoured here (amount
// differs from the resolver's, window price void at settlement), S5
// refuses: nothing is recorded, nothing grants, and the refusal is
// written to the webhook log where S6's machinery and S8's close
// will pick it up. A settled payment with ungranted entitlements
// cannot pass silently either: the grant step's failure is caught,
// logged as grant_failed, and retrySettlementEffects re-runs the
// (idempotent) steps until they complete.
//
// The attempt book is working state beside the registry — the
// durable facts (records, grants, credits) land in the registry
// itself. Persisting attempts and the webhook log rides the same
// parked schema gate as the rest of the store (open item, S5
// report); nothing here touches a database.
//
// Rules ported from the retired Stan simulation
// (grim/stan-checkout-webhook — see the S5 report for the full
// mapping): verification before parsing and before idempotency;
// only an exactly-true verifier result processes an event;
// unverified deliveries never consume the event id; unknown event
// types are ignored-and-consumed; events for unseen sessions are
// deferred WITHOUT consuming their id, for provider redelivery.

import { INSTANCE_CONFIG, PURCHASE_CONFIG as C } from "./config";
import { grantBridgeEntitlements } from "./bridge";
import type { PaymentsAdapter } from "./payments";
import { onFlagshipPurchase } from "./referral";
import {
  assessWindowUseAtPayment, doorForPriceState, recordSettledPurchase,
  resolvePrice, windowReference,
} from "./resolver";
import { getPerson, iso, ms, nextId } from "./spine";
import { flagshipKind } from "./types";
import type {
  Door, FlagshipProduct, ProductKind, PurchaseRecord, Registry, ResolvedPrice,
} from "./types";

// ——— The attempt book ———

export type AttemptStatus = "open" | "settled" | "abandoned" | "payment_failed";

export interface CheckoutAttempt {
  attempt_id: string;
  business_id: string;
  person_id: string;
  account_id: string;
  product: FlagshipProduct;
  product_kind: ProductKind;
  // The ONE resolver call's output. The order summary printed it,
  // the provider session charges it, and the purchase record stores
  // it — the same figure from the same call (criterion 2).
  resolved: ResolvedPrice;
  door: Door;
  window_reference: string | null; // snapshotted at session creation
  idempotency_key: string; // minted before the provider session exists (§6.3)
  provider: string;
  provider_session_id: string;
  session_url: string | null;
  status: AttemptStatus;
  created_at: string; // ISO
  settled_purchase_id: string | null;
  settled_provider_transaction_id: string | null;
  // Settlement effects, tracked per attempt because neither the
  // referral count nor the bridge grant is safe to re-run blindly:
  // each is applied once, and a retry applies only what is missing.
  referral_done: boolean;
  bridge_granted: boolean;
}

export type WebhookOutcome =
  | "settled"
  | "duplicate_delivery" // this event id was already processed — a logged no-op
  | "duplicate_settlement" // this transaction already has its record — a logged no-op
  | "rejected_unverified" // signature failed — rejected, logged, event id NOT consumed
  | "malformed" // verified, but not a usable event — consumed, no mutation
  | "ignored" // verified, a type this flow does not act on — consumed
  | "deferred_unknown_session" // settlement for a session we never made — NOT consumed
  | "amount_mismatch_refused" // settled amount ≠ resolver amount — nothing granted (S6 owns the state)
  | "window_void_refused" // window price void at settlement — nothing granted (S6 owns the remedy)
  | "grant_failed" // record stands, an effect failed — retrySettlementEffects completes it
  | "attempt_expired"
  | "payment_failed"
  | "already_final"; // settlement arrived for an attempt already closed — logged for S6/S8

export interface WebhookLogEntry {
  log_id: string;
  at: string; // ISO
  provider: string;
  event_id: string | null; // null when the body was never trusted enough to read
  outcome: WebhookOutcome;
  signature_verified: boolean;
  detail: string; // one line; amounts and ids, never a raw body or signature
}

export interface CheckoutBook {
  attempts: CheckoutAttempt[];
  webhook_log: WebhookLogEntry[];
  processed_events: Record<string, WebhookOutcome>; // event id → the outcome it produced
  log_seq: number;
}

export function createCheckoutBook(): CheckoutBook {
  return { attempts: [], webhook_log: [], processed_events: {}, log_seq: 0 };
}

function log(
  book: CheckoutBook, provider: string, eventId: string | null,
  outcome: WebhookOutcome, verified: boolean, detail: string, now: number,
): void {
  book.webhook_log.push({
    log_id: `wlog-${++book.log_seq}`,
    at: iso(now),
    provider,
    event_id: eventId,
    outcome,
    signature_verified: verified,
    detail,
  });
}

function consume(book: CheckoutBook, eventId: string, outcome: WebhookOutcome): void {
  book.processed_events[eventId] = outcome;
}

function attemptBySession(book: CheckoutBook, sessionId: string | null): CheckoutAttempt | null {
  if (!sessionId) return null;
  return book.attempts.find((a) => a.provider_session_id === sessionId) ?? null;
}

function purchaseByTransaction(r: Registry, transactionId: string): PurchaseRecord | null {
  for (const person of Object.values(r.persons)) {
    const found = person.purchases.find((x) => x.provider_transaction_id === transactionId);
    if (found) return found;
  }
  return null;
}

// ——— Session creation (§6.2.1) ———

export interface BeginCheckoutResult {
  attempt: CheckoutAttempt;
  session_url: string | null;
}

/**
 * Begin a checkout: resolve the buyer's best entitled price ONCE,
 * snapshot it on the attempt, and open the provider session for
 * exactly that amount. Creates no purchase record and no
 * entitlement; a window or lock is neither opened, extended, nor
 * consumed by beginning (criteria 5, 21).
 *
 * Retries reuse the attempt: pass `attempt_id` from the first call
 * and the same attempt — same idempotency key, same provider
 * session, no second resolver call — comes back (§6.3).
 */
export async function beginCheckout(
  book: CheckoutBook, r: Registry, adapter: PaymentsAdapter,
  personId: string, product: FlagshipProduct, now: number,
  opts: { base_url: string; attempt_id?: string },
): Promise<BeginCheckoutResult> {
  if (opts.attempt_id) {
    const existing = book.attempts.find((a) => a.attempt_id === opts.attempt_id);
    if (existing) {
      if (existing.person_id !== personId || existing.product !== product) {
        throw new Error(`attempt ${opts.attempt_id} belongs to a different buyer or product`);
      }
      if (existing.status !== "open") {
        throw new Error(`attempt ${opts.attempt_id} is ${existing.status} — a settled or closed attempt is never reused`);
      }
      return { attempt: existing, session_url: existing.session_url };
    }
  }

  const person = getPerson(r, personId);
  if (person.account_ids.length === 0) {
    throw new Error("checkout requires an account — accounts are created at a door, never invented at checkout");
  }

  const resolved = resolvePrice(person, product, now); // the ONE resolver call
  const attemptId = nextId(r, "attempt");
  const idempotencyKey = `${r.business_id}:${attemptId}`;
  const door = doorForPriceState(resolved.state);
  const session = await adapter.createCheckoutSession({
    business_id: r.business_id,
    attempt_id: attemptId,
    idempotency_key: idempotencyKey,
    account_id: person.account_ids[0],
    person_id: person.person_id,
    product_kind: flagshipKind(product),
    door,
    amount: resolved.price,
    currency: INSTANCE_CONFIG.currency,
    base_url: opts.base_url,
  });

  const attempt: CheckoutAttempt = {
    attempt_id: attemptId,
    business_id: r.business_id,
    person_id: person.person_id,
    account_id: person.account_ids[0],
    product,
    product_kind: flagshipKind(product),
    resolved,
    door,
    window_reference: windowReference(person, resolved.state, now),
    idempotency_key: idempotencyKey,
    provider: adapter.provider,
    provider_session_id: session.provider_session_id,
    session_url: session.url,
    status: "open",
    created_at: iso(now),
    settled_purchase_id: null,
    settled_provider_transaction_id: null,
    referral_done: false,
    bridge_granted: false,
  };
  book.attempts.push(attempt);
  return { attempt, session_url: session.url };
}

// ——— Return handling (§6.2.2) ———

export interface CheckoutReturnView {
  attempt_id: string;
  status: AttemptStatus;
  headline: string;
}

/**
 * The buyer's return from payment is a DISPLAY event only. This
 * reads the attempt and changes nothing — no record, no grant, no
 * state — whether the settlement webhook has landed or not.
 */
export function checkoutReturnView(book: CheckoutBook, attemptId: string): CheckoutReturnView {
  const attempt = book.attempts.find((a) => a.attempt_id === attemptId);
  if (!attempt) throw new Error(`unknown checkout attempt ${attemptId}`);
  const headline = attempt.status === "settled"
    ? "Payment received — your purchase is on your account."
    : attempt.status === "payment_failed"
      ? "That payment didn't go through — no charge was made."
      : attempt.status === "abandoned"
        ? "This checkout was not completed — no charge was made."
        : "We're confirming your payment with the provider — you don't need to pay again, and nothing is owed twice.";
  return { attempt_id: attempt.attempt_id, status: attempt.status, headline };
}

// ——— Abandonment (§6.4, criterion 5) ———

/**
 * Close every open attempt older than the configured session
 * lifetime as abandoned. An abandoned attempt leaves no purchase
 * record and no entitlement, and the buyer's window or lock is
 * exactly as it was — beginning a checkout never touched them.
 */
export function expireStaleAttempts(book: CheckoutBook, now: number): CheckoutAttempt[] {
  const ttl = C.checkout_attempt_expires_minutes * 60_000;
  const expired: CheckoutAttempt[] = [];
  for (const attempt of book.attempts) {
    if (attempt.status === "open" && now - ms(attempt.created_at) >= ttl) {
      attempt.status = "abandoned";
      expired.push(attempt);
    }
  }
  return expired;
}

// ——— Settlement effects (the grant step's trigger side) ———

/**
 * Run the settlement effects a purchase record carries — the
 * referral count and S3's bridge grant — each exactly once per
 * attempt. Both steps are keyed to the purchase record and safe to
 * retry: a retry applies only the effects still missing. Returns
 * the names of any effects that failed (the caller logs them as
 * grant_failed; the record stands either way).
 */
export function runSettlementEffects(
  book: CheckoutBook, r: Registry, attempt: CheckoutAttempt, now: number,
): { failed: string[] } {
  const failed: string[] = [];
  const person = getPerson(r, attempt.person_id);
  const purchase = person.purchases.find((x) => x.purchase_id === attempt.settled_purchase_id);
  if (!purchase) throw new Error(`attempt ${attempt.attempt_id} has no settled purchase to grant against`);

  if (!attempt.referral_done) {
    try {
      onFlagshipPurchase(r, person, purchase, null, now);
      attempt.referral_done = true;
    } catch {
      failed.push("referral");
    }
  }
  if (!attempt.bridge_granted) {
    try {
      grantBridgeEntitlements(r, person.person_id, purchase.purchase_id, now);
      attempt.bridge_granted = true;
    } catch {
      failed.push("bridge grant");
    }
  }
  void book;
  return { failed };
}

/** Retry the settlement effects for an attempt whose grant failed.
 *  Completes the grant with no operator edit to the record (§6.4's
 *  retry duty, ahead of S6's grant_pending state). */
export function retrySettlementEffects(
  book: CheckoutBook, r: Registry, attemptId: string, now: number,
): { failed: string[] } {
  const attempt = book.attempts.find((a) => a.attempt_id === attemptId);
  if (!attempt) throw new Error(`unknown checkout attempt ${attemptId}`);
  if (attempt.status !== "settled" || !attempt.settled_purchase_id) {
    throw new Error(`attempt ${attemptId} is ${attempt.status} — only a settled attempt has effects to retry`);
  }
  return runSettlementEffects(book, r, attempt, now);
}

// ——— The settlement webhook (§6.2.3) ———

export interface WebhookResult {
  outcome: WebhookOutcome;
  purchase: PurchaseRecord | null;
  detail: string;
}

/**
 * Receive one provider webhook delivery. THE ONLY path that creates
 * a purchase record from a provider event, and the only trigger of
 * the grant step in the wired flow. Order of operations is the
 * security property: verify → parse → idempotency → match →
 * amount → entitlement checks → record → effects.
 */
export async function receiveWebhook(
  book: CheckoutBook, r: Registry, adapter: PaymentsAdapter,
  rawBody: string, signatureHeader: string | null, now: number,
): Promise<WebhookResult> {
  // 1. Verify FIRST — before parsing, before any idempotency
  //    shortcut. Only an exactly-true result processes the event;
  //    an unverified delivery consumes nothing, so a correctly
  //    signed redelivery of the same event can still land.
  let verified = false;
  try {
    verified = adapter.verifyWebhookSignature(rawBody, signatureHeader, now) === true;
  } catch {
    verified = false;
  }
  if (!verified) {
    const detail = "signature verification failed — event rejected, nothing processed, event id not consumed";
    log(book, adapter.provider, null, "rejected_unverified", false, detail, now);
    return { outcome: "rejected_unverified", purchase: null, detail };
  }

  // 2. Parse the verified body. A verified body that is not a
  //    usable event envelope is consumed as malformed — the
  //    provider signed it, so redelivery will never improve it.
  let event: ReturnType<PaymentsAdapter["parseWebhookEvent"]> = null;
  try {
    event = adapter.parseWebhookEvent(rawBody);
  } catch {
    event = null;
  }
  if (!event) {
    const detail = "verified body did not parse as a provider event — consumed as malformed, nothing mutated";
    log(book, adapter.provider, null, "malformed", true, detail, now);
    return { outcome: "malformed", purchase: null, detail };
  }

  // 3. Idempotency of DELIVERY: an event id already processed is a
  //    logged no-op carrying its original outcome.
  const prior = book.processed_events[event.event_id];
  if (prior !== undefined) {
    const detail = `duplicate delivery of event ${event.event_id} — original outcome was ${prior}; nothing re-processed`;
    log(book, adapter.provider, event.event_id, "duplicate_delivery", true, detail, now);
    return { outcome: "duplicate_delivery", purchase: null, detail };
  }

  // 4. Events this flow does not act on are ignored-and-consumed.
  if (event.kind === "other") {
    consume(book, event.event_id, "ignored");
    const detail = `event type ${event.raw_type} is not acted on by the checkout flow — ignored`;
    log(book, adapter.provider, event.event_id, "ignored", true, detail, now);
    return { outcome: "ignored", purchase: null, detail };
  }

  const attempt = attemptBySession(book, event.provider_session_id);

  if (event.kind === "session_expired") {
    if (attempt && attempt.status === "open") {
      attempt.status = "abandoned";
      consume(book, event.event_id, "attempt_expired");
      const detail = `provider session expired — attempt ${attempt.attempt_id} abandoned; no record, no entitlement, no window touched`;
      log(book, adapter.provider, event.event_id, "attempt_expired", true, detail, now);
      return { outcome: "attempt_expired", purchase: null, detail };
    }
    consume(book, event.event_id, "ignored");
    const detail = "session-expiry event for an unknown or already-final attempt — ignored";
    log(book, adapter.provider, event.event_id, "ignored", true, detail, now);
    return { outcome: "ignored", purchase: null, detail };
  }

  if (event.kind === "payment_failed") {
    if (attempt && attempt.status === "open") {
      attempt.status = "payment_failed";
      consume(book, event.event_id, "payment_failed");
      const detail = `payment failed for attempt ${attempt.attempt_id} — no record, no entitlement; the buyer retries at the same resolver price`;
      log(book, adapter.provider, event.event_id, "payment_failed", true, detail, now);
      return { outcome: "payment_failed", purchase: null, detail };
    }
    consume(book, event.event_id, "ignored");
    const detail = "payment-failure event for an unknown or already-final attempt — ignored";
    log(book, adapter.provider, event.event_id, "ignored", true, detail, now);
    return { outcome: "ignored", purchase: null, detail };
  }

  // ——— Settlement ———

  // A settlement with no transaction id or no amount cannot be
  // matched to a resolver figure — consumed as malformed.
  if (!event.provider_transaction_id || event.amount_minor === null || event.currency === null) {
    consume(book, event.event_id, "malformed");
    const detail = "settlement event is missing its transaction id, amount, or currency — consumed as malformed, nothing granted";
    log(book, adapter.provider, event.event_id, "malformed", true, detail, now);
    return { outcome: "malformed", purchase: null, detail };
  }

  // 5. Idempotency of SETTLEMENT: this transaction already has its
  //    record — one record, one entitlement set, one credit set.
  const existing = purchaseByTransaction(r, event.provider_transaction_id);
  if (existing) {
    consume(book, event.event_id, "duplicate_settlement");
    const detail = `transaction ${event.provider_transaction_id} already settled as purchase ${existing.purchase_id} — duplicate settlement, nothing re-granted`;
    log(book, adapter.provider, event.event_id, "duplicate_settlement", true, detail, now);
    return { outcome: "duplicate_settlement", purchase: existing, detail };
  }

  // 6. The settlement must name a session this instance created.
  //    An unseen session is DEFERRED without consuming the event
  //    id — the provider's redelivery can land once the attempt
  //    exists; nothing is granted on an unmatched say-so.
  if (!attempt) {
    const detail = `settlement names session ${event.provider_session_id ?? "(none)"}, which this instance never created — deferred, event id not consumed, nothing granted`;
    log(book, adapter.provider, event.event_id, "deferred_unknown_session", true, detail, now);
    return { outcome: "deferred_unknown_session", purchase: null, detail };
  }

  // 7. A second, distinct settlement for an attempt that already
  //    settled is a duplicate charge in the making: grant nothing
  //    twice and put the sighting in the log for S6/S8.
  if (attempt.status === "settled") {
    consume(book, event.event_id, "duplicate_settlement");
    const detail = `attempt ${attempt.attempt_id} already settled as purchase ${attempt.settled_purchase_id}; a second settlement (${event.provider_transaction_id}) grants nothing and is logged for duplicate-charge handling (S6)`;
    log(book, adapter.provider, event.event_id, "duplicate_settlement", true, detail, now);
    return { outcome: "duplicate_settlement", purchase: null, detail };
  }
  if (attempt.status !== "open") {
    consume(book, event.event_id, "already_final");
    const detail = `settlement arrived for attempt ${attempt.attempt_id}, already ${attempt.status} — nothing granted; logged for the resolution path (S6)`;
    log(book, adapter.provider, event.event_id, "already_final", true, detail, now);
    return { outcome: "already_final", purchase: null, detail };
  }

  // 8. The settled amount must BE the resolver's amount — the same
  //    figure the order summary printed and the session carried.
  //    A difference grants nothing here; S6 owns the
  //    amount_mismatch record state and its remedy.
  const expectedMinor = Math.round(attempt.resolved.price * 100);
  if (event.amount_minor !== expectedMinor || event.currency.toLowerCase() !== INSTANCE_CONFIG.currency.toLowerCase()) {
    consume(book, event.event_id, "amount_mismatch_refused");
    const detail = `settled ${event.amount_minor} ${event.currency} but the resolver's amount was ${expectedMinor} ${INSTANCE_CONFIG.currency} — nothing recorded, nothing granted; the amount_mismatch state and remedy are S6's`;
    log(book, adapter.provider, event.event_id, "amount_mismatch_refused", true, detail, now);
    return { outcome: "amount_mismatch_refused", purchase: null, detail };
  }

  // 9. The one-per-person payment check, with the identity the
  //    provider actually reports for this charge. A VOID refuses
  //    the settlement: checkout() corrects the price BEFORE payment,
  //    and a webhook cannot re-price a settled charge — so the
  //    wired flow grants nothing at the voided price and records
  //    the refusal here for S6's remedy (re-checkout at the
  //    entitled price; the charge's refund rides S6/S7's rails).
  //    The benefit-of-the-doubt case proceeds, flagged in the log.
  let benefitNote: string | null = null;
  if (attempt.resolved.state === "window" && event.payment_identity_id) {
    const person = getPerson(r, attempt.person_id);
    const a = assessWindowUseAtPayment(r, person, event.payment_identity_id);
    if (a.verdict === "void") {
      consume(book, event.event_id, "window_void_refused");
      const detail = `window price void at settlement for attempt ${attempt.attempt_id}: ${a.reason} Nothing recorded, nothing granted; the remedy is S6's`;
      log(book, adapter.provider, event.event_id, "window_void_refused", true, detail, now);
      return { outcome: "window_void_refused", purchase: null, detail };
    }
    if (a.verdict === "benefit_of_doubt") benefitNote = a.note;
  }

  // 10. Create the record — the same builder checkout() uses, fed
  //     the attempt's snapshotted resolver result — then run the
  //     settlement effects (referral + the bridge grant step).
  const person = getPerson(r, attempt.person_id);
  const purchase = recordSettledPurchase(r, person, attempt.product, attempt.resolved, {
    paymentIdentityId: event.payment_identity_id ?? `provider:${adapter.provider}`,
    providerTransactionId: event.provider_transaction_id,
    windowVoidedReason: null,
    windowReferenceOverride: attempt.window_reference,
  }, now);
  attempt.status = "settled";
  attempt.settled_purchase_id = purchase.purchase_id;
  attempt.settled_provider_transaction_id = event.provider_transaction_id;

  const { failed } = runSettlementEffects(book, r, attempt, now);
  if (failed.length > 0) {
    consume(book, event.event_id, "grant_failed");
    const detail = `purchase ${purchase.purchase_id} settled and recorded, but these effects failed: ${failed.join(", ")} — the record stands; retrySettlementEffects completes them (grant_pending state is S6's)`;
    log(book, adapter.provider, event.event_id, "grant_failed", true, detail, now);
    return { outcome: "grant_failed", purchase, detail };
  }

  consume(book, event.event_id, "settled");
  const detail = `settled: purchase ${purchase.purchase_id} created from transaction ${event.provider_transaction_id} at the resolver's $${attempt.resolved.price} (${attempt.door}) and the bridge granted`
    + (benefitNote ? ` — benefit of the doubt at payment: ${benefitNote}` : "");
  log(book, adapter.provider, event.event_id, "settled", true, detail, now);
  return { outcome: "settled", purchase, detail };
}
