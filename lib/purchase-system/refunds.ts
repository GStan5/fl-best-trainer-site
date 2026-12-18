// S7 — the refund rail, the guarantee payout, and chargebacks
// (spec §6.2.5–6, §6.5, §5.18; criteria 14's provider leg, 18).
//
// Everything that moves money BACK lives here, behind the payments
// Adapter (payments.ts) — the rail decides nothing about prices or
// entitlements; it executes what earlier slices recorded:
//
//   - executeRefundRemedy / runRefundRail — S6 recorded
//     RefundRemedy rows for the duplicate-charge, amount-mismatch,
//     and window-void cases (status "recorded",
//     provider_refund_ref null). The rail executes them against
//     the original transaction, idempotently, stores the
//     provider's refund reference on the remedy, and closes the
//     record the remedy stands on.
//   - executeGuaranteePayout — the ONE cash path (spec §6.5): a
//     settled guarantee claim is paid through the provider against
//     the original transaction, the refund reference stored on
//     the claim. When the provider cannot refund the original
//     instrument, D4 (DECIDED 2026-12-18) governs: cash by the
//     fastest traceable route, recorded on the claim — never
//     silently swapped for credit.
//   - applyChargebackOpened / applyChargebackClosed — the
//     provider's dispute, arriving through the signed webhook
//     (checkout-flow.ts routes it here): intake opens the
//     post-fulfilment chargeback state with the provider deadline
//     stored on the record; the evidence pack assembles from the
//     record alone; a lost dispute reverses the purchase and runs
//     the referral step-back under D6 (DECIDED 2026-12-18):
//     before redemption the grant reverses, after redemption it
//     stands and the loss is recorded as a monthly-close cost
//     event on the checkout book.
//
// Rules the whole file obeys: refunds go against the ORIGINAL
// transaction, never a substitute; every execution is idempotent
// (a remedy executes once, a payout pays once, a dispute closes
// once); an unconfigured Adapter refuses everything, so no money
// path exists until the owner's key gate opens (spec §9); no
// database, no credentials, no network in tests — the fake Adapter
// and stub transports carry every proof.

import { INSTANCE_CONFIG, PURCHASE_CONFIG as C } from "./config";
import {
  PaymentsNotConfigured, ProviderRefundRefused,
  type PaymentsAdapter,
} from "./payments";
import type { CheckoutBook, RefundRemedy } from "./checkout-flow";
import {
  applyOwnershipEndToEntitlements, syncHostUnlocks,
  voidBridgeCreditForRefundedPurchase,
} from "./bridge";
import { onPurchaseRefunded } from "./referral";
import { restoreSpentCredit } from "./ledger";
import type { GuaranteeBook } from "./guarantee";
import { getPerson, iso, nextId } from "./spine";
import type { Person, PurchaseRecord, Registry } from "./types";

// ——— Local record search ———
// refunds.ts imports only TYPES from checkout-flow.ts (which routes
// its chargeback events here), so the transaction search is local
// rather than a runtime import back into the flow.

function findByTransaction(r: Registry, transactionId: string): { person: Person; purchase: PurchaseRecord } | null {
  for (const person of Object.values(r.persons)) {
    const purchase = person.purchases.find((x) => x.provider_transaction_id === transactionId);
    if (purchase) return { person, purchase };
  }
  return null;
}

function findByDispute(r: Registry, disputeId: string): { person: Person; purchase: PurchaseRecord } | null {
  for (const person of Object.values(r.persons)) {
    const purchase = person.purchases.find((x) => x.chargeback?.dispute_id === disputeId);
    if (purchase) return { person, purchase };
  }
  return null;
}

function findPurchase(r: Registry, personId: string, purchaseId: string): PurchaseRecord {
  const person = getPerson(r, personId);
  const purchase = person.purchases.find((x) => x.purchase_id === purchaseId);
  if (!purchase) throw new Error(`unknown purchase ${purchaseId}`);
  return purchase;
}

// ——— The refund rail: executing S6's recorded remedies ———

