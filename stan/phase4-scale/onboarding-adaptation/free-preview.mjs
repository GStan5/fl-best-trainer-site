// Free tier: taste session + locked customization preview.
// Pure logic, preview only.
//
// Decided (2026-11-28): one full taste session per cycle, same for every
// free member, non-accumulating. Recommended, not yet decided (Grim +
// Derived owner-lens, 2026-12-02): add a locked preview that names how the
// program would fit this member's equipment/time/level — named changes
// only, never a trainable session, week, sets/reps, or progression.
// The shape sits behind config (decision queue: free-access-shape).
// Hard invariant in every shape: free never receives the full program.
import { requireValidOnboardingConfig } from "./config.mjs";
import { adaptSession, fitDuration } from "./adaptation.mjs";

// Taste state for one cycle. Opens with the cycle, closes when the next
// cycle's taste opens; an unused taste does not carry over.
export function tasteView(config, cycle) {
  requireValidOnboardingConfig(config);
  if (!cycle?.cycleId || !cycle?.opensIso || !cycle?.closesIso) {
    throw new RangeError("taste needs a cycle with id, opensIso, closesIso");
  }
  return {
    kind: "taste-session",
    cycleId: cycle.cycleId,
    sessionsThisCycle: config.freeAccess.tasteSessionsPerCycle,
    accumulates: config.freeAccess.tasteAccumulates,
    opensIso: cycle.opensIso,
    closesIso: cycle.closesIso,
    // Session content is owed; the taste is one session, not a program.
    sessionContent: null,
    seam: "taste-session-content",
    isFullProgram: false,
  };
}

// Locked customization preview: which movements would change for this
// member's equipment, what the shorter duration would leave out, and
// that level fit would adjust — as named changes. The output schema has
// no sets, reps, loads, or week structure to leak: it cannot be trained
// from, by construction, and a test pins that.
export function lockedPreview(config, template, inputs) {
  requireValidOnboardingConfig(config);
  if (config.freeAccess.shape === "taste-only") {
    return { kind: "locked-preview", shown: false, reason: "free-access-shape", changes: [] };
  }
  const adapted = adaptSession(config, template, inputs);
  const shorter = Math.min(...config.durationsMin);
  const longer = Math.max(...config.durationsMin);
  const shortFit = fitDuration(config, adapted, shorter);
  const changes = adapted.trace[0].changes.map((change) => ({
    type: "equipment",
    slotId: change.slotId,
    wouldChange: change.toMovementId !== null,
    seam: change.toMovementId === null ? "substitution-catalog" : null,
  }));
  if (shortFit.droppedSlotIds.length > 0) {
    changes.push({
      type: "duration",
      shorterMin: shorter,
      longerMin: longer,
      slotsLeftOutAtShorter: shortFit.droppedSlotIds.length,
    });
  }
  changes.push({
    type: "level",
    level: inputs.level,
    wouldAdjust: true,
    seam: config.levelParameters === null ? "level-parameters" : null,
  });
  return {
    kind: "locked-preview",
    shown: true,
    locked: true,
    shapeStatus: config.freeAccess.status, // "open" until Gavin decides
    changes,
    // Explicitly withheld, named so no surface can quietly add them back.
    withheld: ["full-program", "trainable-week", "sets-reps-loads", "progression"],
    isFullProgram: false,
    copyStatus: config.copyStatus,
  };
}

// The one ask at the end of taste/preview, by entitlement state — never
// two equal cards, never a price (prices arrive via the offer resolver
// in its own slice; this module stores none).
export function freeNextStep(entitlement) {
  if (entitlement?.ownsFlagship || entitlement?.membership) {
    return { ask: null, reason: "already-paid" };
  }
  return {
    ask: "paid-fit",
    copyKey: "free-preview.next-step",
    copyStatus: "owed",
    price: null, // seam: resolver-owned, never stored here
  };
}
