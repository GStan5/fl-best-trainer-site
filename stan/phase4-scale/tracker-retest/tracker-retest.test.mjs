import assert from "node:assert/strict";
import test from "node:test";

import { TRACKER_CONFIG, validateTrackerConfig } from "./config.mjs";
import { buildAggregateProofReport, buildProofReport } from "./proof-report.mjs";
import { compareRetest, deriveGuaranteeTenureInputs } from "./retest.mjs";
import {
  addDaysIso,
  completeSet,
  createTrackerState,
  evaluateSession,
  evaluateWeek,
  evaluateWeeks,
  logSet,
  prescribeWeek,
  recordBaseline,
  recordRetest,
  recordWeighIn,
} from "./tracker.mjs";

const START = "2026-01-05";
let seq = 0;
const eid = () => `e${++seq}`;

function fresh() {
  seq = 0;
  return createTrackerState({ memberId: "member-1", startDateIso: START });
}

function withBaseline(state) {
  return recordBaseline(state, TRACKER_CONFIG, {
    eventId: eid(),
    recordedOn: START,
    values: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10 },
  }).state;
}

// Prescribe + fully log one week (3 sessions, 1 exercise x 2 sets) and,
// unless skipped, one weigh-in. Returns the new state.
function completeWeek(state, weekIndex, { weighIn = true, partial = false } = {}) {
  const weekStart = addDaysIso(START, (weekIndex - 1) * 7);
  const sessions = [0, 2, 4].map((offset, i) => ({
    sessionId: `w${weekIndex}-s${i + 1}`,
    offset,
    exercises: [{ exerciseId: "squat", prescribedSets: 2 }],
  }));
  state = prescribeWeek(state, TRACKER_CONFIG, {
    eventId: eid(),
    weekIndex,
    sessions: sessions.map(({ sessionId, exercises }) => ({ sessionId, exercises })),
  }).state;
  for (const session of sessions) {
    for (let setNumber = 1; setNumber <= 2; setNumber += 1) {
      state = logSet(state, TRACKER_CONFIG, {
        eventId: eid(),
        sessionId: session.sessionId,
        exerciseId: "squat",
        setNumber,
        reps: 8,
        weight: partial && setNumber === 2 ? null : 40,
        loggedOn: addDaysIso(weekStart, session.offset),
      }).state;
    }
  }
  if (weighIn) {
    state = recordWeighIn(state, TRACKER_CONFIG, {
      eventId: eid(),
      weighedOn: weekStart,
      weight: 180,
    }).state;
  }
  return state;
}

test("config validates and rejects broken tunables", () => {
  assert.deepEqual(validateTrackerConfig(TRACKER_CONFIG), []);
  assert.ok(
    validateTrackerConfig({ ...TRACKER_CONFIG, minDotsForRate: 1 }).length > 0,
    "one dot can never be a rate",
  );
  assert.ok(
    validateTrackerConfig({
      ...TRACKER_CONFIG,
      abilities: [...TRACKER_CONFIG.abilities, TRACKER_CONFIG.abilities[0]],
    }).length > 0,
  );
  assert.ok(
    validateTrackerConfig({ ...TRACKER_CONFIG, aggregateProofBarRate: 2 }).length > 0,
  );
});

test("baseline records once; a second distinct baseline is rejected, replay is a no-op", () => {
  let state = withBaseline(fresh());
  const replay = recordBaseline(state, TRACKER_CONFIG, {
    eventId: "e1",
    recordedOn: START,
    values: { "chair-stands": 99, "carry-seconds": 99, "balance-seconds": 99 },
  });
  assert.equal(replay.duplicate, true);
  assert.equal(replay.state.baseline.values["chair-stands"], 5);
  assert.throws(
    () =>
      recordBaseline(state, TRACKER_CONFIG, {
        eventId: eid(),
        recordedOn: START,
        values: { "chair-stands": 1, "carry-seconds": 1, "balance-seconds": 1 },
      }),
    /never rewritten/,
  );
});

