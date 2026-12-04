// Logic tests. Pure logic only; no DB/live. Fixture movement ids are
// placeholders for owed exercise content, not authored exercises.
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import {
  ONBOARDING_CONFIG,
  DECISION_QUEUE,
  validateOnboardingConfig,
} from "./config.mjs";
import {
  evaluateScreening,
  evaluateSchedule,
  createOnboarding,
} from "./onboarding.mjs";
import { adaptSession, fitDuration, lastTimeView } from "./adaptation.mjs";
import { tasteView, lockedPreview, freeNextStep } from "./free-preview.mjs";
import { createOnboardingSimulation } from "./simulation.mjs";

const TEMPLATE = {
  sessionId: "session-fixture",
  kind: "push",
  slots: [
    { slotId: "slot-a", movementId: "movement-a", equipment: "dumbbells", priority: "core", minutes: 12,
      substitutes: [{ movementId: "movement-a-band", equipment: "bands" }, { movementId: "movement-a-none", equipment: "none" }] },
    { slotId: "slot-b", movementId: "movement-b", equipment: "gym", priority: "core", minutes: 12,
      substitutes: [{ movementId: "movement-b-db", equipment: "dumbbells" }] },
    { slotId: "slot-c", movementId: "movement-c", equipment: "none", priority: "optional", minutes: 10, substitutes: [] },
    { slotId: "slot-d", movementId: "movement-d", equipment: "bands", priority: "optional", minutes: 10, substitutes: [] },
  ],
};
const INPUTS = { equipment: ["bands"], level: "starting", days: [0, 2, 4], durationMin: 30 };

describe("config + decision queue", () => {
  test("default config is valid; seams are null, defaults behind config", () => {
    assert.deepEqual(validateOnboardingConfig(ONBOARDING_CONFIG), []);
    assert.equal(ONBOARDING_CONFIG.screening.questions, null);
    assert.equal(ONBOARDING_CONFIG.levelParameters, null);
    assert.equal(ONBOARDING_CONFIG.feedbackParameters, null);
    assert.equal(ONBOARDING_CONFIG.freeAccess.status, "open");
    const ids = DECISION_QUEUE.map((d) => d.id);
    for (const id of ["free-access-shape", "medical-screening-package", "level-parameters"]) {
      assert.ok(ids.includes(id), id);
    }
    assert.ok(DECISION_QUEUE.every((d) => d.status !== "decided"));
  });
  test("full-program free shape is rejected in every position", () => {
    const bad = structuredClone(ONBOARDING_CONFIG);
    bad.freeAccess.shape = "full-program";
    bad.freeAccess.alternatives = ["full-program"];
    assert.ok(validateOnboardingConfig(bad).some((e) => e.includes("full program")));
  });
  test("adaptation order cannot be reordered by config", () => {
    const bad = structuredClone(ONBOARDING_CONFIG);
    bad.adaptationOrder = ["level", "equipment", "feedback"];
    assert.ok(validateOnboardingConfig(bad).length > 0);
  });
});

describe("screening gate seam", () => {
  test("proposed-not-adopted: flags, asserts no clearance, does not block", () => {
    const result = evaluateScreening(ONBOARDING_CONFIG);
    assert.equal(result.outcome, "proposed-not-adopted");
    assert.equal(result.flag, "medical-screening-package");
    assert.equal(result.cleared, null);
    assert.equal(result.blocksProgression, false);
  });
  test("adopted gate: missing answers block, flagged answer routes to get-checked", () => {
    const config = structuredClone(ONBOARDING_CONFIG);
    config.screening = {
      status: "adopted",
      questions: [{ id: "q1" }, { id: "q2" }],
      flaggedAnswerIds: ["q2"],
      getCheckedCopyKey: "onboarding.screening.get-checked",
      copyStatus: "owed",
    };
    assert.equal(evaluateScreening(config, { q1: false }).outcome, "answers-required");
    const flagged = evaluateScreening(config, { q1: false, q2: true });
    assert.equal(flagged.outcome, "get-checked");
    assert.equal(flagged.blocksProgression, true);
    assert.equal(evaluateScreening(config, { q1: false, q2: false }).outcome, "passed");
  });
});

