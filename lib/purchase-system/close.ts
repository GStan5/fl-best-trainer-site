// S8 — reconciliation + the monthly close (spec §6.2.4, §5.14;
// criterion 17).
//
// Two passes, one duty: nothing about money is ever taken on trust.
//
//   - runReconciliation — compares three views of the same money:
//     the payment provider's settlement statement, the purchase
//     records, and the credit ledger (with the checkout attempts'
//     resolver snapshots as the fourth leg). Every settled charge
//     must have exactly one record at the settled amount; every
//     record that names a provider charge must appear on the
//     provider's statement; every record's amount must tie to the
//     price quoted at checkout; every credit must trace to its
//     source. Anything that does not tie is an EXCEPTION — named,
//     with its amounts and ids — never silently repaired
//     (§6.2.4: a reconciled gap is resolved by a recorded event,
//     not an edit; this pass records nothing and edits nothing).
//
//   - buildMonthlyClose / renderMonthlyClose — the period's close:
//     totals, every incident the period saw (grant_pending,
//     amount_mismatch, duplicates, window-voids, chargebacks —
//     criterion 17's list, plus payment_confirming resolutions and
//     guarantee outcomes), the period's cost events (D6), the log
//     cross-check flags (a quiet monthly-review flag only — the
//     claim pays in full either way; ADOPTED 2026-12-09), refunds
//     executed and refunds still owed, and the reconciliation's
//     exceptions. The structured report is the machine record;
//     renderMonthlyClose turns it into the plain-language page the
//     owner reads — a test scans it for internal vocabulary, the
//     same discipline the buyer-facing surfaces pass.
//
//   - runScheduledClosePass — the cadence shape: one invocation
//     runs the failure sweep (failures.ts), the refund rail
//     (refunds.ts), then reconciliation and the close, in that
//     order, and returns all four results plus the rendered close.
//     Scheduling the invocation (the actual cron/ops wiring) is a
//     go-live task; the pass itself is here, idempotent like its
//     parts, and safe to run at any cadence.
//
// THE PROVIDER SETTLEMENT FEED is an input, deliberately. The
// payments Adapter (payments.ts) exposes sessions, events, status
// re-checks, and refunds — no settlement-listing method exists
// today, so the pass consumes the provider's settlement statement
// in the normalized shape below (dollars at the boundary, like
// every other Adapter fact). At go-live wiring, the provider's
// settlement report fills the same shape; the pass does not change.
//
// Carried rulings this slice SURFACES but does not make:
//   - A settlement that arrives for an attempt already closed
//     (S5/S6's `already_final` log outcome) means money moved on a
//     closed checkout. No slice has ruled what happens to that
//     money. Reconciliation lists every such settlement as a named
//     exception marked requires_ruling — surfacing is the
//     deliverable; the ruling is the owner's.
//   - A chargeback standing on an amount_mismatch record (S7 open
//     item 3) risks one charge being touched twice — once by the
//     mismatch remedy, once by the dispute reversal. Reconciliation
//     DETECTS and lists it, marked requires_ruling; it improvises
//     no ruling and moves no money.
//
// The log cross-check flag's second leg — whether the training
// logs show clear progress — is the training system's fact, not
// the purchase system's: the purchase system holds set counts, not
// load progression. The close consumes the signal as an input
// (log_progress_by_purchase) and owns the listing; producing the
// signal is the training system's feed, a go-live integration.
//
// The same input-seam pattern carries the SIDE-PLAN SHELF's
// cross-check flags (reconciliation slice): the shelf assembles
// CloseCrossCheckFlag-shaped flags from its own claim events
// (monthlyCloseFlags in the shelf's payments module) and the caller
// hands them in as MonthlyCloseInput.shelf_cross_check_flags; the
// close merges them into the one listing. The purchase module
// imports no shelf internals — the shape is the contract.

import type { CheckoutBook, FailureCase, FailureState } from "./checkout-flow";
import { runFailureSweep, type FailureSweepSummary } from "./failures";
import type { GuaranteeBook } from "./guarantee";
import type { PaymentsAdapter } from "./payments";
import { runRefundRail, type RefundRailSummary } from "./refunds";
import { iso, ms } from "./spine";
import type { Person, PurchaseRecord, Registry } from "./types";

// ——— The provider settlement statement (input) ———

/** One settled charge on the provider's own statement, normalized
 *  the way every Adapter fact is normalized: dollars, the
 *  provider's transaction and session ids, when it settled. */
export interface ProviderSettlement {
  provider_transaction_id: string;
  provider_session_id: string | null;
  amount: number; // dollars — what the provider actually settled
  currency: string;
  settled_at: string; // ISO
}

// ——— Reconciliation (spec §6.2.4) ———

