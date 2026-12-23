// Membership product flows F1–F5 — the build of
// stan-spec-membership-flows-DRAFT.md (2026-12-18) on S3's cycle
// surface (membership.ts).
//
//   F1 enrolment sale — three roads (direct join; the $37 premium
//      first month with Starter free; the $49 premium first month
//      with a free side plan) plus conversion of a bridge_free
//      membership, all landing on the one membership record.
//   F2 tier changes — next-boundary only, reversible until the
//      boundary, no pro-rating anywhere; the founding downgrade
//      cannot complete without its warning sentence.
//   F3 cancellation / lapse / return — one survival table for both
//      endings; the only record difference is the ending's cause.
//   F4 founding cap — spots are RECORDS created only by settlement;
//      the cap check runs in the resolver step, before payment;
//      spot 21 fails closed, never silently charged $196.
//   F5 guarantee evaluation — the rule that reads the training
//      system's feed and decides whether a claim exists; a settled
//      claim issues through the ledger (S4's issuance layer).
//
// Money movement is the purchase system's, consumed as-is: purchase
// records carry every §5.2 field, credits issue through ledger.ts,
// and nothing here creates a provider refund — the membership
// guarantee is never cash (decided 2026-11-30).
//
// §11 items are built as the spec's stated defaults, in config
// rows labelled with their status — never presented as decided
// beyond their record: DP-2 founding spot release (config flag,
// spots retire) and DP-6 claim window 30 days (config) are
// DECIDED (2026-12-23, Gavin's tap — Decision 10, ruled as
// implemented); DP-3 payout tier = the tier held at the retest,
// DP-4 tenure earned on core = earned-but-unlanded until top +
// owned, DP-5 an open guarantee window closes unclaimed at an
// ending, and DP-8 a bridge_free member's window pays at their
// tier price remain DEFAULT-PENDING-GAVIN. DP-1 is NOT defaultable: no
// surface in this file prints a tier customer name — tiers are
// named in plain descriptive words ("the top tier", "the core
// tier") exactly as the spec's own §5/§6/§8 sentences do.

import {
  INSTANCE_CONFIG, PURCHASE_CONFIG as C, catalogueProduct, catalogPlanId,
  membershipTier, shelfPlanById,
} from "./config";
import { creditBySource, issueCredit } from "./ledger";
import {
  cycleAt, materializeCycles, membershipActiveAt, settleTenureBanking,
  startMembership,
} from "./membership";
import { syncHostUnlocks } from "./bridge";
import { getPerson, iso, ms, nextId, startStarter } from "./spine";
import type {
  CreditEntry, EntitlementRow, FoundingSpotRecord, MembershipEvent,
  MembershipEventType, MembershipGuaranteeBook, MembershipGuaranteeWindow,
  MembershipRecord, MembershipTierId, MembershipWindowFeed, Person,
  PurchaseRecord, Registry, SidePlanGrant,
} from "./types";

const DAY_MS = 24 * 3600_000;
const CYCLE_MS = C.membership_cycle_days * DAY_MS;
const ANNUAL_CYCLES = 13; // 13 cycles a year (decided record, spec §4)

type Cfg = typeof C;

// ——— Small shared helpers ———

function membershipOf(person: Person): MembershipRecord {
  if (!person.membership) throw new Error(`person ${person.person_id} has no membership`);
  return person.membership;
}

function pushEvent(
  r: Registry, m: MembershipRecord, type: MembershipEventType, at: number, reason: string,
): MembershipEvent {
  const ev: MembershipEvent = { event_id: nextId(r, "membership-event"), type, at: iso(at), reason };
  m.events.push(ev);
  return ev;
}

/** Plain descriptive tier words for member surfaces — never the
 *  tier customer names (DP-1: the name mapping is owed, so no
 *  surface prints one). These are the spec's own words (§6.4). */
function tierWords(tier: MembershipTierId): string {
  return tier === "core" ? "the core tier" : "the top tier";
}

const fmtDate = (isoStr: string) =>
  new Date(isoStr).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

/** General (non-bridge) credit standing on the account that the
 *  ledger's rules make spendable on membership: vested, unexpired,
 *  unrestricted or membership-spendable. Shown on the enrolment
 *  summary before payment (§5.1.4) — the ledger's spend guard is
 *  the rule; this is its balance read. */
export function spendableCreditBalance(person: Person, now: number): number {
  let total = 0;
  for (const c of person.credits) {
    if (c.status !== "vested") continue;
    if (c.restricted_to !== null) continue; // restricted credit spends only on its own surface (ledger.ts)
    if (c.expires_at !== null && ms(c.expires_at) <= now) continue;
    // The entry's REMAINING balance (consumption spec A.4): dollars
    // already spent at a checkout, or held under one, are not
    // standing on the account to spend again.
    total += c.amount - (c.spent_amount ?? 0) - (c.held_amount ?? 0);
  }
  return total;
}

// ————————————————————————————————————————————————————————————
// Flow F4 — founding-cap enforcement (built first: F1 rests on it)
// ————————————————————————————————————————————————————————————

export interface FoundingEntitlement {
  entitled: boolean;
  /** Why not, in the resolver's internal words (the member surface
   *  line is foundingSurface's). Null when entitled. */
  reason: string | null;
  /** Why not, as a cause the customer lines word truthfully: the
   *  spots-gone line may print only for `cap_reached` — a window
   *  that has not opened, or has closed, is a different fact and
   *  is stated as itself (foundingClosedReason). Null when
   *  entitled. */
  closed_cause: "window_not_open" | "window_closed" | "cap_reached" | null;
  held_count: number;
  /** Spots spoken for, held or retired: a retired spot (DP-2's
   *  default) never returns to the pool, so it counts against the
   *  cap forever; only a RELEASED spot frees its place. */
  taken_count: number;
  cap: number;
  window_open: boolean;
  window_closes_at: string | null;
}

export function heldFoundingSpots(r: Registry): FoundingSpotRecord[] {
  return r.founding_spots.filter((s) => s.state === "held");
}

/**
 * The cap check, run inside the resolver's entitlement step, BEFORE
 * payment (spec §8.2): founding is an entitled price only while the
 * offer window is open (the launch timestamp is a config row; the
 * window runs founding_offer_window_days from it) AND fewer than
 * the cap of spot records stand `held`. Grand Slam founder-price
 * holders never pass through here — they hold the price without a
 * spot (F4-3).
 */
export function foundingEntitlement(r: Registry, now: number, cfg: Cfg = C): FoundingEntitlement {
  const cap = membershipTier("founding").founding_cap ?? 0;
  const held = heldFoundingSpots(r).length;
  const taken = r.founding_spots.filter((s) => s.state !== "released").length;
  const opens = cfg.founding_window_opens_at ? ms(cfg.founding_window_opens_at) : null;
  const closes = opens === null ? null : opens + cfg.founding_offer_window_days * DAY_MS;
  const windowOpen = opens !== null && now >= opens && now < (closes as number);
  if (!windowOpen) {
    return {
      entitled: false, held_count: held, taken_count: taken, cap, window_open: false,
      window_closes_at: closes === null ? null : iso(closes),
      closed_cause: opens === null || now < opens ? "window_not_open" : "window_closed",
      reason: opens === null
        ? "the founding offer window has not opened — launch has not been declared"
        : now < opens
          ? "the founding offer window has not opened yet"
          : "the founding offer window has closed",
    };
  }
  if (taken >= cap) {
    return {
      entitled: false, held_count: held, taken_count: taken, cap, window_open: true,
      window_closes_at: iso(closes as number), closed_cause: "cap_reached",
      reason: `all ${cap} founding spots are taken`,
    };
  }
  return {
    entitled: true, held_count: held, taken_count: taken, cap, window_open: true,
    window_closes_at: iso(closes as number), reason: null, closed_cause: null,
  };
}

