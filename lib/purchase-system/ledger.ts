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
  CREDIT_CONSUMPTION, CREDIT_TYPE_CONFIG, MANUAL_CREDIT_AUTHORITY, membershipTier,
  PURCHASE_CONFIG as C, shelfPlanById,
  type CreditConsumptionConfig, type CreditTypeConfig, type ManualCreditAuthorityTier,
} from "./config";
import { getPerson, iso, ms, nextId } from "./spine";
import type {
  CreditEntry, CreditStatus, CreditType, PaymentComposition,
  PaymentCompositionLine, Person, PurchaseRecord, Registry,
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
   *  row's "side_plans" and the first_block row's "flagship" are the
   *  restrictions in force today). */
  restricted_to?: "side_plans" | "flagship" | null;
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
    held_amount: 0,
    held_attempt_id: null,
    spent_amount: 0,
  };
  person.credits.push(entry);
  return entry;
}

// ——— The spend guard: the ledger's surface restriction ———

/** The surfaces a general credit can be spent on. */
export type CreditSpendSurface = "side_plan" | "membership" | "flagship" | "starter";

/** Does an entry's restriction confine it to this surface, match
 *  this surface, or not apply? The planner (below) and the guard
 *  read the same answer — the restriction is data, the match is
 *  this one function. */
export function restrictionMatches(
  restrictedTo: CreditEntry["restricted_to"], surface: CreditSpendSurface,
): boolean {
  if (restrictedTo === "side_plans") return surface === "side_plan";
  if (restrictedTo === "flagship") return surface === "flagship";
  return true;
}

/**
 * The ledger's spend guard (shelf spec §5.6.4: the restriction is
 * the LEDGER's per-type surface restriction; credit-consumption
 * spec A.8: this guard is the enforcement point for A.2 and A.3
 * step 1). An entry whose restricted_to names a surface family
 * spends ONLY there; any other surface is refused, here, by the
 * ledger that issued it — callers (the shelf included) defer to
 * this guard rather than re-deriving the rule from the entry's
 * type. Unrestricted entries pass every surface. Bridge credit
 * never passes at all: it is not general credit (A.2) and spends
 * only through its own redemption mechanics (bridge.ts), toward
 * the first annual premium, inside its window.
 */
