// S9 tests — the store-wide sensitive-data scan (spec §5.5, §7
// criterion 19).
//
// Criterion 19: no card number, bank detail, or provider
// credential exists anywhere in the instance store, PROVEN by a
// store-wide scan. The proof has two halves, both here:
//   1. A full purchase journey persisted through the real store
//      scans CLEAN — through the store interface and over the
//      actual on-disk bytes.
//   2. The detectors actually bite: a Luhn-valid card number and
//      a provider credential planted in the store ARE found, by
//      kind and location — while look-alikes that are not card
//      numbers (a failed-Luhn digit run, a millisecond timestamp
//      held as a number) are not flagged.
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts --module commonjs --target es2020 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/scan.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { createAccount, createRegistry, iso } from "./spine";
import { checkout } from "./resolver";
import { grantBridgeEntitlements } from "./bridge";
import { issueCredit, issueManualCredit } from "./ledger";
import { createGuaranteeBook } from "./guarantee";
import { FilePurchaseStore } from "./store";
import { scanInstanceDir, scanPurchaseStore, scanText, scanValue } from "./scan";
import type { Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();

// ——— The detectors bite, and only where they should ———

test("detectors: a Luhn-valid card number is found; a failed-Luhn run and a numeric timestamp are not", () => {
  const hits = scanText("note", "the customer read out 4242 4242 4242 4242 on the call");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].kind, "card_number");

  // Same shape, one digit changed — fails Luhn, is not a card number.
  assert.deepEqual(scanText("note", "reference 4242 4242 4242 4241 was quoted"), []);
  // A millisecond timestamp is a NUMBER in the store, never scanned;
  // as a bare digit run it also fails the card shape's checksum.
  assert.deepEqual(scanValue("meta", { at: 1797000000000, seq: 42 }), []);
  assert.deepEqual(scanText("note", "settled at 2026-12-10T15:00:00.000Z in full"), []);
});

test("detectors: provider credentials, IBANs, and sensitive field names are found", () => {
  const cred = scanText("note", "key sk_test_4eC39HqLyjWDarjtT1zdp7dc was pasted into the ticket");
  assert.equal(cred.length, 1);
  assert.equal(cred[0].kind, "provider_credential");

  const hook = scanText("note", "signing secret whsec_9f8e7d6c5b4a3210 was rotated");
  assert.equal(hook.length, 1);
  assert.equal(hook[0].kind, "provider_credential");

  const iban = scanText("note", "paid to DE89 3704 0044 0532 0130 00 directly");
  assert.equal(iban.length, 1);
  assert.equal(iban[0].kind, "bank_detail");

  const field = scanValue("record", { card_number: "anything", nested: [{ cvv: "123" }] });
  assert.equal(field.length, 2);
  assert.ok(field.every((f) => f.kind === "sensitive_field"));
});

// ——— The clean journey: the proof criterion 19 asks for ———

const buildJourneyRegistry = (): Registry => {
  const r = createRegistry();
  const p = createAccount(r, "acct-scan", "scan@example.com", T0);
  p.window = null; p.lock = null;
  const buy = checkout(r, p.person_id, "package", "card-scan-1", T0).purchase;
  grantBridgeEntitlements(r, p.person_id, buy.purchase_id, T0);
  issueCredit(r, p, {
    type: "referral", amount: 10,
    reason: "Your $10 thank-you is real now — the first Flagship purchase completed.",
    source_ref: "scan-test-referral",
  }, T0);
  issueManualCredit(r, p.person_id, {
    amount: 25, reason: "A goodwill credit for the trouble with your start date.",
    authority: { tier: "desk", issued_by: "scan-test", ticket_ref: "scan-test-ticket" },
  }, T0);
  return r;
};

test("criterion 19: a full purchase journey in the durable store scans clean — interface and disk bytes", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ps-scan-"));
  const store = new FilePurchaseStore(root);
  const r = buildJourneyRegistry();
  store.saveRegistry(r);
  store.saveGuaranteeBook(createGuaranteeBook());

  assert.deepEqual(scanPurchaseStore(store), []);
  assert.deepEqual(scanInstanceDir(root, store.business_id), []);
});

// ——— The poisoned store: the scan is evidence, not decoration ———

test("criterion 19: planted card number and credential in the store are found, by kind", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ps-scan-poison-"));
  const store = new FilePurchaseStore(root);
  const r = buildJourneyRegistry();
  const p = Object.values(r.persons)[0];
  const buy = p.purchases[0];

  // A card number lands in an event reason (the classic leak: a
  // support note quoting the customer), and a credential lands in
  // a credit's reason. Both are appends — the store accepts them;
  // the SCAN is what catches them.
  buy.events.push({
    event_id: "event-scan-poison-1", type: "problem_reported",
    at: iso(T0), ticket_ref: "scan-poison-ticket",
    reason: "Customer read out their card 4242 4242 4242 4242 on the support call.",
  });
  issueCredit(r, p, {
    type: "manual", amount: 5,
    reason: "Desk note pasted the key sk_test_4eC39HqLyjWDarjtT1zdp7dc by mistake.",
    source_ref: "scan-poison-credit",
  }, T0);
  store.saveRegistry(r);
  store.saveGuaranteeBook(createGuaranteeBook());

  const viaStore = scanPurchaseStore(store);
  const kinds = new Set(viaStore.map((f) => f.kind));
  assert.ok(kinds.has("card_number"), `expected a card_number finding, got ${JSON.stringify(viaStore)}`);
  assert.ok(kinds.has("provider_credential"), `expected a provider_credential finding, got ${JSON.stringify(viaStore)}`);
  // Findings never print the secret itself back:
  for (const f of viaStore) {
    assert.ok(!f.detail.includes("4242424242424242"), "finding must mask the number");
    assert.ok(!f.detail.includes("4eC39HqLyjWDarjtT1zdp7dc"), "finding must mask the credential");
  }

  const viaDisk = scanInstanceDir(root, store.business_id);
  const diskKinds = new Set(viaDisk.map((f) => f.kind));
  assert.ok(diskKinds.has("card_number") && diskKinds.has("provider_credential"));
});
