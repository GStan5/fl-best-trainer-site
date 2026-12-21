// S-B12 acceptance: the appearance timing pinned (baseline /
// first proof tap / week-3 fallback), and the three proof states
// — with proof (the member's own taps), zero-proof (stated
// problem + baseline numbers, honest empty proof slot), and the
// floor (stated problem only, baseline deferred).

import { test } from "node:test";
import assert from "node:assert/strict";
import { createAccount, createRegistry } from "../purchase-system/spine";
import type { Person } from "../purchase-system/types";
import { keepPlanView } from "./keep-plan";
import type { SelfCheck } from "./selfcheck";

const T0 = new Date("2027-01-04T09:00:00Z").getTime(); // a Monday
const DAY = 24 * 3600_000;

function trialPerson(): Person {
  const r = createRegistry();
  const p = createAccount(r, "acct-t", "trial@example.com", T0);
  p.trial = { started_at: new Date(T0).toISOString(), completes_at: new Date(T0 + 28 * DAY).toISOString(), completed_at: null };
  return p;
}

const onboarding = { answers: { problems: ["getting_up_from_the_floor"] } } as never;
const baseline = {
  person_id: "x", recorded_at: new Date(T0 + 2 * DAY).toISOString(),
  values: [{ variable_id: "chair_stands", value: 8 }, { variable_id: "single_leg_stand_seconds", value: 12 }],
} as never;
const tap = (weekStart: string): SelfCheck => ({
  person_id: "x", week_start: weekStart, completed_at: new Date(T0 + 9 * DAY).toISOString(),
  answers: { q1_movement: "yes" as const, q2_daily_life: "yes" as const, q3_sharp_pain: "no" as const },
  log_progress: true, sharp_pain_event_written: false,
});

test("hidden before any trigger; appears at the baseline; proof state uses baseline numbers honestly", () => {
  const p = trialPerson();
  const early = keepPlanView({ person: p, onboarding, baseline: null, checks: [], now: T0 + DAY });
  assert.equal(early.visible, false);
  const atBaseline = keepPlanView({ person: p, onboarding, baseline, checks: [], now: T0 + 3 * DAY });
  assert.equal(atBaseline.visible, true);
  assert.equal(atBaseline.appeared_via, "baseline");
  assert.equal(atBaseline.state, "no_proof_yet");
  assert.match(atBaseline.proof_lines.join(" "), /No proof taps yet/);
  assert.match(atBaseline.proof_lines.join(" "), /chair stands 8/);
  assert.match(atBaseline.problem_line ?? "", /getting up from the floor/);
});

test("first proof tap appearance + with-proof state renders the member's own taps", () => {
  const p = trialPerson();
  const v = keepPlanView({ person: p, onboarding, baseline: null, checks: [tap("2027-01-11")], now: T0 + 10 * DAY });
  assert.equal(v.visible, true);
  assert.equal(v.appeared_via, "first_proof_tap");
  assert.equal(v.state, "with_proof");
  assert.match(v.proof_lines.join(" "), /felt it working 1 time/);
});

test("the floor: neither taps nor baseline — hidden until week 3, then the stated-problem-only rendering", () => {
  const p = trialPerson();
  const week2 = keepPlanView({ person: p, onboarding, baseline: null, checks: [], now: T0 + 13 * DAY });
  assert.equal(week2.visible, false, "the neither-case waits for the week-3 trigger — never a forced render");
  const week3 = keepPlanView({ person: p, onboarding, baseline: null, checks: [], now: T0 + 14 * DAY });
  assert.equal(week3.visible, true);
  assert.equal(week3.appeared_via, "week_3_fallback");
  assert.equal(week3.state, "floor");
  assert.match(week3.problem_line ?? "", /getting up from the floor/);
  assert.equal(week3.buy?.door, "flagship_package");
});

test("a completed trial or a non-trial person never sees the surface", () => {
  const p = trialPerson();
  p.trial!.completed_at = new Date(T0 + 28 * DAY).toISOString();
  assert.equal(keepPlanView({ person: p, onboarding, baseline, checks: [], now: T0 + 20 * DAY }).visible, false);
});
