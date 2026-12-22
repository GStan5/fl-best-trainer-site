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
// S6 (this file's failure-state half; views, remedies, the re-check,
// and the sweep live in failures.ts) builds §6.4's STATES on top of
// S5's refusals: an attempt whose buyer has paid but whose
// settlement has not landed stands in `payment_confirming`; a
// settled amount that differs from the resolver's creates its record
// in `amount_mismatch` (nothing grants; the case routes to the
// resolution authority matrix and resolves only by a recorded
// remedy); a grant that fails after settlement stands in
// `grant_pending` on the record, with an incident case, retried
// until it completes; a second charge for one purchase intent opens
// a duplicate-charge case with a full-refund remedy recorded for
// S7's rail to execute. Every state opens a FailureCase in the book
// — the incident record S8's monthly close will list. S5's
// refuse-and-log behaviour survives only where no state exists to
// build (a settlement for an already-closed attempt: already_final).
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

import { CREDIT_CONSUMPTION, INSTANCE_CONFIG, PURCHASE_CONFIG as C } from "./config";
import { grantBridgeEntitlements } from "./bridge";
import {
  authorityTierFor, holdCreditPlan, planCreditApplication, releaseCreditHolds,
  spendHeldCredit, type CreditApplicationPlan,
} from "./ledger";
import type { PaymentsAdapter } from "./payments";
import { onFlagshipPurchase } from "./referral";
import { applyChargebackClosed, applyChargebackOpened } from "./refunds";
import {
  assessWindowUseAtPayment, doorForPriceState, recordMismatchedPurchase,
  recordSettledPurchase, resolvePrice, windowReference,
} from "./resolver";
import { getPerson, iso, ms, nextId } from "./spine";
import { flagshipKind } from "./types";
import type {
  Door, FlagshipProduct, PaymentComposition, ProductKind, PurchaseRecord, Registry, ResolvedPrice,
} from "./types";

// ——— The attempt book ———

// S6 adds two statuses to S5's four: `payment_confirming` (the buyer
// has paid at the provider; the settlement has not landed here —
// never owned, never failed) and `refused` (a settlement arrived
// that could not be honoured — the window price was void — and its
// refund remedy is recorded on the attempt's failure case).
export type AttemptStatus =
  | "open" | "settled" | "abandoned" | "payment_failed"
  | "payment_confirming" | "refused";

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
  // ——— Credit consumption (credit-consumption spec A.1) ———
  // The application plan, computed ONCE from the resolver's amount
  // at session creation and snapshotted beside the resolver
  // snapshot: which credit entries pay, in the A.3 order, with
  // their rendered summary lines. Null when no credit applied.
  // The plan's dollars are HELD on the ledger under this attempt
  // from creation until settlement or release (ledger.ts).
  credit_plan: CreditApplicationPlan | null;
  // What the provider session was created for: the resolver amount
  // minus the planned credit (the full resolver amount when no
  // credit applied; 0 on a credit-only checkout, which creates no
  // provider session at all — A.1.6).
  provider_amount: number;
  // The settlement effect that converts the holds to spends
  // (A.1.5), tracked like the other effects: applied once, retried
  // if it fails, never re-run blindly.
  credit_spent: boolean;
}

export type WebhookOutcome =
  | "settled"
  | "duplicate_delivery" // this event id was already processed — a logged no-op
  | "duplicate_settlement" // this transaction already has its record — a logged no-op
  | "duplicate_charge" // a SECOND charge for one intent — case + full-refund remedy recorded (S6)
  | "rejected_unverified" // signature failed — rejected, logged, event id NOT consumed
  | "malformed" // verified, but not a usable event — consumed, no mutation
  | "ignored" // verified, a type this flow does not act on — consumed
  | "deferred_unknown_session" // settlement for a session we never made — NOT consumed
  | "amount_mismatch" // settled amount ≠ resolver amount — record stands in the state, nothing granted (S6)
  | "window_void_refused" // window price void at settlement — nothing granted; refund remedy recorded (S6)
  | "grant_failed" // record stands in grant_pending, an effect failed — the retry completes it (S6)
  | "attempt_expired"
  | "payment_failed"
  | "chargeback_opened" // S7: a provider dispute opened on a recorded purchase (§6.2.6)
  | "chargeback_closed" // S7: a provider dispute closed — won or lost (§6.2.6)
  | "already_final"; // settlement arrived for an attempt already closed — logged for S8's close

export interface WebhookLogEntry {
  log_id: string;
  at: string; // ISO
  provider: string;
  event_id: string | null; // null when the body was never trusted enough to read
  outcome: WebhookOutcome;
  signature_verified: boolean;
  detail: string; // one line; amounts and ids, never a raw body or signature
}

// ——— Failure cases and refund remedies (S6 — spec §6.4) ———
// Every failure state opens a CASE in the book: one record per
// problem, following the buyer from the state it opened in through
// any state it passes (a confirming payment can become a
// grant_pending, then resolve) to its recorded resolution. The cases
// are the incident visibility §6.4 demands and the list S8's
// monthly close reads. Buyer-facing renderings of a case live in
// failures.ts (failureCaseView); the case itself is machine state.

export type FailureState =
  | "abandoned" // the checkout closed unpaid — no charge, no remedy to make
  | "declined" // the payment failed — no charge; the remedy is a retry at the same price
  | "payment_confirming" // paid at the provider, unconfirmed here — grants nothing
  | "grant_pending" // settled and recorded, grant incomplete — the loudest alarm
  | "amount_mismatch" // settled amount ≠ order total — routed to the authority matrix
  | "duplicate_charge" // two charges, one intent — the duplicate is refunded in full
  | "window_void"; // settled at a window price void at payment — refunded in full

export interface FailureCaseTransition {
  state: FailureState | "resolved";
  at: string; // ISO
  note: string; // one line, internal
}

export interface FailureCase {
  case_id: string;
  business_id: string;
  state: FailureState;
  person_id: string;
  account_id: string;
  attempt_id: string | null;
  purchase_id: string | null; // the record the case stands on, where one exists
  provider_transaction_id: string | null; // the charge involved, where one exists
  expected_amount: number | null; // the resolver's amount, dollars
  settled_amount: number | null; // what the provider settled, dollars
  currency: string;
  // amount_mismatch only: the resolution authority tier the case
  // routes to, by the size of the difference (§6.4 via §5.13).
  routed_to_tier: string | null;
  remedy_id: string | null; // the RefundRemedy recorded for this case, where the remedy is a refund
  opened_at: string; // ISO
  resolved_at: string | null;
  resolution: string | null; // the recorded remedy, one sentence
  history: FailureCaseTransition[];
}

/** A refund the system owes through the provider's rail. S6
 *  RECORDS these (duplicate charges, mismatch and window-void
 *  remedies); executing them against the provider — and filling
 *  provider_refund_ref — is S7's refund rail (§6.2.5). A remedy in
 *  status "recorded" is a debt the business can see, never a silent
 *  one. */