function createFoundingSpot(
  r: Registry, person: Person, sourceRef: string, now: number,
): FoundingSpotRecord {
  const spot: FoundingSpotRecord = {
    spot_id: nextId(r, "founding-spot"),
    person_id: person.person_id,
    source_ref: sourceRef,
    state: "held",
    created_at: iso(now),
    ended_at: null,
  };
  r.founding_spots.push(spot);
  return spot;
}

/**
 * A founding membership ended, or left the founding tier: the spot
 * follows the DP-2 config flag — released back to the pool, or
 * retired for good (the default). No surface states either outcome
 * to a customer (F4-5); the event is an internal record.
 */
function endFoundingSpot(r: Registry, m: MembershipRecord, now: number, cfg: Cfg = C): void {
  if (!m.founding_spot_id) return;
  const spot = r.founding_spots.find((s) => s.spot_id === m.founding_spot_id);
  m.founding_spot_id = null;
  if (!spot || spot.state !== "held") return;
  spot.ended_at = iso(now);
  if (cfg.founding_spot_release_on_end) {
    spot.state = "released";
    pushEvent(r, m, "founding_spot_released", now,
      "The founding spot returned to the pool (founding_spot_release_on_end is on — DP-2).");
  } else {
    spot.state = "retired";
    pushEvent(r, m, "founding_spot_retired", now,
      "The founding spot retired with the membership's ending (DP-2 default: spots do not return).");
  }
}

const FOUNDING_SPOTS_GONE_LINE = "The founding spots are gone — the top tier is $196 every 4 weeks, with the same guarantee.";
const FOUNDING_NOT_OPEN_LINE = "The founding window has not opened yet — the top tier is $196 every 4 weeks, with the same guarantee.";
const FOUNDING_WINDOW_CLOSED_LINE = "The founding offer window has closed — the top tier is $196 every 4 weeks, with the same guarantee.";

/** The customer line for a founding price that cannot be had: it
 *  states the TRUE cause (ent.closed_cause). The spots-gone line
 *  prints only when the cap is actually exhausted inside an open
 *  window — before this split it printed for every cause, telling
 *  a buyer the spots were gone when in fact the window had never
 *  opened. */
export function foundingClosedReason(ent: FoundingEntitlement): string {
  switch (ent.closed_cause) {
    case "window_not_open": return FOUNDING_NOT_OPEN_LINE;
    case "window_closed": return FOUNDING_WINDOW_CLOSED_LINE;
    default: return FOUNDING_SPOTS_GONE_LINE;
  }
}

/** §8.3 lines. The full/closed line is shown only to a person who
 *  was looking at founding; no line states a spot count, a Grand
 *  Slam price, or anything about a departed member's spot (F4-5). */
export function foundingSurface(r: Registry, now: number, cfg: Cfg = C): string[] {
  const ent = foundingEntitlement(r, now, cfg);
  if (ent.entitled) {
    return ["Founding members pay $92 every 4 weeks for the top tier, and that price holds while your membership stays active."];
  }
  return [foundingClosedReason(ent)];
}

// ————————————————————————————————————————————————————————————
// Flow F1 — membership enrolment sale
// ————————————————————————————————————————————————————————————

export type EnrolmentRoad =
  | "direct" // R1: pick a tier and a billing form, pay the resolver's price
  | "starter_first_month" // R2: $37 first premium month, Starter free with it
  | "side_plan_first_month"; // R3: $49 first premium month, one side plan free with it

export interface EnrolmentRequest {
  road: EnrolmentRoad;
  tier: MembershipTierId; // R1's choice; the first-month roads are premium by definition
  billing_form: "cycle" | "annual"; // R1's choice; the first-month roads bill by cycle
  payment_identity_id: string;
  chosen_plan_id?: string | null; // R3: the side plan the buyer chose
}

export interface MembershipResolved {
  road: EnrolmentRoad;
  tier: MembershipTierId; // the tier the price actually buys (founding-closed resolves to top)
  billing_form: "cycle" | "annual";
  price: number;
  list_price: number;
  /** The one-sentence reason, printed before payment and stored
   *  verbatim on the purchase record (§5.2). */
  reason: string;
  founding: boolean; // the price rests on a founding entitlement
  grand_slam_price: boolean; // the founder price without a spot (F4)
  credit_on_account: number; // standing credit the summary shows (§5.1.4)
}

const r1Reason = (price: number, form: "cycle" | "annual"): string =>
  form === "cycle"
    ? `Your membership bills $${price} every 4 weeks, and you can cancel any time — everything you own stays yours.`
    : `Your membership is $${price} for the year, and everything you own stays yours whatever happens.`;

const R2_REASON = "$37 is your first month of premium membership, and Starter comes with it free.";
const R3_REASON = "$49 is your first month of premium membership, and the side plan comes with it free.";
const FOUNDING_REASON = "Founding members pay $92 every 4 weeks for the top tier, and that price holds while your membership stays active.";

/**
 * The resolver step for membership: the buyer's entitled price,
 * with its reason, BEFORE payment. Membership has no door pricing
 * (spec §5.1.4): a live window, lock, or promo on the account never
 * moves a membership price — the only entitlement that prices here
 * is founding (F4), checked in this step. The first-month roads are
 * catalogue products with their own config prices, and the resolver
 * refuses to stack any door price onto them.
 */
