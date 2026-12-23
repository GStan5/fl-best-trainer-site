// Credit consumption at checkout — the amendment's acceptance
// criteria (stan-spec-credit-consumption-DRAFT.md §4), one by one,
// with the A.9 worked example reproduced by the numbers.
//
// The shape under test: the resolver prices FIRST and alone;
// credit is then HELD under the checkout attempt, SPENT only at
// settlement through the ledger's spend guard, and RELEASED on
// every non-settlement end state. Bridge credit never enters the
// order (A.2). The DP-1..DP-6 defaults are the config row's
// defaults — DECIDED 2026-12-23 (Gavin's tap, Decision 10,
// ruled as implemented).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  beginCheckout, checkoutSummary, createCheckoutBook, expireStaleAttempts,
  receiveWebhook, settleCreditOnlyCheckout,
  CREDIT_ONLY_PROVIDER_TRANSACTION,
  type CheckoutAttempt, type CheckoutBook,
} from "./checkout-flow";
import { resolveAmountMismatch } from "./failures";
import { FakePaymentsAdapter, type ProviderSession } from "./payments";
import {
  createAccount, createRegistry, completeStarter, startStarter,
} from "./spine";
import {
  assertCreditSpendable, issueCredit, issueSidePlanCompletionCredit, planCreditApplication,
} from "./ledger";
import { openCreditWindowAtFirstRetest, redeemBridgeCredit } from "./bridge";
import { creditBasisFor, refundPurchase } from "./resolver";
import {
  claimGuarantee, createGuaranteeBook, evaluateGuarantee, guaranteeClaimPreview,
  type TrainingEvidence,
} from "./guarantee";
import { executeGuaranteePayout } from "./refunds";
import { accountStatement } from "./referral";
import { CREDIT_CONSUMPTION, PURCHASE_CONFIG as C } from "./config";
import type { Person, Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;
const BASE = "https://preview.example.test";

const setup = () => ({
  r: createRegistry(),
  book: createCheckoutBook(),
  fake: new FakePaymentsAdapter("fake-fixture-secret"),
});

const listBuyer = (r: Registry, email: string): Person => {
  const p = createAccount(r, `acct-${email}`, email, T0);
  p.window = null; p.lock = null;
  return p;
};

const sessionOf = (attempt: CheckoutAttempt): ProviderSession => ({
  provider: "fake",
  provider_session_id: attempt.provider_session_id,
  url: attempt.session_url,
  status: "open",
});

/** Settle an attempt's session for exactly what the provider was
 *  asked for — the attempt's provider_amount (the remainder). */
const settleAttempt = (
  book: CheckoutBook, r: Registry, fake: FakePaymentsAdapter,
  attempt: CheckoutAttempt, now: number,
  overrides: Parameters<FakePaymentsAdapter["settlementEvent"]>[2] = {},
) => {
  const ev = fake.settlementEvent(sessionOf(attempt), {
    business_id: attempt.business_id,
    attempt_id: attempt.attempt_id,
    idempotency_key: attempt.idempotency_key,
    account_id: attempt.account_id,
    person_id: attempt.person_id,
    product_kind: attempt.product_kind,
    door: attempt.door,
    amount: attempt.provider_amount,
    currency: "USD",
    base_url: BASE,
  }, overrides);
  return receiveWebhook(book, r, fake, ev.rawBody, ev.signatureHeader, now);
};

/** The A.9 buyer: standalone Starter completer holding the $147
 *  first-block credit (Flagship-restricted) and a $249 completion
 *  credit from finishing Stronger Grip for Everyday Things. */
function workedExample() {
  const ctx = setup();
  const { r } = ctx;
  const p = listBuyer(r, "m@example.com");
  startStarter(r, p, T0); // the standalone road — $149 paid earlier, never re-credited
  completeStarter(r, p, T0);
  const firstBlock = issueCredit(r, p, {
    type: "first_block", amount: 147,
    reason: "You paid for your first block — it counts toward Flagship.",
    source_ref: "first-block:m",
  }, T0);
  // Issued through the ledger's own completion path, in the form
  // the shelf passes today (plan_name carries the catalog id — the
  // summary line resolves it to the plan's name; see the report's
  // open items on full customer names).
  const completion = issueSidePlanCompletionCredit(r, p.person_id, {
    source_ref: "completion:side-plan-grip:m", plan_name: "side-plan-grip", amount_paid: 249,
  }, T0);
  return { ...ctx, p, firstBlock, completion };
}

// ——— Criteria 1 + 2 + the A.9 worked example, by the numbers ———

test("A.9 / criteria 1+2: the completer purchase settles $147 + $249 + $255 = $651, basis $402, session for the remainder only", async () => {
  const { r, book, fake, p, firstBlock, completion } = workedExample();

  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });

  // The resolver priced first and alone: $651 at the completer door.
  assert.equal(attempt.resolved.price, 651);
  assert.equal(attempt.door, "completer");
  // The plan, in A.3 order: restricted first-block, then general.
  assert.ok(attempt.credit_plan);
  assert.deepEqual(
    attempt.credit_plan.lines.map((l) => [l.type, l.amount]),
    [["first_block", 147], ["completion", 249]],
  );
  assert.equal(attempt.credit_plan.credit_total, 396);
  assert.equal(attempt.credit_plan.remainder, 255);
  assert.equal(attempt.provider_amount, 255);
  // Criterion 2: the provider session was created for the remainder
  // only — proven from the stub transport's captured request.
  assert.equal(fake.requests.length, 1);
  assert.equal(fake.requests[0].amount, 255);
  // Held, not spent: both entries stand held under the attempt.
  assert.equal(firstBlock.status, "held");
  assert.equal(firstBlock.held_amount, 147);
  assert.equal(completion.status, "held");

  const res = await settleAttempt(book, r, fake, attempt, T0 + 60_000);
  assert.equal(res.outcome, "settled");
  const purchase = p.purchases.find((x) => x.purchase_id === attempt.settled_purchase_id);
  assert.ok(purchase);
  // One record; amount_paid is the RESOLVER amount, not the card amount.
  assert.equal(p.purchases.length, 1);
  assert.equal(purchase.amount_paid, 651);
  assert.equal(purchase.door, "completer");
  // The composition, exactly as A.9 traces it.
  assert.deepEqual(purchase.payment_composition, {
    credit_lines: [
      { credit_id: firstBlock.credit_id, type: "first_block", amount: 147, restricted_to: "flagship" },
      { credit_id: completion.credit_id, type: "completion", amount: 249, restricted_to: null },
    ],
    provider_amount: 255,
    provider_transaction_id: purchase.provider_transaction_id,
  });
  // DP-3: basis = $651 − $249 general portion = $402 (the $147
  // first-block portion and the $255 card portion count).
  assert.equal(purchase.credit_basis, 402);
  // Both entries spent in full against this purchase; balances $0.
  assert.equal(firstBlock.status, "spent");
  assert.equal(firstBlock.spent_amount, 147);
  assert.equal(completion.status, "spent");
  assert.equal(completion.spent_amount, 249);
  const st = accountStatement(p, T0 + 60_000);
  assert.equal(st.vested_balance_by_type["first_block"] ?? 0, 0);
  assert.equal(st.vested_balance_by_type["completion"] ?? 0, 0);
  // The bridge granted on the package door, on the $402 basis.
  assert.equal(attempt.bridge_granted, true);
  const bridgeEntry = p.credits.find((c) => c.type === "bridge");
  assert.ok(bridgeEntry);
  assert.equal(bridgeEntry.amount, 402);
  // The whole path totals $800: $149 (Starter, earlier) + $651.
  assert.equal(149 + purchase.amount_paid, 800);
  assert.equal(st.paid_toward.flagship_paid_total, 651);
  assert.ok(st.paid_toward_lines.includes("You have paid $651 for Flagship so far."));
  // A.5's statement composition line, from the record's block.
  const line = st.purchase_lines.find((l) => l.amount_paid === 651);
  assert.equal(line?.composition_line, "Flagship — package — $651: $147 first-block credit, $249 completion credit, $255 card");
});

