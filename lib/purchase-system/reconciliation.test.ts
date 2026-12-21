// Reconciliation-slice tests (2026-12-18) — the seam fixes between the
// purchase system, the side-plan shelf, and the 30/60 variation build:
//  1. side_plan_guarantee / side_plan_promo are NATIVE ledger types
//     (config rows + union members), labelled for the statement,
//     never expiring; the promo type carries its restriction as data.
//  2. CreditEntry.restricted_to is set at issuance (from the type's
//     config row) and enforced by the LEDGER's spend guard.
//  3. ONE plan vocabulary: the catalog ids. SIDE_PLAN_SHELF mirrors
//     the catalog (ids + availability), SIDE_PLAN_ID_MAP translates
//     legacy short ids at the boundary only, and a blocked or parked
//     plan can never be granted — not by choice, not by fallback.
// Run: npx tsc lib/purchase-system/*.ts lib/workout-skeleton/*.ts lib/hero-flow/*.ts --module commonjs --target es2022 --esModuleInterop --skipLibCheck --outDir /tmp/ps-test-build && node --test /tmp/ps-test-build/purchase-system/reconciliation.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { createAccount, createRegistry } from "./spine";
import { checkout } from "./resolver";
import { chooseFreeSidePlan, grantBridgeEntitlements } from "./bridge";
import { attributeAccountCreation, grantSidePlanUnlock, onFlagshipPurchase } from "./referral";
import { assertCreditSpendable, issueCredit } from "./ledger";
import {
  catalogPlanId, CREDIT_TYPE_CONFIG, shelfPlanById, SIDE_PLAN_ID_MAP, SIDE_PLAN_SHELF,
} from "./config";
import type { Person, Registry } from "./types";

const T0 = new Date("2026-12-10T15:00:00Z").getTime();
const DAY = 24 * 3600_000;

const listBuyer = (r: Registry, email: string, at = T0): Person => {
  const p = createAccount(r, `acct-${email}`, email, at);
  p.window = null; p.lock = null;
  return p;
};

const packageBuyerWithGrant = (r: Registry, email: string) => {
  const p = listBuyer(r, email);
  const buy = checkout(r, p.person_id, "package", "card-1", T0).purchase;
  grantBridgeEntitlements(r, p.person_id, buy.purchase_id, T0);
  return { p, buy };
};

// ——— Item 1: the two shelf types are native ———

test("the ledger's type config carries both shelf types: labelled, never expiring, the promo restricted as data", () => {
  assert.equal(CREDIT_TYPE_CONFIG.side_plan_guarantee.label, "Side-plan guarantee credit");
  assert.equal(CREDIT_TYPE_CONFIG.side_plan_guarantee.expires_days, null);
  assert.equal(CREDIT_TYPE_CONFIG.side_plan_guarantee.restricted_to, null);
  assert.equal(CREDIT_TYPE_CONFIG.side_plan_promo.label, "Side-plan promo credit — toward another side plan");
  assert.equal(CREDIT_TYPE_CONFIG.side_plan_promo.expires_days, null); // restricted, NOT expiring
  assert.equal(CREDIT_TYPE_CONFIG.side_plan_promo.restricted_to, "side_plans");
  // Every other type is unrestricted and never expiring — except
  // first_block, whose row the CREDIT-CONSUMPTION amendment (A.3
  // step 1) restricted to Flagship purchases: the $147 spends only
  // where it was earned. (This expectation predates the amendment
  // and was updated with it, not around it.)
  for (const [type, row] of Object.entries(CREDIT_TYPE_CONFIG)) {
    assert.equal(row.expires_days, null, `${type} must never expire`);
    if (type === "first_block") assert.equal(row.restricted_to, "flagship", "first_block is Flagship-restricted (consumption spec A.3)");
    else if (type !== "side_plan_promo") assert.equal(row.restricted_to, null, `${type} must be unrestricted`);
  }
});

// ——— Item 2: the restriction rides the entry; the ledger guard enforces it ———

test("a promo credit is issued with restricted_to from its type row, and the ledger's spend guard refuses other surfaces", () => {
  const r = createRegistry();
  const p = listBuyer(r, "promo@example.com");
  const promo = issueCredit(r, p, {
    type: "side_plan_promo", amount: 249,
    reason: "You finished a plan inside the promo window — the $249 you paid is back as credit toward another side plan.",
    source_ref: "shelf-promo:inst-1",
  }, T0);
  assert.equal(promo.restricted_to, "side_plans"); // data on the entry, not a type check at spend time
  assert.equal(promo.expires_at, null);
  assertCreditSpendable(promo, "side_plan"); // its one lawful surface
  assert.throws(() => assertCreditSpendable(promo, "membership"), /spendable only toward a side plan/);
  assert.throws(() => assertCreditSpendable(promo, "flagship"), /spendable only toward a side plan/);

  const plain = issueCredit(r, p, {
    type: "side_plan_guarantee", amount: 249,
    reason: "Your guarantee: you finished, retested, and nothing improved — the $249 you paid is back as credit.",
    source_ref: "shelf-guarantee:inst-1",
  }, T0);
  assert.equal(plain.restricted_to, null);
  assertCreditSpendable(plain, "side_plan");
  assertCreditSpendable(plain, "membership");
  assertCreditSpendable(plain, "flagship");
});

