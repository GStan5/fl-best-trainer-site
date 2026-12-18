// Money-interface tests (spec criteria 15, 17, 18, 19, 20, 27, and 3b):
// the shelf judges, the purchase ledger pays — these fixtures run the
// REAL purchase-system adapter against a real purchase Registry.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createAccount, createRegistry } from "../purchase-system/spine";
import { assertCreditSpendable as ledgerAssertCreditSpendable } from "../purchase-system/ledger";
import { accountStatement } from "../purchase-system/referral";
import { createCheckoutBook } from "../purchase-system/checkout-flow";
import { createGuaranteeBook } from "../purchase-system/guarantee";
import { buildMonthlyClose, runReconciliation } from "../purchase-system/close";
import type { MembershipRecord, Person, Registry } from "../purchase-system/types";
import { SHELF_CONFIG, type ShelfConfig } from "./config";
import {
  advanceInstance, chooseForGrant, claimGuarantee, createInstance, logSession,
  recordBaseline, recordRetest, redemptionChoices, ShelfRefusal,
} from "./engine";
import {
  PurchaseShelfPayments, assertCreditSpendable, monthlyCloseFlags, premiumAtFinish,
} from "./payments";
import { InMemoryShelfStore } from "./store";
import type { ShelfCatalog } from "./types";
import { FULL_LOG, catalogOf, floorRow, gripRow, sessionDays } from "./fixtures";

const DAY1 = "2027-01-04";
const addDays = (iso: string, d: number) => new Date(Date.parse(iso) + d * 86400000).toISOString().slice(0, 10);
const NOW = Date.parse("2027-01-01T00:00:00Z");

function personWith(registry: Registry, premium: boolean): Person {
  const person = createAccount(registry, `acct-${Math.random()}`, `m-${Math.random()}@example.com`, NOW);
  if (premium) {
    person.membership = {
      membership_id: "m-1", state: "active", tier: "top", anchor_at: "2027-01-01",
      reanchor_at: null, cycles: [], bridge_coverage: [],
      tenure: {} as MembershipRecord["tenure"], resume_state: null, created_at: "2027-01-01",
    } as MembershipRecord;
  }
  return person;
}

function drivenInstance(registry: Registry, premium: boolean, price = 249, config: ShelfConfig = SHELF_CONFIG) {
  const person = personWith(registry, premium);
  const row = gripRow();
  const catalog = catalogOf([row]);
  const store = new InMemoryShelfStore();
  const payments = new PurchaseShelfPayments(registry, config);
  const inst = createInstance(store, catalog, {
    person_id: person.person_id, account_id: person.account_ids[0] ?? "acct", plan_id: row.id,
    source_purchase_ref: `purchase-${person.person_id}`, price_paid: price, purchased_at: "2027-01-01",
  });
  recordBaseline(store, catalog, inst.instance_id, {
    date: DAY1, frequency_per_week: 2, values: { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 },
  });
  for (const day of sessionDays(DAY1, 8, 2)) {
    logSession(store, catalog, inst.instance_id, { date: day, via: "standalone", fields_present: FULL_LOG });
  }
  return { person, row, catalog, store, payments, inst, registry };
}

function finishDriven(x: ReturnType<typeof drivenInstance>, config: ShelfConfig = SHELF_CONFIG) {
  // Premium status at finish is read from the registry the adapter pays
  // against (§5.3.2's designed default: status at finish).
  return advanceInstance(x.store, x.catalog, x.inst.instance_id, x.payments,
    { premium_at_finish: premiumAtFinish(x.registry, x.inst.person_id), today: addDays(DAY1, 60) }, config);
}

test("criterion 15 (money half): premium finisher gets exactly one completion credit at price paid; $0 and non-premium get none", () => {
  { // premium, $249 paid
    const registry = createRegistry();
    const x = drivenInstance(registry, true, 249);
    const fin = finishDriven(x);
    assert.equal(fin.finished, true);
    assert.equal(fin.completion.issued, true);
    const entries = x.person.credits.filter((c) => c.type === "completion");
    assert.equal(entries.length, 1);
    assert.equal(entries[0].amount, 249); // price actually paid, from the purchase record — never list, never plan data
    assert.equal(entries[0].source_ref, x.inst.source_purchase_ref);
    // Finish effects fire once: advancing again issues nothing new.
    finishDriven(x);
    assert.equal(x.person.credits.filter((c) => c.type === "completion").length, 1);
  }
  { // non-premium finisher: award, no credit
    const registry = createRegistry();
    const x = drivenInstance(registry, false, 249);
    const fin = finishDriven(x);
    assert.equal(fin.award_earned, true);
    assert.equal(fin.completion.issued, false);
    assert.equal(x.person.credits.length, 0);
  }
  { // $0 grant finisher (premium): the Written Fix earns, no credit entry
    const registry = createRegistry();
    const x = drivenInstance(registry, true, 0);
    const fin = finishDriven(x);
    assert.equal(fin.award_earned, true);
    assert.equal(fin.completion.issued, false);
    assert.equal(x.person.credits.length, 0);
  }
});