// ——— Criterion 10: the summary renders price, verbatim reason,
//     applied lines in order, and the remainder ———

test("criterion 10: the order summary — verbatim reason, source-naming credit lines, remainder; no discount language, no internal tokens", async () => {
  const { r, book, fake, p } = workedExample();
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });

  const summary = checkoutSummary(book, attempt.attempt_id);
  assert.equal(summary.price, 651);
  assert.equal(summary.price_reason, attempt.resolved.reason); // the resolver's sentence, untouched by credit
  assert.deepEqual(summary.credit_lines, [
    "Your $147 first-block credit is applied — you paid for your first block, and it counts toward Flagship.",
    // The spec's A.5 example names the plan by its full decided
    // name ("Stronger Grip for Everyday Things"); the purchase
    // system's shelf mirror carries the short label today, so the
    // line renders "Grip" — the naming seam is in the report.
    "Your $249 credit from finishing Grip is applied.",
  ]);
  assert.equal(summary.remainder, 255);
  assert.equal(summary.remainder_line, "Left to pay today: $255.");
  assert.equal(summary.covered_line, null);

  const text = [summary.price_reason, ...summary.credit_lines, summary.remainder_line ?? ""].join("\n");
  assert.doesNotMatch(text, /discount|price cut|savings/i);
  for (const token of ["first_block", "credit_id", "restricted_to", "ledger", "pending_retest"]) {
    assert.ok(!text.includes(token), `summary leaked internal token ${token}`);
  }

  // A checkout no credit touches renders no credit lines and does
  // not advertise balances (A.5).
  const plain = setup();
  const q = listBuyer(plain.r, "plain@example.com");
  const { attempt: plainAttempt } = await beginCheckout(plain.book, plain.r, plain.fake, q.person_id, "package", T0, { base_url: BASE });
  const plainSummary = checkoutSummary(plain.book, plainAttempt.attempt_id);
  assert.deepEqual(plainSummary.credit_lines, []);
  assert.equal(plainSummary.remainder, 1200);
  assert.equal(plainSummary.remainder_line, "Left to pay today: $1200.");
});

