// Phase 2 — the Flagship cash-guarantee machinery (ADOPTED 2026-12-10,
// guarantee review §8). Flagship only, first retest only: baseline + the
// first block fully completed + the Day-42 retest submitted + NOTHING
// improved → a full CASH refund of the amount actually paid for the version
// held, one tap, within 30 days of the retest RESULT.
//
// Completion and verdict are NOT reimplemented here: session classification
// comes from the workout engine (classifySession / sessionSatisfied) and
// the improvement verdict from the engine's retestVerdict — the same
// functions the workout page uses, so the claim can never disagree with
// the training record it reads.

import { CREDIT_CONSUMPTION, PURCHASE_CONFIG as C, type CreditConsumptionConfig } from "./config";
import { getPerson, iso, ms, nextId } from "./spine";
import { onPurchaseRefunded } from "./referral";
import { restoreSpentCredit } from "./ledger";
import {
  applyOwnershipEndToEntitlements, openCreditWindowAtFirstRetest,
  voidBridgeCreditForRefundedPurchase,
} from "./bridge";
import type { CreditType, GuaranteeClaim, GuaranteeStatus, Person, PurchaseRecord, Registry } from "./types";
import {
  classifySession, retestVerdict, sessionSatisfied,
} from "../workout-skeleton/engine";
import type { TestVariable } from "../workout-skeleton/types";

// What the training record shows, in the engine's own raw inputs: per-set
// counts per session (the page logs sets; the engine classifies), and the
// baseline/retest numbers with their variable definitions.
export interface SessionEvidence {
  prescribedSets: number;
  loggedSets: number;
  boundaryStop: boolean; // stopped early on the safety boundary (sharp pain)
}

export interface TrainingEvidence {
  baselineRecorded: boolean;
  blockSessions: SessionEvidence[]; // the first 4-week block, in order
  retest: {
    submittedAt: string; // ISO — the claim clock runs from the RESULT
    // FIRST retest only (§8): the guarantee keys to the first retest
    // WHENEVER it is taken — a late first retest still opens the claim
    // clock from its result — but a later retest never creates a claim.
    isFirstRetest: boolean;
    variables: Pick<TestVariable, "direction" | "floor">[];
    baseline: number[];
    retest: number[];
  } | null;
}

export interface GuaranteeBook {
  claims: Record<string, GuaranteeClaim>; // by purchase_id
}

export const createGuaranteeBook = (): GuaranteeBook => ({ claims: {} });

/** Sessions in the block that count, by the engine's own rule (§6.4):
 *  complete, or boundary-stopped after logging something. */
export function satisfiedSessions(ev: TrainingEvidence): number {
  return ev.blockSessions.filter((s) =>
    sessionSatisfied(classifySession(s.prescribedSets, s.loggedSets, s.boundaryStop), s.boundaryStop),
  ).length;
}

export function hoopMet(ev: TrainingEvidence): boolean {
  return ev.baselineRecorded && satisfiedSessions(ev) >= C.guarantee_block_sessions;
}

function findPurchase(person: Person, purchaseId: string) {
  const buy = person.purchases.find((x) => x.purchase_id === purchaseId);
  if (!buy) throw new Error(`unknown purchase ${purchaseId}`);
  return buy;
}

