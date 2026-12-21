// S3 — the minimal membership-cycle surface the bridge needs.
//
// Build plan §5, item 8 named the gap plainly: criteria 11, 12 and
// spec §5.4 presuppose a membership with 4-week cycles, cycle charges
// and tenure counting, and no such model existed anywhere in the
// preview. This file builds exactly the surface those criteria read:
//
//   - a membership record per person (tier, state, anchor);
//   - cycle records, generated sequentially — each 28 days (config),
//     each carrying its tier, its price, what the member is actually
//     charged, WHO covers it (member / bridge / tenure), and a
//     one-sentence reason;
//   - bridge coverage: granted coverage converts the next charges in
//     order (§5.4) or queues as an intent that later cycles consume;
//   - tenure (Train 12, Get 4 Free): worked weeks counted from
//     TRAINING records — never from payments — banking free weeks
//     that, consumed by a cycle, shift every later charge date.
//
// It is deliberately NOT a membership product: no enrolment sale, no
// tier-change flow, no cancellation flow, no founding-cap enforcement.
// Those product flows are membership-flows.ts (spec: stan-spec-
// membership-flows-DRAFT.md, F1–F5), built ON this surface; this file
// stays what the bridge, the credit window's floor, and criterion
// 12's tenure rule stand on.

import { membershipTier, PREMIUM_TIER_ID, PURCHASE_CONFIG as C, tierDisplayName } from "./config";
import { iso, ms, nextId } from "./spine";
import type {
  MembershipCycle, MembershipRecord, MembershipState, MembershipTierId,
  Person, PurchaseRecord, Registry,
} from "./types";

const CYCLE_MS = C.membership_cycle_days * 24 * 3600_000;

// ——— Creation ———

/**
 * Start a membership on the person, anchored at `now` (the first
 * cycle starts at the anchor). One membership per person on this
 * surface. The first cycle is materialized immediately so a charge
 * record always exists from day one.
 */
export function startMembership(
  r: Registry, person: Person, tier: MembershipTierId, now: number,
): MembershipRecord {
  if (person.membership) throw new Error(`person ${person.person_id} already has a membership`);
  const m: MembershipRecord = {
    membership_id: nextId(r, "membership"),
    state: "active",
    tier,
    anchor_at: iso(now),
    reanchor_at: null,
    cycles: [],
    bridge_coverage: [],
    tenure: { worked_weeks: 0, free_weeks_banked: 0, streak_weeks: 0, free_month_earner: false },
    resume_state: null,
    created_at: iso(now),
    billing_form: "cycle",
    paid_through_at: null,
    enrolment_purchase_id: null,
    pending_tier_change: null,
    pending_cancel: null,
    ended: null,
    founding_spot_id: null,
    events: [],
  };
  person.membership = m;
  materializeCycles(m, now);
  return m;
}

// ——— Cycle generation ———

interface MaterializeOptions {
  // When pre-materializing cycles that a bridge grant is about to
  // convert, do not let generation spend the member's banked tenure
  // weeks on cycles the bridge is paying for anyway.
  consumeTenure?: boolean;
}

/**
 * Generate cycles sequentially until one covers `throughMs`. Each new
 * cycle starts where the last ended (or at the anchor / reanchor
 * floor) and is covered, in order, by: queued bridge coverage, then
 * banked tenure free weeks (a whole cycle's worth at a time), then
 * the member's own charge. Because cycles are sequential, a covered
 * cycle pushes every later charge date out by one cycle — the
 * decided "billing must shift charge dates" behaviour, for bridge
 * and tenure alike.
 */
