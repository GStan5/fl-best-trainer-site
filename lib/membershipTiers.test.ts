// Unit tests for the 4-Week Membership tiers data (G23 / B8).
// Pure data + pure functions, no DB. Run with: npm test (node --test).
// Node's built-in test runner + type stripping — no framework.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CORE_ANNUAL_CENTS,
  CORE_CYCLE_CENTS,
  FOCUS_PROGRAMS,
  FOUNDER_ANNUAL_CENTS,
  FOUNDER_CYCLE_CENTS,
  FOUNDING_CAP,
  FOUNDING_TIER,
  GROW_YOUNG_PERSONAL_PER_CYCLE_CENTS,
  MEMBERSHIP_TIERS,
  PROPOSED_CYCLE_DELIVERY,
  RETEST_EVERY_CYCLES,
  TOP_ANNUAL_CENTS,
  TOP_CYCLE_CENTS,
  earnerEffectiveCents,
  foundingEarnerVsGrowYoungCents,
  foundingListVsGrowYoungCents,
} from "./membershipTiers.ts";

test("decided prices: $97 / $196 / $92 per cycle, annuals 15% off", () => {
  assert.equal(CORE_CYCLE_CENTS, 9700);
  assert.equal(TOP_CYCLE_CENTS, 19600);
  assert.equal(FOUNDER_CYCLE_CENTS, 9200);
  assert.equal(CORE_ANNUAL_CENTS, 107200); // $97 × 13 × 0.85
  assert.equal(TOP_ANNUAL_CENTS, 216600); // $196 × 13 × 0.85
  assert.equal(FOUNDER_ANNUAL_CENTS, 101700); // $92 × 13 × 0.85
  // Annuals are the exact product rounded to the dollar:
  // $97 × 13 × 0.85 = $1,071.85 → $1,072; $196 × 13 × 0.85 = $2,165.80
  // → $2,166; $92 × 13 × 0.85 = $1,016.60 → $1,017.
  assert.equal(CORE_ANNUAL_CENTS, Math.round((9700 * 13 * 0.85) / 100) * 100);
  assert.equal(TOP_ANNUAL_CENTS, Math.round((19600 * 13 * 0.85) / 100) * 100);
  assert.equal(FOUNDER_ANNUAL_CENTS, Math.round((9200 * 13 * 0.85) / 100) * 100);
});

test("the per-cycle delivery definition is PROPOSED, never decided", () => {
  assert.equal(PROPOSED_CYCLE_DELIVERY.status, "PROPOSED");
  const items = PROPOSED_CYCLE_DELIVERY.items.join(" ");
  assert.match(items, /Flagship \+ Balance & Bone/);
  assert.match(items, /Steady Letter/);
  assert.match(items, /retest every 3 cycles/);
  assert.match(items, /community/);
  assert.match(items, /focus/);
  assert.match(items, /test at the start/);
  assert.match(items, /retest at the end/);
  // The false language is gone from the definition.
  assert.doesNotMatch(items, /new training block every 4 weeks/);
});

test("retesting anchors every 3 cycles; founding cap is 20", () => {
  assert.equal(RETEST_EVERY_CYCLES, 3);
  assert.equal(FOUNDING_CAP, 20);
});

test("tenure earner effective prices: top $147, founding $69", () => {
  assert.equal(earnerEffectiveCents(TOP_CYCLE_CENTS), 14700);
  assert.equal(earnerEffectiveCents(FOUNDER_CYCLE_CENTS), 6900);
  assert.equal(earnerEffectiveCents(CORE_CYCLE_CENTS), 7275);
});

test("honest Grow Young comparison: founding list is MORE, earner beats it", () => {
  assert.equal(GROW_YOUNG_PERSONAL_PER_CYCLE_CENTS, 8954); // $97/mo × 12/13
  // Founding $92 list is $2.46 MORE than $89.54 — never "less than".
  assert.equal(foundingListVsGrowYoungCents(), 246);
  assert.ok(foundingListVsGrowYoungCents() > 0);
  // Founding earner $69 beats $89.54 by $20.54.
  assert.equal(foundingEarnerVsGrowYoungCents(), -2054);
  assert.ok(foundingEarnerVsGrowYoungCents() < 0);
});

test("focus defs: four programs, each {slug, name, test, protocol, unit}", () => {
  assert.deepEqual(
    FOCUS_PROGRAMS.map((f) => f.slug),
    ["grip", "balance", "walking", "flexibility"]
  );
  for (const f of FOCUS_PROGRAMS) {
    assert.ok(f.name.length > 0);
    assert.ok(f.test.length > 0);
    assert.ok(f.protocol.length > 0);
    assert.ok(f.unit.length > 0);
  }
  assert.equal(
    FOCUS_PROGRAMS.find((f) => f.slug === "grip")?.unit,
    "kg"
  );
  assert.equal(
    FOCUS_PROGRAMS.find((f) => f.slug === "balance")?.unit,
    "seconds"
  );
  assert.equal(
    FOCUS_PROGRAMS.find((f) => f.slug === "walking")?.unit,
    "steps"
  );
  assert.equal(
    FOCUS_PROGRAMS.find((f) => f.slug === "flexibility")?.unit,
    "inches"
  );
});

test("tiers: three cards, core shows what the $97 buys (row 18)", () => {
  assert.deepEqual(
    MEMBERSHIP_TIERS.map((t) => t.key),
    ["free", "core", "top"]
  );
  const core = MEMBERSHIP_TIERS.find((t) => t.key === "core");
  assert.ok(core);
  assert.equal(core.priceCentsPerCycle, 9700);
  assert.equal(core.checkoutProduct, "monthly-97");
  const coreCopy = core.inclusions.join(" ");
  assert.match(coreCopy, /Retesting every 3 cycles/);
  assert.match(coreCopy, /community/);
  assert.match(coreCopy, /Steady Letter/);
  assert.match(coreCopy, /adapts to the equipment/);
  assert.match(coreCopy, /Upgrade path to the top tier/);
  const top = MEMBERSHIP_TIERS.find((t) => t.key === "top");
  assert.ok(top);
  assert.equal(top.recommended, true);
  assert.equal(top.checkoutProduct, "monthly-196");
  assert.match(top.inclusions.join(" "), /Train 12, Get 4 Free/);
});

test("founding is the top tier at $92, top tier only", () => {
  assert.equal(FOUNDING_TIER.priceCentsPerCycle, 9200);
  assert.equal(FOUNDING_TIER.annualCents, 101700);
  assert.equal(FOUNDING_TIER.checkoutProduct, "monthly-92");
  assert.match(FOUNDING_TIER.lockNote, /20 spots/);
  assert.match(FOUNDING_TIER.clubNote, /Founder Club/);
});
