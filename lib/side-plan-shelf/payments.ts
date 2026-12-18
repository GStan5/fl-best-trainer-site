// The §5.3 money interface: the shelf judges, the purchase system pays.
// The shelf emits events; this module is the ONLY place shelf code touches
// the purchase system, and it touches it by consuming its exported ledger
// functions — no purchase-system file is modified by this build.
//
// SEAM GAPS — ALL THREE CLOSED by the reconciliation slice (2026-12-18):
//  1. The ledger's CreditType union and CREDIT_TYPE_CONFIG now carry
//     native "side_plan_guarantee" and "side_plan_promo" rows, so the
//     guarantee and promo credits issue through the ledger's general
//     door with its DEFAULT config — no caller-supplied type map, no
//     casts — and the purchase account statement labels both types.
//  2. CreditEntry carries restricted_to, set at issuance from the
//     type's config row (the promo type's row carries "side_plans").
//     The spend rule is the LEDGER's guard (ledger.ts
//     assertCreditSpendable); this module's assertCreditSpendable is
//     a thin delegation kept for shelf callers — one rule, one home.
//  3. The monthly close accepts shelf cross-check flags as an INPUT
//     (MonthlyCloseInput.shelf_cross_check_flags) and merges them
//     into its listing; monthlyCloseFlags() below assembles them from
//     shelf claim events in the close's own CloseCrossCheckFlag
//     shape, and the caller hands them over — the close never imports
//     shelf internals.

import { membershipTier } from "../purchase-system/config";
import {
  assertCreditSpendable as ledgerAssertCreditSpendable,
  creditBySource, issueCredit, issueSidePlanCompletionCredit,
  type CreditSpendSurface,
} from "../purchase-system/ledger";
import type { CreditEntry, Person, Registry } from "../purchase-system/types";
import { SHELF_CONFIG, type ShelfConfig } from "./config";
import type { ShelfEvent } from "./types";

export interface CreditOutcome {
  issued: boolean;
  entry: CreditEntry | null;
  suppressed_reason: string | null;
}

export interface ShelfPayments {
  /** §5.3.2: price actually paid back as membership credit on finish —
   *  premium finishers only; a $0 purchase earns no entry. */
  completionCredit(event: ShelfEvent, ctx: { premium_at_finish: boolean }): CreditOutcome;
  /** §5.3.3: the guarantee credit on a member's claim, with the
   *  no-double-recovery default applied at this interface. */
  guaranteeCredit(event: ShelfEvent): CreditOutcome;
  /** §5.6.4: the promo credit — price paid, restricted to side-plan
   *  purchases (see seam gap 2). */
  promoCredit(event: ShelfEvent): CreditOutcome;
}

const NO_CREDIT: CreditOutcome = { issued: false, entry: null, suppressed_reason: null };

function personOf(r: Registry, personId: string): Person {
  const person = r.persons[personId];
  if (!person) throw new Error(`shelf payments: unknown person ${personId}`);
  return person;
}

/** The purchase-system adapter: events land on the real ledger. */
export class PurchaseShelfPayments implements ShelfPayments {
  constructor(
    private readonly registry: Registry,
    private readonly config: ShelfConfig = SHELF_CONFIG,
  ) {}

  completionCredit(event: ShelfEvent, ctx: { premium_at_finish: boolean }): CreditOutcome {
    if (!ctx.premium_at_finish) return { ...NO_CREDIT, suppressed_reason: "not a premium finisher" };
    if (event.amount_basis <= 0) return { ...NO_CREDIT, suppressed_reason: "$0 purchase — no credit entry (the Written Fix still earns)" };
    const entry = issueSidePlanCompletionCredit(
      this.registry, event.person_id,
      { source_ref: event.source_purchase_ref, plan_name: event.plan_id, amount_paid: event.amount_basis },
      Date.parse(event.at),
    );
    return { issued: true, entry, suppressed_reason: null };
  }

  guaranteeCredit(event: ShelfEvent): CreditOutcome {
    if (event.amount_basis <= 0) return { ...NO_CREDIT, suppressed_reason: "$0 purchase — no credit entry; the claim still closes the guarantee state" };
    const person = personOf(this.registry, event.person_id);
    if (this.config.side_plan_no_double_recovery) {
      const completion = creditBySource(person, "completion", event.source_purchase_ref);
      if (completion) {
        return { ...NO_CREDIT, suppressed_reason: "price already returned by the completion credit on this purchase (no double recovery)" };
      }
    }
    const entry = issueCredit(
      this.registry, person,
      {
        type: "side_plan_guarantee",
        amount: event.amount_basis,
        reason: `Your guarantee on ${event.plan_id}: you finished, retested, and nothing improved — the $${event.amount_basis} you paid is back as credit.`,
        source_ref: `shelf-guarantee:${event.instance_id}`,
      },
      Date.parse(event.at),
    );
    return { issued: true, entry, suppressed_reason: null };
  }

