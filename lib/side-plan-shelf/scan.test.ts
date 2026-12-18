// The no-hardcoding guard (spec §5.1 / Principle 25): the shelf engines
// read rows. A source scan over the engine files must find no plan id,
// no plan name, and no plan-specific test variable — if a plan's name
// ever appears in engine code, the data-only rule has failed and this
// test is the tripwire. (fixtures.ts is excluded by design: it IS data.)

import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const FORBIDDEN = [
  "side-plan-grip", "side-plan-balance", "side-plan-walking", "side-plan-flexibility",
  "side-plan-calves", "side-plan-floor", "side-plan-sit-stand", "side-plan-stairs",
  "side-plan-overhead", "side-plan-pick-up", "side-plan-car-bed", "side-plan-energy",
  "fixture-grip", "fixture-balance", "fixture-transfers", "fixture-floor",
  "fixture-overhead", "fixture-calves", "fixture-walking", "fixture-energy",
  "Stronger Grip", "Steadier on Your Feet", "dead-hang", "plate-pinch",
  "right_hold_seconds", "route_time", "fixed_dose_effort", "car_support_level",
  "floor_transition_seconds", "Hold Alternation", "Transfer Alternation",
];

test("source scan: no plan names, ids, or plan-specific variables in the shelf engines", () => {
  const engineFiles = readdirSync(__dirname)
    .filter((f) => f.endsWith(".js") && !f.endsWith(".test.js") && f !== "fixtures.js");
  assert.ok(engineFiles.length >= 5);
  for (const file of engineFiles) {
    const source = readFileSync(join(__dirname, file), "utf8");
    for (const token of FORBIDDEN) {
      assert.equal(source.includes(token), false, `${file} names "${token}" — plans are data, never code`);
    }
  }
});