export type RefundExecutionOutcome = "executed" | "already_executed" | "refused" | "failed";

export interface RefundExecutionResult {
  remedy: RefundRemedy;
  outcome: RefundExecutionOutcome;
  detail: string;
}

/**
 * Execute ONE recorded RefundRemedy through the provider rail:
 * a refund against the original transaction for exactly the
 * recorded amount, under an idempotency key minted from the remedy
 * id — so a retried execution is one refund at the provider, and
 * an executed remedy never executes again. On success the remedy
 * carries the provider's refund reference, and the record the
 * remedy stands on closes (see closeOutRemedy). A provider
 * REFUSAL (the instrument cannot be refunded) and a plain FAILURE
 * both leave the remedy recorded, with the attempt and its error
 * on the remedy — a visible debt with a reason, never a silent
 * one. An unconfigured Adapter refuses everything (spec §9).
 */
export async function executeRefundRemedy(
  book: CheckoutBook, r: Registry, adapter: PaymentsAdapter, remedyId: string, now: number,
): Promise<RefundExecutionResult> {
  const remedy = book.refund_remedies.find((x) => x.remedy_id === remedyId);
  if (!remedy) throw new Error(`unknown refund remedy ${remedyId}`);
  if (remedy.status === "executed") {
    return { remedy, outcome: "already_executed", detail: `remedy ${remedyId} already executed as refund ${remedy.provider_refund_ref} — nothing re-sent` };
  }
  if (!adapter.configured) {
    const detail = "the payment provider is not wired — supplying the test-mode keys is the owner's gate (spec §9); the remedy stands recorded";
    remedy.execution_attempts += 1;
    remedy.execution_error = detail;
    return { remedy, outcome: "failed", detail };
  }
  const failureCase = book.failure_cases.find((c) => c.case_id === remedy.case_id);
  try {
    const refund = await adapter.createRefund({
      provider_transaction_id: remedy.provider_transaction_id,
      amount: remedy.amount,
      currency: INSTANCE_CONFIG.currency,
      idempotency_key: `${remedy.business_id}:refund:${remedy.remedy_id}`,
      reason: failureCase?.state === "duplicate_charge" ? "duplicate" : "remedy",
    });
    remedy.status = "executed";
    remedy.executed_at = iso(now);
    remedy.provider_refund_ref = refund.provider_refund_ref;
    remedy.execution_attempts += 1;
    remedy.execution_error = null;
    closeOutRemedy(book, r, remedy, refund.provider_refund_ref, now);
    return {
      remedy, outcome: "executed",
      detail: `remedy ${remedyId}: $${remedy.amount} refunded against transaction ${remedy.provider_transaction_id} as provider refund ${refund.provider_refund_ref}`,
    };
  } catch (e) {
    remedy.execution_attempts += 1;
    remedy.execution_error = e instanceof Error ? e.message : String(e);
    return {
      remedy,
      outcome: e instanceof ProviderRefundRefused ? "refused" : "failed",
      detail: `remedy ${remedyId} did not execute: ${remedy.execution_error} — the remedy stands recorded for a later run`,
    };
  }
}

/**
 * What a successful execution closes, per remedy kind (S6's
 * hand-off):
 *   - the amount-mismatch REFUND remedy: the mismatch record stood
 *     open precisely until the rail ran — it now closes as
 *     refunded, its failure state cleared by this recorded event.
 *   - a remedy standing on a FULFILLED record (the duplicate
 *     charge's excess, the mismatch completion's excess): the
 *     purchase itself stands; the execution is an event on it.
 *   - the window-void remedy stands on no purchase record (nothing
 *     was ever granted): the remedy row itself is the whole record
 *     of the debt and its payment.
 */
