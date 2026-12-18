// S4 — the credit ledger, completed (spec §5.3; criteria 15, 16).
//
// Spec §5.3 names one ledger per account and six entry families.
// Before this slice, two were ever issued (price_protection in
// promo.ts, referral in referral.ts); membership_guarantee and
// completion were declared types with no issuance path, bridge credit
// had no ledger entry at all, the $147 first-block credit (spec §4)
// had no machinery anywhere, and manual credits under the resolution
// authority matrix (Manager Plan §5.13) did not exist. This file is
// the issuance layer for the missing families. It builds against the
// PurchaseStore's shapes (types.ts) — entries land on the person's
// credit list, and the store (store.ts) persists them append-only:
// a credit's amount, source, and authority citation are identity
// fields the store refuses to let change; its lifecycle moves only
// through transitions the store logs.
//
// Standing rules every path here obeys:
//   - Credit is never cash. A non-guarantee remedy lands HERE, as
//     credit — never as a provider refund (criterion 15). The one
//     cash exception is the Flagship guarantee (guarantee.ts), which
//     is a refund of a purchase, not a ledger entry.
//   - Credit never expires unless a per-type config value says so
//     (CREDIT_TYPE_CONFIG — every value is null today), and any
//     expiry is printed on the statement.
//   - Issuance is idempotent per source: the same claim, completion,
//     or first block can never credit twice ("credited once, never
//     double-counted" — spec §4).

import {
  CREDIT_TYPE_CONFIG, MANUAL_CREDIT_AUTHORITY, membershipTier,
  PURCHASE_CONFIG as C, type CreditTypeConfig, type ManualCreditAuthorityTier,
} from "./config";
import { getPerson, iso, nextId } from "./spine";
import type {
  CreditEntry, CreditStatus, CreditType, Person, PurchaseRecord, Registry,
} from "./types";

const DAY_MS = 24 * 3600_000;

// ——— The general issuance path ———

export interface IssueCreditInput {
  type: CreditType;
  amount: number;
  reason: string; // one sentence — the line the customer reads
  source_ref: string | null;
  authority_tier?: string | null;
  issued_by?: string | null;
  /** Spend-restriction override. Absent, the entry carries its
   *  TYPE's restriction from CREDIT_TYPE_CONFIG (the side_plan_promo
   *  row's "side_plans" is the one restriction in force today). */
  restricted_to?: "side_plans" | null;
}

/** The expiry a new entry of this type carries, from the type's
 *  config row: null config → never expires → null on the entry. */
export function expiryFor(
  type: CreditType, now: number, types: CreditTypeConfig = CREDIT_TYPE_CONFIG,
): string | null {
  const days = types[type].expires_days;
  return days === null ? null : iso(now + days * DAY_MS);
}

/**
 * Issue one vested credit entry. This is the only door general
 * credits enter by; the named paths below wrap it with their own
 * source, amount rule, and idempotency.
 */
export function issueCredit(
  r: Registry, person: Person, input: IssueCreditInput, now: number,
  types: CreditTypeConfig = CREDIT_TYPE_CONFIG,
): CreditEntry {
  if (input.amount <= 0) throw new Error(`a credit amount must be positive — got ${input.amount}`);
  if (!input.reason.trim()) throw new Error("a credit with no reason is a defect (spec §5.3)");
  const entry: CreditEntry = {
    credit_id: nextId(r, "credit"),
    type: input.type,
    amount: input.amount,
    status: "vested",
    reason: input.reason,
    created_at: iso(now),
    vested_at: iso(now),
    source_ref: input.source_ref,
    expires_at: expiryFor(input.type, now, types),
    authority_tier: input.authority_tier ?? null,
    issued_by: input.issued_by ?? null,
    restricted_to: input.restricted_to !== undefined ? input.restricted_to : types[input.type].restricted_to,
    pair_person_id: null,
    pair_event_key: null,
  };
  person.credits.push(entry);
  return entry;
}

// ——— The spend guard: the ledger's surface restriction ———

/** The surfaces a general credit can be spent on. */
export type CreditSpendSurface = "side_plan" | "membership" | "flagship";

/**
 * The ledger's spend guard (shelf spec §5.6.4: the restriction is
 * the LEDGER's per-type surface restriction). An entry whose
 * restricted_to names a surface family spends ONLY there; any other
 * surface is refused, here, by the ledger that issued it — callers
 * (the shelf included) defer to this guard rather than re-deriving
 * the rule from the entry's type. Unrestricted entries pass every
 * surface. This is the one spend rule; a future checkout consumer
 * calls it before applying any entry.
 */
export function assertCreditSpendable(entry: CreditEntry, surface: CreditSpendSurface): void {
  if (entry.restricted_to === "side_plans" && surface !== "side_plan") {
    throw new Error(`credit ${entry.credit_id} is spendable only toward a side plan, not ${surface}`);
  }
}

/** The entry a source already produced, if any — the idempotency key
 *  every named path checks before issuing. */
