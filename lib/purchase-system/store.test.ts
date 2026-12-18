// S2 tests — durable persistence behind the S1 shapes (spec Part A,
// owed item 1). The store under test is the preview-local
// FilePurchaseStore: the repo's only database is the production Neon
// instance, which build plan §4 forbids as a target, so these tests
// run against throwaway directories and never touch a database.
// Run with the same per-file node --test pattern as the other suites.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  completeStarter, createAccount, createRegistry, downloadGuide, startStarter,
} from "./spine";
import { checkout, refundPurchase, resolvePrice } from "./resolver";
import {
  attributeAccountCreation, onFlagshipPurchase,
} from "./referral";
import {
  createGuaranteeBook, evaluateGuarantee, type TrainingEvidence,
} from "./guarantee";
import { AppendOnlyViolation, FilePurchaseStore } from "./store";
import type { Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

const tmpRoot = () => fs.mkdtempSync(path.join(os.tmpdir(), "ps-store-"));
const open = (root: string, businessId?: string) => new FilePurchaseStore(root, businessId);

// A buyer journey that touches every persisted shape: a window
// purchase, a referral pair with vesting, a refund (events), and a
// price-protection-free credit set. Returns the ids to assert on.
function journey(store: FilePurchaseStore): { reg: Registry; memberId: string; friendPurchaseId: string } {
  const reg = store.loadRegistry();
  const member = createAccount(reg, "acct-member", "member@example.com", T0);
  const friend = downloadGuide(reg, "friend@example.com", T0);
  createAccount(reg, "acct-friend", "friend@example.com", T0);
  attributeAccountCreation(reg, friend, member.referral.code, T0);
  const out = checkout(reg, friend.person_id, "package", "card-friend", T0 + DAY);
  onFlagshipPurchase(reg, friend, out.purchase, null, T0 + DAY);
  store.saveRegistry(reg);
  return { reg, memberId: member.person_id, friendPurchaseId: out.purchase.purchase_id };
}

// ——— Durability: state survives a reload, prices still resolve ———

test("durable round-trip: purchases, credits, and referral state survive a reload intact", () => {
  const root = tmpRoot();
  const { friendPurchaseId } = journey(open(root));

  const reg2 = open(root).loadRegistry();
  const friend = Object.values(reg2.persons).find((p) => p.emails.includes("friend@example.com"))!;
  const buy = friend.purchases.find((x) => x.purchase_id === friendPurchaseId)!;
  assert.equal(buy.amount_paid, 763);
  assert.equal(buy.door, "window");
  assert.equal(buy.price_reason.length > 0, true);
  assert.equal(buy.entitlements[0].kind, "program_ownership");
  // The $10 thank-yous vested on the friend's first purchase — and
  // the vesting survived the reload (criterion 13, re-proven durable).
  assert.equal(friend.credits.filter((c) => c.type === "referral" && c.status === "vested").length, 1);
  const member = Object.values(reg2.persons).find((p) => p.emails.includes("member@example.com"))!;
  assert.equal(member.referral.referred_buyers, 1);
  assert.equal(member.referral.grants.length, 1);
  assert.equal(member.credits.filter((c) => c.status === "vested").length, 1);
});

test("criterion 21 re-proven against the store: checkout after a reload still creates no window and no entitlement", () => {
  const root = tmpRoot();
  const store = open(root);
  const reg = store.loadRegistry();
  const p = createAccount(reg, "acct-1", "direct@example.com", T0);
  // No door was used for this person beyond the account itself; close
  // the window by buying long after it lapsed, at list.
  const out = checkout(reg, p.person_id, "package", "card-1", T0 + 45 * DAY);
  assert.equal(out.purchase.door, "list");
  store.saveRegistry(reg);

  const reg2 = open(root).loadRegistry();
  const p2 = reg2.persons[p.person_id];
  assert.equal(p2.window?.consumed_at, null); // checkout consumed nothing
  const again = resolvePrice(p2, "program_only", T0 + 46 * DAY);
  assert.equal(again.state, "list"); // and no entitlement appeared
});

test("both completer paths resolve from reloaded state (standalone $651, membership $763)", () => {
  const root = tmpRoot();
  const store = open(root);
  const reg = store.loadRegistry();
  const solo = createAccount(reg, "acct-solo", "solo@example.com", T0);
  startStarter(reg, solo, T0 + DAY); // default road: standalone
  completeStarter(reg, solo, T0 + 50 * DAY);
  const mem = createAccount(reg, "acct-mem", "mem@example.com", T0);
  startStarter(reg, mem, T0 + DAY, "premium_first_month");
  completeStarter(reg, mem, T0 + 50 * DAY);
  store.saveRegistry(reg);

  const reg2 = open(root).loadRegistry();
  const later = T0 + 300 * DAY;
  assert.equal(resolvePrice(reg2.persons[solo.person_id], "package", later).price, 651);
  assert.equal(resolvePrice(reg2.persons[solo.person_id], "program_only", later).price, 351);
  assert.equal(resolvePrice(reg2.persons[mem.person_id], "package", later).price, 763);
  assert.equal(resolvePrice(reg2.persons[mem.person_id], "program_only", later).price, 463);
});

// ——— Append-only enforcement ———

test("append-only: editing a persisted event, dropping an event, or changing a credit amount is refused", () => {
  const root = tmpRoot();
  const store = open(root);
  const { reg, friendPurchaseId } = journey(store);
  const friend = Object.values(reg.persons).find((p) => p.emails.includes("friend@example.com"))!;
  const buy = friend.purchases.find((x) => x.purchase_id === friendPurchaseId)!;

  buy.events[0].reason = "rewritten history";
  assert.throws(() => store.saveRegistry(reg), AppendOnlyViolation);

  const reg2 = open(root).loadRegistry();
  const friend2 = Object.values(reg2.persons).find((p) => p.emails.includes("friend@example.com"))!;
  const buy2 = friend2.purchases.find((x) => x.purchase_id === friendPurchaseId)!;
  buy2.events.splice(0, 1); // drop the "purchased" event
  assert.throws(() => open(root).saveRegistry(reg2), AppendOnlyViolation);

  const reg3 = open(root).loadRegistry();
  const friend3 = Object.values(reg3.persons).find((p) => p.emails.includes("friend@example.com"))!;
  friend3.credits[0].amount = 9999; // rewrite a ledger amount
  assert.throws(() => open(root).saveRegistry(reg3), AppendOnlyViolation);

  const reg4 = open(root).loadRegistry();
  const friend4 = Object.values(reg4.persons).find((p) => p.emails.includes("friend@example.com"))!;
  friend4.credits.splice(0, 1); // delete a ledger entry
  assert.throws(() => open(root).saveRegistry(reg4), AppendOnlyViolation);
});

test("the logs only grow: earlier lines are byte-identical after later saves", () => {
  const root = tmpRoot();
  const store = open(root);
  const { reg, memberId } = journey(store);
  const dir = path.join(root, "fl-best-trainer");
  const eventsBefore = fs.readFileSync(path.join(dir, "events.jsonl"), "utf8");
  const creditsBefore = fs.readFileSync(path.join(dir, "credits.jsonl"), "utf8");
  assert.ok(eventsBefore.length > 0 && creditsBefore.length > 0);

  // More history: a refund appends events to the member's own purchase.
  const member = reg.persons[memberId];
  const out = checkout(reg, member.person_id, "program_only", "card-member", T0 + 45 * DAY);
  refundPurchase(reg, member.person_id, out.purchase.purchase_id, T0 + 46 * DAY);
  store.saveRegistry(reg);

  const eventsAfter = fs.readFileSync(path.join(dir, "events.jsonl"), "utf8");
  const creditsAfter = fs.readFileSync(path.join(dir, "credits.jsonl"), "utf8");
  assert.ok(eventsAfter.startsWith(eventsBefore), "events log must be a strict extension");
  assert.ok(eventsAfter.length > eventsBefore.length);
  assert.ok(creditsAfter.startsWith(creditsBefore), "credits log must be a strict extension");
});

// ——— Per-instance separation ———

test("per-instance from the first write: two businesses share a root and see nothing of each other", () => {
  const root = tmpRoot();
  const a = open(root, "fl-best-trainer");
  const regA = a.loadRegistry();
  createAccount(regA, "acct-1", "a@example.com", T0);
  a.saveRegistry(regA);

  const b = open(root, "bakery-instance");
  const regB = b.loadRegistry();
  assert.equal(regB.business_id, "bakery-instance");
  assert.equal(Object.keys(regB.persons).length, 0);
  // And a registry of one business is refused by the other's store.
  assert.throws(() => b.saveRegistry(regA), /never share a store/);
  assert.equal(Object.keys(open(root, "fl-best-trainer").loadRegistry().persons).length, 1);
});

// ——— Durable ids ———

test("durable ids: ids minted after a reload never reuse an earlier id, and the counter never regresses", () => {
  const root = tmpRoot();
  const store = open(root);
  const reg = store.loadRegistry();
  const p1 = createAccount(reg, "acct-1", "one@example.com", T0);
  const out1 = checkout(reg, p1.person_id, "package", "card-1", T0 + DAY);
  store.saveRegistry(reg);
  const seqBefore = reg.seq;

  const reg2 = open(root).loadRegistry();
  assert.equal(reg2.seq, seqBefore);
  const p2 = createAccount(reg2, "acct-2", "two@example.com", T0 + 2 * DAY);
  const out2 = checkout(reg2, p2.person_id, "package", "card-2", T0 + 2 * DAY);
  assert.notEqual(p2.person_id, p1.person_id);
  assert.notEqual(out2.purchase.purchase_id, out1.purchase.purchase_id);
  assert.ok(reg2.seq > seqBefore);
  open(root).saveRegistry(reg2);

  // A stale registry (counter behind the persisted high-water mark)
  // is refused: saving it could re-mint a used id.
  const stale = createRegistry();
  stale.seq = 1;
  assert.throws(() => open(root).saveRegistry(stale), AppendOnlyViolation);
});

// ——— Guarantee book ———

test("guarantee book round-trips through the store, linked to the record", () => {
  const root = tmpRoot();
  const store = open(root);
  const reg = store.loadRegistry();
  const p = createAccount(reg, "acct-1", "buyer@example.com", T0);
  const out = checkout(reg, p.person_id, "package", "card-1", T0 + DAY);
  const book = createGuaranteeBook();
  const ev: TrainingEvidence = {
    baselineRecorded: true,
    blockSessions: Array.from({ length: 12 }, () => ({ prescribedSets: 9, loggedSets: 9, boundaryStop: false })),
    retest: {
      submittedAt: new Date(T0 + 42 * DAY).toISOString(), isFirstRetest: true,
      variables: [
        { direction: "higher_better", floor: null },
        { direction: "higher_better", floor: null },
      ],
      baseline: [6, 20], retest: [6, 20],
    },
  };
  const claim = evaluateGuarantee(book, p, out.purchase.purchase_id, ev, T0 + 43 * DAY);
  assert.equal(claim.status, "eligible");
  store.saveRegistry(reg);
  store.saveGuaranteeBook(book);

  const store2 = open(root);
  const book2 = store2.loadGuaranteeBook();
  assert.equal(book2.claims[out.purchase.purchase_id].status, "eligible");
  const reg2 = store2.loadRegistry();
  assert.equal(reg2.persons[p.person_id].purchases[0].guarantee_state, "eligible");
  assert.equal(reg2.persons[p.person_id].purchases[0].guarantee_claim_id, claim.claim_id);
});