function closeOutRemedy(
  book: CheckoutBook, r: Registry, remedy: RefundRemedy, providerRefundRef: string, now: number,
): void {
  void book;
  if (!remedy.purchase_id) return;
  for (const person of Object.values(r.persons)) {
    const purchase = person.purchases.find((x) => x.purchase_id === remedy.purchase_id);
    if (!purchase) continue;
    if (purchase.failure_state === "amount_mismatch") {
      purchase.failure_state = null;
      purchase.fulfilment_state = "refunded";
      if (purchase.refunded_at === null) purchase.refunded_at = iso(now);
      purchase.events.push({
        event_id: nextId(r, "event"),
        type: "refunded",
        at: iso(now),
        reason: `The $${remedy.amount} that came through on this order went back to your card (reference ${providerRefundRef}) — this order is closed, and you can check out again whenever you're ready.`,
        ticket_ref: null,
      });
    } else {
      purchase.events.push({
        event_id: nextId(r, "event"),
        type: "refund_executed",
        at: iso(now),
        reason: `The $${remedy.amount} refund recorded for this purchase was sent back to your card (reference ${providerRefundRef}).`,
        ticket_ref: null,
      });
    }
    return;
  }
}

export interface RefundRailSummary {
  executed: string[];
  already_executed: string[];
  refused: { remedy_id: string; error: string | null }[];
  failed: { remedy_id: string; error: string | null }[];
}

/**
 * One pass of the rail: execute every recorded remedy, in the
 * order they were recorded. Safe to run at any cadence — executed
 * remedies are no-ops, and a remedy that cannot run is reported,
 * never fatal to the pass. S8's close machinery schedules and
 * reports this; the pass itself is here.
 */
export async function runRefundRail(
  book: CheckoutBook, r: Registry, adapter: PaymentsAdapter, now: number,
): Promise<RefundRailSummary> {
  const summary: RefundRailSummary = { executed: [], already_executed: [], refused: [], failed: [] };
  for (const remedy of book.refund_remedies) {
    if (remedy.status === "executed") {
      summary.already_executed.push(remedy.remedy_id);
      continue;
    }
    const res = await executeRefundRemedy(book, r, adapter, remedy.remedy_id, now);
    if (res.outcome === "executed") summary.executed.push(remedy.remedy_id);
    else if (res.outcome === "refused") summary.refused.push({ remedy_id: remedy.remedy_id, error: remedy.execution_error });
    else if (res.outcome === "failed") summary.failed.push({ remedy_id: remedy.remedy_id, error: remedy.execution_error });
  }
  return summary;
}

// ——— The guarantee payout (spec §6.5; D4) ———

export type GuaranteePayoutOutcome = "paid" | "fallback_paid" | "already_paid" | "awaiting_fallback" | "failed";

export interface GuaranteePayoutResult {
  outcome: GuaranteePayoutOutcome;
  detail: string;
  payout_ref: string | null;
}

/**
 * Pay a SETTLED guarantee claim. The claim settled at the tap
 * (guarantee.ts); this is the money leg, and it runs once: a paid
 * claim never pays again.
 *
 * The rail order is the spec's (§6.5): through the provider,
 * against the original transaction, the refund reference stored
 * on the claim. The provider leg is unavailable when the purchase
 * carries no provider transaction (the preview's synchronous seam
 * never had one) or the Adapter is unwired, and it FAILS AS A
 * REFUSAL when the provider will not refund the original
 * instrument (expired card, closed account — ProviderRefundRefused).
 * Both land on D4 (DECIDED 2026-12-18): cash by the fastest
 * traceable route, recorded on the claim. The fallback completes
 * only when its traceable reference is supplied by the desk
 * (`fallback_reference`) — until then the payout stands
 * `pending`, with the reason recorded on the claim. What the
 * fallback NEVER is: credit. A plain provider FAILURE (not a
 * refusal) is retried, never routed to the fallback.
 */
