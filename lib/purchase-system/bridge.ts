// S3 — the bridge: entitlements + credit basis/window (Flagship offer
// setup, ADOPTED 2026-12-18; spec §5.2–§5.4, criteria 9–12).
//
// THE GRANT STEP is the centre of this slice: a distinct, retryable
// step keyed to the purchase record, separate from checkout (which
// creates the record) and from the provider (whose settlement webhook
// will call this step in S5 — the trigger arrives there; the step
// exists and is testable here). Running it twice grants once: every
// grant is checked against the rows already on the record, and the
// membership effect runs only when the premium-months row is new.
//
// What a flagship purchase grants, on EVERY door (spec §5.2):
//   - 3 months of premium (top tier), free — landing per §5.4 / D3
//     (see membership.ts for the landing mechanics);
//   - a credit basis equal to the amount ACTUALLY PAID — never list,
//     never more than was paid, the Starter $149 never re-credited
//     (checkout recorded the basis in S1; this slice owns the window);
//   - package doors only: the free side plan, `banked` until the
//     buyer chooses it at onboarding — never silently dropped;
//   - the host-unlock row: side-plan unlocks live while the host is
//     active for the person (§13.21, resolved 2026-12-18).
//
// The credit window opens on the buyer's FIRST retest result — the
// guarantee machinery records that result, and evaluateGuarantee
// calls openCreditWindowAtFirstRetest with it (guarantee.ts). The
// close is computed from the config length (90 days, D2) and floored
// at the end of the buyer's free premium months (criterion 11).

import { PURCHASE_CONFIG as C, shelfPlanById } from "./config";
import { getPerson, iso, ms, nextId } from "./spine";
import {
  convertNextCyclesToBridge, coveredEndsAt, createBridgeMembership,
  membershipActiveAt, reactivateForBridge,
} from "./membership";
import { grantSidePlanUnlock } from "./referral";
import { bridgeEntryFor, mirrorBridgeLedgerEntry, syncBridgeLedgerEntry } from "./ledger";
import { isFlagshipKind } from "./types";
import type {
  EntitlementKind, EntitlementRow, Person, PurchaseRecord, Registry,
} from "./types";

const CYCLE_MS = C.membership_cycle_days * 24 * 3600_000;
const DAY_MS = 24 * 3600_000;

function findPurchase(person: Person, purchaseId: string): PurchaseRecord {
  const buy = person.purchases.find((x) => x.purchase_id === purchaseId);
  if (!buy) throw new Error(`unknown purchase ${purchaseId}`);
  return buy;
}

function rowOf(purchase: PurchaseRecord, kind: EntitlementKind): EntitlementRow | null {
  return purchase.entitlements.find((x) => x.kind === kind) ?? null;
}

function setRowState(r: Registry, row: EntitlementRow, state: EntitlementRow["state"], now: number): void {
  if (row.state === state) return;
  row.state = state;
  row.state_history.push({ state, at: iso(now) });
  void r;
}

// ——— The grant step ———

export interface BridgeGrantResult {
  purchase_id: string;
  granted_kinds: EntitlementKind[]; // rows this call created
  already_granted_kinds: EntitlementKind[]; // rows that already existed (retry no-op)
  premium_months_end: string | null; // the end of this grant's premium time, from the cycle records
  membership_effect: string; // one line: what the grant did to the membership surface
}

/**
 * Grant the bridge for one settled flagship purchase. Idempotent and
 * retryable: a second call for the same purchase creates nothing and
 * reports what already stands. Throws for a non-flagship or refunded
 * purchase — the step grants on settlement, and a refunded purchase
 * has no settlement to grant against.
 */