describe("onboarding flow + schedule", () => {
  test("steps run in order and fitted inputs carry the screening flag", () => {
    const flow = createOnboarding(ONBOARDING_CONFIG);
    assert.equal(flow.snapshot().step, "screening");
    assert.throws(() => flow.chooseLevel("starting"), /not level/);
    flow.answerScreening();
    flow.chooseEquipment(["bands", "bands"]);
    flow.chooseLevel("starting");
    flow.chooseSchedule([4, 0, 2]);
    const done = flow.chooseDuration(30);
    assert.equal(done.complete, true);
    const inputs = flow.fittedInputs();
    assert.deepEqual(inputs.equipment, ["bands"]);
    assert.deepEqual(inputs.days, [0, 2, 4]);
    assert.equal(inputs.screeningFlag, "medical-screening-package");
    assert.equal(inputs.screeningCleared, null);
  });
  test("no-equipment cannot combine with real options", () => {
    const flow = createOnboarding(ONBOARDING_CONFIG);
    flow.answerScreening();
    flow.chooseEquipment(["none", "bands"]);
    flow.chooseLevel("starting");
    flow.chooseSchedule([0, 2, 4]);
    flow.chooseDuration(60);
    assert.deepEqual(flow.fittedInputs().equipment, ["bands"]);
  });
  test("any 3 days valid; spacing recommended or allowed, never rejected", () => {
    assert.equal(evaluateSchedule(ONBOARDING_CONFIG, [0, 2, 4]).spacing, "recommended");
    assert.equal(evaluateSchedule(ONBOARDING_CONFIG, [1, 3, 5]).spacing, "recommended");
    const cramped = evaluateSchedule(ONBOARDING_CONFIG, [0, 1, 2]);
    assert.equal(cramped.valid, true);
    assert.equal(cramped.spacing, "allowed-not-recommended");
    assert.deepEqual(cramped.sessions.map((s) => s.kind), ["push", "pull", "legs"]);
    assert.equal(evaluateSchedule(ONBOARDING_CONFIG, [0, 2]).valid, false);
    assert.equal(evaluateSchedule(ONBOARDING_CONFIG, [0, 0, 2]).valid, false);
    assert.equal(evaluateSchedule(ONBOARDING_CONFIG, [0, 2, 7]).valid, false);
  });
});

describe("adaptation pipeline", () => {
  test("equipment first: substitution by available equipment, seam when none", () => {
    const adapted = adaptSession(ONBOARDING_CONFIG, TEMPLATE, INPUTS);
    assert.deepEqual(adapted.trace.map((t) => t.stage), ["equipment", "level", "feedback"]);
    const bySlot = Object.fromEntries(adapted.slots.map((s) => [s.slotId, s]));
    assert.equal(bySlot["slot-a"].fittedMovementId, "movement-a-band");
    assert.equal(bySlot["slot-b"].fittedMovementId, null);
    assert.equal(bySlot["slot-b"].seam, "substitution-catalog");
    assert.equal(bySlot["slot-c"].substituted, false);
    assert.ok(adapted.seams.includes("level-parameters"));
  });
  test("gym implies dumbbells/bands/none", () => {
    const adapted = adaptSession(ONBOARDING_CONFIG, TEMPLATE, { ...INPUTS, equipment: ["gym"] });
    assert.ok(adapted.slots.every((s) => !s.substituted && !s.seam));
  });
  test("level/feedback parameters apply when supplied; feedback delta bounded, runs last", () => {
    const config = structuredClone(ONBOARDING_CONFIG);
    config.levelParameters = { starting: { volumeScale: 0.8, guidanceCopyKey: "level.starting" } };
    config.feedbackParameters = { "too-easy": { volumeScaleDelta: 0.9, guidanceCopyKey: "feedback.easy" } };
    const adapted = adaptSession(config, TEMPLATE, INPUTS, "too-easy");
    assert.equal(adapted.trace[1].applied, true);
    assert.equal(adapted.trace[1].volumeScale, 0.8);
    assert.equal(adapted.trace[2].volumeScaleDelta, 0.25); // bounded
    // Feedback never undoes the equipment fit.
    assert.equal(adapted.slots[0].fittedMovementId, "movement-a-band");
    assert.throws(() => adaptSession(config, TEMPLATE, INPUTS, "meh"), /unknown feedback/);
  });
  test("duration toggle: 30 keeps core, drops optional overflow; 60 keeps all; order kept", () => {
    const adapted = adaptSession(ONBOARDING_CONFIG, TEMPLATE, INPUTS);
    const short = fitDuration(ONBOARDING_CONFIG, adapted, 30);
    assert.deepEqual(short.slots.map((s) => s.slotId), ["slot-a", "slot-b"]);
    assert.deepEqual(short.droppedSlotIds, ["slot-c", "slot-d"]);
    const long = fitDuration(ONBOARDING_CONFIG, adapted, 60);
    assert.equal(long.slots.length, 4);
    assert.equal(long.estimatedMinutes, 44);
    assert.throws(() => fitDuration(ONBOARDING_CONFIG, adapted, 45), /duration/);
  });
  test("core overflow is flagged, never silently dropped", () => {
    const heavy = { ...TEMPLATE, slots: TEMPLATE.slots.map((s) => ({ ...s, minutes: 20 })) };
    const fit = fitDuration(ONBOARDING_CONFIG, adaptSession(ONBOARDING_CONFIG, heavy, INPUTS), 30);
    assert.equal(fit.coreOverflow, true);
    assert.ok(fit.slots.some((s) => s.slotId === "slot-a"));
  });
});