export async function executeGuaranteePayout(
  r: Registry, gbook: GuaranteeBook, adapter: PaymentsAdapter,
  personId: string, purchaseId: string, now: number,
  opts: { fallback_reference?: string } = {},
): Promise<GuaranteePayoutResult> {
  const purchase = findPurchase(r, personId, purchaseId);
  const claim = gbook.claims[purchaseId];
  if (!claim) throw new Error(`purchase ${purchaseId} has no guarantee claim to pay`);
  if (claim.status !== "settled" || claim.payout_status === null) {
    throw new Error(`guarantee claim on ${purchaseId} is ${claim.status} — only a settled claim with a pending payout can be paid`);
  }
  if (claim.payout_status === "paid" || claim.payout_status === "fallback_paid") {
    return {
      outcome: "already_paid",
      detail: `the guarantee on ${purchaseId} was already paid via ${claim.payout_rail} (reference ${claim.payout_ref}) — nothing pays twice`,
      payout_ref: claim.payout_ref,
    };
  }
  const amount = claim.refund_amount ?? purchase.amount_paid;
  // DP-5's zero-cash case: the claim's purchase was paid IN FULL
  // by credit, so the cash leg is $0 — there is nothing for the
  // provider (or the fallback) to pay. The credit portion already
  // went back onto the account as credit at the claim
  // (guarantee.ts). The payout completes here, recorded, so the
  // claim never stands pending on a payment of nothing.
  if (amount <= 0 && claim.payout_split) {
    claim.payout_status = "paid";
    claim.payout_rail = null;
    claim.payout_ref = null;
    claim.payout_at = iso(now);
    claim.payout_note = `There was no card portion to refund — the $${claim.payout_split.credit_restored_amount} you paid with credit went back onto your account as credit when you claimed, and no cash was owed on this claim.`;
    purchase.events.push({
      event_id: nextId(r, "event"),
      type: "refund_executed",
      at: iso(now),
      reason: "Your guarantee claim settled with no card payment to refund — the credit you paid with was restored to your account as credit when you claimed.",
      ticket_ref: null,
    });
    return {
      outcome: "paid",
      detail: `guarantee on ${purchaseId}: no card portion existed to pay — the credit portion ($${claim.payout_split.credit_restored_amount}) was restored as credit at the claim (DP-5)`,
      payout_ref: null,
    };
  }
  let providerBlocker: string | null = null;

  if (purchase.provider_transaction_id && adapter.configured) {
    try {
      const refund = await adapter.createRefund({
        provider_transaction_id: purchase.provider_transaction_id,
        amount,
        currency: purchase.currency,
        idempotency_key: `${purchase.business_id}:guarantee:${claim.claim_id}`,
        reason: "guarantee",
      });
      claim.payout_status = "paid";
      claim.payout_rail = "provider_refund";
      claim.payout_ref = refund.provider_refund_ref;
      claim.payout_at = iso(now);
      claim.payout_note = `Paid back to the original payment method through the provider (reference ${refund.provider_refund_ref}).`;
      purchase.events.push({
        event_id: nextId(r, "event"),
        type: "refund_executed",
        at: iso(now),
        reason: `Your guarantee refund of $${amount} went back to your original payment method (reference ${refund.provider_refund_ref}).`,
        ticket_ref: null,
      });
      return {
        outcome: "paid",
        detail: `guarantee on ${purchaseId}: $${amount} refunded against transaction ${purchase.provider_transaction_id} as provider refund ${refund.provider_refund_ref}`,
        payout_ref: refund.provider_refund_ref,
      };
    } catch (e) {
      if (e instanceof ProviderRefundRefused) {
        providerBlocker = e.message; // D4's case — fall through to the fallback below
      } else {
        claim.payout_note = `A payout attempt through the provider failed (${e instanceof Error ? e.message : String(e)}) — the claim stands settled and the payout will be retried; nothing about the claim changed.`;
        return {
          outcome: "failed",
          detail: `guarantee payout on ${purchaseId} failed and will be retried: ${claim.payout_note}`,
          payout_ref: null,
        };
      }
    }
  } else if (!purchase.provider_transaction_id) {
    providerBlocker = "this purchase carries no provider transaction to refund against";
  } else {
    providerBlocker = "the payment provider is not wired — supplying the test-mode keys is the owner's gate (spec §9)";
  }

  // D4's fallback: cash by the fastest traceable route, recorded
  // on the claim. It completes only with the route's traceable
  // reference in hand; without one the payout stands pending and
  // the claim says why. It is never swapped for credit.
  if (opts.fallback_reference) {
    claim.payout_status = "fallback_paid";
    claim.payout_rail = "fallback_cash";
    claim.payout_ref = opts.fallback_reference;
    claim.payout_at = iso(now);
    claim.payout_note = `The provider could not refund the original payment method (${providerBlocker}), so the guarantee was paid in cash by the fastest traceable route — reference ${opts.fallback_reference}, recorded here under D4. It was never swapped for credit.`;
    purchase.events.push({
      event_id: nextId(r, "event"),
      type: "refund_executed",
      at: iso(now),
      reason: `Your guarantee refund of $${amount} was paid in cash by the fastest traceable route (reference ${opts.fallback_reference}), because the original payment method could not be refunded.`,
      ticket_ref: null,
    });
    return {
      outcome: "fallback_paid",
      detail: `guarantee on ${purchaseId}: $${amount} paid by D4's cash fallback (reference ${opts.fallback_reference}) — the provider leg was blocked: ${providerBlocker}`,
      payout_ref: opts.fallback_reference,
    };
  }
  claim.payout_note = `Waiting on D4's cash fallback: ${providerBlocker}. The payout completes when the fallback's traceable reference is recorded on this claim — it is never swapped for credit.`;
  return {
    outcome: "awaiting_fallback",
    detail: `guarantee payout on ${purchaseId} cannot use the provider rail (${providerBlocker}) and no fallback reference was supplied — the payout stands pending, recorded on the claim`,
    payout_ref: null,
  };
}