export function materializeCycles(
  m: MembershipRecord, throughMs: number, opts: MaterializeOptions = {},
): MembershipCycle[] {
  const consumeTenure = opts.consumeTenure ?? true;
  for (;;) {
    const last = m.cycles[m.cycles.length - 1];
    let start = last ? ms(last.ends_at) : ms(m.anchor_at);
    // A reactivated (previously lapsed) membership never tiles the
    // lapsed gap: new cycles start no earlier than the reactivation.
    if (m.reanchor_at && start < ms(m.reanchor_at)) start = ms(m.reanchor_at);
    if (start > throughMs) break;
    // A bridge_free membership generates nothing past its granted
    // bridge coverage: converting to paid billing happens only under
    // the terms presented at purchase (§5.4), never by silence.
    // (Callers queue the grant's coverage BEFORE materializing, so
    // "no coverage left" here always means the bridge has run out.)
    if (
      m.state === "bridge_free"
      && !m.bridge_coverage.some((x) => x.cycles_remaining > 0)
    ) break;
    const cycle = buildCycle(m, start);
    m.cycles.push(cycle);
    if (ms(cycle.ends_at) > throughMs) break;
  }
  return m.cycles;

  function buildCycle(mem: MembershipRecord, startMs: number): MembershipCycle {
    const index = mem.cycles.length;
    const base = {
      index,
      starts_at: iso(startMs),
      ends_at: iso(startMs + CYCLE_MS),
      bridge_purchase_id: null as string | null,
    };
    // 1) Bridge coverage, in the order it was granted.
    const intent = mem.bridge_coverage.find((x) => x.cycles_remaining > 0);
    if (intent) {
      intent.cycles_remaining -= 1;
      // The months land as PREMIUM time (D3): a premium member's own
      // tier already is premium time; a lower-tier member's bridge
      // cycles deliver the premium tier for those cycles.
      const delivered: MembershipTierId = membershipTier(mem.tier).premium ? mem.tier : PREMIUM_TIER_ID;
      const t = membershipTier(delivered);
      return {
        ...base, tier: delivered, tier_price: t.cycle_price, charge_amount: 0,
        covered_by: "bridge", reason: intent.reason, bridge_purchase_id: intent.purchase_id,
      };
    }
    // 2) Earned tenure free weeks — a whole cycle at a time.
    if (consumeTenure && mem.tenure.free_weeks_banked >= C.membership_cycle_days / 7) {
      mem.tenure.free_weeks_banked -= C.membership_cycle_days / 7;
      const t = membershipTier(mem.tier);
      return {
        ...base, tier: mem.tier, tier_price: t.cycle_price, charge_amount: 0,
        covered_by: "tenure_free",
        reason: "This cycle is free — you earned it: 12 weeks of training, 4 weeks on us.",
        bridge_purchase_id: null,
      };
    }
    // 3) The member's own charge.
    const t = membershipTier(mem.tier);
    return {
      ...base, tier: mem.tier, tier_price: t.cycle_price, charge_amount: t.cycle_price,
      covered_by: "member",
      // DP-1 RULED (Decision 5, 2026-12-21): a cycle reason is the
      // member's own account record, so the tier prints its
      // customer name (own_account scope).
      reason: `Your ${tierDisplayName(t.id, "own_account")} cycle — $${t.cycle_price} every 4 weeks.`,
      bridge_purchase_id: null,
    };
  }
}

/** The cycle covering a moment, materializing first if needed. */
export function cycleAt(m: MembershipRecord, atMs: number): MembershipCycle | null {
  materializeCycles(m, atMs);
  return m.cycles.find((c) => ms(c.starts_at) <= atMs && atMs < ms(c.ends_at)) ?? null;
}

/**
 * §5.4, second bullet: a buyer with no live membership gets the
 * premium membership in state `bridge_free`, created by the grant,
 * anchored at the purchase, its granted cycles queued BEFORE the
 * first materialization so generation covers exactly them. When the
 * bridge runs out it returns to `lapsed` (resume_state) unless it has
 * converted to paid billing under the purchase terms by then.
 */
export function createBridgeMembership(
  r: Registry, person: Person, purchase: PurchaseRecord, count: number,
): MembershipRecord {
  if (person.membership) throw new Error(`person ${person.person_id} already has a membership`);
  const m: MembershipRecord = {
    membership_id: nextId(r, "membership"),
    state: "bridge_free",
    tier: PREMIUM_TIER_ID,
    anchor_at: purchase.purchased_at,
    reanchor_at: null,
    cycles: [],
    bridge_coverage: [],
    tenure: { worked_weeks: 0, free_weeks_banked: 0, streak_weeks: 0, free_month_earner: false },
    resume_state: "lapsed",
    created_at: purchase.purchased_at,
    billing_form: "cycle",
    paid_through_at: null,
    enrolment_purchase_id: null,
    pending_tier_change: null,
    pending_cancel: null,
    ended: null,
    founding_spot_id: null,
    events: [],
  };
  person.membership = m;
  queueBridgeCoverage(m, purchase, count);
  materializeCycles(m, ms(purchase.purchased_at) + count * CYCLE_MS);
  return m;
}

/**
 * D3's lapsed edge: a lapsed membership reactivates on bridge time.
 * Its old cycles stand as history; new cycles never start before
 * the reactivating purchase, and the granted coverage converts /
 * queues exactly as for an active membership. When the bridge runs
 * out, the membership returns to lapsed.
 */
export function reactivateForBridge(
  m: MembershipRecord, purchase: PurchaseRecord, resume: MembershipState = "lapsed",
): void {
  m.state = "bridge_free";
  m.resume_state = resume;
  m.reanchor_at = purchase.purchased_at;
}

// ——— Bridge coverage (§5.4) ———

export interface BridgeCoverageResult {
  converted: MembershipCycle[]; // existing future cycles now bridge-covered
  queued: number; // cycles still owed, queued as an intent for generation
  covered_ends_at: string | null; // the end of the last cycle this grant covers, once known
}