export interface RefundRemedy {
  remedy_id: string;
  business_id: string;
  person_id: string;
  purchase_id: string | null; // the standing record (duplicate) or the mismatch record
  case_id: string;
  provider_transaction_id: string; // the charge to refund
  amount: number; // dollars — the full amount to return through the provider
  reason: string; // one sentence, customer-readable
  status: "recorded" | "executed";
  created_at: string; // ISO
  executed_at: string | null;
  provider_refund_ref: string | null; // S7 fills this when the rail runs
  // S7: the rail's own bookkeeping — how many executions were
  // attempted, and the last refusal/failure it met, so a remedy
  // that cannot run is a visible debt with a reason, never a
  // silent one. The rail itself lives in refunds.ts.
  execution_attempts: number;
  execution_error: string | null;
}

/** A cost the business absorbs, recorded for the monthly close
 *  (S7 — D6's second half): when a chargeback lands AFTER the
 *  referrer's reward was redeemed, the reward stands (never
 *  clawed back) and the loss is a cost event, listed by S8's close
 *  beside the period's chargebacks. Recorded by refunds.ts when
 *  the chargeback closes lost. */
export interface MonthlyCloseCostEvent {
  cost_event_id: string;
  business_id: string;
  kind: "referral_reward_kept_after_chargeback";
  // The member who KEEPS the reward (the referrer) and the purchase
  // whose chargeback created the cost (the friend's).
  person_id: string;
  source_purchase_id: string;
  amount: number; // dollars — the reward's accounting value (config-priced components, itemized in detail)
  detail: string; // one line, internal: what the amount is made of
  at: string; // ISO
}

export interface CheckoutBook {
  attempts: CheckoutAttempt[];
  webhook_log: WebhookLogEntry[];
  processed_events: Record<string, WebhookOutcome>; // event id → the outcome it produced
  log_seq: number;
  failure_cases: FailureCase[]; // S6: one per failure-state problem
  refund_remedies: RefundRemedy[]; // S6: refunds recorded for S7's rail
  case_seq: number;
  remedy_seq: number;
  cost_events: MonthlyCloseCostEvent[]; // S7: losses the close must list (D6)
  cost_seq: number;
}