// ——— Chargebacks (spec §6.2.6, §5.18; D6) ———

export interface ChargebackOpenedInput {
  dispute_id: string;
  provider_transaction_id: string;
  deadline: string | null; // the provider's evidence deadline, stored at intake
}

/**
 * Chargeback intake: the provider's dispute opens the
 * post-fulfilment chargeback state on the purchase record, with
 * the provider's deadline stored on the record at intake
 * (criterion 18). Idempotent per dispute: a redelivered intake
 * changes nothing. The purchase itself is untouched at intake —
 * the money has not moved yet; the reversal belongs to the close.
 */
export function applyChargebackOpened(
  r: Registry, input: ChargebackOpenedInput, now: number,
): PurchaseRecord {
  const found = findByTransaction(r, input.provider_transaction_id);
  if (!found) throw new Error(`chargeback names transaction ${input.provider_transaction_id}, which this instance never recorded`);
  const { purchase } = found;
  if (purchase.chargeback?.dispute_id === input.dispute_id) return purchase; // already standing
  purchase.chargeback = {
    dispute_id: input.dispute_id,
    provider_transaction_id: input.provider_transaction_id,
    opened_at: iso(now),
    deadline: input.deadline,
    status: "open",
    closed_at: null,
  };
  purchase.events.push({
    event_id: nextId(r, "event"),
    type: "chargeback_opened",
    at: iso(now),
    reason: `A payment dispute was opened on this purchase with the payment provider${input.deadline ? ` — their evidence deadline is ${input.deadline.slice(0, 10)}` : ""}. We're handling it with them; there's nothing you need to do.`,
    ticket_ref: null,
  });
  return purchase;
}

/** The §5.18 evidence pack, assembled from the purchase record,
 *  its entitlement rows, its post-fulfilment events, and its
 *  ticket links — no manual gathering (criterion 18). */
export interface ChargebackEvidencePack {
  dispute_id: string | null;
  evidence_deadline: string | null;
  purchase_id: string;
  account_id: string;
  person_id: string;
  business_id: string;
  provider_transaction_id: string | null;
  payment_identity_id: string;
  purchased_at: string;
  amount_paid: number;
  currency: string;
  list_price: number;
  product_kind: PurchaseRecord["product_kind"];
  door: PurchaseRecord["door"];
  price_reason: string; // the resolver's one-sentence reason, stored verbatim at purchase
  window_reference: string | null;
  guarantee_state: PurchaseRecord["guarantee_state"];
  fulfilment_state: PurchaseRecord["fulfilment_state"];
  entitlements: PurchaseRecord["entitlements"];
  events: PurchaseRecord["events"]; // the dated post-fulfilment narrative, in order
  ticket_refs: string[]; // every support ticket linked from the record's events
  chargeback: PurchaseRecord["chargeback"];
}