export type ReconciliationExceptionKind =
  | "settlement_without_record" // the provider settled money with no record and no recorded explanation
  | "settlement_after_attempt_closed" // money moved on an already-closed attempt (the already_final sightings) — REQUIRES A RULING
  | "record_without_settlement" // a record names a provider charge the statement does not carry
  | "amount_disagreement" // settlement and record both exist; the amounts differ with no case to explain it
  | "duplicate_settlement" // the statement carries one transaction twice, or a second transaction for one intent
  | "record_amount_off_snapshot" // a record's amount differs from its checkout's quoted price, unexplained
  | "credit_without_source" // a ledger entry that does not trace to its source
  | "chargeback_on_amount_mismatch"; // DETECTION ONLY: one charge touched by both the mismatch remedy and a dispute — REQUIRES A RULING

export interface ReconciliationException {
  kind: ReconciliationExceptionKind;
  detail: string; // one line, internal: ids and amounts, for the desk
  person_id: string | null;
  purchase_id: string | null;
  provider_transaction_id: string | null;
  amount: number | null; // dollars, where one figure names the gap
  requires_ruling: boolean;
}

export interface ReconciliationResult {
  business_id: string;
  run_at: string; // ISO
  settlements_checked: number; // unique transactions on the statement
  settlement_rows: number; // rows as supplied (a duplicate row shows here and as an exception)
  records_checked: number; // records carrying a provider transaction
  unwired_records: number; // records with no provider transaction (the preview's synchronous seam — informational, never an exception)
  credits_checked: number;
  matched_settlements: number; // settlements tied to exactly one record at the same amount
  explained_settlements: number; // settlements with no record whose charge a recorded case already carries (duplicate charge, window-void refund)
  matched_records: number;
  exceptions: ReconciliationException[];
  unexplained_gaps: number; // === exceptions.length — the close is clean only at zero
}

const allPurchases = (r: Registry): { person: Person; purchase: PurchaseRecord }[] =>
  Object.values(r.persons).flatMap((person) => person.purchases.map((purchase) => ({ person, purchase })));

/**
 * Compare the provider's settlement statement against the purchase
 * records, the resolver snapshots on the checkout attempts, and
 * the credit ledger. Pure: reads everything, changes nothing —
 * resolution is always a recorded event through the existing
 * machinery, never this pass.
 *
 * The statement is consumed AS SUPPLIED, complete to date: the
 * pass is point-in-time over the whole book, because an
 * unexplained gap does not stop mattering at a period boundary.
 * (Feeding a period-truncated statement would manufacture
 * record_without_settlement gaps; the close runner below takes
 * the full statement and scopes its own listings by period.)
 */
