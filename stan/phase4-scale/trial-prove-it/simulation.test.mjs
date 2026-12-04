// End-to-end journey simulation tests. Pure logic only; no DB/live.
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { TRIAL_CONFIG } from "./config.mjs";
import { createTrialSimulation } from "./simulation.mjs";

const CONFIG = {
  ...TRIAL_CONFIG,
  abilityConcernBelow: {
    "chair-stands": 5,
    "carry-seconds": 20,
    "balance-seconds": 30,
  },
};
const RESOLVER = {
  prices: {
    packageMinor: 120000,
    programOnlyMinor: 90000,
    membershipCoreMinor: 9700,
    membershipTopMinor: 19600,
    starterMinor: 3700,
  },
  completerEarnedByTrial: null,
  owned: { flagship: false, membership: false },
};
const START = "2026-12-07";
const SCORES = { "chair-stands": 3, "carry-seconds": 10, "balance-seconds": 8 };

function startedSim() {
  const sim = createTrialSimulation({ config: CONFIG, resolver: RESOLVER });
  sim.offer({
    trialId: "sim-1",
    entryPath: "guide-eager-window",
    eagerWindowOutcome: "closed-no-buy",
  });
  sim.start({ startDateIso: START });
  const assessment = sim.baseline({
    scores: SCORES,
    reportedIssues: ["reported-sore-back"],
  });
  return { sim, assessment };
}

function doSessions(sim, count) {
  for (const session of sim.sessions().slice(0, count)) {
    sim.workoutDone({ sessionId: session.sessionId, dateIso: session.dateIso });
  }
}

describe("journey: early buy before expiry", () => {
  test("baseline card -> proof -> midpoint -> buy Day 14 -> retest proves it", () => {
    const { sim, assessment } = startedSim();
    assert.equal(assessment.bothKindsPresent, true);
    const baselineCard = sim.moment({ trigger: "baseline-result", dateIso: START });
    assert.equal(baselineCard.card.problem.problemKind, "revealed");

    doSessions(sim, 6); // weeks 1-2
    sim.feltCheck({
      week: 1,
      answers: { "chair-stands": "same" },
      dateIso: "2026-12-13",
    });
    sim.feltCheck({
      week: 2,
      answers: { "chair-stands": "easier", "carry-seconds": "same" },
      dateIso: "2026-12-20",
    });
    const midpoint = sim.moment({ trigger: "midpoint", dateIso: "2026-12-20" });
    assert.equal(midpoint.card.proof.kind, "consistency");
    assert.equal(midpoint.card.proof.sessionsDone, 6);

    const panel = sim.panel("2026-12-20").panel;
    assert.equal(panel.trialDay, 14);
    assert.equal(panel.trade.completerClaimMade, false);

    const { conversion, nextSessionBefore, nextSessionAfter } = sim.convert({
      kind: "package",
      dateIso: "2026-12-20",
    });
    assert.equal(conversion.timing, "early");
    assert.deepEqual(nextSessionAfter, nextSessionBefore); // no restart
    assert.equal(sim.panel("2026-12-21").panel, null); // selling stopped
    assert.equal(
      sim.moment({ trigger: "final-week", dateIso: "2026-12-28" }).card,
      null,
    );

    const retest = sim.retest({
      scores: { "chair-stands": 5, "carry-seconds": 10, "balance-seconds": 8 },
      dateIso: "2027-01-17", // Day 42
    });
    assert.equal(retest.comparison.anyImproved, true);
    assert.equal(retest.guarantee.nothingImproved, false);

    const measurement = sim.measurement();
    assert.equal(measurement.counts.converted, 1);
    assert.equal(measurement.conversionTiming.early, 1);
    assert.equal(measurement.rates.anyImprovesRate.rate, 1);
    assert.equal(measurement.rates.anyImprovesRate.judgeable, false);
  });
});

describe("journey: expiry choice screen, then Starter downsell", () => {
  test("final week -> last 3 days -> expiry -> starter; baseline carries", () => {
    const { sim } = startedSim();
    doSessions(sim, 9);
    const finalWeek = sim.moment({ trigger: "final-week", dateIso: "2026-12-28" });
    assert.equal(finalWeek.card.trialDay, 22);
    const lastDays = sim.moment({ trigger: "last-3-days", dateIso: "2027-01-02" });
    assert.equal(lastDays.card.trialDay, 27);

    sim.expire("2027-01-04"); // Day 29
    assert.equal(sim.state().status, "expired");
    const expiryCard = sim.moment({ trigger: "expiry", dateIso: "2027-01-04" });
    assert.equal(expiryCard.card.prominence, "prominent");

    const { screen } = sim.choiceScreen("2027-01-04");
    assert.equal(screen.expired, true);
    assert.ok(!screen.options.some((o) => o.id.includes("147")));

    const { conversion } = sim.convert({ kind: "starter", dateIso: "2027-01-05" });
    assert.equal(conversion.timing, "post-expiry");
    assert.equal(conversion.baselineCarriedOver, true);
  });
});

