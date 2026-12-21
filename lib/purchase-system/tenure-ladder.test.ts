// S-C14 acceptance (the plan's DoD, verbatim shape): a test
// member crossing 6/12/24 weeks receives exactly the decided
// rewards; a Written Fix credit expires at 6 months; the third
// free redemption in a week is refused. Plus: the open slots
// (18/30/42 + CA6) ship present and empty in config.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createAccount, createRegistry } from "./spine";
import {
  LADDER_CONFIG, awardLadder, ladderStateFor, redeemFreeWeek, redeemWrittenFix,
} from "./tenure-ladder";

const T0 = new Date("2027-01-04T09:00:00Z").getTime();
const DAY = 24 * 3600_000;

const SHARED = createRegistry();
function member(id: string) {
  // One shared registry: person ids are sequential per registry,
  // so separate registries would collide on the same person_id
  // and share this module's per-person state.
  const r = SHARED;
  const p = createAccount(r, id, `${id}@example.com`, T0);
  p.membership = {
    membership_id: `m-${id}`, state: "active", tier: "top", anchor_at: "2027-01-04",
    reanchor_at: null, cycles: [], bridge_coverage: [],
    tenure: { free_weeks_banked: 0 }, resume_state: null, created_at: "2027-01-04",
  } as never;
  return p;
}

test("crossing 6/12/24 weeks awards exactly the decided rewards, exactly once", () => {
  const p = member("acct-l1");
  const at6 = awardLadder(p, 6, T0 + 42 * DAY);
  assert.deepEqual(at6.map((a) => a.kind).sort(), ["bonus_block", "label"]);
  const at12 = awardLadder(p, 12, T0 + 84 * DAY);
  assert.deepEqual(at12.map((a) => a.kind).sort(), ["free_weeks", "written_fix"]);
  const state = ladderStateFor(p.person_id);
  assert.equal(state.written_fixes.length, 1);
  assert.equal((p.membership!.tenure as unknown as { free_weeks_banked: number }).free_weeks_banked, 1);
  const at24 = awardLadder(p, 24, T0 + 168 * DAY);
  assert.deepEqual(at24.map((a) => a.kind), ["free_weeks"]);
  // Re-running at the same weeks awards nothing twice.
  assert.deepEqual(awardLadder(p, 24, T0 + 169 * DAY), []);
  // The 18-week slot awarded nothing on the way past it.
  assert.ok(!state.awarded_rungs.includes(18) || at24.every((a) => a.weeks !== 18));
});

test("a Written Fix expires at 6 months; redemption before expiry works, after is refused", () => {
  const p = member("acct-l2");
  awardLadder(p, 12, T0);
  const fix = ladderStateFor(p.person_id).written_fixes[0];
  const early = redeemWrittenFix(p.person_id, fix.fix_id, T0 + 100 * DAY);
  assert.equal(early.redeemed, true);
  const p2 = member("acct-l3");
  awardLadder(p2, 12, T0);
  const fix2 = ladderStateFor(p2.person_id).written_fixes[0];
  const late = redeemWrittenFix(p2.person_id, fix2.fix_id, T0 + 200 * DAY);
  assert.equal(late.redeemed, false);
  assert.match(late.reason, /expired/);
});

test("the third free redemption in one week is refused", () => {
  const p = member("acct-l4");
  assert.equal(redeemFreeWeek(p.person_id, "2027-03-01", T0).redeemed, true);
  assert.equal(redeemFreeWeek(p.person_id, "2027-03-01", T0).redeemed, true);
  const third = redeemFreeWeek(p.person_id, "2027-03-01", T0);
  assert.equal(third.redeemed, false);
  assert.match(third.reason, /cap is 2 per week/);
  assert.equal(redeemFreeWeek(p.person_id, "2027-03-08", T0).redeemed, true, "a new week resets the cap");
});

test("the open slots ship in config, present and marked OWED — 18/30/42 and CA6 at 48", () => {
  const slots = LADDER_CONFIG.filter((r) => r.open_slot);
  assert.deepEqual(slots.map((r) => r.weeks), [18, 30, 42, 48]);
  for (const s of slots) assert.match(s.open_slot!, /OWED/);
  const at48 = LADDER_CONFIG.find((r) => r.weeks === 48)!;
  assert.equal(at48.free_weeks, 2, "the decided 48-week free weeks still land; only the bonus content is open");
});