export function grantBridgeEntitlements(
  r: Registry, personId: string, purchaseId: string, now: number,
): BridgeGrantResult {
  const person = getPerson(r, personId);
  const purchase = findPurchase(person, purchaseId);
  if (!isFlagshipKind(purchase.product_kind)) {
    throw new Error(`the bridge rides on flagship purchases only — ${purchaseId} is ${purchase.product_kind}`);
  }
  if (purchase.refunded_at !== null) {
    throw new Error(`purchase ${purchaseId} was refunded — there is no settlement to grant against`);
  }

  const granted: EntitlementKind[] = [];
  const already: EntitlementKind[] = [];
  const months = C.bridge_premium_months;
  let membershipEffect = "membership already carried this grant";

  // ——— The membership landing (§5.4 / D3) runs exactly once, with
  // the premium-months row as its receipt. ———
  const monthsRowIsNew = rowOf(purchase, "premium_months") === null;
  if (monthsRowIsNew) {
    membershipEffect = landPremiumMonths(r, person, purchase);
  }
  const monthsEnd = premiumMonthsEnd(person, purchase);

  if (monthsRowIsNew) {
    purchase.entitlements.push({
      entitlement_id: nextId(r, "entitlement"),
      kind: "premium_months",
      state: "active",
      state_history: [
        { state: "granted", at: iso(now) },
        { state: "active", at: iso(now) },
      ],
      detail: `${months} months of premium (top tier), free with your Flagship purchase`
        + (monthsEnd ? ` — through ${monthsEnd.slice(0, 10)}.` : "."),
      plan_id: null,
    });
    granted.push("premium_months");
  } else {
    already.push("premium_months");
  }

  // ——— Package doors only: the free side plan, banked until chosen.
  if (purchase.product_kind === "flagship_package") {
    if (rowOf(purchase, "free_side_plan") === null) {
      purchase.entitlements.push({
        entitlement_id: nextId(r, "entitlement"),
        kind: "free_side_plan",
        state: "banked",
        state_history: [{ state: "banked", at: iso(now) }],
        detail: "Your free side plan — pick the one that fits at onboarding; it waits for you until you do.",
        plan_id: null,
      });
      granted.push("free_side_plan");
    } else {
      already.push("free_side_plan");
    }
  }

  // ——— The host-unlock row (§13.21). ———
  if (rowOf(purchase, "host_unlock") === null) {
    const activeNow = hostAccessActive(person, now);
    purchase.entitlements.push({
      entitlement_id: nextId(r, "entitlement"),
      kind: "host_unlock",
      state: activeNow ? "active" : "paused",
      state_history: [{ state: activeNow ? "active" : "paused", at: iso(now) }],
      detail: "Side-plan unlocks — live while your Flagship host is active: owned, or open through an active membership.",
      plan_id: null,
    });
    granted.push("host_unlock");
  } else {
    already.push("host_unlock");
  }

  if (granted.length > 0) {
    purchase.events.push({
      event_id: nextId(r, "event"),
      type: "bridge_granted",
      at: iso(now),
      reason: purchase.product_kind === "flagship_package"
        ? "The bridge was granted: 3 months of premium, credit for what you paid toward your first annual premium, and your free side plan, waiting for your pick."
        : "The bridge was granted: 3 months of premium, and credit for what you paid toward your first annual premium.",
      ticket_ref: null,
    });
  }

  // Defensive ordering (S5's webhook makes it unreachable in the
  // real flow): if the first retest was somehow recorded before the
  // grant ran, the window is already open — recompute its close now
  // that the real premium-months end is known, so the floor holds.
  if (purchase.credit_state === "open" && purchase.credit_window_opens_at) {
    const end = premiumMonthsEnd(person, purchase);
    if (end) {
      const computed = ms(purchase.credit_window_opens_at) + C.credit_window_days * DAY_MS;
      const floored = Math.max(computed, ms(end));
      purchase.credit_window_closes_at = iso(floored);
    }
  }

  // S4: the bridge credit's ledger entry — created here, where the
  // grant and a registry are both in hand, and mirrored on every
  // retry (syncBridgeLedgerEntry is create-or-mirror). The entry is
  // the ledger's rendering of this record's credit basis; the
  // record stays the source of truth (ledger.ts).
  syncBridgeLedgerEntry(r, person, purchase, now);

  return {
    purchase_id: purchaseId,
    granted_kinds: granted,
    already_granted_kinds: already,
    premium_months_end: monthsEnd,
    membership_effect: membershipEffect,
  };
}