export function assertCreditSpendable(entry: CreditEntry, surface: CreditSpendSurface): void {
  if (entry.type === "bridge") {
    throw new Error(`credit ${entry.credit_id} is bridge credit — it spends only toward the first annual premium, through its own redemption, never at a ${surface} checkout`);
  }
  if (entry.restricted_to === "side_plans" && surface !== "side_plan") {
    throw new Error(`credit ${entry.credit_id} is spendable only toward a side plan, not ${surface}`);
  }
  if (entry.restricted_to === "flagship" && surface !== "flagship") {
    throw new Error(`credit ${entry.credit_id} is spendable only toward a Flagship purchase, not ${surface}`);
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

// ——— Consumption: plan, hold, spend, release (credit-consumption
// spec A.1, A.3, A.4) ———
// Issuance above records what the business owes its buyers; this
// section is how that money is SPENT at a checkout. The shape is
// the amendment's: the resolver prices first and alone (credit
// never touches price, door, or reason); the planner computes an
// application plan in the A.3 order; the plan's dollars are HELD
// under the checkout attempt, so one dollar can never be promised
// to two checkouts; and they are SPENT only at settlement, through
// the spend guard above, linked to the purchase record the
// settlement creates. A hold releases back to the entry's exact
// prior state on every attempt end state that is not a settlement.
//
// The DP defaults are config (the credit_consumption row): DP-1
// first-block auto-apply, DP-2 general-credit auto-apply. Both are
// DECIDED (2026-12-23, Gavin's tap — Decision 10, ruled as
// implemented) — the switches exist so a ruling is a row edit,
// and the build proceeds under them.

/** Dollars of this entry not yet spent (its amount never moves). */
export function creditRemaining(entry: CreditEntry): number {
  return entry.amount - (entry.spent_amount ?? 0);
}

/** Dollars of this entry a new plan may promise: unspent and
 *  unheld. A held entry is excluded from new plans whole
 *  (criterion 4) — its unheld remainder is not re-promised either,
 *  so a plan never has to reason about another attempt's hold. */
export function creditAvailable(entry: CreditEntry): number {
  if ((entry.held_amount ?? 0) > 0) return 0;
  return creditRemaining(entry);
}

function creditUnexpired(entry: CreditEntry, now: number): boolean {
  return entry.expires_at === null || ms(entry.expires_at) > now;
}

export interface CreditApplicationLine {
  credit_id: string;
  type: CreditType;
  amount: number; // dollars this entry pays toward the purchase
  restricted_to: CreditEntry["restricted_to"];
  line: string; // the A.5 summary line for this application (DRAFT copy, from config)
}

export interface CreditApplicationPlan {
  lines: CreditApplicationLine[];
  credit_total: number;
  remainder: number; // what the provider is asked for (0 = credit covers the price in full)
}

/** Where an applied credit came from, in the buyer's words — the
 *  {source} the A.5 applied line names. From the config row's
 *  source labels; a completion credit names the plan the buyer
 *  finished (its reason carries the plan's name or catalog id —
 *  an id is rendered through the shelf's display name, never
 *  printed raw). */
export function creditSourceLabel(
  entry: CreditEntry, cfg: CreditConsumptionConfig = CREDIT_CONSUMPTION,
): string {
  const labels = cfg.copy.source_labels;
  if (entry.type === "completion") {
    const m = /^You finished (.+?) —/.exec(entry.reason);
    const raw = m?.[1] ?? null;
    const planName = raw ? (shelfPlanById(raw)?.name ?? raw) : null;
    const template = labels["completion"] ?? "finishing {plan}";
    return template.replace("{plan}", planName ?? "your side plan");
  }
  return labels[entry.type] ?? CREDIT_TYPE_CONFIG[entry.type].label.toLowerCase();
}

/** The A.5 order-summary line for one applied credit (DRAFT copy
 *  from the config row — the wording gate is the owner's). */
export function creditApplicationLine(
  entry: CreditEntry, amount: number, cfg: CreditConsumptionConfig = CREDIT_CONSUMPTION,
): string {
  if (entry.type === "first_block") {
    return cfg.copy.first_block_line.replace("{amount}", String(amount));
  }
  return cfg.copy.applied_line
    .replace("{amount}", String(amount))
    .replace("{source}", creditSourceLabel(entry, cfg));
}

/**
 * Compute the application plan for one purchase (A.3): matching
 * restricted credit first, oldest first; then general credit,
 * oldest first (FIFO); the provider takes the remainder. Bridge
 * credit never enters the order (A.2). Pending referral credit is
 * not spendable — only vested entries plan. An entry already held
 * by another attempt is excluded whole (criterion 4). Pure: this
 * function moves nothing — the hold is holdCreditPlan's act, and
 * the spend is spendHeldCredit's, at settlement.
 */
export function planCreditApplication(
  person: Person, surface: CreditSpendSurface, amount: number, now: number,
  cfg: CreditConsumptionConfig = CREDIT_CONSUMPTION,
): CreditApplicationPlan {
  const eligible = person.credits.filter((c) =>
    c.type !== "bridge"
    && c.status === "vested"
    && creditUnexpired(c, now)
    && creditAvailable(c) > 0);
  const oldestFirst = [...eligible].sort((a, b) =>
    a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1
      : a.credit_id < b.credit_id ? -1 : 1);
  const restricted = oldestFirst.filter((c) =>
    c.restricted_to !== null && restrictionMatches(c.restricted_to, surface)
    && (c.type !== "first_block" || cfg.defaults.first_block_auto_apply));
  const general = cfg.defaults.general_credit_auto_apply
    ? oldestFirst.filter((c) => c.restricted_to === null)
    : [];

  const lines: CreditApplicationLine[] = [];
  let need = amount;
  for (const entry of [...restricted, ...general]) {
    if (need <= 0) break;
    const take = Math.min(creditAvailable(entry), need);
    if (take <= 0) continue;
    lines.push({
      credit_id: entry.credit_id,
      type: entry.type,
      amount: take,
      restricted_to: entry.restricted_to,
      line: creditApplicationLine(entry, take, cfg),
    });
    need -= take;
  }
  return { lines, credit_total: amount - need, remainder: need };
}

/**
 * Hold a plan's dollars under an attempt (A.1.4). Every line is
 * re-checked at hold time — the guard, the entry's state, its
 * availability — and a line that fails throws BEFORE any hold is
 * placed, so a hold is all-or-nothing: the caller recomputes the
 * plan from the current ledger and starts the checkout at the
 * summary again (A.3), never silently substituting after the buyer
 * has seen the lines. An entry whose hold covers its whole
 * remaining balance stands in status `held`; a partially held
 * entry stays `vested` with its held_amount standing.
 */
export function holdCreditPlan(
  person: Person, attemptId: string, plan: CreditApplicationPlan, surface: CreditSpendSurface, now: number,
): void {
  const entries: CreditEntry[] = [];
  for (const line of plan.lines) {
    const entry = person.credits.find((c) => c.credit_id === line.credit_id);
    if (!entry) throw new Error(`credit ${line.credit_id} is not on this account — the plan cannot be held`);
    assertCreditSpendable(entry, surface);
    if (entry.status !== "vested" || !creditUnexpired(entry, now) || creditAvailable(entry) < line.amount) {
      throw new Error(`credit ${line.credit_id} changed since the plan was computed — the checkout restarts at the summary with corrected lines`);
    }
    entries.push(entry);
  }
  for (let i = 0; i < plan.lines.length; i++) {
    const entry = entries[i];
    entry.held_amount = plan.lines[i].amount;
    entry.held_attempt_id = attemptId;
    if (entry.held_amount >= creditRemaining(entry)) entry.status = "held";
  }
}

/**
 * Release every hold an attempt placed (A.1.4): each entry returns
 * to its exact prior state — held_amount 0, no attempt, status
 * `vested` — so the ledger after an abandoned, declined, expired,
 * or refused checkout is byte-identical to before it (criterion
 * 5). Idempotent: an attempt holding nothing releases nothing.
 */
export function releaseCreditHolds(person: Person, attemptId: string): void {
  for (const entry of person.credits) {
    if (entry.held_attempt_id !== attemptId) continue;
    entry.held_amount = 0;
    entry.held_attempt_id = null;
    if (entry.status === "held") entry.status = "vested";
  }
}

/**
 * Spend an attempt's holds against its settled purchase (A.1.5) —
 * called by the settlement trigger, after the purchase record
 * exists, and safe under the settlement retry: an attempt whose
 * holds already converted spends nothing twice. Validation runs
 * over ALL held entries before any converts (the guard, the
 * state, the expiry): a failure spends nothing and names the
 * entries, so the caller can stand the record in grant_pending
 * and the retry completes the spend once the state is fixed —
 * the checkout never charges a remainder computed from credit it
 * then failed to spend. The composition the record carries comes
 * back with the spend.
 */
export function spendHeldCredit(
  person: Person, attemptId: string, surface: CreditSpendSurface, now: number,
  orderedCreditIds: string[] = [],
): { composition_lines: PaymentCompositionLine[]; failed: string[] } {
  const held = person.credits.filter((c) => c.held_attempt_id === attemptId);
  if (held.length === 0) return { composition_lines: [], failed: [] };
  const failed: string[] = [];
  for (const entry of held) {
    try {
      assertCreditSpendable(entry, surface);
      if ((entry.status !== "vested" && entry.status !== "held") || !creditUnexpired(entry, now)) {
        throw new Error(`credit ${entry.credit_id} is no longer spendable (status ${entry.status})`);
      }
    } catch {
      failed.push(entry.credit_id);
    }
  }
  if (failed.length > 0) return { composition_lines: [], failed };
  const composition_lines: PaymentCompositionLine[] = [];
  for (const entry of held) {
    const amount = entry.held_amount ?? 0;
    entry.spent_amount = (entry.spent_amount ?? 0) + amount;
    entry.held_amount = 0;
    entry.held_attempt_id = null;
    entry.status = entry.spent_amount >= entry.amount ? "spent" : "vested";
    composition_lines.push({
      credit_id: entry.credit_id, type: entry.type, amount,
      restricted_to: entry.restricted_to,
    });
  }
  // Composition lines stand in APPLICATION order (A.5): the
  // attempt's plan order, which the caller passes — restricted
  // first, then general FIFO — not the ledger's issuance order.
  const rank = new Map(orderedCreditIds.map((id, i) => [id, i]));
  composition_lines.sort((a, b) => (rank.get(a.credit_id) ?? 0) - (rank.get(b.credit_id) ?? 0));
  return { composition_lines, failed: [] };
}

// ——— Restoration: a refunded purchase's credit comes back (A.6) ———
// DP-4's recommended default is LIKE-FOR-LIKE: the buyer gets back
// the same buckets they paid from — each spent credit line returns
// as a new entry of the same type and restriction (the original
// entries stay spent: history is append-only, and a restored
// first-block credit has not been "credited twice," because the
// purchase it paid for was unwound). Where the caller rules it
// (ordinary refunds, A.6.1), the purchase's CARD portion also
// returns — as general credit, never cash (the standing rule).
// Every restoration is idempotent per (purchase, source line): a
// refund path that runs twice restores once.

export interface CreditRestoration {
  entries: CreditEntry[]; // the entries this call created (empty on a replay)
  credit_restored: number; // dollars of spent credit restored by this call
  card_portion_restored: number; // dollars of card money returned as credit by this call
}

export function restoreSpentCredit(
  r: Registry, person: Person, purchase: PurchaseRecord,
  opts: { tag: string; include_card_portion: boolean },
  now: number, cfg: CreditConsumptionConfig = CREDIT_CONSUMPTION,
): CreditRestoration {
  const out: CreditRestoration = { entries: [], credit_restored: 0, card_portion_restored: 0 };
  const composition: PaymentComposition | null = purchase.payment_composition;
  if (!composition) return out;
  for (const line of composition.credit_lines) {
    const sourceRef = `${opts.tag}:${purchase.purchase_id}:${line.credit_id}`;
    if (creditBySource(person, line.type, sourceRef)) continue;
    const entry = issueCredit(r, person, {
      type: line.type,
      amount: line.amount,
      reason: cfg.copy.restored_line
        .replace("{amount}", String(line.amount))
        .replace("{source}", cfg.copy.composition_labels[line.type] ?? line.type),
      source_ref: sourceRef,
      restricted_to: line.restricted_to,
    }, now);
    out.entries.push(entry);
    out.credit_restored += line.amount;
  }
  if (opts.include_card_portion && composition.provider_amount > 0) {
    const sourceRef = `${opts.tag}:${purchase.purchase_id}:card`;
    if (!creditBySource(person, "refund_credit", sourceRef)) {
      const entry = issueCredit(r, person, {
        type: "refund_credit",
        amount: composition.provider_amount,
        reason: cfg.copy.card_portion_restored_line.replace("{amount}", String(composition.provider_amount)),
        source_ref: sourceRef,
      }, now);
      out.entries.push(entry);
      out.card_portion_restored += composition.provider_amount;
    }
  }
  return out;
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
  // DP-6: a partial redemption leaves the remainder standing as
  // bridge credit — the open line names what is LEFT, not the
  // original basis. With nothing redeemed the line is unchanged.
  const remaining = basis - (purchase.credit_redeemed_amount ?? 0);
  switch (purchase.credit_state) {
    case "open":
      return `Your $${remaining} bridge credit is open — put it toward your first annual premium by ${purchase.credit_window_closes_at?.slice(0, 10) ?? "the date on your account"}.`;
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
    held_amount: 0, // bridge credit never enters the A.3 hold/spend path (A.2)
    held_attempt_id: null,
    spent_amount: 0, // its redemption is tracked on the purchase record (credit_redeemed_amount)
  };
  person.credits.push(entry);
  return entry;
}
