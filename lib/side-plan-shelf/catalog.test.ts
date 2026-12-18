// Catalog loader + availability tests (spec criteria 1, 2, 3, 26-data).
// Run: ./node_modules/.bin/tsc lib/side-plan-shelf/*.ts lib/purchase-system/*.ts lib/workout-skeleton/*.ts lib/hero-flow/*.ts --module commonjs --target es2022 --esModuleInterop --skipLibCheck --outDir /tmp/shelf-test-build && mkdir -p /tmp/shelf-test-build/side-plan-shelf/fixtures && cp lib/side-plan-shelf/fixtures/catalog.fixture.json /tmp/shelf-test-build/side-plan-shelf/fixtures/ && node --test /tmp/shelf-test-build/side-plan-shelf/*.test.js

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CatalogValidationError, loadCatalog } from "./catalog";
import { advanceInstance, createInstance, logSession, recordBaseline, recordRetest, shelfState } from "./engine";
import { InMemoryShelfStore } from "./store";
import { catalogOf } from "./fixtures";

const FIXTURE_PATH = join(__dirname, "fixtures", "catalog.fixture.json");
const realCatalogDoc = JSON.parse(readFileSync(FIXTURE_PATH, "utf8"));

test("criterion 1: the synced catalog validates; a missing or unknown field fails", () => {
  const catalog = loadCatalog(realCatalogDoc);
  assert.equal(catalog.rows.length, 12);
  for (const row of catalog.rows) {
    assert.ok(row.test.variables.length > 0, `${row.id} carries test variables`);
    assert.ok(row.finish_rule.counted_weeks > 0);
  }
  // Negative fixture: missing required field.
  const missing = structuredClone(realCatalogDoc);
  delete missing.catalog[0].finish_rule;
  assert.throws(() => loadCatalog(missing), CatalogValidationError);
  // Negative fixture: unknown row-level field.
  const unknown = structuredClone(realCatalogDoc);
  unknown.catalog[0].surprise_field = true;
  assert.throws(() => loadCatalog(unknown), CatalogValidationError);
  // Negative fixture: an open item without its blocks_sale boolean.
  const noFlag = structuredClone(realCatalogDoc);
  delete noFlag.catalog[0].open_items[0].blocks_sale;
  assert.throws(() => loadCatalog(noFlag), CatalogValidationError);
});

test("loader normalization: directions, guarded rules, caps, gates — by convention, never by plan", () => {
  const catalog = loadCatalog(realCatalogDoc);
  const grip = catalog.byId.get("side-plan-grip")!;
  assert.deepEqual(grip.test.variables.map((x) => x.variable_id), ["right_hold_seconds", "left_hold_seconds", "two_hand_hold_seconds"]);
  assert.ok(grip.test.variables.every((x) => x.cap === 60 && x.direction === "higher_better"));
  assert.equal(grip.test.ceiling_handling, "rebaseline");
  assert.equal(grip.toggle_session_counting, "counts");
  const transfers = catalog.byId.get("side-plan-car-bed")!;
  const carSupport = transfers.test.variables.find((x) => x.variable_id === "car_support_level")!;
  assert.deepEqual(carSupport.improvement_condition, { kind: "partner_no_worse", partner: "car_control_rating" });
  const floor = catalog.byId.get("side-plan-floor-get-up")!;
  const seconds = floor.test.variables.find((x) => x.variable_id === "floor_transition_seconds")!;
  assert.deepEqual(seconds.improvement_condition, { kind: "all_others_at_least_baseline" });
  const energy = catalog.byId.get("side-plan-energy-mood")!;
  assert.equal(energy.guarantee_state, "parked"); // the row's guarantee_gate parks it (§5.7)
  assert.equal(energy.toggle_session_counting, "never");
  const overhead = catalog.byId.get("side-plan-overhead-reach")!;
  assert.equal(overhead.test.ceiling_handling, "no_room_state");
  assert.equal(overhead.ceiling_baseline, true);
  // Derived states across the real shelf (§5.1.4): floor/pick-up/sit-stand
  // park on their blocks_sale items; energy-mood blocks; the rest list.
  assert.equal(shelfState(energy), "blocked");
  assert.equal(shelfState(floor), "parked");
  assert.equal(shelfState(catalog.byId.get("side-plan-pick-up-floor")!), "parked");
  assert.equal(shelfState(catalog.byId.get("side-plan-sit-stand")!), "parked");
  assert.equal(shelfState(grip), "available");
});

// ——— Criterion 2: the zero-code-change thirteenth plan ———