/**
 * Land the grant's premium months on the membership surface, per
 * §5.4 and D3. Returns the one-line effect for the grant result.
 *   - No membership → §5.4's bridge membership (premium, bridge_free).
 *   - Lapsed / cancelled → reactivates on bridge time (D3), returns
 *     to its former state when the bridge runs out.
 *   - Active or already on bridge time → §5.4's conversion: the next
 *     cycle charges are recorded bridge-covered, in order.
 */
function landPremiumMonths(r: Registry, person: Person, purchase: PurchaseRecord): string {
  const count = C.bridge_premium_months;
  const m = person.membership;
  if (!m) {
    createBridgeMembership(r, person, purchase, count);
    return "created the bridge membership (premium, bridge_free) — 3 cycles covered by the grant";
  }
  if (m.state === "lapsed" || m.state === "cancelled") {
    const prior = m.state;
    reactivateForBridge(m, purchase, prior);
    convertNextCyclesToBridge(m, purchase, count, ms(purchase.purchased_at));
    return `reactivated the ${prior} membership on bridge time — the next ${count} cycles are premium, covered by the grant`;
  }
  const res = convertNextCyclesToBridge(m, purchase, count, ms(purchase.purchased_at));
  return `converted the next ${res.converted.length} cycle charge${res.converted.length === 1 ? "" : "s"} to bridge-covered, in order`
    + (res.queued > 0 ? ` (${res.queued} more queued as coverage for cycles not yet generated)` : "");
}

/** The end of THIS purchase's bridge premium time, read from the
 *  cycle records its grant produced (converted or generated). */
export function premiumMonthsEnd(person: Person, purchase: PurchaseRecord): string | null {
  const m = person.membership;
  if (!m) return null;
  return coveredEndsAt(m, purchase.purchase_id);
}

// ——— The free side plan: the buyer's choice at onboarding ———

/**
 * Record the buyer's free-side-plan choice. The plan must be on the
 * shelf and unowned; the choice moves the entitlement row from
 * `banked` to `granted` with the plan named, and grants the unlock
 * through the same machinery referrals use — so ownership, the
 * guarantee's bundled-grant step-back, and redemption all read one
 * record. A buyer who never chooses keeps the banked row: it is
 * never silently dropped.
 */
export function chooseFreeSidePlan(
  r: Registry, personId: string, purchaseId: string, planId: string, now: number,
): EntitlementRow {
  const person = getPerson(r, personId);
  const purchase = findPurchase(person, purchaseId);
  const row = rowOf(purchase, "free_side_plan");
  if (!row) throw new Error(`purchase ${purchaseId} carries no free side plan — package doors only`);
  if (row.state !== "banked") {
    throw new Error(`the free side plan on ${purchaseId} is already ${row.state} — the choice is made once`);
  }
  const shelfRow = shelfPlanById(planId);
  if (!shelfRow) {
    throw new Error(`plan ${planId} is not on the side-plan shelf`);
  }
  // Fail closed on availability (config.ts's id seam; shelf spec
  // §5.3.4): a blocked or parked plan can never be granted — the
  // refusal happens BEFORE any grant, so the entitlement stays
  // banked and the buyer can choose an available plan instead.
  // (Before the reconciliation slice, the blocked energy-mood plan
  // was choosable here — the seam gap this closes.)
  if (shelfRow.availability !== "available") {
    throw new Error(`plan ${shelfRow.id} is ${shelfRow.availability} — it cannot be chosen; the free side plan stays banked until an available plan is chosen`);
  }
  const catalogId = shelfRow.id;
  if (person.referral.owned_plan_ids.includes(catalogId)) {
    throw new Error(`plan ${catalogId} is already owned — the free side plan is always an unowned one`);
  }
  grantSidePlanUnlock(r, person, purchaseId, catalogId, now);
  row.plan_id = catalogId;
  setRowState(r, row, "granted", now);
  row.detail = "Your free side plan — chosen at onboarding, yours to train with.";
  return row;
}