export function runReconciliation(
  book: CheckoutBook, r: Registry, settlements: ProviderSettlement[], now: number,
): ReconciliationResult {
  const exceptions: ReconciliationException[] = [];
  const purchases = allPurchases(r);

  // Records by provider transaction (records without one are the
  // preview seam's — counted, never exceptions).
  const recordByTxn = new Map<string, { person: Person; purchase: PurchaseRecord }>();
  let unwiredRecords = 0;
  for (const row of purchases) {
    if (row.purchase.provider_transaction_id === null) { unwiredRecords += 1; continue; }
    recordByTxn.set(row.purchase.provider_transaction_id, row);
  }

  // The statement, grouped by transaction: a transaction carried
  // twice is itself an exception, and its rows count once toward
  // every total so the duplicate never double-counts money.
  const settlementByTxn = new Map<string, ProviderSettlement>();
  for (const s of settlements) {
    if (settlementByTxn.has(s.provider_transaction_id)) {
      exceptions.push({
        kind: "duplicate_settlement",
        detail: `the provider statement carries transaction ${s.provider_transaction_id} more than once — the extra row of $${s.amount} is not counted twice in any total`,
        person_id: null, purchase_id: null,
        provider_transaction_id: s.provider_transaction_id,
        amount: s.amount, requires_ruling: false,
      });
      continue;
    }
    settlementByTxn.set(s.provider_transaction_id, s);
  }

  // Failure cases carry the charges the flow already explained:
  // a duplicate charge's second transaction and a window-void's
  // refunded charge have no purchase record BY DESIGN — the case
  // and its recorded remedy are their record.
  const caseByTxn = new Map<string, FailureCase>();
  for (const c of book.failure_cases) {
    if (c.provider_transaction_id) caseByTxn.set(c.provider_transaction_id, c);
  }
  const attemptBySession = new Map(book.attempts.map((a) => [a.provider_session_id, a]));

  let matchedSettlements = 0;
  let explainedSettlements = 0;
  let matchedRecords = 0;

  for (const s of settlementByTxn.values()) {
    const hit = recordByTxn.get(s.provider_transaction_id);
    if (hit) {
      if (hit.purchase.amount_paid === s.amount && hit.purchase.currency.toLowerCase() === s.currency.toLowerCase()) {
        matchedSettlements += 1;
        matchedRecords += 1;
      } else {
        exceptions.push({
          kind: "amount_disagreement",
          detail: `transaction ${s.provider_transaction_id} settled $${s.amount} ${s.currency} at the provider, but purchase ${hit.purchase.purchase_id} records $${hit.purchase.amount_paid} ${hit.purchase.currency} — and no case on the book explains the difference`,
          person_id: hit.person.person_id, purchase_id: hit.purchase.purchase_id,
          provider_transaction_id: s.provider_transaction_id,
          amount: s.amount - hit.purchase.amount_paid, requires_ruling: false,
        });
      }
      continue;
    }
    const explainingCase = caseByTxn.get(s.provider_transaction_id);
    if (explainingCase && (explainingCase.state === "duplicate_charge" || explainingCase.state === "window_void")) {
      explainedSettlements += 1; // the charge is real, recorded, and its refund is on the rail — by design, no purchase record
      continue;
    }
    // No record, no case: did the money move on an attempt this
    // instance closed before the settlement arrived? That is the
    // already_final sighting — money on a closed checkout, unruled
    // by every slice so far. Surface it as requiring a ruling.
    const attempt = s.provider_session_id ? attemptBySession.get(s.provider_session_id) : undefined;
    if (attempt && attempt.status !== "open" && attempt.status !== "payment_confirming" && attempt.settled_provider_transaction_id !== s.provider_transaction_id) {
      exceptions.push({
        kind: "settlement_after_attempt_closed",
        detail: `transaction ${s.provider_transaction_id} settled $${s.amount} on checkout attempt ${attempt.attempt_id}, which already stood ${attempt.status} — money moved on a closed checkout and no ruling covers it yet`,
        person_id: attempt.person_id, purchase_id: null,
        provider_transaction_id: s.provider_transaction_id,
        amount: s.amount, requires_ruling: true,
      });
      continue;
    }
    exceptions.push({
      kind: "settlement_without_record",
      detail: `transaction ${s.provider_transaction_id} settled $${s.amount} at the provider, and this instance has no purchase record and no case for it`,
      person_id: null, purchase_id: null,
      provider_transaction_id: s.provider_transaction_id,
      amount: s.amount, requires_ruling: false,
    });
  }

  // The other direction: every record that names a provider charge
  // must appear on the provider's statement.
  for (const [txn, row] of recordByTxn) {
    if (!settlementByTxn.has(txn)) {
      exceptions.push({
        kind: "record_without_settlement",
        detail: `purchase ${row.purchase.purchase_id} records $${row.purchase.amount_paid} against transaction ${txn}, which the provider's statement does not carry`,
        person_id: row.person.person_id, purchase_id: row.purchase.purchase_id,
        provider_transaction_id: txn,
        amount: row.purchase.amount_paid, requires_ruling: false,
      });
    }
  }

  // Every record's amount ties to the price quoted at its checkout
  // (the attempt's resolver snapshot). A settled amount that
  // differed became an amount_mismatch record BY DESIGN — its case
  // is the explanation; anything else off-snapshot is a gap.
  for (const attempt of book.attempts) {
    if (!attempt.settled_purchase_id) continue;
    const row = purchases.find((x) => x.purchase.purchase_id === attempt.settled_purchase_id);
    if (!row) continue;
    if (row.purchase.amount_paid === attempt.resolved.price) continue;
    const mismatchCase = book.failure_cases.find(
      (c) => c.purchase_id === row.purchase.purchase_id && c.history.some((h) => h.state === "amount_mismatch"),
    );
    if (mismatchCase) continue; // explained by the recorded case and its remedy
    exceptions.push({
      kind: "record_amount_off_snapshot",
      detail: `purchase ${row.purchase.purchase_id} records $${row.purchase.amount_paid}, but its checkout quoted $${attempt.resolved.price} — and no amount-mismatch case explains the difference`,
      person_id: row.person.person_id, purchase_id: row.purchase.purchase_id,
      provider_transaction_id: row.purchase.provider_transaction_id,
      amount: row.purchase.amount_paid - attempt.resolved.price, requires_ruling: false,
    });
  }

  // Every credit traces to its source. What is provable from the
  // book: every entry carries a source reference; a bridge entry's
  // source is its purchase, and its amount is that purchase's
  // credit basis; a referral entry rides its pair event key. (The
  // remaining types name claims and tickets held by other systems —
  // presence of the reference is what this pass can prove, and it
  // says so rather than pretending otherwise.)
  let creditsChecked = 0;
  for (const person of Object.values(r.persons)) {
    for (const entry of person.credits) {
      creditsChecked += 1;
      if (entry.source_ref === null || entry.source_ref === "") {
        exceptions.push({
          kind: "credit_without_source",
          detail: `credit ${entry.credit_id} (${entry.type}, $${entry.amount}) on person ${person.person_id} carries no source reference — it cannot be traced to where it came from`,
          person_id: person.person_id, purchase_id: null,
          provider_transaction_id: null,
          amount: entry.amount, requires_ruling: false,
        });
        continue;
      }
      if (entry.type === "bridge") {
        const source = person.purchases.find((x) => x.purchase_id === entry.source_ref);
        if (!source || source.credit_basis !== entry.amount) {
          exceptions.push({
            kind: "credit_without_source",
            detail: `bridge credit ${entry.credit_id} ($${entry.amount}) names purchase ${entry.source_ref} as its source, but that purchase ${source ? `carries a credit basis of $${source.credit_basis}` : "does not stand on this account"}`,
            person_id: person.person_id, purchase_id: source?.purchase_id ?? null,
            provider_transaction_id: source?.provider_transaction_id ?? null,
            amount: entry.amount, requires_ruling: false,
          });
        }
      }
      if (entry.type === "referral" && entry.pair_event_key === null) {
        exceptions.push({
          kind: "credit_without_source",
          detail: `referral credit ${entry.credit_id} ($${entry.amount}) on person ${person.person_id} carries no pair event key — the two sides of the thank-you cannot be traced to each other`,
          person_id: person.person_id, purchase_id: null,
          provider_transaction_id: null,
          amount: entry.amount, requires_ruling: false,
        });
      }
    }
  }

  // DETECTION ONLY (S7 open item 3): one charge touched by both
  // the amount-mismatch machinery and a chargeback. The mismatch
  // remedy and the dispute reversal could each move the same
  // money; no slice has ruled how they compose. This pass lists
  // the collision and moves nothing.
  for (const { person, purchase } of purchases) {
    if (!purchase.chargeback) continue;
    const mismatchCase = book.failure_cases.find(
      (c) => c.purchase_id === purchase.purchase_id && c.history.some((h) => h.state === "amount_mismatch"),
    );
    if (purchase.failure_state !== "amount_mismatch" && !mismatchCase) continue;
    exceptions.push({
      kind: "chargeback_on_amount_mismatch",
      detail: `purchase ${purchase.purchase_id} stands in the amount-mismatch machinery AND carries dispute ${purchase.chargeback.dispute_id} (status ${purchase.chargeback.status}) — one charge touched by both paths; detected for a ruling, not resolved here`,
      person_id: person.person_id, purchase_id: purchase.purchase_id,
      provider_transaction_id: purchase.provider_transaction_id,
      amount: purchase.amount_paid, requires_ruling: true,
    });
  }

  return {
    business_id: r.business_id,
    run_at: iso(now),
    settlements_checked: settlementByTxn.size,
    settlement_rows: settlements.length,
    records_checked: recordByTxn.size,
    unwired_records: unwiredRecords,
    credits_checked: creditsChecked,
    matched_settlements: matchedSettlements,
    explained_settlements: explainedSettlements,
    matched_records: matchedRecords,
    exceptions,
    unexplained_gaps: exceptions.length,
  };
}

