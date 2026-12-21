// Unit tests for the comparison page data (C1 — plan §2.12).
// Pure data + config reads, no DB. Run with: npm test (node --test).
// Node's built-in test runner + type stripping — no framework.
//
// What this asserts (the page's binding rules):
//   - the page's data renders (every row + every cell is present);
//   - every competitor claim carries a date + a source;
//   - the like-with-like labels are present on every row;
//   - our side matches GRID_CONFIG (core) and the decided tier
//     prices (top / founding) — no price is a literal in the page;
//   - the founding-price correction holds (list $92 is MORE than
//     Grow Young $89.54; the $69 earner price is the one that beats it).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MECHANICS,
  COMPETITORS,
  ourTiers,
  ourPremiumTier,
  dollars,
  claimLabel,
  growYoungPtPerCycleCents,
  foundingListVsGrowYoungCents,
  foundingEarnerVsGrowYoungCents,
} from "./comparison.ts";
import { GRID_CONFIG } from "./ladder.ts";
import {
  TOP_TIER_CYCLE_CENTS,
  FOUNDER_RATE_CENTS,
} from "./flagship.ts";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

test("the four mechanics are exactly the plan §2.12 set", () => {
  assert.deepEqual(
    MECHANICS.map((m) => m.id),
    ["tracking", "earn-free-weeks", "test-retest", "every-plan-has-a-test"]
  );
  for (const m of MECHANICS) {
    assert.ok(m.label.length > 0, `${m.id} has no label`);
    assert.ok(m.question.length > 0, `${m.id} has no question`);
  }
});

test("every competitor claim carries a date + a source", () => {
  assert.ok(COMPETITORS.length >= 5, "too few competitors to be a comparison");
  for (const c of COMPETITORS) {
    // Price claim.
    assert.match(c.price.asOf, DATE_RE, `${c.name}: price has no date`);
    assert.ok(c.price.source.length > 0, `${c.name}: price has no source`);
    assert.ok(
      c.price.perCycleCents === null || c.price.perCycleCents > 0,
      `${c.name}: per-cycle price is not positive`
    );
    // One claim per mechanic, each dated + sourced.
    for (const m of MECHANICS) {
      const claim = c.claims[m.id];
      assert.ok(claim, `${c.name}: no claim for ${m.id}`);
      assert.match(claim.asOf, DATE_RE, `${c.name} ${m.id}: no date`);
      assert.ok(claim.source.length > 0, `${c.name} ${m.id}: no source`);
      assert.ok(claim.note.length > 0, `${c.name} ${m.id}: no note`);
      assert.ok(
        ["yes", "no", "partial", "not-stated"].includes(claim.value),
        `${c.name} ${m.id}: bad value ${claim.value}`
      );
    }
  }
});

test("every competitor row states like-with-like, in plain words", () => {
  for (const c of COMPETITORS) {
    assert.ok(
      c.likeWithLike.length > 20,
      `${c.name}: like-with-like label missing or too short`
    );
    assert.match(
      c.likeWithLike,
      /Like with like:/,
      `${c.name}: like-with-like label does not say so`
    );
    assert.ok(c.tierCompared.length > 0, `${c.name}: tier compared not stated`);
  }
});

test("competitor names are plain text — no logos anywhere in the data", () => {
  for (const c of COMPETITORS) {
    assert.ok(!("logo" in c), `${c.name}: a logo field exists`);
    assert.ok(!("logoUrl" in c), `${c.name}: a logoUrl field exists`);
    assert.ok(
      !/logo|image|png|jpg|svg/i.test(c.name),
      `${c.name}: name mentions an image`
    );
  }
});

test("our side matches GRID_CONFIG and the decided tier prices", () => {
  // Display rule (Gavin, 2026-12-21): public pricing carries core
  // + top only; the founding row exists in the offer scope only.
  const tiers = ourTiers();
  assert.equal(tiers.length, 2, "public scope: core + top only — founding never appears on public pricing");
  assert.ok(!tiers.some((t) => t.key === "founding"));
  const offerTiers = ourTiers("offer");
  assert.equal(offerTiers.length, 3, "offer scope: core + top + founding");
  const monthlyRow = GRID_CONFIG.find((r) => r.key === "monthly-97");
  assert.ok(monthlyRow?.rung, "GRID_CONFIG has no monthly-97 rung");
  const core = tiers.find((t) => t.key === "core")!;
  assert.equal(
    core.pricePerCycleCents,
    monthlyRow.rung.priceCents,
    "core price is not the GRID_CONFIG Monthly price"
  );
  const top = tiers.find((t) => t.key === "top")!;
  assert.equal(
    top.pricePerCycleCents,
    TOP_TIER_CYCLE_CENTS,
    "top price is not TOP_TIER_CYCLE_CENTS"
  );
  const founding = offerTiers.find((t) => t.key === "founding")!;
  assert.equal(
    founding.pricePerCycleCents,
    FOUNDER_RATE_CENTS,
    "founding price is not FOUNDER_RATE_CENTS"
  );
  // Earner prices are computed (pay 3, get 4), never literals.
  assert.equal(top.earnerPricePerCycleCents, Math.round((TOP_TIER_CYCLE_CENTS * 3) / 4));
  assert.equal(founding.earnerPricePerCycleCents, Math.round((FOUNDER_RATE_CENTS * 3) / 4));
  assert.equal(core.earnerPricePerCycleCents, null, "core cannot earn free weeks");
  // The premium tier is the like-with-like row.
  assert.equal(ourPremiumTier().key, "top");
});

test("the founding-price correction holds — list is MORE, earner beats it", () => {
  // Grow Young Personal Training: $97/mo → $89.54/cycle.
  assert.equal(growYoungPtPerCycleCents(), 8954);
  // Founding list $92 is $2.46 MORE than $89.54 — never "less than".
  assert.equal(foundingListVsGrowYoungCents(), 246);
  assert.ok(foundingListVsGrowYoungCents() > 0, "founding list must be MORE than Grow Young");
  // Founding earner $69 beats $89.54 by $20.54.
  assert.equal(foundingEarnerVsGrowYoungCents(), -2054);
  assert.equal(dollars(9200), "$92");
  assert.equal(dollars(8954), "$89.54");
  assert.equal(dollars(6900), "$69");
});

test("every-plan-has-a-test is 'yes' on our side, for every tier", () => {
  for (const tier of ourTiers()) {
    assert.equal(
      tier.claims["every-plan-has-a-test"].value,
      "yes",
      `${tier.name}: every-plan-has-a-test is not yes`
    );
    assert.equal(
      tier.claims["test-retest"].value,
      "yes",
      `${tier.name}: test-retest is not yes`
    );
  }
});

test("claim labels cover every value", () => {
  assert.equal(claimLabel("yes"), "Yes");
  assert.equal(claimLabel("no"), "No");
  assert.equal(claimLabel("partial"), "Partly");
  assert.equal(claimLabel("not-stated"), "Not stated");
});