export function assembleChargebackEvidence(r: Registry, purchaseId: string): ChargebackEvidencePack {
  let purchase: PurchaseRecord | null = null;
  for (const person of Object.values(r.persons)) {
    purchase = person.purchases.find((x) => x.purchase_id === purchaseId) ?? purchase;
  }
  if (!purchase) throw new Error(`unknown purchase ${purchaseId}`);
  return {
    dispute_id: purchase.chargeback?.dispute_id ?? null,
    evidence_deadline: purchase.chargeback?.deadline ?? null,
    purchase_id: purchase.purchase_id,
    account_id: purchase.account_id,
    person_id: purchase.person_id,
    business_id: purchase.business_id,
    provider_transaction_id: purchase.provider_transaction_id,
    payment_identity_id: purchase.payment_identity_id,
    purchased_at: purchase.purchased_at,
    amount_paid: purchase.amount_paid,
    currency: purchase.currency,
    list_price: purchase.list_price,
    product_kind: purchase.product_kind,
    door: purchase.door,
    price_reason: purchase.price_reason,
    window_reference: purchase.window_reference,
    guarantee_state: purchase.guarantee_state,
    fulfilment_state: purchase.fulfilment_state,
    entitlements: purchase.entitlements,
    events: purchase.events,
    ticket_refs: [...new Set(purchase.events.map((e) => e.ticket_ref).filter((x): x is string => x !== null))],
    chargeback: purchase.chargeback,
  };
}

export interface ChargebackClosedInput {
  dispute_id: string;
  provider_transaction_id: string;
  outcome: "won" | "lost";
}

/**
 * A chargeback closes. WON: the charge stands — the dispute record
 * closes and nothing else about the purchase changes. LOST: the
 * provider has reversed the payment, so the purchase is undone —
 * refunded and ownership-ended by recorded events, entitlement
 * rows ended, unspent bridge credit voided with the refund — and
 * the referral step-back runs under D6 (DECIDED 2026-12-18),
 * through the same machinery a full refund uses
 * (referral.ts onPurchaseRefunded):
 *   - grant NOT redeemed → the grant reverses (counter steps
 *     back, unused unlock and vested thank-yous revoked);
 *   - grant REDEEMED → the reward STANDS, never clawed back, and
 *     the loss is recorded as a cost event on the checkout book
 *     for the monthly close (its amount is the reward's
 *     accounting value from config: the side plan's list value
 *     plus both vested $10 thank-yous).
 * If the purchase was ALREADY refunded in full before the dispute
 * closed (a settled guarantee claim is the live example), the
 * reversal already ran at that refund: the close records the
 * dispute's outcome and does not apply any of it twice.
 * Idempotent: a redelivered close with the same outcome is a no-op.
 */