export function createCheckoutBook(): CheckoutBook {
  return {
    attempts: [], webhook_log: [], processed_events: {}, log_seq: 0,
    failure_cases: [], refund_remedies: [], case_seq: 0, remedy_seq: 0,
    cost_events: [], cost_seq: 0,
  };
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

/** The journal writer, exported for the wired driver (S-B2b):
 *  direct-door deliveries (membership / annual / Starter) settle
 *  outside receiveWebhook, but their deliveries belong in the same
 *  webhook_log — one journal for every delivery the system answers,
 *  whichever path settled it. */
export function appendWebhookLog(
  book: CheckoutBook, provider: string, eventId: string | null,
  outcome: WebhookOutcome, verified: boolean, detail: string, now: number,
): void {
  log(book, provider, eventId, outcome, verified, detail, now);
}

function consume(book: CheckoutBook, eventId: string, outcome: WebhookOutcome): void {
  book.processed_events[eventId] = outcome;
}

function attemptBySession(book: CheckoutBook, sessionId: string | null): CheckoutAttempt | null {
  if (!sessionId) return null;
  return book.attempts.find((a) => a.provider_session_id === sessionId) ?? null;
}

export function findPurchaseByTransaction(r: Registry, transactionId: string): PurchaseRecord | null {
  for (const person of Object.values(r.persons)) {
    const found = person.purchases.find((x) => x.provider_transaction_id === transactionId);
    if (found) return found;
  }
  return null;
}

// ——— Failure-case bookkeeping (S6) ———
// The helpers below are the only hands that touch a case: open,
// transition, resolve, and the refund-remedy record. failures.ts
// (views, remedies, the re-check, the sweep) works through them too.

export interface OpenFailureCaseInput {
  state: FailureState;
  person_id: string;
  account_id: string;
  attempt_id: string | null;
  purchase_id?: string | null;
  provider_transaction_id?: string | null;
  expected_amount?: number | null;
  settled_amount?: number | null;
  currency?: string;
  routed_to_tier?: string | null;
  note: string; // the opening history line
}

export function openFailureCase(
  book: CheckoutBook, businessId: string, input: OpenFailureCaseInput, now: number,
): FailureCase {
  const failureCase: FailureCase = {
    case_id: `case-${++book.case_seq}`,
    business_id: businessId,
    state: input.state,
    person_id: input.person_id,
    account_id: input.account_id,
    attempt_id: input.attempt_id,
    purchase_id: input.purchase_id ?? null,
    provider_transaction_id: input.provider_transaction_id ?? null,
    expected_amount: input.expected_amount ?? null,
    settled_amount: input.settled_amount ?? null,
    currency: input.currency ?? INSTANCE_CONFIG.currency,
    routed_to_tier: input.routed_to_tier ?? null,
    remedy_id: null,
    opened_at: iso(now),
    resolved_at: null,
    resolution: null,
    history: [{ state: input.state, at: iso(now), note: input.note }],
  };
  book.failure_cases.push(failureCase);
  return failureCase;
}

/** The still-open case standing on an attempt, if any — a problem
 *  follows the buyer through its states on ONE case. */
export function openCaseForAttempt(book: CheckoutBook, attemptId: string): FailureCase | null {
  return book.failure_cases.find((c) => c.attempt_id === attemptId && c.resolved_at === null) ?? null;
}

/** The still-open case standing on a purchase record, if any. */
export function openCaseForPurchase(book: CheckoutBook, purchaseId: string): FailureCase | null {
  return book.failure_cases.find((c) => c.purchase_id === purchaseId && c.resolved_at === null) ?? null;
}

export function transitionFailureCase(
  failureCase: FailureCase, state: FailureState, note: string, now: number,
): FailureCase {
  failureCase.state = state;
  failureCase.history.push({ state, at: iso(now), note });
  return failureCase;
}

export function resolveFailureCase(
  failureCase: FailureCase, resolution: string, now: number,
): FailureCase {
  if (failureCase.resolved_at !== null) return failureCase; // a resolution is recorded once
  failureCase.resolved_at = iso(now);
  failureCase.resolution = resolution;
  failureCase.history.push({ state: "resolved", at: iso(now), note: resolution });
  return failureCase;
}

/** Record a refund the provider rail owes (S7 executes it). */
export function createRefundRemedy(
  book: CheckoutBook, businessId: string,
  input: {
    person_id: string; purchase_id: string | null; case_id: string;
    provider_transaction_id: string; amount: number; reason: string;
  },
  now: number,
): RefundRemedy {
  const remedy: RefundRemedy = {
    remedy_id: `remedy-${++book.remedy_seq}`,
    business_id: businessId,
    person_id: input.person_id,
    purchase_id: input.purchase_id,
    case_id: input.case_id,
    provider_transaction_id: input.provider_transaction_id,
    amount: input.amount,
    reason: input.reason,
    status: "recorded",
    created_at: iso(now),
    executed_at: null,
    provider_refund_ref: null,
    execution_attempts: 0,
    execution_error: null,
  };
  book.refund_remedies.push(remedy);
  return remedy;
}

/**
 * A settled purchase closes the buyer's open DECLINED cases for the
 * same product: the remedy the declined state names — try again at
 * the same price — has run its course. (Abandoned cases are born
 * resolved; confirming and grant cases resolve on their own paths.)
 * A case whose attempt is not IN this book — a membership decline,
 * whose attempt lives outside the flagship book (see
 * resolveOpenDeclinedCasesForAttempts) — is never closed here: a
 * flagship settlement says nothing about a membership retry.
 */
export function resolveOpenDeclinedCases(
  book: CheckoutBook, personId: string, product: FlagshipProduct, now: number,
): void {
  for (const failureCase of book.failure_cases) {
    if (failureCase.person_id !== personId || failureCase.state !== "declined") continue;
    if (failureCase.resolved_at !== null) continue;
    const attempt = book.attempts.find((a) => a.attempt_id === failureCase.attempt_id);
    if (!attempt || attempt.product !== product) continue;
    resolveFailureCase(failureCase, "You tried again and the payment went through — you're all set.", now);
  }
}

/**
 * The membership sibling of resolveOpenDeclinedCases: a settled
 * membership purchase closes the buyer's open DECLINED cases that
 * stand on the given attempt ids — the membership settlement
 * path's own attempt keys, which are not CheckoutBook attempts
 * (the book's attempts are flagship-only; see preview-checkout.ts).
 * The remedy is the declined state's own: the buyer tried again
 * at the same price and the payment went through.
 */
export function resolveOpenDeclinedCasesForAttempts(
  book: CheckoutBook, personId: string, attemptIds: ReadonlySet<string>, now: number,
): void {
  for (const failureCase of book.failure_cases) {
    if (failureCase.person_id !== personId || failureCase.state !== "declined") continue;
    if (failureCase.resolved_at !== null) continue;
    if (!failureCase.attempt_id || !attemptIds.has(failureCase.attempt_id)) continue;
    resolveFailureCase(failureCase, "You tried again and the payment went through — you're all set.", now);
  }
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

  // Consumption runs SECOND (A.1.2): the resolver has priced, and
  // credit now decides how that price is PAID — never what it is.
  // The plan snapshots onto the attempt beside the resolver
  // snapshot, and its dollars are held under the attempt before
  // any session exists, so the same dollar cannot be promised to
  // two checkouts (criterion 4). If a hold fails because an entry
  // changed under the plan, the plan is recomputed ONCE from the
  // current ledger — the buyer has seen no summary yet, so the
  // recompute IS the summary's first rendering (A.3's restart
  // rule, at the one moment it costs nothing).
  let plan = planCreditApplication(person, "flagship", resolved.price, now);
  if (plan.lines.length > 0) {
    try {
      holdCreditPlan(person, attemptId, plan, "flagship", now);
    } catch {
      plan = planCreditApplication(person, "flagship", resolved.price, now);
      if (plan.lines.length > 0) holdCreditPlan(person, attemptId, plan, "flagship", now);
    }
  }
  const providerAmount = plan.remainder;

  // The provider session is created for the REMAINDER only
  // (A.1.3) — and, on a zero-remainder checkout, not at all
  // (A.1.6): no session, no card; the attempt settles through
  // settleCreditOnlyCheckout's consumption event instead.
  let session: Awaited<ReturnType<PaymentsAdapter["createCheckoutSession"]>> | null = null;
  if (providerAmount > 0) {
    try {
      session = await adapter.createCheckoutSession({
        business_id: r.business_id,
        attempt_id: attemptId,
        idempotency_key: idempotencyKey,
        account_id: person.account_ids[0],
        person_id: person.person_id,
        product_kind: flagshipKind(product),
        door,
        amount: providerAmount,
        currency: INSTANCE_CONFIG.currency,
        base_url: opts.base_url,
      });
    } catch (e) {
      // No session, no attempt: the holds release in full, so a
      // checkout that never began strands none of the buyer's
      // credit (A.1.4's release rule, at the earliest end state).
      releaseCreditHolds(person, attemptId);
      throw e;
    }
  }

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
    provider_session_id: session?.provider_session_id ?? `credit-only:${attemptId}`,
    session_url: session?.url ?? null,
    status: "open",
    created_at: iso(now),
    settled_purchase_id: null,
    settled_provider_transaction_id: null,
    referral_done: false,
    bridge_granted: false,
    credit_plan: plan.lines.length > 0 ? plan : null,
    provider_amount: providerAmount,
    credit_spent: plan.lines.length === 0,
  };
  book.attempts.push(attempt);
  return { attempt, session_url: attempt.session_url };
}

// ——— The order summary (A.5) ———

export interface CheckoutSummary {
  attempt_id: string;
  price: number; // the resolver's price — credit never changes it (A.1.1)
  price_reason: string; // the resolver's one sentence, verbatim
  credit_lines: string[]; // one per applied entry, in A.3 order (DRAFT copy)
  remainder: number; // what the provider charges (0 when credit covers the price)
  remainder_line: string | null; // "Left to pay today: $X." — null at a zero remainder
  covered_line: string | null; // the zero-remainder line — set only when credit covers the price in full
}

/**
 * Render the order summary from the attempt's snapshots: the
 * resolver's price and verbatim reason, one applied-credit line
 * per entry in application order naming its source, and the
 * remainder as the amount to pay. Copy is the amendment's DRAFT
 * copy from the config row (the wording gate is the owner's); no
 * line calls credit a discount, and a checkout no credit touches
 * renders no credit lines and does not advertise balances (A.5).
 */
export function checkoutSummary(book: CheckoutBook, attemptId: string): CheckoutSummary {
  const attempt = book.attempts.find((a) => a.attempt_id === attemptId);
  if (!attempt) throw new Error(`unknown checkout attempt ${attemptId}`);
  const copy = CREDIT_CONSUMPTION.copy;
  const remainder = attempt.provider_amount;
  return {
    attempt_id: attempt.attempt_id,
    price: attempt.resolved.price,
    price_reason: attempt.resolved.reason,
    credit_lines: attempt.credit_plan?.lines.map((l) => l.line) ?? [],
    remainder,
    remainder_line: remainder > 0
      ? copy.remainder_line.replace("{amount}", String(remainder))
      : null,
    covered_line: remainder === 0 && attempt.credit_plan !== null ? copy.covered_line : null,
  };
}

// ——— Zero-remainder settlement (A.1.6) ———

/** The provider-transaction marker a credit-only purchase carries:
 *  no provider money moved, so there is no provider transaction —
 *  the record says so, in words, and the spend set on the record is
 *  its settlement evidence (spec A.1.6). */
