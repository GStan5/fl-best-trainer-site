// Unit tests for the grid resolver (Build 1, 2026-11-29).
// Pure functions, no DB. Run with: npm test  (node --test).
// Node's built-in test runner + type stripping — no framework.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LADDER,
  GRID_CONFIG,
  GRID_VERSION,
  REFERRAL_ASK,
  gridOptionsFor,
  weeklyDealForProducts,
  stateForProducts,
  highestOwnedRank,
} from "./ladder.ts";

const KNOWN_PRODUCTS = [
  "starter-plan",
  "self-study",
  "flagship",
  "monthly-97",
  "monthly-147",
  "monthly-197",
] as const;

function allSubsets<T>(items: readonly T[]): T[][] {
  const out: T[][] = [[]];
  for (const item of items) {
    for (const subset of [...out]) out.push([...subset, item]);
  }
  return out;
}

test("primary is exactly today's weekly deal, for every ownership combination", () => {
  const universe = [...KNOWN_PRODUCTS, "unknown-product"];
  for (const owned of allSubsets(universe)) {
    assert.deepEqual(
      gridOptionsFor(owned).primary,
      weeklyDealForProducts(owned),
      `primary differs for owned=${JSON.stringify(owned)}`
    );
  }
});

test("primary + secondaries for each ownership state", () => {
  assert.deepEqual(gridOptionsFor([]), {
    primary: expectStarter(),
    secondaries: [],
  });
  assert.deepEqual(gridOptionsFor(["starter-plan"]).primary.key, "self-study");
  assert.deepEqual(gridOptionsFor(["starter-plan"]).secondaries, [REFERRAL_ASK]);
  assert.deepEqual(gridOptionsFor(["self-study"]).primary.key, "flagship");
  assert.deepEqual(gridOptionsFor(["self-study"]).secondaries, [REFERRAL_ASK]);
  assert.deepEqual(gridOptionsFor(["flagship"]).primary.key, "monthly-97");
  assert.deepEqual(gridOptionsFor(["flagship"]).secondaries, [REFERRAL_ASK]);
  assert.deepEqual(gridOptionsFor(["monthly-97"]).primary, REFERRAL_ASK);
  assert.deepEqual(gridOptionsFor(["monthly-97"]).secondaries, []);
  assert.deepEqual(gridOptionsFor(["monthly-147"]).primary, REFERRAL_ASK);
  assert.deepEqual(gridOptionsFor(["monthly-147"]).secondaries, []);
  assert.deepEqual(gridOptionsFor(["unknown-product"]).primary, REFERRAL_ASK);
  assert.deepEqual(gridOptionsFor(["unknown-product"]).secondaries, []);
  // Highest owned rung wins.
  assert.deepEqual(
    gridOptionsFor(["starter-plan", "self-study"]).primary.key,
    "flagship"
  );
});

function expectStarter() {
  return weeklyDealForProducts([]);
}

test("secondaries never contradict the primary", () => {
  const universe = [...KNOWN_PRODUCTS, "unknown-product"];
  for (const owned of allSubsets(universe)) {
    const { primary, secondaries } = gridOptionsFor(owned);
    assert.ok(secondaries.length <= 2, "at most 2 secondaries");
    for (const s of secondaries) {
      assert.notEqual(s.key, primary.key, "secondary is never the primary");
    }
    // Never two rungs up: a secondary with a rung ranks at most one
    // above the highest owned rung (the referral ask has no rung).
    const ownedRank = highestOwnedRank(owned);
    for (const s of secondaries) {
      const row = GRID_CONFIG.find((r) => r.key === s.key);
      if (row?.rung) {
        assert.ok(
          row.rung.rank <= ownedRank + 1,
          `secondary ${s.key} is two rungs up for owned=${JSON.stringify(owned)}`
        );
      }
    }
  }
});

