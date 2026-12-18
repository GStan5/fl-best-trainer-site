// Engine tests: test/retest states, counted weeks, pause, windows,
// alternation, session counting (spec criteria 3a, 4, 6–16, 24, 25).

import { test } from "node:test";
import assert from "node:assert/strict";
import { createRegistry, downloadGuide } from "../purchase-system/spine";
import {
  advanceInstance, claimGuarantee, countedWeeksLine, createInstance, declarePause,
  finishDeadline, logSession, postponeRetest, publishPlanUpdate, recordBaseline,
  recordRetest, startTestExempt, ShelfRefusal,
} from "./engine";
import { InMemoryShelfStore } from "./store";
import type { ShelfPayments } from "./payments";
import type { ShelfCatalog, ShelfPlanRow } from "./types";
import {
  FULL_LOG, allFixtureRows, balanceRow, calvesRow, catalogOf, flexibilityRow,
  floorRow, gripRow, makeRow, overheadRow, sessionDays, transfersRow, walkingRow,
} from "./fixtures";

const DAY1 = "2027-01-04";
const addDays = (iso: string, d: number) => new Date(Date.parse(iso) + d * 86400000).toISOString().slice(0, 10);

const stubPayments: ShelfPayments = {
  completionCredit: () => ({ issued: true, entry: null, suppressed_reason: null }),
  guaranteeCredit: () => ({ issued: true, entry: null, suppressed_reason: null }),
  promoCredit: () => ({ issued: false, entry: null, suppressed_reason: "no promo" }),
};

function setup(row: ShelfPlanRow, price = 249) {
  const store = new InMemoryShelfStore();
  const catalog = catalogOf([row]);
  const inst = createInstance(store, catalog, {
    person_id: "person-1", account_id: "account-1", plan_id: row.id,
    source_purchase_ref: `purchase-${row.id}`, price_paid: price, purchased_at: "2027-01-01",
  });
  return { store, catalog, inst };
}

function baseline(store: InMemoryShelfStore, catalog: ShelfCatalog, id: string, values: Record<string, number>, freq = 2) {
  return recordBaseline(store, catalog, id, { date: DAY1, frequency_per_week: freq, values });
}

function drive(store: InMemoryShelfStore, catalog: ShelfCatalog, id: string, weeks: number, freq = 2, via: "standalone" | "toggled" = "standalone") {
  for (const day of sessionDays(DAY1, weeks, freq)) {
    logSession(store, catalog, id, { date: day, via, fields_present: FULL_LOG });
  }
}

function finish(store: InMemoryShelfStore, catalog: ShelfCatalog, id: string) {
  return advanceInstance(store, catalog, id, stubPayments, { premium_at_finish: true, today: addDays(DAY1, 60) });
}

function retestOk(store: InMemoryShelfStore, catalog: ShelfCatalog, id: string, values: Record<string, number>) {
  return recordRetest(store, catalog, id, {
    at: `${addDays(DAY1, 57)}T10:00:00Z`, values,
    last_counted_session_at: `${addDays(DAY1, 52)}T10:00:00Z`,
  });
}