const bridgeReason = (purchase: PurchaseRecord) =>
  `Covered by the bridge grant from your Flagship purchase — 3 months of premium, on us.`;

/**
 * Land a purchase's bridge coverage on an EXISTING membership, the
 * §5.4 way: the next `count` cycle charges — cycles that start at or
 * after the purchase and are not already covered — are recorded as
 * covered by the bridge grant, in order, with the grant as their
 * reason. Cycles beyond the materialized horizon queue as an intent
 * and are covered as they generate. Converted cycles deliver premium
 * time (D3): a lower-tier member's converted cycles record the
 * premium tier; a premium member's keep their own.
 */
export function convertNextCyclesToBridge(
  m: MembershipRecord, purchase: PurchaseRecord, count: number, now: number,
): BridgeCoverageResult {
  // Make sure the horizon holds enough cycles to convert — without
  // spending tenure weeks on cycles the bridge is about to cover.
  materializeCycles(m, ms(purchase.purchased_at) + count * CYCLE_MS, { consumeTenure: false });
  const reason = bridgeReason(purchase);
  const converted: MembershipCycle[] = [];
  for (const cycle of m.cycles) {
    if (converted.length >= count) break;
    if (ms(cycle.starts_at) < ms(purchase.purchased_at)) continue; // already charged
    if (cycle.covered_by !== "member") continue; // already covered — never double-cover
    const delivered: MembershipTierId = membershipTier(m.tier).premium ? m.tier : PREMIUM_TIER_ID;
    const t = membershipTier(delivered);
    cycle.tier = delivered;
    cycle.tier_price = t.cycle_price;
    cycle.charge_amount = 0;
    cycle.covered_by = "bridge";
    cycle.reason = reason;
    cycle.bridge_purchase_id = purchase.purchase_id;
    converted.push(cycle);
  }
  const owed = count - converted.length;
  if (owed > 0) {
    m.bridge_coverage.push({ purchase_id: purchase.purchase_id, cycles_remaining: owed, reason });
    // Generate the owed cycles now, so the grant's covered time is
    // fully on record (the credit window's floor reads it) — with the
    // intent queued, generation covers them from the grant directly.
    materializeCycles(m, ms(purchase.purchased_at) + count * CYCLE_MS, { consumeTenure: false });
  }
  void now;
  const ends = coveredEndsAt(m, purchase.purchase_id);
  return { converted, queued: owed, covered_ends_at: ends };
}

/** Queue bridge coverage without converting anything yet (a
 *  membership being created for the grant, or one already running on
 *  bridge time): the cycles are covered as they generate. */
export function queueBridgeCoverage(m: MembershipRecord, purchase: PurchaseRecord, count: number): void {
  m.bridge_coverage.push({
    purchase_id: purchase.purchase_id, cycles_remaining: count, reason: bridgeReason(purchase),
  });
}

/** The moment this purchase's bridge-covered premium time ends, read
 *  from the cycle records the grant produced. Null while no covered
 *  cycle has materialized. */
export function coveredEndsAt(m: MembershipRecord, purchaseId: string): string | null {
  let end: string | null = null;
  for (const c of m.cycles) {
    if (c.bridge_purchase_id === purchaseId && (!end || ms(c.ends_at) > ms(end))) end = c.ends_at;
  }
  return end;
}

// ——— State ———

/**
 * Bring the membership's stored state up to date for `now`: bridge
 * time that has fully run out, with no paid cycle covering the
 * member, returns the membership to the state recorded for it
 * (a non-member's bridge membership returns to lapsed — §5.4's
 * "converting to paid billing only under the terms presented at
 * purchase" is a billing event, not something silence performs).
 */
export function syncMembershipState(m: MembershipRecord, now: number): MembershipState {
  if (m.state === "bridge_free") {
    materializeCycles(m, now);
    const covering = m.cycles.some((c) => ms(c.starts_at) <= now && now < ms(c.ends_at));
    const bridgeStillRunning = m.bridge_coverage.some((x) => x.cycles_remaining > 0)
      || m.cycles.some((c) => c.covered_by === "bridge" && ms(c.ends_at) > now);
    if (!covering && !bridgeStillRunning) {
      m.state = m.resume_state ?? "lapsed";
      m.resume_state = null;
    }
  }
  return m.state;
}

/** Is membership access live at `now` (a paid cycle, or bridge time,
 *  covers the member)? Read-only apart from lazy materialization. */
export function membershipActiveAt(m: MembershipRecord, now: number): boolean {
  if (m.state === "cancelled") return false;
  syncMembershipState(m, now);
  if (m.state === "lapsed") return false;
  return cycleAt(m, now) !== null;
}

// ——— Tenure: Train 12, Get 4 Free ———