// ——— Criterion 3: the zero-remainder checkout ———

test("criterion 3: credit covering the full price creates no provider session and no card ask; the consumption event settles, once", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "full@example.com");
  issueCredit(r, p, {
    type: "first_block", amount: 147,
    reason: "You paid for your first block — it counts toward Flagship.", source_ref: "fb:full",
  }, T0);
  const c1 = issueCredit(r, p, {
    type: "completion", amount: 249,
    reason: "You finished side-plan-grip — the $249 you paid for it is back on your account as credit.", source_ref: "comp:1",
  }, T0);
  const c2 = issueCredit(r, p, {
    type: "completion", amount: 900,
    reason: "You finished side-plan-balance — the $900 you paid for it is back on your account as credit.", source_ref: "comp:2",
  }, T0);

  const { attempt, session_url } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  assert.equal(attempt.resolved.price, 1200);
  assert.equal(attempt.provider_amount, 0);
  assert.equal(session_url, null);
  assert.equal(fake.requests.length, 0); // NO provider session was created
  const summary = checkoutSummary(book, attempt.attempt_id);
  assert.equal(summary.remainder, 0);
  assert.equal(summary.covered_line, "Your credit covers the full price — there is no card charge today.");

  const { purchase, failed_effects } = settleCreditOnlyCheckout(book, r, attempt.attempt_id, T0 + 60_000);
  assert.deepEqual(failed_effects, []);
  assert.equal(p.purchases.length, 1);
  assert.equal(purchase.amount_paid, 1200);
  assert.equal(purchase.provider_transaction_id, CREDIT_ONLY_PROVIDER_TRANSACTION);
  assert.equal(purchase.payment_composition?.provider_amount, 0);
  assert.equal(purchase.payment_composition?.provider_transaction_id, CREDIT_ONLY_PROVIDER_TRANSACTION);
  // Application order spent: $147 restricted, $249, then $804 of the $900.
  assert.equal(c1.status, "spent");
  assert.equal(c2.spent_amount, 804);
  assert.equal(c2.status, "vested"); // the unspent $96 stands, in its original type

  // Replay: no second record, no second spend.
  const replay = settleCreditOnlyCheckout(book, r, attempt.attempt_id, T0 + 120_000);
  assert.equal(replay.purchase.purchase_id, purchase.purchase_id);
  assert.equal(p.purchases.length, 1);
  assert.equal(c2.spent_amount, 804);
});

// ——— Criterion 4: one dollar, one promise ———