export function resolveMembershipPrice(
  r: Registry, person: Person, req: EnrolmentRequest, now: number, cfg: Cfg = C,
): MembershipResolved {
  const credit = spendableCreditBalance(person, now);
  if (req.road === "starter_first_month") {
    // F1 §5.1.6: Starter is owned once. A second R2 attempt by a
    // person who already holds Starter resolves as a plain premium
    // enrolment at the tier price — the road's entitlement is
    // already satisfied, and the fairness constitution forbids
    // selling them Starter again inside a "free" line.
    if (person.starter) {
      const t = membershipTier("top");
      return {
        road: "direct", tier: "top", billing_form: "cycle",
        price: t.cycle_price, list_price: t.cycle_price,
        reason: r1Reason(t.cycle_price, "cycle"),
        founding: false, grand_slam_price: false, credit_on_account: credit,
      };
    }
    return {
      road: "starter_first_month", tier: "top", billing_form: "cycle",
      price: cfg.premium_first_month_price, list_price: cfg.premium_first_month_price,
      reason: R2_REASON, founding: false, grand_slam_price: false, credit_on_account: credit,
    };
  }
  if (req.road === "side_plan_first_month") {
    return {
      road: "side_plan_first_month", tier: "top", billing_form: "cycle",
      price: cfg.premium_first_month_side_plan_price, list_price: cfg.premium_first_month_side_plan_price,
      reason: R3_REASON, founding: false, grand_slam_price: false, credit_on_account: credit,
    };
  }
  // R1 — direct join.
  const form = req.billing_form;
  if (req.tier === "founding") {
    const f = membershipTier("founding");
    const price = form === "cycle" ? f.cycle_price : f.annual_price;
    if (person.grand_slam_founder) {
      // The founder price, held without a spot and never counted
      // toward the 20 (spec §8.1) — entitled regardless of the cap
      // and the window, because it is not the founding offer.
      return {
        road: "direct", tier: "founding", billing_form: form,
        price, list_price: price, reason: FOUNDING_REASON,
        founding: true, grand_slam_price: true, credit_on_account: credit,
      };
    }
    const ent = foundingEntitlement(r, now, cfg);
    if (ent.entitled) {
      return {
        road: "direct", tier: "founding", billing_form: form,
        price, list_price: price, reason: FOUNDING_REASON,
        founding: true, grand_slam_price: false, credit_on_account: credit,
      };
    }
    // Not entitled: the buyer is offered the regular top tier at
    // its own price with its own reason — never shown a founding
    // price they cannot have (spec §8.2). The reason states the
    // true cause (foundingClosedReason): spots gone only when
    // the cap is actually exhausted.
    const t = membershipTier("top");
    const topPrice = form === "cycle" ? t.cycle_price : t.annual_price;
    return {
      road: "direct", tier: "top", billing_form: form,
      price: topPrice, list_price: topPrice, reason: foundingClosedReason(ent),
      founding: false, grand_slam_price: false, credit_on_account: credit,
    };
  }
  const t = membershipTier(req.tier);
  const price = form === "cycle" ? t.cycle_price : t.annual_price;
  return {
    road: "direct", tier: req.tier, billing_form: form,
    price, list_price: price, reason: r1Reason(price, form),
    founding: false, grand_slam_price: false, credit_on_account: credit,
  };
}

/** §5.1.3's summary lines for a resolved enrolment, plus the credit
 *  line §5.1.4 requires when the account holds credit. No tier
 *  customer names (DP-1). */
export function enrolmentSurface(resolved: MembershipResolved): string[] {
  const lines = [resolved.reason];
  if (resolved.credit_on_account > 0) {
    lines.push(`You have $${resolved.credit_on_account} of credit on your account — it applies to your membership under the same rules as always, and it never expires.`);
  }
  return lines;
}

/** The record builder for a settled membership payment — the
 *  membership sibling of resolver.ts's recordSettledPurchase, with
 *  the same §5.2 shape: door `none` (membership carries no door
 *  pricing), the resolver's reason verbatim, no credit basis, no
 *  flagship guarantee. Exported for the settlement path's reuse. */
export function recordMembershipPurchase(
  r: Registry, person: Person, resolved: MembershipResolved,
  input: { payment_identity_id: string; provider_transaction_id: string | null },
  now: number, entitlements: EntitlementRow[],
): PurchaseRecord {
  const purchase: PurchaseRecord = {
    purchase_id: nextId(r, "purchase"),
    business_id: person.business_id,
    account_id: person.account_ids[0],
    person_id: person.person_id,
    provider_transaction_id: input.provider_transaction_id,
    purchased_at: iso(now),
    currency: INSTANCE_CONFIG.currency,
    amount_paid: resolved.price,
    list_price: resolved.list_price,
    product_kind: resolved.billing_form === "annual" ? "membership_annual" : "membership_cycle",
    door: "none",
    price_reason: resolved.reason,
    window_reference: null,
    payment_identity_id: input.payment_identity_id,
    entitlements,
    credit_basis: null,
    credit_window_opens_at: null,
    credit_window_closes_at: null,
    credit_state: null,
    credit_redeemed_amount: 0,
    payment_composition: null, // membership-cycle credit application is its own decided machinery (§2.6 of the amendment — out of its scope)
    guarantee_state: "not_applicable",
    guarantee_claim_id: null,
    failure_state: null,
    fulfilment_state: "fulfilled",
    chargeback: null,
    events: [{
      event_id: nextId(r, "event"),
      type: "purchased",
      at: iso(now),
      reason: resolved.reason,
      ticket_ref: null,
    }],
    refunded_at: null,
    ownership_ended_at: null,
  };
  person.purchases.push(purchase);
  if (!r.payment_to_person[input.payment_identity_id]) {
    r.payment_to_person[input.payment_identity_id] = person.person_id;
  }
  if (!person.payment_identity_ids.includes(input.payment_identity_id)) {
    person.payment_identity_ids.push(input.payment_identity_id);
  }
  return purchase;
}

/** Fail-closed error: the founding price was on the buyer's summary
 *  and cannot be honoured at settlement (the cap filled between
 *  the summary and the settlement). The purchase does not complete
 *  at any other price — spec §8.2's amount_mismatch discipline. */
export class FoundingSpotUnavailableError extends Error {
  constructor(message: string) { super(message); this.name = "FoundingSpotUnavailableError"; }
}

export interface EnrolmentResult {
  purchase: PurchaseRecord;
  membership: MembershipRecord;
  resolved: MembershipResolved;
  converted_bridge_membership: boolean;
  returned: boolean;
}

/**
 * The settlement effect of an enrolment (spec §5.1.2): the purchase
 * spec's settlement is the only trigger that creates the membership,
 * exactly as it is the only trigger that creates any purchase
 * record — this function is that trigger's membership half, called
 * with the price the resolver step already resolved. Before
 * settlement the account is never "member" (the purchase spec's
 * payment_confirming covers the interval).
 */
