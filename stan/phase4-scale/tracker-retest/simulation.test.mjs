import assert from "node:assert/strict";
import test from "node:test";

import { createTrackerSimulation } from "./simulation.mjs";
import { addDaysIso } from "./tracker.mjs";

const START = "2026-01-05";

// Build a full 12-week journey as typed events: baseline, 12 prescribed
// weeks fully logged with weigh-ins, then a flat retest.
function journeyEvents({ retestValues }) {
  const events = [
    {
      type: "baseline",
      eventId: "baseline",
      recordedOn: START,
      values: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10 },
    },
  ];
  for (let week = 1; week <= 12; week += 1) {
    const weekStart = addDaysIso(START, (week - 1) * 7);
    const sessions = [0, 2, 4].map((offset, i) => ({
      sessionId: `w${week}-s${i + 1}`,
      offset,
      exercises: [{ exerciseId: "squat", prescribedSets: 2 }],
    }));
    events.push({
      type: "prescribe_week",
      eventId: `prescribe-${week}`,
      weekIndex: week,
      sessions: sessions.map(({ sessionId, exercises }) => ({ sessionId, exercises })),
    });
    for (const session of sessions) {
      for (let setNumber = 1; setNumber <= 2; setNumber += 1) {
        events.push({
          type: "log_set",
          eventId: `set-${session.sessionId}-${setNumber}`,
          sessionId: session.sessionId,
          exerciseId: "squat",
          setNumber,
          reps: 8,
          weight: 40,
          loggedOn: addDaysIso(weekStart, session.offset),
        });
      }
    }
    events.push({
      type: "weigh_in",
      eventId: `weigh-${week}`,
      weighedOn: weekStart,
      weight: 180,
    });
  }
  events.push({
    type: "retest",
    eventId: "retest",
    retestId: "r1",
    recordedOn: addDaysIso(START, 84),
    values: retestValues,
  });
  return events;
}

function simulation(resolver) {
  return createTrackerSimulation({
    memberId: "member-1",
    startDateIso: START,
    resolver,
  });
}

test("end-to-end: 12 complete weeks + flat retest derives guarantee/tenure inputs", () => {
  const sim = simulation(() => ({
    guaranteeEligible: true,
    tenureEligible: true,
    guaranteePriceCents: 19600,
  }));
  sim.runJourney(
    journeyEvents({
      retestValues: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10 },
    }),
  );
  const derived = sim.deriveGuaranteeTenureInputs();
  assert.equal(derived.completeWeeks, 12);
  assert.equal(derived.guarantee.workBarMet, true);
  assert.equal(derived.guarantee.nothingImproved, true);
  assert.equal(derived.guarantee.decision, null, "claim mechanics stay open");
  assert.equal(derived.tenure.blocksEarnedByWeeks, 1);
  const report = sim.proofReport({ asOfDateIso: addDaysIso(START, 84) });
  assert.equal(report.retest.status, "nothing_improved");
  assert.equal(report.sessions.completionRate, 1);
});

test("end-to-end: improved retest derives nothingImproved=false", () => {
  const sim = simulation();
  sim.runJourney(
    journeyEvents({
      retestValues: { "chair-stands": 8, "carry-seconds": 20, "balance-seconds": 10 },
    }),
  );
  const derived = sim.deriveGuaranteeTenureInputs();
  assert.equal(derived.guarantee.nothingImproved, false);
  assert.equal(derived.guarantee.resolverPriceCents, null, "no resolver, no price");
});

test("replay idempotency: the whole journey replayed changes nothing", () => {
  const sim = simulation({ guaranteeEligible: true, tenureEligible: true, guaranteePriceCents: 9700 });
  const events = journeyEvents({
    retestValues: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10 },
  });
  sim.runJourney(events);
  const stateBefore = JSON.stringify(sim.state);
  const derivedBefore = sim.deriveGuaranteeTenureInputs();
  const receipts = sim.runJourney(events);
  assert.ok(receipts.every((r) => r.duplicate === true));
  assert.equal(JSON.stringify(sim.state), stateBefore);
  assert.deepEqual(sim.deriveGuaranteeTenureInputs(), derivedBefore);
});

test("mutated replay and cross-method eventId reuse are no-ops", () => {
  const sim = simulation();
  sim.recordBaseline({
    eventId: "shared",
    recordedOn: START,
    values: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10 },
  });
  const mutated = sim.recordBaseline({
    eventId: "shared",
    recordedOn: START,
    values: { "chair-stands": 99, "carry-seconds": 99, "balance-seconds": 99 },
  });
  assert.equal(mutated.duplicate, true);
  const crossMethod = sim.recordWeighIn({
    eventId: "shared",
    weighedOn: START,
    weight: 180,
  });
  assert.equal(crossMethod.duplicate, true);
  assert.equal(sim.state.weighIns.length, 0);
  assert.equal(sim.state.baseline.values["chair-stands"], 5);
});

test("a thrown call consumes nothing and the eventId stays usable", () => {
  const sim = simulation();
  assert.throws(
    () => sim.recordWeighIn({ eventId: "w1", weighedOn: START, weight: -5 }),
    /positive/,
  );
  const ok = sim.recordWeighIn({ eventId: "w1", weighedOn: START, weight: 180 });
  assert.equal(ok.duplicate, false);
  assert.equal(sim.state.weighIns.length, 1);
});

test("unknown journey event type throws", () => {
  const sim = simulation();
  assert.throws(() => sim.runJourney([{ type: "teleport", eventId: "x" }]), /unknown/);
});

test("checker: mutating a receipt cannot reach the simulation's held state", () => {
  const sim = simulation();
  const receipt = sim.recordBaseline({
    eventId: "b",
    recordedOn: START,
    values: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10 },
  });
  receipt.state.baseline.values["chair-stands"] = 99;
  assert.equal(sim.state.baseline.values["chair-stands"], 5);
});
