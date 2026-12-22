// S-C4 shell + S-A16 acceptance: the member account renders from
// the buyer's own records — statement from the purchase engine,
// resume banner from the onboarding record, the week from the
// skeleton on the member's equipment, boundary wording on every
// day, the pain flag suppressing through the engine, and the
// can't-do swap offered only where the engine offers one.

import { test } from "node:test";
import assert from "node:assert/strict";
import { InMemoryOnboardingStore } from "../onboarding/store";
import {
  completeA1, completeA2, completeA3, completeA5, createRecord, recordClearance,
  recordFollowUpDisposition, startOnboarding,
} from "../onboarding/flow";
import { PARQ_QUESTIONS } from "../onboarding/config";
import { EXERCISE_BY_ID } from "../workout-skeleton/data";
import { eligibility } from "../workout-skeleton/engine";
import {
  InMemoryAccountOverlayStore, buildAccountView, flagPain, memberStateForRecord, takeSwap,
} from "./account";

const T0 = "2026-12-21T15:00:00.000Z";
const ALL_NO = Object.fromEntries(PARQ_QUESTIONS.map((q) => [q.id, false]));

function onboardedRecord() {
  const store = new InMemoryOnboardingStore();
  createRecord(store, "rec-1", T0);
  startOnboarding(store, "rec-1", { door: "package_window", person_id: "p-1", account_id: "a-1", email: "member@example.com" }, T0);
  completeA1(store, "rec-1", T0);
  completeA2(store, "rec-1", { answers: { ...ALL_NO }, waiver_accepted: true }, T0);
  completeA3(store, "rec-1", { date: "2026-12-22", defer: true }, T0);
  const record = completeA5(store, "rec-1", { option_id: "home_setup" }, T0);
  return record;
}

const statement = {
  owns: ["Flagship — the package: owned"], credit_basis: 763,
  bridge_covered_cycles: 3, next_cycle_charge: null,
};

test("shell: statement, resume state, and the week render from the member's own records", () => {
  const record = onboardedRecord();
  const overlay = new InMemoryAccountOverlayStore();
  const view = buildAccountView({
    email: "member@example.com", statement, record,
    overlay: overlay.read("member@example.com"),
    todayISO: "2026-12-22", nowISO: T0,
  });
  assert.equal(view.credit_basis, 763);
  assert.equal(view.bridge_covered_cycles, 3);
  assert.equal(view.safety_hold, false);
  assert.equal(view.week.length, 3);
  for (const day of view.week) {
    assert.match(day.boundary_wording ?? "", /Stop and get checked/);
    assert.ok(day.entries.length >= 4, `${day.day_key} renders its entries`);
  }
});

test("resume banner: an unfinished record names its next step; a gate-stopped record shows the safety hold and no week", () => {
  const store = new InMemoryOnboardingStore();
  createRecord(store, "rec-2", T0);
  startOnboarding(store, "rec-2", { door: "package_window", person_id: "p-2", account_id: "a-2", email: "mid@example.com" }, T0);
  const mid = store.get("rec-2")!;
  const view = buildAccountView({
    email: "mid@example.com", statement: null, record: mid,
    overlay: { pain_events: [], swaps: [] }, todayISO: "2026-12-22", nowISO: T0,
  });
  assert.equal(view.onboarding_complete, false);
  assert.ok(view.resume_step, "the banner names the step to resume at");

  const gateStore = new InMemoryOnboardingStore();
  createRecord(gateStore, "rec-3", T0);
  startOnboarding(gateStore, "rec-3", { door: "package_window", person_id: "p-3", account_id: "a-3", email: "gate@example.com" }, T0);
  completeA1(gateStore, "rec-3", T0);
  completeA2(gateStore, "rec-3", { answers: { ...ALL_NO, parq2_chest_pain: true }, waiver_accepted: true }, T0);
  const gated = gateStore.get("rec-3")!;
  const gateView = buildAccountView({
    email: "gate@example.com", statement: null, record: gated,
    overlay: { pain_events: [], swaps: [] }, todayISO: "2026-12-22", nowISO: T0,
  });
  assert.equal(gateView.safety_hold, true);
  assert.equal(gateView.week.length, 0);
});