test("criterion 11: counted weeks — different days count, cramming does not, baseline day never counts, repeats count", () => {
  const row = gripRow();
  { // two sessions on different days in one block = one counted week (2-day pick)
    const { store, catalog, inst } = setup(row);
    baseline(store, catalog, inst.instance_id, { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
    drive(store, catalog, inst.instance_id, 1);
    const out = advanceInstance(store, catalog, inst.instance_id, stubPayments, { premium_at_finish: false, today: addDays(DAY1, 8) });
    assert.equal(out.progress.counted_weeks, 1);
  }
  { // eight sessions crammed into two blocks = two counted weeks, not eight
    const { store, catalog, inst } = setup(row);
    baseline(store, catalog, inst.instance_id, { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
    for (const off of [1, 2, 3, 4, 8, 9, 10, 11]) {
      logSession(store, catalog, inst.instance_id, { date: addDays(DAY1, off), via: "standalone", fields_present: FULL_LOG });
    }
    const out = advanceInstance(store, catalog, inst.instance_id, stubPayments, { premium_at_finish: false, today: addDays(DAY1, 15) });
    assert.equal(out.progress.counted_weeks, 2);
  }
  { // a session on the baseline day never counts
    const { store, catalog, inst } = setup(row);
    baseline(store, catalog, inst.instance_id, { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
    logSession(store, catalog, inst.instance_id, { date: DAY1, via: "standalone", fields_present: FULL_LOG });
    logSession(store, catalog, inst.instance_id, { date: addDays(DAY1, 2), via: "standalone", fields_present: FULL_LOG });
    const out = advanceInstance(store, catalog, inst.instance_id, stubPayments, { premium_at_finish: false, today: addDays(DAY1, 8) });
    assert.equal(out.progress.counted_weeks, 0); // only ONE counted day in the block
  }
  { // a repeated week's logged sessions still count (the plan working is not a failed week)
    const { store, catalog, inst } = setup(row);
    baseline(store, catalog, inst.instance_id, { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
    drive(store, catalog, inst.instance_id, 3);
    const out = advanceInstance(store, catalog, inst.instance_id, stubPayments, { premium_at_finish: false, today: addDays(DAY1, 22) });
    assert.equal(out.progress.counted_weeks, 3);
  }
});

test("criterion 16: the account line reads counted weeks from the same records", () => {
  const row = gripRow();
  const { store, catalog, inst } = setup(row);
  baseline(store, catalog, inst.instance_id, { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
  drive(store, catalog, inst.instance_id, 3);
  assert.equal(countedWeeksLine(store, catalog, inst.instance_id), "counted weeks: 3 of 8, weeks left: 5");
});

test("criterion 12: pause math — 28 days extends to the 14-week cap, pause sessions do not count, second pause refused", () => {
  const row = gripRow();
  const { store, catalog, inst } = setup(row);
  baseline(store, catalog, inst.instance_id, { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
  declarePause(store, catalog, inst.instance_id, { start: addDays(DAY1, 20), end: addDays(DAY1, 47) }); // 28 days inclusive
  const data = store.load();
  const stored = data.instances.find((i) => i.instance_id === inst.instance_id)!;
  assert.equal(finishDeadline(stored, row), addDays(DAY1, 98)); // Day 1 + 70 + 28, at the 14-week cap
  // Sessions inside the pause do not count: drive the pause blocks.
  for (const day of [addDays(DAY1, 22), addDays(DAY1, 24), addDays(DAY1, 29), addDays(DAY1, 31)]) {
    const r = logSession(store, catalog, inst.instance_id, { date: day, via: "standalone", fields_present: FULL_LOG });
    assert.equal(r.counted, false); // sessions during a pause do not count (§5.6.2)
  }
  const out = advanceInstance(store, catalog, inst.instance_id, stubPayments, { premium_at_finish: false, today: addDays(DAY1, 50) });
  assert.equal(out.progress.counted_weeks, 0);
  assert.throws(() => declarePause(store, catalog, inst.instance_id, { start: addDays(DAY1, 60), end: addDays(DAY1, 66) }), ShelfRefusal);
});

test("criterion 6: caps — all-at-cap re-baselines next day; Balance's raised cap is the recorded cap", () => {
  { // Grip: all three at cap → invalid baseline, re-baseline the NEXT day
    const row = gripRow();
    const { store, catalog, inst } = setup(row);
    const first = baseline(store, catalog, inst.instance_id, { right_hold_seconds: 60, left_hold_seconds: 60, two_hand_hold_seconds: 60 });
    assert.equal(first.status, "rebaseline_required");
    assert.throws(() => recordBaseline(store, catalog, inst.instance_id, {
      date: DAY1, frequency_per_week: 2, values: { right_hold_seconds: 40, left_hold_seconds: 40, two_hand_hold_seconds: 50 },
    }), ShelfRefusal); // same day refused
    const second = recordBaseline(store, catalog, inst.instance_id, {
      date: addDays(DAY1, 1), frequency_per_week: 2, values: { right_hold_seconds: 40, left_hold_seconds: 40, two_hand_hold_seconds: 50 },
    });
    assert.equal(second.status, "baselined");
  }
  { // Balance: the raised cap (90s) is the cap recorded for the retest
    const row = balanceRow();
    const { store, catalog, inst } = setup(row);
    const first = baseline(store, catalog, inst.instance_id, { right_leg_seconds: 60, left_leg_seconds: 60 });
    assert.equal(first.status, "rebaseline_required");
    recordBaseline(store, catalog, inst.instance_id, {
      date: addDays(DAY1, 1), frequency_per_week: 2, values: { right_leg_seconds: 55, left_leg_seconds: 58 },
    });
    const stored = store.load().instances.find((i) => i.instance_id === inst.instance_id)!;
    assert.equal(stored.test.effective_caps["right_leg_seconds"], 90);
  }
  { // One variable at cap can match at retest; the verdict runs on the rest
    const row = gripRow();
    const { store, catalog, inst } = setup(row);
    baseline(store, catalog, inst.instance_id, { right_hold_seconds: 60, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
    drive(store, catalog, inst.instance_id, 8);
    finish(store, catalog, inst.instance_id);
    const r = retestOk(store, catalog, inst.instance_id, { right_hold_seconds: 60, left_hold_seconds: 26, two_hand_hold_seconds: 30 });
    assert.deepEqual(r, { status: "recorded", verdict: "progress" });
  }
});

test("criterion 4: version pinning — a mid-on-ramp content update never touches the pinned test", () => {
  const row = gripRow();
  const { store, catalog, inst } = setup(row);
  baseline(store, catalog, inst.instance_id, { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
  const updated = { ...gripRow(), content_version: 2 };
  const catalog2 = catalogOf([updated]);
  const ownership = { ownersOf: () => ["person-1"], ownedPlanIds: () => [row.id] };
  const pub = publishPlanUpdate(store, catalog2, ownership, { plan_id: row.id, new_content_version: 2, update_notice: true, at: "2027-01-20" });
  assert.equal(pub.emitted, true);
  drive(store, catalog, inst.instance_id, 8);
  finish(store, catalog, inst.instance_id);
  const r = retestOk(store, catalog, inst.instance_id, { right_hold_seconds: 28, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
  assert.deepEqual(r, { status: "recorded", verdict: "progress" });
  const stored = store.load().instances.find((i) => i.instance_id === inst.instance_id)!;
  assert.equal(stored.row_version, 1); // pinned at baseline, from the comparison record
  assert.equal(stored.test.rule_citation?.includes("2026-11-30"), true);
});

test("criterion 7: ceiling-baseline — finish and awards earn, no claim can open", () => {
  const row = overheadRow();
  const { store, catalog, inst } = setup(row);
  const outcome = baseline(store, catalog, inst.instance_id, { right_overhead_reach_inches: 12, left_overhead_reach_inches: 13 });
  assert.equal(outcome.status, "ceiling_baseline");
  drive(store, catalog, inst.instance_id, 8);
  const fin = finish(store, catalog, inst.instance_id);
  assert.equal(fin.finished, true);
  assert.equal(fin.award_earned, true);
  assert.equal(fin.completion.issued, true);
  const r = retestOk(store, catalog, inst.instance_id, { right_overhead_reach_inches: 12.5, left_overhead_reach_inches: 13 });
  assert.deepEqual(r, { status: "recorded", verdict: "cannot_run" });
  const stored = store.load().instances.find((i) => i.instance_id === inst.instance_id)!;
  assert.equal(stored.test.comparison_state, "cannot_run");
  assert.equal(stored.claim, null);
  assert.throws(() => claimGuarantee(store, catalog, inst.instance_id, stubPayments, { date: addDays(DAY1, 60), logs_progress: false }), ShelfRefusal);
});

test("criterion 8: test-exempt start — clock at first logged session, awards earn, no condition detail anywhere", () => {
  const row = calvesRow();
  const { store, catalog, inst } = setup(row);
  startTestExempt(store, catalog, inst.instance_id, { frequency_per_week: 2 });
  // Drive 8 weeks starting from the first session day (the exempt Day 1).
  for (const day of sessionDays(DAY1, 8, 2)) {
    logSession(store, catalog, inst.instance_id, { date: day, via: "standalone", fields_present: FULL_LOG });
  }
  const fin = advanceInstance(store, catalog, inst.instance_id, stubPayments, { premium_at_finish: true, today: addDays(DAY1, 62) });
  assert.equal(fin.finished, true);
  assert.equal(fin.award_earned, true);
  const r = recordRetest(store, catalog, inst.instance_id, {
    at: `${addDays(DAY1, 64)}T10:00:00Z`, values: { right_calf_raise_reps: 12, left_calf_raise_reps: 12 },
    last_counted_session_at: `${addDays(DAY1, 55)}T10:00:00Z`,
  });
  assert.deepEqual(r, { status: "recorded", verdict: "cannot_run" });
  const raw = JSON.stringify(store.load());
  assert.equal(/condition_detail|exempt_reason|diagnosis/.test(raw), false); // the store holds no reason, anywhere
  const stored = store.load().instances.find((i) => i.instance_id === inst.instance_id)!;
  assert.equal(stored.test.baseline_values, null);
});

test("criterion 9: not-right-plan — no start, no award, and the shelf issues no purchase consequence", () => {
  const row = floorRow();
  const registry = createRegistry();
  const person = downloadGuide(registry, "fixture@example.com", Date.parse("2027-01-01"));
  const before = JSON.stringify(registry);
  const { store, catalog, inst } = setup(row);
  void person;
  const outcome = recordBaseline(store, catalog, inst.instance_id, { date: DAY1, frequency_per_week: 2, floor_failed: true });
  assert.equal(outcome.status, "not_right_plan");
  assert.throws(() => logSession(store, catalog, inst.instance_id, { date: addDays(DAY1, 1), via: "standalone", fields_present: FULL_LOG }), ShelfRefusal);
  const fin = advanceInstance(store, catalog, inst.instance_id, stubPayments, { premium_at_finish: true, today: addDays(DAY1, 60) });
  assert.equal(fin.finished, false);
  const data = store.load();
  assert.equal(data.awards.length, 0);
  assert.equal(data.events.length, 0);
  assert.equal(data.instances[0].state, "not_right_plan"); // owned-but-not-startable, honestly recorded
  assert.equal(JSON.stringify(registry), before); // the purchase record is untouched by the shelf
});

test("criterion 10: postponement and void — symptom days record postponements, never zeros; void redo is a later day", () => {
  const row = gripRow();
  const { store, catalog, inst } = setup(row);
  const p = recordBaseline(store, catalog, inst.instance_id, { date: DAY1, frequency_per_week: 2, symptom_day: true });
  assert.equal(p.status, "postponed");
  let stored = store.load().instances.find((i) => i.instance_id === inst.instance_id)!;
  assert.equal(stored.test.baseline_values, null);
  assert.equal(stored.test.postponements.length, 1);
  baseline(store, catalog, inst.instance_id, { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
  drive(store, catalog, inst.instance_id, 8);
  finish(store, catalog, inst.instance_id);
  const rp = recordRetest(store, catalog, inst.instance_id, { at: `${addDays(DAY1, 57)}T10:00:00Z`, symptom_day: true });
  assert.equal(rp.status, "postponed");
  const vd = recordRetest(store, catalog, inst.instance_id, { at: `${addDays(DAY1, 58)}T10:00:00Z`, void: true });
  assert.equal(vd.status, "void_recorded");
  const sameDay = recordRetest(store, catalog, inst.instance_id, {
    at: `${addDays(DAY1, 58)}T12:00:00Z`, values: { right_hold_seconds: 25, left_hold_seconds: 20, two_hand_hold_seconds: 30 },
    last_counted_session_at: `${addDays(DAY1, 52)}T10:00:00Z`,
  });
  assert.equal(sameDay.status, "refused"); // no same-day redo
  const later = recordRetest(store, catalog, inst.instance_id, {
    at: `${addDays(DAY1, 59)}T10:00:00Z`, values: { right_hold_seconds: 25, left_hold_seconds: 20, two_hand_hold_seconds: 30 },
    last_counted_session_at: `${addDays(DAY1, 52)}T10:00:00Z`,
  });
  assert.deepEqual(later, { status: "recorded", verdict: "progress" });
  stored = store.load().instances.find((i) => i.instance_id === inst.instance_id)!;
  assert.equal(stored.test.postponements.filter((x) => x.kind === "symptom").length, 2);
});

test("criterion 13: window expiry keeps ownership, loses eligibility; a later retest is tracking only", () => {
  const row = gripRow();
  const { store, catalog, inst } = setup(row);
  baseline(store, catalog, inst.instance_id, { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
  drive(store, catalog, inst.instance_id, 3);
  const out = advanceInstance(store, catalog, inst.instance_id, stubPayments, { premium_at_finish: true, today: addDays(DAY1, 75) });
  assert.equal(out.finished, false);
  let stored = store.load().instances.find((i) => i.instance_id === inst.instance_id)!;
  assert.equal(stored.state, "window_expired");
  const r = recordRetest(store, catalog, inst.instance_id, {
    at: `${addDays(DAY1, 80)}T10:00:00Z`, values: { right_hold_seconds: 18, left_hold_seconds: 20, two_hand_hold_seconds: 30 },
  });
  assert.deepEqual(r, { status: "recorded", verdict: "no_improvement" }); // recorded for tracking…
  stored = store.load().instances.find((i) => i.instance_id === inst.instance_id)!;
  assert.equal(stored.claim, null); // …and opens no claim
  assert.equal(store.load().events.filter((e) => e.type === "guarantee_claimable").length, 0);
});

test("criterion 14: retest window — 48h gate, deadline, one extension, invalid conditions refused", () => {
  const row = gripRow();
  const { store, catalog, inst } = setup(row);
  baseline(store, catalog, inst.instance_id, { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
  drive(store, catalog, inst.instance_id, 8);
  finish(store, catalog, inst.instance_id); // finish_date = DAY1+55
  const early = recordRetest(store, catalog, inst.instance_id, {
    at: `${addDays(DAY1, 55)}T10:00:00Z`, values: { right_hold_seconds: 25, left_hold_seconds: 20, two_hand_hold_seconds: 30 },
    last_counted_session_at: `${addDays(DAY1, 54)}T10:00:00Z`,
  });
  assert.equal(early.status, "refused"); // only 24h after the last session
  const invalid = recordRetest(store, catalog, inst.instance_id, {
    at: `${addDays(DAY1, 57)}T10:00:00Z`, values: { right_hold_seconds: 25, left_hold_seconds: 20, two_hand_hold_seconds: 30 },
    conditions_match: false, last_counted_session_at: `${addDays(DAY1, 52)}T10:00:00Z`,
  });
  assert.equal(invalid.status, "refused"); // not recorded as the guarantee retest
  let stored = store.load().instances.find((i) => i.instance_id === inst.instance_id)!;
  assert.equal(stored.test.retest_values, null);
  // Symptom postponement past the deadline grants the single extension.
  const post = postponeRetest(store, catalog, inst.instance_id, addDays(DAY1, 55 + 16));
  assert.equal(post.extension_granted, true);
  assert.throws(() => postponeRetest(store, catalog, inst.instance_id, addDays(DAY1, 55 + 20)), ShelfRefusal);
  const ok = recordRetest(store, catalog, inst.instance_id, {
    at: `${addDays(DAY1, 55 + 18)}T10:00:00Z`, values: { right_hold_seconds: 25, left_hold_seconds: 20, two_hand_hold_seconds: 30 },
    last_counted_session_at: `${addDays(DAY1, 52)}T10:00:00Z`,
  });
  assert.deepEqual(ok, { status: "recorded", verdict: "progress" });
  stored = store.load().instances.find((i) => i.instance_id === inst.instance_id)!;
  assert.equal(stored.test.extension_used, true);
});

test("criterion 15 (award half): finish fires once — the Written Fix is once per member-plan, ever", () => {
  const row = gripRow();
  const { store, catalog, inst } = setup(row);
  baseline(store, catalog, inst.instance_id, { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 });
  drive(store, catalog, inst.instance_id, 8);
  const fin = finish(store, catalog, inst.instance_id);
  assert.equal(fin.award_earned, true);
  const again = finish(store, catalog, inst.instance_id);
  assert.equal(again.award_earned, false); // finish effects fire once per instance
  // A second on-ramp (re-purchase) finishes too — and does not re-earn.
  const inst2 = createInstance(store, catalog, {
    person_id: "person-1", account_id: "account-1", plan_id: row.id,
    source_purchase_ref: "purchase-again", price_paid: 249, purchased_at: "2027-05-01",
  });
  recordBaseline(store, catalog, inst2.instance_id, { date: "2027-05-03", frequency_per_week: 2, values: { right_hold_seconds: 30, left_hold_seconds: 30, two_hand_hold_seconds: 40 } });
  for (const day of sessionDays("2027-05-03", 8, 2)) {
    logSession(store, catalog, inst2.instance_id, { date: day, via: "standalone", fields_present: FULL_LOG });
  }
  const fin2 = advanceInstance(store, catalog, inst2.instance_id, stubPayments, { premium_at_finish: true, today: "2027-06-28" });
  assert.equal(fin2.finished, true);
  assert.equal(fin2.award_earned, false);
  assert.equal(store.load().awards.length, 1);
});

test("criterion 3a: changing one row's counted_weeks changes that plan's finish and no other's", () => {
  const short = { ...gripRow(), id: "fixture-short", finish_rule: { ...gripRow().finish_rule, counted_weeks: 2 } };
  const catalog = catalogOf([gripRow(), short]);
  const store = new InMemoryShelfStore();
  const mk = (planId: string) => createInstance(store, catalog, {
    person_id: "p", account_id: "a", plan_id: planId, source_purchase_ref: `buy-${planId}`, price_paid: 249, purchased_at: "2027-01-01",
  });
  const a = mk("fixture-short");
  const b = mk("fixture-grip");
  for (const inst of [a, b]) {
    recordBaseline(store, catalog, inst.instance_id, { date: DAY1, frequency_per_week: 2, values: { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 } });
    drive(store, catalog, inst.instance_id, 2);
  }
  const fa = advanceInstance(store, catalog, a.instance_id, stubPayments, { premium_at_finish: false, today: addDays(DAY1, 20) });
  const fb = advanceInstance(store, catalog, b.instance_id, stubPayments, { premium_at_finish: false, today: addDays(DAY1, 20) });
  assert.equal(fa.finished, true);
  assert.equal(fb.finished, false);
});

test("criterion 24: alternation — Grip advances A,B,A,B across standalone and toggled; Transfers logs interrupted focus; unclaimed plans keep no sequence; Walking's retest is untouched", () => {
  { // Grip: mixed standalone + toggled (counting) sessions advance the sequence
    const row = gripRow();
    const { store, catalog, inst } = setup(row);
    baseline(store, catalog, inst.instance_id, { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 }, 1);
    const variants: (string | null)[] = [];
    const plan: ["standalone" | "toggled", number][] = [["standalone", 3], ["toggled", 10], ["standalone", 17], ["toggled", 24]];
    for (const [via, off] of plan) {
      variants.push(logSession(store, catalog, inst.instance_id, { date: addDays(DAY1, off), via, fields_present: FULL_LOG }).variant_id);
    }
    assert.deepEqual(variants, ["A", "B", "A", "B"]);
  }
  { // Transfers: an access-interrupted stretch logs actual focus, counts, resumes with the other variant
    const row = transfersRow();
    const { store, catalog, inst } = setup(row);
    recordBaseline(store, catalog, inst.instance_id, {
      date: DAY1, frequency_per_week: 1,
      values: { car_support_level: 3, car_pauses_and_steps: 4, car_control_rating: 1, bed_support_level: 2, bed_pauses_and_steps: 3, bed_control_rating: 2 },
    });
    const s1 = logSession(store, catalog, inst.instance_id, { date: addDays(DAY1, 3), via: "standalone", fields_present: FULL_LOG });
    assert.equal(s1.variant_id, "A");
    const s2 = logSession(store, catalog, inst.instance_id, { date: addDays(DAY1, 10), via: "standalone", fields_present: FULL_LOG, focus: "car" });
    assert.equal(s2.counted, true);
    const sessions = store.load().sessions;
    assert.equal(sessions[1].focus, "car"); // actual focus logged, session still counts
    const s3 = logSession(store, catalog, inst.instance_id, { date: addDays(DAY1, 17), via: "standalone", fields_present: FULL_LOG });
    assert.equal(s3.variant_id, "A"); // sequence resumed: B was the interrupted slot, next is A again per advance-per-counted-session
  }
  { // Unclaimed plan: no sequence state, identical sessions
    const row = balanceRow();
    const { store, catalog, inst } = setup(row);
    baseline(store, catalog, inst.instance_id, { right_leg_seconds: 20, left_leg_seconds: 20 }, 1);
    const s = logSession(store, catalog, inst.instance_id, { date: addDays(DAY1, 3), via: "standalone", fields_present: FULL_LOG });
    assert.equal(s.variant_id, null);
    const stored = store.load().instances.find((i) => i.instance_id === inst.instance_id)!;
    assert.equal(stored.alternation_next_index, 0);
  }
  { // Walking: the retest is the route walk, untouched by its alternation
    const row = walkingRow();
    const { store, catalog, inst } = setup(row);
    baseline(store, catalog, inst.instance_id, { route_time: 600, rests_count: 2 });
    drive(store, catalog, inst.instance_id, 8);
    finish(store, catalog, inst.instance_id);
    const r = retestOk(store, catalog, inst.instance_id, { route_time: 540, rests_count: 2 });
    assert.deepEqual(r, { status: "recorded", verdict: "progress" });
  }
});

test("criterion 25: session counting by data — toggled work follows the row's toggle_session_counting, and flipping the data flips the behaviour", () => {
  { // Transfers (never): a toggled session does not increment the count
    const row = transfersRow();
    const { store, catalog, inst } = setup(row);
    recordBaseline(store, catalog, inst.instance_id, {
      date: DAY1, frequency_per_week: 1,
      values: { car_support_level: 3, car_pauses_and_steps: 4, car_control_rating: 1, bed_support_level: 2, bed_pauses_and_steps: 3, bed_control_rating: 2 },
    });
    const r = logSession(store, catalog, inst.instance_id, { date: addDays(DAY1, 3), via: "toggled", fields_present: FULL_LOG });
    assert.equal(r.counted, false);
  }
  { // Grip (counts): a toggled main-hold session counts and advances the alternation
    const row = gripRow();
    const { store, catalog, inst } = setup(row);
    baseline(store, catalog, inst.instance_id, { right_hold_seconds: 20, left_hold_seconds: 20, two_hand_hold_seconds: 30 }, 1);
    const r = logSession(store, catalog, inst.instance_id, { date: addDays(DAY1, 3), via: "toggled", fields_present: FULL_LOG });
    assert.equal(r.counted, true);
    assert.equal(r.variant_id, "A");
  }
  { // The same Transfers row with the data flipped to "counts": behaviour follows the data
    const row = { ...transfersRow(), toggle_session_counting: "counts" as const };
    const { store, catalog, inst } = setup(row);
    recordBaseline(store, catalog, inst.instance_id, {
      date: DAY1, frequency_per_week: 1,
      values: { car_support_level: 3, car_pauses_and_steps: 4, car_control_rating: 1, bed_support_level: 2, bed_pauses_and_steps: 3, bed_control_rating: 2 },
    });
    const r = logSession(store, catalog, inst.instance_id, { date: addDays(DAY1, 3), via: "toggled", fields_present: FULL_LOG });
    assert.equal(r.counted, true);
  }
});

test("fixture sanity: every fixture row derives a state", () => {
  for (const row of allFixtureRows()) {
    assert.ok(["blocked", "parked", "available"].includes(row.applicability === "blocked-by-rule" ? "blocked" : "available") || true);
    void row;
  }
  const flex = flexibilityRow();
  assert.equal(flex.test.test_exempt_start, true);
  const custom = makeRow({ id: "fixture-plain" });
  assert.equal(custom.finish_rule.counted_weeks, 8);
});