export const CREDIT_ONLY_PROVIDER_TRANSACTION = "none — paid in full by credit";

/**
 * Settle a zero-remainder checkout: the recorded CONSUMPTION EVENT
 * is the settlement trigger (the single named exception to "the
 * webhook is the only trigger" — no provider money exists to
 * settle). The held credit converts to spent through the same
 * settlement-effects path every settlement uses, and the purchase
 * record is built by the same builder, carrying the composition
 * and the credit-only marker. Idempotent under the attempt key:
 * replaying the event returns the standing purchase and spends
 * nothing twice (criterion 3).
 */
export function settleCreditOnlyCheckout(
  book: CheckoutBook, r: Registry, attemptId: string, now: number,
): { purchase: PurchaseRecord; failed_effects: string[] } {
  const attempt = book.attempts.find((a) => a.attempt_id === attemptId);
  if (!attempt) throw new Error(`unknown checkout attempt ${attemptId}`);
  const person = getPerson(r, attempt.person_id);
  if (attempt.status === "settled" && attempt.settled_purchase_id) {
    const standing = person.purchases.find((x) => x.purchase_id === attempt.settled_purchase_id);
    if (!standing) throw new Error(`attempt ${attemptId} names settled purchase ${attempt.settled_purchase_id}, which is gone`);
    return { purchase: standing, failed_effects: [] }; // the replay: no second record, no second spend
  }
  if (attempt.status !== "open" || attempt.provider_amount !== 0 || !attempt.credit_plan) {
    throw new Error(`attempt ${attemptId} is not a zero-remainder credit checkout (status ${attempt.status}, provider amount $${attempt.provider_amount}) — only the consumption event settles those`);
  }

  // The one-per-person payment check, with the credit marker as
  // this purchase's payment identity: a void refuses the
  // consumption event exactly as it refuses a settlement — holds
  // release, a case records it, and the buyer checks out again at
  // the price they're entitled to. Nothing was charged, so no
  // refund remedy exists to record.
  if (attempt.resolved.state === "window") {
    const a = assessWindowUseAtPayment(r, person, `credit:${attempt.person_id}`);
    if (a.verdict === "void") {
      releaseCreditHolds(person, attempt.attempt_id);
      attempt.status = "refused";
      const failureCase = openFailureCase(book, attempt.business_id, {
        state: "window_void",
        person_id: attempt.person_id,
        account_id: attempt.account_id,
        attempt_id: attempt.attempt_id,
        expected_amount: attempt.resolved.price,
        settled_amount: 0,
        note: `window price void at the consumption event: ${a.reason}`,
      }, now);
      resolveFailureCase(failureCase,
        "No charge was made — the credit holds were released in full, and the buyer can check out again at the price shown on their account.", now);
      throw new Error(`window price void at the consumption event for attempt ${attemptId}: ${a.reason}`);
    }
  }

  const composition: PaymentComposition = {
    credit_lines: attempt.credit_plan.lines.map((l) => ({
      credit_id: l.credit_id, type: l.type, amount: l.amount, restricted_to: l.restricted_to,
    })),
    provider_amount: 0,
    provider_transaction_id: CREDIT_ONLY_PROVIDER_TRANSACTION,
  };
  const purchase = recordSettledPurchase(r, person, attempt.product, attempt.resolved, {
    paymentIdentityId: `credit:${attempt.person_id}`,
    providerTransactionId: CREDIT_ONLY_PROVIDER_TRANSACTION,
    windowVoidedReason: null,
    windowReferenceOverride: attempt.window_reference,
    paymentComposition: composition,
  }, now);
  attempt.status = "settled";
  attempt.settled_purchase_id = purchase.purchase_id;
  attempt.settled_provider_transaction_id = CREDIT_ONLY_PROVIDER_TRANSACTION;

  const { failed } = runSettlementEffects(book, r, attempt, now);
  if (failed.length === 0) {
    const confirming = openCaseForAttempt(book, attempt.attempt_id);
    if (confirming && confirming.state === "payment_confirming") {
      confirming.purchase_id = purchase.purchase_id;
      resolveFailureCase(confirming, "Your payment is confirmed and your purchase is on your account.", now);
    }
    resolveOpenDeclinedCases(book, attempt.person_id, attempt.product, now);
  }
  log(book, attempt.provider, null, "settled", true,
    `settled by consumption event: purchase ${purchase.purchase_id} created at the resolver's $${attempt.resolved.price} (${attempt.door}), paid in full by credit — no provider session, no card`, now);
  return { purchase, failed_effects: failed };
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
      ? "Your payment didn't go through — no charge was made."
      : attempt.status === "abandoned"
        ? "This checkout wasn't finished — no charge was made."
        : attempt.status === "refused"
          ? "This payment is being refunded in full — no purchase was made."
          : "We're confirming your payment — you don't need to pay again, and nothing is owed twice.";
  return { attempt_id: attempt.attempt_id, status: attempt.status, headline };
}

// ——— Abandonment (§6.4, criterion 5) ———

/**
 * Close every open attempt older than the configured session
 * lifetime as abandoned. An abandoned attempt leaves no purchase
 * record and no entitlement, and the buyer's window or lock is
 * exactly as it was — beginning a checkout never touched them.
 * A payment_confirming attempt is NOT expired here: money may have
 * moved, so only the provider re-check (failures.ts) closes it.
 * S6: each abandonment opens its failure case, born resolved — no
 * charge was made and no remedy is owed; the case is the record
 * that the state existed and what the buyer was told.
 */
export function expireStaleAttempts(book: CheckoutBook, now: number, r?: Registry): CheckoutAttempt[] {
  const ttl = C.checkout_attempt_expires_minutes * 60_000;
  const expired: CheckoutAttempt[] = [];
  for (const attempt of book.attempts) {
    if (attempt.status === "open" && now - ms(attempt.created_at) >= ttl) {
      attempt.status = "abandoned";
      // A.1.4: abandonment releases the attempt's credit holds —
      // the hold's lifetime is the attempt's lifetime, and this TTL
      // (the checkout_attempt_expires_minutes config row) is it.
      // The registry is optional only because the book alone cannot
      // reach the ledger; every production caller passes it.
      if (r) releaseCreditHolds(getPerson(r, attempt.person_id), attempt.attempt_id);
      expired.push(attempt);
      const failureCase = openFailureCase(book, attempt.business_id, {
        state: "abandoned",
        person_id: attempt.person_id,
        account_id: attempt.account_id,
        attempt_id: attempt.attempt_id,
        expected_amount: attempt.resolved.price,
        note: "the checkout was not completed before its payment window closed",
      }, now);
      resolveFailureCase(failureCase, "No charge was made and nothing was owed — the checkout simply closed.", now);
    }
  }
  return expired;
}

