// Preview view-models shaped only from template/engine receipts.
// Real config renders gated seams; synthetic fixture screens are
// labelled and use fixture ids only — no invented exercises, cues,
// copy, or prices anywhere. Every screen snapshots its config ONCE
// at entry and passes that frozen snapshot to every subcall, so a
// mutating configKind/programs getter on the caller's config cannot
// mix snapshots into a contradictory screen (e.g. synthetic-fixture
// trainable content labelled as the real template).
import { TEMPLATE_CONFIG } from "./config.mjs";
import {
  accessView, adaptSession, baselineRetestSeam, fitDuration,
  frozenConfigSnapshot, instantiateWeek, isSyntheticConfig, lastTimeView,
  templateCompleteness,
} from "./templates.mjs";
import { createProgramEngine } from "./engine.mjs";
import { fixtureConfig, fullLogEvent } from "./fixture.mjs";

export const PALETTE = Object.freeze({
  navy: "#0A1A3F", ink: "#0A1A3F", muted: "#33415C", bg: "#F5F7FA",
  card: "#FFFFFF", line: "#C9D4E6", amber: "#F59E0B",
  seamBg: "#FFF4E0", seamInk: "#7A4A00",
});

const blank = (v) => (v === null || v === undefined ? "blank (gated)" : String(v));
const EXAMPLE_START = "2027-01-04"; // a Monday; example dates only