export function applyChargebackClosed(
  book: CheckoutBook, r: Registry, input: ChargebackClosedInput, now: number,
): PurchaseRecord {
  const found = findByDispute(r, input.dispute_id) ?? findByTransaction(r, input.provider_transaction_id);
  if (!found) throw new Error(`chargeback close names dispute ${input.dispute_id} / transaction ${input.provider_transaction_id}, neither of which this instance recorded`);
  const { person, purchase } = found;
  const cb = purchase.chargeback;
  if (!cb || cb.dispute_id !== input.dispute_id) {
    throw new Error(`purchase ${purchase.purchase_id} has no open chargeback under dispute ${input.dispute_id}`);
  }
  if (cb.status === input.outcome) return purchase; // already closed this way — a redelivery changes nothing
  if (cb.status !== "open") {
    throw new Error(`chargeback ${input.dispute_id} already closed ${cb.status} — a close is recorded once`);
  }
  cb.status = input.outcome;
  cb.closed_at = iso(now);

  if (input.outcome === "won") {
    purchase.events.push({
      event_id: nextId(r, "event"),
      type: "chargeback_won",
      at: iso(now),
      reason: "The payment provider closed the dispute in our favour — your purchase stands exactly as it was.",
      ticket_ref: null,
    });
    return purchase;
  }

  // LOST — the provider reversed the payment.
  purchase.events.push({
    event_id: nextId(r, "event"),
    type: "chargeback_lost",
    at: iso(now),
    reason: "The payment provider reversed this payment under the dispute, so this purchase is undone — the money went back through the provider.",
    ticket_ref: null,
  });
  if (purchase.refunded_at !== null) {
    // Already refunded in full before the dispute closed (the
    // guarantee claim is the live path): ownership, entitlements,
    // bridge credit, and the referral step-back all ran at that
    // refund. The close records the dispute's outcome only —
    // nothing is applied twice.
    return purchase;
  }
  purchase.refunded_at = iso(now);
  if (purchase.ownership_ended_at === null) purchase.ownership_ended_at = iso(now);
  purchase.fulfilment_state = "refunded";
  purchase.events.push(
    {
      event_id: nextId(r, "event"),
      type: "refunded",
      at: iso(now),
      reason: "This purchase was reversed by the payment provider under the dispute — the full amount went back through the provider.",
      ticket_ref: null,
    },
    {
      event_id: nextId(r, "event"),
      type: "ownership_ended",
      at: iso(now),
      reason: "Ownership ended — the purchase was reversed under the dispute.",
      ticket_ref: null,
    },
  );
  applyOwnershipEndToEntitlements(person, purchase, now);
  voidBridgeCreditForRefundedPurchase(person, purchase, now);

  // A.6.3: on a credit-paid purchase the provider reversed only
  // the provider portion — it can reverse no more. The CREDIT
  // portion's step-back is this ledger event: the spent credit
  // lines restore like-for-like, so the purchase is undone whole
  // and no dollar is paid twice (the card portion is NOT restored
  // here — the provider already returned it through the dispute).
  if (purchase.payment_composition) {
    const restored = restoreSpentCredit(r, person, purchase, { tag: "chargeback-restore", include_card_portion: false }, now);
    if (restored.credit_restored > 0) {
      purchase.events.push({
        event_id: nextId(r, "event"),
        type: "credited",
        at: iso(now),
        reason: `The $${restored.credit_restored} you paid toward this purchase with credit is back on your account as credit — the provider's reversal covered the card portion, and this covers the rest.`,
        ticket_ref: null,
      });
    }
  }

  // D6: the referral step-back. onPurchaseRefunded reverses the
  // grant when it is unused and reports steppedBack; a redeemed
  // grant stands, and its loss becomes a monthly-close cost event.
  const stepBack = onPurchaseRefunded(r, person, purchase, now);
  if (!stepBack.steppedBack && person.referred_by_person_id) {
    const referrer = getPerson(r, person.referred_by_person_id);
    const grant = referrer.referral.grants.find((g) => g.source_purchase_id === purchase.purchase_id);
    if (grant && grant.status === "redeemed") {
      const amount = C.side_plan_list_value + 2 * C.referral_thank_you_credit;
      book.cost_events.push({
        cost_event_id: `cost-${++book.cost_seq}`,
        business_id: purchase.business_id,
        kind: "referral_reward_kept_after_chargeback",
        person_id: referrer.person_id,
        source_purchase_id: purchase.purchase_id,
        amount,
        detail: `the referrer's redeemed side plan ($${C.side_plan_list_value} list value) and both vested $${C.referral_thank_you_credit} thank-yous stand after the friend's purchase was charged back (D6) — the loss is a cost of the period, never a clawback`,
        at: iso(now),
      });
    }
  }
  syncHostUnlocks(r, person, now);
  return purchase;
}
