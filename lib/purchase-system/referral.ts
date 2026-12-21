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

import {
  catalogueProduct, catalogPlanId, CREDIT_CONSUMPTION, CREDIT_TYPE_CONFIG, membershipTier, tierDisplayName,
  PURCHASE_CONFIG as C, SIDE_PLAN_SHELF,
} from "./config";
import { creditRemaining } from "./ledger";
import { getPerson, iso, ms, nextId } from "./spine";
import { coveredEndsAt } from "./membership";
import { isFlagshipKind } from "./types";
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
    source_ref: key, // the source event: this pair's account-creation attribution
    expires_at: null, // referral credit never expires (CREDIT_TYPE_CONFIG)
    authority_tier: null,
    issued_by: null,
    restricted_to: null,
    pair_person_id: other.person_id,
    pair_event_key: key,
    held_amount: 0,
    held_attempt_id: null,
    spent_amount: 0,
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
 *  first unowned plan, or a BANKED unlock when the shelf is exhausted.
 *  Only AVAILABLE plans can be granted (config.ts's id seam): a
 *  blocked or parked plan is never granted — not by choice, and not
 *  by the fallback — and a chosen plan that cannot be granted falls
 *  back to the first unowned available plan, or banks (shelf spec
 *  §5.3.4). Ids are catalog ids; a legacy short id is translated at
 *  this boundary and never stored. */
export function grantSidePlanUnlock(
  r: Registry, referrer: Person, sourcePurchaseId: string, chosenPlanId: string | null, now: number,
): SidePlanGrant {
  const unowned = SIDE_PLAN_SHELF.filter(
    (s) => s.availability === "available" && !referrer.referral.owned_plan_ids.includes(s.id),
  );
  const chosenCatalogId = chosenPlanId ? catalogPlanId(chosenPlanId) : null;
  let planId: string | null = null;
  if (chosenCatalogId && unowned.some((s) => s.id === chosenCatalogId)) planId = chosenCatalogId;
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

// ——— The account statement (one statement, everything, reasons) ———
// S4 completed this to spec §5.3 + criterion 16: ONE statement per
// person rendering every purchase record (with the verbatim
// one-sentence reason the resolver printed before payment), every
// credit with its type label and expiry, the bridge credit with its
// window state, every entitlement row, and the membership surface —
// all in plain customer language. No internal state names, and the
// words "rent" and "lease" never appear (the deep-think's fences:
// the paid-toward total is shown plainly, and the bridge is a
// credit, never a tenancy). The bridge renders in its own section
// and never counts in the spendable balances: it is usable only
// toward the first annual premium, only inside its window.

export interface StatementLine {
  label: string;
  amount: number;
  status: string; // the ledger's own status word (machine-facing)
  status_word: string; // the same fact in the customer's words
  reason: string;
  expires_line: string; // "Never expires." or the date it must be used by
}

export interface PurchaseLine {
  label: string;
  date: string; // the purchase date, YYYY-MM-DD
  amount_paid: number;
  reason: string; // the resolver's one-sentence price reason, verbatim
  status_line: string;
  // How the purchase was paid (credit-consumption spec A.5),
  // rendered from the record's composition block — never
  // re-derived from the ledger: "Flagship package — $651: $147
  // first-block credit, $249 completion credit, $255 card". Null
  // where no credit touched the purchase (amount_paid is the
  // whole story).
  composition_line: string | null;
}

export interface BridgeLine {
  purchase_id: string;
  amount: number;
  status_word: string;
  reason: string;
  window_opens_at: string | null;
  window_closes_at: string | null;
  days_remaining: number | null; // whole days left in an open window
  floor_note: string | null; // the never-closes-during-free-months guarantee, when it applies
}

export interface EntitlementLine {
  label: string;
  status_word: string;
  detail: string;
}

const CREDIT_STATUS_WORD: Record<string, string> = {
  vested: "Ready to use",
  pending: "On its way",
  revoked: "Withdrawn",
  held: "Being applied at checkout",
  spent: "Used",
};

const ENTITLEMENT_LABEL: Record<string, string> = {
  program_ownership: "Program — yours for life",
  premium_months: "Premium months, free with Flagship",
  free_side_plan: "Free side plan",
  host_unlock: "Side-plan unlocks",
};

const ENTITLEMENT_STATUS_WORD: Record<string, string> = {
  granted: "Yours",
  active: "Live now",
  banked: "Waiting for your pick",
  redeemed: "Used",
  paused: "Paused",
  revoked: "Ended",
  expired: "Ended",
};

export function accountStatement(p: Person, now: number = Date.now()): {
  purchase_lines: PurchaseLine[];
  credit_lines: StatementLine[];
  bridge_lines: BridgeLine[];
  entitlement_lines: EntitlementLine[];
  membership_lines: string[];
  paid_toward: { flagship_paid_total: number; bridge_credit_total: number; bridge_redeemed_total: number };
  paid_toward_lines: string[];
  vested_balance_by_type: Record<string, number>;
  pending_total: number;
  referral_summary: string;
} {
  // ——— Purchases: every record, with its verbatim price reason ———
  const purchase_lines: PurchaseLine[] = p.purchases.map((buy) => ({
    label: catalogueProduct(buy.product_kind).label,
    date: buy.purchased_at.slice(0, 10),
    amount_paid: buy.amount_paid,
    reason: buy.price_reason,
    status_line: buy.chargeback?.status === "open"
      ? "A payment dispute is open on this purchase — we're handling it with the payment provider, and nothing is owed twice."
      : buy.refunded_at
        ? `Refunded in full on ${buy.refunded_at.slice(0, 10)}.`
        : buy.ownership_ended_at
          ? `Returned under the guarantee on ${buy.ownership_ended_at.slice(0, 10)}.`
          : "Yours.",
    // A.5: the payment split, from the record's composition block.
    composition_line: buy.payment_composition && buy.payment_composition.credit_lines.length > 0
      ? `${catalogueProduct(buy.product_kind).label} — $${buy.amount_paid}: ${[
          ...buy.payment_composition.credit_lines.map(
            (l) => `$${l.amount} ${CREDIT_CONSUMPTION.copy.composition_labels[l.type] ?? l.type}`,
          ),
          ...(buy.payment_composition.provider_amount > 0
            ? [`$${buy.payment_composition.provider_amount} ${CREDIT_CONSUMPTION.copy.card_word}`]
            : []),
        ].join(", ")}`
      : null,
  }));

  // ——— General credits (the bridge renders separately, below) ———
  // A partially spent entry shows what is LEFT of it (its amount
  // never moves — the remaining balance is the fact the buyer
  // acts on); an untouched entry's remaining is its amount, so
  // every pre-consumption statement renders exactly as before.
  const credit_lines: StatementLine[] = p.credits
    .filter((c) => c.type !== "bridge")
    .map((c) => ({
      label: CREDIT_TYPE_CONFIG[c.type].label,
      amount: creditRemaining(c),
      status: c.status,
      status_word: CREDIT_STATUS_WORD[c.status] ?? c.status,
      reason: c.reason,
      expires_line: c.expires_at ? `Use by ${c.expires_at.slice(0, 10)}.` : "Never expires.",
    }));
  const vested_balance_by_type: Record<string, number> = {};
  let pending = 0;
  for (const c of p.credits) {
    if (c.status === "vested" || c.status === "held") {
      vested_balance_by_type[c.type] = (vested_balance_by_type[c.type] ?? 0) + creditRemaining(c);
    }
    if (c.status === "pending") pending += c.amount;
  }

  // ——— The bridge: window state, days left, the floor ———
  const bridge_lines: BridgeLine[] = [];
  for (const buy of p.purchases) {
    if (buy.credit_basis === null) continue;
    const entry = p.credits.find((c) => c.type === "bridge" && c.source_ref === buy.purchase_id);
    const closed = buy.credit_state === "expired"
      || (buy.credit_state === "open" && buy.credit_window_closes_at !== null && now > ms(buy.credit_window_closes_at));
    const status_word = buy.credit_state === "redeemed"
      ? "Used toward your annual premium"
      : buy.credit_state === "voided"
        ? "Ended — this purchase was refunded in full"
        : closed
          ? "Window closed"
          : buy.credit_state === "open"
            ? "Open — ready to use toward your first annual premium"
            : "Waiting for your first retest";
    const floor = p.membership ? coveredEndsAt(p.membership, buy.purchase_id) : null;
    bridge_lines.push({
      purchase_id: buy.purchase_id,
      // What is standing (DP-6): a partial redemption leaves the
      // remainder — the line's amount is the remainder, not the
      // original basis. Nothing redeemed → the basis, as before.
      amount: buy.credit_basis - (buy.credit_redeemed_amount ?? 0),
      status_word,
      reason: entry?.reason ?? "Your Flagship purchase came with credit toward your first annual premium.",
      window_opens_at: buy.credit_window_opens_at,
      window_closes_at: buy.credit_window_closes_at,
      days_remaining: buy.credit_state === "open" && buy.credit_window_closes_at && !closed
        ? Math.max(0, Math.ceil((ms(buy.credit_window_closes_at) - now) / (24 * 3600_000)))
        : null,
      floor_note: floor && buy.credit_state === "open"
        ? `It cannot close before your free premium months end on ${floor.slice(0, 10)}.`
        : null,
    });
  }

  // ——— Entitlements: every row, in the customer's words ———
  const entitlement_lines: EntitlementLine[] = [];
  for (const buy of p.purchases) {
    for (const row of buy.entitlements) {
      entitlement_lines.push({
        label: ENTITLEMENT_LABEL[row.kind] ?? row.kind,
        status_word: ENTITLEMENT_STATUS_WORD[row.state] ?? row.state,
        detail: row.detail,
      });
    }
  }

  // ——— Membership: tier, state, covered cycles, tenure ———
  const membership_lines: string[] = [];
  if (p.membership) {
    const m = p.membership;
    const tier = membershipTier(m.tier);
    const state_word = m.state === "active"
      ? "running"
      : m.state === "bridge_free"
        ? "running on the free premium months from your Flagship purchase"
        : m.state === "lapsed"
          ? "paused — no cycle is covering you right now"
          : "closed";
    // DP-1 RULED (Decision 5, 2026-12-21): the statement is the
    // member's OWN account, so their tier prints its customer
    // name — including a founding member's (own_account scope).
    membership_lines.push(`Your ${tierDisplayName(tier.id, "own_account")} membership is ${state_word}.`);
    const coveredAhead = m.cycles.filter((c) => c.covered_by === "bridge" && ms(c.ends_at) > now).length;
    if (coveredAhead > 0) {
      membership_lines.push(
        `Your next ${coveredAhead} cycle${coveredAhead === 1 ? "" : "s"} ${coveredAhead === 1 ? "is" : "are"} covered by your Flagship purchase — no charge.`,
      );
    }
    membership_lines.push(
      `Train 12, Get 4 Free: ${m.tenure.worked_weeks} of ${C.tenure_worked_weeks_required} weeks banked toward your next 4 free weeks.`,
    );
    if (m.tenure.free_weeks_banked > 0) {
      membership_lines.push(`You have ${m.tenure.free_weeks_banked} free weeks banked.`);
    }
  }

  // ——— Paid toward, shown plainly ———
  let flagship_paid_total = 0;
  let bridge_credit_total = 0;
  let bridge_redeemed_total = 0;
  for (const buy of p.purchases) {
    if (!isFlagshipKind(buy.product_kind) || buy.refunded_at !== null) continue;
    flagship_paid_total += buy.amount_paid;
    if (buy.credit_basis === null) continue;
    if (buy.credit_state === "redeemed") bridge_redeemed_total += buy.credit_basis;
    else if (buy.credit_state === "pending_retest" || buy.credit_state === "open") {
      bridge_credit_total += buy.credit_basis - (buy.credit_redeemed_amount ?? 0);
      bridge_redeemed_total += buy.credit_redeemed_amount ?? 0;
    }
  }
  const paid_toward_lines: string[] = [];
  if (flagship_paid_total > 0) {
    paid_toward_lines.push(`You have paid $${flagship_paid_total} for Flagship so far.`);
    if (bridge_credit_total > 0) {
      paid_toward_lines.push(`$${bridge_credit_total} of what you paid is standing as credit toward your first annual premium.`);
    }
    if (bridge_redeemed_total > 0) {
      paid_toward_lines.push(`$${bridge_redeemed_total} of what you paid already went toward your first annual premium.`);
    }
  }

  const banked = p.referral.grants.filter((g) => g.banked && g.status === "granted").length;
  const referral_summary =
    `${p.referral.referred_buyers} friend${p.referral.referred_buyers === 1 ? "" : "s"} in — every buying friend earns you a free side plan.` +
    (banked > 0 ? ` ${banked} unlock${banked === 1 ? "" : "s"} banked for future plans.` : "");
  return {
    purchase_lines,
    credit_lines,
    bridge_lines,
    entitlement_lines,
    membership_lines,
    paid_toward: { flagship_paid_total, bridge_credit_total, bridge_redeemed_total },
    paid_toward_lines,
    vested_balance_by_type,
    pending_total: pending,
    referral_summary,
  };
}