test("stateForProducts derives the grid state from what they own", () => {
  assert.equal(stateForProducts([]), 3);
  assert.equal(stateForProducts(["starter-plan"]), 4);
  assert.equal(stateForProducts(["self-study"]), 4);
  assert.equal(stateForProducts(["flagship"]), 6);
  assert.equal(stateForProducts(["monthly-97"]), 7);
  assert.equal(stateForProducts(["monthly-147"]), 7);
  assert.equal(stateForProducts(["unknown-product"]), 7);
});

test("an explicit state overrides the derived state", () => {
  // A non-buyer read as a buyer state gets the Share secondary.
  assert.deepEqual(gridOptionsFor([], 4).secondaries, [REFERRAL_ASK]);
  // A Starter buyer read as a subscriber state gets none.
  assert.deepEqual(gridOptionsFor(["starter-plan"], 3).secondaries, []);
});

test("GRID_CONFIG wraps the ladder without changing it", () => {
  assert.equal(GRID_VERSION, "2");
  const programRows = GRID_CONFIG.filter((r) => r.rung !== null);
  assert.equal(programRows.length, LADDER.length);
  programRows.forEach((row, i) => {
    const rung = LADDER[i];
    assert.equal(row.rung, rung);
    assert.equal(row.key, rung.product ?? "guide");
    assert.equal(row.name, rung.name);
    assert.equal(row.priceLabel, rung.priceLabel);
    assert.equal(row.url, rung.url);
    assert.equal(row.dealLabel, rung.dealLabel);
    assert.equal(row.dealLine, rung.dealLine);
  });
  const referralRow = GRID_CONFIG.find((r) => r.key === "referral");
  assert.ok(referralRow, "referral row exists");
  assert.equal(referralRow.role, "referral");
  assert.equal(referralRow.priceLabel, "$0");
  assert.equal(referralRow.rung, null);
  // B1 does NOT include the kit, gift, or help rows — they arrive
  // with their builds, as one row each, never invented here.
  assert.equal(GRID_CONFIG.find((r) => r.key === "kit"), undefined);
  assert.equal(GRID_CONFIG.find((r) => r.key === "gift"), undefined);
  assert.equal(GRID_CONFIG.find((r) => r.key === "help"), undefined);
});

test("Flagship package rows (Build 10a): grid rows, not ladder rungs", () => {
  // The package, program-only, and block are grid rows with rung
  // null — adding them as rungs would change the weekly deal, and
  // the weekly deal stays exactly today's deal until the program
  // opens (the Flagship ladder rung is still the $497 waitlist rung).
  const pkg = GRID_CONFIG.find((r) => r.key === "flagship-package");
  const programOnly = GRID_CONFIG.find((r) => r.key === "flagship-program-only");
  const block = GRID_CONFIG.find((r) => r.key === "flagship-block");
  assert.ok(pkg && programOnly && block, "all three Flagship rows exist");
  assert.equal(pkg.name, "Flagship package");
  assert.equal(pkg.priceLabel, "$1,200");
  assert.equal(pkg.url, "https://www.flbesttrainer.com/flagship");
  assert.equal(pkg.role, "upsell");
  assert.equal(pkg.rung, null);
  assert.equal(programOnly.priceLabel, "$900");
  assert.equal(programOnly.role, "downsell");
  assert.equal(programOnly.rung, null);
  assert.equal(block.priceLabel, "$147");
  assert.equal(block.role, "downsell");
  assert.equal(block.rung, null);
  // No deal copy: the grid never holds copy Gavin has not approved,
  // and no weekly-deal copy exists for the package.
  assert.equal(pkg.dealLabel, undefined);
  assert.equal(pkg.dealLine, undefined);
  assert.equal(programOnly.dealLabel, undefined);
  assert.equal(block.dealLabel, undefined);
  // All three serve the Starter-buyer state, answering next-step.
  for (const row of [pkg, programOnly, block]) {
    assert.deepEqual(row.states, [4]);
    assert.deepEqual(row.needs, ["next-step"]);
  }
  // The LADDER itself is unchanged by B10a — same rungs, same prices.
  assert.equal(LADDER.find((r) => r.product === "flagship")?.priceCents, 49700);
});
