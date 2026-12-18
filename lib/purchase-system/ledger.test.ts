// S4 tests — the completed credit ledger + the one account statement
// (spec §5.3; criteria 15, 16; the bridge entry is S3's open item 4).
// Every credit type the decided record names now has an issuance
// path, every entry carries its source and expiry, manual credits
// are enforced against the resolution authority matrix, and the
// statement renders purchases + credits + bridge + entitlements +
// membership in plain customer language.
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/ledger.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  createAccount, createRegistry, downloadGuide, iso,
} from "./spine";
import { checkout } from "./resolver";
import {
  grantBridgeEntitlements, openCreditWindowAtFirstRetest, redeemBridgeCredit,
} from "./bridge";
import { startMembership } from "./membership";
import {
  accountStatement, attributeAccountCreation, onFlagshipPurchase,
} from "./referral";
import {
  bridgeEntryFor, issueCredit, issueManualCredit,
  issueMembershipGuaranteeCredit, issueSidePlanCompletionCredit,
  recordFirstBlockCredit,
} from "./ledger";
import { CREDIT_TYPE_CONFIG } from "./config";
import { AppendOnlyViolation, FilePurchaseStore } from "./store";
import type { Person, PurchaseRecord, Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

/** An account holder with no door behind them: buys at list. */
const listBuyer = (r: Registry, email: string, at = T0) => {
  const p = createAccount(r, `acct-${email}`, email, at);
  p.window = null; p.lock = null;
  return p;
};

const buyAndGrant = (r: Registry, p: Person, at = T0): PurchaseRecord => {
  const buy = checkout(r, p.person_id, "package", "card-1", at).purchase;
  grantBridgeEntitlements(r, p.person_id, buy.purchase_id, at);
  return buy;
};

// ——— Criterion 15: non-guarantee remedies land as credit, never refunds ———

test("membership guarantee: a settled claim lands as one cycle of credit at the member's own tier — never a refund", () => {
  const r = createRegistry();
  const p = listBuyer(r, "mg@example.com");
  startMembership(r, p, "top", T0); // top tier, $196 a cycle
  const entry = issueMembershipGuaranteeCredit(r, p.person_id, "mg-claim-1", T0 + 90 * DAY);
  assert.equal(entry.type, "membership_guarantee");
  assert.equal(entry.amount, 196); // one cycle at the member's own tier
  assert.equal(entry.status, "vested");
  assert.equal(entry.expires_at, null); // credit never expires
  assert.equal(entry.source_ref, "mg-claim-1");
  assert.match(entry.reason, /membership guarantee/i);
  // It is a ledger credit: no purchase was refunded to produce it.
  assert.equal(p.purchases.length, 0);
  // The same claim never pays twice.
  const again = issueMembershipGuaranteeCredit(r, p.person_id, "mg-claim-1", T0 + 91 * DAY);
  assert.equal(again.credit_id, entry.credit_id);
  assert.equal(p.credits.filter((c) => c.type === "membership_guarantee").length, 1);
  // A core member's cycle is the core price — the amount follows the tier.
  const q = listBuyer(r, "mg2@example.com");
  startMembership(r, q, "core", T0);
  assert.equal(issueMembershipGuaranteeCredit(r, q.person_id, "mg-claim-2", T0).amount, 97);
});

test("side-plan completion: the amount PAID comes back as credit, once per purchase", () => {
  const r = createRegistry();
  const p = listBuyer(r, "comp@example.com");
  const entry = issueSidePlanCompletionCredit(r, p.person_id, {
    source_ref: "side-purchase-1", plan_name: "Grip", amount_paid: 149,
  }, T0 + 30 * DAY);
  assert.equal(entry.type, "completion");
  assert.equal(entry.amount, 149);
  assert.equal(entry.status, "vested");
  assert.equal(entry.expires_at, null);
  assert.match(entry.reason, /finished Grip/);
  const again = issueSidePlanCompletionCredit(r, p.person_id, {
    source_ref: "side-purchase-1", plan_name: "Grip", amount_paid: 149,
  }, T0 + 31 * DAY);
  assert.equal(again.credit_id, entry.credit_id);
  assert.equal(p.credits.filter((c) => c.type === "completion").length, 1);
});

test("the $147 first-block credit: config amount, credited once, never double-counted", () => {
  const r = createRegistry();
  const p = listBuyer(r, "fb@example.com");
  const entry = recordFirstBlockCredit(r, p.person_id, "first-block-1", T0);
  assert.equal(entry.type, "first_block");
  assert.equal(entry.amount, 147);
  assert.equal(entry.status, "vested");
  const again = recordFirstBlockCredit(r, p.person_id, "first-block-1", T0 + DAY);
  assert.equal(again.credit_id, entry.credit_id);
  assert.equal(p.credits.filter((c) => c.type === "first_block").length, 1);
});

// ——— Manual credit under the resolution authority matrix (§5.13) ———

test("manual credit: inside the tier it issues with its citation; above the tier the matrix refuses it", () => {
  const r = createRegistry();
  const p = listBuyer(r, "manual@example.com");
  const entry = issueManualCredit(r, p.person_id, {
    amount: 50, reason: "A goodwill credit for the trouble with your start date.",
    authority: { tier: "desk", issued_by: "support-desk", ticket_ref: "ticket-101" },
  }, T0);
  assert.equal(entry.type, "manual");
  assert.equal(entry.status, "vested");
  assert.equal(entry.authority_tier, "desk");
  assert.equal(entry.issued_by, "support-desk");
  assert.equal(entry.source_ref, "ticket-101");

  // Above the desk cap: refused by the matrix, nothing issued.
  assert.throws(() => issueManualCredit(r, p.person_id, {
    amount: 51, reason: "Too big for the desk.",
    authority: { tier: "desk", issued_by: "support-desk", ticket_ref: "ticket-102" },
  }, T0), /above the desk tier's \$50 limit/);
  // The manager tier carries it; the owner tier is uncapped.
  assert.equal(issueManualCredit(r, p.person_id, {
    amount: 250, reason: "A manager-approved credit.",
    authority: { tier: "manager", issued_by: "support-manager", ticket_ref: "ticket-103" },
  }, T0).amount, 250);
  assert.equal(issueManualCredit(r, p.person_id, {
    amount: 5000, reason: "An owner-approved credit.",
    authority: { tier: "owner", issued_by: "the owner", ticket_ref: "ticket-104" },
  }, T0).amount, 5000);
  // An unknown tier issues nothing at all.
  assert.throws(() => issueManualCredit(r, p.person_id, {
    amount: 10, reason: "No tier, no credit.",
    authority: { tier: "nobody", issued_by: "x", ticket_ref: "ticket-105" },
  }, T0), /not in the resolution authority matrix/);
  assert.equal(p.credits.filter((c) => c.type === "manual").length, 3);
});

test("the authority caps are config, not code: a different matrix changes what the desk may issue", () => {
  const r = createRegistry();
  const p = listBuyer(r, "caps@example.com");
  const tight = [{ tier: "desk", max_amount: 5 }];
  assert.throws(() => issueManualCredit(r, p.person_id, {
    amount: 25, reason: "Over the tight cap.",
    authority: { tier: "desk", issued_by: "support-desk", ticket_ref: "ticket-201" },
  }, T0, tight), /above the desk tier's \$5 limit/);
  assert.equal(issueManualCredit(r, p.person_id, {
    amount: 5, reason: "Inside the tight cap.",
    authority: { tier: "desk", issued_by: "support-desk", ticket_ref: "ticket-202" },
  }, T0, tight).amount, 5);
});

// ——— The bridge entry: the ledger's rendering of the bridge credit ———

test("bridge entry: the grant creates exactly one, mirroring the record through open and redeemed", () => {
  const r = createRegistry();
  const p = listBuyer(r, "bridge@example.com");
  const buy = buyAndGrant(r, p);
  const entry = bridgeEntryFor(p, buy.purchase_id);
  assert.ok(entry);
  assert.equal(entry.type, "bridge");
  assert.equal(entry.amount, 1200); // the basis: what was actually paid
  assert.equal(entry.status, "pending_retest");
  assert.equal(entry.source_ref, buy.purchase_id);
  assert.equal(entry.expires_at, null);

  // The grant step is idempotent — a retry creates no second entry.
  grantBridgeEntitlements(r, p.person_id, buy.purchase_id, T0);
  assert.equal(p.credits.filter((c) => c.type === "bridge").length, 1);

  // The first retest opens the window; the entry follows, with the
  // window's close as its expiry.
  openCreditWindowAtFirstRetest(p, buy, iso(T0 + 42 * DAY));
  assert.equal(entry.status, "open");
  assert.equal(entry.expires_at, buy.credit_window_closes_at);
  assert.match(entry.reason, /is open/);

  // Redemption renders on the entry too.
  redeemBridgeCredit(r, p.person_id, buy.purchase_id, "annual-purchase-1", T0 + 50 * DAY);
  assert.equal(entry.status, "redeemed");
  assert.equal(entry.expires_at, null);
  assert.match(entry.reason, /went toward your first annual premium/);
});

test("bridge credit never counts as spendable balance on the statement", () => {
  const r = createRegistry();
  const p = listBuyer(r, "balances@example.com");
  buyAndGrant(r, p);
  const st = accountStatement(p, T0);
  assert.equal(st.vested_balance_by_type.bridge ?? 0, 0);
  assert.equal(st.pending_total, 0); // pending_retest is not the referral "pending"
  assert.equal(st.credit_lines.some((l) => l.label.includes("Bridge")), false);
  assert.equal(st.bridge_lines.length, 1);
  assert.equal(st.bridge_lines[0].amount, 1200);
});

// ——— Expiry is a per-type config value, printed on the statement ———

test("expiry: every type's config says never-expires today, and a config change is honoured at issuance and printed", () => {
  for (const row of Object.values(CREDIT_TYPE_CONFIG)) assert.equal(row.expires_days, null);
  const r = createRegistry();
  const p = listBuyer(r, "expiry@example.com");
  const types = {
    ...CREDIT_TYPE_CONFIG,
    completion: { label: "Completion credit", expires_days: 30, restricted_to: null },
  };
  const entry = issueCredit(r, p, {
    type: "completion", amount: 20, reason: "A short-lived test credit.", source_ref: "exp-1",
  }, T0, types);
  assert.equal(entry.expires_at, iso(T0 + 30 * DAY));
  const line = accountStatement(p, T0).credit_lines.find((l) => l.label === "Completion credit");
  assert.equal(line?.expires_line, `Use by ${iso(T0 + 30 * DAY).slice(0, 10)}.`);
});

// ——— Criterion 16: one statement, every record, plain language ———

test("the statement renders purchases, credits, bridge, entitlements, and membership — with the paid-toward total plain", () => {
  const r = createRegistry();
  // The member: buys Flagship at list, is granted the bridge.
  const m = listBuyer(r, "member@example.com");
  const buy = buyAndGrant(r, m);
  // A friend buys through the member's link: the $10 vests.
  const f = downloadGuide(r, "friend@example.com", T0);
  createAccount(r, "acct-friend", "friend@example.com", T0);
  attributeAccountCreation(r, f, m.referral.code, T0);
  const fBuy = checkout(r, f.person_id, "package", "card-f", T0 + DAY).purchase;
  onFlagshipPurchase(r, f, fBuy, null, T0 + DAY);
  // The member's other credits: completion, manual, membership guarantee.
  issueSidePlanCompletionCredit(r, m.person_id, {
    source_ref: "side-purchase-9", plan_name: "Grip", amount_paid: 149,
  }, T0 + 2 * DAY);
  issueManualCredit(r, m.person_id, {
    amount: 25, reason: "A goodwill credit for the trouble with your start date.",
    authority: { tier: "desk", issued_by: "support-desk", ticket_ref: "ticket-301" },
  }, T0 + 2 * DAY);
  issueMembershipGuaranteeCredit(r, m.person_id, "mg-claim-9", T0 + 2 * DAY);

  const st = accountStatement(m, T0 + 3 * DAY);

  // Purchases: one line, the resolver's reason VERBATIM.
  assert.equal(st.purchase_lines.length, 1);
  assert.equal(st.purchase_lines[0].amount_paid, 1200);
  assert.equal(st.purchase_lines[0].reason, buy.price_reason);

  // Balances by type — every family present, bridge absent.
  assert.equal(st.vested_balance_by_type.referral, 10);
  assert.equal(st.vested_balance_by_type.completion, 149);
  assert.equal(st.vested_balance_by_type.manual, 25);
  assert.equal(st.vested_balance_by_type.membership_guarantee, 196); // bridge membership is top tier
  assert.equal(st.vested_balance_by_type.bridge ?? 0, 0);
  for (const line of st.credit_lines) assert.equal(line.expires_line, "Never expires.");

  // Bridge: waiting on the retest, no days counting yet.
  assert.equal(st.bridge_lines.length, 1);
  assert.equal(st.bridge_lines[0].status_word, "Waiting for your first retest");
  assert.equal(st.bridge_lines[0].days_remaining, null);

  // Entitlements and membership render too.
  assert.ok(st.entitlement_lines.some((l) => l.label.includes("Premium months") && l.status_word === "Live now"));
  assert.ok(st.entitlement_lines.some((l) => l.label.includes("Free side plan") && l.status_word === "Waiting for your pick"));
  assert.ok(st.membership_lines.some((l) => l.includes("covered by your Flagship purchase")));

  // Paid toward, plainly: $1,200 paid, all of it standing as bridge credit.
  assert.equal(st.paid_toward.flagship_paid_total, 1200);
  assert.equal(st.paid_toward.bridge_credit_total, 1200);
  assert.equal(st.paid_toward.bridge_redeemed_total, 0);
  assert.ok(st.paid_toward_lines.some((l) => l.includes("paid $1200 for Flagship")));
  assert.ok(st.paid_toward_lines.some((l) => l.includes("standing as credit toward your first annual premium")));

  // Plain language throughout the CUSTOMER-FACING text (every label,
  // reason, status word, and line — the machine-facing balance record
  // stays keyed by type, as it was before S4): no internal state
  // names leak, and the bridge is never spoken of as a tenancy.
  const text = [
    ...st.purchase_lines.flatMap((l) => [l.label, l.reason, l.status_line]),
    ...st.credit_lines.flatMap((l) => [l.label, l.status_word, l.reason, l.expires_line]),
    ...st.bridge_lines.flatMap((l) => [l.status_word, l.reason, l.floor_note ?? ""]),
    ...st.entitlement_lines.flatMap((l) => [l.label, l.status_word, l.detail]),
    ...st.membership_lines,
    ...st.paid_toward_lines,
    st.referral_summary,
  ].join("\n");
  assert.doesNotMatch(text, /\brent(al)?\b|\blease\b/i);
  for (const token of ["pending_retest", "bridge_free", "credit_state", "product_kind", "flagship_package", "membership_guarantee", "price_protection"]) {
    assert.ok(!text.includes(token), `statement leaked internal token ${token}`);
  }
});

test("bridge window on the statement: days remaining, and the floor — the window cannot close before the free months end", () => {
  const r = createRegistry();
  // An existing top-tier member, anchored at T0. Buying one day in
  // makes the bridge's three covered cycles end at T0+112 — past the
  // plain 90-day close of a day-2 retest — so the floor binds.
  const p = createAccount(r, "acct-floor", "floor@example.com", T0);
  p.window = null; p.lock = null;
  startMembership(r, p, "top", T0);
  const buy = checkout(r, p.person_id, "package", "card-1", T0 + DAY).purchase;
  grantBridgeEntitlements(r, p.person_id, buy.purchase_id, T0 + DAY);
  openCreditWindowAtFirstRetest(p, buy, iso(T0 + 2 * DAY));
  assert.equal(buy.credit_window_closes_at, iso(T0 + 112 * DAY)); // the floor, not day 92

  const st = accountStatement(p, T0 + 2 * DAY);
  assert.equal(st.bridge_lines.length, 1);
  const line = st.bridge_lines[0];
  assert.equal(line.status_word, "Open — ready to use toward your first annual premium");
  assert.equal(line.days_remaining, 110);
  assert.ok(line.floor_note?.includes(iso(T0 + 112 * DAY).slice(0, 10)));
  assert.ok(line.floor_note?.includes("free premium months end"));
});

// ——— The store's append-only guards hold over the new entries ———

test("store: S4 entries persist, and their identity fields are guarded like every other credit's", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ps-s4-"));
  const store = new FilePurchaseStore(root);
  const reg = store.loadRegistry();
  const p = listBuyer(reg, "store@example.com");
  const buy = buyAndGrant(reg, p);
  issueManualCredit(reg, p.person_id, {
    amount: 25, reason: "A goodwill credit.",
    authority: { tier: "desk", issued_by: "support-desk", ticket_ref: "ticket-401" },
  }, T0);
  store.saveRegistry(reg);

  const reg2 = new FilePurchaseStore(root).loadRegistry();
  const p2 = Object.values(reg2.persons)[0];
  const bridge = bridgeEntryFor(p2, buy.purchase_id);
  assert.ok(bridge);
  assert.equal(bridge.amount, 1200);
  assert.equal(bridge.status, "pending_retest");
  const manual = p2.credits.find((c) => c.type === "manual");
  assert.equal(manual?.authority_tier, "desk");
  assert.equal(manual?.source_ref, "ticket-401");

  // Tampering with a credit's source is a history rewrite — refused.
  const reg3 = new FilePurchaseStore(root).loadRegistry();
  const p3 = Object.values(reg3.persons)[0];
  p3.credits.find((c) => c.type === "manual")!.source_ref = "ticket-forged";
  assert.throws(() => new FilePurchaseStore(root).saveRegistry(reg3), AppendOnlyViolation);
});
