// S-A9 acceptance (G1 completion plan Stage 1): the full catalog is the
// shelf's production data source, the A-09 conform holds, sellability is
// derived from the data, and every sellable row's test satisfies the
// standing test-conditions rule.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { canSell, onboardingMatch, quizResults, shelfListing, shelfState } from "./engine";
import { PRODUCTION_CATALOG } from "./production-catalog";

const EXPECTED_IDS = [
  "side-plan-grip", "side-plan-balance", "side-plan-walking", "side-plan-flexibility",
  "side-plan-calves", "side-plan-floor-get-up", "side-plan-sit-stand", "side-plan-stairs",
  "side-plan-overhead-reach", "side-plan-pick-up-floor", "side-plan-car-bed", "side-plan-energy-mood",
];

test("the production catalog loads through the validating loader: 12 rows, the §5 ids", () => {
  assert.deepEqual(PRODUCTION_CATALOG.rows.map((r) => r.id), EXPECTED_IDS);
});

test("one source, two readers: the test fixture is byte-identical to the production data", () => {
  const prod = readFileSync(join(__dirname, "catalog.json"), "utf8");
  const fixture = readFileSync(join(__dirname, "fixtures", "catalog.fixture.json"), "utf8");
  assert.equal(fixture, prod);
});

test("A-09 conform: extension data survives normalization (alternation, eligibility, ceiling values, ladders)", () => {
  const grip = PRODUCTION_CATALOG.byId.get("side-plan-grip")!;
  assert.deepEqual(grip.alternation_template?.variants.map((v) => v.variant_id), ["A", "B"]);
  assert.equal(grip.alternation_template?.test_linkage, "variants_are_test_variables");
  assert.deepEqual(grip.test.ceiling_thresholds, { test_cap_seconds: 60, variables_at_cap_required: 3 });
  assert.ok((grip.eligibility ?? "").includes("Any adult"));
  assert.equal(grip.moves.length, 4);
  assert.equal(grip.moves[0].ladder.length, 2); // {easier, harder} → ordered steps
  const balance = PRODUCTION_CATALOG.byId.get("side-plan-balance")!;
  assert.equal(balance.alternation_template, null); // the row claims no alternation ({claimed: false})
  assert.deepEqual(balance.test.ceiling_thresholds, { test_cap_seconds: 60, ceiling_cap_seconds: 90 });
});

test("sellability is derived from the data: eight rows sell, three park on their own recorded items, energy-mood stays blocked", () => {
  const sellable = PRODUCTION_CATALOG.rows.filter((r) => canSell(r)).map((r) => r.id);
  assert.deepEqual(sellable, [
    "side-plan-grip", "side-plan-balance", "side-plan-walking", "side-plan-flexibility",
    "side-plan-calves", "side-plan-stairs", "side-plan-overhead-reach", "side-plan-car-bed",
  ]);
  // Parked rows park on their OWN recorded blocks_sale items (Gavin-decision
  // and legal-review items in their data) — not on any code flag; when the
  // data clears, they sell with no code change (criterion 3c's rule).
  for (const id of ["side-plan-floor-get-up", "side-plan-sit-stand", "side-plan-pick-up-floor"]) {
    assert.equal(shelfState(PRODUCTION_CATALOG.byId.get(id)!), "parked", id);
    assert.equal(canSell(PRODUCTION_CATALOG.byId.get(id)!), false, id);
  }
  const energy = PRODUCTION_CATALOG.byId.get("side-plan-energy-mood")!;
  assert.equal(shelfState(energy), "blocked"); // excluded by its own rule, per the plan
  assert.equal(canSell(energy), false);
  assert.equal(shelfListing(PRODUCTION_CATALOG).length, 8);
});

test("standing test-conditions rule: every row's test carries stated conditions — floor-get-up named", () => {
  // The G1 plan's A-09 inventory recorded criterion 3 failing floor-get-up
  // on stated conditions; against the production data the row's test DOES
  // carry its locked conditions (furniture, setup check, safety line), so
  // the rule is asserted for all twelve rows with floor-get-up explicit.
  for (const row of PRODUCTION_CATALOG.rows) {
    assert.ok((row.test.conditions_locked ?? "").length > 0, `${row.id}: test must carry stated conditions`);
  }
  const floor = PRODUCTION_CATALOG.byId.get("side-plan-floor-get-up")!;
  assert.match(floor.test.conditions_locked ?? "", /furniture/);
});

test("problem matching reads the production rows: each §5 problem maps to its own plan; the blocked row matches nothing", () => {
  const cases: Array<[string, string]> = [
    ["grip_holding_carrying", "side-plan-grip"],
    ["balance_uneven_ground", "side-plan-balance"],
    ["walking_endurance", "side-plan-walking"],
    ["flexibility_reach_bend", "side-plan-flexibility"],
    ["calf_strength", "side-plan-calves"],
    ["stairs", "side-plan-stairs"],
    ["overhead_reach", "side-plan-overhead-reach"],
    ["car_bed_transfers", "side-plan-car-bed"],
  ];
  for (const [problem, planId] of cases) {
    assert.deepEqual(onboardingMatch(PRODUCTION_CATALOG, problem).map((r) => r.id), [planId], problem);
    assert.deepEqual(quizResults(PRODUCTION_CATALOG, problem).map((r) => r.id), [planId], problem);
  }
  // Parked rows do not match (their state is not "available") and the
  // blocked energy/mood row is never offered as a match (spec §3.3).
  for (const problem of ["floor_get_up", "sit_stand", "pick_up_floor", "energy_mood"]) {
    assert.deepEqual(onboardingMatch(PRODUCTION_CATALOG, problem), [], problem);
  }
});

test("display names resolve from config: decided names where decided, working names elsewhere (Decision 8)", () => {
  const display = (id: string) => {
    const row = PRODUCTION_CATALOG.byId.get(id)!;
    return row.name ?? row.working_name;
  };
  assert.equal(display("side-plan-grip"), "Stronger Grip for Everyday Things");
  assert.equal(display("side-plan-balance"), "Steadier on Your Feet");
  for (const row of PRODUCTION_CATALOG.rows) {
    assert.ok(display(row.id).length > 0, `${row.id} must resolve a display name`);
  }
});