// ——— The monthly close (spec §5.14; criterion 17) ———

export interface MonthlyCloseInput {
  period_start: string; // ISO, inclusive
  period_end: string; // ISO, exclusive
  /** The provider's settlement statement, complete to date (see
   *  runReconciliation — the close scopes its own listings by
   *  period, the reconciliation runs whole-book). */
  settlements: ProviderSettlement[];
  /** The training system's log-progress signal, by purchase id:
   *  true where the member's training logs show clear progress.
   *  Consumed only by the cross-check flag; absent signal = no
   *  flag can fire, never an assumed one. */
  log_progress_by_purchase?: Record<string, boolean>;
  /** Cross-check flags assembled by OTHER books — the side-plan
   *  shelf's claim flags (shelf payments' monthlyCloseFlags), in
   *  this module's CloseCrossCheckFlag shape. The close merges them
   *  into its listing so shelf claims stand beside flagship claims
   *  in the one monthly review. An INPUT seam, deliberately: the
   *  close owns the listing, the shelf owns its claims, and neither
   *  imports the other's internals (reconciliation slice). */
  shelf_cross_check_flags?: CloseCrossCheckFlag[];
}

export interface CloseIncident {
  case_id: string;
  state: FailureState;
  opened_at: string;
  resolved_at: string | null;
  still_open: boolean;
  purchase_id: string | null;
  expected_amount: number | null;
  settled_amount: number | null;
}

