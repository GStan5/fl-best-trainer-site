// Adapter tests — the hero flow on the purchase-system engine.
// Run: npx tsc lib/hero-flow/*.ts lib/purchase-system/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/hf-test-build && node --test /tmp/hf-test-build/hero-flow/purchase-bridge.test.js
//
// What these prove:
//  1. The journey's quoted price IS the resolver's price for the same
//     person-state, at every stage the journey can quote from.
//  2. A journey purchase is a real engine PurchaseRecord at the
//     resolved amount, with the bridge effects the engine's grant
//     step produces (premium months, credit basis, package side plan).
//  3. Fairness: a second window-priced purchase by the same person
//     does not go through at the window price — the journey inherits
//     the engine's own one-window-per-person behaviour, verbatim.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyTime, buyPackage, buyProgramOnly, completeStarter, completeTrial,
  createAccount, initialState, packagePriceFor, programOnlyPriceFor,
  startTrial, takeStarter,
} from "./flow";
import { FLOW_CONFIG } from "./config";
import {
  JOURNEY_PAYMENT_IDENTITY_ID, latestPurchaseRecord, personForFlow,
  recordJourneyPurchase,
} from "./purchase-bridge";
import { PURCHASE_CONFIG } from "../purchase-system/config";
import { resolvePrice, checkout } from "../purchase-system/resolver";
import { createAccount as spineCreateAccount, createRegistry } from "../purchase-system/spine";
import type { FlowState } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;
const HOUR = 3600_000;

const withAccount = () => createAccount(initialState(), "acct-1", "visitor@example.com", T0);
const withTrial = () => startTrial(withAccount(), T0 + DAY);
const withReturn = () => completeTrial(withTrial(), T0 + DAY + 28 * DAY);
const withStarterDone = () => {
  const doneAt = T0 + DAY + 28 * DAY;
  const lapsed = applyTime(withReturn(), doneAt + 48 * HOUR);
  return completeStarter(
    takeStarter(lapsed, "standalone", doneAt + 49 * HOUR),
    doneAt + 49 * HOUR + 42 * DAY,
  );
};

// ——— 1. Journey price == resolver price, stage by stage ———

test("journey prices equal the resolver's prices for the same person-state at every quotable stage", () => {
  const cases: { name: string; state: FlowState; now: number }[] = [
    { name: "landing (no account)", state: initialState(), now: T0 },
    { name: "window open", state: withAccount(), now: T0 + 2 * DAY },
    { name: "trial active, lock armed", state: withTrial(), now: T0 + 2 * DAY },
    { name: "48h lock return", state: withReturn(), now: T0 + DAY + 28 * DAY + HOUR },
    { name: "window lapsed", state: applyTime(withAccount(), T0 + 7 * DAY), now: T0 + 7 * DAY },
    { name: "starter completed (standalone road)", state: withStarterDone(), now: T0 + 200 * DAY },
  ];
  for (const { name, state, now } of cases) {
    const person = personForFlow(state);
    assert.equal(packagePriceFor(state, now), resolvePrice(person, "package", now).price, `package — ${name}`);
    assert.equal(programOnlyPriceFor(state, now), resolvePrice(person, "program_only", now).price, `program only — ${name}`);
  }
});

test("hero-flow config prices are the purchase-system config's values (derived, one source)", () => {
  assert.equal(FLOW_CONFIG.package_list_price, PURCHASE_CONFIG.package_list_price);
  assert.equal(FLOW_CONFIG.program_only_list_price, PURCHASE_CONFIG.program_only_list_price);
  assert.equal(FLOW_CONFIG.window_package_price, PURCHASE_CONFIG.window_package_price);
  assert.equal(FLOW_CONFIG.window_program_only_price, PURCHASE_CONFIG.program_only_window_price);
  assert.equal(FLOW_CONFIG.completer_package_price, PURCHASE_CONFIG.completer_package_price);
  assert.equal(FLOW_CONFIG.completer_program_only_price, PURCHASE_CONFIG.completer_program_only_price);
  assert.equal(FLOW_CONFIG.starter_standalone_price, PURCHASE_CONFIG.starter_price);
  assert.equal(FLOW_CONFIG.premium_first_month_price, PURCHASE_CONFIG.premium_first_month_price);
  assert.equal(FLOW_CONFIG.window_days, PURCHASE_CONFIG.window_days);
  assert.equal(FLOW_CONFIG.trial_days, PURCHASE_CONFIG.trial_days);
  assert.equal(FLOW_CONFIG.lock_return_hours, PURCHASE_CONFIG.lock_return_hours);
});

// ——— 2. A journey purchase is a real engine record, bridge included ———