/** Derive the claim state for one purchase from its record + evidence. */
export function evaluateGuarantee(
  book: GuaranteeBook, person: Person, purchaseId: string, ev: TrainingEvidence, now: number,
): GuaranteeClaim {
  const buy = findPurchase(person, purchaseId);
  const existing = book.claims[purchaseId];
  if (existing && (existing.status === "claimed" || existing.status === "settled")) return existing;

  let status: GuaranteeStatus;
  let opens: string | null = null;
  let closes: string | null = null;

  if (buy.refunded_at !== null || buy.ownership_ended_at !== null) {
    status = "no_purchase";
  } else if (!hoopMet(ev)) {
    status = "in_block";
  } else if (!ev.retest) {
    status = "awaiting_retest";
  } else if (!ev.retest.isFirstRetest) {
    // First retest ONLY (§8): this purchase's first retest already
    // happened (or this evidence describes a later one). Later retests
    // belong to the membership guarantee — they never open this claim,
    // however flat the numbers are.
    status = "not_first_retest";
  } else {
    const verdict = retestVerdict(
      ev.retest.variables.map((v) => ({ direction: v.direction, floor: v.floor })),
      ev.retest.baseline, ev.retest.retest,
    );
    if (!verdict.guaranteePays) {
      status = "progress_made"; // any one variable improving = progress = no claim
    } else {
      opens = ev.retest.submittedAt;
      closes = iso(ms(ev.retest.submittedAt) + C.guarantee_claim_days * 24 * 3600_000);
      status = now <= ms(closes) ? "eligible" : "claim_window_lapsed";
    }
  }

  const claim: GuaranteeClaim = existing ?? {
    claim_id: `claim-${purchaseId}`,
    purchase_id: purchaseId,
    status,
    refund_amount: null,
    claim_opens_at: null,
    claim_closes_at: null,
    claimed_at: null,
    settled_at: null,
    effects: [],
    payout_status: null,
    payout_rail: null,
    payout_ref: null,
    payout_at: null,
    payout_note: null,
    payout_split: null,
  };
  claim.status = status;
  claim.claim_opens_at = opens;
  claim.claim_closes_at = closes;
  book.claims[purchaseId] = claim;
  // S1: the guarantee state lives ON the purchase record (spec §5.2),
  // formally linked to this claim by id — the record mirrors the
  // claim's status whenever the guarantee machinery writes it.
  buy.guarantee_state = status;
  buy.guarantee_claim_id = claim.claim_id;
  // S3: the FIRST retest result is also the bridge credit's trigger —
  // the window opens on its recording, whatever the verdict (the
  // credit is the buyer's bridge, not a guarantee outcome). Only the
  // first retest opens it; the bridge step itself enforces that.
  if (ev.retest?.isFirstRetest) {
    openCreditWindowAtFirstRetest(person, buy, ev.retest.submittedAt);
  }
  return claim;
}

// ——— The DP-5 split (credit-consumption spec A.6.2) ———
// The guarantee promises full cash of the amount actually paid,
// and §5.3 says credit is never cash. On a purchase paid PARTLY in
// credit the two sentences cannot both be read literally; DP-5's
// ruled default (DECIDED 2026-12-23, Gavin's tap — Decision 10,
// ruled as implemented) honours
// each where it applies: CASH for the provider-paid portion,
// CREDIT restored as credit (like-for-like) for the credit-paid
// portion — with the split printed on the claim screen BEFORE the
// buyer confirms, so nothing about it is silent (D4's real
// requirement). A purchase no credit touched splits trivially:
// all cash, exactly as the guarantee has always run.

export interface GuaranteePayoutSplit {
  cash_amount: number; // the provider-paid portion — the claim's cash leg
  credit_restored_amount: number; // the credit-paid portion, restored as credit at the claim
  credit_lines: { credit_id: string; type: CreditType; amount: number }[];
  lines: string[]; // the claim-screen lines (DRAFT copy, from config) — empty when no credit was involved
}

export function guaranteePayoutSplit(
  purchase: PurchaseRecord, cfg: CreditConsumptionConfig = CREDIT_CONSUMPTION,
): GuaranteePayoutSplit {
  const composition = purchase.payment_composition;
  if (!composition || composition.credit_lines.length === 0) {
    return { cash_amount: purchase.amount_paid, credit_restored_amount: 0, credit_lines: [], lines: [] };
  }
  const creditLines = composition.credit_lines.map((l) => ({
    credit_id: l.credit_id, type: l.type, amount: l.amount,
  }));
  const creditTotal = creditLines.reduce((sum, l) => sum + l.amount, 0);
  const detail = creditLines
    .map((l) => `$${l.amount} ${cfg.copy.composition_labels[l.type] ?? l.type}`)
    .join(", ");
  return {
    cash_amount: composition.provider_amount,
    credit_restored_amount: creditTotal,
    credit_lines: creditLines,
    lines: [
      cfg.copy.guarantee_split_cash_line.replace("{amount}", String(composition.provider_amount)),
      cfg.copy.guarantee_split_credit_line.replace("{amount}", String(creditTotal)),
      `That credit is: ${detail}.`,
    ],
  };
}