test("baseline requires every ability, known ids, finite in-range values, same protocol", () => {
  const state = fresh();
  const base = { eventId: "x", recordedOn: START };
  assert.throws(
    () => recordBaseline(state, TRACKER_CONFIG, { ...base, values: { "chair-stands": 5 } }),
    /missing/,
  );
  assert.throws(
    () =>
      recordBaseline(state, TRACKER_CONFIG, {
        ...base,
        values: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10, grip: 1 },
      }),
    /unknown ability/,
  );
  assert.throws(
    () =>
      recordBaseline(state, TRACKER_CONFIG, {
        ...base,
        values: { "chair-stands": Number.NaN, "carry-seconds": 20, "balance-seconds": 10 },
      }),
    /finite/,
  );
  assert.throws(
    () =>
      recordBaseline(state, TRACKER_CONFIG, {
        ...base,
        protocolId: "other-test",
        values: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10 },
      }),
    /same test/,
  );
  // A thrown call consumes nothing: the same eventId still works.
  const ok = recordBaseline(state, TRACKER_CONFIG, {
    ...base,
    values: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10 },
  });
  assert.equal(ok.duplicate, false);
});

test("complete week: all prescribed sessions fully logged plus a weigh-in", () => {
  let state = completeWeek(withBaseline(fresh()), 1);
  const week = evaluateWeek(state, TRACKER_CONFIG, 1);
  assert.equal(week.complete, true);
  assert.deepEqual(week.reasons, []);
  assert.equal(week.fullyLoggedSessions, 3);
});

test("missing weigh-in keeps the week incomplete (weigh-in gate stays)", () => {
  let state = completeWeek(withBaseline(fresh()), 1, { weighIn: false });
  const week = evaluateWeek(state, TRACKER_CONFIG, 1);
  assert.equal(week.complete, false);
  assert.deepEqual(week.reasons, ["weigh_in_missing"]);
});

test("a set missing weight is partial; completing the missing field finishes the week", () => {
  let state = completeWeek(withBaseline(fresh()), 1, { partial: true });
  let week = evaluateWeek(state, TRACKER_CONFIG, 1);
  assert.equal(week.complete, false);
  assert.deepEqual(week.reasons, ["sessions_partially_logged"]);
  assert.equal(week.partialSessionIds.length, 3);
  for (const sessionId of week.partialSessionIds) {
    state = completeSet(state, TRACKER_CONFIG, {
      eventId: eid(),
      sessionId,
      exerciseId: "squat",
      setNumber: 2,
      weight: 40,
    }).state;
  }
  week = evaluateWeek(state, TRACKER_CONFIG, 1);
  assert.equal(week.complete, true);
});

test("weight 0 is a logged value (bodyweight), distinct from missing", () => {
  let state = withBaseline(fresh());
  state = prescribeWeek(state, TRACKER_CONFIG, {
    eventId: eid(),
    weekIndex: 1,
    sessions: [{ sessionId: "s1", exercises: [{ exerciseId: "chair-stand", prescribedSets: 1 }] }],
  }).state;
  state = logSet(state, TRACKER_CONFIG, {
    eventId: eid(),
    sessionId: "s1",
    exerciseId: "chair-stand",
    setNumber: 1,
    reps: 10,
    weight: 0,
    loggedOn: START,
  }).state;
  assert.equal(evaluateSession(state, TRACKER_CONFIG, "s1").fullyLogged, true);
});