export function enrolMember(
  r: Registry, personId: string, req: EnrolmentRequest, resolved: MembershipResolved,
  now: number, cfg: Cfg = C,
  providerTransactionId: string | null = null,
): EnrolmentResult {
  const person = getPerson(r, personId);
  if (person.account_ids.length === 0) {
    throw new Error("enrolment requires an account — accounts are created at a door, never invented at checkout");
  }
  const existing = person.membership;
  if (existing && existing.state === "active") {
    // Double enrolment (spec §5.1.6): a person can never hold two
    // memberships or be billed twice for overlapping cycles — the
    // resolver routes them to a tier change (F2) or a return (F3).
    throw new Error("this person already holds an active membership — a second enrolment is refused; tier changes are Flow F2");
  }

  // F4 at settlement: a founding price that rested on a spot is
  // re-checked NOW. If the cap filled or the window closed since
  // the summary, the purchase fails closed — it never settles at
  // $196 in founding's clothes (spec §8.2).
  if (resolved.founding && !resolved.grand_slam_price) {
    const ent = foundingEntitlement(r, now, cfg);
    if (!ent.entitled) {
      throw new FoundingSpotUnavailableError(
        `the founding price was on this buyer's summary but cannot be honoured at settlement (${ent.reason}) — the purchase fails closed rather than charging another price`,
      );
    }
  }

  // ——— The road's bundled grants ride as entitlement rows ———
  const entitlements: EntitlementRow[] = [];
  if (resolved.road === "starter_first_month") {
    entitlements.push({
      entitlement_id: nextId(r, "entitlement"),
      kind: "program_ownership",
      state: "active",
      state_history: [
        { state: "granted", at: iso(now) },
        { state: "active", at: iso(now) },
      ],
      detail: "Starter — yours for life, free with your first premium month.",
      plan_id: null,
    });
  }

  const purchase = recordMembershipPurchase(r, person, resolved, {
    payment_identity_id: req.payment_identity_id,
    provider_transaction_id: providerTransactionId,
  }, now, entitlements);

  // R3's side plan: a GRANT on the purchase, not a purchase — the
  // chosen plan when it can be granted (on the shelf, available,
  // unowned), banked when it cannot (the shelf stands at 0 of 12
  // shipped today, so banking is the common case — spec §3). The
  // $49 is the first premium month and is never refunded; nothing
  // in any refund path touches it (it is a membership price, and
  // the purchase spec's remedies never refund a membership cycle).
  if (resolved.road === "side_plan_first_month") {
    const chosenId = req.chosen_plan_id ? catalogPlanId(req.chosen_plan_id) : null;
    const shelfRow = chosenId ? shelfPlanById(chosenId) : null;
    const grantable = !!shelfRow && shelfRow.availability === "available"
      && !person.referral.owned_plan_ids.includes(shelfRow.id);
    const grant: SidePlanGrant = {
      grant_id: nextId(r, "grant"),
      plan_id: grantable ? (shelfRow as NonNullable<typeof shelfRow>).id : null,
      banked: !grantable,
      status: "granted",
      source_purchase_id: purchase.purchase_id,
      granted_at: iso(now),
      redeemed_at: null,
    };
    person.referral.grants.push(grant);
    if (grantable && grant.plan_id) person.referral.owned_plan_ids.push(grant.plan_id);
    purchase.entitlements.push({
      entitlement_id: nextId(r, "entitlement"),
      kind: "free_side_plan",
      state: grantable ? "granted" : "banked",
      state_history: [{ state: grantable ? "granted" : "banked", at: iso(now) }],
      detail: grantable
        ? "Your free side plan — it came with your first premium month."
        : "Your free side plan — banked until you pick one from the shelf; it waits for you.",
      plan_id: grant.plan_id,
    });
  }

  // R2's Starter: the road is recorded on the spine, once — the
  // membership path, which is what makes $763/$463 (and only that
  // pair) this person's entitled completer prices from now on.
  if (resolved.road === "starter_first_month") {
    startStarter(r, person, now, "premium_first_month");
  }

  // ——— The membership itself ———
  let membership: MembershipRecord;
  let converted = false;
  let returned = false;
  if (!existing) {
    membership = startMembership(r, person, resolved.tier, now);
    membership.billing_form = resolved.billing_form;
    membership.enrolment_purchase_id = purchase.purchase_id;
    if (resolved.billing_form === "annual") {
      membership.paid_through_at = iso(now + ANNUAL_CYCLES * CYCLE_MS);
      const c0 = membership.cycles[0];
      if (c0) {
        c0.charge_amount = resolved.price;
        c0.reason = `Your membership started with this purchase — $${resolved.price} for the year.`;
      }
    } else if (membership.cycles[0]) {
      membership.cycles[0].reason =
        `Your membership started with this purchase — $${resolved.price} for your first 4 weeks.`;
    }
    pushEvent(r, membership, "enrolled", now,
      `Enrolled on ${tierWords(resolved.tier)} at $${resolved.price} — enrolment purchase ${purchase.purchase_id}.`);
  } else if (existing.state === "bridge_free") {
    // Conversion (§5.1.2): the enrolment converts the membership to
    // paid from the next uncovered cycle. Bridge-covered cycles
    // already recorded stay bridge-covered, in order — enrolment
    // never re-bills time the bridge covered, and never shortens it.
    converted = true;
    membership = existing;
    membership.state = "active";
    membership.resume_state = null;
    membership.tier = resolved.tier;
    membership.billing_form = resolved.billing_form;
    membership.enrolment_purchase_id = purchase.purchase_id;
    if (resolved.billing_form === "annual") {
      membership.paid_through_at = iso(now + ANNUAL_CYCLES * CYCLE_MS);
    }
    const before = membership.cycles.length;
    // Materialize through the end of the bridge-covered time so the
    // first paid cycle stands on the record from the conversion.
    const horizon = membership.cycles.reduce((acc, c) => Math.max(acc, ms(c.ends_at)), now);
    materializeCycles(membership, horizon);
    const firstPaid = membership.cycles.slice(before).find((c) => c.covered_by === "member")
      ?? membership.cycles.find((c) => c.covered_by === "member" && ms(c.starts_at) > now);
    if (firstPaid) {
      firstPaid.reason =
        `Your membership turned paid with this purchase — $${resolved.price} for this cycle; the cycles your Flagship purchase covered stay covered.`;
    }
    pushEvent(r, membership, "enrolled", now,
      `The bridge membership converted to paid enrolment — enrolment purchase ${purchase.purchase_id}; bridge-covered cycles stand as recorded.`);
  } else {
    // Return (F3 §7.1): a former member enrols again — survivals
    // are already on the account; the membership resumes at the
    // tier they choose, with new cycles anchored at the return so
    // the lapsed gap is never tiled or billed.
    returned = true;
    membership = existing;
    membership.state = "active";
    membership.ended = null;
    membership.pending_cancel = null;
    membership.pending_tier_change = null;
    membership.tier = resolved.tier;
    membership.billing_form = resolved.billing_form;
    membership.enrolment_purchase_id = purchase.purchase_id;
    membership.reanchor_at = iso(now);
    if (resolved.billing_form === "annual") {
      membership.paid_through_at = iso(now + ANNUAL_CYCLES * CYCLE_MS);
    }
    const before = membership.cycles.length;
    materializeCycles(membership, now);
    const firstPaid = membership.cycles.slice(before).find((c) => c.covered_by === "member");
    if (firstPaid) {
      firstPaid.reason =
        `Welcome back — your membership restarted with this purchase, $${resolved.price} for this cycle.`;
    }
    pushEvent(r, membership, "membership_returned", now,
      `Returned and enrolled again on ${tierWords(resolved.tier)} — enrolment purchase ${purchase.purchase_id}; owned plans, credit, and tenure progress stand as they were left.`);
  }

  // F4: the spot is created HERE, by the settlement — and only here.
  if (resolved.founding && !resolved.grand_slam_price) {
    const spot = createFoundingSpot(r, person, purchase.purchase_id, now);
    membership.founding_spot_id = spot.spot_id;
    pushEvent(r, membership, "founding_spot_held", now,
      "A founding spot was taken by this enrolment's settlement.");
  }

  return { purchase, membership, resolved, converted_bridge_membership: converted, returned };
}

// ————————————————————————————————————————————————————————————
// Flow F2 — tier changes
// ————————————————————————————————————————————————————————————

export const FOUNDING_DOWNGRADE_WARNING =
  "If you leave the top tier, your $92 founding price ends with it and can't be promised back.";

