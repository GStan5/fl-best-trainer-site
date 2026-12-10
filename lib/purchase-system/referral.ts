// Phase 3 — the referral system (ADOPTED 2026-12-10, winback design
// Part B). Standing machinery, not a campaign:
// - One standing link per member; FIRST-TOUCH attribution on the spine.
// - What counts: a referred friend's first Flagship purchase — only that.
//   Shares, downloads, accounts, and trials never advance the counter.
// - Reward (a): per counted purchase, ONE free side plan of the referrer's
//   choice — unowned-only, banked when the shelf is exhausted, uncapped.
// - Reward (b): a pending $10 thank-you shown to BOTH accounts when the
//   friend creates an account through the link; it VESTS as $10 in-store
//   (membership) credit to each side only when the friend's first Flagship
//   purchase completes. A fake account earns exactly $0.
// - The friend's price is identical on every route — referral state never
//   enters the price path (pair P8 stays $0 by construction).

import { PURCHASE_CONFIG as C, SIDE_PLAN_SHELF } from "./config";
import { getPerson, iso, nextId } from "./spine";
import type { CreditEntry, Person, PurchaseRecord, Registry, SidePlanGrant } from "./types";

export function referrerByCode(r: Registry, code: string): Person | null {
  return Object.values(r.persons).find((p) => p.referral.code === code) ?? null;
}

/** A visitor arrives on a member's link. First touch is recorded once and
 *  never overwritten; later touches are measurement only. */
export function recordReferralTouch(r: Registry, code: string, visitorKey: string, now: number): Person | null {
  const referrer = referrerByCode(r, code);
  if (!referrer) return null;
  const already = r.referral_touches.some((t) => t.visitor_key === visitorKey);
  if (!already) {
    r.referral_touches.push({ code, referrer_person_id: referrer.person_id, visitor_key: visitorKey, touched_at: iso(now) });
  }
  return referrer;
}

const thankYouKey = (friendPersonId: string) => `thankyou-${friendPersonId}`;

function pendingThankYou(r: Registry, owner: Person, other: Person, key: string, now: number): CreditEntry {
  return {
    credit_id: nextId(r, "credit"),
    type: "referral",
    amount: C.referral_thank_you_credit,
    status: "pending",
    reason: `A $${C.referral_thank_you_credit} thank-you for coming in through a member's link — it becomes real credit when the first Flagship purchase completes.`,
    created_at: iso(now),
    vested_at: null,
    pair_person_id: other.person_id,
    pair_event_key: key,
  };
}

/**
 * The friend creates an account through the member's link: attribution is
 * written (first-touch only, never self-referral) and BOTH accounts
 * immediately SHOW the pending $10 thank-you. Nothing has been earned yet.
 */
export function attributeAccountCreation(
  r: Registry, friend: Person, code: string, now: number,
): { attributed: boolean } {
  const referrer = referrerByCode(r, code);
  if (!referrer || referrer.person_id === friend.person_id) return { attributed: false };
  if (friend.referred_by_person_id) return { attributed: false }; // first touch stands
  friend.referred_by_person_id = referrer.person_id;
  friend.referred_via_code = code;
  const key = thankYouKey(friend.person_id);
  referrer.credits.push(pendingThankYou(r, referrer, friend, key, now));
  friend.credits.push(pendingThankYou(r, friend, referrer, key, now));
  referrer.referral.pending_thank_you_keys.push(key);
  friend.referral.pending_thank_you_keys.push(key);
  return { attributed: true };
}

/** Grant one side-plan unlock: the referrer's chosen unowned plan, or the
 *  first unowned plan, or a BANKED unlock when the shelf is exhausted. */
export function grantSidePlanUnlock(
  r: Registry, referrer: Person, sourcePurchaseId: string, chosenPlanId: string | null, now: number,
): SidePlanGrant {
  const unowned = SIDE_PLAN_SHELF.filter((s) => !referrer.referral.owned_plan_ids.includes(s.id));
  let planId: string | null = null;
  if (chosenPlanId && unowned.some((s) => s.id === chosenPlanId)) planId = chosenPlanId;
  else if (unowned.length > 0) planId = unowned[0].id;
  const grant: SidePlanGrant = {
    grant_id: nextId(r, "grant"),
    plan_id: planId,
    banked: planId === null,
    status: "granted",
    source_purchase_id: sourcePurchaseId,
    granted_at: iso(now),
    redeemed_at: null,
  };
  referrer.referral.grants.push(grant);
  if (planId) referrer.referral.owned_plan_ids.push(planId);
  return grant;
}

/** Mark a granted unlock as used (the member picked/started the plan). */
export function redeemGrant(r: Registry, personId: string, grantId: string, now: number): SidePlanGrant {
  const p = getPerson(r, personId);
  const g = p.referral.grants.find((x) => x.grant_id === grantId);
  if (!g) throw new Error(`unknown grant ${grantId}`);
  if (g.status !== "granted") throw new Error(`grant ${grantId} is ${g.status}`);
  g.status = "redeemed";
  g.redeemed_at = iso(now);
  return g;
}