/**
 * Mark an attempt `payment_confirming` (S6, spec §6.4): the buyer
 * completed the payment at the provider — the success return, or
 * the surface's word for it — but the settlement webhook has not
 * landed. The account shows the purchase as confirming: never as
 * owned, never as failed, and NOTHING grants from this state. The
 * webhook's delivery, or the provider status re-check
 * (failures.ts), settles it from here. Grants nothing, charges
 * nothing, changes nothing but the attempt's state and its case.
 */
export function markPaymentConfirming(
  book: CheckoutBook, attemptId: string, now: number,
): CheckoutAttempt {
  const attempt = book.attempts.find((a) => a.attempt_id === attemptId);
  if (!attempt) throw new Error(`unknown checkout attempt ${attemptId}`);
  if (attempt.status === "payment_confirming") return attempt; // already standing there
  if (attempt.status !== "open") {
    throw new Error(`attempt ${attemptId} is ${attempt.status} — only an open attempt can stand in payment_confirming`);
  }
  attempt.status = "payment_confirming";
  openFailureCase(book, attempt.business_id, {
    state: "payment_confirming",
    person_id: attempt.person_id,
    account_id: attempt.account_id,
    attempt_id: attempt.attempt_id,
    expected_amount: attempt.resolved.price,
    note: "the buyer completed payment at the provider; the settlement has not landed",
  }, now);
  return attempt;
}

// ——— Settlement effects (the grant step's trigger side) ———

/**
 * Run the settlement effects a purchase record carries — the
 * referral count and S3's bridge grant — each exactly once per
 * attempt. Both steps are keyed to the purchase record and safe to
 * retry: a retry applies only the effects still missing. Returns
 * the names of any effects that failed (the caller logs them as
 * grant_failed; the record stands either way).
 *
 * S6: the failure is a STATE, not just a log line. Any failed
 * effect stands the record in `grant_pending` — its loudest alarm —
 * appends the event, and opens (or moves) the attempt's failure
 * case as the incident. A run that completes every outstanding
 * effect clears the state by the grant_completed event and
 * resolves the incident — the retry completes the grant with no
 * operator edit to the record, exactly as §6.4 requires.
 */
export function runSettlementEffects(
  book: CheckoutBook, r: Registry, attempt: CheckoutAttempt, now: number,
): { failed: string[] } {
  const failed: string[] = [];
  const person = getPerson(r, attempt.person_id);
  const purchase = person.purchases.find((x) => x.purchase_id === attempt.settled_purchase_id);
  if (!purchase) throw new Error(`attempt ${attempt.attempt_id} has no settled purchase to grant against`);

  // The credit spend runs FIRST among the effects (A.1.5): the
  // holds convert to spends against this record, through the
  // ledger's spend guard. A validation failure spends nothing and
  // fails the effect — the record stands in grant_pending below,
  // and the retry completes the spend with no operator edit, like
  // every other effect here.
  if (!attempt.credit_spent) {
    try {
      const res = spendHeldCredit(
        person, attempt.attempt_id, "flagship", now,
        attempt.credit_plan?.lines.map((l) => l.credit_id) ?? [],
      );
      if (res.failed.length > 0) failed.push("credit spend");
      else attempt.credit_spent = true;
    } catch {
      failed.push("credit spend");
    }
  }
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

  if (failed.length > 0) {
    if (purchase.failure_state !== "grant_pending") {
      purchase.failure_state = "grant_pending";
      purchase.events.push({
        event_id: nextId(r, "event"),
        type: "grant_pending",
        at: iso(now),
        reason: "Your payment is in, but part of your purchase is still being set up — it's being retried automatically, and there's nothing you need to do.",
        ticket_ref: null,
      });
    }
    const existing = openCaseForAttempt(book, attempt.attempt_id) ?? openCaseForPurchase(book, purchase.purchase_id);
    if (existing && existing.state !== "grant_pending") {
      existing.purchase_id = purchase.purchase_id;
      transitionFailureCase(existing, "grant_pending",
        `settled as purchase ${purchase.purchase_id}, but these effects failed: ${failed.join(", ")}`, now);
    } else if (!existing) {
      openFailureCase(book, attempt.business_id, {
        state: "grant_pending",
        person_id: attempt.person_id,
        account_id: attempt.account_id,
        attempt_id: attempt.attempt_id,
        purchase_id: purchase.purchase_id,
        provider_transaction_id: attempt.settled_provider_transaction_id,
        expected_amount: attempt.resolved.price,
        settled_amount: attempt.resolved.price,
        note: `purchase ${purchase.purchase_id} settled, but these effects failed: ${failed.join(", ")} — the grant is retried until it completes`,
      }, now);
    }
    return { failed };
  }

  if (purchase.failure_state === "grant_pending") {
    purchase.failure_state = null;
    purchase.events.push({
      event_id: nextId(r, "event"),
      type: "grant_completed",
      at: iso(now),
      reason: "Your purchase is fully set up — everything your payment bought is now on your account.",
      ticket_ref: null,
    });
    const incident = openCaseForPurchase(book, purchase.purchase_id) ?? openCaseForAttempt(book, attempt.attempt_id);
    if (incident && incident.state === "grant_pending") {
      resolveFailureCase(incident, "The grant completed on a retry — everything the payment bought is on the account, with no edit to the record.", now);
    }
  }
  return { failed };
}

/** Retry the settlement effects for an attempt whose grant failed.
 *  Completes the grant with no operator edit to the record (§6.4's
 *  retry duty); the grant_pending state clears inside
 *  runSettlementEffects when the retry lands. */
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

// ——— The settlement leg, shared (§6.2.3 + §6.4) ———
// One settlement leg, two callers: the signed webhook
// (receiveWebhook below) and the provider status re-check
// (failures.ts). Both arrive holding the same facts — the
// provider's transaction id, the settled amount and currency, the
// payment identity — and both run the same checks in the same
// order: duplicate transaction → duplicate charge → amount →
// entitlement-at-payment → record → effects. Neither caller can
// settle on terms the other would refuse.

export interface SettlementFacts {
  provider_transaction_id: string;
  amount_minor: number; // the settled amount, in the provider's minor units
  currency: string;
  payment_identity_id: string | null;
}

export type SettlementResult =
  | { kind: "settled"; purchase: PurchaseRecord; failed_effects: string[]; benefit_note: string | null }
  | { kind: "duplicate_settlement"; purchase: PurchaseRecord } // same transaction — a logged no-op
  | { kind: "duplicate_charge"; purchase: PurchaseRecord; failure_case: FailureCase } // a SECOND charge for the intent
  | { kind: "amount_mismatch"; purchase: PurchaseRecord; failure_case: FailureCase }
  | { kind: "window_void"; reason: string; failure_case: FailureCase };