test("A16: the pain flag records the event and the day suppresses; the swap records only an engine-offered swap", () => {
  const record = onboardedRecord();
  const store = new InMemoryAccountOverlayStore();
  const email = "member@example.com";
  const member = memberStateForRecord(record, store.read(email));
  const view = buildAccountView({
    email, statement, record, overlay: store.read(email), todayISO: "2026-12-22", nowISO: T0,
  });
  const pushDay = view.week.find((d) => d.day_key === "push")!;
  const target = pushDay.entries.find((e) => e.swap_offer) ?? pushDay.entries[0];

  flagPain(store, email, { exercise_id: target.exercise_id, date: "2026-12-22", kind: "sharp/boundary" });
  const after = buildAccountView({
    email, statement, record, overlay: store.read(email), todayISO: "2026-12-22", nowISO: T0,
  });
  // The flag is named in the open on its day, and the engine has
  // acted on it: the flagged exercise no longer renders as itself
  // (its safe variant/fallback stands in, or the day blocks).
  const afterPush = after.week.find((d) => d.day_key === "push")!;
  assert.ok(afterPush.pain_flags.some((p) => p.exercise_id === target.exercise_id), "the pain flag is named on its day");
  const stillItself = afterPush.entries.some((e) => e.exercise_id === target.exercise_id && !e.suppressed);
  assert.equal(stillItself, false, "the flagged exercise does not render as itself after a sharp-pain flag");

  const withSwap = view.week.flatMap((d) => d.entries.map((e) => ({ day: d.day_key, ...e }))).find((e) => e.swap_offer);
  assert.ok(withSwap, "at least one entry carries an engine-offered swap");
  const overlay = takeSwap(store, email, member, {
    day_key: withSwap.day, exercise_id: withSwap.exercise_id, date: "2026-12-22",
  });
  assert.equal(overlay.swaps.length, 1);
  assert.equal(overlay.swaps[0].from_exercise_id, withSwap.exercise_id);
});

// ——— S-D07(ii): real flags through memberStateForRecord, and a
// recorded restriction binding in eligibility() ———

test("S-D07(ii): gate path — flags stand uncleared until clearance; a recorded restriction keeps its flag uncleared", () => {
  const store = new InMemoryOnboardingStore();
  createRecord(store, "rec-gate", T0);
  startOnboarding(store, "rec-gate", { door: "package_window", person_id: "p-1", account_id: "a-1", email: "member@example.com" }, T0);
  completeA1(store, "rec-gate", T0);
  const gated = completeA2(store, "rec-gate", {
    answers: { ...ALL_NO, parq2_chest_pain: true }, waiver_accepted: true,
  }, T0).record;
  const overlay = new InMemoryAccountOverlayStore();
  let member = memberStateForRecord(gated, overlay.read("member@example.com"));
  assert.deepEqual(member.screening.flags, ["chest_pain"]);
  assert.deepEqual(member.screening.cleared_flags, []);

  const clearedClean = recordClearance(store, "rec-gate", "2026-12-28T15:00:00Z");
  member = memberStateForRecord(clearedClean, overlay.read("member@example.com"));
  assert.deepEqual(member.screening.cleared_flags, ["chest_pain"]);

  const store2 = new InMemoryOnboardingStore();
  createRecord(store2, "rec-gate2", T0);
  startOnboarding(store2, "rec-gate2", { door: "package_window", person_id: "p-1", account_id: "a-1", email: "member@example.com" }, T0);
  completeA1(store2, "rec-gate2", T0);
  completeA2(store2, "rec-gate2", { answers: { ...ALL_NO, parq2_chest_pain: true }, waiver_accepted: true }, T0);
  const clearedLimited = recordClearance(store2, "rec-gate2", "2026-12-28T15:00:00Z", ["chest_pain"]);
  member = memberStateForRecord(clearedLimited, overlay.read("member@example.com"));
  assert.deepEqual(member.screening.flags, ["chest_pain"]);
  assert.deepEqual(member.screening.cleared_flags, [], "the recorded restriction keeps the flag uncleared");

  // And it binds: an exercise contraindicated for the restricted
  // flag is blocked by eligibility; the same exercise passes for
  // the cleanly cleared member.
  const exercise = { ...EXERCISE_BY_ID["dumbbell-floor-press"], contraindication_tags: ["chest_pain"] };
  assert.equal(eligibility(member, exercise, "push", "2026-12-29").ok, false);
  const cleanMember = memberStateForRecord(clearedClean, overlay.read("member@example.com"));
  assert.equal(eligibility(cleanMember, exercise, "push", "2026-12-29").ok, true);
});

test("S-D07(ii): recommendation path — training proceeds (flags cleared by the outcome) until a cleared-with-limits disposition binds its restrictions", () => {
  const store = new InMemoryOnboardingStore();
  createRecord(store, "rec-rec", T0);
  startOnboarding(store, "rec-rec", { door: "package_window", person_id: "p-1", account_id: "a-1", email: "member@example.com" }, T0);
  completeA1(store, "rec-rec", T0);
  const rec = completeA2(store, "rec-rec", {
    answers: { ...ALL_NO, parq6_bone_joint: true }, waiver_accepted: true,
  }, T0).record;
  const overlay = new InMemoryAccountOverlayStore();
  let member = memberStateForRecord(rec, overlay.read("member@example.com"));
  assert.deepEqual(member.screening.flags, ["bone_joint"]);
  assert.deepEqual(member.screening.cleared_flags, ["bone_joint"], "proceeds: no recorded limits yet");

  const disposed = recordFollowUpDisposition(store, "rec-rec", {
    disposition: "cleared_with_limits", restrictions: ["bone_joint"],
  }, "2027-01-05T10:00:00Z");
  member = memberStateForRecord(disposed, overlay.read("member@example.com"));
  assert.deepEqual(member.screening.cleared_flags, [], "the recorded limit binds from the disposition on");
});