/**
 * The claim screen, before the tap: the evaluated claim plus the
 * DP-5 split lines the buyer reads before confirming. Evaluating
 * is the guarantee machinery's own read (it records the claim's
 * state); claiming stays claimGuarantee's act, on the buyer's
 * confirmation.
 */
export function guaranteeClaimPreview(
  book: GuaranteeBook, person: Person, purchaseId: string, ev: TrainingEvidence, now: number,
): { claim: GuaranteeClaim; split: GuaranteePayoutSplit } {
  const claim = evaluateGuarantee(book, person, purchaseId, ev, now);
  const buy = findPurchase(person, purchaseId);
  return { claim, split: guaranteePayoutSplit(buy) };
}

/**
 * The one tap. Only from `eligible`. Settles the CLAIM immediately:
 * full cash refund of the amount paid for the version held — never
 * more than paid, the $147 block credit never double-counted because
 * the basis is the purchase record itself. The PAYOUT is a distinct
 * step (S7, spec §6.5): the claim leaves it `pending`, and the
 * refund rail (refunds.ts executeGuaranteePayout) runs it through
 * the provider against the original transaction — or pays D4's
 * cash fallback when the provider cannot — storing the reference
 * on the claim. Claiming RETURNS the purchase: Flagship ownership
 * and unredeemed bundled grants end; an already-redeemed free side
 * plan is revoked with the purchase and the claim stays payable;
 * the member's logs and numbers stay theirs; membership is
 * untouched (no membership state is modified here).
 */
