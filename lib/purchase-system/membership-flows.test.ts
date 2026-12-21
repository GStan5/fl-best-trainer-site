// Membership product flows F1–F5 — the build of
// stan-spec-membership-flows-DRAFT.md. Every test names the spec
// criterion it proves. Config overrides are data (rows replaced in
// a copied config object), exactly the seam config.test.ts uses:
// the founding window's launch timestamp is a working-value row,
// so tests open the window by row, never by code.
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts lib/side-plan-shelf/*.ts lib/hero-flow/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/membership-flows.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { FilePurchaseStore } from "./store";
import { PURCHASE_CONFIG as BASE_CFG } from "./config";
import {
  createAccount, createRegistry, completeStarter, iso, startStarter,
} from "./spine";
import { checkout, completerPriceFor } from "./resolver";
import { grantBridgeEntitlements, chooseFreeSidePlan } from "./bridge";
import { accountStatement } from "./referral";
import { issueManualCredit } from "./ledger";
import { materializeCycles, recordWorkedWeeks } from "./membership";
import { createCheckoutBook } from "./checkout-flow";
import { createGuaranteeBook } from "./guarantee";
import { buildMonthlyClose, runReconciliation } from "./close";
import {
  FOUNDING_DOWNGRADE_WARNING, FoundingSpotUnavailableError,
  advanceMembership, cancelSurface, claimMembershipGuarantee,
  closeOpenGuaranteeWindowsAtEnding, createMembershipGuaranteeBook,
  enrolMember, enrolmentSurface, foundingEntitlement, foundingSurface,
  guaranteeWindowSurface, heldFoundingSpots, lapseMembership,
  membershipAccountView, membershipGuaranteeCloseFlags,
  openMembershipGuaranteeWindow, recordMembershipRetest, requestCancel,
  requestTierChange, resolveMembershipPrice, spendableCreditBalance,
  syncMembershipGuaranteeWindow, tenureFlowView, tierChangeSurface,
  undoCancel, undoTierChange, updateEmailAudiences,
  type EnrolmentRequest,
} from "./membership-flows";
import type { MembershipWindowFeed, Person, Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;
const CYCLE = 28 * DAY;

/** The founding window open (launched a day before T0; closes at
 *  T0 + 29 days) — a config-row override, the preview's seam. */
const FOUNDING_CFG = { ...BASE_CFG, founding_window_opens_at: iso(T0 - DAY) };
const RELEASE_CFG = { ...FOUNDING_CFG, founding_spot_release_on_end: true };

const person = (r: Registry, email: string, at = T0): Person => {
  const p = createAccount(r, `acct-${email}`, email, at);
  p.window = null; p.lock = null; // no flagship door behind these tests
  return p;
};

const enrol = (
  r: Registry, p: Person, req: Partial<EnrolmentRequest> & { tier?: EnrolmentRequest["tier"] },
  now = T0, cfg = BASE_CFG,
) => {
  const full: EnrolmentRequest = {
    road: "direct", tier: "core", billing_form: "cycle",
    payment_identity_id: "card-1", chosen_plan_id: null, ...req,
  };
  const resolved = resolveMembershipPrice(r, p, full, now, cfg);
  return enrolMember(r, p.person_id, full, resolved, now, cfg);
};

const flatFeed = (over: Partial<MembershipWindowFeed> = {}): MembershipWindowFeed => ({
  baseline_ref: "baseline-1",
  retest_ref: "retest-1",
  retest_at: iso(T0 + 84 * DAY),
  variables: [
    { name: "chair stands", direction: "higher", baseline: 10, retest: 10 },
    { name: "balance hold", direction: "higher", baseline: 20, retest: 18 },
    { name: "floor reach", direction: "lower", baseline: 6, retest: 6 },
  ],
  complete_weeks: 12,
  log_progress: false,
  ...over,
});

// ————————————————— F1 — enrolment —————————————————

test("F1-1: each road produces exactly one §5.2 purchase record and one active membership whose first cycle names the enrolment purchase", () => {
  // R1 cycle
  {
    const r = createRegistry();
    const p = person(r, "r1c@example.com");
    const { purchase, membership } = enrol(r, p, { tier: "core" });
    assert.equal(p.purchases.length, 1);
    assert.equal(purchase.product_kind, "membership_cycle");
    assert.equal(purchase.door, "none");
    assert.equal(purchase.amount_paid, 97);
    assert.equal(purchase.price_reason, purchase.price_reason); // verbatim field present
    assert.ok(purchase.price_reason.length > 0);
    assert.equal(purchase.guarantee_state, "not_applicable");
    assert.equal(purchase.credit_basis, null);
    assert.equal(membership.state, "active");
    assert.equal(membership.enrolment_purchase_id, purchase.purchase_id);
    assert.ok(membership.cycles[0].reason.includes(purchase.purchase_id) || membership.cycles[0].reason.includes("started with this purchase"));
    assert.equal(membership.cycles[0].covered_by, "member");
    assert.equal(membership.cycles[0].charge_amount, 97);
  }
  // R1 annual
  {
    const r = createRegistry();
    const p = person(r, "r1a@example.com");
    const { purchase, membership } = enrol(r, p, { tier: "top", billing_form: "annual" });
    assert.equal(p.purchases.length, 1);
    assert.equal(purchase.product_kind, "membership_annual");
    assert.equal(purchase.amount_paid, 2166);
    assert.equal(membership.billing_form, "annual");
    assert.equal(membership.paid_through_at, iso(T0 + 13 * CYCLE));
    assert.equal(membership.cycles[0].charge_amount, 2166);
  }
  // R2
  {
    const r = createRegistry();
    const p = person(r, "r2@example.com");
    const { purchase, membership } = enrol(r, p, { road: "starter_first_month", tier: "top" });
    assert.equal(p.purchases.length, 1);
    assert.equal(purchase.amount_paid, 37);
    assert.equal(membership.state, "active");
    assert.equal(membership.tier, "top");
  }
  // R3
  {
    const r = createRegistry();
    const p = person(r, "r3@example.com");
    const { purchase, membership } = enrol(r, p, { road: "side_plan_first_month", tier: "top", chosen_plan_id: "side-plan-grip" });
    assert.equal(p.purchases.length, 1);
    assert.equal(purchase.amount_paid, 49);
    assert.equal(membership.state, "active");
  }
});