export function flagshipWeekScreen(config = TEMPLATE_CONFIG) {
  const snapshot = frozenConfigSnapshot(config);
  const week = instantiateWeek(snapshot, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: EXAMPLE_START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const completeness = templateCompleteness(snapshot, "flagship");
  const synthetic = isSyntheticConfig(snapshot);
  return {
    id: "flagship-week", synthetic,
    title: synthetic
      ? "Flagship week — synthetic fixture wiring"
      : "Flagship week — real template state",
    badge: completeness.trainable ? "trainable" : "not trainable / not sellable",
    lines: [
      ["Shape", "Lifelong push / pull / legs, 3 sessions a week"],
      ["Example day offsets", "0 / 2 / 4 from a Monday week start = Mon / Wed / Fri (any 3 offsets allowed)"],
      ["Spacing", `Recommendation met: ${week.schedule.recommendationMet}; spacing is a recommendation, never a rule`],
      ["Rest pattern", week.schedule.gaps.map((g) => `after ${g.afterKind}: ${g.restDays} rest day(s)`).join("; ")],
      ["Duration", "30 / 60 toggle; opening duration blank (gated)"],
      ["First block", `Weeks 1-4 marked; trial relationship ${week.trialRelationship.status}`],
      ["Content", completeness.contentComplete
        ? (synthetic ? "Synthetic fixture ids fill every seam" : "Content seams complete")
        : "Seam: exercise content, cues, demos owed"],
      ["Price", blank(completeness.price.priceMinor)],
    ],
    listTitle: "Sessions this week (example dates)",
    list: week.sessions.map((s) =>
      `${s.dateIso} — ${s.kind} — slots: ${s.slots.map((x) => x.slotId).join(", ")}`),
  };
}

export function workoutSessionScreen() {
  const config = frozenConfigSnapshot(fixtureConfig());
  const week = instantiateWeek(config, {
    programId: "flagship", weekIndex: 2, weekStartDateIso: EXAMPLE_START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const session = week.sessions[0];
  const adapted = adaptSession(config, session, {
    equipment: ["none"], level: "starting", feedback: "about-right",
  });
  const fit30 = fitDuration(config, session, 30);
  const fit60 = fitDuration(config, session, 60);
  const last = lastTimeView([{
    slotId: session.slots[0].slotId, dateIso: "2026-12-31",
    sets: [{ weight: 10, unit: "lb", reps: 8 }, { weight: 10, unit: "lb", reps: 7 }],
  }], session.slots[0].slotId, EXAMPLE_START);
  const synthetic = isSyntheticConfig(config);
  return {
    id: "workout-session", synthetic,
    title: synthetic
      ? "Workout session — synthetic fixture wiring"
      : "Workout session — real template state",
    badge: "fixture ids only",
    lines: [
      ["Session", `${session.kind} (${session.sessionId})`],
      ["30 minute fit", `${fit30.slots.length} slots, est. ${fit30.estimatedMinutes} min; dropped: ${fit30.droppedSlotIds.join(", ") || "none"}`],
      ["60 minute fit", `${fit60.slots.length} slots, est. ${fit60.estimatedMinutes} min; dropped: ${fit60.droppedSlotIds.join(", ") || "none"}`],
      ["Adaptation order", adapted.trace.map((t) => t.stage).join(" > ")],
      ["Adaptation seams", adapted.seams.join(", ") || "none"],
      ["Last time (proposed G88)", last.hasHistory
        ? `${last.daysAgo} days ago; sets: ${last.sets.map((s) => `${s.weight} ${s.unit} x ${s.reps}`).join(", ")}`
        : "blank (seam)"],
    ],
    listTitle: "Slots (fixture content ids, not exercises)",
    list: session.slots.map((s) =>
      `${s.slotId} — ${s.contentId} — ${s.priority}, ${s.sets} sets, reps seam id ${s.reps}`),
  };
}

export function starterProgressScreen() {
  const config = frozenConfigSnapshot(fixtureConfig());
  const engine = createProgramEngine(config, {
    programId: "starter", memberId: "fixture-member",
    startDateIso: EXAMPLE_START, dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const prescription = engine.trackerPrescription();
  const sessionsById = new Map(engine.prescribedSessions().map((s) => [s.sessionId, s]));
  // 17 full + 1 partial: not complete. Then the 18th full completes.
  prescription.slice(0, 17).forEach((p, i) => {
    engine.logSession(fullLogEvent(sessionsById.get(p.sessionId), `fixture-log-${i + 1}`));
  });
  const last = sessionsById.get(prescription[17].sessionId);
  engine.logSession({
    eventId: "fixture-log-partial", type: "session_log",
    sessionId: last.sessionId, dateIso: last.dateIso,
    sets: [{ slotId: last.slots[0].slotId, setIndex: 1, reps: 8, weight: null }],
  });
  const at17 = engine.evaluate(last.dateIso);
  engine.logSession(fullLogEvent(last, "fixture-log-18"));
  const at18 = engine.evaluate(last.dateIso);
  const synthetic = isSyntheticConfig(config);
  return {
    id: "starter-progress", synthetic,
    title: synthetic
      ? "Starter progress / completion — synthetic fixture"
      : "Starter progress / completion — real template state",
    badge: "fixture wiring proof",
    lines: [
      ["Shape", "6 weeks, 18 sessions, 3 a week, 30 minutes"],
      ["At 17 full + 1 partial", `completed: ${at17.completion.completed} (partial never counts)`],
      ["At 18 full", `completed: ${at18.completion.completed} on ${blank(at18.completion.completedOn)}`],
      ["Completer eligibility", blank(at18.completion.completer.eligible)],
      ["Completer price", blank(at18.completion.completer.priceMinor)],
      ["Completer status", at18.completion.completer.status],
      ["Placement", "Quiet beginner / refusal metadata only; shape open"],
    ],
    listTitle: "Completion rule",
    list: [
      "Completion is the 18th full session logged",
      "A partial session never completes the program",
      "The completion receipt grants no price or eligibility",
    ],
  };
}

export function gatedContentScreen(config = TEMPLATE_CONFIG) {
  const snapshot = frozenConfigSnapshot(config);
  const flagship = templateCompleteness(snapshot, "flagship");
  const starter = templateCompleteness(snapshot, "starter");
  const measurement = baselineRetestSeam(snapshot, "flagship", EXAMPLE_START);
  const access = accessView(snapshot, "flagship", { ownership: null, membership: null, trial: null });
  const byField = {};
  for (const seam of flagship.missingSeams) byField[seam.field] = (byField[seam.field] ?? 0) + 1;
  const synthetic = isSyntheticConfig(snapshot);
  return {
    id: "gated-content", synthetic,
    title: synthetic
      ? "Gated content state — synthetic fixture"
      : "Gated content state — real config",
    badge: "fail-closed",
    lines: [
      ["Flagship trainable", String(flagship.trainable)],
      ["Flagship sellable", String(flagship.sellable)],
      ["Starter trainable", String(starter.trainable)],
      ["Starter sellable", String(starter.sellable)],
      ["Flagship sellable blockers", flagship.sellableBlockers.join(", ")],
      ["Starter sellable blockers", starter.sellableBlockers.join(", ")],
      ["Missing seams (Flagship)", String(flagship.missingSeams.length)],
      ["Missing seams (Starter)", String(starter.missingSeams.length)],
      ["Baseline", `Day ${measurement.baseline.day} (${measurement.baseline.dateIso}, example)`],
      ["Retest", `Day ${measurement.retest.day} (${measurement.retest.dateIso}, example)`],
      ["Protocol", blank(measurement.protocolId)],
      ["Access basis", blank(access.basis)],
      ["Access bases", access.bases.join(" / ")],
    ],
    listTitle: "Open seams by field (Flagship)",
    list: Object.entries(byField).map(([field, count]) => `${field}: ${count} slot seam(s) owed`),
  };
}

export function screens() {
  // One snapshot of the operating template feeds both config-taking
  // screens, so the aggregate can never mix two config states.
  const snapshot = frozenConfigSnapshot(TEMPLATE_CONFIG);
  return [
    flagshipWeekScreen(snapshot), workoutSessionScreen(),
    starterProgressScreen(), gatedContentScreen(snapshot),
  ];
}
