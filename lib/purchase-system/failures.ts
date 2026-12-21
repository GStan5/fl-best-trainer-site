// S6 — failure states, the buyer's side (spec §6.4).
//
// checkout-flow.ts owns the states and their cases (the book);
// this file owns what the states MEAN to people and to the desk:
//
//   - failureCaseView / buyerFailureViews — the plain-language
//     rendering of every state: what the buyer sees, what they can
//     do, what happens next. Honest wording, no pressure mechanics
//     (§5.26 governs failed-payment recovery surfaces), and no
//     internal vocabulary — a test scans every line.
//   - resolveAmountMismatch — the recorded remedy for an
//     amount_mismatch case: complete at the entitled price, or
//     refund. The ONLY way out of the state (§6.4: resolvable only
//     by a recorded event), routed by the authority matrix tier the
//     case carries.
//   - recheckAttemptPayment — the provider status re-check (§6.4):
//     asks the provider what became of a confirming session and
//     settles it into a full purchase record, or closes it as
//     unpaid, by recorded event. The buyer is never asked to pay
//     again to resolve it.
//   - runFailureSweep — the scheduled machinery in one pass:
//     abandon stale checkouts, re-check stale confirming payments,
//     retry pending grants until they complete, and close bridge
//     credit windows whose time has run out (S4 open item 5). S8's
//     close will schedule and report it; the pass itself is here.
//
// Refund EXECUTION is not here: duplicate-charge, mismatch-refund,
// and window-void remedies are recorded as RefundRemedy rows in the
// book, and S7's provider rail executes them (§6.2.5).

import { PURCHASE_CONFIG as C } from "./config";
import { expireCreditWindows } from "./bridge";
import {
  applySettlement, createRefundRemedy, expireStaleAttempts,
  openCaseForAttempt, resolveFailureCase, retrySettlementEffects,
  type CheckoutAttempt, type CheckoutBook, type FailureCase, type RefundRemedy,
} from "./checkout-flow";
import { releaseCreditHolds, spendHeldCredit } from "./ledger";
import type { PaymentsAdapter } from "./payments";
import { creditBasisFor, ownershipRow } from "./resolver";
import { getPerson, iso, ms, nextId } from "./spine";
import type { PaymentComposition, Registry } from "./types";

// ——— Buyer-facing views ———

export interface FailureView {
  case_id: string;
  state: FailureCase["state"];
  resolved: boolean;
  headline: string; // what happened, in one plain line
  detail: string; // what it means — amounts named where money moved
  action: string; // what the buyer can do, or that there's nothing to do
}

const dollars = (n: number | null): string => (n === null ? "the amount" : `$${n}`);

/**
 * Render one failure case the way the buyer's account shows it.
 * Every string here is customer-facing: a test scans them all for
 * internal vocabulary and tenancy wording, the same scan the
 * account statement passes (ledger.test.ts).
 */