test("criterion 4: a second concurrent checkout cannot promise credit the first attempt holds", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "race@example.com");
  const entry = issueCredit(r, p, {
    type: "completion", amount: 249,
    reason: "You finished side-plan-grip — the $249 you paid for it is back on your account as credit.", source_ref: "comp:race",
  }, T0);

  const a = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  assert.equal(a.attempt.credit_plan?.credit_total, 249);
  assert.equal(entry.status, "held");

  const b = await beginCheckout(book, r, fake, p.person_id, "package", T0 + 1000, { base_url: BASE });
  assert.equal(b.attempt.credit_plan, null); // the held $249 is excluded whole
  assert.equal(b.attempt.provider_amount, 1200);
  assert.equal(fake.requests[1].amount, 1200);

  // When A ends without settling, the dollar is promiseable again.
  const expired = fake.buildEvent({
    id: "fake_evt_expired_race", type: "session_expired",
    data: { session_id: a.attempt.provider_session_id },
  });
  await receiveWebhook(book, r, fake, expired.rawBody, expired.signatureHeader, T0 + 2000);
  assert.equal(entry.status, "vested");
  const c = await beginCheckout(book, r, fake, p.person_id, "package", T0 + 3000, { base_url: BASE });
  assert.equal(c.attempt.credit_plan?.credit_total, 249);
});

// ——— Criterion 5: release is byte-identical, on every end state ———

test("criterion 5: abandon, decline, and expiry each release every hold — the ledger is byte-identical to before the attempt", async () => {
  type Ctx = ReturnType<typeof workedExample>;
  const endings: Record<string, (ctx: Ctx, attempt: CheckoutAttempt) => Promise<void>> = {
    abandon: async (ctx, attempt) => {
      const ev = ctx.fake.buildEvent({
        id: "fake_evt_expired_c5", type: "session_expired",
        data: { session_id: attempt.provider_session_id },
      });
      await receiveWebhook(ctx.book, ctx.r, ctx.fake, ev.rawBody, ev.signatureHeader, T0 + 1000);
    },
    decline: async (ctx, attempt) => {
      const ev = ctx.fake.buildEvent({
        id: "fake_evt_failed_c5", type: "payment_failed",
        data: { session_id: attempt.provider_session_id },
      });
      await receiveWebhook(ctx.book, ctx.r, ctx.fake, ev.rawBody, ev.signatureHeader, T0 + 1000);
    },
    expire: async (ctx) => {
      expireStaleAttempts(ctx.book, T0 + (C.checkout_attempt_expires_minutes + 1) * 60_000, ctx.r);
    },
  };
  for (const [name, end] of Object.entries(endings)) {
    const ctx = workedExample();
    const before = JSON.stringify(ctx.p.credits);
    const { attempt } = await beginCheckout(ctx.book, ctx.r, ctx.fake, ctx.p.person_id, "package", T0, { base_url: BASE });
    assert.notEqual(JSON.stringify(ctx.p.credits), before, `${name}: the hold must be visible before the ending`);
    await end(ctx, attempt);
    assert.equal(JSON.stringify(ctx.p.credits), before, `${name}: holds released byte-identically`);
    assert.equal(ctx.p.purchases.length, 0, `${name}: no purchase was created`);
  }
});

// ——— Criterion 6: restrictions never leak; bridge stays bridge ———

test("criterion 6: restricted credit applies only on its own surface; bridge credit applies nowhere but its own redemption", async () => {
  const { r, p, firstBlock } = workedExample();
  const promo = issueCredit(r, p, {
    type: "side_plan_promo", amount: 249,
    reason: "You finished a side plan — this credit is toward another side plan.", source_ref: "promo:m",
  }, T0);

  // First-block at a side-plan or Starter checkout: not applied.
  for (const surface of ["side_plan", "starter"] as const) {
    const plan = planCreditApplication(p, surface, 249, T0);
    assert.ok(!plan.lines.some((l) => l.credit_id === firstBlock.credit_id), `first-block leaked onto ${surface}`);
  }
  // The promo credit at a Flagship checkout: not applied; at a
  // side-plan checkout: applied first (it is the matching restricted).
  const flagshipPlan = planCreditApplication(p, "flagship", 1200, T0);
  assert.ok(!flagshipPlan.lines.some((l) => l.credit_id === promo.credit_id));
  const sidePlan = planCreditApplication(p, "side_plan", 249, T0);
  assert.equal(sidePlan.lines[0]?.credit_id, promo.credit_id);
  // The guard itself refuses, by restriction and by bridge type.
  assert.throws(() => assertCreditSpendable(firstBlock, "side_plan"), /only toward a Flagship purchase/);
  assert.throws(() => assertCreditSpendable(promo, "flagship"), /only toward a side plan/);

  // Bridge credit: settle a purchase, and the bridge entry that
  // lands is refused by the guard on every A.3 surface and excluded
  // from every plan.
  const ctx = workedExample();
  const { attempt } = await beginCheckout(ctx.book, ctx.r, ctx.fake, ctx.p.person_id, "package", T0, { base_url: BASE });
  await settleAttempt(ctx.book, ctx.r, ctx.fake, attempt, T0 + 60_000);
  const bridgeEntry = ctx.p.credits.find((c) => c.type === "bridge");
  assert.ok(bridgeEntry);
  assert.throws(() => assertCreditSpendable(bridgeEntry, "flagship"), /bridge credit/);
  const plan2 = planCreditApplication(ctx.p, "flagship", 1200, T0 + DAY);
  assert.ok(!plan2.lines.some((l) => l.credit_id === bridgeEntry.credit_id));
});