// ——— The credit window (criterion 11) ———

/**
 * Open the bridge credit window on the buyer's FIRST retest result.
 * Called by the guarantee machinery when it records that result
 * (evaluateGuarantee), and callable directly. Idempotent: only a
 * `pending_retest` basis opens, and only once. The close is the
 * config length from the opening (90 days, D2), floored at the end
 * of the buyer's free premium months — it may never precede them.
 * The event id is deterministic: this event happens once per
 * purchase, and the guarantee path carries no registry to mint from.
 */
export function openCreditWindowAtFirstRetest(
  person: Person, purchase: PurchaseRecord, retestSubmittedAt: string,
  cfg: typeof C = C,
): boolean {
  if (purchase.credit_state !== "pending_retest" || purchase.credit_basis === null) return false;
  const opens = ms(retestSubmittedAt);
  const computed = opens + cfg.credit_window_days * DAY_MS;
  const floor = premiumMonthsEnd(person, purchase)
    ?? iso(ms(purchase.purchased_at) + cfg.bridge_premium_months * cfg.membership_cycle_days * DAY_MS);
  purchase.credit_window_opens_at = retestSubmittedAt;
  purchase.credit_window_closes_at = iso(Math.max(computed, ms(floor)));
  purchase.credit_state = "open";
  purchase.events.push({
    event_id: `event-credit-window-${purchase.purchase_id}`,
    type: "credit_window_opened",
    at: retestSubmittedAt,
    reason: `Your first retest is in — the credit from this purchase (${`$${purchase.credit_basis}`}) is open toward your first annual premium until ${purchase.credit_window_closes_at.slice(0, 10)}.`,
    ticket_ref: null,
  });
  // S4: the ledger entry follows the window (mirror only — this
  // path holds no registry to mint an entry with, and the grant
  // step already created it).
  mirrorBridgeLedgerEntry(person, purchase);
  return true;
}

/**
 * Close every open bridge credit window whose closing time has
 * passed (S6 — S4's open item 5: the transition the statement's
 * "Window closed" rendering always assumed). The window's credit
 * expires UNUSED: the record's state moves to `expired`, the event
 * is appended to the record, and the ledger entry mirrors it — the
 * statement then prints the expiry from the ledger like every other
 * bridge fact. Redeemed and still-open windows are untouched. This
 * is the transition only; the SCHEDULE that calls it is the failure
 * sweep (failures.ts) today and S8's close machinery tomorrow.
 * Returns the records that expired.
 */
export function expireCreditWindows(r: Registry, now: number): PurchaseRecord[] {
  const expired: PurchaseRecord[] = [];
  for (const person of Object.values(r.persons)) {
    for (const purchase of person.purchases) {
      if (purchase.credit_state !== "open" || !purchase.credit_window_closes_at) continue;
      if (ms(purchase.credit_window_closes_at) > now) continue;
      purchase.credit_state = "expired";
      purchase.events.push({
        event_id: nextId(r, "event"),
        type: "credit_window_expired",
        at: iso(now),
        reason: `The window for using this purchase's $${purchase.credit_basis} credit toward your first annual premium closed on ${purchase.credit_window_closes_at.slice(0, 10)} — the credit wasn't used.`,
        ticket_ref: null,
      });
      mirrorBridgeLedgerEntry(person, purchase);
      expired.push(purchase);
    }
  }
  return expired;
}