export interface TierChangeSurface {
  lines: string[];
  /** True when confirming this change ends a founding price — the
   *  confirmation cannot complete without the warning sentence
   *  having been rendered (§6.2, F2-4). */
  requires_founding_warning: boolean;
}

/** §6.4's lines for a proposed change. Prices come from the tier
 *  rows; no tier customer names (DP-1). */
export function tierChangeSurface(person: Person, toTier: MembershipTierId): TierChangeSurface {
  const m = membershipOf(person);
  const lines: string[] = [];
  const target = membershipTier(toTier);
  const currentPremium = membershipTier(m.tier).premium;
  if (membershipTier(toTier).premium && !currentPremium) {
    lines.push(`From your next 4-week cycle you'll be on the top tier at $${target.cycle_price} a cycle — this cycle stays exactly as it is.`);
  } else if (!membershipTier(toTier).premium && currentPremium) {
    lines.push(`You'll stay on the top tier until this cycle ends, then move to $${target.cycle_price} a cycle — nothing you've already got is taken back.`);
  } else if (toTier !== m.tier) {
    lines.push(`From your next boundary you'll be on ${tierWords(toTier)} at $${target.cycle_price} a cycle — this cycle stays exactly as it is.`);
  }
  const requires = m.tier === "founding" && toTier !== "founding";
  if (requires) lines.push(FOUNDING_DOWNGRADE_WARNING);
  return { lines, requires_founding_warning: requires };
}

/**
 * Record a tier change (spec §6.2): effective at the NEXT boundary —
 * the current cycle runs out at the tier already paid for; no
 * mid-cycle re-billing, no mid-cycle refund, no pro-rating. Annual
 * members: effective at the next annual renewal (§6.3). A founding
 * member leaving the founding tier must confirm over the warning
 * sentence — the caller passes the exact sentence the confirmation
 * surface rendered; anything else refuses (F2-4).
 */
export function requestTierChange(
  r: Registry, personId: string, toTier: MembershipTierId, now: number,
  opts: { confirmation_text?: string } = {},
): MembershipRecord {
  const person = getPerson(r, personId);
  const m = membershipOf(person);
  if (m.state !== "active") {
    throw new Error(`tier changes belong to an active membership — this one is ${m.state}`);
  }
  if (toTier === m.tier) {
    // Asking for the tier you already hold, with a change pending,
    // is the undo (last instruction wins, §6.7).
    if (m.pending_tier_change) return undoTierChange(r, personId, now);
    throw new Error(`already on ${tierWords(toTier)} — there is no change to record`);
  }
  const surface = tierChangeSurface(person, toTier);
  if (surface.requires_founding_warning && opts.confirmation_text !== FOUNDING_DOWNGRADE_WARNING) {
    throw new Error(
      "a founding member's downgrade cannot complete without the founding warning sentence on the confirmation surface (§6.4)",
    );
  }
  let effectiveAt: number;
  if (m.billing_form === "annual") {
    effectiveAt = m.paid_through_at ? ms(m.paid_through_at) : now + ANNUAL_CYCLES * CYCLE_MS;
  } else {
    const current = cycleAt(m, now);
    effectiveAt = current ? ms(current.ends_at) : now;
  }
  m.pending_tier_change = {
    from_tier: m.tier, to_tier: toTier, requested_at: iso(now), effective_at: iso(effectiveAt),
  };
  pushEvent(r, m, "tier_change_requested", now,
    `Tier change recorded: ${tierWords(m.tier)} → ${tierWords(toTier)}, effective ${iso(effectiveAt).slice(0, 10)} — the current cycle runs out as paid.`);
  return m;
}

/** Undo a pending change before the boundary — free, in-account,
 *  no charge, no operator (spec §6.2). */
export function undoTierChange(r: Registry, personId: string, now: number): MembershipRecord {
  const person = getPerson(r, personId);
  const m = membershipOf(person);
  if (!m.pending_tier_change) throw new Error("there is no pending tier change to undo");
  m.pending_tier_change = null;
  pushEvent(r, m, "tier_change_undone", now,
    "Your change is undone — your membership carries on as it was.");
  return m;
}

/** §6.4's undo line, for the surface that confirms it. */
export const TIER_CHANGE_UNDONE_LINE = "Your change is undone — your membership carries on as it was.";

/**
 * The flows' boundary processor: what time does to a membership.
 * Applies a pending tier change whose boundary has arrived, and a
 * pending cancel whose boundary has arrived (F3). Returns the
 * actions taken, in order, for the caller's record. Cycle records
 * before the boundary are never touched by a change: the effective
 * cycle is generated AT the new tier, with the tier change as its
 * recorded reason (§6.5).
 */
export function advanceMembership(
  r: Registry, personId: string, now: number, cfg: Cfg = C,
  gbook?: MembershipGuaranteeBook,
): string[] {
  const person = getPerson(r, personId);
  const m = membershipOf(person);
  const actions: string[] = [];
  if (m.state !== "active" && m.state !== "bridge_free") return actions;

  // ——— Cancel at its boundary, FIRST: once the membership has
  // ended, nothing else in this pass may move its records — the
  // survival table (F3-3) is byte-identical across the ending, so
  // tenure banking and tier changes never ride along with it. ———
  if (m.pending_cancel && now >= ms(m.pending_cancel.effective_at)) {
    endMembership(r, person, "cancelled", ms(m.pending_cancel.effective_at), cfg, gbook);
    actions.push("membership_ended");
    return actions;
  }

  // ——— Tier change at its boundary ———
  const pending = m.pending_tier_change;
  if (pending && now >= ms(pending.effective_at)) {
    if (m.billing_form === "annual") {
      // §6.3: the change takes effect at the renewal — the tier
      // flips; no mid-period charge or refund exists on this path,
      // and the form never converts.
      applyTierChange(r, person, m, pending.to_tier, now, cfg, null);
      actions.push("tier_change_applied");
    } else {
      // Generate the cycles BEFORE the boundary at the old tier,
      // then flip, then generate the effective cycle at the new
      // tier — so the boundary is exact and history is untouched.
      materializeCycles(m, ms(pending.effective_at) - 1);
      const applied = applyTierChange(r, person, m, pending.to_tier, now, cfg, pending);
      if (applied) {
        materializeCycles(m, now);
        const effective = m.cycles.find(
          (c) => ms(c.starts_at) >= ms(pending.effective_at) && c.covered_by === "member",
        );
        if (effective) {
          effective.reason = membershipTier(pending.to_tier).premium && !membershipTier(pending.from_tier).premium
            ? `Your tier change took effect — this cycle is the top tier at $${effective.tier_price}.`
            : `Your tier change took effect — this cycle is $${effective.tier_price}.`;
        }
        actions.push("tier_change_applied");
      } else {
        actions.push("tier_change_voided");
      }
    }
    m.pending_tier_change = null;
  }

  // Tenure landing (DP-4): if the member now stands on the top tier
  // with Flagship owned, weeks earned while the gates were shut
  // bank and land — never dropped, never early.
  settleTenureBanking(person, now);

  return actions;
}