// ——— Criterion 6 / DP-6: bridge excess stays bridge credit ———

test("DP-6: a bridge redemption smaller than the basis leaves the excess standing as bridge credit in its window", async () => {
  const { r, book, fake, p } = workedExample();
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  await settleAttempt(book, r, fake, attempt, T0 + 60_000);
  const purchase = p.purchases[0];
  assert.equal(purchase.credit_basis, 402);

  openCreditWindowAtFirstRetest(p, purchase, new Date(T0 + DAY).toISOString());
  // The annual premium costs $300 of the $402 standing.
  redeemBridgeCredit(r, p.person_id, purchase.purchase_id, "annual-1", T0 + 2 * DAY, 300);
  assert.equal(purchase.credit_redeemed_amount, 300);
  assert.equal(purchase.credit_state, "open"); // NOT redeemed — $102 still stands
  const st = accountStatement(p, T0 + 2 * DAY);
  assert.equal(st.bridge_lines[0]?.amount, 102);
  assert.equal(st.paid_toward.bridge_credit_total, 102);
  assert.equal(st.paid_toward.bridge_redeemed_total, 300);
  // It never became general credit: no new spendable balance exists.
  assert.equal(st.vested_balance_by_type["bridge"] ?? 0, 0);

  // The rest redeems later, inside the window, and closes the state.
  redeemBridgeCredit(r, p.person_id, purchase.purchase_id, "annual-1", T0 + 3 * DAY, 500);
  assert.equal(purchase.credit_redeemed_amount, 402);
  assert.equal(purchase.credit_state, "redeemed");
});

// ——— Criterion 7: the partial split reconciles ———

test("criterion 7: partial consumption splits the last entry — spent part linked to the purchase, unspent part standing in its original type", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "split@example.com");
  const big = issueCredit(r, p, {
    type: "completion", amount: 1500,
    reason: "You finished side-plan-grip — the $1500 you paid for it is back on your account as credit.", source_ref: "comp:big",
  }, T0);

  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  assert.equal(attempt.credit_plan?.credit_total, 1200); // the plan takes only what the price needs
  assert.equal(attempt.provider_amount, 0); // $1500 of credit covers the $1200 price — a zero-remainder checkout
  assert.equal(fake.requests.length, 0);

  const { purchase } = settleCreditOnlyCheckout(book, r, attempt.attempt_id, T0 + 60_000);
  assert.equal(purchase.payment_composition?.credit_lines[0]?.amount, 1200);
  assert.equal(big.spent_amount, 1200);
  assert.equal(big.status, "vested"); // not spent — $300 remains
  const st = accountStatement(p, T0 + 60_000);
  const line = st.credit_lines.find((l) => l.label === "Completion credit");
  assert.equal(line?.amount, 300); // the statement shows what is LEFT
  assert.equal(st.vested_balance_by_type["completion"], 300);
  // Reconciles to the cent: spent 1200 + standing 300 = issued 1500.
  assert.equal(1200 + (line?.amount ?? 0), 1500);
});

// ——— Criterion 8 / DP-4: the ordinary refund ———