export function creditBySource(
  person: Person, type: CreditType, sourceRef: string,
): CreditEntry | null {
  return person.credits.find(
    (c) => c.type === type && c.source_ref === sourceRef && c.status !== "revoked",
  ) ?? null;
}

// ——— Membership-guarantee cycle credit ———

/**
 * The membership guarantee, settled as credit: the member did the
 * work and the retest showed no change, so ONE CYCLE comes back —
 * as credit on the ledger, never as a provider refund (criterion
 * 15). The amount is one cycle at the member's OWN tier. The claim
 * evaluation itself (retest every 3 cycles, did-the-work verdict)
 * belongs to the membership/training systems; this is the issuance
 * the settled claim lands on, keyed to the claim so it pays once.
 */
export function issueMembershipGuaranteeCredit(
  r: Registry, personId: string, claimRef: string, now: number,
): CreditEntry {
  const person = getPerson(r, personId);
  const existing = creditBySource(person, "membership_guarantee", claimRef);
  if (existing) return existing;
  const m = person.membership;
  if (!m) throw new Error(`person ${personId} has no membership — a membership guarantee credit needs one`);
  const amount = membershipTier(m.tier).cycle_price;
  return issueCredit(r, person, {
    type: "membership_guarantee",
    amount,
    reason: `Your membership guarantee: you did the work and your retest showed no change, so one cycle ($${amount}) is yours as credit.`,
    source_ref: claimRef,
  }, now);
}

// ——— Side-plan completion credit-back ———

/**
 * A side plan, finished: the amount the buyer PAID for it comes back
 * as credit (the premium completion credit-back; the completion
 * promo's money-back-as-credit is the same machinery). Completion is
 * proven by the plan's own test/retest record upstream; this path
 * issues once per source purchase and never twice.
 */
export function issueSidePlanCompletionCredit(
  r: Registry, personId: string,
  input: { source_ref: string; plan_name: string; amount_paid: number },
  now: number,
): CreditEntry {
  const person = getPerson(r, personId);
  const existing = creditBySource(person, "completion", input.source_ref);
  if (existing) return existing;
  return issueCredit(r, person, {
    type: "completion",
    amount: input.amount_paid,
    reason: `You finished ${input.plan_name} — the $${input.amount_paid} you paid for it is back on your account as credit.`,
    source_ref: input.source_ref,
  }, now);
}

// ——— The $147 first-block credit (spec §4) ———

/**
 * The first block's $147, credited ONCE toward the buyer's Flagship
 * purchase and never double-counted (spec §4). The amount is the
 * config value, not a caller input, and the source key makes the
 * second recording of the same first block a no-op that returns the
 * original entry.
 */
export function recordFirstBlockCredit(
  r: Registry, personId: string, sourceRef: string, now: number,
): CreditEntry {
  const person = getPerson(r, personId);
  const existing = creditBySource(person, "first_block", sourceRef);
  if (existing) return existing;
  return issueCredit(r, person, {
    type: "first_block",
    amount: C.first_block_credit,
    reason: `Your first block ($${C.first_block_credit}) counts toward Flagship — it is on your account as credit, once.`,
    source_ref: sourceRef,
  }, now);
}

// ——— Manual credit under the resolution authority matrix (§5.13) ———

export interface ManualCreditAuthority {
  tier: string; // a tier named in MANUAL_CREDIT_AUTHORITY
  issued_by: string; // who issued it — recorded on the entry
  ticket_ref: string; // the support ticket the resolution lives on
}

/**
 * A desk-issued goodwill/resolution credit. The matrix is enforced
 * here, by refusal, the way the guarantee claim is refused by its
 * state machine: an unknown tier issues nothing, and an amount above
 * the tier's cap issues nothing — the credit is escalated, not
 * issued. The entry carries the citation (tier + issuer, ticket as
 * its source), because §5.13's Pre-Authorisation Record is citable
 * for every desk-executed resolution.
 */
export function issueManualCredit(
  r: Registry, personId: string,
  input: { amount: number; reason: string; authority: ManualCreditAuthority },
  now: number,
  matrix: ManualCreditAuthorityTier[] = MANUAL_CREDIT_AUTHORITY,
): CreditEntry {
  const person = getPerson(r, personId);
  const row = matrix.find((t) => t.tier === input.authority.tier);
  if (!row) {
    throw new Error(`authority tier "${input.authority.tier}" is not in the resolution authority matrix — nothing issues under it`);
  }
  if (row.max_amount !== null && input.amount > row.max_amount) {
    throw new Error(
      `a $${input.amount} manual credit is above the ${row.tier} tier's $${row.max_amount} limit in the resolution authority matrix — it escalates instead of issuing`,
    );
  }
  return issueCredit(r, person, {
    type: "manual",
    amount: input.amount,
    reason: input.reason,
    source_ref: input.authority.ticket_ref,
    authority_tier: row.tier,
    issued_by: input.authority.issued_by,
  }, now);
}

/**
 * The authority tier a money amount routes to under the resolution
 * authority matrix: the smallest capped tier that covers it, or the
 * uncapped (owner) tier when no capped tier does. S6 routes
 * amount_mismatch cases by the size of the difference (spec §6.4:
 * the case routes to the resolution authority matrix) — the tier
 * named on the case is the tier authorised to decide its remedy.
 */