  promoCredit(event: ShelfEvent): CreditOutcome {
    if (event.amount_basis <= 0) return { ...NO_CREDIT, suppressed_reason: "$0 purchase — no credit entry" };
    const person = personOf(this.registry, event.person_id);
    const entry = issueCredit(
      this.registry, person,
      {
        type: "side_plan_promo",
        amount: event.amount_basis,
        reason: `You finished ${event.plan_id} inside the promo window — the $${event.amount_basis} you paid is back as credit toward another side plan.`,
        source_ref: `shelf-promo:${event.instance_id}`,
      },
      Date.parse(event.at),
    );
    return { issued: true, entry, suppressed_reason: null };
  }
}

/** The promo restriction (§5.6.4): a promo credit spends toward side
 *  plans only; any other surface is refused. The rule itself is the
 *  LEDGER's now (reconciliation slice): the restriction rides on the
 *  entry as data (restricted_to, from the type's config row) and the
 *  ledger's guard enforces it. This shelf-side function is kept as a
 *  thin delegation so shelf callers keep one import — it derives
 *  nothing from the entry's type and holds no second copy of the
 *  rule. */
export function assertCreditSpendable(entry: CreditEntry, surface: CreditSpendSurface): void {
  ledgerAssertCreditSpendable(entry, surface);
}

/** Whether a completion credit already returned this purchase's price —
 *  the read the no-double-recovery rule rests on (§5.3.3). */
export function completionCreditPaidFor(r: Registry, personId: string, sourcePurchaseRef: string): boolean {
  const person = r.persons[personId];
  if (!person) return false;
  return creditBySource(person, "completion", sourcePurchaseRef) !== null;
}

/** Criterion 19's close surface: shelf claim events carrying the §13.11
 *  cross-check flag, in the purchase close's own CloseCrossCheckFlag
 *  shape. The caller passes this list to the close as
 *  MonthlyCloseInput.shelf_cross_check_flags and the close merges it
 *  into its listing (reconciliation slice — the close takes flags as
 *  an input and never imports shelf internals). The flag never
 *  blocks, delays, or denies a claim — it is review evidence. */
export function monthlyCloseFlags(events: ShelfEvent[]): { purchase_id: string; claim_id: string; note: string }[] {
  return events
    .filter((e) => e.type === "guarantee_claimed" && e.evidence["cross_check_flag"] === true)
    .map((e) => ({
      purchase_id: e.source_purchase_ref,
      claim_id: e.event_id,
      note: "Side-plan claim paid in full; training logs progressed while the retest was flat — monthly review only, never a block.",
    }));
}

// ——— Ownership read model (§5.3.4, §5.6.5) ———

export interface OwnershipSource {
  /** Person ids that own the plan today, from the authority record. */
  ownersOf(planId: string): string[];
  ownedPlanIds(personId: string): string[];
}

/** Ownership lives in the purchase system: the referral state's
 *  owned_plan_ids is the one record the bridge, the guarantee step-back,
 *  and redemption all read (bridge.ts chooseFreeSidePlan). A revoked
 *  grant removes the plan from that list, so a revoked holder is simply
 *  not an owner here — the exclusion is the record's own behaviour. */
export class PurchaseOwnershipSource implements OwnershipSource {
  constructor(private readonly registry: Registry) {}
  ownersOf(planId: string): string[] {
    return Object.values(this.registry.persons)
      .filter((p) => p.referral.owned_plan_ids.includes(planId))
      .map((p) => p.person_id);
  }
  ownedPlanIds(personId: string): string[] {
    return this.registry.persons[personId]?.referral.owned_plan_ids ?? [];
  }
}

/** Premium status at a moment (§5.3.2's default: status at finish),
 *  read from the purchase membership record: a premium-flagged tier in
 *  an active or bridge-covered state. (Bridge-free time IS premium time
 *  — D3 in the purchase build.) */
export function premiumAtFinish(r: Registry, personId: string): boolean {
  const m = r.persons[personId]?.membership;
  if (!m) return false;
  if (m.state !== "active" && m.state !== "bridge_free") return false;
  return membershipTier(m.tier).premium;
}