function claimSetup(premium: boolean, config: ShelfConfig = SHELF_CONFIG) {
  const registry = createRegistry();
  const x = drivenInstance(registry, premium, 249, config);
  finishDriven(x, config);
  const r = recordRetest(x.store, x.catalog, x.inst.instance_id, {
    at: `${addDays(DAY1, 57)}T10:00:00Z`,
    values: { right_hold_seconds: 20, left_hold_seconds: 19, two_hand_hold_seconds: 30 }, // nothing improved
    last_counted_session_at: `${addDays(DAY1, 52)}T10:00:00Z`,
  });
  assert.deepEqual(r, { status: "recorded", verdict: "no_improvement" });
  return x;
}

test("criterion 17: the claim — one tap inside 30 days pays once; day 31 is refused by the state machine; ownership never moves", () => {
  const x = claimSetup(false);
  const ownedBefore = [...x.person.referral.owned_plan_ids];
  const out = claimGuarantee(x.store, x.catalog, x.inst.instance_id, x.payments, { date: addDays(DAY1, 57 + 29), logs_progress: false });
  assert.equal(out.entry_issued, true);
  const entries = x.person.credits.filter((c) => (c.type as string) === "side_plan_guarantee");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].amount, 249);
  assert.deepEqual(x.person.referral.owned_plan_ids, ownedBefore); // claiming changes no ownership state
  assert.throws(() => claimGuarantee(x.store, x.catalog, x.inst.instance_id, x.payments, { date: addDays(DAY1, 58), logs_progress: false }), ShelfRefusal); // already claimed
  const y = claimSetup(false);
  assert.throws(
    () => claimGuarantee(y.store, y.catalog, y.inst.instance_id, y.payments, { date: addDays(DAY1, 57 + 31), logs_progress: false }),
    ShelfRefusal, // day 31: refused by the state machine, not an operator
  );
});

test("criterion 18: no double recovery — the guarantee entry is suppressed behind the completion credit; flipping the config flips it", () => {
  const x = claimSetup(true); // premium finisher: the completion credit already returned the $249
  const out = claimGuarantee(x.store, x.catalog, x.inst.instance_id, x.payments, { date: addDays(DAY1, 60), logs_progress: false });
  assert.equal(out.entry_issued, false);
  assert.match(out.suppressed_reason ?? "", /no double recovery/);
  assert.equal(x.person.credits.filter((c) => (c.type as string) === "side_plan_guarantee").length, 0);
  // Flip the Profile config row — behaviour follows the data, no code change.
  const offConfig: ShelfConfig = { ...SHELF_CONFIG, side_plan_no_double_recovery: false };
  const y = claimSetup(true, offConfig);
  const out2 = claimGuarantee(y.store, y.catalog, y.inst.instance_id, new PurchaseShelfPayments(y.registry, offConfig), { date: addDays(DAY1, 60), logs_progress: false });
  assert.equal(out2.entry_issued, true);
});

test("criterion 19: the cross-check flag pays in full, attaches to the claim event, and surfaces in the close list", () => {
  const x = claimSetup(false);
  const out = claimGuarantee(x.store, x.catalog, x.inst.instance_id, x.payments, { date: addDays(DAY1, 60), logs_progress: true });
  assert.equal(out.entry_issued, true); // paid in full — the flag never blocks
  assert.equal(out.cross_check_flag, true);
  const flags = monthlyCloseFlags(x.store.load().events);
  assert.equal(flags.length, 1);
  assert.equal(flags[0].purchase_id, x.inst.source_purchase_ref);
});

test("criteria 20 + 3b: the promo is pure config — window rows create and remove eligibility; the credit is restricted to side plans", () => {
  const withPromo: ShelfConfig = { ...SHELF_CONFIG, promo_windows: [{ opens: "2026-12-01", closes: "2027-01-31" }] };
  { // purchase inside the window, finish within 3 months → restricted promo credit
    const registry = createRegistry();
    const x = drivenInstance(registry, false, 249, withPromo);
    const fin = finishDriven(x, withPromo);
    assert.equal(fin.promo.eligible, true);
    assert.equal(fin.promo.issued, true);
    const entry = x.person.credits.find((c) => (c.type as string) === "side_plan_promo")!;
    assert.equal(entry.amount, 249);
    assert.throws(() => assertCreditSpendable(entry, "membership")); // refused by the surface rule
    assertCreditSpendable(entry, "side_plan"); // its one lawful surface
  }
  { // the same purchase with the window row removed → no eligibility (config, not code)
    const registry = createRegistry();
    const x = drivenInstance(registry, false, 249, SHELF_CONFIG);
    const fin = finishDriven(x, SHELF_CONFIG);
    assert.equal(fin.promo.eligible, false);
    assert.equal(x.person.credits.filter((c) => (c.type as string) === "side_plan_promo").length, 0);
  }
  { // purchase inside a window but finish after 3 months → none
    const lateConfig: ShelfConfig = { ...SHELF_CONFIG, promo_windows: [{ opens: "2026-10-01", closes: "2026-11-30" }] };
    const registry = createRegistry();
    const person = personWith(registry, false);
    const row = gripRow();
    const catalog = catalogOf([row]);
    const store = new InMemoryShelfStore();
    const inst = createInstance(store, catalog, {
      person_id: person.person_id, account_id: "a", plan_id: row.id,
      source_purchase_ref: "purchase-late", price_paid: 249, purchased_at: "2026-11-15",
    });
    recordBaseline(store, catalog, inst.instance_id, { date: DAY1, frequency_per_week: 2, values: { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 } });
    for (const day of sessionDays(DAY1, 8, 2)) logSession(store, catalog, inst.instance_id, { date: day, via: "standalone", fields_present: FULL_LOG });
    const fin = advanceInstance(store, catalog, inst.instance_id, new PurchaseShelfPayments(registry, lateConfig), { premium_at_finish: false, today: addDays(DAY1, 60) }, lateConfig);
    assert.equal(fin.finished, true);
    assert.equal(fin.promo.eligible, false); // finish (2027-02-28) is past purchase + 3 months (2027-02-15)
  }
});

