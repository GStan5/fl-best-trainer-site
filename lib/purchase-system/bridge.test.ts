// S3 tests — the bridge: entitlements + credit basis/window (spec
// §5.2–§5.4; criteria 9, 10, 11, 12). The grant step is keyed to the
// purchase record and retryable; the credit window opens on the
// buyer's first retest result; existing-member mechanics convert the
// next three cycle charges in order.
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/bridge.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  completeStarter, completeTrial, createAccount, createRegistry,
  downloadGuide, iso, startStarter, startTrial,
} from "./spine";
import { checkout, refundPurchase } from "./resolver";
import {
  chooseFreeSidePlan, grantBridgeEntitlements, openCreditWindowAtFirstRetest,
  premiumMonthsEnd, redeemBridgeCredit, syncHostUnlocks,
} from "./bridge";
import { materializeCycles, membershipActiveAt, startMembership, syncMembershipState } from "./membership";
import {
  claimGuarantee, createGuaranteeBook, evaluateGuarantee, type TrainingEvidence,
} from "./guarantee";
import { FilePurchaseStore } from "./store";
import type { EntitlementRow, Person, PurchaseRecord, Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

const rowOf = (buy: PurchaseRecord, kind: EntitlementRow["kind"]) =>
  buy.entitlements.find((x) => x.kind === kind) ?? null;

/** An account holder with no door behind them: buys at list. */
const listBuyer = (r: Registry, email: string, at = T0) => {
  const p = createAccount(r, `acct-${email}`, email, at);
  p.window = null; p.lock = null;
  return p;
};

const grant = (r: Registry, p: Person, buy: PurchaseRecord, at: number) =>
  grantBridgeEntitlements(r, p.person_id, buy.purchase_id, at);

// ——— Criterion 9: the bridge at the doors ———

test("list-door package purchase: the full bridge lands — premium months, banked side plan, host unlock, bridge membership", () => {
  const r = createRegistry();
  const p = listBuyer(r, "a@example.com");
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  assert.equal(buy.door, "list");
  const res = grant(r, p, buy, T0);

  assert.equal(rowOf(buy, "premium_months")?.state, "active");
  const side = rowOf(buy, "free_side_plan");
  assert.equal(side?.state, "banked"); // banked until chosen at onboarding
  assert.equal(side?.plan_id, null);
  assert.equal(rowOf(buy, "host_unlock")?.state, "active");

  // No membership existed: §5.4 creates it, premium, bridge_free.
  const m = p.membership;
  assert.ok(m);
  assert.equal(m.state, "bridge_free");
  assert.equal(m.tier, "top");
  assert.equal(m.cycles.length, 3);
  for (const c of m.cycles) {
    assert.equal(c.covered_by, "bridge");
    assert.equal(c.charge_amount, 0);
    assert.equal(c.bridge_purchase_id, buy.purchase_id);
  }
  assert.equal(res.premium_months_end, iso(T0 + 84 * DAY)); // 3 cycles of premium time
  assert.equal(premiumMonthsEnd(p, buy), iso(T0 + 84 * DAY));

  // The basis is the amount paid, waiting on the first retest.
  assert.equal(buy.credit_basis, 1200);
  assert.equal(buy.credit_state, "pending_retest");
  assert.ok(buy.events.some((e) => e.type === "bridge_granted"));
});

test("program-only at the window door: premium months and a $463 basis — and NO free side plan", () => {
  const r = createRegistry();
  const p = createAccount(r, "acct-b", "b@example.com", T0); // window opens at the door
  const buy = checkout(r, p.person_id, "program_only", "card-1", T0 + DAY).purchase;
  assert.equal(buy.door, "window");
  assert.equal(buy.amount_paid, 463);
  grant(r, p, buy, T0 + DAY);
  assert.equal(rowOf(buy, "premium_months")?.state, "active");
  assert.equal(rowOf(buy, "free_side_plan"), null); // package doors only
  assert.equal(buy.credit_basis, 463); // what was paid — never the $900 list
});

test("every door grants the same bridge; the basis is always the amount actually paid", () => {
  // Window package — $763.
  {
    const r = createRegistry();
    const p = createAccount(r, "acct-w", "w@example.com", T0);
    const buy = checkout(r, p.person_id, "package", "card-1", T0 + DAY).purchase;
    assert.equal(buy.door, "window");
    grant(r, p, buy, T0 + DAY);
    assert.equal(buy.credit_basis, 763);
    assert.equal(rowOf(buy, "free_side_plan")?.state, "banked");
    assert.equal(p.membership?.cycles.filter((c) => c.covered_by === "bridge").length, 3);
  }
  // Completer (standalone Starter road) — $651. The $149 paid for
  // Starter is NOT re-credited: the basis is the completer amount.
  {
    const r = createRegistry();
    const p = createAccount(r, "acct-c", "c@example.com", T0);
    startStarter(r, p, T0, "standalone");
    completeStarter(r, p, T0 + DAY);
    const buy = checkout(r, p.person_id, "package", "card-1", T0 + 2 * DAY).purchase;
    assert.equal(buy.door, "completer");
    assert.equal(buy.amount_paid, 651);
    grant(r, p, buy, T0 + 2 * DAY);
    assert.equal(buy.credit_basis, 651);
    assert.equal(rowOf(buy, "premium_months")?.state, "active");
  }
  // Promo — $999.
  {
    const r = createRegistry();
    downloadGuide(r, "promo@example.com", T0 + 10 * DAY); // window opens, lapses unused
    const p = createAccount(r, "acct-promo", "promo@example.com", new Date("2027-01-05T15:00:00Z").getTime());
    const at = new Date("2027-01-05T15:00:00Z").getTime();
    const buy = checkout(r, p.person_id, "package", "card-1", at).purchase;
    assert.equal(buy.door, "promo");
    assert.equal(buy.amount_paid, 999);
    grant(r, p, buy, at);
    assert.equal(buy.credit_basis, 999);
    assert.equal(rowOf(buy, "free_side_plan")?.state, "banked");
  }
});

// ——— Criterion 10: the trial path lands with the window-package composition ———

test("trial-path purchases (early buy and 48-hour return) land with the window-package composition", () => {
  // Early buy during the trial, at the armed lock.
  {
    const r = createRegistry();
    const p = createAccount(r, "acct-t1", "t1@example.com", T0);
    startTrial(r, p, T0 + DAY);
    const buy = checkout(r, p.person_id, "package", "card-1", T0 + 2 * DAY).purchase;
    assert.equal(buy.door, "trial_lock");
    grant(r, p, buy, T0 + 2 * DAY);
    assert.equal(rowOf(buy, "premium_months")?.state, "active");
    assert.equal(rowOf(buy, "free_side_plan")?.state, "banked"); // the package row, not program-only's
    assert.equal(buy.credit_basis, 763);
  }
  // The 48-hour return after finishing.
  {
    const r = createRegistry();
    const p = createAccount(r, "acct-t2", "t2@example.com", T0);
    startTrial(r, p, T0 + DAY);
    completeTrial(r, p, T0 + 29 * DAY);
    const buy = checkout(r, p.person_id, "package", "card-1", T0 + 30 * DAY).purchase;
    assert.equal(buy.door, "trial_lock");
    grant(r, p, buy, T0 + 30 * DAY);
    assert.equal(rowOf(buy, "free_side_plan")?.state, "banked");
    assert.equal(buy.credit_basis, 763);
  }
});

// ——— The grant step is a step: distinct, keyed, retryable ———

test("granting twice grants once: the retry is a no-op and nothing double-covers", () => {
  const r = createRegistry();
  const p = listBuyer(r, "retry@example.com");
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  const first = grant(r, p, buy, T0);
  assert.deepEqual(first.granted_kinds, ["premium_months", "free_side_plan", "host_unlock"]);
  const rowsAfterFirst = buy.entitlements.length;

  const second = grant(r, p, buy, T0 + DAY);
  assert.deepEqual(second.granted_kinds, []);
  assert.deepEqual(second.already_granted_kinds, ["premium_months", "free_side_plan", "host_unlock"]);
  assert.equal(buy.entitlements.length, rowsAfterFirst);
  assert.equal(p.membership?.cycles.filter((c) => c.covered_by === "bridge").length, 3);
  assert.equal(buy.events.filter((e) => e.type === "bridge_granted").length, 1);
});

test("the grant step refuses a refunded purchase", () => {
  const r = createRegistry();
  const p = listBuyer(r, "refund@example.com");
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  refundPurchase(r, p.person_id, buy.purchase_id, T0 + DAY);
  assert.throws(() => grant(r, p, buy, T0 + DAY), /refunded/);
});

// ——— Criterion 11: the credit window ———

test("the window opens at the first retest, not before; its close is the config 90 days, past the premium months", () => {
  const r = createRegistry();
  const p = listBuyer(r, "win@example.com");
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  grant(r, p, buy, T0);
  assert.equal(buy.credit_state, "pending_retest");
  assert.equal(buy.credit_window_opens_at, null);

  assert.equal(openCreditWindowAtFirstRetest(p, buy, iso(T0 + 42 * DAY)), true);
  assert.equal(buy.credit_window_opens_at, iso(T0 + 42 * DAY));
  assert.equal(buy.credit_window_closes_at, iso(T0 + 132 * DAY)); // opens + 90 (D2, from config)
  assert.equal(buy.credit_state, "open");
  // Idempotent: a second recording changes nothing.
  assert.equal(openCreditWindowAtFirstRetest(p, buy, iso(T0 + 50 * DAY)), false);
  assert.equal(buy.credit_window_opens_at, iso(T0 + 42 * DAY));
});

test("the window's computed close never precedes the end of the free premium months — the floor binds", () => {
  const r = createRegistry();
  // An existing premium member whose next cycle starts 20 days after
  // the purchase: the grant's premium time ends at purchase + 104d.
  const p = createAccount(r, "acct-floor", "floor@example.com", T0 - 8 * DAY);
  p.window = null; p.lock = null;
  startMembership(r, p, "top", T0 - 8 * DAY);
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  const res = grant(r, p, buy, T0);
  assert.equal(res.premium_months_end, iso(T0 + 104 * DAY));
  // A retest 10 days in would compute a close at +100d — before the
  // premium months end. The floor extends it to +104d.
  openCreditWindowAtFirstRetest(p, buy, iso(T0 + 10 * DAY));
  assert.equal(buy.credit_window_closes_at, iso(T0 + 104 * DAY));
});

const full = (n: number) => Array.from({ length: n }, () => ({ prescribedSets: 9, loggedSets: 9, boundaryStop: false }));
const VARS = [
  { direction: "higher_better" as const, floor: null },
  { direction: "higher_better" as const, floor: null },
  { direction: "higher_better" as const, floor: null },
];
const evidence = (retest: TrainingEvidence["retest"]): TrainingEvidence => ({
  baselineRecorded: true, blockSessions: full(12), retest,
});

test("the guarantee machinery opens the window when it records the first retest — whatever the verdict", () => {
  const r = createRegistry();
  const p = listBuyer(r, "trig@example.com");
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  grant(r, p, buy, T0);
  const book = createGuaranteeBook();
  // Progress was made (no claim) — the window still opens: the credit
  // is the buyer's bridge, not a guarantee outcome.
  const ev = evidence({
    submittedAt: iso(T0 + 42 * DAY), isFirstRetest: true,
    variables: VARS, baseline: [6, 20, 30], retest: [6, 21, 30],
  });
  assert.equal(evaluateGuarantee(book, p, buy.purchase_id, ev, T0 + 42 * DAY).status, "progress_made");
  assert.equal(buy.credit_state, "open");
  assert.equal(buy.credit_window_opens_at, iso(T0 + 42 * DAY));

  // A LATER retest opens nothing.
  const r2 = createRegistry();
  const p2 = listBuyer(r2, "late@example.com");
  const buy2 = checkout(r2, p2.person_id, "package", "card-1", T0).purchase;
  grant(r2, p2, buy2, T0);
  const ev2 = evidence({
    submittedAt: iso(T0 + 42 * DAY), isFirstRetest: false,
    variables: VARS, baseline: [6, 20, 30], retest: [6, 20, 30],
  });
  evaluateGuarantee(createGuaranteeBook(), p2, buy2.purchase_id, ev2, T0 + 42 * DAY);
  assert.equal(buy2.credit_state, "pending_retest");
});

test("bridge credit redeems only from an open window, recorded against the annual purchase", () => {
  const r = createRegistry();
  const p = listBuyer(r, "redeem@example.com");
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  grant(r, p, buy, T0);
  assert.throws(() => redeemBridgeCredit(r, p.person_id, buy.purchase_id, "purchase-annual-1", T0 + DAY), /pending_retest/);
  openCreditWindowAtFirstRetest(p, buy, iso(T0 + 42 * DAY));
  redeemBridgeCredit(r, p.person_id, buy.purchase_id, "purchase-annual-1", T0 + 50 * DAY);
  assert.equal(buy.credit_state, "redeemed");
  const ev = buy.events.find((e) => e.type === "credit_redeemed");
  assert.ok(ev && ev.reason.includes("purchase-annual-1"));
  assert.throws(() => redeemBridgeCredit(r, p.person_id, buy.purchase_id, "purchase-annual-1", T0 + 51 * DAY), /redeemed/);
});

// ——— Criterion 12 + §5.4: existing-member mechanics ———

test("an existing premium member: the next three cycle charges convert to bridge-covered, in order, tenure untouched", () => {
  const r = createRegistry();
  const p = createAccount(r, "acct-m", "m@example.com", T0 - 10 * DAY);
  p.window = null; p.lock = null;
  const m = startMembership(r, p, "top", T0 - 10 * DAY);
  materializeCycles(m, T0 + 100 * DAY);
  // Cycle 0 is in flight (charged at its start, before the purchase);
  // cycles 1–3 are the next three charges.
  assert.equal(m.cycles[0].covered_by, "member");

  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  assert.equal(buy.door, "list");
  const tenureBefore = { ...m.tenure };
  grant(r, p, buy, T0);

  assert.equal(m.state, "active"); // conversion, not a new membership
  for (const idx of [1, 2, 3]) {
    const c = m.cycles[idx];
    assert.equal(c.covered_by, "bridge");
    assert.equal(c.charge_amount, 0);
    assert.equal(c.bridge_purchase_id, buy.purchase_id);
    assert.ok(c.reason.includes("bridge grant"), "the grant is the recorded reason");
  }
  assert.equal(m.cycles[0].covered_by, "member"); // the in-flight charge stands
  assert.equal(m.cycles[0].charge_amount, 196);
  materializeCycles(m, T0 + 130 * DAY);
  assert.equal(m.cycles[4].covered_by, "member"); // billing resumes after the three
  assert.equal(m.cycles[4].charge_amount, 196);
  assert.deepEqual(m.tenure, tenureBefore); // tenure counting is unchanged by the bridge
});

test("D3: a lower-tier member's free months land as premium time; their own tier resumes after", () => {
  const r = createRegistry();
  const p = createAccount(r, "acct-core", "core@example.com", T0 - 40 * DAY);
  p.window = null; p.lock = null;
  const m = startMembership(r, p, "core", T0 - 40 * DAY);
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  grant(r, p, buy, T0);
  const converted = m.cycles.filter((c) => c.bridge_purchase_id === buy.purchase_id);
  assert.equal(converted.length, 3);
  for (const c of converted) {
    assert.equal(c.tier, "top"); // premium time, though the member is core
    assert.equal(c.tier_price, 196);
    assert.equal(c.charge_amount, 0);
  }
  assert.equal(m.tier, "core"); // the member's own tier never changed
  materializeCycles(m, T0 + 140 * DAY);
  const after = m.cycles[m.cycles.length - 1];
  assert.equal(after.tier, "core");
  assert.equal(after.charge_amount, 97);
});

test("D3: a lapsed member reactivates on premium bridge time, and lapses again when it runs out", () => {
  const r = createRegistry();
  const p = createAccount(r, "acct-lapsed", "lapsed@example.com", T0 - 100 * DAY);
  p.window = null; p.lock = null;
  const m = startMembership(r, p, "top", T0 - 100 * DAY);
  m.state = "lapsed"; // the lapse itself is a billing-surface event, not modelled in this slice
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  const res = grant(r, p, buy, T0);

  assert.equal(m.state, "bridge_free");
  const fresh = m.cycles.filter((c) => c.bridge_purchase_id === buy.purchase_id);
  assert.equal(fresh.length, 3);
  assert.ok(fresh.every((c) => c.tier === "top" && c.charge_amount === 0));
  assert.equal(fresh[0].starts_at, iso(T0)); // the lapsed gap is never tiled
  assert.equal(res.premium_months_end, iso(T0 + 84 * DAY));
  assert.equal(membershipActiveAt(m, T0 + 40 * DAY), true);
  assert.equal(syncMembershipState(m, T0 + 90 * DAY), "lapsed");
  assert.equal(membershipActiveAt(m, T0 + 90 * DAY), false);
});

test("a non-member's bridge membership lapses when the bridge runs out — no silent paid billing (§5.4)", () => {
  const r = createRegistry();
  const p = listBuyer(r, "nm@example.com");
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  grant(r, p, buy, T0);
  const m = p.membership;
  assert.ok(m);
  assert.equal(membershipActiveAt(m, T0 + 83 * DAY), true);
  assert.equal(syncMembershipState(m, T0 + 90 * DAY), "lapsed");
  assert.equal(m.cycles.length, 3); // nothing generated past the bridge
});

// ——— The free side plan: choice at onboarding ———

test("the free side plan is chosen at onboarding: unowned-only, banked until chosen, never dropped", () => {
  const r = createRegistry();
  const p = listBuyer(r, "pick@example.com");
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  grant(r, p, buy, T0);

  assert.throws(() => chooseFreeSidePlan(r, p.person_id, buy.purchase_id, "not-a-plan", T0), /not on the side-plan shelf/);
  assert.equal(rowOf(buy, "free_side_plan")?.state, "banked"); // a failed pick changes nothing

  const row = chooseFreeSidePlan(r, p.person_id, buy.purchase_id, "grip", T0 + DAY);
  assert.equal(row.state, "granted");
  // SUPERSEDED (reconciliation slice, 2026-12-18): stored plan ids are
  // the CATALOG ids — the legacy short id "grip" is accepted at the
  // boundary and translated; what is stored is "side-plan-grip".
  assert.equal(row.plan_id, "side-plan-grip");
  assert.ok(p.referral.owned_plan_ids.includes("side-plan-grip"));
  const g = p.referral.grants.find((x) => x.source_purchase_id === buy.purchase_id);
  assert.equal(g?.plan_id, "side-plan-grip");
  assert.equal(g?.status, "granted");
  assert.throws(() => chooseFreeSidePlan(r, p.person_id, buy.purchase_id, "balance", T0 + DAY), /already granted/);

  // Program-only carries no free plan to choose.
  const r2 = createRegistry();
  const p2 = listBuyer(r2, "po@example.com");
  const buy2 = checkout(r2, p2.person_id, "program_only", "card-1", T0).purchase;
  grant(r2, p2, buy2, T0);
  assert.throws(() => chooseFreeSidePlan(r2, p2.person_id, buy2.purchase_id, "grip", T0), /package doors only/);
});

// ——— Host unlocks (§13.21) and the guarantee's closing effects ———

test("host unlocks: ownership carries them; membership-only access pauses on lapse and resumes", () => {
  // A membership-only host (never bought Flagship) with an unlock row.
  const r = createRegistry();
  const p = createAccount(r, "acct-h", "h@example.com", T0);
  const m = startMembership(r, p, "top", T0);
  const sideBuy: PurchaseRecord = {
    purchase_id: "purchase-side-1", business_id: p.business_id, account_id: p.account_ids[0],
    person_id: p.person_id, provider_transaction_id: null, purchased_at: iso(T0),
    currency: "USD", amount_paid: 249, list_price: 249, product_kind: "side_plan", door: "none",
    price_reason: "Side plan at list.", window_reference: null, payment_identity_id: "card-1",
    entitlements: [{
      entitlement_id: "entitlement-side-1", kind: "host_unlock", state: "active",
      state_history: [{ state: "active", at: iso(T0) }],
      detail: "Side-plan unlocks.", plan_id: null,
    }],
    credit_basis: null, credit_window_opens_at: null, credit_window_closes_at: null,
    credit_state: null, credit_redeemed_amount: 0, payment_composition: null, // consumption fields — this fixture spends nothing
    guarantee_state: "not_applicable", guarantee_claim_id: null,
    failure_state: null, // S6 field — this fixture record stands in no failure state
    fulfilment_state: "fulfilled", chargeback: null, // S7 field — no dispute stands on this fixture
    events: [], refunded_at: null, ownership_ended_at: null,
  };
  p.purchases.push(sideBuy);
  syncHostUnlocks(r, p, T0 + DAY);
  assert.equal(rowOf(sideBuy, "host_unlock")?.state, "active"); // membership live
  m.state = "lapsed";
  syncHostUnlocks(r, p, T0 + 2 * DAY);
  assert.equal(rowOf(sideBuy, "host_unlock")?.state, "paused"); // lapse pauses — never revokes
  m.state = "active";
  syncHostUnlocks(r, p, T0 + 3 * DAY);
  assert.equal(rowOf(sideBuy, "host_unlock")?.state, "active"); // and resumes

  // An owner's unlocks ride on ownership, not on any membership.
  const r2 = createRegistry();
  const p2 = listBuyer(r2, "own@example.com");
  const buy2 = checkout(r2, p2.person_id, "package", "card-1", T0).purchase;
  grant(r2, p2, buy2, T0);
  p2.membership = null;
  syncHostUnlocks(r2, p2, T0 + DAY);
  assert.equal(rowOf(buy2, "host_unlock")?.state, "active");
});

test("a settled guarantee claim ends the bundled rows — but the premium months stand", () => {
  const r = createRegistry();
  const p = listBuyer(r, "claim@example.com");
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  grant(r, p, buy, T0);
  chooseFreeSidePlan(r, p.person_id, buy.purchase_id, "grip", T0 + DAY);
  const book = createGuaranteeBook();
  const ev = evidence({
    submittedAt: iso(T0 + 42 * DAY), isFirstRetest: true,
    variables: VARS, baseline: [6, 20, 30], retest: [6, 20, 30], // flat: nothing improved
  });
  const claim = claimGuarantee(r, book, p.person_id, buy.purchase_id, ev, T0 + 43 * DAY);
  assert.equal(claim.status, "settled");
  assert.equal(rowOf(buy, "free_side_plan")?.state, "revoked"); // revoked with the purchase
  assert.equal(rowOf(buy, "host_unlock")?.state, "revoked");
  assert.equal(rowOf(buy, "premium_months")?.state, "active"); // membership is untouched
  assert.equal(p.referral.grants.find((g) => g.source_purchase_id === buy.purchase_id)?.status, "revoked");
});

// ——— The bridge against the store (S2's interface) ———

test("the bridge persists through the PurchaseStore: rows, cycles, and the open window survive a reload", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ps-s3-"));
  const store = new FilePurchaseStore(root);
  const reg = store.loadRegistry();
  const p = listBuyer(reg, "store@example.com");
  const buy = checkout(reg, p.person_id, "package", "card-1", T0).purchase;
  grantBridgeEntitlements(reg, p.person_id, buy.purchase_id, T0);
  chooseFreeSidePlan(reg, p.person_id, buy.purchase_id, "grip", T0 + DAY);
  openCreditWindowAtFirstRetest(p, buy, iso(T0 + 42 * DAY));
  store.saveRegistry(reg);

  const reg2 = new FilePurchaseStore(root).loadRegistry();
  const p2 = reg2.persons[p.person_id];
  const buy2 = p2.purchases.find((x) => x.purchase_id === buy.purchase_id);
  assert.ok(buy2);
  assert.equal(rowOf(buy2, "premium_months")?.state, "active");
  assert.equal(rowOf(buy2, "free_side_plan")?.plan_id, "side-plan-grip"); // catalog id (reconciliation slice — see above)
  assert.equal(buy2.credit_state, "open");
  assert.equal(buy2.credit_window_closes_at, iso(T0 + 132 * DAY));
  assert.equal(p2.membership?.state, "bridge_free");
  assert.equal(p2.membership?.cycles.filter((c) => c.covered_by === "bridge").length, 3);
  // A second save of the reloaded state must satisfy append-only.
  new FilePurchaseStore(root).saveRegistry(reg2);
});
