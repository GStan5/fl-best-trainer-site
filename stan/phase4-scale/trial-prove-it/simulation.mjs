// End-to-end trial journey simulation: an in-memory adapter wiring the
// pure modules into the designed journey — guide/eager-window sequence,
// trial start, baseline prove-it, proof taps + felt checks, Keep Your Plan
// moments, early/expiry/post-expiry conversion or do-nothing, Day 42
// retest. No database, network, payment, email, or site imports; nothing
// in the live site imports this. Prices arrive via the resolver; copy is
// keys only. It proves state/sequence/gating arithmetic, not that a real
// workout, payment, or retest happened.

import {
  MOMENT_REGISTRY,
  OBJECTION_REGISTRY,
  PROBLEM_REGISTRY,
  TRIAL_CONFIG,
  VALUE_REGISTRY,
  requireValidTrialConfig,
} from "./config.mjs";
import {
  choiceScreen,
  objectionAnswer,
  quietPanel,
  selectValueMoment,
  valueStack,
} from "./keep-your-plan.mjs";
import { summarizeTrialEvents } from "./measurement.mjs";
import { compareRetest } from "./prove-it.mjs";
import {
  convertTrial,
  createTrial,
  dismissValueItem,
  expireTrial,
  nextSession,
  proofSummary,
  recordBaseline,
  recordFeltCheck,
  recordMomentEvent,
  recordProofTap,
  scheduledSessions,
  startTrial,
  trialDayOn,
} from "./trial-state.mjs";

export function createTrialSimulation(options = {}) {
  const config = requireValidTrialConfig(options.config ?? TRIAL_CONFIG);
  const problemRegistry = options.problemRegistry ?? PROBLEM_REGISTRY;
  const valueRegistry = options.valueRegistry ?? VALUE_REGISTRY;
  const momentRegistry = options.momentRegistry ?? MOMENT_REGISTRY;
  const objectionRegistry = options.objectionRegistry ?? OBJECTION_REGISTRY;
  const resolver = options.resolver;
  if (!resolver) {
    throw new TypeError(
      "simulation requires a resolver (offer grid owns prices and eligibility)",
    );
  }

  let state = null;
  let retestRecorded = false;
  const events = [];
  let eventSeq = 0;
  const nextEventId = () => `sim-evt-${(eventSeq += 1)}`;
  const requireState = () => {
    if (!state) throw new RangeError("trial not offered yet");
    return state;
  };

  return {
    offer(input) {
      state = createTrial(config, input);
      events.push({ type: "trial_offered", entryPath: state.entryPath });
      return structuredClone(state);
    },
    start({ startDateIso, screeningAcknowledged = true }) {
      const result = startTrial(requireState(), config, {
        eventId: nextEventId(),
        startDateIso,
        screeningAcknowledged,
      });
      state = result.state;
      events.push({ type: "trial_started" });
      return structuredClone(state);
    },
    baseline({ scores, reportedIssues = [] }) {
      const result = recordBaseline(requireState(), config, {
        eventId: nextEventId(),
        scores,
        reportedIssues,
        problemRegistry,
      });
      state = result.state;
      events.push({ type: "baseline_completed" });
      return result.assessment;
    },
    sessions() {
      return scheduledSessions(config, requireState());
    },
    workoutDone({ sessionId, dateIso }) {
      const result = recordProofTap(requireState(), config, {
        eventId: nextEventId(),
        sessionId,
        dateIso,
      });
      state = result.state;
      if (!result.alreadyRecorded) events.push({ type: "proof_tap" });
      return result;
    },
    feltCheck({ week, answers, dateIso }) {
      const result = recordFeltCheck(requireState(), config, {
        eventId: nextEventId(),
        week,
        answers,
        dateIso,
      });
      state = result.state;
      if (!result.alreadyRecorded) events.push({ type: "felt_check" });
      return result;
    },
    panel(dateIso) {
      return quietPanel(config, requireState(), resolver, dateIso);
    },
    moment({ trigger, dateIso, choice }) {
      const result = selectValueMoment(config, requireState(), {
        trigger,
        dateIso,
        momentRegistry,
        valueRegistry,
        resolver,
        choice,
      });
      if (result.card) {
        const recorded = recordMomentEvent(state, config, {
          eventId: nextEventId(),
          momentId: result.card.momentId,
          valueItemId: result.card.keeps.valueItemId,
          problemId: result.card.problem?.problemId ?? null,
          dateIso,
          action: "view",
        });
        state = recorded.state;
        events.push({
          type: "value_moment_viewed",
          momentId: result.card.momentId,
          trialDay: result.card.trialDay,
        });
      }
      return result;
    },
    dismiss({ valueItemId, dateIso }) {
      const result = dismissValueItem(requireState(), config, {
        eventId: nextEventId(),
        valueItemId,
        dateIso,
      });
      state = result.state;
      events.push({ type: "value_moment_dismissed", valueItemId });
      return result;
    },
    stack(choice) {
      return valueStack(config, valueRegistry, resolver, choice);
    },
    choiceScreen(dateIso) {
      return choiceScreen(config, requireState(), resolver, dateIso);
    },
    objection(objectionId, openRules) {
      return objectionAnswer(objectionRegistry, objectionId, openRules);
    },
    convert({ kind, dateIso }) {
      const before = nextSession(config, requireState(), dateIso);
      const result = convertTrial(state, config, {
        eventId: nextEventId(),
        kind,
        dateIso,
      });
      state = result.state;
      events.push({
        type: "converted",
        kind,
        timing: result.conversion.timing,
        trialDay: result.conversion.trialDay,
      });
      return {
        conversion: result.conversion,
        // No restart: the next scheduled session is the same before/after.
        nextSessionBefore: before,
        nextSessionAfter: nextSession(config, state, dateIso),
      };
    },
    expire(dateIso) {
      const result = expireTrial(requireState(), config, {
        eventId: nextEventId(),
        dateIso,
      });
      state = result.state;
      return result;
    },
    retest({ scores, dateIso }) {
      const current = requireState();
      if (!current.baseline) throw new RangeError("no baseline to retest against");
      const day = trialDayOn(current, dateIso);
      if (day < config.retestDay) {
        throw new RangeError(
          `retest is Day ${config.retestDay}; Day ${day} is too early to prove it`,
        );
      }
      if (retestRecorded) {
        // The Day 42 comparison is final; a second submission cannot flip
        // a nothing-improved outcome or double-count in measurement.
        throw new RangeError("retest already recorded; the comparison is final");
      }
      const comparison = compareRetest(config, current.baseline.scores, scores);
      retestRecorded = true;
      events.push({
        type: "retest_submitted",
        anyImproved: comparison.anyImproved,
        trialDay: day,
      });
      return {
        comparison,
        trialDay: day,
        // Guarantee payment itself belongs to the money spine. Whether
        // proof taps count as finish-the-block evidence is an open
        // decision, so eligibility is reported open, never asserted.
        guarantee: {
          nothingImproved: comparison.nothingImproved,
          claimTapVisible: comparison.claimTapVisible,
          completionEvidence: "open-proof-tap-decision",
          sessionsMarkedDone: current.proofEvents.length,
          sessionsTotal: scheduledSessions(config, current).length,
        },
      };
    },
    proof(dateIso) {
      return proofSummary(requireState(), config, dateIso);
    },
    state() {
      return structuredClone(requireState());
    },
    events() {
      return structuredClone(events);
    },
    measurement() {
      return summarizeTrialEvents(config, events);
    },
  };
}
