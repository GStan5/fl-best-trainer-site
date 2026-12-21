// Preview checkout walk tests — the customer-shaped pass through
// the engine: door → resolved price + printed reason → a session
// through the Stripe Adapter on the injected fake transport → a
// properly SIGNED webhook into the settlement path → the account
// statement. No network, no real keys: the Adapter's secrets are
// clearly-fake fixtures and the transport is purely in-process.
// Run: npx tsc lib/purchase-system/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/preview-checkout.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PREVIEW_CHECKOUT_NOW as T0,
  beginPreviewCheckout, completePreviewPayment, createPreviewWalk,
  previewDoorOptions, previewPerson,
} from "./preview-checkout";

const DAY = 24 * 3600_000;

test("the doors carry the decided prices, each with its reason printed before paying", () => {
  const walk = createPreviewWalk(T0);
  const doors = Object.fromEntries(previewDoorOptions(walk, T0 + DAY).map((d) => [d.door, d]));

  // The synthetic person arrived through the account door, so the
  // first-week window is open: $763 / $463 against $1,200 / $900 list.
  assert.equal(doors.flagship_package.price, 763);
  assert.equal(doors.flagship_package.list_price, 1200);
  assert.match(doors.flagship_package.reason, /first 7 days/);
  assert.equal(doors.flagship_program_only.price, 463);
  assert.equal(doors.flagship_program_only.list_price, 900);

  assert.equal(doors.starter.price, 149);
  assert.equal(doors.membership_core.price, 97);
  assert.equal(doors.membership_top.price, 196);
  // Founding is $92 ONLY while its offer window is open; the window's
  // launch timestamp is an unset working-value config row, so the
  // engine resolves this door to the top tier at $196 — no bypass.
  assert.equal(doors.membership_founding.price, 196);
  // The reason states the true cause: the founding window has not
  // opened (its launch row is unset) — the spots are not "gone".
  assert.match(doors.membership_founding.reason, /founding window has not opened yet/);
  for (const d of Object.values(doors)) assert.ok(d.reason.length > 0);
});

test("full walk: the package in the window settles at $763 — bridge, banked side plan, statement credit basis 763", async () => {
  const walk = createPreviewWalk(T0);
  const person = previewPerson(walk);

  const checkout = await beginPreviewCheckout(walk, "flagship_package", T0 + DAY);
  assert.equal(checkout.price, 763);
  assert.equal(checkout.price_reason, previewDoorOptions(walk, T0 + DAY)[0].reason);
  assert.equal(person.purchases.length, 0); // beginning a checkout grants nothing
  // The Adapter asked the (fake) provider for exactly the resolver's amount.
  const createReq = walk.transport.requests.find((r) => r.path === "/checkout/sessions")!;
  assert.equal(createReq.form["line_items[0][price_data][unit_amount]"], "76300");
  assert.equal(createReq.secret_key.startsWith("sk_test_preview_fixture"), true);

  const settled = await completePreviewPayment(walk, checkout, "paid", T0 + DAY);
  assert.equal(settled.status, "settled");
  assert.equal(person.purchases.length, 1);
  const buy = person.purchases[0];
  assert.equal(buy.amount_paid, 763);
  assert.equal(buy.list_price, 1200);
  assert.equal(buy.door, "window");
  assert.equal(buy.credit_basis, 763);

  // The bridge ran as a settlement effect (not hand-called): the
  // free side plan is BANKED on the package door, premium months
  // are granted, and the membership stands on bridge time.
  const sidePlan = buy.entitlements.find((e) => e.kind === "free_side_plan");
  assert.equal(sidePlan?.state, "banked");
  assert.ok(buy.entitlements.some((e) => e.kind === "premium_months"));
  assert.equal(person.membership?.state, "bridge_free");

  // The statement, from the engine's own accountStatement.
  const st = settled.statement!;
  assert.equal(st.credit_basis, 763);
  assert.equal(st.bridge_covered_cycles, 3); // the 3 free premium months, as covered cycles
  assert.equal(st.account.paid_toward.bridge_credit_total, 763);
  assert.ok(st.owns.some((l) => l.includes("Free side plan")));
  assert.ok(st.account.bridge_lines.some((l) => l.amount === 763));
  assert.ok(st.account.membership_lines.some((l) => l.includes("covered by your Flagship purchase")));
});