test("F1-2: R2 records $37 as the first premium month, grants Starter, and locks the $763/$463 completer pair", () => {
  const r = createRegistry();
  const p = person(r, "r2b@example.com");
  const { purchase } = enrol(r, p, { road: "starter_first_month", tier: "top" });
  assert.equal(purchase.amount_paid, 37);
  assert.equal(p.starter?.via, "premium_first_month");
  const row = purchase.entitlements.find((e) => e.kind === "program_ownership");
  assert.equal(row?.state, "active");
  // No surface calls $37 Starter's price.
  const surfaces = [
    purchase.price_reason,
    ...enrolmentSurface(resolveMembershipPrice(r, person(r, "fresh@example.com"), {
      road: "starter_first_month", tier: "top", billing_form: "cycle", payment_identity_id: "card-9",
    }, T0)),
    ...accountStatement(p, T0).purchase_lines.map((l) => l.reason),
  ].join("\n");
  assert.ok(!/starter'?s price/i.test(surfaces), "no surface may call $37 Starter's price");
  assert.ok(!surfaces.includes("$37 is the price of Starter"));
  // The completer pair is the membership pair, never the standalone pair.
  completeStarter(r, p, T0 + DAY);
  assert.equal(completerPriceFor(p, "package"), 763);
  assert.equal(completerPriceFor(p, "program_only"), 463);
});

test("F1-2 edge: a second R2 attempt resolves as a plain premium enrolment — Starter is never sold twice", () => {
  const r = createRegistry();
  const p = person(r, "r2twice@example.com");
  startStarter(r, p, T0, "standalone"); // already holds Starter
  const resolved = resolveMembershipPrice(r, p, {
    road: "starter_first_month", tier: "top", billing_form: "cycle", payment_identity_id: "card-1",
  }, T0);
  assert.equal(resolved.road, "direct");
  assert.equal(resolved.price, 196);
});

test("F1-3: R3's side plan is a grant on the purchase, not a purchase; the $49 is the month's price", () => {
  const r = createRegistry();
  const p = person(r, "r3b@example.com");
  const { purchase } = enrol(r, p, { road: "side_plan_first_month", tier: "top", chosen_plan_id: "grip" });
  assert.equal(p.purchases.length, 1); // the grant created no second purchase
  assert.equal(purchase.amount_paid, 49);
  const grant = p.referral.grants.find((g) => g.source_purchase_id === purchase.purchase_id);
  assert.ok(grant);
  assert.equal(grant?.plan_id, "side-plan-grip"); // available + unowned → granted
  assert.equal(grant?.banked, false);
  assert.ok(p.referral.owned_plan_ids.includes("side-plan-grip"));
  const row = purchase.entitlements.find((e) => e.kind === "free_side_plan");
  assert.equal(row?.state, "granted");

  // A plan that cannot be granted (parked on the shelf) banks instead.
  const r2 = createRegistry();
  const p2 = person(r2, "r3c@example.com");
  const res2 = enrol(r2, p2, { road: "side_plan_first_month", tier: "top", chosen_plan_id: "floor-get-up" });
  const grant2 = p2.referral.grants.find((g) => g.source_purchase_id === res2.purchase.purchase_id);
  assert.equal(grant2?.banked, true);
  assert.equal(grant2?.plan_id, null);
  assert.equal(res2.purchase.entitlements.find((e) => e.kind === "free_side_plan")?.state, "banked");
});

test("F1-4: enrolling over a bridge_free membership never re-bills bridge-covered time", () => {
  const r = createRegistry();
  const p = person(r, "bridge@example.com");
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  grantBridgeEntitlements(r, p.person_id, buy.purchase_id, T0);
  const m = p.membership;
  assert.ok(m);
  assert.equal(m?.state, "bridge_free");
  const before = m!.cycles.map((c) => `${c.index}:${c.covered_by}:${c.charge_amount}`);
  assert.ok(before.every((s) => s.includes(":bridge:0")));

  const { membership, converted_bridge_membership } = enrol(r, p, { tier: "top" }, T0 + 7 * DAY);
  assert.equal(converted_bridge_membership, true);
  assert.equal(membership.state, "active");
  const after = membership.cycles.map((c) => `${c.index}:${c.covered_by}:${c.charge_amount}`);
  assert.deepEqual(after.slice(0, before.length), before); // bridge cycles stand, in order
  const firstPaid = membership.cycles.find((c) => c.covered_by === "member");
  assert.ok(firstPaid);
  assert.ok((firstPaid?.starts_at ?? "") >= membership.cycles[2].ends_at); // only from the first uncovered cycle
});

test("F1-5: no enrolment completes at a door price — a live window, lock, or promo never moves a membership price", () => {
  const r = createRegistry();
  // Inside the January promo window, with a first-week window open:
  const t = new Date("2027-01-05T15:00:00Z").getTime();
  const p = createAccount(r, "acct-door", "door@example.com", t); // account creation opens the window
  assert.ok(p.window);
  const resolved = resolveMembershipPrice(r, p, {
    road: "direct", tier: "core", billing_form: "cycle", payment_identity_id: "card-1",
  }, t);
  assert.equal(resolved.price, 97);
  assert.match(resolved.reason, /bills \$97 every 4 weeks/);
  // The flagship resolver, same person, same moment, DOES see the doors:
  // the membership resolver's blindness is deliberate, not an accident.
  const r2 = createRegistry();
  const p2 = person(r2, "r3door@example.com");
  assert.ok(p2.window === null);
  const resolvedR3 = resolveMembershipPrice(r2, p2, {
    road: "side_plan_first_month", tier: "top", billing_form: "cycle", payment_identity_id: "card-1",
  }, T0);
  assert.equal(resolvedR3.price, 49);
});

test("F1 edge: a second concurrent enrolment is refused — one person, one membership", () => {
  const r = createRegistry();
  const p = person(r, "twice@example.com");
  enrol(r, p, { tier: "core" });
  assert.throws(() => enrol(r, p, { tier: "top" }), /already holds an active membership/);
  assert.equal(p.purchases.length, 1);
});

// ————————————————— F2 — tier changes —————————————————

test("F2-1: an upgrade lands at the boundary — no charge, no delivery change before it", () => {
  const r = createRegistry();
  const p = person(r, "up@example.com");
  const { membership: m } = enrol(r, p, { tier: "core" });
  const purchasesBefore = p.purchases.length;
  requestTierChange(r, p.person_id, "top", T0 + 5 * DAY);
  assert.equal(m.tier, "core"); // recorded, not applied
  assert.equal(m.pending_tier_change?.to_tier, "top");
  assert.equal(m.pending_tier_change?.effective_at, iso(T0 + CYCLE));
  assert.equal(p.purchases.length, purchasesBefore); // no charge at the change
  assert.equal(membershipAccountView(p, T0 + 6 * DAY).premium_layers_on, false);

  const actions = advanceMembership(r, p.person_id, T0 + CYCLE + DAY);
  assert.ok(actions.includes("tier_change_applied"));
  assert.equal(m.tier, "top");
  assert.equal(m.pending_tier_change, null);
  const boundary = m.cycles.find((c) => c.starts_at === iso(T0 + CYCLE));
  assert.equal(boundary?.tier, "top");
  assert.equal(boundary?.charge_amount, 196);
  assert.match(boundary?.reason ?? "", /tier change took effect/);
  assert.equal(m.cycles[0].charge_amount, 97); // the cycle already paid for is untouched
});

test("F2-2: a downgrade keeps premium delivery to the boundary, then bills $97; nothing delivered is revoked", () => {
  const r = createRegistry();
  const p = person(r, "down@example.com");
  const { membership: m } = enrol(r, p, { tier: "top" });
  requestTierChange(r, p.person_id, "core", T0 + 5 * DAY);
  assert.equal(membershipAccountView(p, T0 + 6 * DAY).premium_layers_on, true); // paid for, still running
  advanceMembership(r, p.person_id, T0 + CYCLE + DAY);
  assert.equal(m.tier, "core");
  const boundary = m.cycles.find((c) => c.starts_at === iso(T0 + CYCLE));
  assert.equal(boundary?.charge_amount, 97);
  assert.equal(m.cycles[0].charge_amount, 196); // the top-tier cycle delivered stands
});

test("F2-3: undoing a pending change leaves cycles, delivery, and billing as if it was never requested", () => {
  const r = createRegistry();
  const p = person(r, "undo@example.com");
  const { membership: m } = enrol(r, p, { tier: "core" });
  const control = createRegistry();
  const pc = person(control, "control@example.com");
  const { membership: mc } = enrol(control, pc, { tier: "core" });

  requestTierChange(r, p.person_id, "top", T0 + 5 * DAY);
  undoTierChange(r, p.person_id, T0 + 6 * DAY);
  materializeCycles(m, T0 + 90 * DAY);
  materializeCycles(mc, T0 + 90 * DAY);
  assert.deepEqual(m.cycles, mc.cycles);
  assert.equal(m.tier, mc.tier);
  assert.equal(m.pending_tier_change, null);
  assert.equal(p.purchases.length, pc.purchases.length);
});

test("F2-4: a founding downgrade cannot complete without the warning sentence on the confirmation surface", () => {
  const r = createRegistry();
  const p = person(r, "founder@example.com");
  enrol(r, p, { tier: "founding" }, T0, FOUNDING_CFG);
  const surface = tierChangeSurface(p, "core");
  assert.equal(surface.requires_founding_warning, true);
  assert.ok(surface.lines.includes(FOUNDING_DOWNGRADE_WARNING));
  assert.throws(() => requestTierChange(r, p.person_id, "core", T0 + DAY), /founding warning sentence/);
  assert.throws(
    () => requestTierChange(r, p.person_id, "core", T0 + DAY, { confirmation_text: "some other words" }),
    /founding warning sentence/,
  );
  const m = requestTierChange(r, p.person_id, "core", T0 + DAY, { confirmation_text: FOUNDING_DOWNGRADE_WARNING });
  assert.equal(m.pending_tier_change?.to_tier, "core");
});

test("F2-5: tenure counting is identical across a tier change; weeks earned on core are earned-but-unlanded, then land on top", () => {
  const r = createRegistry();
  const p = person(r, "tenure@example.com");
  const { membership: m } = enrol(r, p, { tier: "core" });
  checkout(r, p.person_id, "package", "card-1", T0); // Flagship owned; tier is the shut gate
  recordWorkedWeeks(r, p, 12, T0 + DAY);
  const before = tenureFlowView(p);
  assert.equal(before.worked_weeks, 12); // counted, exactly as S3 counts them
  assert.equal(before.free_weeks_banked, 0); // not banked on core
  assert.equal(before.free_weeks_earned_unlanded, 4); // recorded as earned-but-unlanded (DP-4)

  requestTierChange(r, p.person_id, "top", T0 + 5 * DAY);
  assert.equal(tenureFlowView(p).worked_weeks, before.worked_weeks); // the change itself counts nothing
  advanceMembership(r, p.person_id, T0 + CYCLE + DAY);
  const after = tenureFlowView(p);
  assert.equal(after.free_weeks_earned_unlanded, 0); // landed, not dropped
  materializeCycles(m, T0 + 120 * DAY); // generation spends the bank on the next cycle
  assert.ok(m.cycles.some((c) => c.covered_by === "tenure_free")); // the free cycle is on the record
});

test("F2-6: an annual tier change waits for the renewal — no mid-period charge, refund, or form conversion", () => {
  const r = createRegistry();
  const p = person(r, "annual@example.com");
  const { membership: m } = enrol(r, p, { tier: "core", billing_form: "annual" });
  requestTierChange(r, p.person_id, "top", T0 + 30 * DAY);
  assert.equal(m.pending_tier_change?.effective_at, iso(T0 + 13 * CYCLE));
  const purchasesBefore = p.purchases.length;
  advanceMembership(r, p.person_id, T0 + 100 * DAY); // mid-period: nothing happens
  assert.equal(m.tier, "core");
  assert.equal(p.purchases.length, purchasesBefore);
  advanceMembership(r, p.person_id, T0 + 13 * CYCLE + DAY); // the renewal boundary
  assert.equal(m.tier, "top");
  assert.equal(m.billing_form, "annual"); // never converted
  assert.equal(p.purchases.length, purchasesBefore); // the change itself charges nothing
});

// ————————————————— F3 — cancellation, lapse, return —————————————————

const richMember = (r: Registry, email: string) => {
  const p = person(r, email);
  const { membership: m } = enrol(r, p, { tier: "top" });
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase; // owns Flagship
  grantBridgeEntitlements(r, p.person_id, buy.purchase_id, T0);
  chooseFreeSidePlan(r, p.person_id, buy.purchase_id, "grip", T0);
  issueManualCredit(r, p.person_id, {
    amount: 25, reason: "A goodwill credit for the trouble with your start date.",
    authority: { tier: "desk", issued_by: "support-desk", ticket_ref: "ticket-1" },
  }, T0);
  recordWorkedWeeks(r, p, 12, T0 + DAY); // banks 4, sets the label, streak 12
  return { p, m, buy };
};

test("F3-1: after a cancel takes effect — ownership stands, no unlock is revoked, delivery and premium layers stop, no further charge", () => {
  const r = createRegistry();
  const { p, m } = richMember(r, "cancel@example.com");
  requestCancel(r, p.person_id, T0 + 5 * DAY);
  advanceMembership(r, p.person_id, T0 + CYCLE + DAY);
  assert.equal(m.state, "cancelled");
  const view = membershipAccountView(p, T0 + CYCLE + DAY);
  assert.ok(view.ownership.length > 0);
  assert.ok(view.ownership.every((o) => o.state === "active")); // owned plans stay owned
  assert.ok(view.unlocks.every((u) => u.state !== "revoked")); // an ending never revokes an unlock
  assert.equal(view.delivery_on, false);
  assert.equal(view.premium_layers_on, false);
  const cyclesAtEnd = m.cycles.length;
  advanceMembership(r, p.person_id, T0 + 300 * DAY);
  assert.equal(m.cycles.length, cyclesAtEnd); // billing stopped: nothing more is generated or charged
  assert.ok(p.referral.owned_plan_ids.includes("side-plan-grip")); // the owned side plan stands
});

test("F3-1b: unlocks that stood on the membership alone pause at the ending — never revoked", () => {
  const r = createRegistry();
  const p = person(r, "pause@example.com");
  const { purchase } = enrol(r, p, { tier: "top" });
  // A host-unlock row standing on the membership purchase: its host
  // is the membership, so the ending pauses it (§13.21).
  purchase.entitlements.push({
    entitlement_id: "entitlement-test-host", kind: "host_unlock", state: "active",
    state_history: [{ state: "active", at: iso(T0) }],
    detail: "Side-plan unlocks — live while the host is active.", plan_id: null,
  });
  lapseMembership(r, p.person_id, T0 + 40 * DAY);
  const view = membershipAccountView(p, T0 + 40 * DAY);
  assert.deepEqual(view.unlocks, [{ purchase_id: purchase.purchase_id, state: "paused" }]);
});

test("F3-2: a lapse reaches the identical survival state as a cancel — the only difference is the cause", () => {
  const r1 = createRegistry();
  const a = richMember(r1, "same1@example.com");
  requestCancel(r1, a.p.person_id, T0 + 5 * DAY);
  advanceMembership(r1, a.p.person_id, T0 + CYCLE + DAY);

  const r2 = createRegistry();
  const b = richMember(r2, "same2@example.com");
  lapseMembership(r2, b.p.person_id, T0 + CYCLE + DAY);

  const va = membershipAccountView(a.p, T0 + CYCLE + DAY);
  const vb = membershipAccountView(b.p, T0 + CYCLE + DAY);
  assert.deepEqual(
    { ...va, membership_state: undefined }, { ...vb, membership_state: undefined },
  );
  assert.equal(a.m.ended?.cause, "cancelled");
  assert.equal(b.m.ended?.cause, "lapsed");
});

test("F3-3: credit, tenure progress, and the earner label are identical across the ending; the streak alone resets; a claimable guarantee survives", () => {
  const r = createRegistry();
  const { p, m } = richMember(r, "survive@example.com");
  const book = createMembershipGuaranteeBook();
  const win = openMembershipGuaranteeWindow(book, p, T0);
  recordMembershipRetest(book, p, win.window_id, flatFeed());
  assert.equal(win.state, "claimable");

  const creditsBefore = structuredClone(p.credits);
  const tenureBefore = { ...m.tenure };
  requestCancel(r, p.person_id, T0 + 5 * DAY);
  advanceMembership(r, p.person_id, T0 + CYCLE + DAY, BASE_CFG, book);
  assert.deepEqual(p.credits, creditsBefore);
  assert.equal(m.tenure.worked_weeks, tenureBefore.worked_weeks);
  assert.equal(m.tenure.free_weeks_banked, tenureBefore.free_weeks_banked);
  assert.equal(m.tenure.free_month_earner, true);
  assert.equal(m.tenure.streak_weeks, 0); // the streak alone reset
  assert.equal(tenureBefore.streak_weeks, 12);
  // The claimable window survived the ending and still pays, as credit (§7.3).
  assert.equal(win.state, "claimable");
  const { credit } = claimMembershipGuarantee(r, book, p.person_id, win.window_id, T0 + CYCLE + 2 * DAY);
  assert.equal(credit.amount, 196);
});

test("F3-4: a returned member finds plans, credit, and tenure progress where they left them — no restoration step", () => {
  const r = createRegistry();
  const { p, m } = richMember(r, "return@example.com");
  requestCancel(r, p.person_id, T0 + 5 * DAY);
  advanceMembership(r, p.person_id, T0 + CYCLE + DAY);
  const creditBefore = spendableCreditBalance(p, T0 + CYCLE + DAY);

  const back = enrol(r, p, { tier: "core" }, T0 + 90 * DAY);
  assert.equal(back.returned, true);
  assert.equal(m.state, "active");
  const view = membershipAccountView(p, T0 + 90 * DAY);
  assert.ok(view.ownership.some((o) => o.kind === "flagship_package" && o.state === "active"));
  assert.ok(p.referral.owned_plan_ids.includes("side-plan-grip"));
  assert.equal(back.resolved.credit_on_account, creditBefore); // the summary shows the surviving credit
  assert.equal(m.tenure.free_month_earner, true);
});

test("F3-5: owned-plan update audiences and membership-content audiences are distinct lists", () => {
  const r = createRegistry();
  const active = richMember(r, "aud-active@example.com");
  const gone = richMember(r, "aud-gone@example.com");
  requestCancel(r, gone.p.person_id, T0 + 5 * DAY);
  advanceMembership(r, gone.p.person_id, T0 + CYCLE + DAY);
  const plain = person(r, "aud-plain@example.com");
  enrol(r, plain, { tier: "core" }); // member, owns no plans

  const aud = updateEmailAudiences(r, T0 + CYCLE + DAY);
  assert.ok(aud.owned_plan_updates.includes(active.p.person_id));
  assert.ok(aud.owned_plan_updates.includes(gone.p.person_id)); // lapsed/cancelled owners still get plan updates
  assert.ok(!aud.owned_plan_updates.includes(plain.person_id));
  assert.ok(aud.membership_content_updates.includes(active.p.person_id));
  assert.ok(aud.membership_content_updates.includes(plain.person_id));
  assert.ok(!aud.membership_content_updates.includes(gone.p.person_id)); // membership content stops at the ending
});

test("F3 edge: a cancel is reversible until the boundary, and a bridge_free cancel leaves the flagship purchase untouched", () => {
  const r = createRegistry();
  const { p, m } = richMember(r, "undo-cancel@example.com");
  requestCancel(r, p.person_id, T0 + 5 * DAY);
  undoCancel(r, p.person_id, T0 + 6 * DAY);
  assert.equal(m.pending_cancel, null);
  advanceMembership(r, p.person_id, T0 + CYCLE + DAY);
  assert.equal(m.state, "active");

  const r2 = createRegistry();
  const p2 = person(r2, "bridgecancel@example.com");
  const buy = checkout(r2, p2.person_id, "package", "card-1", T0).purchase;
  grantBridgeEntitlements(r2, p2.person_id, buy.purchase_id, T0);
  const purchasesBefore = structuredClone(p2.purchases);
  requestCancel(r2, p2.person_id, T0 + DAY);
  const bm = p2.membership;
  assert.ok(bm?.pending_cancel);
  assert.ok((bm?.pending_cancel?.effective_at ?? "") <= iso(T0 + 3 * CYCLE)); // no later than the bridge months' end
  advanceMembership(r2, p2.person_id, T0 + 3 * CYCLE + DAY);
  assert.equal(bm?.state, "cancelled");
  assert.deepEqual(p2.purchases, purchasesBefore); // the flagship purchase and its entitlements are untouched
});

// ————————————————— F4 — founding cap —————————————————

const founder = (r: Registry, email: string, cfg = FOUNDING_CFG, at = T0) => {
  const p = person(r, email);
  return { p, ...enrol(r, p, { tier: "founding" }, at, cfg) };
};

test("F4-1: the 20th founding enrolment holds a spot; the 21st is offered $196 and can never settle at $92", () => {
  const r = createRegistry();
  for (let i = 0; i < 19; i++) founder(r, `f${i}@example.com`);
  assert.equal(heldFoundingSpots(r).length, 19);

  // Two buyers resolve the founding price while one spot remains.
  const p20 = person(r, "f20@example.com");
  const req: EnrolmentRequest = {
    road: "direct", tier: "founding", billing_form: "cycle", payment_identity_id: "card-1",
  };
  const resolved20 = resolveMembershipPrice(r, p20, req, T0, FOUNDING_CFG);
  const p21 = person(r, "f21@example.com");
  const resolved21 = resolveMembershipPrice(r, p21, req, T0, FOUNDING_CFG);
  assert.equal(resolved20.price, 92);
  assert.equal(resolved21.price, 92);

  enrolMember(r, p20.person_id, req, resolved20, T0, FOUNDING_CFG); // spot 20 settles
  assert.equal(heldFoundingSpots(r).length, 20);

  // The 21st buyer's $92 summary cannot be honoured: fail closed.
  assert.throws(
    () => enrolMember(r, p21.person_id, req, resolved21, T0, FOUNDING_CFG),
    FoundingSpotUnavailableError,
  );
  assert.equal(p21.purchases.length, 0); // never silently charged $196, never charged at all
  assert.equal(p21.membership, null);

  // And a fresh resolution offers the regular top tier with its own reason.
  const offered = resolveMembershipPrice(r, p21, req, T0, FOUNDING_CFG);
  assert.equal(offered.tier, "top");
  assert.equal(offered.price, 196);
  assert.match(offered.reason, /founding spots are gone/);
});

test("F4-2: after the 30-day window closes, founding is not an entitled price even with spots unfilled", () => {
  const r = createRegistry();
  founder(r, "early@example.com");
  const late = T0 + 31 * DAY; // window opened at T0-1d and ran 30 days
  const p = person(r, "late@example.com", late);
  const ent = foundingEntitlement(r, late, FOUNDING_CFG);
  assert.equal(ent.entitled, false);
  assert.equal(ent.window_open, false);
  const resolved = resolveMembershipPrice(r, p, {
    road: "direct", tier: "founding", billing_form: "cycle", payment_identity_id: "card-1",
  }, late, FOUNDING_CFG);
  assert.equal(resolved.tier, "top");
  assert.equal(resolved.price, 196);
  // The reason states the true cause: the window has closed —
  // not that the spots are gone (they were never filled).
  assert.match(resolved.reason, /founding offer window has closed/);
  assert.doesNotMatch(resolved.reason, /spots are gone/);
});

test("F4-3: a Grand Slam founder-price enrolment creates no spot and moves no count", () => {
  const r = createRegistry();
  const p = person(r, "slam@example.com");
  p.grand_slam_founder = true;
  const before = heldFoundingSpots(r).length;
  // No window open at all in the default config — the Grand Slam
  // price is not the founding offer and does not pass the cap.
  const { purchase, membership } = enrol(r, p, { tier: "founding" });
  assert.equal(purchase.amount_paid, 92);
  assert.equal(membership.tier, "founding");
  assert.equal(membership.founding_spot_id, null);
  assert.equal(heldFoundingSpots(r).length, before);
  assert.equal(r.founding_spots.length, 0);
});

test("F4-4: the spot-release rule is the DP-2 config flag — both settings pass their own test", () => {
  // Default (flag off): the spot retires; the pool never refills.
  {
    const r = createRegistry();
    const { p, membership: m } = founder(r, "retire@example.com");
    requestCancel(r, p.person_id, T0 + DAY);
    advanceMembership(r, p.person_id, T0 + CYCLE + DAY, FOUNDING_CFG);
    assert.equal(m.state, "cancelled");
    assert.equal(r.founding_spots[0].state, "retired");
    assert.equal(foundingEntitlement(r, T0 + CYCLE + DAY, FOUNDING_CFG).taken_count, 1);
  }
  // Flag on: the spot releases and a later buyer can take it.
  {
    const r = createRegistry();
    for (let i = 0; i < 20; i++) founder(r, `pool${i}@example.com`, RELEASE_CFG);
    assert.equal(foundingEntitlement(r, T0, RELEASE_CFG).entitled, false);
    const first = r.persons[Object.keys(r.persons)[0]];
    requestCancel(r, first.person_id, T0 + DAY);
    advanceMembership(r, first.person_id, T0 + CYCLE, RELEASE_CFG); // the cancel's boundary, inside the window
    assert.equal(r.founding_spots.find((s) => s.person_id === first.person_id)?.state, "released");
    const ent = foundingEntitlement(r, T0 + CYCLE, RELEASE_CFG);
    assert.equal(ent.entitled, true); // the released place is back in the pool
  }
});

test("F4-6: the founding-closed reason states the true cause — not opened, closed, and only at the cap, spots gone", () => {
  const req: EnrolmentRequest = {
    road: "direct", tier: "founding", billing_form: "cycle", payment_identity_id: "card-1",
  };
  // Window never opened (the default config: the launch row is unset).
  {
    const r = createRegistry();
    const p = person(r, "unopened@example.com");
    const resolved = resolveMembershipPrice(r, p, req, T0);
    assert.equal(resolved.tier, "top");
    assert.match(resolved.reason, /founding window has not opened yet/);
    assert.doesNotMatch(resolved.reason, /spots are gone/);
    assert.match(foundingSurface(r, T0).join("\n"), /founding window has not opened yet/);
  }
  // Window opened and closed again (FOUNDING_CFG's window ends at T0 + 29 days).
  {
    const r = createRegistry();
    const p = person(r, "closed@example.com");
    assert.match(foundingSurface(r, T0 + 40 * DAY, FOUNDING_CFG).join("\n"), /founding offer window has closed/);
    const resolved = resolveMembershipPrice(r, p, req, T0 + 40 * DAY, FOUNDING_CFG);
    assert.match(resolved.reason, /founding offer window has closed/);
    assert.doesNotMatch(resolved.reason, /spots are gone/);
  }
  // Window open, cap actually exhausted: the spots-gone line, and only there.
  {
    const r = createRegistry();
    for (let i = 0; i < 20; i++) founder(r, `cap${i}@example.com`);
    assert.match(foundingSurface(r, T0, FOUNDING_CFG).join("\n"), /founding spots are gone/);
  }
});

test("F4-5: no founding surface prints a spot count, a Grand Slam price, or a spot-release outcome", () => {
  const r = createRegistry();
  founder(r, "surface@example.com");
  const text = [
    ...foundingSurface(r, T0, FOUNDING_CFG),
    ...foundingSurface(r, T0 + 40 * DAY, FOUNDING_CFG),
  ].join("\n");
  assert.ok(!/grand slam/i.test(text));
  assert.ok(!/\b20\b|\bspots? (left|remain|free|open)\b/i.test(text));
  assert.ok(!/releas|return(s|ed)? to the pool|freed up/i.test(text));
});

// ————————————————— F5 — guarantee evaluation —————————————————

test("F5-1: 12 complete weeks and a flat retest is claimable; one tap issues exactly one cycle credit at the member's tier", () => {
  const r = createRegistry();
  const p = person(r, "claim@example.com");
  enrol(r, p, { tier: "top" });
  const book = createMembershipGuaranteeBook();
  const win = openMembershipGuaranteeWindow(book, p, T0);
  recordMembershipRetest(book, p, win.window_id, flatFeed());
  assert.equal(win.state, "claimable");
  assert.equal(win.payout_amount, 196);
  assert.equal(win.claim_closes_at, iso(T0 + 84 * DAY + 30 * DAY)); // DP-6 default: 30 days from the result

  const { credit } = claimMembershipGuarantee(r, book, p.person_id, win.window_id, T0 + 90 * DAY);
  assert.equal(credit.type, "membership_guarantee");
  assert.equal(credit.amount, 196);
  assert.equal(credit.source_ref, win.window_id);
  assert.equal(win.state, "claimed");
  assert.throws(() => claimMembershipGuarantee(r, book, p.person_id, win.window_id, T0 + 91 * DAY), /only a claimable window/);
  assert.equal(p.credits.filter((c) => c.type === "membership_guarantee").length, 1); // paid once
});

test("F5-2: any one variable improved is not payable — the progress leg is recorded and no credit can ever issue", () => {
  const r = createRegistry();
  const p = person(r, "progress@example.com");
  enrol(r, p, { tier: "core" });
  const book = createMembershipGuaranteeBook();
  const win = openMembershipGuaranteeWindow(book, p, T0);
  recordMembershipRetest(book, p, win.window_id, flatFeed({
    variables: [
      { name: "chair stands", direction: "higher", baseline: 10, retest: 12 },
      { name: "balance hold", direction: "higher", baseline: 20, retest: 20 },
      { name: "floor reach", direction: "lower", baseline: 6, retest: 6 },
    ],
  }));
  assert.equal(win.state, "not_payable");
  assert.equal(win.failing_leg, "progress");
  assert.equal(win.improved_variable, "chair stands");
  assert.match(guaranteeWindowSurface(win), /chair stands is better than when you started/);
  assert.throws(() => claimMembershipGuarantee(r, book, p.person_id, win.window_id, T0 + 90 * DAY), /only a claimable window/);
  assert.equal(p.credits.filter((c) => c.type === "membership_guarantee").length, 0);
});

test("F5-3: fewer than 12 complete weeks is not payable — the work leg is recorded with the member's own count; no override path", () => {
  const r = createRegistry();
  const p = person(r, "short@example.com");
  enrol(r, p, { tier: "top" });
  const book = createMembershipGuaranteeBook();
  const win = openMembershipGuaranteeWindow(book, p, T0);
  recordMembershipRetest(book, p, win.window_id, flatFeed({ complete_weeks: 9 }));
  assert.equal(win.state, "not_payable");
  assert.equal(win.failing_leg, "work");
  assert.match(guaranteeWindowSurface(win), /your log shows 9/);
  assert.throws(() => claimMembershipGuarantee(r, book, p.person_id, win.window_id, T0 + 90 * DAY), /only a claimable window/);
  assert.equal(p.credits.length, 0);
});

test("F5-4: progressing logs with a flat retest still pay in full — and the monthly close lists the cross-check flag", () => {
  const r = createRegistry();
  const p = person(r, "flag@example.com");
  const { purchase } = enrol(r, p, { tier: "top" });
  const book = createMembershipGuaranteeBook();
  const win = openMembershipGuaranteeWindow(book, p, T0);
  recordMembershipRetest(book, p, win.window_id, flatFeed({ log_progress: true }));
  assert.equal(win.state, "claimable"); // the flag never blocks the claim
  assert.equal(win.cross_check_flag, true);
  const { credit } = claimMembershipGuarantee(r, book, p.person_id, win.window_id, T0 + 90 * DAY);
  assert.equal(credit.amount, 196); // paid in full

  const flags = membershipGuaranteeCloseFlags(book, r, "2026-12-01T00:00:00Z", "2027-04-01T00:00:00Z");
  assert.equal(flags.length, 1);
  assert.equal(flags[0].purchase_id, purchase.purchase_id);
  assert.equal(flags[0].claim_id, win.window_id);

  const close = buildMonthlyClose(
    createCheckoutBook(), r, createGuaranteeBook(),
    {
      period_start: "2026-12-01T00:00:00Z", period_end: "2027-04-01T00:00:00Z",
      settlements: [], shelf_cross_check_flags: flags,
    },
    runReconciliation(createCheckoutBook(), r, [], T0 + 90 * DAY),
    T0 + 90 * DAY,
  );
  assert.ok(close.cross_check_flags.some((f) => f.claim_id === win.window_id));
});

test("F5-5: an annual member's claim pays the annual per-cycle value and extends paid-through by one cycle", () => {
  const r = createRegistry();
  const p = person(r, "annualclaim@example.com");
  const { membership: m } = enrol(r, p, { tier: "top", billing_form: "annual" });
  const paidThroughBefore = m.paid_through_at;
  const book = createMembershipGuaranteeBook();
  const win = openMembershipGuaranteeWindow(book, p, T0);
  recordMembershipRetest(book, p, win.window_id, flatFeed());
  assert.equal(win.payout_amount, 166.62);
  const { credit } = claimMembershipGuarantee(r, book, p.person_id, win.window_id, T0 + 90 * DAY);
  assert.equal(credit.amount, 166.62);
  assert.equal(m.paid_through_at, iso((paidThroughBefore ? new Date(paidThroughBefore).getTime() : 0) + CYCLE));
});

test("F5-6: guarantee credit and tenure free weeks landing in the same window both land, neither reduced", () => {
  const r = createRegistry();
  const p = person(r, "both@example.com");
  const { membership: m } = enrol(r, p, { tier: "top" });
  checkout(r, p.person_id, "package", "card-1", T0); // Flagship owned (the tenure gate)
  recordWorkedWeeks(r, p, 12, T0 + DAY);
  assert.equal(m.tenure.free_weeks_banked, 4);
  const book = createMembershipGuaranteeBook();
  const win = openMembershipGuaranteeWindow(book, p, T0);
  recordMembershipRetest(book, p, win.window_id, flatFeed());
  const { credit } = claimMembershipGuarantee(r, book, p.person_id, win.window_id, T0 + 90 * DAY);
  assert.equal(credit.amount, 196); // the full cycle, unreduced
  materializeCycles(m, T0 + 120 * DAY);
  assert.ok(m.cycles.some((c) => c.covered_by === "tenure_free")); // the free weeks landed too
});

test("F5-7: a window with no retest closes as no_retest — no credit, no flag — and the next window opens on schedule", () => {
  const r = createRegistry();
  const p = person(r, "noretest@example.com");
  enrol(r, p, { tier: "core" });
  const book = createMembershipGuaranteeBook();
  const win = openMembershipGuaranteeWindow(book, p, T0);
  syncMembershipGuaranteeWindow(win, T0 + 84 * DAY + 1);
  assert.equal(win.state, "no_retest");
  assert.equal(win.cross_check_flag, false);
  assert.equal(p.credits.length, 0);
  const next = openMembershipGuaranteeWindow(book, p, T0 + 84 * DAY);
  assert.equal(next.window_index, 1);
  assert.equal(next.state, "open");
});

test("F5 edge: a partial retest waits in evaluating — it is never scored as nothing-improved", () => {
  const r = createRegistry();
  const p = person(r, "partial@example.com");
  enrol(r, p, { tier: "top" });
  const book = createMembershipGuaranteeBook();
  const win = openMembershipGuaranteeWindow(book, p, T0);
  recordMembershipRetest(book, p, win.window_id, flatFeed({
    variables: [
      { name: "chair stands", direction: "higher", baseline: 10, retest: 10 },
      { name: "balance hold", direction: "higher", baseline: 20, retest: null },
    ],
  }));
  assert.equal(win.state, "evaluating");
  assert.throws(() => claimMembershipGuarantee(r, book, p.person_id, win.window_id, T0 + 90 * DAY), /only a claimable window/);
});

test("F5/DP-5 + DP-8: an open window closes unclaimed at an ending; a bridge_free member's claimable window pays at their tier price", () => {
  // DP-5
  const r = createRegistry();
  const p = person(r, "dp5@example.com");
  enrol(r, p, { tier: "core" });
  const book = createMembershipGuaranteeBook();
  const win = openMembershipGuaranteeWindow(book, p, T0);
  const closed = closeOpenGuaranteeWindowsAtEnding(book, p.person_id, T0 + 40 * DAY);
  assert.deepEqual(closed.map((w) => w.window_id), [win.window_id]);
  assert.equal(win.state, "closed_unclaimed");

  // DP-8: never paid a cycle — the bridge membership's window pays
  // one cycle at the tier price as credit.
  const r2 = createRegistry();
  const p2 = person(r2, "dp8@example.com");
  const buy = checkout(r2, p2.person_id, "package", "card-1", T0).purchase;
  grantBridgeEntitlements(r2, p2.person_id, buy.purchase_id, T0);
  assert.equal(p2.membership?.state, "bridge_free");
  const book2 = createMembershipGuaranteeBook();
  const win2 = openMembershipGuaranteeWindow(book2, p2, T0);
  recordMembershipRetest(book2, p2, win2.window_id, flatFeed());
  assert.equal(win2.state, "claimable");
  assert.equal(win2.payout_amount, 196); // premium tier price, though no cycle was ever paid
  const { credit } = claimMembershipGuarantee(r2, book2, p2.person_id, win2.window_id, T0 + 90 * DAY);
  assert.equal(credit.amount, 196);
});

test("F5/DP-3: the payout follows the tier held at the retest, not the tier held at the claim", () => {
  const r = createRegistry();
  const p = person(r, "dp3@example.com");
  enrol(r, p, { tier: "core" });
  const book = createMembershipGuaranteeBook();
  const win = openMembershipGuaranteeWindow(book, p, T0);
  recordMembershipRetest(book, p, win.window_id, flatFeed()); // retest while on core
  assert.equal(win.payout_amount, 97);
  requestTierChange(r, p.person_id, "top", T0 + 85 * DAY);
  advanceMembership(r, p.person_id, T0 + CYCLE + 85 * DAY);
  const { credit } = claimMembershipGuarantee(r, book, p.person_id, win.window_id, T0 + 100 * DAY);
  assert.equal(credit.amount, 97); // the cycle the member would actually be credited
});

// ————————————————— Persistence: the flows' records ride the S2 store —————————————————

test("store: founding spots, pending changes, and the flows' membership fields persist through the durable store", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ps-flows-"));
  const store = new FilePurchaseStore(root);
  const reg = store.loadRegistry();
  const p = person(reg, "persist@example.com");
  enrol(reg, p, { tier: "founding" }, T0, FOUNDING_CFG);
  requestTierChange(reg, p.person_id, "top", T0 + DAY, { confirmation_text: FOUNDING_DOWNGRADE_WARNING });
  store.saveRegistry(reg);

  const reg2 = new FilePurchaseStore(root).loadRegistry();
  const p2 = reg2.persons[p.person_id];
  assert.equal(reg2.founding_spots.length, 1);
  assert.equal(reg2.founding_spots[0].state, "held");
  assert.equal(reg2.founding_spots[0].person_id, p.person_id);
  assert.equal(p2.membership?.tier, "founding");
  assert.equal(p2.membership?.founding_spot_id, reg2.founding_spots[0].spot_id);
  assert.equal(p2.membership?.pending_tier_change?.to_tier, "top");
  assert.equal(p2.membership?.enrolment_purchase_id, p.purchases[0].purchase_id);
  assert.equal(p2.grand_slam_founder, false);
});

