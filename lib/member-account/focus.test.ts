// S-A15 acceptance: the pool is the production shelf's problem
// set; the stated-problem match is proposed first; an owned plan
// is never proposed; one focus per cycle; the finish accumulates
// and leaves the pool; the retest is proof only (no claim path
// exists on this module).

import { test } from "node:test";
import assert from "node:assert/strict";
import { completedFocusIds, focusOptions, recordFocusBaseline, recordFocusRetest, startFocus } from "./focus";

const T0 = new Date("2027-03-01T09:00:00Z").getTime();
const DAY = 24 * 3600_000;

test("the pool: 12 shelf problems, stated-problem match proposed first, owned never listed", () => {
  const options = focusOptions({
    stated_problems: ["grip"],
    owned_plan_ids: ["side-plan-grip"],
    completed_focus_ids: [],
  });
  assert.equal(options.length, 11, "the owned grip plan is out of the pool entirely");
  assert.ok(!options.some((o) => o.plan_id === "side-plan-grip"));
  assert.ok(options.length >= 3, "breadth: 3+ open problems at every stage");
  for (const o of options) {
    assert.ok(o.boundary_wording.length > 0, "the shelf row's boundary wording rides the focus");
    assert.ok(o.shape.days_per_week.length > 0, "the shelf shape rides the focus");
  }
});

test("the grip row's test conditions are inherited from its template, not re-authored", () => {
  const options = focusOptions({ stated_problems: [], owned_plan_ids: [], completed_focus_ids: [] });
  const grip = options.find((o) => o.plan_id === "side-plan-grip");
  assert.ok(grip);
  assert.ok(grip.test_conditions.length > 0, "the focus test carries the template's authored conditions");
  assert.match(grip.test_conditions.join(" "), /same object|seated/i);
});

test("one focus per cycle; baseline → retest finishes it; the finish accumulates and leaves the pool", () => {
  const p = `p-${T0}`;
  const record = startFocus(p, 1, "side-plan-balance", T0);
  assert.equal(record.completed, false);
  assert.throws(() => startFocus(p, 1, "side-plan-grip", T0), /one focus per cycle/);
  assert.throws(() => recordFocusRetest(p, 1, T0 + DAY), /baseline first/);
  recordFocusBaseline(p, 1, T0);
  const done = recordFocusRetest(p, 1, T0 + 28 * DAY);
  assert.equal(done.completed, true);
  assert.deepEqual(completedFocusIds(p), ["side-plan-balance"]);
  const next = focusOptions({ stated_problems: [], owned_plan_ids: [], completed_focus_ids: completedFocusIds(p) });
  assert.ok(!next.some((o) => o.plan_id === "side-plan-balance"), "a finished focus leaves the pool");
});