export function claimGuarantee(
  r: Registry, book: GuaranteeBook, personId: string, purchaseId: string,
  ev: TrainingEvidence, now: number,
): GuaranteeClaim {
  const person = getPerson(r, personId);
  const claim = evaluateGuarantee(book, person, purchaseId, ev, now);
  if (claim.status !== "eligible") {
    throw new Error(`guarantee claim is not available from state "${claim.status}"`);
  }
  const buy = findPurchase(person, purchaseId);
  const effects: string[] = [];
  // DP-5: the split was printed on the claim screen before this
  // tap (guaranteeClaimPreview). The cash leg is the provider-paid
  // portion; the credit portion restores below, at the claim.
  const split = guaranteePayoutSplit(buy);
  const isSplit = buy.payment_composition !== null && split.credit_restored_amount > 0;

  buy.ownership_ended_at = iso(now);
  buy.fulfilment_state = "refunded";
  buy.events.push(
    {
      event_id: nextId(r, "event"), type: "guarantee_claimed", at: iso(now),
      reason: "The first-retest cash guarantee was claimed — nothing improved on the retest.",
      ticket_ref: null,
    },
    {
      event_id: nextId(r, "event"), type: "ownership_ended", at: iso(now),
      reason: "Flagship ownership ended — the purchase is returned under the guarantee.",
      ticket_ref: null,
    },
    {
      event_id: nextId(r, "event"), type: "refunded", at: iso(now),
      reason: isSplit
        ? `The guarantee settled this purchase: $${split.cash_amount} comes back as cash, and the $${split.credit_restored_amount} paid with credit is restored as credit.`
        : "Full cash refund of the amount actually paid, under the guarantee.",
      ticket_ref: null,
    },
  );
  effects.push("Flagship ownership ended — the purchase is returned.");

  if (isSplit) {
    // The credit portion returns NOW, at the claim, like-for-like
    // (the same types and restrictions the buyer paid with) — it
    // is never converted to cash (A.6.2), and the cash leg below
    // never pays it a second time.
    const restored = restoreSpentCredit(r, person, buy, { tag: "guarantee-restore", include_card_portion: false }, now);
    claim.payout_split = {
      cash_amount: split.cash_amount,
      credit_restored_amount: restored.credit_restored,
      credit_lines: split.credit_lines,
    };
    effects.push(`The $${restored.credit_restored} you paid with credit is back on your account as credit — the same kinds you paid with.`);
  }

  // A settled guarantee claim IS a full cash refund of this purchase, so
  // the referral machinery steps back exactly as it does for any full
  // refund (G97): if this purchase counted for a referrer and the reward
  // is unused, the counter steps back and the unused unlock + vested
  // thank-yous are revoked. A delivered reward is never clawed back.
  buy.refunded_at = iso(now);
  const stepBack = onPurchaseRefunded(r, person, buy, now);
  if (stepBack.steppedBack) {
    effects.push("This purchase had counted for the member who referred you — their unused referral reward steps back with the refund.");
  }

  // The purchase's entitlement rows end with ownership (S3, spec
  // §5.2): the host-unlock row, and the free side plan — banked,
  // granted, or already redeemed. The premium-months row stands:
  // membership is untouched by the claim.
  applyOwnershipEndToEntitlements(person, buy, now);

  // S7 (S4 open item 4): a settled guarantee claim is a full cash
  // refund, so the purchase's UNSPENT bridge credit ends with it —
  // the buyer cannot hold the cash AND spend the credit the same
  // money created. A redeemed credit is never clawed back. See
  // bridge.ts, voidBridgeCreditForRefundedPurchase, for the full
  // reasoning and its boundaries.
  if (voidBridgeCreditForRefundedPurchase(person, buy, now)) {
    effects.push("The bridge credit from this purchase ended with the refund — the money itself went back to you instead.");
  }

  // Bundled grants ride on the purchase (grants whose source is THIS
  // purchase: the package's free-side-plan choice). Unredeemed ones end;
  // a redeemed one is revoked with the purchase; the claim stays payable.
  for (const g of person.referral.grants) {
    if (g.source_purchase_id !== purchaseId) continue;
    if (g.status === "granted") {
      g.status = "revoked";
      effects.push(`Unredeemed bundled side plan (${g.plan_id ?? "banked"}) ended with the purchase.`);
    } else if (g.status === "redeemed") {
      g.status = "revoked";
      if (g.plan_id && person.referral.owned_plan_ids.includes(g.plan_id)) {
        person.referral.owned_plan_ids = person.referral.owned_plan_ids.filter((x) => x !== g.plan_id);
      }
      effects.push(`The free side plan from this purchase (${g.plan_id ?? ""}) is revoked with the purchase; the claim stays payable.`);
    }
  }
  effects.push("Your logs and numbers stay yours.");
  effects.push("Membership, if any, is untouched.");

  claim.status = "settled";
  // The claim's cash amount: the full amount paid — or, on a split
  // claim (DP-5), the provider-paid portion only. The rail pays
  // refund_amount; it must never pay the credit portion in cash.
  claim.refund_amount = split.cash_amount;
  claim.claimed_at = iso(now);
  claim.settled_at = iso(now);
  claim.effects = effects;
  // S7: the claim is settled; the MONEY is the rail's step. The
  // payout stands pending until executeGuaranteePayout runs it —
  // through the provider against the original transaction, or by
  // D4's cash fallback, never as credit.
  claim.payout_status = "pending";
  claim.payout_note = isSplit
    ? `The card portion ($${split.cash_amount}) is owed in cash: through the payment provider against the original payment where it can go there, and by the fastest traceable route where it cannot — recorded on this claim either way. The credit portion ($${split.credit_restored_amount}) was restored to your account as credit when you claimed.`
    : "The refund is owed in cash: through the payment provider against the original payment where it can go there, and by the fastest traceable route where it cannot — recorded on this claim either way.";
  effects.push(isSplit
    ? `Your cash refund of $${split.cash_amount} goes back through your original payment method where the provider can send it there, and the reference is recorded on your claim.`
    : "Your refund is cash — it goes back through your original payment method where the provider can send it there, and the reference is recorded on your claim.");
  buy.guarantee_state = "settled";
  buy.guarantee_claim_id = claim.claim_id;
  buy.events.push({
    event_id: nextId(r, "event"), type: "guarantee_settled", at: iso(now),
    reason: isSplit
      ? `The guarantee claim settled — $${split.cash_amount} is being refunded in cash, and $${split.credit_restored_amount} was restored as credit.`
      : "The guarantee claim settled — the amount paid was refunded in cash.",
    ticket_ref: null,
  });
  return claim;
}

/** Monthly-review split (plan Phase 2): claims and dollars, by state. */
export function guaranteeReview(book: GuaranteeBook): { byStatus: Record<string, number>; dollarsRefunded: number } {
  const byStatus: Record<string, number> = {};
  let dollars = 0;
  for (const c of Object.values(book.claims)) {
    byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
    if (c.status === "settled" && c.refund_amount) dollars += c.refund_amount;
  }
  return { byStatus, dollarsRefunded: dollars };
}
