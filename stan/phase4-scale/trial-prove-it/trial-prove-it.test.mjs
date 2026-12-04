// Trial prove-it + Keep Your Plan invariant tests. Pure logic only.
// Run: node --test "stan/phase4-scale/trial-prove-it/*.test.mjs"
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import {
  MOMENT_REGISTRY,
  OBJECTION_REGISTRY,
  PROBLEM_REGISTRY,
  TRIAL_CONFIG,
  VALUE_REGISTRY,
  validateTrialConfig,
} from "./config.mjs";
import { assessBaseline, compareRetest } from "./prove-it.mjs";
import {
  accessOn,
  convertTrial,
  createTrial,
  expireTrial,
  proofSummary,
  recordBaseline,
  recordFeltCheck,
  recordProofTap,
  scheduledSessions,
  startTrial,
  trialDayOn,
} from "./trial-state.mjs";
import {
  choiceScreen,
  objectionAnswer,
  quietPanel,
  selectValueMoment,
  valueStack,
} from "./keep-your-plan.mjs";
import { compareVariants, summarizeTrialEvents } from "./measurement.mjs";

// Thresholds are authored content (owed in production config); tests supply
// them explicitly. Prices arrive via the resolver fixture, never the logic.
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
  completerEarnedByTrial: null, // OPEN decision
  owned: { flagship: false, membership: false },
};
const START = "2026-12-07"; // a Monday; Day 1
const SCORES = { "chair-stands": 3, "carry-seconds": 10, "balance-seconds": 8 };

function activeTrial() {
  let state = createTrial(CONFIG, {
    trialId: "t1",
    entryPath: "guide-eager-window",
    eagerWindowOutcome: "closed-no-buy",
  });
  state = startTrial(state, CONFIG, {
    eventId: "e-start",
    startDateIso: START,
    screeningAcknowledged: true,
  }).state;
  state = recordBaseline(state, CONFIG, {
    eventId: "e-base",
    scores: SCORES,
    reportedIssues: ["reported-sore-back"],
    problemRegistry: PROBLEM_REGISTRY,
  }).state;
  return state;
}

describe("config", () => {
  test("decided shape validates; production thresholds stay owed (null)", () => {
    assert.deepEqual(validateTrialConfig(TRIAL_CONFIG), []);
    assert.equal(TRIAL_CONFIG.abilityConcernBelow["chair-stands"], null);
  });
  test("retest inside the trial is rejected", () => {
    const errors = validateTrialConfig({ ...TRIAL_CONFIG, retestDay: 28 });
    assert.ok(errors.some((e) => e.includes("retestDay")));
  });
});

describe("prove-it baseline", () => {
  test("both problem kinds surface, worst revealed first, copy flagged owed", () => {
    const a = assessBaseline(CONFIG, {
      scores: SCORES,
      reportedIssues: ["reported-sore-back"],
      problemRegistry: PROBLEM_REGISTRY,
    });
    assert.equal(a.bothKindsPresent, true);
    // balance 8/30 is the worst shortfall, then carry 10/20, then chair 3/5.
    assert.deepEqual(
      a.problems.map((p) => p.problemId),
      [
        "baseline-balance",
        "baseline-carry",
        "baseline-chair-stands",
        "reported-sore-back",
      ],
    );
    assert.ok(a.problems.every((p) => p.explainCopyKey && p.fixCopyKey));
    assert.equal(a.copyOwedProblemIds.length, 4);
  });
  test("owed thresholds assert no revealed problem instead of inventing one", () => {
    const a = assessBaseline(TRIAL_CONFIG, {
      scores: SCORES,
      reportedIssues: [],
      problemRegistry: PROBLEM_REGISTRY,
    });
    assert.equal(a.problems.length, 0);
    assert.equal(a.unknownBandAbilityIds.length, 3);
  });
  test("unmapped reported issue is flagged, not dropped or fabricated", () => {
    const a = assessBaseline(CONFIG, {
      scores: { "chair-stands": 9, "carry-seconds": 40, "balance-seconds": 45 },
      reportedIssues: ["reported-mystery"],
      problemRegistry: PROBLEM_REGISTRY,
    });
    assert.equal(a.problems.length, 1);
    assert.equal(a.problems[0].explainCopyKey, null);
    assert.equal(a.problems[0].copyReady, false);
  });
  test("bad scores are rejected", () => {
    assert.throws(
      () =>
        assessBaseline(CONFIG, {
          scores: { "chair-stands": -1, "carry-seconds": 1, "balance-seconds": 1 },
          problemRegistry: PROBLEM_REGISTRY,
        }),
      RangeError,
    );
  });
});

