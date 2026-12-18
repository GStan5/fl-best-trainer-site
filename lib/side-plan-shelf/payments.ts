// The §5.3 money interface: the shelf judges, the purchase system pays.
// The shelf emits events; this module is the ONLY place shelf code touches
// the purchase system, and it touches it by consuming its exported ledger
// functions — no purchase-system file is modified by this build.
//
// SEAM GAPS FOUND (reported, not worked around silently):
//  1. The purchase ledger's CreditType union and CREDIT_TYPE_CONFIG carry
//     no "side_plan_guarantee" or "side_plan_promo" type. The completion
//     credit has a native path (issueSidePlanCompletionCredit); the
//     guarantee and promo credits are issued through the ledger's general
//     door (issueCredit) with an extended type-config map supplied by the
//     caller — a parameter issueCredit already accepts. The entry types
//     are the shelf spec's names (§5.3.3/§5.6.4). Until the purchase
//     system adds the two type rows to its own config, its account
//     statement renderer (which reads the default config) cannot label
//     these two entry types — the owed fix is two rows in the purchase
//     Profile config plus the union members, purchase-system work.
//  2. CreditEntry carries no spend-restriction field. The promo credit's
//     restriction (spendable only toward a second side plan, §5.6.4) is
//     therefore enforced by this module's spend guard
//     (assertCreditSpendable) — the shelf-side rule the ledger's surface
//     restriction will replace when the field exists.
//  3. The monthly close (purchase-system close.ts) derives its cross-
//     check flags from its own flagship guarantee book; its input has no
//     shelf-claim channel. monthlyCloseFlags() below assembles the same
//     CloseCrossCheckFlag shape from shelf claim events so the close's
//     shelf section is a merge away, and criterion 19's evidence is the
//     flag on the event plus this assembled list.

import { membershipTier } from "../purchase-system/config";
import { creditBySource, issueCredit, issueSidePlanCompletionCredit } from "../purchase-system/ledger";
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

// The shelf's two ledger types, with their statement labels and the
// standing never-expires rule (§5.3.3: credit rolls forward, never
// expires; §5.6.4 promo credit carries no expiry in any source).
export const SHELF_CREDIT_TYPES = {
  side_plan_guarantee: { label: "Side-plan guarantee credit", expires_days: null },
  side_plan_promo: { label: "Side-plan promo credit — toward another side plan", expires_days: null },
} as const;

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
        type: "side_plan_guarantee" as CreditEntry["type"],
        amount: event.amount_basis,
        reason: `Your guarantee on ${event.plan_id}: you finished, retested, and nothing improved — the $${event.amount_basis} you paid is back as credit.`,
        source_ref: `shelf-guarantee:${event.instance_id}`,
      },
      Date.parse(event.at),
      // The ledger's general door accepts the caller's type config; the
      // shelf supplies its two rows over the purchase defaults (gap 1).
      { ...creditTypeConfigOf(this.registry), ...SHELF_CREDIT_TYPES } as never,
    );
    return { issued: true, entry, suppressed_reason: null };
  }

  promoCredit(event: ShelfEvent): CreditOutcome {
    if (event.amount_basis <= 0) return { ...NO_CREDIT, suppressed_reason: "$0 purchase — no credit entry" };
    const person = personOf(this.registry, event.person_id);
    const entry = issueCredit(
      this.registry, person,
      {
        type: "side_plan_promo" as CreditEntry["type"],
        amount: event.amount_basis,
        reason: `You finished ${event.plan_id} inside the promo window — the $${event.amount_basis} you paid is back as credit toward another side plan.`,
        source_ref: `shelf-promo:${event.instance_id}`,
      },
      Date.parse(event.at),
      { ...creditTypeConfigOf(this.registry), ...SHELF_CREDIT_TYPES } as never,
    );
    return { issued: true, entry, suppressed_reason: null };
  }
}

// The purchase config's type map lives behind its ledger module; the
// adapter reads the live map through the registry-free export the ledger
// itself defaults to.
import { CREDIT_TYPE_CONFIG } from "../purchase-system/config";
function creditTypeConfigOf(_r: Registry): typeof CREDIT_TYPE_CONFIG {
  return CREDIT_TYPE_CONFIG;
}

/** The promo restriction (§5.6.4, seam gap 2): a promo credit spends
 *  toward side plans only. Any other surface is refused. Other credit
 *  types carry no shelf restriction. */
export function assertCreditSpendable(entry: CreditEntry, surface: "side_plan" | "membership" | "flagship"): void {
  if ((entry.type as string) === "side_plan_promo" && surface !== "side_plan") {
    throw new Error(`promo credit ${entry.credit_id} is spendable only toward a second side plan, not ${surface}`);
  }
}

/** Whether a completion credit already returned this purchase's price —
 *  the read the no-double-recovery rule rests on (§5.3.3). */
export function completionCreditPaidFor(r: Registry, personId: string, sourcePurchaseRef: string): boolean {
  const person = r.persons[personId];
  if (!person) return false;
  return creditBySource(person, "completion", sourcePurchaseRef) !== null;
}

/** Criterion 19's close surface: shelf claim events carrying the §13.11
 *  cross-check flag, in the purchase close's own flag shape. The flag
 *  never blocks, delays, or denies a claim — it is review evidence. */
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