/**
 * Record WORKED weeks from the training record (spec §5.4: worked-out
 * weeks are counted from training records, not payment records — this
 * function is the only door they enter by, and bridge coverage never
 * calls it). Each full set of required weeks banks the earned free
 * weeks — but only while the payout gates hold (premium tier in
 * force + Flagship owned; the decided gate). Weeks worked while the
 * gates are shut still count; they bank the moment the gates hold
 * and more weeks arrive or `applyBankedTenure` runs at generation.
 */
export function recordWorkedWeeks(r: Registry, person: Person, weeks: number, now: number): TenureRecordView {
  const m = person.membership;
  if (!m) throw new Error("tenure counts on a membership — this person has none");
  if (weeks <= 0) throw new Error("worked weeks must be positive");
  m.tenure.worked_weeks += weeks;
  m.tenure.streak_weeks += weeks; // complete weeks from the training record extend the streak (flows spec §7.3)
  bankTenure(person);
  applyBankedTenure(m, now);
  return tenureView(person);
}

function gatesHold(person: Person): boolean {
  const m = person.membership;
  if (!m) return false;
  const ownsFlagship = person.purchases.some(
    (x) => x.refunded_at === null && x.ownership_ended_at === null
      && (x.product_kind === "flagship_package" || x.product_kind === "flagship_program_only"),
  );
  return ownsFlagship && membershipTier(m.tier).premium;
}

function bankTenure(person: Person): void {
  const m = person.membership;
  if (!m) return;
  while (m.tenure.worked_weeks >= C.tenure_worked_weeks_required && gatesHold(person)) {
    m.tenure.worked_weeks -= C.tenure_worked_weeks_required;
    m.tenure.free_weeks_banked += C.tenure_free_weeks_earned;
    m.tenure.free_month_earner = true; // the label is earned with the first banked payout, and survives (flows spec §7.3)
  }
}

/**
 * Run the tenure banking pass WITHOUT recording new weeks — the
 * landing half of DP-4 (membership-flows spec §6.2/§11): weeks a
 * member worked while the payout gates were shut (e.g. on the core
 * tier) sit in worked_weeks as earned-but-unlanded; when the member
 * is next on the top tier with Flagship owned — a tier change
 * applying at its boundary is the named moment — the banking pass
 * converts them and the banked weeks land. Nothing is dropped and
 * nothing lands early: this only runs the same gates recordWorkedWeeks
 * runs, at a moment the gates newly hold.
 */
export function settleTenureBanking(person: Person, now: number): void {
  const m = person.membership;
  if (!m) return;
  bankTenure(person);
  applyBankedTenure(m, now);
}

/**
 * Spend banked free weeks by INSERTING a free cycle ahead of the
 * earliest not-yet-started member-paid cycle: that cycle and every
 * later one charge one cycle later — the decided "billing must shift
 * charge dates", applied to records that already exist. Free weeks
 * are added time, never a skipped slot, so the tiling stays
 * contiguous and the membership's paid-through date moves out.
 * (Cycles not yet materialized consume the bank at generation,
 * where the same insertion happens naturally in sequence.)
 */
export function applyBankedTenure(m: MembershipRecord, now: number): void {
  const weeksPerCycle = C.membership_cycle_days / 7;
  for (;;) {
    if (m.tenure.free_weeks_banked < weeksPerCycle) return;
    const idx = m.cycles.findIndex(
      (c) => c.covered_by === "member" && ms(c.starts_at) > now,
    );
    if (idx === -1) return;
    m.tenure.free_weeks_banked -= weeksPerCycle;
    const start = ms(m.cycles[idx].starts_at);
    for (let i = idx; i < m.cycles.length; i++) {
      m.cycles[i].starts_at = iso(ms(m.cycles[i].starts_at) + CYCLE_MS);
      m.cycles[i].ends_at = iso(ms(m.cycles[i].ends_at) + CYCLE_MS);
    }
    const t = membershipTier(m.tier);
    m.cycles.splice(idx, 0, {
      index: idx,
      starts_at: iso(start),
      ends_at: iso(start + CYCLE_MS),
      tier: m.tier,
      tier_price: t.cycle_price,
      charge_amount: 0,
      covered_by: "tenure_free",
      reason: "This cycle is free — you earned it: 12 weeks of training, 4 weeks on us.",
      bridge_purchase_id: null,
    });
    m.cycles.forEach((c, i) => { c.index = i; });
  }
}

export interface TenureRecordView {
  worked_weeks: number;
  free_weeks_banked: number;
}

export function tenureView(person: Person): TenureRecordView {
  const m = person.membership;
  if (!m) throw new Error("tenure counts on a membership — this person has none");
  return { worked_weeks: m.tenure.worked_weeks, free_weeks_banked: m.tenure.free_weeks_banked };
}