describe("prove-it retest", () => {
  test("any one ability improving is progress", () => {
    const c = compareRetest(CONFIG, SCORES, { ...SCORES, "carry-seconds": 11 });
    assert.equal(c.anyImproved, true);
    assert.equal(c.nothingImproved, false);
    assert.equal(c.encouragementRequired, false);
  });
  test("nothing improved requires encouragement and keeps the claim tap", () => {
    const c = compareRetest(CONFIG, SCORES, {
      "chair-stands": 3,
      "carry-seconds": 9,
      "balance-seconds": 8,
    });
    assert.equal(c.nothingImproved, true);
    assert.equal(c.encouragementRequired, true);
    assert.equal(c.claimTapVisible, true);
    assert.equal(c.aggregateProofDisplayAllowed, false);
  });
});

describe("trial state machine", () => {
  test("guide path requires the eager window closed without a buy", () => {
    assert.throws(
      () =>
        createTrial(CONFIG, {
          trialId: "t",
          entryPath: "guide-eager-window",
          eagerWindowOutcome: "bought",
        }),
      RangeError,
    );
    const direct = createTrial(CONFIG, { trialId: "t", entryPath: "direct" });
    assert.equal(direct.entryPathDecisionOpen, true);
  });
  test("12 sessions over 4 weeks; expiry Day 29; retest Day 42 anchored", () => {
    const state = activeTrial();
    const sessions = scheduledSessions(CONFIG, state);
    assert.equal(sessions.length, 12);
    assert.equal(sessions[0].dateIso, START);
    assert.equal(state.expiryDateIso, "2027-01-04");
    assert.equal(state.retestDateIso, "2027-01-17");
    assert.equal(trialDayOn(state, state.retestDateIso), 42);
    assert.equal(accessOn(state, CONFIG, "2027-01-03").hasAccess, true); // Day 28
    assert.equal(accessOn(state, CONFIG, "2027-01-04").hasAccess, false); // Day 29
  });
  test("screening step is required before starting", () => {
    const state = createTrial(CONFIG, {
      trialId: "t",
      entryPath: "guide-eager-window",
      eagerWindowOutcome: "closed-no-buy",
    });
    assert.throws(
      () =>
        startTrial(state, CONFIG, {
          eventId: "e",
          startDateIso: START,
          screeningAcknowledged: false,
        }),
      RangeError,
    );
  });
  test("proof taps: idempotent per session, no future sessions, no tracker fields", () => {
    let state = activeTrial();
    const first = recordProofTap(state, CONFIG, {
      eventId: "p1",
      sessionId: "s1",
      dateIso: START,
    });
    state = first.state;
    const again = recordProofTap(state, CONFIG, {
      eventId: "p2",
      sessionId: "s1",
      dateIso: START,
    });
    assert.equal(again.alreadyRecorded, true);
    assert.equal(again.state.proofEvents.length, 1);
    const replay = recordProofTap(state, CONFIG, {
      eventId: "p1",
      sessionId: "s2",
      dateIso: START,
    });
    assert.equal(replay.duplicate, true);
    assert.equal(replay.state.proofEvents.length, 1);
    assert.throws(
      () =>
        recordProofTap(state, CONFIG, {
          eventId: "p3",
          sessionId: "s12",
          dateIso: START,
        }),
      RangeError,
    );
    assert.throws(
      () =>
        recordProofTap(state, CONFIG, {
          eventId: "p4",
          sessionId: "s1",
          dateIso: START,
          reps: 10,
        }),
      /not the membership tracker/,
    );
    const summary = proofSummary(state, CONFIG, START);
    assert.equal(summary.completeWeeksCredited, false);
    assert.equal(summary.trackerEquivalent, false);
  });
  test("felt check: one per week, plain choices only", () => {
    let state = activeTrial();
    state = recordFeltCheck(state, CONFIG, {
      eventId: "f1",
      week: 1,
      answers: { "chair-stands": "easier" },
      dateIso: "2026-12-13",
    }).state;
    const dup = recordFeltCheck(state, CONFIG, {
      eventId: "f2",
      week: 1,
      answers: { "chair-stands": "harder" },
      dateIso: "2026-12-13",
    });
    assert.equal(dup.alreadyRecorded, true);
    assert.equal(dup.state.feltChecks[0].answers["chair-stands"], "easier");
    assert.throws(
      () =>
        recordFeltCheck(state, CONFIG, {
          eventId: "f3",
          week: 2,
          answers: { "chair-stands": "much-better" },
          dateIso: "2026-12-20",
        }),
      RangeError,
    );
  });
  test("early conversion preserves baseline, proof, retest; selling stops", () => {
    let state = activeTrial();
    state = recordProofTap(state, CONFIG, {
      eventId: "p1",
      sessionId: "s1",
      dateIso: START,
    }).state;
    const { state: converted, conversion } = convertTrial(state, CONFIG, {
      eventId: "c1",
      kind: "package",
      dateIso: "2026-12-20", // Day 14
    });
    assert.equal(conversion.timing, "early");
    assert.equal(conversion.baselineCarriedOver, true);
    assert.equal(converted.retestDateIso, state.retestDateIso);
    assert.equal(converted.proofEvents.length, 1);
    assert.equal(accessOn(converted, CONFIG, "2027-02-01").hasAccess, true);
    assert.equal(
      quietPanel(CONFIG, converted, RESOLVER, "2026-12-21").panel,
      null,
    );
    assert.throws(
      () =>
        convertTrial(converted, CONFIG, {
          eventId: "c2",
          kind: "membership",
          dateIso: "2026-12-21",
        }),
      RangeError,
    );
  });
  test("expiry then post-expiry window then closed", () => {
    let state = activeTrial();
    state = expireTrial(state, CONFIG, {
      eventId: "x1",
      dateIso: "2027-01-04",
    }).state;
    assert.equal(state.status, "expired");
    const { conversion } = convertTrial(state, CONFIG, {
      eventId: "c1",
      kind: "starter",
      dateIso: "2027-01-06",
    });
    assert.equal(conversion.timing, "post-expiry");
    let closed = expireTrial(activeTrial(), CONFIG, {
      eventId: "x2",
      dateIso: "2027-01-20",
    }).state;
    assert.equal(closed.status, "closed");
    assert.throws(
      () =>
        convertTrial(closed, CONFIG, {
          eventId: "c9",
          kind: "package",
          dateIso: "2027-01-20",
        }),
      RangeError,
    );
  });
});