export function failureCaseView(failureCase: FailureCase): FailureView {
  const base = { case_id: failureCase.case_id, state: failureCase.state, resolved: failureCase.resolved_at !== null };
  switch (failureCase.state) {
    case "abandoned":
      return {
        ...base,
        headline: "This checkout wasn't finished — no charge was made.",
        detail: "The payment window closed before the payment went through. Nothing was charged, and the price on your account is exactly as it was.",
        action: "You can start again whenever you're ready — your price hasn't changed.",
      };
    case "declined":
      return failureCase.resolved_at !== null
        ? {
            ...base,
            headline: "Your payment went through on the retry — you're all set.",
            detail: "An earlier try didn't go through and charged nothing. The purchase that replaced it is on your account.",
            action: "There's nothing you need to do.",
          }
        : {
            ...base,
            headline: "Your payment didn't go through — no charge was made.",
            detail: "Nothing was charged, and nothing on your account changed — your price and everything it rests on are exactly as they were.",
            action: "You can try again at the same price — the same card again, or a different one.",
          };
    case "payment_confirming":
      return {
        ...base,
        headline: "We're confirming your payment — you don't need to pay again.",
        detail: "Your payment is with the payment provider and we're waiting for their confirmation to reach us. Your purchase isn't on your account yet, and it isn't lost — this finishes on its own as soon as the confirmation lands.",
        action: "There's nothing you need to do, and nothing is owed twice.",
      };
    case "grant_pending":
      return {
        ...base,
        headline: "Your payment went through — we're finishing setting up your purchase.",
        detail: "The money side is done and your purchase is recorded. One part of it is still being put in place on our side, and it's being retried automatically until it's done.",
        action: "There's nothing you need to do, and no second charge is coming.",
      };
    case "amount_mismatch":
      return {
        ...base,
        headline: "The amount that came through doesn't match your order — we're putting it right.",
        detail: `Your order total was ${dollars(failureCase.expected_amount)}, but ${dollars(failureCase.settled_amount)} came through. Nothing has been added to your account yet, and you won't be charged again while we sort it out — the fix is recorded on your account either way.`,
        action: "There's nothing you need to do.",
      };
    case "duplicate_charge":
      return {
        ...base,
        headline: "You were charged twice for the same purchase — the second charge is being refunded.",
        detail: `Two payments came through for one purchase. Your purchase itself is in place and unchanged; the extra payment of ${dollars(failureCase.settled_amount)} is being refunded in full, back to the same card.`,
        action: "There's nothing you need to do.",
      };
    case "window_void":
      return {
        ...base,
        headline: "This payment is being refunded in full.",
        detail: "The first-week price on this order had already been used, so the purchase couldn't be completed at that price. The full amount is on its way back to your card, and nothing about your account has changed.",
        action: "You can still buy at the price shown on your account whenever you're ready.",
      };
  }
}

/** Every failure view for one buyer: open problems first (newest
 *  first), then resolved ones — the account shows what still needs
 *  the buyer's eye before what already closed. */
export function buyerFailureViews(book: CheckoutBook, personId: string): FailureView[] {
  const mine = book.failure_cases.filter((c) => c.person_id === personId);
  const open = mine.filter((c) => c.resolved_at === null).reverse();
  const closed = mine.filter((c) => c.resolved_at !== null).reverse();
  return [...open, ...closed].map(failureCaseView);
}

// ——— The amount_mismatch remedy (§6.4) ———

export type AmountMismatchRemedy = "complete_at_entitled_price" | "refund_settled_amount";

export interface AmountMismatchResolution {
  failure_case: FailureCase;
  remedy_record: RefundRemedy | null; // the provider refund recorded, where the remedy carries one
  failed_effects: string[]; // non-empty only if completion landed in grant_pending
}

/**
 * Resolve an amount_mismatch case by its recorded remedy — the
 * only way out of the state. Both remedies are recorded events on
 * the purchase record and on the case; neither edits history.
 *
 * complete_at_entitled_price (settled MORE than the order total):
 * the purchase completes at the resolver's price — ownership row,
 * credit basis set exactly once to the entitled amount (DP-3's
 * basis when credit paid part of it), the door state the price
 * rested on consumed now that the price is honoured, the
 * guarantee armed, and the settlement effects run (a failure
 * there lands in grant_pending like any other). The excess —
 * provider money above the entitled provider portion — is
 * recorded as a RefundRemedy for S7's rail.
 *
 * refund_settled_amount: the full settled amount is recorded as a
 * RefundRemedy for S7's rail; the record keeps its amount_mismatch
 * state until the rail executes and closes it — the case resolves
 * now, because the DECISION and its record are this slice's work
 * and the money movement is S7's.
 */