test("criterion 27: grant redemption — available unowned redeems; parked stays banked with no error; owned is never offered", () => {
  const catalog: ShelfCatalog = catalogOf([gripRow(), floorRow()]);
  const choices = redemptionChoices(catalog, []);
  assert.deepEqual(choices.map((r) => r.id), ["fixture-grip"]); // the parked plan is not a choice
  assert.deepEqual(chooseForGrant(catalog, "fixture-grip", []), { result: "redeemable" });
  assert.deepEqual(chooseForGrant(catalog, "fixture-floor", []), { result: "banked" }); // no error, no drop, no substitute
  assert.deepEqual(chooseForGrant(catalog, "fixture-grip", ["fixture-grip"]), { result: "not_offered" });
  assert.deepEqual(redemptionChoices(catalog, ["fixture-grip"]).map((r) => r.id), []);
});

// ——— Reconciliation slice (2026-12-18): the three seam gaps, closed ———

test("reconciliation: shelf credits issue as NATIVE ledger types — statement labels them, the promo restriction rides the entry", () => {
  const withPromo: ShelfConfig = { ...SHELF_CONFIG, promo_windows: [{ opens: "2026-12-01", closes: "2027-01-31" }] };
  const registry = createRegistry();
  const x = drivenInstance(registry, false, 249, withPromo);
  finishDriven(x, withPromo);
  const entry = x.person.credits.find((c) => c.type === "side_plan_promo")!;
  assert.ok(entry, "the promo credit was issued with the native type (no cast, no caller type map)");
  assert.equal(entry.restricted_to, "side_plans"); // the restriction is DATA on the entry now
  assert.equal(entry.expires_at, null); // restricted, never expiring
  // The purchase system's own statement renders the type with its
  // config label — the gap the shelf build reported is gone.
  const line = accountStatement(x.person, NOW).credit_lines.find((l) => l.label === "Side-plan promo credit — toward another side plan");
  assert.ok(line, "the statement labels the promo credit from the purchase config");
  // The ledger's guard (not the entry's type) refuses other surfaces;
  // the shelf's assertCreditSpendable is a delegation to it.
  assert.throws(() => ledgerAssertCreditSpendable(entry, "flagship"), /spendable only toward a side plan/);
  assertCreditSpendable(entry, "side_plan");
});

test("reconciliation: the monthly close lists shelf claim flags beside its own — flags arrive as an input", () => {
  const x = claimSetup(false);
  const out = claimGuarantee(x.store, x.catalog, x.inst.instance_id, x.payments, { date: addDays(DAY1, 60), logs_progress: true });
  assert.equal(out.entry_issued, true);
  const shelfFlags = monthlyCloseFlags(x.store.load().events);
  assert.equal(shelfFlags.length, 1);
  const book = createCheckoutBook();
  const gbook = createGuaranteeBook();
  const input = {
    period_start: "2026-12-01T00:00:00Z", period_end: "2027-03-01T00:00:00Z",
    settlements: [], shelf_cross_check_flags: shelfFlags,
  };
  const recon = runReconciliation(book, x.registry, [], NOW);
  const close = buildMonthlyClose(book, x.registry, gbook, input, recon, NOW);
  assert.equal(close.cross_check_flags.length, 1);
  assert.equal(close.cross_check_flags[0].purchase_id, shelfFlags[0].purchase_id);
  assert.equal(close.cross_check_flags[0].claim_id, shelfFlags[0].claim_id);
  // And without the input, the shelf flag does not appear — the close
  // derives nothing from shelf internals on its own.
  const bare = buildMonthlyClose(book, x.registry, gbook, { ...input, shelf_cross_check_flags: undefined }, recon, NOW);
  assert.equal(bare.cross_check_flags.length, 0);
});