/**
 * Spend the bridge credit toward the buyer's first annual premium.
 * The redemption is recorded against the annual purchase it paid
 * toward (§5.2); S4's ledger entry mirrors it below, so the
 * statement renders the redemption from the ledger. Only an open
 * window redeems.
 *
 * DP-6 (credit-consumption spec A.2 — DECIDED 2026-12-23, Gavin's
 * tap, Decision 10, ruled as implemented): when the annual premium costs LESS than the standing
 * credit, only what the purchase needs is redeemed and the excess
 * STAYS bridge credit in its window state — it never converts to
 * general credit. The caller passes the annual purchase's amount;
 * omitted, the redemption takes the whole standing credit, as it
 * always has. The redeemed total accumulates on the record
 * (credit_redeemed_amount); the basis itself never moves.
 */
export function redeemBridgeCredit(
  r: Registry, personId: string, purchaseId: string, annualPurchaseId: string, now: number,
  annualAmount?: number,
): PurchaseRecord {
  const person = getPerson(r, personId);
  const purchase = findPurchase(person, purchaseId);
  if (purchase.credit_state !== "open") {
    throw new Error(`bridge credit on ${purchaseId} is ${purchase.credit_state ?? "absent"} — only an open window redeems`);
  }
  const basis = purchase.credit_basis ?? 0;
  const standing = basis - (purchase.credit_redeemed_amount ?? 0);
  const spend = annualAmount === undefined ? standing : Math.min(standing, annualAmount);
  if (spend <= 0) {
    throw new Error(`bridge credit on ${purchaseId} has nothing standing to redeem toward purchase ${annualPurchaseId}`);
  }
  purchase.credit_redeemed_amount = (purchase.credit_redeemed_amount ?? 0) + spend;
  const remaining = basis - purchase.credit_redeemed_amount;
  if (remaining <= 0) {
    purchase.credit_state = "redeemed";
    purchase.events.push({
      event_id: nextId(r, "event"),
      type: "credit_redeemed",
      at: iso(now),
      reason: `Your $${basis} bridge credit went toward your first annual premium (purchase ${annualPurchaseId}).`,
      ticket_ref: null,
    });
  } else {
    purchase.events.push({
      event_id: nextId(r, "event"),
      type: "credit_redeemed",
      at: iso(now),
      reason: `$${spend} of your bridge credit went toward your first annual premium (purchase ${annualPurchaseId}). The other $${remaining} stays as bridge credit, open until ${purchase.credit_window_closes_at?.slice(0, 10) ?? "its closing date"}.`,
      ticket_ref: null,
    });
  }
  mirrorBridgeLedgerEntry(person, purchase);
  return purchase;
}

/**
 * S7 — bridge credit after a FULL REFUND (S4 open item 4, carried
 * into S7 because this slice builds the refund paths). The spec
 * does not rule on it directly; the reading implemented here is the
 * one that cannot create a double recovery:
 *
 *   A purchase refunded in full — a settled guarantee claim, a lost
 *   chargeback, a desk full refund — has already returned the
 *   buyer's money in cash. The bridge credit's basis IS that money
 *   (credit basis = amount actually paid). If the credit stayed
 *   spendable, the buyer would hold the refund AND the credit: the
 *   same dollars twice. So the UNSPENT credit ends with the refund:
 *   state `voided`, an event on the record, and the ledger entry
 *   mirrored to match — it cannot be redeemed, and the statement
 *   stops counting it as standing credit.
 *
 *   The boundaries of the reading, stated plainly:
 *   - A REDEEMED credit is never clawed back (the D6 no-clawback
 *     line): if the credit already went toward an annual premium,
 *     that annual purchase stands; nothing here unwinds it.
 *   - An EXPIRED window has nothing spendable left to void.
 *   - A `pending_retest` basis with no ledger entry has nothing
 *     spendable in existence yet (the entry is born at the grant
 *     step), so there is nothing to void — the grant step itself
 *     refuses a refunded purchase. An OPEN window is voided whether
 *     or not its entry is at hand, because redeemBridgeCredit reads
 *     the record's state.
 *   - NO customer-facing promise is made about any of this beyond
 *     the factual statement line: the purchase was refunded in
 *     full, so its credit ended. This choice is recorded here and
 *     in the S7 report as a named open item for a later ruling.
 *
 * Called from every full-refund path: the guarantee claim
 * (guarantee.ts), the desk refund seam (resolver.ts refundPurchase),
 * and the chargeback reversal (refunds.ts).
 */
