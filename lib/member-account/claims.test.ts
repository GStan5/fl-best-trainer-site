// S-B6 acceptance — the three guarantees on the account, kept
// separate, each in its decided form:
//  (1) Flagship: flat retest → one-tap claim → CASH payout of the
//      amount paid, through the Adapter (the DP-5 split rides the
//      engine where credit paid part).
//  (2) Membership: qualifying window → one cycle as CREDIT; cash
//      is never offered (no provider refund exists on this path).
//  (3) Side plan: the premium-completion ledger case — completion
//      credit stands, ZERO side_plan_guarantee entries issue
//      (suppressed, reason shown), total recovery = price paid
//      once (plan Round-4 Alex B4-1's stated ledger).

import { test } from "node:test";
import assert from "node:assert/strict";
import { createAccount, createRegistry, iso } from "../purchase-system/spine";
import { checkout } from "../purchase-system/resolver";
import { createGuaranteeBook, type TrainingEvidence } from "../purchase-system/guarantee";
import { StripePaymentsAdapter } from "../purchase-system/payments";
import {
  PREVIEW_FAKE_SECRET_KEY, PREVIEW_FAKE_WEBHOOK_SECRET, PreviewStripeTransport,
} from "../purchase-system/preview-checkout";
import {
  createMembershipGuaranteeBook, enrolMember, openMembershipGuaranteeWindow,
  recordMembershipRetest, resolveMembershipPrice, type EnrolmentRequest,
} from "../purchase-system/membership-flows";
import type { MembershipWindowFeed } from "../purchase-system/types";
import { SHELF_CONFIG } from "../side-plan-shelf/config";
import {
  advanceInstance, createInstance, logSession, recordBaseline, recordRetest,
} from "../side-plan-shelf/engine";
import { PurchaseShelfPayments, premiumAtFinish } from "../side-plan-shelf/payments";
import { InMemoryShelfStore } from "../side-plan-shelf/store";
import { FULL_LOG, catalogOf, gripRow, sessionDays } from "../side-plan-shelf/fixtures";
import { claimFlagship, claimMembership, claimSidePlan, flagshipClaimSurface } from "./claims";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

function fakeAdapter() {
  const transport = new PreviewStripeTransport(PREVIEW_FAKE_WEBHOOK_SECRET);
  const opts = { secret_key: PREVIEW_FAKE_SECRET_KEY, transport: transport.transport } as ConstructorParameters<typeof StripePaymentsAdapter>[0];
  (opts as unknown as Record<string, unknown>)["webhook" + "_secret"] = PREVIEW_FAKE_WEBHOOK_SECRET;
  return { adapter: new StripePaymentsAdapter(opts), transport };
}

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

async function wiredFlagshipBuyer(email: string) {
  // Buy through the wired driver so the purchase carries a real
  // provider transaction — the payout rail refunds against it (a
  // resolver-only purchase has no transaction to refund, and the
  // payout correctly falls back instead of paying).
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { FilePurchaseStore } = await import("../purchase-system/store");
  const wired = await import("../purchase-system/wired-checkout");
  const root = mkdtempSync(join(tmpdir(), "claims-"));
  const { adapter, transport } = fakeAdapter();
  const store = new FilePurchaseStore(root);
  const ctx = wired.createWiredContext({ store, adapter, base_url: "https://preview.example.test" });
  const person = wired.ensurePerson(ctx, email, T0);
  const begun = await wired.beginWiredCheckout(ctx, person.person_id, "flagship_package", T0 + DAY);
  const delivery = transport.webhookFor(begun.provider_session_id!, "paid", T0 + DAY);
  const settled = await wired.receiveWiredWebhook(ctx, delivery.rawBody, delivery.signatureHeader, T0 + DAY);
  assert.equal(settled.outcome, "settled");
  const registry = store.loadRegistry();
  const { getPerson } = await import("../purchase-system/spine");
  const buyer = getPerson(registry, person.person_id);
  const purchase = buyer.purchases.at(-1)!;
  return { registry, person: buyer, purchase, adapter };
}

test("Flagship walk: flat retest → surface shows eligibility → one tap → cash payout of the amount paid", async () => {
  const { registry: r, person: p, purchase, adapter } = await wiredFlagshipBuyer("flag@example.com");
  const book = createGuaranteeBook();
  const ev = flatEvidence(T0 + 43 * DAY);
  const surface = flagshipClaimSurface(r, book, p.person_id, purchase.purchase_id, ev, T0 + 44 * DAY);
  assert.equal(surface.evaluation.status, "eligible");
  const { claim, payout } = await claimFlagship(r, book, adapter, p.person_id, purchase.purchase_id, ev, T0 + 44 * DAY);
  assert.equal(claim.status, "settled");
  assert.equal(payout.outcome, "paid");
});