test("criterion 8 / DP-4: an ordinary refund of a mixed purchase returns the full amount as credit, like-for-like, and touches no provider refund", async () => {
  const { r, book, fake, p, firstBlock, completion } = workedExample();
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  await settleAttempt(book, r, fake, attempt, T0 + 60_000);
  const purchase = p.purchases[0];

  refundPurchase(r, p.person_id, purchase.purchase_id, T0 + DAY);
  assert.equal(fake.refundRequests.length, 0); // no provider refund — refunds are credit
  const restored = p.credits.filter((c) => c.source_ref?.startsWith("refund-restore:"));
  assert.equal(restored.length, 3);
  const fb = restored.find((c) => c.type === "first_block");
  assert.equal(fb?.amount, 147);
  assert.equal(fb?.restricted_to, "flagship"); // restored WITH its restriction
  assert.equal(restored.find((c) => c.type === "completion")?.amount, 249);
  assert.equal(restored.find((c) => c.type === "refund_credit")?.amount, 255); // the card portion, as general credit
  // The originals stay spent (history is append-only); the buyer
  // holds the full $651 again, as credit.
  assert.equal(firstBlock.status, "spent");
  assert.equal(completion.status, "spent");
  const st = accountStatement(p, T0 + DAY);
  const total = Object.values(st.vested_balance_by_type).reduce((a, b) => a + b, 0);
  assert.equal(total, 651);
  // Idempotent: a second refund restores nothing twice.
  refundPurchase(r, p.person_id, purchase.purchase_id, T0 + 2 * DAY);
  assert.equal(p.credits.filter((c) => c.source_ref?.startsWith("refund-restore:")).length, 3);
});

// ——— Criterion 9 / DP-5: the guarantee split ———

const fullSessions = (n: number) => Array.from({ length: n }, () => ({ prescribedSets: 9, loggedSets: 9, boundaryStop: false }));
const VARS = [
  { direction: "higher_better" as const, floor: null },
  { direction: "higher_better" as const, floor: null },
  { direction: "higher_better" as const, floor: null },
];
const flatEvidence = (retestAt: number): TrainingEvidence => ({
  baselineRecorded: true,
  blockSessions: fullSessions(12),
  retest: {
    submittedAt: new Date(retestAt).toISOString(), isFirstRetest: true,
    variables: VARS, baseline: [6, 20, 30], retest: [6, 20, 30],
  },
});

test("criterion 9 / DP-5: a guarantee claim on a mixed purchase pays cash for the card portion only, restores the credit portion, and prints the split before confirmation", async () => {
  const { r, book, fake, p } = workedExample();
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  await settleAttempt(book, r, fake, attempt, T0 + 60_000);
  const purchase = p.purchases[0];
  const gBook = createGuaranteeBook();
  const ev = flatEvidence(T0 + 43 * DAY);

  // The claim screen, BEFORE the tap: the split is printed.
  const preview = guaranteeClaimPreview(gBook, p, purchase.purchase_id, ev, T0 + 45 * DAY);
  assert.equal(preview.claim.status, "eligible");
  assert.equal(preview.split.cash_amount, 255);
  assert.equal(preview.split.credit_restored_amount, 396);
  assert.equal(preview.split.lines.length, 3);
  assert.match(preview.split.lines[0] ?? "", /\$255/);
  assert.match(preview.split.lines[1] ?? "", /\$396/);

  const claim = claimGuarantee(r, gBook, p.person_id, purchase.purchase_id, ev, T0 + 45 * DAY);
  assert.equal(claim.refund_amount, 255); // the cash leg is the card portion ONLY
  assert.equal(claim.payout_split?.cash_amount, 255);
  assert.equal(claim.payout_split?.credit_restored_amount, 396);
  const restored = p.credits.filter((c) => c.source_ref?.startsWith("guarantee-restore:"));
  assert.equal(restored.length, 2); // first-block + completion, like-for-like
  assert.equal(restored.reduce((a, c) => a + c.amount, 0), 396);

  const out = await executeGuaranteePayout(r, gBook, fake, p.person_id, purchase.purchase_id, T0 + 46 * DAY);
  assert.equal(out.outcome, "paid");
  assert.equal(fake.refundRequests.length, 1);
  assert.equal(fake.refundRequests[0]?.amount, 255);
  // No dollar paid twice: cash 255 + restored credit 396 = the $651 paid.
  assert.equal(255 + 396, purchase.amount_paid);
});