test("extra exercises and extra sets never substitute for prescribed work", () => {
  let state = withBaseline(fresh());
  state = prescribeWeek(state, TRACKER_CONFIG, {
    eventId: eid(),
    weekIndex: 1,
    sessions: [
      {
        sessionId: "s1",
        exercises: [
          { exerciseId: "squat", prescribedSets: 2 },
          { exerciseId: "carry", prescribedSets: 1 },
        ],
      },
    ],
  }).state;
  // Three squat sets (one extra) + an unprescribed exercise; carry missing.
  for (const [exerciseId, setNumber] of [["squat", 1], ["squat", 2], ["squat", 3], ["curl", 1]]) {
    state = logSet(state, TRACKER_CONFIG, {
      eventId: eid(),
      sessionId: "s1",
      exerciseId,
      setNumber,
      reps: 8,
      weight: 40,
      loggedOn: START,
    }).state;
  }
  assert.equal(evaluateSession(state, TRACKER_CONFIG, "s1").fullyLogged, false);
  state = logSet(state, TRACKER_CONFIG, {
    eventId: eid(),
    sessionId: "s1",
    exerciseId: "carry",
    setNumber: 1,
    reps: 1,
    weight: 20,
    loggedOn: START,
  }).state;
  assert.equal(evaluateSession(state, TRACKER_CONFIG, "s1").fullyLogged, true);
});

test("no prescription is never vacuously complete; empty prescription is rejected", () => {
  const state = withBaseline(fresh());
  const week = evaluateWeek(state, TRACKER_CONFIG, 3);
  assert.equal(week.complete, false);
  assert.deepEqual(week.reasons, ["no_prescription"]);
  assert.throws(
    () => prescribeWeek(state, TRACKER_CONFIG, { eventId: eid(), weekIndex: 1, sessions: [] }),
    /non-empty/,
  );
});

test("prescription locks once logging starts; session ids are globally unique", () => {
  let state = completeWeek(withBaseline(fresh()), 1);
  assert.throws(
    () =>
      prescribeWeek(state, TRACKER_CONFIG, {
        eventId: eid(),
        weekIndex: 1,
        sessions: [{ sessionId: "easy", exercises: [{ exerciseId: "squat", prescribedSets: 1 }] }],
      }),
    /locked/,
  );
  assert.throws(
    () =>
      prescribeWeek(state, TRACKER_CONFIG, {
        eventId: eid(),
        weekIndex: 2,
        sessions: [{ sessionId: "w1-s1", exercises: [{ exerciseId: "squat", prescribedSets: 1 }] }],
      }),
    /another week/,
  );
});

test("sets outside the prescribed week and weigh-ins before start are rejected", () => {
  let state = withBaseline(fresh());
  state = prescribeWeek(state, TRACKER_CONFIG, {
    eventId: eid(),
    weekIndex: 1,
    sessions: [{ sessionId: "s1", exercises: [{ exerciseId: "squat", prescribedSets: 1 }] }],
  }).state;
  assert.throws(
    () =>
      logSet(state, TRACKER_CONFIG, {
        eventId: eid(),
        sessionId: "s1",
        exerciseId: "squat",
        setNumber: 1,
        reps: 8,
        weight: 40,
        loggedOn: addDaysIso(START, 7),
      }),
    /outside week/,
  );
  assert.throws(
    () =>
      recordWeighIn(state, TRACKER_CONFIG, {
        eventId: eid(),
        weighedOn: addDaysIso(START, -1),
        weight: 180,
      }),
    /precede/,
  );
});

test("recorded set values are never rewritten; re-logging a set is rejected", () => {
  let state = withBaseline(fresh());
  state = prescribeWeek(state, TRACKER_CONFIG, {
    eventId: eid(),
    weekIndex: 1,
    sessions: [{ sessionId: "s1", exercises: [{ exerciseId: "squat", prescribedSets: 1 }] }],
  }).state;
  state = logSet(state, TRACKER_CONFIG, {
    eventId: eid(),
    sessionId: "s1",
    exerciseId: "squat",
    setNumber: 1,
    reps: 8,
    weight: null,
    loggedOn: START,
  }).state;
  assert.throws(
    () =>
      logSet(state, TRACKER_CONFIG, {
        eventId: eid(),
        sessionId: "s1",
        exerciseId: "squat",
        setNumber: 1,
        reps: 8,
        weight: 40,
        loggedOn: START,
      }),
    /already logged/,
  );
  assert.throws(
    () =>
      completeSet(state, TRACKER_CONFIG, {
        eventId: eid(),
        sessionId: "s1",
        exerciseId: "squat",
        setNumber: 1,
        reps: 12,
        weight: 40,
      }),
    /never rewritten/,
  );
});