export interface CloseChargeback {
  dispute_id: string;
  purchase_id: string;
  status: "open" | "won" | "lost";
  opened_at: string;
  deadline: string | null;
  closed_at: string | null;
  amount: number; // the purchase amount the dispute stands on
}

export interface CloseGuaranteeOutcome {
  purchase_id: string;
  status: string; // the claim's standing (the GuaranteeBook's vocabulary — internal record)
  refund_amount: number | null;
  payout_status: string | null;
  payout_at: string | null;
}

export interface CloseCrossCheckFlag {
  purchase_id: string;
  claim_id: string;
  note: string; // what the flag means — review only, never a block
}

export interface MonthlyCloseReport {
  business_id: string;
  period_start: string;
  period_end: string;
  generated_at: string;
  totals: {
    settled_amount: number; // provider settlements inside the period (unique transactions)
    settled_count: number;
    recorded_amount: number; // purchase records created inside the period
    recorded_count: number;
    refunds_executed_amount: number; // recorded remedies the rail sent back inside the period
    refunds_executed_count: number;
    guarantee_payouts_amount: number; // settled claims actually paid inside the period
    guarantee_payouts_count: number;
    guarantee_payouts_pending_count: number; // settled claims whose money still stands unpaid at the close
    credits_issued_amount: number; // ledger entries created inside the period
    credits_issued_count: number;
    cost_events_amount: number; // D6 losses recorded inside the period
    cost_events_count: number;
    refunds_still_owed_amount: number; // remedies recorded but not yet executed at the close
    refunds_still_owed_count: number;
  };
  incidents: CloseIncident[]; // opened in the period, or still open at its end
  payment_confirming_resolutions: { case_id: string; resolved_at: string }[];
  chargebacks: CloseChargeback[];
  guarantee_outcomes: CloseGuaranteeOutcome[];
  cross_check_flags: CloseCrossCheckFlag[];
  cost_events: CheckoutBook["cost_events"];
  reconciliation: ReconciliationResult;
  unexplained_gaps: number; // === reconciliation.unexplained_gaps
}

const inPeriod = (at: string | null, start: number, end: number): boolean =>
  at !== null && ms(at) >= start && ms(at) < end;

/**
 * Assemble the period's close from the book, the registry, and the
 * guarantee book. Pure: the close READS the period; running the
 * period's machinery (the sweep, the rail) is the runner's job,
 * before this is called.
 */
