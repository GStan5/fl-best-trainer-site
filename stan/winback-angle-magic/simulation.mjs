// In-memory adapter wiring winback + angle registry + naming
// registry into typed journeys, plus pure view-models.
//
// Whole-journey replay is a no-op (every event carries an eventId;
// mutated/cross-method replays are no-ops too). Receipts are
// copies — callers cannot mutate held state through them.
//
// View-models only: no frontend screens are built in this slice,
// so visual capture evidence at phone/tablet/desktop/wide sizes
// is still owed before any screen ships. A view-model carries
// exactly one primary action (a link) and no invented copy.

import { WINBACK_ANGLE_CONFIG } from "./config.mjs";
import { createAngleRegistry } from "./angle-registry.mjs";
import { createNamingRegistry } from "./naming-registry.mjs";
import { requireId, requireObject } from "./validation.mjs";
import { createWinbackLedger } from "./winback.mjs";

export function createWinbackAngleSimulation(config = WINBACK_ANGLE_CONFIG) {
  const winback = createWinbackLedger(config);
  const angles = createAngleRegistry(config);
  const naming = createNamingRegistry(config);

  const handlers = {
    reason_tap: (e) => winback.recordReasonTap(e),
    outcome: (e) => winback.recordOutcome(e),
    touch: (e) => winback.recordTouch(e),
    register_angle: (e) => angles.registerAngle(e),
    register_variant: (e) => angles.registerVariant(e),
    register_name_candidate: (e) => naming.registerCandidate(e),
    open_name_test: (e) => naming.openTest(e),
    judge_name_test: (e) => naming.judgeTest(e),
  };

  function runJourney(events) {
    if (!Array.isArray(events)) throw new TypeError("events must be a list");
    const receipts = [];
    for (const event of events) {
      requireObject(event, "event");
      const type = requireId(event.type, "event.type");
      const handler = handlers[type];
      if (!handler) throw new TypeError(`unknown event type: ${type}`);
      receipts.push(handler(event));
    }
    return receipts;
  }

  // One primary ask, matched to the tapped reason. Copy stays a
  // null ref while customer copy is gated — the screen that one
  // day renders this owes its words and its visual captures.
  function winbackViewModel(input) {
    const resolved = winback.resolveNextStep(input);
    const eligibility = winback.touchEligibility(input);
    return {
      surface: "winback_next_step",
      status: resolved.status,
      segment: resolved.segment ?? null,
      primaryAction: resolved.primaryAction ?? null,
      quietLinks: [],
      salesPitch: resolved.salesPitch === true,
      safetySeam: resolved.safetySeam === true,
      touchEligible: eligibility.eligible,
      touchReason: eligibility.reason,
      copyStatus: resolved.copyStatus,
      simulationOnly: true,
      visualEvidence: "owed_no_screen_built",
    };
  }

  function registryViewModel() {
    const angleReport = angles.report();
    const namingReport = naming.report();
    return {
      surface: "angle_naming_registry",
      selectableAngles: angleReport.selectable,
      pendingApprovalAngles: angleReport.pendingApproval,
      launchAngles: angleReport.launchAngles,
      launchCopyStatus: angleReport.launchCopyStatus,
      nameCandidates: namingReport.candidates.length,
      launchNamesStatus: namingReport.launchNamesStatus,
      simulationOnly: true,
      visualEvidence: "owed_no_screen_built",
    };
  }

  return {
    runJourney,
    winbackViewModel,
    registryViewModel,
    resolveNextStep: winback.resolveNextStep,
    touchEligibility: winback.touchEligibility,
    snapshotPerson: winback.snapshotPerson,
    winbackReport: winback.report,
    getAngle: angles.getAngle,
    listSelectableAngles: angles.listSelectableAngles,
    tagSource: angles.tagSource,
    angleScoreboard: angles.scoreboard,
    angleReport: angles.report,
    namingReport: naming.report,
  };
}
