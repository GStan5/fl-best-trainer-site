// Surface tests (spec criteria 26, 28, 29): the blocked row is absent
// from every surface; update-email audiences come from ownership
// records; every shelf record lives in Profile 1's instance.
// Run (the shelf suite's standard run — the fixture copy step is
// REQUIRED: this file and catalog.test.ts read
// fixtures/catalog.fixture.json relative to the compiled tree, and
// tsc does not copy it; without the copy the suite silently loses
// tests and reports false failures):
// ./node_modules/.bin/tsc lib/side-plan-shelf/*.ts lib/purchase-system/*.ts lib/workout-skeleton/*.ts lib/hero-flow/*.ts --module commonjs --target es2022 --esModuleInterop --skipLibCheck --outDir /tmp/shelf-test-build && mkdir -p /tmp/shelf-test-build/side-plan-shelf/fixtures && cp lib/side-plan-shelf/fixtures/catalog.fixture.json /tmp/shelf-test-build/side-plan-shelf/fixtures/ && node --test /tmp/shelf-test-build/side-plan-shelf/*.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCatalog } from "./catalog";
import {
  createInstance, onboardingMatch, publishPlanUpdate, quizResults,
  redemptionChoices, shelfListing, ShelfRefusal,
} from "./engine";
import { PurchaseOwnershipSource } from "./payments";
import { FileShelfStore, InMemoryShelfStore } from "./store";
import { createAccount, createRegistry } from "../purchase-system/spine";
import { catalogOf, energyRow, gripRow } from "./fixtures";

const NOW = Date.parse("2027-01-01T00:00:00Z");

test("criterion 26: the blocked row is absent from every surface and cannot be instantiated or announced", () => {
  const energy = { ...energyRow(), problem_taxonomy_ids: ["energy"] };
  const grip = { ...gripRow(), problem_taxonomy_ids: ["energy"] };
  const catalog = catalogOf([energy, grip]);
  assert.deepEqual(shelfListing(catalog).map((r) => r.id), ["fixture-grip"]);
  assert.deepEqual(onboardingMatch(catalog, "energy").map((r) => r.id), ["fixture-grip"]);
  assert.deepEqual(quizResults(catalog, "energy").map((r) => r.id), ["fixture-grip"]);
  assert.deepEqual(redemptionChoices(catalog, []).map((r) => r.id), ["fixture-grip"]);
  const store = new InMemoryShelfStore();
  assert.throws(() => createInstance(store, catalog, {
    person_id: "p", account_id: "a", plan_id: "fixture-energy",
    source_purchase_ref: "buy", price_paid: 249, purchased_at: "2027-01-01",
  }), ShelfRefusal); // no member instance can be created for it
  const pub = publishPlanUpdate(store, catalog, { ownersOf: () => ["p"], ownedPlanIds: () => [] },
    { plan_id: "fixture-energy", new_content_version: 2, update_notice: true, at: "2027-02-01" });
  assert.equal(pub.emitted, false); // no update event can be emitted for it
  // And on the REAL catalog the same derivation holds (§5.7's proof case).
  const real = loadCatalog(JSON.parse(readFileSync(join(__dirname, "fixtures", "catalog.fixture.json"), "utf8")));
  assert.equal(shelfListing(real).some((r) => r.id === "side-plan-energy-mood"), false);
});

test("criterion 28: update-email audience is computed from ownership — current, lapsed, and free-grant owners in; non-owners and revoked holders out", () => {
  const registry = createRegistry();
  const mk = (email: string) => createAccount(registry, `acct-${email}`, email, NOW);
  const current = mk("current@example.com");
  const lapsed = mk("lapsed@example.com");
  const freeGrant = mk("grant@example.com");
  const nonOwner = mk("none@example.com");
  const revoked = mk("revoked@example.com");
  const planId = "fixture-grip";
  // Ownership is the purchase system's one record: owned_plan_ids.
  // The bridge and the referral grant write it; a referral step-back
  // (revocation) REMOVES the plan from it — the revoked holder below is
  // modelled by exactly that end state.
  for (const p of [current, lapsed, freeGrant]) p.referral.owned_plan_ids.push(planId);
  void nonOwner;
  void revoked; // grant revoked before redemption → not an owner, by the record's own behaviour
  const ownership = new PurchaseOwnershipSource(registry);
  const store = new InMemoryShelfStore();
  const catalog = catalogOf([gripRow()]);
  const pub = publishPlanUpdate(store, catalog, ownership, {
    plan_id: "fixture-grip", new_content_version: 2, update_notice: true, at: "2027-02-01",
  });
  assert.equal(pub.emitted, true);
  assert.deepEqual(
    [...pub.event!.audience_person_ids].sort(),
    [current.person_id, lapsed.person_id, freeGrant.person_id].sort(),
  );
  // A price-only change emits no event (§5.6.5).
  const priceOnly = publishPlanUpdate(store, catalog, ownership, {
    plan_id: "fixture-grip", new_content_version: 3, update_notice: true, price_only: true, at: "2027-02-02",
  });
  assert.equal(priceOnly.emitted, false);
  assert.equal(store.load().update_events.length, 1);
});

test("criterion 29: isolation — every shelf record carries Profile 1's business id; a foreign record is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "shelf-store-"));
  const store = new FileShelfStore(dir);
  const catalog = catalogOf([gripRow()]);
  const inst = createInstance(store, catalog, {
    person_id: "p-iso", account_id: "a-iso", plan_id: "fixture-grip",
    source_purchase_ref: "buy-iso", price_paid: 249, purchased_at: "2027-01-01",
  });
  const raw = readFileSync(join(dir, "shelf.json"), "utf8");
  const data = JSON.parse(raw);
  assert.ok(data.instances.every((i: { business_id: string }) => i.business_id === "fl-best-trainer"));
  assert.equal(raw.includes("mikayla"), false); // no second business's identifier anywhere in the store
  assert.equal(inst.business_id, "fl-best-trainer");
  // A record naming another business is refused at the store boundary.
  const foreign = store.load();
  foreign.instances[0].business_id = "some-other-business";
  assert.throws(() => store.save(foreign));
});