/** Apply a tier flip at its boundary. Returns false when the change
 *  could not apply (a founding change whose cap filled between the
 *  request and the boundary fails closed — the member keeps their
 *  tier, and the void is recorded, never improvised). */
function applyTierChange(
  r: Registry, person: Person, m: MembershipRecord, toTier: MembershipTierId,
  now: number, cfg: Cfg, pending: { effective_at: string } | null,
): boolean {
  const from = m.tier;
  if (toTier === "founding" && from !== "founding" && !person.grand_slam_founder) {
    const ent = foundingEntitlement(r, now, cfg);
    if (!ent.entitled) {
      pushEvent(r, m, "tier_change_voided", now,
        `The change into the founding tier could not apply at its boundary (${ent.reason}) — the membership stays on ${tierWords(from)}.`);
      return false;
    }
  }
  if (from === "founding" && toTier !== "founding") {
    endFoundingSpot(r, m, now, cfg); // the $92 price ends with the tier (DP-2 governs the spot)
  }
  m.tier = toTier;
  const ev = pushEvent(r, m, "tier_change_applied", now,
    `Tier change took effect at the boundary: ${tierWords(from)} → ${tierWords(toTier)}.`);
  if (toTier === "founding" && from !== "founding" && !person.grand_slam_founder) {
    // The boundary cycle charge is this spot's settlement.
    const spot = createFoundingSpot(r, person, ev.event_id, now);
    m.founding_spot_id = spot.spot_id;
    pushEvent(r, m, "founding_spot_held", now,
      "A founding spot was taken by the tier change's boundary settlement.");
  }
  void pending;
  return true;
}

// ————————————————————————————————————————————————————————————
// Flow F3 — cancellation, lapse, and return
// ————————————————————————————————————————————————————————————

/** §7.5's cancel lines. The confirm line names the cycle end date. */
export function cancelSurface(person: Person, now: number): string[] {
  const m = membershipOf(person);
  const current = cycleAt(m, now);
  const end = m.pending_cancel?.effective_at ?? current?.ends_at ?? iso(now);
  return [
    `Your membership runs to ${fmtDate(end)}, then stops — everything you own, your credit, and your progress stay yours.`,
  ];
}

export const MEMBERSHIP_ENDED_LINE =
  "Your membership has ended — your plans, your credit, and your numbers are all still here whenever you come back.";
export const MEMBERSHIP_RETURN_LINE =
  "Welcome back — your plans, credit, and progress are right where you left them.";

/**
 * Record a cancel (spec §7.1): effective at the end of the current
 * paid cycle — the member paid for the cycle, and the cycle runs.
 * During bridge_free it takes effect at the earlier of the bridge
 * months' end or the cancel's boundary; the flagship purchase and
 * its entitlements are untouched either way. Reversible free until
 * the boundary (§7.8).
 */
export function requestCancel(r: Registry, personId: string, now: number): MembershipRecord {
  const person = getPerson(r, personId);
  const m = membershipOf(person);
  if (m.state !== "active" && m.state !== "bridge_free") {
    throw new Error(`there is no running membership to cancel — this one is ${m.state}`);
  }
  if (m.pending_cancel) return m; // already recorded; the boundary stands
  const current = cycleAt(m, now);
  let effective = current ? ms(current.ends_at) : now;
  if (m.state === "bridge_free") {
    // The earlier of the bridge months' end or the cancel boundary.
    let bridgeEnd = effective;
    for (const c of m.cycles) {
      if (c.covered_by === "bridge") bridgeEnd = Math.max(bridgeEnd, ms(c.ends_at));
    }
    const queued = m.bridge_coverage.reduce((a, x) => a + x.cycles_remaining, 0);
    if (queued > 0) bridgeEnd += queued * CYCLE_MS;
    effective = Math.min(effective, bridgeEnd);
  }
  m.pending_cancel = { requested_at: iso(now), effective_at: iso(effective) };
  pushEvent(r, m, "cancel_requested", now,
    `Cancel recorded — the membership runs to ${iso(effective).slice(0, 10)}, then stops. Everything owned, banked, and earned stays.`);
  return m;
}

/** Undo a recorded cancel before its boundary (§7.8). */
export function undoCancel(r: Registry, personId: string, now: number): MembershipRecord {
  const person = getPerson(r, personId);
  const m = membershipOf(person);
  if (!m.pending_cancel) throw new Error("there is no pending cancel to undo");
  m.pending_cancel = null;
  pushEvent(r, m, "cancel_undone", now,
    "The cancel is undone — the membership carries on as it was.");
  return m;
}

/**
 * A lapse: a cycle charge failed or was not made, and the
 * membership stops being active without a cancel instruction
 * (§7.1). The ending lands on the identical survival state as a
 * cancel (F3-2) — the only record difference is the cause.
 */
export function lapseMembership(
  r: Registry, personId: string, now: number, cfg: Cfg = C,
  gbook?: MembershipGuaranteeBook,
): MembershipRecord {
  const person = getPerson(r, personId);
  const m = membershipOf(person);
  if (m.state !== "active" && m.state !== "bridge_free") {
    throw new Error(`there is no running membership to lapse — this one is ${m.state}`);
  }
  endMembership(r, person, "lapsed", now, cfg, gbook);
  return m;
}

/**
 * The ending itself, shared by cancel and lapse (§7.2/§7.3):
 * delivery stops, membership-only access pauses (unlocks move to
 * `paused` via the host rule — never `revoked`), billing stops.
 * What survives is never touched: ownership rows, credit balances,
 * tenure progress and the earner label, guarantee outcomes, and
 * the person's records. The tenure STREAK alone resets. A pending
 * tier change is voided (§6.7); an open guarantee window closes
 * unclaimed (DP-5) while a claimable one survives as credit on the
 * account.
 */
function endMembership(
  r: Registry, person: Person, cause: "cancelled" | "lapsed", at: number,
  cfg: Cfg, gbook?: MembershipGuaranteeBook,
): void {
  const m = membershipOf(person);
  m.state = cause === "cancelled" ? "cancelled" : "lapsed";
  m.ended = { cause, at: iso(at) };
  m.pending_cancel = null;
  if (m.pending_tier_change) {
    pushEvent(r, m, "tier_change_voided", at,
      "The pending tier change is voided — the membership ended before its boundary.");
    m.pending_tier_change = null;
  }
  m.tenure.streak_weeks = 0; // progress, banked weeks, and the label stand (§7.3)
  endFoundingSpot(r, m, at, cfg);
  if (gbook) closeOpenGuaranteeWindowsAtEnding(gbook, person.person_id, at);
  pushEvent(r, m, "membership_ended", at,
    cause === "cancelled"
      ? "The membership ended by cancel at its boundary. Owned plans, credit, tenure progress, and records all stand."
      : "The membership lapsed — a cycle charge was not made. Owned plans, credit, tenure progress, and records all stand.");
  // §13.21 through the host rule: unlocks pause (or stay active
  // where the host is an owned Flagship) — never revoked by an ending.
  syncHostUnlocks(r, person, at);
}

