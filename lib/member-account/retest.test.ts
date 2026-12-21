// S-A5 acceptance: baseline → retest → engine verdict on the
// member's own record; every variable renders with its authored
// conditions; the due date follows Decision 2 (Day 42 first block,
// 12-week cadence after); the guarantee hinge (anyImprovement /
// guaranteePays) comes from the engine's verdict only.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  InMemoryRetestStore, recordBaseline, recordRetest, retestDue, retestDueDate, retestView,
} from "./retest";

const EMAIL = "retester@example.com";

test("conditions: all three Flagship variables carry authored conditions, rendered with the test", () => {
  const store = new InMemoryRetestStore();
  const view = retestView(store, EMAIL, "2026-12-22");
  assert.equal(view.variables.length, 3);
  for (const v of view.variables) assert.ok(v.conditions.length > 10, `${v.name} must carry conditions`);
  assert.match(view.variables[0].conditions, /sturdy chair/i);
  assert.match(view.variables[1].conditions, /support within reach/i);
  assert.match(view.variables[2].conditions, /clear, flat path/i);
  assert.match(view.retest_timing, /Day 42 for the first block; then every 12 weeks/);
});

test("the walk: baseline entered, Day-42 due date computed, retest entered, verdict from the engine", () => {
  const store = new InMemoryRetestStore();
  recordBaseline(store, EMAIL, [8, 20, 40], "2026-12-22", "2026-12-22T09:00:00.000Z");
  const record = store.read(EMAIL)!;
  assert.equal(retestDueDate(record, "2027-02-02"), "2027-02-02");
  assert.equal(retestDue(record, "2027-02-01"), false);
  assert.equal(retestDue(record, "2027-02-02"), true);

  const { result } = recordRetest(store, EMAIL, [11, 20, 52], "2027-02-02T09:00:00.000Z");
  assert.equal(result.rows[0].outcome, "better");
  assert.equal(result.rows[1].outcome, "same");
  assert.equal(result.rows[2].outcome, "better");
  assert.equal(result.anyImprovement, true);
  assert.equal(result.guaranteePays, false);

  // The next due date rides the 12-week cadence from the first.
  const after = store.read(EMAIL)!;
  assert.equal(retestDueDate(after, "2027-04-27"), "2027-04-27");
});

test("flat retest: nothing improved — the guarantee hinge reads pays, from the engine only", () => {
  const store = new InMemoryRetestStore();
  recordBaseline(store, EMAIL, [8, 20, 40], "2026-12-22", "2026-12-22T09:00:00.000Z");
  const { result } = recordRetest(store, EMAIL, [8, 20, 40], "2027-02-02T09:00:00.000Z");
  assert.equal(result.anyImprovement, false);
  assert.equal(result.guaranteePays, true);
});

test("no baseline, no retest: the surface refuses in the open", () => {
  const store = new InMemoryRetestStore();
  assert.throws(() => recordRetest(store, EMAIL, [1, 2, 3], "2027-02-02T09:00:00.000Z"), /no baseline/);
  assert.throws(() => recordBaseline(store, EMAIL, [1, 2], "2026-12-22", "2026-12-22T09:00:00.000Z"), /expected 3 test values, got 2/);
});