export function buildMonthlyClose(
  book: CheckoutBook, r: Registry, gbook: GuaranteeBook,
  input: MonthlyCloseInput, reconciliation: ReconciliationResult, now: number,
): MonthlyCloseReport {
  const start = ms(input.period_start);
  const end = ms(input.period_end);
  const purchases = allPurchases(r);

  // Totals. Settlements dedupe by transaction (a duplicated row is
  // an exception, never double money); records count by their
  // creation; refunds by their execution; payouts by the claim's
  // recorded payment time.
  const seenTxn = new Set<string>();
  let settledAmount = 0, settledCount = 0;
  for (const s of input.settlements) {
    if (seenTxn.has(s.provider_transaction_id)) continue;
    seenTxn.add(s.provider_transaction_id);
    if (inPeriod(s.settled_at, start, end)) { settledAmount += s.amount; settledCount += 1; }
  }
  let recordedAmount = 0, recordedCount = 0;
  for (const { purchase } of purchases) {
    if (inPeriod(purchase.purchased_at, start, end)) { recordedAmount += purchase.amount_paid; recordedCount += 1; }
  }
  let refundsExecutedAmount = 0, refundsExecutedCount = 0, refundsOwedAmount = 0, refundsOwedCount = 0;
  for (const remedy of book.refund_remedies) {
    if (remedy.status === "executed" && inPeriod(remedy.executed_at, start, end)) {
      refundsExecutedAmount += remedy.amount; refundsExecutedCount += 1;
    }
    if (remedy.status === "recorded") { refundsOwedAmount += remedy.amount; refundsOwedCount += 1; }
  }
  let creditsIssuedAmount = 0, creditsIssuedCount = 0;
  for (const person of Object.values(r.persons)) {
    for (const entry of person.credits) {
      if (inPeriod(entry.created_at, start, end)) { creditsIssuedAmount += entry.amount; creditsIssuedCount += 1; }
    }
  }
  const periodCostEvents = book.cost_events.filter((e) => inPeriod(e.at, start, end));

  // Guarantee outcomes the period touched: a claim whose window
  // opened, which was claimed, or which settled inside the period —
  // plus every settled claim whose payout still stands unpaid at
  // the close (an owed cash payout is never allowed to age in
  // silence, whatever period it settled in).
  const guaranteeOutcomes: CloseGuaranteeOutcome[] = [];
  let guaranteePayoutsAmount = 0, guaranteePayoutsCount = 0, guaranteePayoutsPending = 0;
  for (const claim of Object.values(gbook.claims)) {
    const touched = inPeriod(claim.claim_opens_at, start, end)
      || inPeriod(claim.claimed_at, start, end)
      || inPeriod(claim.settled_at, start, end);
    if (claim.payout_status === "paid" || claim.payout_status === "fallback_paid") {
      if (inPeriod(claim.payout_at, start, end)) {
        guaranteePayoutsAmount += claim.refund_amount ?? 0; guaranteePayoutsCount += 1;
      }
    }
    if (claim.status === "settled" && claim.payout_status === "pending") guaranteePayoutsPending += 1;
    if (touched || (claim.status === "settled" && claim.payout_status === "pending")) {
      guaranteeOutcomes.push({
        purchase_id: claim.purchase_id, status: claim.status,
        refund_amount: claim.refund_amount, payout_status: claim.payout_status, payout_at: claim.payout_at,
      });
    }
  }

  // Incidents: every failure case that was ALIVE at any point in
  // the period — opened inside it, or opened earlier and resolved
  // inside it, or still open at its end (an old, unresolved
  // problem is this close's problem too — criterion 17's list is
  // not allowed to age off the page).
  const incidents: CloseIncident[] = [];
  const confirmingResolutions: { case_id: string; resolved_at: string }[] = [];
  for (const c of book.failure_cases) {
    const aliveInPeriod = ms(c.opened_at) < end && (c.resolved_at === null || ms(c.resolved_at) >= start);
    if (aliveInPeriod) {
      incidents.push({
        case_id: c.case_id, state: c.state, opened_at: c.opened_at,
        resolved_at: c.resolved_at, still_open: c.resolved_at === null,
        purchase_id: c.purchase_id, expected_amount: c.expected_amount, settled_amount: c.settled_amount,
      });
    }
    if (c.resolved_at !== null && inPeriod(c.resolved_at, start, end)
      && c.history.some((h) => h.state === "payment_confirming")) {
      confirmingResolutions.push({ case_id: c.case_id, resolved_at: c.resolved_at });
    }
  }

  // Chargebacks the period touched: opened or closed inside it,
  // or still open at its end.
  const chargebacks: CloseChargeback[] = [];
  for (const { purchase } of purchases) {
    const cb = purchase.chargeback;
    if (!cb) continue;
    const touched = inPeriod(cb.opened_at, start, end) || inPeriod(cb.closed_at, start, end)
      || (cb.status === "open" && ms(cb.opened_at) < end);
    if (!touched) continue;
    chargebacks.push({
      dispute_id: cb.dispute_id, purchase_id: purchase.purchase_id, status: cb.status,
      opened_at: cb.opened_at, deadline: cb.deadline, closed_at: cb.closed_at,
      amount: purchase.amount_paid,
    });
  }

  // The log cross-check flag (ADOPTED 2026-12-09): the claim's
  // retest showed no improvement — the guarantee pays in full —
  // while the training logs show clear progress. A quiet flag for
  // this review, only: it never blocks, delays, or denies a claim,
  // and it fires only on the mismatch (flat logs + flat retest is
  // consistent and is NOT flagged).
  const crossCheckFlags: CloseCrossCheckFlag[] = [];
  const signals = input.log_progress_by_purchase ?? {};
  for (const claim of Object.values(gbook.claims)) {
    if (claim.status !== "eligible" && claim.status !== "settled") continue; // only a paying verdict can mismatch
    if (signals[claim.purchase_id] !== true) continue;
    const touched = inPeriod(claim.claim_opens_at, start, end) || inPeriod(claim.settled_at, start, end);
    if (!touched) continue;
    crossCheckFlags.push({
      purchase_id: claim.purchase_id,
      claim_id: claim.claim_id,
      note: "the training logs show clear progress while the retest showed none — the claim pays in full; this flag is for the monthly review only",
    });
  }
  // The shelf's flags, merged (reconciliation slice): assembled by
  // the shelf from its own claim events and handed in as an input —
  // the same review-only standing, listed beside the flagship book's.
  for (const flag of input.shelf_cross_check_flags ?? []) crossCheckFlags.push(flag);

  return {
    business_id: r.business_id,
    period_start: input.period_start,
    period_end: input.period_end,
    generated_at: iso(now),
    totals: {
      settled_amount: settledAmount, settled_count: settledCount,
      recorded_amount: recordedAmount, recorded_count: recordedCount,
      refunds_executed_amount: refundsExecutedAmount, refunds_executed_count: refundsExecutedCount,
      guarantee_payouts_amount: guaranteePayoutsAmount, guarantee_payouts_count: guaranteePayoutsCount,
      guarantee_payouts_pending_count: guaranteePayoutsPending,
      credits_issued_amount: creditsIssuedAmount, credits_issued_count: creditsIssuedCount,
      cost_events_amount: periodCostEvents.reduce((sum, e) => sum + e.amount, 0),
      cost_events_count: periodCostEvents.length,
      refunds_still_owed_amount: refundsOwedAmount, refunds_still_owed_count: refundsOwedCount,
    },
    incidents,
    payment_confirming_resolutions: confirmingResolutions,
    chargebacks,
    guarantee_outcomes: guaranteeOutcomes,
    cross_check_flags: crossCheckFlags,
    cost_events: periodCostEvents,
    reconciliation,
    unexplained_gaps: reconciliation.unexplained_gaps,
  };
}