describe("last-time view-model", () => {
  const history = [
    { slotId: "slot-a", dateIso: "2026-11-30", sets: [{ weight: 10, unit: "lb", reps: 8 }] },
    { slotId: "slot-a", dateIso: "2026-12-03", sets: [{ weight: 12, unit: "lb", reps: 7 }, { weight: 12, unit: "lb", reps: 6 }] },
    { slotId: "slot-a", dateIso: "2026-12-09", sets: [{ weight: 99, unit: "lb", reps: 1 }] },
  ];
  test("latest past entry, per-set weight/reps, days ago; future ignored", () => {
    const view = lastTimeView(history, "slot-a", "2026-12-04");
    assert.equal(view.daysAgo, 1);
    assert.deepEqual(view.sets, [
      { weight: 12, unit: "lb", reps: 7 },
      { weight: 12, unit: "lb", reps: 6 },
    ]);
  });
  test("no history renders as seam, nothing invented", () => {
    const view = lastTimeView([], "slot-a", "2026-12-04");
    assert.equal(view.hasHistory, false);
    assert.equal(view.seam, "last-time");
    assert.equal(view.daysAgo, null);
  });
});

describe("free taste + locked preview", () => {
  test("taste: one per cycle, non-accumulating, never the full program", () => {
    const taste = tasteView(ONBOARDING_CONFIG, {
      cycleId: "cycle-1", opensIso: "2026-12-01", closesIso: "2026-12-28",
    });
    assert.equal(taste.sessionsThisCycle, 1);
    assert.equal(taste.accumulates, false);
    assert.equal(taste.isFullProgram, false);
    assert.equal(taste.sessionContent, null);
  });
  test("locked preview names changes only — no trainable fields anywhere", () => {
    const preview = lockedPreview(ONBOARDING_CONFIG, TEMPLATE, INPUTS);
    assert.equal(preview.shown, true);
    assert.equal(preview.locked, true);
    assert.equal(preview.shapeStatus, "open");
    assert.ok(preview.changes.some((c) => c.type === "equipment"));
    assert.ok(preview.changes.some((c) => c.type === "duration"));
    const keys = [];
    JSON.stringify(preview, (key, value) => { keys.push(key); return value; });
    for (const banned of ["sets", "reps", "weight", "load", "slots", "week"]) {
      assert.ok(!keys.includes(banned), `preview leaked field ${banned}`);
    }
    assert.ok(!JSON.stringify(preview).includes("movement-a-band"));
    assert.equal(preview.isFullProgram, false);
  });
  test("taste-only shape hides the preview; next step is one ask, no price", () => {
    const config = structuredClone(ONBOARDING_CONFIG);
    config.freeAccess.shape = "taste-only";
    assert.equal(lockedPreview(config, TEMPLATE, INPUTS).shown, false);
    const step = freeNextStep({});
    assert.equal(step.ask, "paid-fit");
    assert.equal(step.price, null);
    assert.equal(freeNextStep({ ownsFlagship: true }).ask, null);
  });
});

describe("simulation journeys", () => {
  test("free journey: onboard -> taste + locked preview, no program handed over", () => {
    const sim = createOnboardingSimulation({ config: ONBOARDING_CONFIG, template: TEMPLATE });
    const result = sim.freeJourney({
      equipment: ["bands"], level: "starting", days: [0, 1, 3], durationMin: 30,
      cycle: { cycleId: "c1", opensIso: "2026-12-01", closesIso: "2026-12-28" },
      entitlement: {},
    });
    assert.equal(result.inputs.spacing, "allowed-not-recommended");
    assert.equal(result.taste.isFullProgram, false);
    assert.equal(result.preview.locked, true);
    assert.equal(result.nextStep.price, null);
  });
  test("paid session: adapted + duration-fitted + last-time rows", () => {
    const sim = createOnboardingSimulation({ config: ONBOARDING_CONFIG, template: TEMPLATE });
    const result = sim.paidSession({
      inputs: INPUTS,
      history: [{ slotId: "slot-a", dateIso: "2026-12-01", sets: [{ weight: 10, unit: "lb", reps: 8 }] }],
      todayIso: "2026-12-04",
    });
    assert.equal(result.fitted.durationMin, 30);
    assert.equal(result.lastTime[0].daysAgo, 3);
    assert.equal(result.lastTime[1].hasHistory, false);
  });
});