const THIRTEENTH_PLAN = {
  id: "side-plan-fixture-thirteenth",
  working_name: "Thirteenth fixture plan",
  name: null,
  content_ref: "fixture-thirteenth.md",
  content_version: 1,
  evidence_date: "2026-12-18",
  applicability: "launch-required",
  maturity: "designed",
  boundary_wording: "Stop and get checked if you have sharp pain.",
  problem: "a thirteenth problem, composed only from the Core vocabulary",
  problem_taxonomy_ids: ["fixture-problem"],
  shape: { on_ramp_weeks: 8, days_per_week: [1, 2], session_minutes: [5, 15], schedules: ["off-day"] },
  test: {
    name: "fixture hold, timed",
    variables: ["fixture_hold_seconds", "fixture_reps_count"],
    variable_directions: { fixture_hold_seconds: "higher", fixture_reps_count: "higher" },
    cap_seconds: 45,
    conditions_locked: "same setup both times",
  },
  finish_rule: { counted_weeks: 8, max_calendar_weeks: 10, pause_max_weeks: 4, claim_window_days: 30, retest_deadline_days: 14 },
  guarantee: { rule: "finish and retest; nothing improves → price paid back as credit" },
  open_items: [],
};

function hashTree(dir: string): string {
  const hash = createHash("sha256");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".js")).sort()) {
    hash.update(file);
    hash.update(readFileSync(join(dir, file)));
  }
  return hash.digest("hex");
}

const stubPayments = {
  completionCredit: () => ({ issued: false, entry: null, suppressed_reason: "stub" }),
  guaranteeCredit: () => ({ issued: false, entry: null, suppressed_reason: "stub" }),
  promoCredit: () => ({ issued: false, entry: null, suppressed_reason: "stub" }),
};

test("criterion 2: a thirteenth plan joins as data alone and runs the full lifecycle", () => {
  const srcDir = __dirname; // the shelf module's own compiled tree
  const before = hashTree(srcDir);
  const doc = structuredClone(realCatalogDoc);
  doc.catalog.push(THIRTEENTH_PLAN);
  const catalog = loadCatalog(doc);
  const row = catalog.byId.get("side-plan-fixture-thirteenth")!;
  assert.equal(shelfState(row), "available");
  const store = new InMemoryShelfStore();
  const inst = createInstance(store, catalog, {
    person_id: "p-13", account_id: "a-13", plan_id: row.id,
    source_purchase_ref: "purchase-13", price_paid: 249, purchased_at: "2027-01-01",
  });
  const outcome = recordBaseline(store, catalog, inst.instance_id, {
    date: "2027-01-04", frequency_per_week: 1,
    values: { fixture_hold_seconds: 20, fixture_reps_count: 5 },
  });
  assert.equal(outcome.status, "baselined");
  for (let w = 0; w < 8; w++) {
    const day = new Date(Date.parse("2027-01-04") + (w * 7 + 3) * 86400000).toISOString().slice(0, 10);
    logSession(store, catalog, inst.instance_id, { date: day, via: "standalone", fields_present: ["dose", "effort", "boundary_symptom"] });
  }
  const finished = advanceInstance(store, catalog, inst.instance_id, stubPayments, { premium_at_finish: false, today: "2027-03-01" });
  assert.equal(finished.finished, true);
  const retest = recordRetest(store, catalog, inst.instance_id, {
    at: "2027-03-03T10:00:00Z", values: { fixture_hold_seconds: 30, fixture_reps_count: 5 },
    last_counted_session_at: "2027-02-25T10:00:00Z",
  });
  assert.deepEqual(retest, { status: "recorded", verdict: "progress" });
  const after = hashTree(srcDir);
  assert.equal(after, before, "the code tree is byte-identical — the plan arrived as data only");
});

test("criterion 3c: flipping a blocked row's data in a test copy makes it listable — no code change", () => {
  const doc = structuredClone(realCatalogDoc);
  const energy = doc.catalog.find((r: { id: string }) => r.id === "side-plan-energy-mood");
  energy.applicability = "launch-required";
  for (const item of energy.open_items) item.blocks_sale = false;
  delete energy.finish_rule.guarantee_gate;
  const catalog = loadCatalog(doc);
  const row = catalog.byId.get("side-plan-energy-mood")!;
  assert.equal(shelfState(row), "available");
  assert.equal(row.guarantee_state, "active");
  const store = new InMemoryShelfStore();
  const inst = createInstance(store, catalogOf([row]), {
    person_id: "p-flip", account_id: "a-flip", plan_id: row.id,
    source_purchase_ref: "purchase-flip", price_paid: 249, purchased_at: "2027-01-01",
  });
  assert.ok(inst.instance_id);
});