// ——— The rendered close — the page the owner reads ———
// Plain language throughout: state names and record vocabulary
// are translated, never quoted. A test scans every rendered line
// for internal tokens and tenancy wording, the same scan the
// buyer-facing surfaces pass (failures.test.ts / ledger.test.ts).

const money = (n: number): string =>
  `$${Number.isInteger(n) ? n.toLocaleString("en-US") : n.toFixed(2)}`;

const day = (at: string): string => at.slice(0, 10);

const INCIDENT_LABEL: Record<FailureState, string> = {
  abandoned: "Checkout closed with no charge",
  declined: "Payment didn't go through",
  payment_confirming: "Waiting on the payment provider's confirmation",
  grant_pending: "Set-up unfinished after payment",
  amount_mismatch: "Amount didn't match the order",
  duplicate_charge: "Charged twice — the extra payment goes back in full",
  window_void: "First-week price already used — the payment goes back in full",
};

const EXCEPTION_LABEL: Record<ReconciliationExceptionKind, string> = {
  settlement_without_record: "The payment provider settled a payment we have no purchase record for",
  settlement_after_attempt_closed: "Money came through on a checkout that was already closed — this needs a decision before anything is done with it",
  record_without_settlement: "A purchase record names a payment the provider's statement doesn't show",
  amount_disagreement: "The settled amount and the purchase record disagree, with no recorded explanation",
  duplicate_settlement: "The provider's statement lists the same payment more than once",
  record_amount_off_snapshot: "A purchase amount differs from the price quoted at its checkout, with no recorded explanation",
  credit_without_source: "A credit on an account doesn't trace back to where it came from",
  chargeback_on_amount_mismatch: "One payment was touched by both a payment dispute and an amount problem — this needs a decision; nothing has been moved twice",
};