export function authorityTierFor(
  amount: number, matrix: ManualCreditAuthorityTier[] = MANUAL_CREDIT_AUTHORITY,
): string {
  const abs = Math.abs(amount);
  const covering = matrix
    .filter((t) => t.max_amount !== null && abs <= t.max_amount)
    .sort((a, b) => (a.max_amount ?? 0) - (b.max_amount ?? 0))[0];
  if (covering) return covering.tier;
  const uncapped = matrix.find((t) => t.max_amount === null);
  if (!uncapped) throw new Error("the resolution authority matrix has no uncapped tier to route to");
  return uncapped.tier;
}

// ——— The bridge entry: the ledger's rendering of the bridge credit ———
// The bridge credit's facts live on the purchase record (S3): basis,
// window, state. Its LEDGER ENTRY is this slice's (S3 open item 4):
// one entry per flagship purchase, created by the grant step, whose
// status and printed reason mirror the record's credit_state — so
// the account statement renders the bridge from the ledger like
// every other credit, while the record stays the source of truth.
// The entry never carries the general "vested" status: bridge
// credit is spendable only toward the first annual premium, only
// inside its window, and the statement's balances must never count
// it as general credit.

const bridgeStatusFor = (purchase: PurchaseRecord): CreditStatus => {
  switch (purchase.credit_state) {
    case "open": return "open";
    case "redeemed": return "redeemed";
    case "expired": return "expired";
    case "voided": return "voided";
    default: return "pending_retest";
  }
};

function bridgeReason(purchase: PurchaseRecord): string {
  const basis = purchase.credit_basis ?? 0;
  switch (purchase.credit_state) {
    case "open":
      return `Your $${basis} bridge credit is open — put it toward your first annual premium by ${purchase.credit_window_closes_at?.slice(0, 10) ?? "the date on your account"}.`;
    case "redeemed":
      return `Your $${basis} bridge credit went toward your first annual premium.`;
    case "expired":
      return `Your $${basis} bridge credit's window closed on ${purchase.credit_window_closes_at?.slice(0, 10) ?? "its closing date"} unused.`;
    case "voided":
      // S7 (S4 open item 4): a factual line only — the purchase was
      // refunded in full, so the credit ended with it. No promise
      // is made or implied about the credit beyond that fact.
      return `Your $${basis} bridge credit ended when this purchase was refunded in full — the money itself went back to you instead.`;
    default:
      return `Your Flagship purchase came with $${basis} of credit toward your first annual premium. It opens when your first retest is in.`;
  }
}

export function bridgeEntryFor(person: Person, purchaseId: string): CreditEntry | null {
  return person.credits.find((c) => c.type === "bridge" && c.source_ref === purchaseId) ?? null;
}

/**
 * Mirror the record's bridge state onto its ledger entry, updating
 * only lifecycle fields (status, reason, expiry) — the entry's
 * amount and source are identity and never move. Returns the entry,
 * or null when none exists yet (creation needs the registry — see
 * syncBridgeLedgerEntry). Safe to call from paths that hold no
 * registry (the guarantee's window-opening call is one).
 */
export function mirrorBridgeLedgerEntry(person: Person, purchase: PurchaseRecord): CreditEntry | null {
  const entry = bridgeEntryFor(person, purchase.purchase_id);
  if (!entry || purchase.credit_basis === null) return entry;
  entry.status = bridgeStatusFor(purchase);
  entry.reason = bridgeReason(purchase);
  entry.expires_at = purchase.credit_state === "open" ? purchase.credit_window_closes_at : entry.expires_at;
  if (purchase.credit_state === "redeemed") entry.expires_at = null;
  return entry;
}

/**
 * Create-or-mirror, called by the grant step (bridge.ts) — the one
 * moment a registry is guaranteed present at the bridge's birth.
 * Idempotent like the grant step itself: a retry finds the entry
 * standing and creates nothing.
 */
export function syncBridgeLedgerEntry(
  r: Registry, person: Person, purchase: PurchaseRecord, now: number,
): CreditEntry | null {
  if (purchase.credit_basis === null) return null;
  const existing = bridgeEntryFor(person, purchase.purchase_id);
  if (existing) return mirrorBridgeLedgerEntry(person, purchase);
  const entry: CreditEntry = {
    credit_id: nextId(r, "credit"),
    type: "bridge",
    amount: purchase.credit_basis,
    status: bridgeStatusFor(purchase),
    reason: bridgeReason(purchase),
    created_at: iso(now),
    vested_at: null, // bridge credit never "vests" as general credit
    source_ref: purchase.purchase_id,
    expires_at: purchase.credit_state === "open" ? purchase.credit_window_closes_at : null,
    authority_tier: null,
    issued_by: null,
    restricted_to: null, // the bridge's restriction is its credit window, not this field (types.ts)
    pair_person_id: null,
    pair_event_key: null,
  };
  person.credits.push(entry);
  return entry;
}