describe("journey: do nothing, flat retest", () => {
  test("access ends, window closes, flat retest keeps claim tap + open evidence", () => {
    const { sim } = startedSim();
    doSessions(sim, 12);
    sim.expire("2027-01-04");
    const post = sim.moment({ trigger: "post-expiry", dateIso: "2027-01-06" });
    assert.equal(post.card.prominence, "quiet");
    sim.expire("2027-01-12"); // Day 37: recap window closed
    assert.equal(sim.state().status, "closed");
    assert.equal(sim.panel("2027-01-12").panel, null);

    assert.throws(
      () => sim.retest({ scores: SCORES, dateIso: "2027-01-10" }),
      /too early/,
    );
    const retest = sim.retest({ scores: SCORES, dateIso: "2027-01-17" });
    assert.equal(retest.comparison.nothingImproved, true);
    assert.equal(retest.comparison.encouragementRequired, true);
    assert.equal(retest.guarantee.claimTapVisible, true);
    assert.equal(retest.guarantee.completionEvidence, "open-proof-tap-decision");
    assert.equal(retest.guarantee.sessionsMarkedDone, 12);
  });
});

describe("journey guardrails", () => {
  test("dismissal suppresses that value item; one card per day", () => {
    const { sim } = startedSim();
    const first = sim.moment({ trigger: "baseline-result", dateIso: START });
    const dismissedId = first.card.keeps.valueItemId;
    const sameDay = sim.moment({ trigger: "after-workout", dateIso: START });
    assert.equal(sameDay.reason, "one-card-per-completion-point");
    sim.dismiss({ valueItemId: dismissedId, dateIso: START });
    sim.workoutDone({ sessionId: "s1", dateIso: START });
    const next = sim.moment({ trigger: "after-workout", dateIso: "2026-12-09" });
    assert.notEqual(next.card.keeps.valueItemId, dismissedId);
  });
  test("simulation requires a resolver; prices are never invented", () => {
    assert.throws(() => createTrialSimulation({ config: CONFIG }), TypeError);
  });
});

describe("checker-pass regressions", () => {
  test("prominent moments fire once; weekly moments keep their day window", () => {
    const { sim } = startedSim();
    assert.ok(sim.moment({ trigger: "baseline-result", dateIso: START }).card);
    assert.equal(
      sim.moment({ trigger: "baseline-result", dateIso: "2026-12-08" }).reason,
      "prominent-moment-already-shown",
    );
    assert.equal(
      sim.moment({ trigger: "end-of-week", dateIso: "2026-12-09" }).reason,
      "outside-moment-window",
    );
    sim.workoutDone({ sessionId: "s1", dateIso: START });
    sim.feltCheck({
      week: 1,
      answers: { "chair-stands": "easier" },
      dateIso: "2026-12-13",
    });
    const weekly = sim.moment({ trigger: "end-of-week", dateIso: "2026-12-13" });
    assert.equal(weekly.card.proof.kind, "felt");
    assert.equal(weekly.card.proof.measuredImprovementClaimed, false);
  });
  test("choice screen does not exist before the trial starts", () => {
    const sim = createTrialSimulation({ config: CONFIG, resolver: RESOLVER });
    sim.offer({
      trialId: "sim-2",
      entryPath: "guide-eager-window",
      eagerWindowOutcome: "closed-no-buy",
    });
    assert.equal(sim.choiceScreen(START).screen, null);
    assert.equal(sim.panel(START).panel, null);
  });
  test("retest comparison is final; a second submission cannot flip it", () => {
    const { sim } = startedSim();
    const first = sim.retest({ scores: SCORES, dateIso: "2027-01-17" });
    assert.equal(first.comparison.nothingImproved, true);
    assert.throws(
      () =>
        sim.retest({
          scores: { "chair-stands": 9, "carry-seconds": 99, "balance-seconds": 99 },
          dateIso: "2027-01-18",
        }),
      /already recorded/,
    );
    assert.equal(
      sim.events().filter((e) => e.type === "retest_submitted").length,
      1,
    );
  });
});