export function voidBridgeCreditForRefundedPurchase(
  person: Person, purchase: PurchaseRecord, now: number,
): boolean {
  if (purchase.credit_basis === null) return false;
  if (purchase.credit_state === "redeemed" || purchase.credit_state === "expired"
    || purchase.credit_state === "voided" || purchase.credit_state === null) {
    return false;
  }
  // pending_retest: void only where a spendable rendering exists
  // (the ledger entry the grant step created). open: always void —
  // the record's state alone makes it redeemable.
  if (purchase.credit_state === "pending_retest" && bridgeEntryFor(person, purchase.purchase_id) === null) {
    return false;
  }
  purchase.credit_state = "voided";
  purchase.events.push({
    event_id: `event-bridge-voided-${purchase.purchase_id}`,
    type: "bridge_credit_voided",
    at: iso(now),
    reason: `This purchase was refunded in full, so the $${purchase.credit_basis} bridge credit that came with it ended unused — the money itself went back instead.`,
    ticket_ref: null,
  });
  mirrorBridgeLedgerEntry(person, purchase);
  return true;
}

// ——— Host unlocks (§13.21) and ownership end ———

/** Host access: the program is OWNED (a live flagship purchase), or
 *  open through an active membership (§13.21 as resolved). */
export function hostAccessActive(person: Person, now: number): boolean {
  const owns = person.purchases.some(
    (x) => isFlagshipKind(x.product_kind) && x.refunded_at === null && x.ownership_ended_at === null,
  );
  if (owns) return true;
  return person.membership ? membershipActiveAt(person.membership, now) : false;
}

/**
 * Re-derive every host-unlock row's state from the person's current
 * facts: ownership ended (refund / settled guarantee) → `revoked`;
 * host active → `active`; host inactive (membership lapsed, nothing
 * owned) → `paused`, never revoked. Lapse pauses swaps only — the
 * owned side plan itself trains standalone forever (skeleton §13.21).
 */
export function syncHostUnlocks(r: Registry, person: Person, now: number): void {
  for (const purchase of person.purchases) {
    const row = rowOf(purchase, "host_unlock");
    if (!row || row.state === "revoked") continue;
    const ended = purchase.refunded_at !== null || purchase.ownership_ended_at !== null;
    const desired = ended ? "revoked" : hostAccessActive(person, now) ? "active" : "paused";
    setRowState(r, row, desired, now);
  }
}

/**
 * The guarantee's closing effects, applied to this purchase's
 * entitlement rows (§5.2): ownership has ended, so the host-unlock
 * row ends, and the free side plan ends with the purchase — banked
 * or granted unredeemed, and revoked even if already redeemed (the
 * claim stays payable either way). The premium-months row stands:
 * membership is untouched by a guarantee claim. Called by
 * claimGuarantee (guarantee.ts) alongside its referral-grant
 * step-back, which reads the SidePlanGrant record of the same plan.
 */
export function applyOwnershipEndToEntitlements(person: Person, purchase: PurchaseRecord, now: number): void {
  for (const row of purchase.entitlements) {
    if (row.kind === "host_unlock" || row.kind === "free_side_plan") {
      if (row.state !== "revoked") {
        row.state = "revoked";
        row.state_history.push({ state: "revoked", at: iso(now) });
      }
    }
  }
  void person;
}