test("DP-5 zero-cash: a guarantee claim on a fully credit-paid purchase completes with no provider payment at all", async () => {
  const { r, book, fake } = setup();
  const p = listBuyer(r, "creditonly@example.com");
  issueCredit(r, p, {
    type: "completion", amount: 1200,
    reason: "You finished side-plan-grip — the $249 you paid for it is back on your account as credit.", source_ref: "comp:co",
  }, T0);
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  const { purchase } = settleCreditOnlyCheckout(book, r, attempt.attempt_id, T0 + 60_000);

  const gBook = createGuaranteeBook();
  const ev = flatEvidence(T0 + 43 * DAY);
  const claim = claimGuarantee(r, gBook, p.person_id, purchase.purchase_id, ev, T0 + 45 * DAY);
  assert.equal(claim.refund_amount, 0);
  assert.equal(claim.payout_split?.credit_restored_amount, 1200);
  const out = await executeGuaranteePayout(r, gBook, fake, p.person_id, purchase.purchase_id, T0 + 46 * DAY);
  assert.equal(out.outcome, "paid");
  assert.equal(fake.refundRequests.length, 0); // nothing was ever owed in cash
  assert.equal(claim.payout_status, "paid");
});

// ——— A.6.3: the chargeback on a credit-paid purchase ———

test("A.6.3: a lost chargeback restores the credit portion as credit; the provider's reversal covers the card portion — nothing paid twice", async () => {
  const { r, book, fake, p } = workedExample();
  const { attempt } = await beginCheckout(book, r, fake, p.person_id, "package", T0, { base_url: BASE });
  await settleAttempt(book, r, fake, attempt, T0 + 60_000);
  const purchase = p.purchases[0];

  const opened = fake.chargebackOpenedEvent({
    transaction_id: purchase.provider_transaction_id!, dispute_id: "dp_cc",
    amount_minor: 25500, currency: "USD", deadline: new Date(T0 + 20 * DAY).toISOString(),
  });
  await receiveWebhook(book, r, fake, opened.rawBody, opened.signatureHeader, T0 + 10 * DAY);
  const closed = fake.chargebackClosedEvent({
    transaction_id: purchase.provider_transaction_id!, dispute_id: "dp_cc", status: "lost",
  });
  const res = await receiveWebhook(book, r, fake, closed.rawBody, closed.signatureHeader, T0 + 20 * DAY);
  assert.equal(res.outcome, "chargeback_closed");
  const restored = p.credits.filter((c) => c.source_ref?.startsWith("chargeback-restore:"));
  assert.equal(restored.reduce((a, c) => a + c.amount, 0), 396); // the credit portion, like-for-like
  assert.ok(!restored.some((c) => c.type === "refund_credit")); // the card portion is NOT restored — the provider reversed it
});

// ——— The amount mismatch, with credit held (A.1.4's refusal) ———

test("amount mismatch with credit held: the holds stand for the completion remedy; the refund remedy releases them", async () => {
  // Completion remedy: settle $300 against the $255 remainder.
  const a = workedExample();
  const attA = (await beginCheckout(a.book, a.r, a.fake, a.p.person_id, "package", T0, { base_url: BASE })).attempt;
  const resA = await settleAttempt(a.book, a.r, a.fake, attA, T0 + 60_000, { amount_minor: 30000 });
  assert.equal(resA.outcome, "amount_mismatch");
  assert.equal(a.firstBlock.status, "held"); // the holds STAND — the completion remedy needs them
  const caseA = a.book.failure_cases.find((c) => c.state === "amount_mismatch");
  assert.ok(caseA);
  const done = resolveAmountMismatch(a.book, a.r, caseA.case_id, "complete_at_entitled_price", T0 + DAY);
  const donePurchase = a.p.purchases.find((x) => x.purchase_id === caseA.purchase_id);
  assert.equal(donePurchase?.fulfilment_state, "fulfilled");
  assert.equal(donePurchase?.payment_composition?.provider_amount, 255);
  assert.equal(donePurchase?.credit_basis, 402); // DP-3, on the remedied record too
  assert.equal(a.firstBlock.status, "spent");
  assert.equal(done.remedy_record?.amount, 45); // the provider excess: $300 settled − $255 entitled

  // Refund remedy: the settled provider money goes back, the holds release.
  const b = workedExample();
  const before = JSON.stringify(b.p.credits.filter((c) => c.type !== "bridge"));
  const attB = (await beginCheckout(b.book, b.r, b.fake, b.p.person_id, "package", T0, { base_url: BASE })).attempt;
  const resB = await settleAttempt(b.book, b.r, b.fake, attB, T0 + 60_000, { amount_minor: 30000 });
  assert.equal(resB.outcome, "amount_mismatch");
  const caseB = b.book.failure_cases.find((c) => c.state === "amount_mismatch");
  assert.ok(caseB);
  const refunded = resolveAmountMismatch(b.book, b.r, caseB.case_id, "refund_settled_amount", T0 + DAY);
  assert.equal(refunded.remedy_record?.amount, 300); // the full settled provider amount
  assert.equal(JSON.stringify(b.p.credits.filter((c) => c.type !== "bridge")), before); // holds released byte-identically
});