test("complete weeks bank cumulatively; an incomplete week never subtracts", () => {
  let state = withBaseline(fresh());
  state = completeWeek(state, 1);
  state = completeWeek(state, 2, { weighIn: false });
  state = completeWeek(state, 3);
  const result = evaluateWeeks(state, TRACKER_CONFIG);
  assert.equal(result.completeWeeks, 2);
  assert.deepEqual(result.completeWeekIndexes, [1, 3]);
  assert.equal(evaluateWeeks(state, TRACKER_CONFIG, { throughWeekIndex: 2 }).completeWeeks, 1);
});

test("retest any-one-improves: one variable up is progress even if others fall", () => {
  let state = withBaseline(fresh());
  state = recordRetest(state, TRACKER_CONFIG, {
    eventId: eid(),
    retestId: "r1",
    recordedOn: addDaysIso(START, 84),
    values: { "chair-stands": 5, "carry-seconds": 19, "balance-seconds": 12 },
  }).state;
  const comparison = compareRetest(state, TRACKER_CONFIG);
  assert.equal(comparison.status, "improved");
  assert.equal(comparison.nothingImproved, false);
  assert.deepEqual(comparison.improvedAbilityIds, ["balance-seconds"]);
});

test("nothing improved requires every variable measured and none better (equal is not better)", () => {
  let state = withBaseline(fresh());
  state = recordRetest(state, TRACKER_CONFIG, {
    eventId: eid(),
    retestId: "r1",
    recordedOn: addDaysIso(START, 84),
    values: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 9 },
  }).state;
  const comparison = compareRetest(state, TRACKER_CONFIG);
  assert.equal(comparison.status, "nothing_improved");
  assert.equal(comparison.nothingImproved, true);
});

test("partial retest with no improvement is indeterminate, never nothing-improved", () => {
  let state = withBaseline(fresh());
  state = recordRetest(state, TRACKER_CONFIG, {
    eventId: eid(),
    retestId: "r1",
    recordedOn: addDaysIso(START, 84),
    values: { "chair-stands": 5, "carry-seconds": 20 },
  }).state;
  const comparison = compareRetest(state, TRACKER_CONFIG);
  assert.equal(comparison.status, "indeterminate");
  assert.equal(comparison.nothingImproved, null);
  assert.deepEqual(comparison.missingAbilityIds, ["balance-seconds"]);
});

test("partial retest with one improvement still proves progress", () => {
  let state = withBaseline(fresh());
  state = recordRetest(state, TRACKER_CONFIG, {
    eventId: eid(),
    retestId: "r1",
    recordedOn: addDaysIso(START, 84),
    values: { "chair-stands": 6 },
  }).state;
  assert.equal(compareRetest(state, TRACKER_CONFIG).status, "improved");
});

test("retest guards: baseline first, after baseline, fresh retestId, same protocol", () => {
  assert.throws(
    () =>
      recordRetest(fresh(), TRACKER_CONFIG, {
        eventId: eid(),
        retestId: "r1",
        recordedOn: START,
        values: { "chair-stands": 5 },
      }),
    /baseline first/,
  );
  let state = withBaseline(fresh());
  assert.throws(
    () =>
      recordRetest(state, TRACKER_CONFIG, {
        eventId: eid(),
        retestId: "r1",
        recordedOn: START,
        values: { "chair-stands": 5 },
      }),
    /after the baseline/,
  );
  state = recordRetest(state, TRACKER_CONFIG, {
    eventId: eid(),
    retestId: "r1",
    recordedOn: addDaysIso(START, 84),
    values: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10 },
  }).state;
  // A fresh event cannot re-record the same retestId with better numbers.
  assert.throws(
    () =>
      recordRetest(state, TRACKER_CONFIG, {
        eventId: eid(),
        retestId: "r1",
        recordedOn: addDaysIso(START, 85),
        values: { "chair-stands": 99, "carry-seconds": 99, "balance-seconds": 99 },
      }),
    /already recorded/,
  );
  assert.equal(compareRetest(state, TRACKER_CONFIG).status, "nothing_improved");
});