export function renderMonthlyClose(report: MonthlyCloseReport): string {
  const t = report.totals;
  const lines: string[] = [];
  lines.push(`Monthly close — ${day(report.period_start)} to ${day(report.period_end)}`);
  lines.push("");
  lines.push("Money, tied out");
  lines.push(`- Payments settled by the provider: ${t.settled_count} totalling ${money(t.settled_amount)}.`);
  lines.push(`- Purchases recorded: ${t.recorded_count} totalling ${money(t.recorded_amount)}.`);
  lines.push(`- Refunds sent back: ${t.refunds_executed_count} totalling ${money(t.refunds_executed_amount)}.`);
  lines.push(`- Guarantee refunds paid: ${t.guarantee_payouts_count} totalling ${money(t.guarantee_payouts_amount)}.`);
  if (t.guarantee_payouts_pending_count > 0) {
    lines.push(`- Guarantee refunds settled but not yet paid: ${t.guarantee_payouts_pending_count} — the money is owed and recorded on each claim.`);
  }
  lines.push(`- Credits recorded on accounts: ${t.credits_issued_count} totalling ${money(t.credits_issued_amount)}.`);
  lines.push(`- Costs the business absorbed: ${t.cost_events_count} totalling ${money(t.cost_events_amount)}.`);
  if (t.refunds_still_owed_count > 0) {
    lines.push(`- Refunds recorded but not yet sent: ${t.refunds_still_owed_count} totalling ${money(t.refunds_still_owed_amount)} — each one is a recorded debt with its reason.`);
  }
  lines.push(report.unexplained_gaps === 0
    ? "- Everything ties: every settled payment has its record, every record its payment, and there are no unexplained gaps."
    : `- Unexplained gaps needing attention: ${report.unexplained_gaps} (listed at the end of this close).`);
  lines.push("");
  lines.push("Problems and how they ended");
  if (report.incidents.length === 0) lines.push("- None this period.");
  for (const incident of report.incidents) {
    const amounts = incident.expected_amount !== null && incident.settled_amount !== null && incident.expected_amount !== incident.settled_amount
      ? ` — order total ${money(incident.expected_amount)}, amount that came through ${money(incident.settled_amount)}`
      : "";
    lines.push(`- ${INCIDENT_LABEL[incident.state]} (opened ${day(incident.opened_at)}${incident.purchase_id ? `, purchase ${incident.purchase_id}` : ""})${amounts} — ${incident.still_open ? "still open" : `closed ${day(incident.resolved_at ?? incident.opened_at)}`}.`);
  }
  if (report.payment_confirming_resolutions.length > 0) {
    lines.push(`- Payments that waited on confirmation and then completed on their own: ${report.payment_confirming_resolutions.length}.`);
  }
  lines.push("");
  lines.push("Payment disputes");
  if (report.chargebacks.length === 0) lines.push("- None this period.");
  for (const cb of report.chargebacks) {
    lines.push(`- Dispute on purchase ${cb.purchase_id} for ${money(cb.amount)} — opened ${day(cb.opened_at)}${cb.deadline ? `, the provider's evidence deadline is ${day(cb.deadline)}` : ""} — ${cb.status === "open" ? "still open" : `closed ${cb.status === "won" ? "in our favour" : "against us"} on ${day(cb.closed_at ?? cb.opened_at)}`}.`);
  }
  lines.push("");
  lines.push("Guarantee claims");
  if (report.guarantee_outcomes.length === 0) lines.push("- None this period.");
  for (const outcome of report.guarantee_outcomes) {
    const paid = outcome.payout_status === "paid" || outcome.payout_status === "fallback_paid";
    const words = outcome.status === "settled"
      ? (paid ? `refund of ${money(outcome.refund_amount ?? 0)} paid on ${day(outcome.payout_at ?? report.generated_at)}` : "settled — the refund is recorded and waiting to be paid")
      : outcome.status === "eligible"
        ? "the retest showed no change, so the buyer can claim a full refund inside their claim window"
        : `standing: ${outcome.status.replace(/_/g, " ")}`;
    lines.push(`- Purchase ${outcome.purchase_id}: ${words}.`);
  }
  if (report.cross_check_flags.length > 0) {
    lines.push("");
    lines.push("For the monthly review only (these claims paid in full — the flag changes nothing)");
    for (const flag of report.cross_check_flags) {
      lines.push(`- Purchase ${flag.purchase_id}: the training logs show clear progress while the retest showed none. Worth a look at the review; the claim stands exactly as paid.`);
    }
  }
  if (report.cost_events.length > 0) {
    lines.push("");
    lines.push("Costs absorbed");
    for (const event of report.cost_events) {
      lines.push(`- ${money(event.amount)} — a referral reward that stays with the member after their friend's purchase was reversed by the provider (purchase ${event.source_purchase_id}). The reward is never taken back; the loss is a cost of the period.`);
    }
  }
  lines.push("");
  lines.push("Gaps that need attention");
  if (report.reconciliation.exceptions.length === 0) lines.push("- None — the provider's statement, the purchase records, and the credit accounts all tie.");
  for (const exception of report.reconciliation.exceptions) {
    lines.push(`- ${EXCEPTION_LABEL[exception.kind]}${exception.purchase_id ? ` (purchase ${exception.purchase_id})` : ""}${exception.amount !== null ? ` — ${money(Math.abs(exception.amount))}` : ""}.`);
  }
  return lines.join("\n");
}

// ——— The scheduled runner (the cadence shape) ———

export interface ScheduledClosePassResult {
  sweep: FailureSweepSummary;
  rail: RefundRailSummary;
  reconciliation: ReconciliationResult;
  close: MonthlyCloseReport;
  rendered: string;
}

/**
 * One scheduled pass, in the order the money demands: first the
 * failure sweep (stale checkouts abandoned, confirming payments
 * re-checked, unfinished set-ups retried, credit windows closed),
 * then the refund rail (every recorded refund executed), and only
 * then the reconciliation and the close — so the close reads the
 * period as the machinery left it, not as it found it. Wiring this
 * to an actual schedule is a go-live task; the pass is idempotent
 * and safe to invoke at any cadence.
 */
export async function runScheduledClosePass(
  book: CheckoutBook, r: Registry, gbook: GuaranteeBook, adapter: PaymentsAdapter,
  input: MonthlyCloseInput, now: number,
): Promise<ScheduledClosePassResult> {
  const sweep = await runFailureSweep(book, r, adapter, now);
  const rail = await runRefundRail(book, r, adapter, now);
  const reconciliation = runReconciliation(book, r, input.settlements, now);
  const close = buildMonthlyClose(book, r, gbook, input, reconciliation, now);
  return { sweep, rail, reconciliation, close, rendered: renderMonthlyClose(close) };
}
