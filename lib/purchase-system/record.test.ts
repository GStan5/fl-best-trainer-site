// S1 rule tests — the completed purchase record model (Stan spec §5.2;
// build plan slice S1). The record carries every §5.2 field, the spec's
// door taxonomy via the explicit mapping, entitlement rows, append-only
// post-fulfilment events, the guarantee state on the record, and the
// instance's business identity.
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/record.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { INSTANCE_CONFIG, PRODUCT_CATALOGUE, PURCHASE_CONFIG as C } from "./config";
import {
  completeStarter, completeTrial, createAccount, createRegistry,
  downloadGuide, iso, startStarter, startTrial,
} from "./spine";
import { checkout, doorForPriceState, refundPurchase } from "./resolver";
import {
  claimGuarantee, createGuaranteeBook, evaluateGuarantee, type TrainingEvidence,
} from "./guarantee";
import type { PriceState } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;
const HOUR = 3600_000;

const viaAccount = (r = createRegistry(), email = "a@example.com") =>
  createAccount(r, "acct-1", email, T0);

// ——— The door mapping is explicit and total ———

test("doorForPriceState: every resolver state maps to its spec door; both lock moments are trial_lock", () => {
  const states: PriceState[] = ["window", "lock_return", "trial_early", "completer", "promo", "list"];
  assert.deepEqual(states.map(doorForPriceState), ["window", "trial_lock", "trial_lock", "completer", "promo", "list"]);
});

// ——— Every §5.2 field, on a list purchase ———

test("a list purchase record carries every §5.2 field", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  p.window = null; p.lock = null; // no entitlement: buys at list
  const out = checkout(r, p.person_id, "package", "card-1", T0 + DAY);
  const rec = out.purchase;

  assert.equal(rec.business_id, INSTANCE_CONFIG.business_id);
  assert.equal(rec.business_id, r.business_id);
  assert.equal(rec.account_id, "acct-1");
  assert.equal(rec.person_id, p.person_id);
  assert.equal(rec.provider_transaction_id, null); // S5's webhook fills this in
  assert.equal(rec.currency, INSTANCE_CONFIG.currency);
  assert.equal(rec.amount_paid, 1200);
  assert.equal(rec.list_price, 1200);
  assert.equal(rec.product_kind, "flagship_package");
  assert.equal(rec.door, "list");
  // The reason is stored verbatim — the same string the resolver printed.
  assert.equal(rec.price_reason, out.resolved.reason);
  assert.equal(rec.window_reference, null); // no door price was used
  // Credit basis: the amount actually paid, pending the first retest.
  assert.equal(rec.credit_basis, 1200);
  assert.equal(rec.credit_state, "pending_retest");
  assert.equal(rec.credit_window_opens_at, null);
  assert.equal(rec.credit_window_closes_at, null);
  // Guarantee state lives on the record; no claim exists yet.
  assert.equal(rec.guarantee_state, "in_block");
  assert.equal(rec.guarantee_claim_id, null);
  assert.equal(rec.fulfilment_state, "fulfilled");
  assert.equal(rec.refunded_at, null);
  assert.equal(rec.ownership_ended_at, null);
  // One event: the purchase itself.
  assert.equal(rec.events.length, 1);
  assert.equal(rec.events[0].type, "purchased");
  assert.equal(rec.events[0].at, rec.purchased_at);
});

test("the program-ownership entitlement row is recorded, active, with its state history", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  const out = checkout(r, p.person_id, "program_only", "card-1", T0 + DAY);
  assert.equal(out.purchase.product_kind, "flagship_program_only");
  assert.equal(out.purchase.entitlements.length, 1);
  const row = out.purchase.entitlements[0];
  assert.equal(row.kind, "program_ownership");
  assert.equal(row.state, "active");
  assert.deepEqual(row.state_history.map((h) => h.state), ["granted", "active"]);
  assert.ok(row.state_history.every((h) => h.at === out.purchase.purchased_at));
});

// ——— Door + window_reference per door ———

test("a window purchase records door=window and the window it rested on", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  const out = checkout(r, p.person_id, "package", "card-1", T0 + DAY);
  assert.equal(out.purchase.door, "window");
  assert.equal(out.purchase.amount_paid, 763);
  assert.equal(out.purchase.list_price, 1200);
  assert.equal(out.purchase.window_reference, `window opened ${p.window!.opened_at}`);
  assert.equal(out.purchase.credit_basis, 763); // basis is the amount PAID, never list
});

test("trial purchases record the one trial_lock door, early and at the 48h return", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  startTrial(r, p, T0 + DAY); // in-window start arms the lock
  const early = checkout(r, p.person_id, "package", "card-1", T0 + 5 * DAY);
  assert.equal(early.purchase.door, "trial_lock");
  assert.match(early.purchase.window_reference ?? "", /trial lock armed/);

  const r2 = createRegistry();
  const q = viaAccount(r2, "b@example.com");
  startTrial(r2, q, T0 + DAY);
  completeTrial(r2, q, T0 + 29 * DAY);
  const back = checkout(r2, q.person_id, "package", "card-2", T0 + 29 * DAY + HOUR);
  assert.equal(back.purchase.door, "trial_lock");
  assert.match(back.purchase.window_reference ?? "", /48-hour return opened/);
});