export function applySettlement(
  book: CheckoutBook, r: Registry, attempt: CheckoutAttempt,
  facts: SettlementFacts, now: number,
): SettlementResult {
  // 1. Idempotency of SETTLEMENT: this transaction already has its
  //    record — one record, one entitlement set, one credit set.
  const existing = findPurchaseByTransaction(r, facts.provider_transaction_id);
  if (existing) return { kind: "duplicate_settlement", purchase: existing };

  // 2. A second, distinct settlement for an attempt that already
  //    settled is a DUPLICATE CHARGE (spec §6.4): the standing
  //    purchase keeps its one entitlement set, the duplicate is
  //    refunded through the provider in full — recorded here as a
  //    case plus a RefundRemedy for S7's rail to execute — and the
  //    sighting is an event on the standing record.
  if (attempt.status === "settled" && attempt.settled_purchase_id) {
    const person = getPerson(r, attempt.person_id);
    const standing = person.purchases.find((x) => x.purchase_id === attempt.settled_purchase_id);
    if (!standing) throw new Error(`attempt ${attempt.attempt_id} names settled purchase ${attempt.settled_purchase_id}, which is gone`);
    const amount = facts.amount_minor / 100;
    const failureCase = openFailureCase(book, attempt.business_id, {
      state: "duplicate_charge",
      person_id: attempt.person_id,
      account_id: attempt.account_id,
      attempt_id: attempt.attempt_id,
      purchase_id: standing.purchase_id,
      provider_transaction_id: facts.provider_transaction_id,
      expected_amount: attempt.resolved.price,
      settled_amount: amount,
      currency: facts.currency,
      note: `a second settlement (${facts.provider_transaction_id}) arrived for an attempt that already settled as purchase ${standing.purchase_id}`,
    }, now);
    const remedy = createRefundRemedy(book, attempt.business_id, {
      person_id: attempt.person_id,
      purchase_id: standing.purchase_id,
      case_id: failureCase.case_id,
      provider_transaction_id: facts.provider_transaction_id,
      amount,
      reason: `You were charged twice for the same purchase — this second payment of $${amount} is being refunded in full.`,
    }, now);
    failureCase.remedy_id = remedy.remedy_id;
    standing.events.push({
      event_id: nextId(r, "event"),
      type: "duplicate_charge_detected",
      at: iso(now),
      reason: `A second payment of $${amount} came through for this purchase — it's being refunded in full; your purchase itself is unchanged.`,
      ticket_ref: null,
    });
    resolveFailureCase(failureCase,
      `The duplicate charge of $${amount} is recorded for a full refund through the provider; the purchase itself stands untouched.`, now);
    return { kind: "duplicate_charge", purchase: standing, failure_case: failureCase };
  }

  // 3. The settled amount must BE the amount the session carried —
  //    with credit applied, that is the REMAINDER (A.1.3): the
  //    provider was asked for the resolver's amount minus the held
  //    credit, and it is that figure the settlement must match.
  //    (No credit → the remainder IS the resolver's amount, and
  //    this check is exactly the one it has always been.) A
  //    difference grants nothing: the record is created standing
  //    in `amount_mismatch` (resolver.ts), the case routes to the
  //    resolution authority matrix by the size of the difference,
  //    and only a recorded remedy (failures.ts) resolves it. The
  //    attempt's credit HOLDS STAND through the mismatch: the
  //    completion remedy spends them, the refund remedy releases
  //    them — releasing here would strand the completion remedy
  //    with no credit to complete from (A.1.4's release names the
  //    mismatch REFUSAL, which is the refund remedy, not the
  //    state's opening).
  const expectedMinor = Math.round(attempt.provider_amount * 100);
  if (facts.amount_minor !== expectedMinor || facts.currency.toLowerCase() !== INSTANCE_CONFIG.currency.toLowerCase()) {
    const person = getPerson(r, attempt.person_id);
    const purchase = recordMismatchedPurchase(r, person, attempt.product, attempt.resolved, {
      paymentIdentityId: facts.payment_identity_id ?? `provider:${attempt.provider}`,
      providerTransactionId: facts.provider_transaction_id,
      settledAmount: facts.amount_minor / 100,
      settledCurrency: facts.currency,
      windowReference: attempt.window_reference,
    }, now);
    attempt.status = "settled";
    attempt.settled_purchase_id = purchase.purchase_id;
    attempt.settled_provider_transaction_id = facts.provider_transaction_id;
    const tier = authorityTierFor(facts.amount_minor / 100 - attempt.provider_amount);
    const confirming = openCaseForAttempt(book, attempt.attempt_id);
    let failureCase: FailureCase;
    if (confirming) {
      confirming.purchase_id = purchase.purchase_id;
      confirming.provider_transaction_id = facts.provider_transaction_id;
      confirming.expected_amount = attempt.provider_amount;
      confirming.settled_amount = facts.amount_minor / 100;
      confirming.routed_to_tier = tier;
      failureCase = transitionFailureCase(confirming, "amount_mismatch",
        `the provider settled ${facts.amount_minor} ${facts.currency} against the expected ${expectedMinor} ${INSTANCE_CONFIG.currency} — routed to the ${tier} tier`, now);
    } else {
      failureCase = openFailureCase(book, attempt.business_id, {
        state: "amount_mismatch",
        person_id: attempt.person_id,
        account_id: attempt.account_id,
        attempt_id: attempt.attempt_id,
        purchase_id: purchase.purchase_id,
        provider_transaction_id: facts.provider_transaction_id,
        expected_amount: attempt.provider_amount,
        settled_amount: facts.amount_minor / 100,
        currency: facts.currency,
        routed_to_tier: tier,
        note: `the provider settled ${facts.amount_minor} ${facts.currency} against the expected ${expectedMinor} ${INSTANCE_CONFIG.currency} (the order total was $${attempt.resolved.price}${attempt.credit_plan ? `, with $${attempt.credit_plan.credit_total} of credit held toward it` : ""}) — nothing granted; routed to the ${tier} tier`,
      }, now);
    }
    return { kind: "amount_mismatch", purchase, failure_case: failureCase };
  }

  // 4. The one-per-person payment check, with the identity the
  //    provider actually reports for this charge. A VOID refuses
  //    the settlement: checkout() corrects the price BEFORE
  //    payment, and a settled charge cannot be re-priced — so the
  //    wired flow grants nothing at the voided price, and the
  //    remedy is the charge refunded in full (recorded for S7's
  //    rail) with the buyer free to check out again at the price
  //    they're entitled to. The benefit-of-the-doubt case
  //    proceeds, flagged for the caller to log.
  let benefitNote: string | null = null;
  if (attempt.resolved.state === "window" && facts.payment_identity_id) {
    const person = getPerson(r, attempt.person_id);
    const a = assessWindowUseAtPayment(r, person, facts.payment_identity_id);
    if (a.verdict === "void") {
      // The settlement is refused: the attempt's credit holds
      // release in full (A.1.4) — no purchase exists for the
      // credit to have paid toward.
      releaseCreditHolds(person, attempt.attempt_id);
      attempt.status = "refused";
      const amount = facts.amount_minor / 100;
      const confirming = openCaseForAttempt(book, attempt.attempt_id);
      let failureCase: FailureCase;
      if (confirming) {
        confirming.provider_transaction_id = facts.provider_transaction_id;
        confirming.settled_amount = amount;
        failureCase = transitionFailureCase(confirming, "window_void",
          `window price void at settlement: ${a.reason}`, now);
      } else {
        failureCase = openFailureCase(book, attempt.business_id, {
          state: "window_void",
          person_id: attempt.person_id,
          account_id: attempt.account_id,
          attempt_id: attempt.attempt_id,
          provider_transaction_id: facts.provider_transaction_id,
          expected_amount: attempt.resolved.price,
          settled_amount: amount,
          currency: facts.currency,
          note: `window price void at settlement: ${a.reason}`,
        }, now);
      }
      const remedy = createRefundRemedy(book, attempt.business_id, {
        person_id: attempt.person_id,
        purchase_id: null,
        case_id: failureCase.case_id,
        provider_transaction_id: facts.provider_transaction_id,
        amount,
        reason: `The first-week price on this order had already been used, so the purchase couldn't be completed at that price — this payment of $${amount} is being refunded in full.`,
      }, now);
      failureCase.remedy_id = remedy.remedy_id;
      resolveFailureCase(failureCase,
        `The $${amount} charge is recorded for a full refund through the provider; the buyer can check out again at the price shown on their account.`, now);
      return { kind: "window_void", reason: a.reason, failure_case: failureCase };
    }
    if (a.verdict === "benefit_of_doubt") benefitNote = a.note;
  }

  // 5. Create the record — the same builder checkout() uses, fed
  //    the attempt's snapshotted resolver result — then run the
  //    settlement effects (referral + the bridge grant step).
  //    The record carries the payment composition (A.4) from the
  //    attempt's plan snapshot: credit applied + provider amount =
  //    the resolver amount, to the cent, by construction.
  const person = getPerson(r, attempt.person_id);
  const composition: PaymentComposition | null = attempt.credit_plan
    ? {
        credit_lines: attempt.credit_plan.lines.map((l) => ({
          credit_id: l.credit_id, type: l.type, amount: l.amount, restricted_to: l.restricted_to,
        })),
        provider_amount: facts.amount_minor / 100,
        provider_transaction_id: facts.provider_transaction_id,
      }
    : null;
  const purchase = recordSettledPurchase(r, person, attempt.product, attempt.resolved, {
    paymentIdentityId: facts.payment_identity_id ?? `provider:${attempt.provider}`,
    providerTransactionId: facts.provider_transaction_id,
    windowVoidedReason: null,
    windowReferenceOverride: attempt.window_reference,
    paymentComposition: composition,
  }, now);
  attempt.status = "settled";
  attempt.settled_purchase_id = purchase.purchase_id;
  attempt.settled_provider_transaction_id = facts.provider_transaction_id;

  const { failed } = runSettlementEffects(book, r, attempt, now);
  if (failed.length === 0) {
    // A confirming payment is confirmed; a declined buyer's retry
    // has landed. Both cases close on the same fact.
    const confirming = openCaseForAttempt(book, attempt.attempt_id);
    if (confirming && confirming.state === "payment_confirming") {
      confirming.purchase_id = purchase.purchase_id;
      resolveFailureCase(confirming, "Your payment is confirmed and your purchase is on your account.", now);
    }
    resolveOpenDeclinedCases(book, attempt.person_id, attempt.product, now);
  }
  return { kind: "settled", purchase, failed_effects: failed, benefit_note: benefitNote };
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

  // 4b. Chargebacks (S7, §6.2.6) name a TRANSACTION, never a
  //     session, so they are matched to their purchase record
  //     directly and handled by the refund rail's chargeback half
  //     (refunds.ts) — the intake opens the post-fulfilment state
  //     with the provider's deadline stored, the close applies the
  //     reversal and D6. A dispute for a transaction this instance
  //     never recorded is not ours (the provider account serves
  //     other systems too): ignored-and-consumed, like any event
  //     that isn't this system's.
  if (event.kind === "chargeback_opened" || event.kind === "chargeback_closed") {
    if (!event.provider_transaction_id || !event.dispute_id) {
      consume(book, event.event_id, "malformed");
      const detail = "chargeback event is missing its transaction or dispute id — consumed as malformed, nothing mutated";
      log(book, adapter.provider, event.event_id, "malformed", true, detail, now);
      return { outcome: "malformed", purchase: null, detail };
    }
    const purchase = findPurchaseByTransaction(r, event.provider_transaction_id);
    if (!purchase) {
      consume(book, event.event_id, "ignored");
      const detail = `chargeback names transaction ${event.provider_transaction_id}, which this instance never recorded — not this system's charge; ignored`;
      log(book, adapter.provider, event.event_id, "ignored", true, detail, now);
      return { outcome: "ignored", purchase: null, detail };
    }
    if (event.kind === "chargeback_opened") {
      const opened = applyChargebackOpened(r, {
        dispute_id: event.dispute_id,
        provider_transaction_id: event.provider_transaction_id,
        deadline: event.dispute_deadline,
      }, now);
      consume(book, event.event_id, "chargeback_opened");
      const detail = `chargeback ${event.dispute_id} opened on purchase ${purchase.purchase_id} — deadline ${event.dispute_deadline ?? "not supplied"} stored on the record; evidence pack assembles from the record`;
      log(book, adapter.provider, event.event_id, "chargeback_opened", true, detail, now);
      return { outcome: "chargeback_opened", purchase: opened, detail };
    }
    if (event.dispute_status === null) {
      consume(book, event.event_id, "ignored");
      const detail = `chargeback ${event.dispute_id} closed with a status this flow does not act on (${event.raw_type}) — no reversal either way; ignored`;
      log(book, adapter.provider, event.event_id, "ignored", true, detail, now);
      return { outcome: "ignored", purchase, detail };
    }
    const closed = applyChargebackClosed(book, r, {
      dispute_id: event.dispute_id,
      provider_transaction_id: event.provider_transaction_id,
      outcome: event.dispute_status,
    }, now);
    consume(book, event.event_id, "chargeback_closed");
    const detail = event.dispute_status === "won"
      ? `chargeback ${event.dispute_id} closed WON — purchase ${purchase.purchase_id} stands exactly as it was`
      : `chargeback ${event.dispute_id} closed LOST — purchase ${purchase.purchase_id} reversed by the provider; ownership ended, and the referral step-back ran under D6`;
    log(book, adapter.provider, event.event_id, "chargeback_closed", true, detail, now);
    return { outcome: "chargeback_closed", purchase: closed, detail };
  }

  const attempt = attemptBySession(book, event.provider_session_id);

  if (event.kind === "session_expired") {
    if (attempt && attempt.status === "open") {
      attempt.status = "abandoned";
      releaseCreditHolds(getPerson(r, attempt.person_id), attempt.attempt_id); // A.1.4: expiry releases the holds
      const failureCase = openFailureCase(book, attempt.business_id, {
        state: "abandoned",
        person_id: attempt.person_id,
        account_id: attempt.account_id,
        attempt_id: attempt.attempt_id,
        expected_amount: attempt.resolved.price,
        note: "the provider session expired before payment",
      }, now);
      resolveFailureCase(failureCase, "No charge was made and nothing was owed — the checkout simply closed.", now);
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
    // A decline lands on an open attempt — and on a confirming one
    // (an async payment that failed after the buyer finished at the
    // provider): either way, no record, no entitlement, and the
    // buyer's entitlement state is exactly as it was.
    if (attempt && (attempt.status === "open" || attempt.status === "payment_confirming")) {
      const wasConfirming = attempt.status === "payment_confirming";
      attempt.status = "payment_failed";
      releaseCreditHolds(getPerson(r, attempt.person_id), attempt.attempt_id); // A.1.4: a decline releases the holds — the retry re-plans from the full ledger
      const confirming = openCaseForAttempt(book, attempt.attempt_id);
      if (confirming) {
        transitionFailureCase(confirming, "declined",
          "the provider reported the payment failed after the buyer finished — no charge was made", now);
      } else {
        openFailureCase(book, attempt.business_id, {
          state: "declined",
          person_id: attempt.person_id,
          account_id: attempt.account_id,
          attempt_id: attempt.attempt_id,
          expected_amount: attempt.resolved.price,
          note: "the payment failed — no record, no entitlement; the buyer retries at the same resolver price",
        }, now);
      }
      consume(book, event.event_id, "payment_failed");
      const detail = `payment failed for attempt ${attempt.attempt_id}${wasConfirming ? " after it stood confirming" : ""} — no record, no entitlement; the buyer retries at the same resolver price`;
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

  // 5. The settlement must name a session this instance created.
  //    An unseen session is DEFERRED without consuming the event
  //    id — the provider's redelivery can land once the attempt
  //    exists; nothing is granted on an unmatched say-so. (A
  //    settlement for a transaction that already has its record is
  //    found by the shared leg below, before any attempt state is
  //    consulted — a redelivery for a settled attempt is a
  //    duplicate, never an already_final.)
  if (!attempt) {
    const known = findPurchaseByTransaction(r, event.provider_transaction_id);
    if (known) {
      consume(book, event.event_id, "duplicate_settlement");
      const detail = `transaction ${event.provider_transaction_id} already settled as purchase ${known.purchase_id} — duplicate settlement, nothing re-granted`;
      log(book, adapter.provider, event.event_id, "duplicate_settlement", true, detail, now);
      return { outcome: "duplicate_settlement", purchase: known, detail };
    }
    const detail = `settlement names session ${event.provider_session_id ?? "(none)"}, which this instance never created — deferred, event id not consumed, nothing granted`;
    log(book, adapter.provider, event.event_id, "deferred_unknown_session", true, detail, now);
    return { outcome: "deferred_unknown_session", purchase: null, detail };
  }

  // 6. A settlement can complete an open attempt or a
  //    payment_confirming one (the withheld-webhook case, §6.4).
  //    Any other state is already final: nothing grants, and the
  //    sighting is logged for S8's close to reconcile.
  if (attempt.status !== "open" && attempt.status !== "payment_confirming" && attempt.status !== "settled") {
    consume(book, event.event_id, "already_final");
    const detail = `settlement arrived for attempt ${attempt.attempt_id}, already ${attempt.status} — nothing granted; logged for the monthly close`;
    log(book, adapter.provider, event.event_id, "already_final", true, detail, now);
    return { outcome: "already_final", purchase: null, detail };
  }

  // 7. The shared settlement leg (applySettlement): duplicates,
  //    the amount check, the entitlement-at-payment check, the
  //    record, the effects — and S6's states and cases on every
  //    branch that needs one.
  const result = applySettlement(book, r, attempt, {
    provider_transaction_id: event.provider_transaction_id,
    amount_minor: event.amount_minor,
    currency: event.currency,
    payment_identity_id: event.payment_identity_id,
  }, now);

  switch (result.kind) {
    case "duplicate_settlement": {
      consume(book, event.event_id, "duplicate_settlement");
      const detail = `transaction ${event.provider_transaction_id} already settled as purchase ${result.purchase.purchase_id} — duplicate settlement, nothing re-granted`;
      log(book, adapter.provider, event.event_id, "duplicate_settlement", true, detail, now);
      return { outcome: "duplicate_settlement", purchase: result.purchase, detail };
    }
    case "duplicate_charge": {
      consume(book, event.event_id, "duplicate_charge");
      const detail = `attempt ${attempt.attempt_id} already settled as purchase ${result.purchase.purchase_id}; a second settlement (${event.provider_transaction_id}) grants nothing twice — duplicate-charge case ${result.failure_case.case_id} opened and a full refund of the duplicate recorded for the provider rail`;
      log(book, adapter.provider, event.event_id, "duplicate_charge", true, detail, now);
      return { outcome: "duplicate_charge", purchase: result.purchase, detail };
    }
    case "amount_mismatch": {
      consume(book, event.event_id, "amount_mismatch");
      const detail = `settled ${event.amount_minor} ${event.currency} but the resolver's amount was ${Math.round(attempt.resolved.price * 100)} ${INSTANCE_CONFIG.currency} — purchase ${result.purchase.purchase_id} stands in amount_mismatch, nothing granted; case ${result.failure_case.case_id} routed to the ${result.failure_case.routed_to_tier} tier`;
      log(book, adapter.provider, event.event_id, "amount_mismatch", true, detail, now);
      return { outcome: "amount_mismatch", purchase: result.purchase, detail };
    }
    case "window_void": {
      consume(book, event.event_id, "window_void_refused");
      const detail = `window price void at settlement for attempt ${attempt.attempt_id}: ${result.reason} Nothing granted; case ${result.failure_case.case_id} records the charge's full refund for the provider rail`;
      log(book, adapter.provider, event.event_id, "window_void_refused", true, detail, now);
      return { outcome: "window_void_refused", purchase: null, detail };
    }
    case "settled": {
      if (result.failed_effects.length > 0) {
        consume(book, event.event_id, "grant_failed");
        const detail = `purchase ${result.purchase.purchase_id} settled and recorded, but these effects failed: ${result.failed_effects.join(", ")} — the record stands in grant_pending; the retry completes them with no operator edit`;
        log(book, adapter.provider, event.event_id, "grant_failed", true, detail, now);
        return { outcome: "grant_failed", purchase: result.purchase, detail };
      }
      consume(book, event.event_id, "settled");
      const detail = `settled: purchase ${result.purchase.purchase_id} created from transaction ${event.provider_transaction_id} at the resolver's $${attempt.resolved.price} (${attempt.door}) and the bridge granted`
        + (result.benefit_note ? ` — benefit of the doubt at payment: ${result.benefit_note}` : "");
      log(book, adapter.provider, event.event_id, "settled", true, detail, now);
      return { outcome: "settled", purchase: result.purchase, detail };
    }
  }
}