export interface MembershipAccountView {
  membership_state: string;
  delivery_on: boolean;
  premium_layers_on: boolean;
  ownership: { purchase_id: string; kind: string; state: string }[];
  unlocks: { purchase_id: string; state: string }[];
  credit_balance: number;
  tenure: { worked_weeks: number; free_weeks_banked: number; streak_weeks: number; free_month_earner: boolean };
}

/** The account as the flows leave it — the before/after read F3's
 *  criteria prove against. */
export function membershipAccountView(person: Person, now: number): MembershipAccountView {
  const m = person.membership;
  const active = m ? membershipActiveAt(m, now) : false;
  const current = m && active ? cycleAt(m, now) : null;
  const deliveredTier = current?.tier ?? m?.tier;
  return {
    membership_state: m?.state ?? "none",
    delivery_on: active,
    premium_layers_on: active && !!deliveredTier && membershipTier(deliveredTier).premium,
    ownership: person.purchases.flatMap((buy) =>
      buy.entitlements
        .filter((row) => row.kind === "program_ownership")
        .map((row) => ({ purchase_id: buy.purchase_id, kind: buy.product_kind, state: row.state })),
    ),
    unlocks: person.purchases.flatMap((buy) =>
      buy.entitlements
        .filter((row) => row.kind === "host_unlock")
        .map((row) => ({ purchase_id: buy.purchase_id, state: row.state })),
    ),
    credit_balance: spendableCreditBalance(person, now),
    tenure: m
      ? {
        worked_weeks: m.tenure.worked_weeks, free_weeks_banked: m.tenure.free_weeks_banked,
        streak_weeks: m.tenure.streak_weeks, free_month_earner: m.tenure.free_month_earner,
      }
      : { worked_weeks: 0, free_weeks_banked: 0, streak_weeks: 0, free_month_earner: false },
  };
}

/**
 * The two update audiences (F3-5): owned-plan updates go to everyone
 * who owns a plan — members, lapsed and cancelled former members,
 * and owners who never joined — while membership-content updates go
 * only to members whose membership is live. Distinct lists by
 * construction: the first is computed from ownership, the second
 * from membership state.
 */
export function updateEmailAudiences(r: Registry, now: number): {
  owned_plan_updates: string[];
  membership_content_updates: string[];
} {
  const owned: string[] = [];
  const content: string[] = [];
  for (const person of Object.values(r.persons)) {
    const ownsPlans = person.referral.owned_plan_ids.length > 0
      || person.purchases.some((buy) =>
        buy.refunded_at === null && buy.ownership_ended_at === null
        && buy.entitlements.some((row) => row.kind === "program_ownership" && row.state === "active"));
    if (ownsPlans) owned.push(person.person_id);
    if (person.membership && membershipActiveAt(person.membership, now)) {
      content.push(person.person_id);
    }
  }
  return { owned_plan_updates: owned, membership_content_updates: content };
}

/** Tenure as the flows record it (DP-4): weeks worked while the
 *  payout gates are shut are EARNED-BUT-UNLANDED — whole sets of
 *  the required weeks, converted to their free weeks, waiting for
 *  the member to stand on the top tier with Flagship owned. The
 *  count is derived from the same counters S3 keeps, so it can
 *  never disagree with them. */
export function tenureFlowView(person: Person): {
  worked_weeks: number;
  free_weeks_banked: number;
  free_weeks_earned_unlanded: number;
  streak_weeks: number;
  free_month_earner: boolean;
} {
  const m = membershipOf(person);
  const sets = Math.floor(m.tenure.worked_weeks / C.tenure_worked_weeks_required);
  return {
    worked_weeks: m.tenure.worked_weeks,
    free_weeks_banked: m.tenure.free_weeks_banked,
    free_weeks_earned_unlanded: sets * C.tenure_free_weeks_earned,
    streak_weeks: m.tenure.streak_weeks,
    free_month_earner: m.tenure.free_month_earner,
  };
}

// ————————————————————————————————————————————————————————————
// Flow F5 — membership-guarantee claim evaluation
// ————————————————————————————————————————————————————————————

export function createMembershipGuaranteeBook(): MembershipGuaranteeBook {
  return { windows: {} };
}

/** Open the member's next 3-cycle window (spec §9.2). The window
 *  record is created when the window starts; its close is the
 *  config cadence from its opening. */
export function openMembershipGuaranteeWindow(
  book: MembershipGuaranteeBook, person: Person, now: number, cfg: Cfg = C,
): MembershipGuaranteeWindow {
  const m = membershipOf(person);
  const index = Object.values(book.windows).filter((w) => w.person_id === person.person_id).length;
  const win: MembershipGuaranteeWindow = {
    window_id: `membership-guarantee-${person.person_id}-${index}`,
    person_id: person.person_id,
    membership_id: m.membership_id,
    window_index: index,
    opened_at: iso(now),
    closes_at: iso(now + cfg.membership_guarantee_cycles_per_window * CYCLE_MS),
    state: "open",
    baseline_ref: null,
    retest_ref: null,
    variables: [],
    complete_weeks: null,
    failing_leg: null,
    improved_variable: null,
    payout_amount: null,
    payout_tier: null,
    claim_opens_at: null,
    claim_closes_at: null,
    claimed_at: null,
    credit_id: null,
    log_progress: null,
    cross_check_flag: false,
  };
  book.windows[win.window_id] = win;
  return win;
}

function variableImproved(v: { direction: "higher" | "lower"; baseline: number; retest: number | null }): boolean {
  if (v.retest === null) return false;
  return v.direction === "higher" ? v.retest > v.baseline : v.retest < v.baseline;
}

/**
 * Record a window's retest from the training system's feed
 * (spec §9.3) and evaluate it (spec §9.1):
 *   - a partial retest (any variable unrecorded, or no retest at
 *     all in the feed) leaves the window `evaluating` — a partial
 *     retest is never scored as nothing-improved;
 *   - fewer than the required complete weeks → `not_payable`, the
 *     work leg recorded with the member's own count;
 *   - any one variable improved → `not_payable`, the progress leg
 *     recorded with the improved variable named;
 *   - both legs pass → `claimable`: the claim clock runs from the
 *     retest result for the DP-6 config length, and the payout is
 *     fixed from the tier held AT THE RETEST (DP-3) — cycle members
 *     at the cycle price, annual members at the annual per-cycle
 *     value. A flat retest with progressing logs still pays in
 *     full; the disagreement is the window's cross-check flag,
 *     which the monthly close lists — it never blocks the claim.
 */
