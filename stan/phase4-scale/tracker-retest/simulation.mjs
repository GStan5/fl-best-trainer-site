// In-memory simulation adapter wiring the tracker/retest pure logic into
// end-to-end member journeys: baseline -> prescribe -> log sets / weigh in
// -> complete weeks -> retest -> guarantee/tenure inputs + proof report.
//
// Preview-only: no database, network, payment, email, or site imports, and
// nothing in the live site imports this. Prices and eligibility arrive via
// the resolver (a function of memberId, or a plain object) — this adapter
// stores no prices of its own. Every mutating method takes a globally
// unique eventId; replays (mutated payload, or an id reused across
// methods) change nothing, and a thrown call consumes nothing because the
// held state is only replaced after the pure function succeeds.

import { TRACKER_CONFIG, requireValidTrackerConfig } from "./config.mjs";
import { buildAggregateProofReport, buildProofReport } from "./proof-report.mjs";
import { compareRetest, deriveGuaranteeTenureInputs } from "./retest.mjs";
import {
  completeSet,
  createTrackerState,
  evaluateWeek,
  evaluateWeeks,
  logSet,
  prescribeWeek,
  recordBaseline,
  recordRetest,
  recordWeighIn,
} from "./tracker.mjs";

export function createTrackerSimulation(options = {}) {
  const config = requireValidTrackerConfig(options.config || TRACKER_CONFIG);
  const resolver = options.resolver;
  let state = createTrackerState({
    memberId: options.memberId,
    startDateIso: options.startDateIso,
  });

  function apply(result) {
    state = result.state;
    // Receipts carry a copy: mutating a receipt can never reach held state.
    return { ...result, state: JSON.parse(JSON.stringify(state)) };
  }

  function resolverInput() {
    if (resolver === undefined || resolver === null) return undefined;
    return typeof resolver === "function" ? resolver(state.memberId) : resolver;
  }

  const simulation = {
    get state() {
      return JSON.parse(JSON.stringify(state));
    },
    recordBaseline(input) {
      return apply(recordBaseline(state, config, input));
    },
    prescribeWeek(input) {
      return apply(prescribeWeek(state, config, input));
    },
    logSet(input) {
      return apply(logSet(state, config, input));
    },
    completeSet(input) {
      return apply(completeSet(state, config, input));
    },
    recordWeighIn(input) {
      return apply(recordWeighIn(state, config, input));
    },
    recordRetest(input) {
      return apply(recordRetest(state, config, input));
    },
    evaluateWeek(weekIndex) {
      return evaluateWeek(state, config, weekIndex);
    },
    evaluateWeeks(options) {
      return evaluateWeeks(state, config, options);
    },
    compareRetest(options) {
      return compareRetest(state, config, options);
    },
    deriveGuaranteeTenureInputs(options = {}) {
      return deriveGuaranteeTenureInputs(state, config, {
        ...options,
        resolver: options.resolver !== undefined ? options.resolver : resolverInput(),
      });
    },
    proofReport(options) {
      return buildProofReport(state, config, options);
    },
    /**
     * Apply a typed event list (a whole journey). Replaying the same list
     * is a no-op: every event returns duplicate and the derived inputs are
     * unchanged. Unknown event types throw and consume nothing.
     */
    runJourney(events) {
      if (!Array.isArray(events)) {
        throw new TypeError("events must be a list");
      }
      const receipts = [];
      for (const event of events) {
        const { type, ...input } = event || {};
        switch (type) {
          case "baseline":
            receipts.push(simulation.recordBaseline(input));
            break;
          case "prescribe_week":
            receipts.push(simulation.prescribeWeek(input));
            break;
          case "log_set":
            receipts.push(simulation.logSet(input));
            break;
          case "complete_set":
            receipts.push(simulation.completeSet(input));
            break;
          case "weigh_in":
            receipts.push(simulation.recordWeighIn(input));
            break;
          case "retest":
            receipts.push(simulation.recordRetest(input));
            break;
          default:
            throw new RangeError(`unknown journey event type: ${type}`);
        }
      }
      return receipts;
    },
  };
  return simulation;
}

export { buildAggregateProofReport };