describe("Keep Your Plan", () => {
  test("quiet panel from Day 1; open completer rule makes no completer claim", () => {
    const { panel } = quietPanel(CONFIG, activeTrial(), RESOLVER, START);
    assert.equal(panel.trialDay, 1);
    assert.equal(panel.daysLeft, 28);
    assert.equal(panel.trade.kind, "completer-rule-open");
    assert.equal(panel.trade.completerClaimMade, false);
    assert.ok(!("completerPackageMinor" in panel.trade));
    assert.deepEqual(panel.ctas, [
      "see-what-you-keep",
      "buy-flagship",
      "join-membership",
    ]);
  });
  test("completer branches follow the resolver under either decision", () => {
    const state = activeTrial();
    const no = quietPanel(
      CONFIG,
      state,
      { ...RESOLVER, completerEarnedByTrial: false },
      START,
    ).panel;
    assert.equal(no.trade.kind, "list-at-conversion-starter-earns-completer");
    const yes = quietPanel(
      CONFIG,
      state,
      {
        ...RESOLVER,
        completerEarnedByTrial: true,
        prices: {
          ...RESOLVER.prices,
          completerPackageMinor: 76300,
          completerProgramOnlyMinor: 46300,
        },
      },
      START,
    ).panel;
    assert.equal(yes.trade.kind, "completer-earned-on-trial-finish");
    assert.equal(yes.trade.completerPackageMinor, 76300);
  });
  test("owned flagship suppresses the pitch; owned membership drops its CTA", () => {
    const state = activeTrial();
    assert.equal(
      quietPanel(
        CONFIG,
        state,
        { ...RESOLVER, owned: { flagship: true, membership: false } },
        START,
      ).suppressedReason,
      "already-owns-flagship",
    );
    const panel = quietPanel(
      CONFIG,
      state,
      { ...RESOLVER, owned: { flagship: false, membership: true } },
      START,
    ).panel;
    assert.ok(!panel.ctas.includes("join-membership"));
  });
  test("value stack gates open/owed items and never totals invented values", () => {
    const stack = valueStack(CONFIG, VALUE_REGISTRY, RESOLVER, "package");
    const displayedIds = stack.displayed.map((i) => i.id);
    assert.ok(displayedIds.includes("own-flagship-forever"));
    for (const gatedId of [
      "founder-rate",
      "free-147-plan-branch",
      "video-review-credits",
      "free-side-plan",
      "level-adaptation",
      "aggregate-improve-rate",
    ]) {
      assert.ok(!displayedIds.includes(gatedId), gatedId);
      assert.ok(stack.gated.some((g) => g.id === gatedId && g.gateReason));
    }
    assert.equal(stack.totalMinor, null);
    assert.equal(stack.totalIncomplete, true);
  });
  test("one card per completion point; never during a workout; honest proof", () => {
    const state = activeTrial();
    const input = {
      trigger: "baseline-result",
      dateIso: START,
      momentRegistry: MOMENT_REGISTRY,
      valueRegistry: VALUE_REGISTRY,
      resolver: RESOLVER,
    };
    const { card } = selectValueMoment(CONFIG, state, input);
    assert.equal(card.prominence, "prominent");
    assert.equal(card.problem.problemId, "baseline-balance");
    assert.equal(card.proof.kind, "future-appointment");
    assert.equal(card.proof.measuredImprovementClaimed, false);
    const during = selectValueMoment(CONFIG, state, {
      ...input,
      trigger: "workout-in-progress",
    });
    assert.equal(during.card, null);
    const wrongWindow = selectValueMoment(CONFIG, state, {
      ...input,
      trigger: "midpoint",
    });
    assert.equal(wrongWindow.reason, "outside-moment-window");
  });
  test("choice screen: no $147 block option, guarantee conditions, open evidence", () => {
    const { screen } = choiceScreen(CONFIG, activeTrial(), RESOLVER, "2027-01-04");
    assert.deepEqual(
      screen.options.map((o) => o.id),
      ["package", "program-only", "membership", "starter", "do-nothing"],
    );
    assert.equal(screen.noRestart, true);
    assert.equal(screen.baselineCarriedOver, true);
    assert.equal(screen.guarantee.conditions.proofTapsCountAsEvidence, "open");
    assert.equal(screen.guarantee.conditions.remedy, "credit-toward-membership");
  });
  test("objection depending on an open rule is gated", () => {
    const gated = objectionAnswer(OBJECTION_REGISTRY, "founder-rate", [
      "founder-eligibility",
    ]);
    assert.equal(gated.answer, null);
    const ok = objectionAnswer(OBJECTION_REGISTRY, "price", [
      "founder-eligibility",
    ]);
    assert.equal(ok.answer.contactAsk, null);
  });
});

describe("measurement", () => {
  test("zero denominators are blank, small samples are single-dot hypotheses", () => {
    const empty = summarizeTrialEvents(CONFIG, []);
    assert.equal(empty.rates.trialToConversion.rate, null);
    assert.equal(empty.rates.trialToConversion.status, "blank");
    const small = summarizeTrialEvents(CONFIG, [
      { type: "trial_started" },
      { type: "converted", timing: "early" },
    ]);
    assert.equal(small.rates.trialToConversion.rate, 1);
    assert.equal(small.rates.trialToConversion.judgeable, false);
    assert.equal(small.conversionTiming.early, 1);
  });
  test("no variant winner below minimum sample; harm blocks a win", () => {
    const small = compareVariants(
      CONFIG,
      { exposed: 10, converted: 1 },
      { exposed: 10, converted: 5 },
    );
    assert.equal(small.winner, null);
    assert.equal(small.causalClaimAllowed, false);
    const harm = compareVariants(
      CONFIG,
      { exposed: 200, converted: 20, dismissalRate: 0.1 },
      { exposed: 200, converted: 40, dismissalRate: 0.3, holdoutDesign: true },
    );
    assert.equal(harm.winner, null);
    assert.equal(harm.harmSignalsWorse, true);
  });
});