// ——— Item 3: one vocabulary, one mapping, fail-closed grants ———

// The catalog's twelve ids, pinned: side-plan-catalog-DRAFT.json is
// the authority; if the catalog changes, this pin is the deliberate
// update point for the purchase system's mirror.
const CATALOG_IDS = [
  "side-plan-grip", "side-plan-balance", "side-plan-walking", "side-plan-calves",
  "side-plan-flexibility", "side-plan-floor-get-up", "side-plan-sit-stand",
  "side-plan-stairs", "side-plan-overhead-reach", "side-plan-pick-up-floor",
  "side-plan-car-bed", "side-plan-energy-mood",
];

test("the purchase shelf mirrors the catalog exactly: same ids, catalog availability, one mapping table", () => {
  assert.deepEqual(SIDE_PLAN_SHELF.map((s) => s.id), CATALOG_IDS);
  assert.equal(shelfPlanById("side-plan-energy-mood")?.availability, "blocked");
  assert.equal(shelfPlanById("side-plan-floor-get-up")?.availability, "parked");
  assert.equal(shelfPlanById("side-plan-sit-stand")?.availability, "parked");
  assert.equal(shelfPlanById("side-plan-pick-up-floor")?.availability, "parked");
  assert.equal(shelfPlanById("side-plan-grip")?.availability, "available");
  // The mapping table covers every legacy short id and nothing else.
  assert.deepEqual(Object.values(SIDE_PLAN_ID_MAP).sort(), [...CATALOG_IDS].sort());
  assert.equal(catalogPlanId("grip"), "side-plan-grip");
  assert.equal(catalogPlanId("car-bed"), "side-plan-car-bed");
  assert.equal(catalogPlanId("side-plan-grip"), "side-plan-grip");
  assert.equal(catalogPlanId("not-a-plan"), null);
  assert.equal(shelfPlanById("energy-mood")?.id, "side-plan-energy-mood"); // short ids resolve at the boundary
});

test("chooseFreeSidePlan fails closed: the BLOCKED energy-mood plan can never be chosen, in either id form, and the row stays banked", () => {
  const r = createRegistry();
  const { p, buy } = packageBuyerWithGrant(r, "blocked@example.com");
  const row = buy.entitlements.find((x) => x.kind === "free_side_plan");
  assert.equal(row?.state, "banked");
  assert.throws(
    () => chooseFreeSidePlan(r, p.person_id, buy.purchase_id, "side-plan-energy-mood", T0 + DAY),
    /blocked — it cannot be chosen/,
  );
  assert.throws(
    () => chooseFreeSidePlan(r, p.person_id, buy.purchase_id, "energy-mood", T0 + DAY),
    /blocked — it cannot be chosen/,
  );
  assert.throws(
    () => chooseFreeSidePlan(r, p.person_id, buy.purchase_id, "side-plan-floor-get-up", T0 + DAY),
    /parked — it cannot be chosen/,
  );
  // Nothing was granted and nothing was dropped: still banked, no grant.
  assert.equal(row?.state, "banked");
  assert.equal(row?.plan_id, null);
  assert.equal(p.referral.grants.length, 0);
  assert.deepEqual(p.referral.owned_plan_ids, []);
  // And an available plan still chooses cleanly afterwards.
  const chosen = chooseFreeSidePlan(r, p.person_id, buy.purchase_id, "grip", T0 + DAY);
  assert.equal(chosen.state, "granted");
  assert.equal(chosen.plan_id, "side-plan-grip");
});

test("the referral fallback never grants a blocked or parked plan: with only those unowned, the unlock BANKS", () => {
  const r = createRegistry();
  const m = listBuyer(r, "member@example.com");
  // The member owns every AVAILABLE plan; parked + blocked stay unowned.
  m.referral.owned_plan_ids = SIDE_PLAN_SHELF.filter((s) => s.availability === "available").map((s) => s.id);
  const grant = grantSidePlanUnlock(r, m, "purchase-x", null, T0);
  assert.equal(grant.banked, true);
  assert.equal(grant.plan_id, null);
  // Even naming the blocked plan cannot grant it.
  const named = grantSidePlanUnlock(r, m, "purchase-y", "side-plan-energy-mood", T0);
  assert.equal(named.banked, true);
  assert.equal(named.plan_id, null);
  assert.ok(!m.referral.owned_plan_ids.includes("side-plan-energy-mood"));
});

test("a counted referral purchase stores the catalog id end to end", () => {
  const r = createRegistry();
  const m = listBuyer(r, "ref-member@example.com");
  const f = listBuyer(r, "ref-friend@example.com");
  attributeAccountCreation(r, f, m.referral.code, T0);
  const out = checkout(r, f.person_id, "package", "card-f", T0 + DAY);
  const res = onFlagshipPurchase(r, f, out.purchase, "grip", T0 + DAY);
  assert.equal(res.counted, true);
  assert.equal(res.grant?.plan_id, "side-plan-grip");
  assert.ok(m.referral.owned_plan_ids.includes("side-plan-grip"));
});