export function resolveAmountMismatch(
  book: CheckoutBook, r: Registry, caseId: string,
  remedy: AmountMismatchRemedy, now: number,
): AmountMismatchResolution {
  const failureCase = book.failure_cases.find((c) => c.case_id === caseId);
  if (!failureCase) throw new Error(`unknown failure case ${caseId}`);
  if (failureCase.state !== "amount_mismatch" || failureCase.resolved_at !== null) {
    throw new Error(`case ${caseId} is ${failureCase.state}${failureCase.resolved_at ? ", already resolved" : ""} — only an open amount_mismatch case takes a remedy`);
  }
  const attempt = book.attempts.find((a) => a.attempt_id === failureCase.attempt_id);
  if (!attempt) throw new Error(`case ${caseId} has no checkout attempt to resolve against`);
  const person = getPerson(r, failureCase.person_id);
  const purchase = person.purchases.find((x) => x.purchase_id === failureCase.purchase_id);
  if (!purchase || purchase.failure_state !== "amount_mismatch") {
    throw new Error(`case ${caseId} does not stand on an amount_mismatch record`);
  }
  const expected = attempt.resolved.price;
  const settled = purchase.amount_paid;
  // With credit applied (consumption spec A.1), the provider was
  // asked for the REMAINDER: `settled` is provider money only, and
  // the entitled provider amount is the attempt's provider_amount.
  // The credit side of the order is the attempt's holds, which
  // stood through the mismatch — the refund remedy releases them,
  // the completion remedy spends them. No credit → provider_amount
  // IS the order total and every figure below is the one it has
  // always been.
  const providerExpected = attempt.provider_amount;

  if (remedy === "refund_settled_amount") {
    releaseCreditHolds(person, attempt.attempt_id); // A.1.4: the mismatch refusal releases the holds in full
    const remedyRecord = createRefundRemedy(book, attempt.business_id, {
      person_id: person.person_id,
      purchase_id: purchase.purchase_id,
      case_id: failureCase.case_id,
      provider_transaction_id: purchase.provider_transaction_id ?? "",
      amount: settled,
      reason: `The amount that came through ($${settled}) didn't match the order total ($${expected}), so this order didn't go through — the full $${settled} is being refunded.`,
    }, now);
    failureCase.remedy_id = remedyRecord.remedy_id;
    purchase.events.push({
      event_id: nextId(r, "event"),
      type: "amount_mismatch_resolved",
      at: iso(now),
      reason: `The full $${settled} is being refunded to your card — this order didn't go through, and you can check out again whenever you're ready.`,
      ticket_ref: null,
    });
    resolveFailureCase(failureCase,
      `Remedy recorded under the ${failureCase.routed_to_tier} tier: the full $${settled} is refunded through the provider, and the record closes when the rail executes it.`, now);
    return { failure_case: failureCase, remedy_record: remedyRecord, failed_effects: [] };
  }

  // complete_at_entitled_price — only an overpayment can complete:
  // the buyer has already paid at least the entitled price. An
  // underpayment's remedy is the refund above (the buyer checks
  // out again at the right price); this function invents no debt.
  // With credit held, "the entitled price" splits: the provider
  // must have settled at least the provider portion, and the held
  // credit covers the rest — the spend runs FIRST, before the
  // record is touched, so a spend that cannot validate leaves the
  // case exactly as it stood.
  if (settled < providerExpected || (attempt.credit_plan === null && settled <= expected)) {
    throw new Error(
      `case ${caseId}: the settled $${settled} does not cover the entitled $${expected} — completing at the entitled price is not available; the remedy is refund_settled_amount`,
    );
  }
  let composition: PaymentComposition | null = null;
  if (attempt.credit_plan) {
    const spend = spendHeldCredit(
      person, attempt.attempt_id, "flagship", now,
      attempt.credit_plan.lines.map((l) => l.credit_id),
    );
    if (spend.failed.length > 0) {
      throw new Error(
        `case ${caseId}: the held credit (${spend.failed.join(", ")}) can no longer be spent — the case stands open until the ledger state is put right`,
      );
    }
    attempt.credit_spent = true;
    composition = {
      credit_lines: spend.composition_lines,
      provider_amount: providerExpected,
      provider_transaction_id: purchase.provider_transaction_id,
    };
    purchase.payment_composition = composition;
  }
  purchase.entitlements.push(ownershipRow(r, attempt.product, now));
  purchase.credit_basis = creditBasisFor(expected, composition); // set exactly once — the store's fill-once guard carries it; DP-3 when credit paid part
  purchase.credit_state = "pending_retest";
  purchase.guarantee_state = "in_block";
  purchase.failure_state = null;
  purchase.fulfilment_state = "fulfilled";
  // Consume the door state the price rested on, now that the price
  // is honoured — the same consumption recordSettledPurchase makes.
  if (attempt.resolved.state === "window" && person.window) {
    person.window = { ...person.window, consumed_at: iso(now) };
  }
  if ((attempt.resolved.state === "lock_return" || attempt.resolved.state === "trial_early") && person.lock) {
    person.lock = { ...person.lock, status: "spent" };
  }
  const excess = settled - providerExpected; // provider money above the entitled provider portion (the whole excess, when no credit applied)
  purchase.events.push({
    event_id: nextId(r, "event"),
    type: "amount_mismatch_resolved",
    at: iso(now),
    reason: `We completed your purchase at the order total of $${expected}. The extra $${excess} is being refunded to your card.`,
    ticket_ref: null,
  });

  const remedyRecord = createRefundRemedy(book, attempt.business_id, {
    person_id: person.person_id,
    purchase_id: purchase.purchase_id,
    case_id: failureCase.case_id,
    provider_transaction_id: purchase.provider_transaction_id ?? "",
    amount: excess,
    reason: `You paid $${settled} on an order totalling $${expected} — the extra $${excess} is being refunded.`,
  }, now);
  failureCase.remedy_id = remedyRecord.remedy_id;
  // The case resolves on the REMEDY — recorded here, before the
  // grant step runs, so a grant failure opens its own grant_pending
  // incident instead of rewriting this case.
  resolveFailureCase(failureCase,
    `Remedy recorded under the ${failureCase.routed_to_tier} tier: the purchase completed at the entitled $${expected} and the extra $${excess} is refunded through the provider.`, now);

  // The grant step runs against the completed record — and can
  // itself land in grant_pending, like any settlement's.
  const { failed } = retrySettlementEffects(book, r, attempt.attempt_id, now);
  return { failure_case: failureCase, remedy_record: remedyRecord, failed_effects: failed };
}