test("program-only settles at the window price with NO side plan", async () => {
  const walk = createPreviewWalk(T0);
  const person = previewPerson(walk);
  const checkout = await beginPreviewCheckout(walk, "flagship_program_only", T0 + DAY);
  assert.equal(checkout.price, 463);

  const settled = await completePreviewPayment(walk, checkout, "paid", T0 + DAY);
  assert.equal(settled.status, "settled");
  const buy = person.purchases[0];
  assert.equal(buy.amount_paid, 463);
  assert.equal(buy.credit_basis, 463);
  assert.equal(buy.entitlements.some((e) => e.kind === "free_side_plan"), false);
  assert.ok(buy.entitlements.some((e) => e.kind === "premium_months")); // the bridge still rides
  assert.equal(settled.statement!.bridge_covered_cycles, 3);
});

test("a tampered (wrong-signature) webhook settles nothing", async () => {
  const walk = createPreviewWalk(T0);
  const person = previewPerson(walk);
  const checkout = await beginPreviewCheckout(walk, "flagship_package", T0 + DAY);

  const rejected = await completePreviewPayment(walk, checkout, "paid", T0 + DAY, { tamper: true });
  assert.equal(rejected.status, "rejected_unverified");
  assert.equal(person.purchases.length, 0);
  assert.equal(person.membership, null);
  assert.equal(person.credits.length, 0);
  const log = walk.book.webhook_log.at(-1)!;
  assert.equal(log.outcome, "rejected_unverified");
  assert.equal(log.signature_verified, false);

  // The rejection consumed nothing: the same checkout, delivered
  // properly signed, still settles.
  const settled = await completePreviewPayment(walk, checkout, "paid", T0 + DAY);
  assert.equal(settled.status, "settled");
  assert.equal(person.purchases.length, 1);
});

test("a declined payment opens the engine's failure case and grants nothing", async () => {
  const walk = createPreviewWalk(T0);
  const person = previewPerson(walk);
  const checkout = await beginPreviewCheckout(walk, "flagship_package", T0 + DAY);

  const declined = await completePreviewPayment(walk, checkout, "declined", T0 + DAY);
  assert.equal(declined.status, "payment_failed");
  assert.equal(declined.failure_case_state, "declined");
  assert.equal(person.purchases.length, 0);
  assert.equal(person.membership, null);
  assert.equal(person.credits.length, 0);
  const failureCase = walk.book.failure_cases.find((c) => c.attempt_id === checkout.attempt_id)!;
  assert.equal(failureCase.state, "declined");
  assert.equal(failureCase.expected_amount, 763);
});

test("a membership cycle purchase records the cycle at the tier price — core $97 and top $196", async () => {
  for (const [door, price] of [["membership_core", 97], ["membership_top", 196]] as const) {
    const walk = createPreviewWalk(T0);
    const person = previewPerson(walk);
    const checkout = await beginPreviewCheckout(walk, door, T0 + DAY);
    assert.equal(checkout.price, price);
    assert.match(checkout.price_reason, new RegExp(`\\$${price} every 4 weeks`));

    const settled = await completePreviewPayment(walk, checkout, "paid", T0 + DAY);
    assert.equal(settled.status, "settled");
    const buy = person.purchases.find((p) => p.product_kind === "membership_cycle")!;
    assert.equal(buy.amount_paid, price);
    assert.equal(buy.price_reason, checkout.price_reason);
    const membership = person.membership!;
    assert.equal(membership.state, "active");
    assert.equal(membership.cycles.length >= 1, true);
    assert.equal(membership.cycles[0].tier_price, price);
    assert.equal(membership.cycles[0].charge_amount, price);
    assert.equal(membership.cycles[0].covered_by, "member");
    // The statement's next-cycle charge is the same tier price.
    assert.equal(settled.statement!.next_cycle_charge?.amount, price);
  }
});

test("the founding door never invents the $92 price: with its window unopened it settles as top at $196 and takes no spot", async () => {
  const walk = createPreviewWalk(T0);
  const person = previewPerson(walk);
  const checkout = await beginPreviewCheckout(walk, "membership_founding", T0 + DAY);
  assert.equal(checkout.price, 196); // the engine's resolution, not a bypass around the cap/window
  const settled = await completePreviewPayment(walk, checkout, "paid", T0 + DAY);
  assert.equal(settled.status, "settled");
  assert.equal(person.membership?.tier, "top");
  assert.equal(person.membership?.cycles[0].charge_amount, 196);
  assert.equal(walk.registry.founding_spots.length, 0); // no spot taken — the price never rested on one
});