test("lower-better direction and improvement epsilon come from config", () => {
  const config = {
    ...TRACKER_CONFIG,
    abilities: [
      { id: "timed-stand", unit: "seconds", direction: "lower-better", minValue: 0, maxValue: null, improvementEpsilon: 0.5 },
    ],
  };
  let state = createTrackerState({ memberId: "m", startDateIso: START });
  state = recordBaseline(state, config, {
    eventId: "b",
    recordedOn: START,
    values: { "timed-stand": 12 },
  }).state;
  state = recordRetest(state, config, {
    eventId: "r",
    retestId: "r1",
    recordedOn: addDaysIso(START, 28),
    values: { "timed-stand": 11.7 },
  }).state;
  // 0.3s faster is inside the 0.5 epsilon: not an improvement.
  assert.equal(compareRetest(state, config).status, "nothing_improved");
});

test("guarantee/tenure derivation: facts + resolver echo, no claim decision", () => {
  let state = withBaseline(fresh());
  for (let week = 1; week <= 12; week += 1) state = completeWeek(state, week);
  state = recordRetest(state, TRACKER_CONFIG, {
    eventId: eid(),
    retestId: "r1",
    recordedOn: addDaysIso(START, 84),
    values: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10 },
  }).state;
  const derived = deriveGuaranteeTenureInputs(state, TRACKER_CONFIG, {
    resolver: { guaranteeEligible: true, tenureEligible: false, guaranteePriceCents: 19600 },
  });
  assert.equal(derived.completeWeeks, 12);
  assert.equal(derived.guarantee.workBarMet, true);
  assert.equal(derived.guarantee.nothingImproved, true);
  assert.equal(derived.guarantee.resolverPriceCents, 19600);
  assert.equal(derived.guarantee.decision, null);
  assert.equal(derived.guarantee.claimMechanics, "open_not_decided");
  // Weeks bank even when tenure collection is not eligible.
  assert.equal(derived.tenure.blocksEarnedByWeeks, 1);
  assert.equal(derived.tenure.weeksTowardNextBlock, 0);
  assert.equal(derived.tenure.resolverEligible, false);
});

test("derivation without a resolver invents no eligibility or price", () => {
  const state = withBaseline(fresh());
  const derived = deriveGuaranteeTenureInputs(state, TRACKER_CONFIG);
  assert.equal(derived.guarantee.resolverEligible, null);
  assert.equal(derived.guarantee.resolverPriceCents, null);
  assert.equal(derived.guarantee.workBarMet, false);
  assert.equal(derived.guarantee.nothingImproved, null);
  assert.throws(
    () =>
      deriveGuaranteeTenureInputs(state, TRACKER_CONFIG, {
        resolver: { guaranteePriceCents: -1 },
      }),
    /safe integer/,
  );
  assert.throws(
    () =>
      deriveGuaranteeTenureInputs(state, TRACKER_CONFIG, {
        resolver: { guaranteePriceCents: 2 ** 60 },
      }),
    /safe integer/,
  );
  assert.throws(
    () =>
      deriveGuaranteeTenureInputs(state, TRACKER_CONFIG, {
        resolver: { inventedField: true },
      }),
    /unknown resolver field/,
  );
});

test("proof report: single dot shows a level, never a rate", () => {
  const state = withBaseline(fresh());
  const report = buildProofReport(state, TRACKER_CONFIG, { asOfDateIso: START });
  for (const ability of report.abilities) {
    assert.equal(ability.status, "single_dot");
    assert.equal(ability.ratePerWeek, null);
    assert.equal(ability.changeFromBaseline, null);
    assert.notEqual(ability.level, null);
  }
  assert.equal(report.sessions.completionRate, null, "blank, never faked zero");
  assert.equal(report.sessions.status, "no_data");
});