// ——— Criterion 11: the defaults are config ———

test("criterion 11: the DP defaults and the hold lifetime are config rows — changing the row changes the behaviour, no code change", async () => {
  const { r, p } = workedExample();
  // DP-1 off: the first-block credit no longer auto-applies.
  const noFirstBlock = planCreditApplication(p, "flagship", 651, T0, {
    ...CREDIT_CONSUMPTION,
    defaults: { ...CREDIT_CONSUMPTION.defaults, first_block_auto_apply: false },
  });
  assert.ok(!noFirstBlock.lines.some((l) => l.type === "first_block"));
  assert.equal(noFirstBlock.remainder, 651 - 249);
  // DP-2 off: no general credit applies; the restricted still does.
  const noGeneral = planCreditApplication(p, "flagship", 651, T0, {
    ...CREDIT_CONSUMPTION,
    defaults: { ...CREDIT_CONSUMPTION.defaults, general_credit_auto_apply: false },
  });
  assert.deepEqual(noGeneral.lines.map((l) => l.type), ["first_block"]);
  // DP-3's alternative reading is the same function's other value.
  const composition = {
    credit_lines: [
      { credit_id: "x", type: "first_block" as const, amount: 147, restricted_to: "flagship" as const },
      { credit_id: "y", type: "completion" as const, amount: 249, restricted_to: null },
    ],
    provider_amount: 255, provider_transaction_id: "txn",
  };
  assert.equal(creditBasisFor(651, composition), 402);
  assert.equal(creditBasisFor(651, composition, {
    ...CREDIT_CONSUMPTION,
    defaults: { ...CREDIT_CONSUMPTION.defaults, bridge_basis_rule: "full_resolver_amount" },
  }), 651);
  // The hold lifetime is the attempt's lifetime: the expiry sweep
  // reads checkout_attempt_expires_minutes, and the holds ride it.
  const ctx = workedExample();
  const { attempt } = await beginCheckout(ctx.book, ctx.r, ctx.fake, ctx.p.person_id, "package", T0, { base_url: BASE });
  const ttlMs = C.checkout_attempt_expires_minutes * 60_000;
  assert.deepEqual(expireStaleAttempts(ctx.book, T0 + ttlMs - 1, ctx.r), []);
  assert.equal(ctx.firstBlock.status, "held");
  const expired = expireStaleAttempts(ctx.book, T0 + ttlMs, ctx.r);
  assert.deepEqual(expired.map((x) => x.attempt_id), [attempt.attempt_id]);
  assert.equal(ctx.firstBlock.status, "vested"); // released with the attempt
});

// ——— The resolver never sees credit (A.8) ———

test("A.8: credit never changes the price, the door, or the reason — a credited buyer and an uncredited buyer resolve identically", async () => {
  const rich = workedExample();
  const poor = setup();
  const q = listBuyer(poor.r, "nocredit@example.com");
  startStarter(poor.r, q, T0);
  completeStarter(poor.r, q, T0);
  const a = await beginCheckout(rich.book, rich.r, rich.fake, rich.p.person_id, "package", T0, { base_url: BASE });
  const b = await beginCheckout(poor.book, poor.r, poor.fake, q.person_id, "package", T0, { base_url: BASE });
  assert.equal(a.attempt.resolved.price, b.attempt.resolved.price);
  assert.equal(a.attempt.resolved.reason, b.attempt.resolved.reason);
  assert.equal(a.attempt.door, b.attempt.door);
});