test("a declined membership payment grants nothing, records no purchase, and opens a declined failure case a settled retry closes", async () => {
  const walk = createPreviewWalk(T0);
  const person = previewPerson(walk);
  const checkout = await beginPreviewCheckout(walk, "membership_top", T0 + DAY);
  const declined = await completePreviewPayment(walk, checkout, "declined", T0 + DAY);
  assert.equal(declined.status, "payment_failed");
  assert.equal(declined.failure_case_state, "declined");
  assert.equal(person.purchases.length, 0);
  assert.equal(person.membership, null);
  // The case stands open in the book — the flagship declined shape:
  // the buyer, the resolver's price, no charge, remedy = retry.
  const failureCase = walk.book.failure_cases.find(
    (c) => c.state === "declined" && c.person_id === walk.person_id,
  )!;
  assert.ok(failureCase);
  assert.equal(failureCase.expected_amount, 196);
  assert.equal(failureCase.purchase_id, null);
  assert.equal(failureCase.resolved_at, null);

  // The retry at the same price settles — and closes the case.
  const retry = await beginPreviewCheckout(walk, "membership_top", T0 + DAY);
  const settled = await completePreviewPayment(walk, retry, "paid", T0 + DAY);
  assert.equal(settled.status, "settled");
  assert.equal(person.membership?.state, "active");
  assert.ok(failureCase.resolved_at);
});

test("a flagship settlement does not close an open membership declined case", async () => {
  const walk = createPreviewWalk(T0);
  const person = previewPerson(walk);
  const checkout = await beginPreviewCheckout(walk, "membership_top", T0 + DAY);
  await completePreviewPayment(walk, checkout, "declined", T0 + DAY);
  const failureCase = walk.book.failure_cases.find(
    (c) => c.state === "declined" && c.person_id === walk.person_id,
  )!;
  assert.ok(failureCase);

  const flagship = await beginPreviewCheckout(walk, "flagship_package", T0 + DAY);
  const settled = await completePreviewPayment(walk, flagship, "paid", T0 + DAY);
  assert.equal(settled.status, "settled");
  assert.equal(person.purchases.length, 1); // the flagship record only
  // The membership case is not the flagship attempt's case: it
  // stands open until a membership payment settles.
  assert.equal(failureCase.resolved_at, null);
});

test("Starter settles at $149 and starts Starter on the buyer's record", async () => {
  const walk = createPreviewWalk(T0);
  const person = previewPerson(walk);
  const checkout = await beginPreviewCheckout(walk, "starter", T0 + DAY);
  assert.equal(checkout.price, 149);
  const settled = await completePreviewPayment(walk, checkout, "paid", T0 + DAY);
  assert.equal(settled.status, "settled");
  assert.equal(person.starter?.via, "standalone");
  assert.ok(person.starter?.started_at);

  // The settled payment leaves its §5.2 purchase record
  // (recordStarterPurchase): buyer, amount, door, reason,
  // timestamps — like every other purchase in the ledger.
  assert.equal(person.purchases.length, 1);
  const buy = person.purchases[0];
  assert.equal(settled.purchase_id, buy.purchase_id);
  assert.equal(buy.business_id, walk.registry.business_id);
  assert.equal(buy.account_id, person.account_ids[0]);
  assert.equal(buy.person_id, person.person_id);
  assert.equal(buy.product_kind, "starter");
  assert.equal(buy.amount_paid, 149);
  assert.equal(buy.list_price, 149);
  assert.equal(buy.door, "none");
  assert.equal(buy.price_reason, checkout.price_reason); // the printed reason, stored verbatim
  assert.equal(buy.purchased_at, new Date(T0 + DAY).toISOString());
  assert.equal(buy.provider_transaction_id, `pi_preview_${checkout.provider_session_id}`);
  assert.equal(buy.payment_identity_id, walk.payment_identity_id);
  assert.ok(person.payment_identity_ids.includes(walk.payment_identity_id));
  assert.equal(buy.guarantee_state, "not_applicable");
  assert.equal(buy.credit_basis, null);
  assert.equal(buy.credit_state, null);
  assert.equal(buy.failure_state, null);
  assert.equal(buy.fulfilment_state, "fulfilled");
  const ownership = buy.entitlements.find((e) => e.kind === "program_ownership");
  assert.equal(ownership?.state, "active");
  assert.equal(buy.events.at(-1)?.type, "purchased");
});