// ——— The provider status re-check (§6.4) ———

export type RecheckOutcome =
  | "settled" // the provider's facts settled the attempt through the shared leg
  | "duplicate_settlement"
  | "duplicate_charge"
  | "amount_mismatch"
  | "window_void"
  | "still_confirming" // money still in flight at the provider — nothing to settle against yet
  | "closed_unpaid"; // the provider confirms no payment was taken — the checkout closes, no charge

/**
 * Re-check one payment_confirming attempt against the provider's
 * own record of its session. Paid facts run through the SAME
 * settlement leg the webhook uses (applySettlement) — the re-check
 * settles on exactly the terms a delivery would. No facts yet
 * (async payment in flight) leaves the attempt confirming. A
 * provider-confirmed non-payment closes the attempt as unpaid, by
 * recorded event on its case. The buyer is never asked to pay
 * again to resolve any of this.
 */
export async function recheckAttemptPayment(
  book: CheckoutBook, r: Registry, adapter: PaymentsAdapter, attemptId: string, now: number,
): Promise<{ outcome: RecheckOutcome; attempt: CheckoutAttempt }> {
  const attempt = book.attempts.find((a) => a.attempt_id === attemptId);
  if (!attempt) throw new Error(`unknown checkout attempt ${attemptId}`);
  if (attempt.status !== "payment_confirming") {
    throw new Error(`attempt ${attemptId} is ${attempt.status} — only a payment_confirming attempt is re-checked`);
  }
  const status = await adapter.retrieveCheckoutSession(attempt.provider_session_id);

  if (status.payment_status === "paid" && status.provider_transaction_id && status.amount_minor !== null && status.currency) {
    const result = applySettlement(book, r, attempt, {
      provider_transaction_id: status.provider_transaction_id,
      amount_minor: status.amount_minor,
      currency: status.currency,
      payment_identity_id: status.payment_identity_id,
    }, now);
    switch (result.kind) {
      case "settled": return { outcome: "settled", attempt };
      case "duplicate_settlement": return { outcome: "duplicate_settlement", attempt };
      case "duplicate_charge": return { outcome: "duplicate_charge", attempt };
      case "amount_mismatch": return { outcome: "amount_mismatch", attempt };
      case "window_void": return { outcome: "window_void", attempt };
    }
  }

  if (status.payment_status === "pending") {
    return { outcome: "still_confirming", attempt }; // money in flight — the state stands
  }

  // The provider's word is that no payment was taken (unpaid, or
  // the session expired unpaid): close it as unpaid, by recorded
  // event. If a settlement somehow lands later it meets a closed
  // attempt and is logged already_final for the close — never
  // silently granted.
  attempt.status = "abandoned";
  releaseCreditHolds(getPerson(r, attempt.person_id), attempt.attempt_id); // A.1.4: the closed checkout releases its holds
  const failureCase = openCaseForAttempt(book, attempt.attempt_id);
  if (failureCase) {
    resolveFailureCase(failureCase,
      "The provider confirmed no payment was taken, so this checkout closed with no charge.", now);
  }
  return { outcome: "closed_unpaid", attempt };
}