// ————————————————— Surfaces: the DP-1 + plain-language scan —————————————————

test("surfaces: no flows surface prints a tier customer name, an internal token, or tenancy wording", () => {
  const r = createRegistry();
  const p = person(r, "scan@example.com");
  const { membership: m } = enrol(r, p, { tier: "founding" }, T0, FOUNDING_CFG);
  const book = createMembershipGuaranteeBook();
  const win = openMembershipGuaranteeWindow(book, p, T0);
  recordMembershipRetest(book, p, win.window_id, flatFeed());
  const shortWin = openMembershipGuaranteeWindow(book, p, T0);
  recordMembershipRetest(book, p, shortWin.window_id, flatFeed({ complete_weeks: 3 }));

  const text = [
    ...enrolmentSurface(resolveMembershipPrice(r, person(r, "s2@example.com"), {
      road: "direct", tier: "core", billing_form: "cycle", payment_identity_id: "c",
    }, T0)),
    ...enrolmentSurface(resolveMembershipPrice(r, person(r, "s3@example.com"), {
      road: "starter_first_month", tier: "top", billing_form: "cycle", payment_identity_id: "c",
    }, T0)),
    ...enrolmentSurface(resolveMembershipPrice(r, person(r, "s4@example.com"), {
      road: "side_plan_first_month", tier: "top", billing_form: "cycle", payment_identity_id: "c",
    }, T0)),
    ...tierChangeSurface(p, "core").lines,
    ...tierChangeSurface(p, "top").lines,
    ...cancelSurface(p, T0 + DAY),
    ...foundingSurface(r, T0, FOUNDING_CFG),
    guaranteeWindowSurface(win),
    guaranteeWindowSurface(shortWin),
    "Your membership has ended — your plans, your credit, and your numbers are all still here whenever you come back.",
    "Welcome back — your plans, credit, and progress are right where you left them.",
    "Your change is undone — your membership carries on as it was.",
    ...m.cycles.map((c) => c.reason),
  ].join("\n");

  // The DP-1 name ban that used to be scanned here is SUPERSEDED:
  // Decision 5 was ruled (and revised) on 2026-12-21 — tier names
  // now print in their ruled scopes, pinned by tier-names.test.ts.
  // What this scan still guards is the internal-token leak below.
  assert.doesNotMatch(text, /\brent(al)?\b|\blease\b/i);
  for (const token of [
    "bridge_free", "pending_tier_change", "membership_guarantee", "product_kind",
    "membership_cycle", "membership_annual", "founding_spot", "grand_slam",
    "premium_first_month", "covered_by", "not_payable", "claimable",
  ]) {
    assert.ok(!text.includes(token), `surface leaked internal token ${token}`);
  }
});
