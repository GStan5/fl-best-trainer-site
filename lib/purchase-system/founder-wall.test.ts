// S-C8 — the founding wall's consent record: captured, changeable,
// and the wall renders granted names only. Absence is the default.

import assert from "node:assert/strict";
import test from "node:test";
import { createRegistry } from "./spine";
import { captureWallConsent, consentedWallEntries, wallConsentFor } from "./founder-wall";

const T1 = "2026-12-21T15:00:00.000Z";
const T2 = "2026-12-22T15:00:00.000Z";

test("no record means never listed — the default is absence", () => {
  const r = createRegistry();
  assert.equal(wallConsentFor(r, "p-1"), null);
  assert.deepEqual(consentedWallEntries(r), []);
});

test("granted with a name lists; refused and nameless grants do not", () => {
  const r = createRegistry();
  captureWallConsent(r, "p-1", "granted", T1, "founding_settlement", "Joan");
  captureWallConsent(r, "p-2", "refused", T1, "founding_settlement", "Bob");
  captureWallConsent(r, "p-3", "granted", T1, "founding_settlement", null);
  assert.deepEqual(consentedWallEntries(r), [{ person_id: "p-1", display_name: "Joan" }]);
});

test("the member can change it at any time — the latest answer is the record", () => {
  const r = createRegistry();
  captureWallConsent(r, "p-1", "granted", T1, "founding_settlement", "Joan");
  captureWallConsent(r, "p-1", "revoked", T2, "member_account");
  assert.equal(wallConsentFor(r, "p-1")?.consent, "revoked");
  assert.deepEqual(consentedWallEntries(r), []);
  captureWallConsent(r, "p-1", "granted", T2, "member_account", "Joan M");
  assert.deepEqual(consentedWallEntries(r), [{ person_id: "p-1", display_name: "Joan M" }]);
});