export interface ReferralCountResult {
  counted: boolean;
  grant: SidePlanGrant | null;
  vested_credits: number; // how many $10 entries vested (0 or 2)
}

/**
 * A purchase completed. If it is the buyer's FIRST Flagship purchase and
 * the buyer arrived on a member's link, the referral counts: the counter
 * advances, the side-plan unlock is granted, and both $10 thank-yous vest.
 * Any other purchase (repeat buy, unreferred, self-referral) counts nothing.
 */
export function onFlagshipPurchase(
  r: Registry, buyer: Person, purchase: PurchaseRecord, chosenPlanId: string | null, now: number,
): ReferralCountResult {
  const none: ReferralCountResult = { counted: false, grant: null, vested_credits: 0 };
  if (!buyer.referred_by_person_id) return none;
  const referrer = getPerson(r, buyer.referred_by_person_id);
  if (referrer.person_id === buyer.person_id) return none;
  const firstFlagship = buyer.purchases
    .filter((x) => x.refunded_at === null)
    .every((x) => x.purchase_id === purchase.purchase_id);
  if (!firstFlagship) return none;

  referrer.referral.referred_buyers += 1;
  const grant = grantSidePlanUnlock(r, referrer, purchase.purchase_id, chosenPlanId, now);

  let vested = 0;
  const key = thankYouKey(buyer.person_id);
  for (const side of [referrer, buyer]) {
    for (const c of side.credits) {
      if (c.type === "referral" && c.status === "pending" && c.pair_event_key === key) {
        c.status = "vested";
        c.vested_at = iso(now);
        c.reason = `Your $${C.referral_thank_you_credit} thank-you is real now — the first Flagship purchase completed. In-store credit, on your statement.`;
        vested += 1;
      }
    }
    side.referral.pending_thank_you_keys = side.referral.pending_thank_you_keys.filter((k) => k !== key);
  }
  return { counted: true, grant, vested_credits: vested };
}

/**
 * Full-refund step-back (design §B2): if a counted purchase is fully
 * refunded BEFORE the corresponding reward is used, the counter steps back
 * and the unused unlock + the vested thank-yous from that event are
 * revoked. Once a reward is delivered (unlock redeemed), nothing is ever
 * clawed back — and the counter does not step back either.
 */
export function onPurchaseRefunded(r: Registry, buyer: Person, purchase: PurchaseRecord, now: number): { steppedBack: boolean } {
  void now;
  if (!buyer.referred_by_person_id) return { steppedBack: false };
  const referrer = getPerson(r, buyer.referred_by_person_id);
  const grant = referrer.referral.grants.find((g) => g.source_purchase_id === purchase.purchase_id);
  if (!grant) return { steppedBack: false };
  if (grant.status === "redeemed") return { steppedBack: false }; // delivered: never clawed back
  grant.status = "revoked";
  if (grant.plan_id) {
    referrer.referral.owned_plan_ids = referrer.referral.owned_plan_ids.filter((x) => x !== grant.plan_id);
  }
  referrer.referral.referred_buyers = Math.max(0, referrer.referral.referred_buyers - 1);
  const key = thankYouKey(buyer.person_id);
  for (const side of [referrer, buyer]) {
    for (const c of side.credits) {
      if (c.type === "referral" && c.pair_event_key === key && c.status === "vested") c.status = "revoked";
    }
  }
  return { steppedBack: true };
}

// ——— The account statement (one statement, every credit type, reasons) ———

export interface StatementLine {
  label: string;
  amount: number;
  status: string;
  reason: string;
}

export function accountStatement(p: Person): {
  credit_lines: StatementLine[];
  vested_balance_by_type: Record<string, number>;
  pending_total: number;
  referral_summary: string;
} {
  const credit_lines = p.credits.map((c) => ({
    label: c.type === "referral" ? "Referral credit"
      : c.type === "price_protection" ? "Price-protection credit"
      : c.type === "completion" ? "Completion credit"
      : "Membership guarantee credit",
    amount: c.amount,
    status: c.status,
    reason: c.reason,
  }));
  const vested_balance_by_type: Record<string, number> = {};
  let pending = 0;
  for (const c of p.credits) {
    if (c.status === "vested") vested_balance_by_type[c.type] = (vested_balance_by_type[c.type] ?? 0) + c.amount;
    if (c.status === "pending") pending += c.amount;
  }
  const banked = p.referral.grants.filter((g) => g.banked && g.status === "granted").length;
  const referral_summary =
    `${p.referral.referred_buyers} friend${p.referral.referred_buyers === 1 ? "" : "s"} in — every buying friend earns you a free side plan.` +
    (banked > 0 ? ` ${banked} unlock${banked === 1 ? "" : "s"} banked for future plans.` : "");
  return { credit_lines, vested_balance_by_type, pending_total: pending, referral_summary };
}