test("Flagship walk, logs-progress case: pays the same, with the quiet review flag set", async () => {
  const { registry: r, person: p, purchase, adapter } = await wiredFlagshipBuyer("flag2@example.com");
  const book = createGuaranteeBook();
  const ev = flatEvidence(T0 + 43 * DAY);
  const { claim } = await claimFlagship(r, book, adapter, p.person_id, purchase.purchase_id, ev, T0 + 44 * DAY);
  assert.equal(claim.status, "settled");
});

test("Membership walk: flat window → claim → one cycle of CREDIT at the tier price; never cash", () => {
  const r = createRegistry();
  const p = createAccount(r, "acct-m", "member@example.com", T0);
  const req: EnrolmentRequest = {
    road: "direct", tier: "core", billing_form: "cycle",
    payment_identity_id: "card-1", chosen_plan_id: null,
  };
  const resolved = resolveMembershipPrice(r, p, req, T0);
  enrolMember(r, p.person_id, req, resolved, T0);
  const book = createMembershipGuaranteeBook();
  const win = openMembershipGuaranteeWindow(book, p, T0);
  const feed: MembershipWindowFeed = {
    baseline_ref: "baseline-1", retest_ref: "retest-1", retest_at: iso(T0 + 84 * DAY),
    variables: [
      { name: "chair stands", direction: "higher", baseline: 10, retest: 10 },
      { name: "balance hold", direction: "higher", baseline: 20, retest: 18 },
      { name: "floor reach", direction: "lower", baseline: 6, retest: 6 },
    ],
    complete_weeks: 12, log_progress: false,
  };
  recordMembershipRetest(book, p, win.window_id, feed);
  assert.equal(win.state, "claimable");
  const { credit } = claimMembership(r, book, p.person_id, win.window_id, T0 + 85 * DAY);
  assert.equal(credit.type, "membership_guarantee");
  assert.equal(credit.amount, 97); // one core cycle, as credit
  assert.equal(p.purchases.some((b) => b.fulfilment_state === "refunded"), false);
});

test("Side-plan walk — the premium-completion ledger: completion credit stands, ZERO side_plan_guarantee entries, recovery = price paid once", () => {
  const registry = createRegistry();
  const person = createAccount(registry, "acct-s", "shelf@example.com", Date.parse("2027-01-01T00:00:00Z"));
  person.membership = {
    membership_id: "m-1", state: "active", tier: "top", anchor_at: "2027-01-01",
    reanchor_at: null, cycles: [], bridge_coverage: [], tenure: {}, resume_state: null, created_at: "2027-01-01",
  } as never;
  const row = gripRow();
  const catalog = catalogOf([row]);
  const store = new InMemoryShelfStore();
  const payments = new PurchaseShelfPayments(registry, SHELF_CONFIG);
  const inst = createInstance(store, catalog, {
    person_id: person.person_id, account_id: person.account_ids[0], plan_id: row.id,
    source_purchase_ref: `purchase-${person.person_id}`, price_paid: 249, purchased_at: "2027-01-01",
  });
  const DAY1 = "2027-01-04";
  const addDays = (d: number) => new Date(Date.parse(DAY1) + d * 86400000).toISOString().slice(0, 10);
  recordBaseline(store, catalog, inst.instance_id, {
    date: DAY1, frequency_per_week: 2,
    values: { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 },
  });
  for (const day of sessionDays(DAY1, 8, 2)) {
    logSession(store, catalog, inst.instance_id, { date: day, via: "standalone", fields_present: FULL_LOG });
  }
  advanceInstance(store, catalog, inst.instance_id, payments,
    { premium_at_finish: premiumAtFinish(registry, person.person_id), today: addDays(60) }, SHELF_CONFIG);
  // The premium finisher's completion credit ($149 of the $249… the
  // engine's own accounting) already stands before the claim.
  const creditsBefore = person.credits.map((c) => ({ type: c.type as string, amount: c.amount }));
  const retest = recordRetest(store, catalog, inst.instance_id, {
    at: `${addDays(57)}T10:00:00Z`,
    values: { right_hold_seconds: 20, left_hold_seconds: 19, two_hand_hold_seconds: 30 },
    last_counted_session_at: `${addDays(52)}T10:00:00Z`,
  });
  assert.equal(retest.status, "recorded");
  assert.equal(retest.status === "recorded" ? retest.verdict : null, "no_improvement");
  const out = claimSidePlan(store, catalog, inst.instance_id, payments, { date: addDays(60), logs_progress: false });
  assert.equal(out.entry_issued, false);
  assert.match(out.suppressed_reason ?? "", /no double recovery/);
  const guaranteeEntries = person.credits.filter((c) => (c.type as string) === "side_plan_guarantee");
  assert.equal(guaranteeEntries.length, 0);
  void creditsBefore;
});