test("a completer purchase records door=completer at the corrected $651, resting on the Starter completion", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  startStarter(r, p, T0 + 30 * DAY);
  completeStarter(r, p, T0 + 72 * DAY);
  const out = checkout(r, p.person_id, "package", "card-1", T0 + 300 * DAY);
  assert.equal(out.purchase.door, "completer");
  assert.equal(out.purchase.amount_paid, 651);
  assert.equal(out.purchase.credit_basis, 651);
  assert.equal(out.purchase.window_reference, `starter completed ${p.starter!.completed_at}`);
});

test("a membership-path completer purchase records door=completer at $763, on the premium_first_month road", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  startStarter(r, p, T0 + 30 * DAY, "premium_first_month");
  completeStarter(r, p, T0 + 72 * DAY);
  const out = checkout(r, p.person_id, "package", "card-1", T0 + 300 * DAY);
  assert.equal(out.purchase.door, "completer");
  assert.equal(out.purchase.amount_paid, 763);
  assert.equal(out.purchase.credit_basis, 763);
  assert.equal(out.purchase.window_reference, `starter completed ${p.starter!.completed_at}`);
});

// ——— Events: refund and the recorded window refusal (criterion 20) ———

test("a full refund appends a refunded event and moves the fulfilment state", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  const out = checkout(r, p.person_id, "package", "card-1", T0 + DAY);
  refundPurchase(r, p.person_id, out.purchase.purchase_id, T0 + 2 * DAY);
  assert.equal(out.purchase.fulfilment_state, "refunded");
  assert.deepEqual(out.purchase.events.map((e) => e.type), ["purchased", "refunded"]);
});

test("a voided window price is recorded as an event on the purchase it produced", () => {
  const r = createRegistry();
  const first = viaAccount(r, "farmer@example.com");
  checkout(r, first.person_id, "package", "card-farm", T0 + DAY); // consumes a window on card-farm
  const second = createAccount(r, "acct-2", "farmer-alt@example.com", T0 + 2 * DAY);
  second.emails.push("farmer@example.com"); // spine signals tie them to the same human
  const out = checkout(r, second.person_id, "package", "card-farm", T0 + 2 * DAY);
  assert.ok(out.window_voided_reason);
  assert.equal(out.purchase.door, "list"); // corrected before payment
  assert.deepEqual(out.purchase.events.map((e) => e.type), ["window_price_voided", "purchased"]);
  assert.equal(out.purchase.events[0].reason, out.window_voided_reason);
});

// ——— The guarantee state mirrors onto the record ———

const full = (n: number) => Array.from({ length: n }, () => ({ prescribedSets: 9, loggedSets: 9, boundaryStop: false }));
const VARS = [
  { direction: "higher_better" as const, floor: null },
  { direction: "higher_better" as const, floor: null },
  { direction: "higher_better" as const, floor: null },
];
const flatEvidence = (at: number): TrainingEvidence => ({
  baselineRecorded: true,
  blockSessions: full(12),
  retest: { submittedAt: iso(at), isFirstRetest: true, variables: VARS, baseline: [6, 20, 30], retest: [6, 20, 30] },
});

test("guarantee evaluation and claim mirror onto the purchase record, with events", () => {
  const r = createRegistry();
  const p = viaAccount(r);
  const out = checkout(r, p.person_id, "package", "card-1", T0 + DAY);
  const rec = out.purchase;
  assert.equal(rec.guarantee_state, "in_block");

  const book = createGuaranteeBook();
  const ev = flatEvidence(T0 + 42 * DAY);
  const claim = evaluateGuarantee(book, p, rec.purchase_id, ev, T0 + 43 * DAY);
  assert.equal(claim.status, "eligible");
  assert.equal(rec.guarantee_state, "eligible"); // mirrored onto the record
  assert.equal(rec.guarantee_claim_id, claim.claim_id); // formally linked

  const settled = claimGuarantee(r, book, p.person_id, rec.purchase_id, ev, T0 + 44 * DAY);
  assert.equal(settled.status, "settled");
  assert.equal(rec.guarantee_state, "settled");
  assert.deepEqual(
    rec.events.map((e) => e.type),
    // S3: evaluating the FIRST retest also opened the bridge credit
    // window (criterion 11) — its event lands between the purchase
    // and the claim, exactly when the retest was recorded.
    // S7: the settled claim is a full cash refund, so the purchase's
    // now-open bridge credit is voided with it (S4 open item 4) —
    // its event lands inside the claim, before the settlement event.
    ["purchased", "credit_window_opened", "guarantee_claimed", "ownership_ended", "refunded", "bridge_credit_voided", "guarantee_settled"],
  );
  assert.equal(rec.fulfilment_state, "refunded");
});

// ——— The catalogue is config-defined and complete ———

test("the product catalogue carries all six spec kinds, priced from config", () => {
  assert.deepEqual(
    PRODUCT_CATALOGUE.map((x) => x.kind),
    ["flagship_package", "flagship_program_only", "starter", "side_plan", "membership_cycle", "membership_annual"],
  );
  const byKind = Object.fromEntries(PRODUCT_CATALOGUE.map((x) => [x.kind, x.list_price]));
  assert.equal(byKind.flagship_package, C.package_list_price);
  assert.equal(byKind.flagship_program_only, C.program_only_list_price);
  assert.equal(byKind.starter, C.starter_price);
  assert.equal(byKind.side_plan, C.side_plan_list_value);
});