// ——— The failure sweep ———

export interface FailureSweepSummary {
  abandoned_attempt_ids: string[];
  rechecked: { attempt_id: string; outcome: RecheckOutcome }[];
  grant_retries: { attempt_id: string; failed: string[] }[];
  expired_window_purchase_ids: string[];
}

/**
 * One pass of the scheduled failure machinery: abandon stale
 * checkouts, re-check confirming payments that have stood past the
 * configured re-check age, retry every pending grant (the grant
 * retries until it completes — §6.4), and close bridge credit
 * windows whose closing time has passed (S4 open item 5). Safe to
 * run at any cadence: every step is idempotent, and a step that
 * throws is reported in the summary, never fatal to the pass.
 */
export async function runFailureSweep(
  book: CheckoutBook, r: Registry, adapter: PaymentsAdapter, now: number,
): Promise<FailureSweepSummary> {
  const summary: FailureSweepSummary = {
    abandoned_attempt_ids: [], rechecked: [], grant_retries: [], expired_window_purchase_ids: [],
  };

  summary.abandoned_attempt_ids = expireStaleAttempts(book, now, r).map((a) => a.attempt_id);

  const recheckAge = C.payment_confirming_recheck_minutes * 60_000;
  for (const attempt of book.attempts) {
    if (attempt.status !== "payment_confirming") continue;
    const failureCase = openCaseForAttempt(book, attempt.attempt_id);
    const since = failureCase ? ms(failureCase.opened_at) : ms(attempt.created_at);
    if (now - since < recheckAge) continue;
    try {
      const res = await recheckAttemptPayment(book, r, adapter, attempt.attempt_id, now);
      summary.rechecked.push({ attempt_id: attempt.attempt_id, outcome: res.outcome });
    } catch {
      summary.rechecked.push({ attempt_id: attempt.attempt_id, outcome: "still_confirming" });
    }
  }

  for (const failureCase of book.failure_cases) {
    if (failureCase.state !== "grant_pending" || failureCase.resolved_at !== null) continue;
    if (!failureCase.attempt_id) continue;
    try {
      const res = retrySettlementEffects(book, r, failureCase.attempt_id, now);
      summary.grant_retries.push({ attempt_id: failureCase.attempt_id, failed: res.failed });
    } catch {
      summary.grant_retries.push({ attempt_id: failureCase.attempt_id, failed: ["retry threw"] });
    }
  }

  summary.expired_window_purchase_ids = expireCreditWindows(r, now).map((p) => p.purchase_id);
  return summary;
}