test("buy in the window records a PurchaseRecord at the resolved amount, with the bridge granted by the engine", () => {
  const before = withAccount();
  const s = buyPackage(before, T0 + 2 * DAY);
  const rec = latestPurchaseRecord(s);
  assert.ok(rec, "the owned state carries an engine purchase record");
  assert.equal(rec.amount_paid, 763);
  assert.equal(rec.amount_paid, packagePriceFor(before, T0 + 2 * DAY));
  assert.equal(rec.product_kind, "flagship_package");
  assert.equal(rec.door, "window");
  assert.equal(rec.list_price, 1200);
  assert.match(rec.price_reason, /first 7 days/);
  assert.equal(rec.payment_identity_id, JOURNEY_PAYMENT_IDENTITY_ID);
  assert.equal(rec.fulfilment_state, "fulfilled");

  // Bridge effects — produced by the engine's grant step, on the record:
  const kinds = rec.entitlements.map((e) => e.kind);
  assert.ok(kinds.includes("program_ownership"));
  assert.ok(kinds.includes("premium_months")); // 3 months premium free, every door
  assert.ok(kinds.includes("free_side_plan")); // package door: the free side plan, banked
  assert.equal(rec.entitlements.find((e) => e.kind === "free_side_plan")?.state, "banked");
  assert.ok(kinds.includes("host_unlock"));
  assert.ok(rec.events.some((e) => e.type === "bridge_granted"));
  // The amount-paid credit toward the first annual premium: the basis
  // is what was actually paid, waiting on the first retest, and the
  // ledger carries its bridge entry (ledger code, via the grant step).
  assert.equal(rec.credit_basis, 763);
  assert.equal(rec.credit_state, "pending_retest");
  const person = personForFlow(s);
  const bridgeEntry = person.credits.find((c) => c.type === "bridge");
  assert.ok(bridgeEntry, "the ledger carries the bridge credit entry");
  assert.equal(bridgeEntry.amount, 763);
  // The premium months landed on the membership surface.
  assert.equal(person.membership?.state, "bridge_free");
  assert.equal(person.membership?.cycles.filter((c) => c.covered_by === "bridge").length, 3);

  // Purity: the pre-buy state gained no purchase and no membership.
  assert.equal(latestPurchaseRecord(before), null);
  assert.equal(personForFlow(before).purchases.length, 0);
});

test("program-only in the window records at the program-only window price, bridge included, no free side plan", () => {
  const s = buyProgramOnly(withAccount(), T0);
  const rec = latestPurchaseRecord(s);
  assert.ok(rec);
  assert.equal(rec.amount_paid, 463);
  assert.equal(rec.product_kind, "flagship_program_only");
  assert.equal(rec.door, "window");
  assert.equal(rec.credit_basis, 463);
  const kinds = rec.entitlements.map((e) => e.kind);
  assert.ok(kinds.includes("premium_months")); // the bridge rides on EVERY door
  assert.ok(!kinds.includes("free_side_plan")); // the side plan is package doors only
});

test("the registry in FlowState is plain serialisable data: a JSON round-trip keeps the record readable", () => {
  const s = buyPackage(withAccount(), T0 + DAY);
  const revived = JSON.parse(JSON.stringify(s)) as FlowState;
  const rec = latestPurchaseRecord(revived);
  assert.ok(rec);
  assert.equal(rec.amount_paid, 763);
  assert.equal(rec.credit_basis, 763);
});

// ——— 3. Fairness: no second window price for the same person ———

test("a second window-priced purchase by the same person does not go through at the window price", () => {
  const first = buyPackage(withAccount(), T0 + DAY);
  assert.equal(latestPurchaseRecord(first)?.door, "window");
  assert.equal(latestPurchaseRecord(first)?.amount_paid, 763);

  // The flow's stage machine forbids buying twice, so the second
  // attempt is made at the adapter — the layer any future surface
  // would call. The engine refuses the window price: the window is
  // consumed, and the same payment identity has already used it.
  const second = recordJourneyPurchase(first, "package", T0 + 2 * DAY);
  assert.notEqual(second.resolved.state, "window");
  assert.equal(second.purchase.amount_paid, 1200);
  assert.equal(second.purchase.door, "list");

  // And that is the engine's own behaviour, unadapted: the same
  // two-checkout sequence run directly on the purchase system
  // resolves the second purchase to the same price.
  const r = createRegistry();
  const p = spineCreateAccount(r, "acct-engine", "visitor@example.com", T0);
  const engineFirst = checkout(r, p.person_id, "package", JOURNEY_PAYMENT_IDENTITY_ID, T0 + DAY);
  assert.equal(engineFirst.purchase.amount_paid, 763);
  const engineSecond = checkout(r, p.person_id, "package", JOURNEY_PAYMENT_IDENTITY_ID, T0 + 2 * DAY);
  assert.equal(engineSecond.purchase.amount_paid, second.purchase.amount_paid);
  assert.equal(engineSecond.resolved.state, second.resolved.state);
});