test("proof report: level, prior level, rate per week, named denominator", () => {
  let state = withBaseline(fresh());
  state = completeWeek(state, 1);
  state = recordRetest(state, TRACKER_CONFIG, {
    eventId: eid(),
    retestId: "r1",
    recordedOn: addDaysIso(START, 14),
    values: { "chair-stands": 7, "carry-seconds": 20, "balance-seconds": 10 },
  }).state;
  const report = buildProofReport(state, TRACKER_CONFIG, {
    asOfDateIso: addDaysIso(START, 20),
  });
  const chair = report.abilities.find((a) => a.abilityId === "chair-stands");
  assert.equal(chair.level, 7);
  assert.equal(chair.priorLevel, 5);
  assert.equal(chair.changeFromBaseline, 2);
  assert.equal(chair.ratePerWeek, 1); // +2 over 2 weeks
  assert.equal(report.sessions.denominator, "prescribed_sessions");
  assert.equal(report.sessions.completionRate, 1);
  assert.equal(report.completeWeeks.level, 1);
  const squat = report.lastLoggedByExercise.find((e) => e.exerciseId === "squat");
  assert.equal(squat.daysAgo, 16); // last squat day offset 4, as-of offset 20
  assert.deepEqual(
    squat.sets.map((s) => [s.reps, s.weight]),
    [[8, 40], [8, 40]],
  );
});

test("nothing-improved screen structure is modeled with owed copy, no claim decided", () => {
  let state = withBaseline(fresh());
  state = recordRetest(state, TRACKER_CONFIG, {
    eventId: eid(),
    retestId: "r1",
    recordedOn: addDaysIso(START, 84),
    values: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10 },
  }).state;
  const report = buildProofReport(state, TRACKER_CONFIG, {
    asOfDateIso: addDaysIso(START, 84),
  });
  assert.equal(report.retest.nothingImprovedScreen.claimTapPresent, true);
  assert.equal(report.retest.nothingImprovedScreen.copyStatus, "owed");
});

test("aggregate proof: single-dot hypothesis below minimum sample, blank at zero", () => {
  const small = buildAggregateProofReport(TRACKER_CONFIG, {
    currentOutcomes: [{ improved: true }, { improved: false }, { improved: null }],
  });
  assert.equal(small.status, "single_dot_hypothesis");
  assert.equal(small.level, 0.5);
  assert.equal(small.sample, 2);
  assert.equal(small.indeterminateCount, 1);
  assert.equal(small.barRate, null);
  assert.equal(small.judgedAgainstBar, null);

  const empty = buildAggregateProofReport(TRACKER_CONFIG, { currentOutcomes: [] });
  assert.equal(empty.status, "no_data");
  assert.equal(empty.level, null);

  const many = Array.from({ length: 100 }, (_, i) => ({ improved: i < 80 }));
  const prior = Array.from({ length: 100 }, (_, i) => ({ improved: i < 50 }));
  const judged = buildAggregateProofReport(TRACKER_CONFIG, {
    currentOutcomes: many,
    priorOutcomes: prior,
  });
  assert.equal(judged.status, "judgeable");
  assert.equal(judged.level, 0.8);
  assert.equal(judged.priorLevel, 0.5);
  assert.ok(Math.abs(judged.changePercentagePoints - 0.3) < 1e-9);
});

test("inputs are never mutated", () => {
  const state = withBaseline(fresh());
  const snapshot = JSON.stringify(state);
  completeWeek(state, 1);
  assert.equal(JSON.stringify(state), snapshot);
});

// --- checker-pass regressions (Derived owner-lens owner lens + adversarial probes) ---