export function recordMembershipRetest(
  book: MembershipGuaranteeBook, person: Person, windowId: string,
  feed: MembershipWindowFeed, cfg: Cfg = C,
): MembershipGuaranteeWindow {
  const win = book.windows[windowId];
  if (!win) throw new Error(`unknown membership guarantee window ${windowId}`);
  if (win.state !== "open" && win.state !== "evaluating") {
    throw new Error(`window ${windowId} is ${win.state} — a settled verdict is never re-evaluated`);
  }
  const m = membershipOf(person);
  win.baseline_ref = feed.baseline_ref;
  win.retest_ref = feed.retest_ref;
  win.variables = feed.variables;
  win.complete_weeks = feed.complete_weeks;
  win.log_progress = feed.log_progress;

  const partial = feed.retest_ref === null || feed.retest_at === null
    || feed.variables.length === 0 || feed.variables.some((v) => v.retest === null);
  if (partial) {
    win.state = "evaluating";
    return win;
  }

  const retestAt = ms(feed.retest_at as string);
  if (feed.complete_weeks < cfg.membership_guarantee_complete_weeks) {
    win.state = "not_payable";
    win.failing_leg = "work";
    return win;
  }
  const improved = feed.variables.find((v) => variableImproved(v));
  if (improved) {
    win.state = "not_payable";
    win.failing_leg = "progress";
    win.improved_variable = improved.name;
    return win;
  }
  win.state = "claimable";
  win.claim_opens_at = feed.retest_at;
  win.claim_closes_at = iso(retestAt + cfg.membership_guarantee_claim_days * DAY_MS);
  win.payout_tier = m.tier;
  win.payout_amount = m.billing_form === "annual"
    ? membershipTier(m.tier).annual_cycle_value
    : membershipTier(m.tier).cycle_price;
  win.cross_check_flag = feed.log_progress === true;
  return win;
}

/** Bring a window up to date for `now`: an open window past its
 *  close with no retest recorded is `no_retest` (no credit, no
 *  flag — §9.2); a claimable window past its claim close is
 *  `closed_unclaimed` (DP-6). */
export function syncMembershipGuaranteeWindow(
  win: MembershipGuaranteeWindow, now: number,
): MembershipGuaranteeWindow {
  if (win.state === "open" && now >= ms(win.closes_at)) {
    win.state = "no_retest";
  } else if (win.state === "claimable" && win.claim_closes_at && now > ms(win.claim_closes_at)) {
    win.state = "closed_unclaimed";
  }
  return win;
}

/** DP-5's default at a membership ending: a window still `open`
 *  closes unclaimed (the guarantee is a membership benefit
 *  evaluated over membership windows); a window already `claimable`
 *  survives as credit on the account (§7.3) and is untouched here. */
export function closeOpenGuaranteeWindowsAtEnding(
  book: MembershipGuaranteeBook, personId: string, now: number,
): MembershipGuaranteeWindow[] {
  const closed: MembershipGuaranteeWindow[] = [];
  for (const win of Object.values(book.windows)) {
    if (win.person_id !== personId) continue;
    if (win.state === "open" || win.state === "evaluating") {
      win.state = "closed_unclaimed";
      closed.push(win);
    }
    void now;
  }
  return closed;
}

/**
 * The member's one tap (spec §9.1): a claimable window issues
 * exactly one membership-guarantee credit through the ledger's
 * issuance layer (S4), keyed to the window so it pays once, at the
 * amount fixed at evaluation. No provider refund is created under
 * any outcome — the membership guarantee is never cash. Annual
 * members: the credit extends paid-through time by one cycle
 * (spec §4's annual rule). The claim survives a membership ending
 * (§7.3/§9.7): nothing here requires an active membership — DP-8's
 * bridge_free member claims on the same terms, at their tier price.
 */
export function claimMembershipGuarantee(
  r: Registry, book: MembershipGuaranteeBook, personId: string, windowId: string, now: number,
): { window: MembershipGuaranteeWindow; credit: CreditEntry } {
  const person = getPerson(r, personId);
  const win = book.windows[windowId];
  if (!win || win.person_id !== personId) throw new Error(`unknown membership guarantee window ${windowId}`);
  syncMembershipGuaranteeWindow(win, now);
  if (win.state !== "claimable") {
    throw new Error(`window ${windowId} is ${win.state} — only a claimable window claims`);
  }
  const existing = creditBySource(person, "membership_guarantee", win.window_id);
  if (existing) {
    // Idempotent, like every issuance path: the tap pays once.
    win.state = "claimed";
    win.claimed_at = win.claimed_at ?? iso(now);
    win.credit_id = existing.credit_id;
    return { window: win, credit: existing };
  }
  const amount = win.payout_amount as number;
  const credit = issueCredit(r, person, {
    type: "membership_guarantee",
    amount,
    reason: `Your membership guarantee: you did the work and your retest showed no change, so one cycle ($${amount}) is yours as credit.`,
    source_ref: win.window_id,
  }, now);
  win.state = "claimed";
  win.claimed_at = iso(now);
  win.credit_id = credit.credit_id;
  const m = person.membership;
  if (m && m.billing_form === "annual") {
    // §9.6 F5-5: the annual member's credit extends paid-through
    // time by the cycle it buys (spec §4: annuals extend
    // paid-through by the time bought).
    const base = m.paid_through_at ? ms(m.paid_through_at) : now;
    m.paid_through_at = iso(Math.max(base, now) + CYCLE_MS);
  }
  return { window: win, credit };
}

/** §9.4's lines for a window. The claimable line is the spec's
 *  sentence; the not-payable lines name only what the member's own
 *  numbers support. The no-improvement encouragement screen's copy
 *  is Gavin material, OWED (DP-7) — nothing here substitutes for
 *  it. */
export function guaranteeWindowSurface(win: MembershipGuaranteeWindow, cfg: Cfg = C): string {
  switch (win.state) {
    case "claimable":
    case "claimed":
      return "You did the work and your retest numbers didn't move — one cycle is on us, as credit on your account.";
    case "not_payable":
      if (win.failing_leg === "progress") {
        return `Your retest shows progress — ${win.improved_variable} is better than when you started.`;
      }
      return `The guarantee needs ${cfg.membership_guarantee_complete_weeks} complete weeks — your log shows ${win.complete_weeks ?? 0}. Your next window is already running.`;
    case "no_retest":
      return "This window closed without a retest, so there is nothing to claim on it — your next window is already running.";
    case "closed_unclaimed":
      return "This window's claim time has closed — your next window is already running.";
    default:
      return "Your guarantee window is running — the retest at the end of it is what counts.";
  }
}

/**
 * The cross-check flags this book hands the monthly close
 * (spec §9.3): for every window whose flat retest paid (or stands
 * claimable) while the logs showed progress — the flag lists, the
 * claim is unaffected. Shaped as the close's own flag type and
 * keyed to the membership's enrolment purchase, so the close lists
 * them beside its own through its external-flags input, exactly as
 * it lists the shelf's.
 */
export function membershipGuaranteeCloseFlags(
  book: MembershipGuaranteeBook, r: Registry, periodStart: string, periodEnd: string,
): { purchase_id: string; claim_id: string; note: string }[] {
  const out: { purchase_id: string; claim_id: string; note: string }[] = [];
  for (const win of Object.values(book.windows)) {
    if (!win.cross_check_flag) continue;
    if (win.state !== "claimable" && win.state !== "claimed") continue;
    const at = win.claim_opens_at;
    if (!at || at < periodStart || at >= periodEnd) continue;
    const person = r.persons[win.person_id];
    const purchaseId = person?.membership?.enrolment_purchase_id ?? person?.purchases[0]?.purchase_id;
    if (!purchaseId) continue;
    out.push({
      purchase_id: purchaseId,
      claim_id: win.window_id,
      note: "Membership guarantee: the retest was flat and the claim stands, while the training logs show progress — quiet review flag only; the claim pays in full either way.",
    });
  }
  return out;
}