test("checker: baseline after logged training is rejected", () => {
  let state = fresh();
  state = prescribeWeek(state, TRACKER_CONFIG, {
    eventId: eid(),
    weekIndex: 1,
    sessions: [{ sessionId: "s1", exercises: [{ exerciseId: "squat", prescribedSets: 1 }] }],
  }).state;
  state = logSet(state, TRACKER_CONFIG, {
    eventId: eid(),
    sessionId: "s1",
    exerciseId: "squat",
    setNumber: 1,
    reps: 8,
    weight: 40,
    loggedOn: START,
  }).state;
  assert.throws(
    () =>
      recordBaseline(state, TRACKER_CONFIG, {
        eventId: eid(),
        recordedOn: addDaysIso(START, 3),
        values: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10 },
      }),
    /before training starts/,
  );
});

test("checker: firstLoggedOn is the earliest set date under out-of-order logging", () => {
  let state = withBaseline(fresh());
  state = prescribeWeek(state, TRACKER_CONFIG, {
    eventId: eid(),
    weekIndex: 1,
    sessions: [{ sessionId: "s1", exercises: [{ exerciseId: "squat", prescribedSets: 2 }] }],
  }).state;
  state = logSet(state, TRACKER_CONFIG, {
    eventId: eid(), sessionId: "s1", exerciseId: "squat", setNumber: 2,
    reps: 8, weight: 40, loggedOn: addDaysIso(START, 4),
  }).state;
  state = logSet(state, TRACKER_CONFIG, {
    eventId: eid(), sessionId: "s1", exerciseId: "squat", setNumber: 1,
    reps: 8, weight: 40, loggedOn: START,
  }).state;
  assert.equal(evaluateSession(state, TRACKER_CONFIG, "s1").firstLoggedOn, START);
});

test("checker: aggregate change is blank when the prior window is below minimum sample", () => {
  const many = Array.from({ length: 100 }, () => ({ improved: true }));
  const report = buildAggregateProofReport(TRACKER_CONFIG, {
    currentOutcomes: many,
    priorOutcomes: [{ improved: false }],
  });
  assert.equal(report.changePercentagePoints, null);
  assert.equal(report.priorStatus, "single_dot_hypothesis");
});

test("checker: proof report as-of excludes future facts (no negative days-ago)", () => {
  let state = withBaseline(fresh());
  state = prescribeWeek(state, TRACKER_CONFIG, {
    eventId: eid(),
    weekIndex: 1,
    sessions: [{ sessionId: "s1", exercises: [{ exerciseId: "squat", prescribedSets: 1 }] }],
  }).state;
  state = logSet(state, TRACKER_CONFIG, {
    eventId: eid(), sessionId: "s1", exerciseId: "squat", setNumber: 1,
    reps: 8, weight: 40, loggedOn: addDaysIso(START, 4),
  }).state;
  const report = buildProofReport(state, TRACKER_CONFIG, { asOfDateIso: START });
  assert.ok(report.lastLoggedByExercise.every((e) => e.daysAgo >= 0));
  assert.equal(report.lastLoggedByExercise.length, 0);
});

test("checker: out-of-range weekIndex fails clearly at prescription time", () => {
  const state = withBaseline(fresh());
  assert.throws(
    () =>
      prescribeWeek(state, TRACKER_CONFIG, {
        eventId: eid(),
        weekIndex: 10 ** 9,
        sessions: [{ sessionId: "s", exercises: [{ exerciseId: "squat", prescribedSets: 1 }] }],
      }),
    /out of range/,
  );
});

test("checker: derivation flags a retest dated before the work bar completed", () => {
  let state = withBaseline(fresh());
  for (let week = 1; week <= 12; week += 1) state = completeWeek(state, week);
  state = recordRetest(state, TRACKER_CONFIG, {
    eventId: eid(),
    retestId: "early",
    recordedOn: addDaysIso(START, 7),
    values: { "chair-stands": 5, "carry-seconds": 20, "balance-seconds": 10 },
  }).state;
  const derived = deriveGuaranteeTenureInputs(state, TRACKER_CONFIG);
  assert.equal(derived.guarantee.retestTiming, "on_or_before_work_bar_week_end");
  assert.equal(derived.guarantee.workBarWeekEndIso, addDaysIso(START, 83));
});
