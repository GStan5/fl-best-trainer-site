import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { TEMPLATE_CONFIG, DECISION_QUEUE } from "./config.mjs";
import {
  accessView, adaptSession, baselineRetestSeam, clonePlain, fitDuration,
  frozenConfigSnapshot, instantiateWeek, isSyntheticConfig, lastTimeView,
  programOf, rejectUnknown, requireExactFields, requireProgramId, resolvePrice,
  scheduleAssessment, templateCompleteness, validateSessionShape,
  validateTemplateConfig,
} from "./templates.mjs";
import { createProgramEngine } from "./engine.mjs";
import { fixtureConfig, fullLogEvent } from "./fixture.mjs";
import { PALETTE, flagshipWeekScreen, gatedContentScreen, screens } from "./view-model.mjs";

const START = "2027-01-04"; // Monday
const clone = (v) => structuredClone(v);

function starterEngine(config = fixtureConfig()) {
  return createProgramEngine(config, {
    programId: "starter", memberId: "m1", startDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
}
function starterSessions(config = fixtureConfig()) {
  const out = [];
  for (let week = 1; week <= 6; week += 1) {
    const start = new Date(`${START}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() + (week - 1) * 7);
    out.push(...instantiateWeek(config, {
      programId: "starter", weekIndex: week,
      weekStartDateIso: start.toISOString().slice(0, 10),
      dayOffsets: [0, 2, 4], durationMin: 30,
    }).sessions);
  }
  return out;
}

test("real config validates and is fail-closed: not trainable, not sellable", () => {
  validateTemplateConfig(TEMPLATE_CONFIG);
  for (const programId of ["flagship", "starter"]) {
    const c = templateCompleteness(TEMPLATE_CONFIG, programId);
    assert.equal(c.contentComplete, false);
    assert.equal(c.trainable, false);
    assert.equal(c.sellable, false);
    assert.ok(c.missingSeams.length > 0);
    assert.ok(c.gateReasons.includes("content-seams-open"));
    assert.ok(c.gateReasons.includes("price-gated-null"));
    assert.equal(c.price.priceMinor, null);
  }
  // Every slot seam is named.
  const flagship = templateCompleteness(TEMPLATE_CONFIG, "flagship");
  assert.ok(flagship.missingSeams.some((s) => s.seam === "push.slot-1.contentId"));
  assert.ok(flagship.missingSeams.some((s) => s.seam === "legs.slot-3.minutes"));
});

test("fixture content completes the template but sellable gates stay closed", () => {
  const config = fixtureConfig();
  const noPrice = templateCompleteness(config, "flagship");
  assert.equal(noPrice.trainable, true);
  assert.equal(noPrice.sellable, false);
  const priced = templateCompleteness(config, "flagship",
    { flagship: { priceMinor: 100, currency: "USD", status: "decided" } });
  assert.equal(priced.contentPriceReady, true);
  // Sellable stays false: copy/adaptation/measurement/access/
  // founder/claim/trial/slot-count gates are all still open, and the
  // fixture itself is synthetic. Every blocker is named.
  assert.equal(priced.sellable, false);
  for (const blocker of ["synthetic-fixture-not-sellable", "copy-owed",
    "adaptation-parameters-owed", "measurement-protocol-owed",
    "access-basis-seam", "founder-eligibility-open",
    "claim-mechanics-open", "trial-relationship-gated-open",
    "slot-count-placeholder"]) {
    assert.ok(priced.sellableBlockers.includes(blocker), blocker);
  }
});

test("unknown / invented fields are rejected everywhere", () => {
  const badSlot = clone(TEMPLATE_CONFIG);
  badSlot.programs.flagship.sessionTemplates.push.slots[0].exerciseName = "invented";
  assert.throws(() => validateTemplateConfig(badSlot), /unknown field/);
  const badCue = clone(TEMPLATE_CONFIG);
  badCue.programs.starter.sessionTemplates.starter.slots[0].cueText = "invented";
  assert.throws(() => validateTemplateConfig(badCue), /unknown field/);
  const badPrice = clone(TEMPLATE_CONFIG);
  badPrice.programs.flagship.priceMinor = 100;
  assert.throws(() => validateTemplateConfig(badPrice), /unknown field/);
  const badCopy = clone(TEMPLATE_CONFIG);
  badCopy.programs.flagship.copy = "invented";
  assert.throws(() => validateTemplateConfig(badCopy), /unknown field/);
  // Authored text in an id seam is rejected (ids only).
  const badId = clone(TEMPLATE_CONFIG);
  badId.programs.flagship.sessionTemplates.push.slots[0].contentId = "Some Exercise Name";
  assert.throws(() => validateTemplateConfig(badId), /never authored text/);
  // Hyphenated authored names are rejected too, prefix or not.
  for (const authored of ["barbell-squat", "seam-barbell-squat", "fixture-barbell-squat", "reg:content:barbell-squat"]) {
    const bad = clone(TEMPLATE_CONFIG);
    bad.programs.flagship.sessionTemplates.push.slots[0].contentId = authored;
    assert.throws(() => validateTemplateConfig(bad), /registry-issued/, authored);
  }
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30, priceMinor: 1,
  }), /unknown field/);
});

test("open decisions cannot be smuggled into config as decided", () => {
  const completer = clone(TEMPLATE_CONFIG);
  completer.programs.starter.completer.eligibility = true;
  assert.throws(() => validateTemplateConfig(completer), /must stay null/);
  const shape = clone(TEMPLATE_CONFIG);
  shape.programs.starter.placement.shape = "decided-shape";
  assert.throws(() => validateTemplateConfig(shape), /must stay null/);
  const trial = clone(TEMPLATE_CONFIG);
  trial.programs.flagship.trialRelationship.terms = { days: 28 };
  assert.throws(() => validateTemplateConfig(trial), /must stay null/);
  assert.ok(DECISION_QUEUE.every((d) => d.status !== "decided"));
});

test("price resolver: null gated, undecided cannot carry a price", () => {
  assert.equal(resolvePrice(null, "flagship").priceMinor, null);
  assert.equal(resolvePrice({}, "starter").status, "gated-null");
  assert.throws(() => resolvePrice(
    { starter: { priceMinor: 100, currency: "USD", status: "open" } }, "starter"),
  /must not carry a price/);
  assert.throws(() => resolvePrice(
    { starter: { priceMinor: -1, currency: "USD", status: "decided" } }, "starter"),
  /positive integer/);
  assert.throws(() => resolvePrice(
    { starter: { priceMinor: 100, currency: "USD", status: "decided", extra: 1 } }, "starter"),
  /unknown field/);
});

test("flagship week: push/pull/legs in chosen-day order, any 3 days", () => {
  const week = instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [4, 0, 2], durationMin: 60,
  });
  assert.deepEqual(week.sessions.map((s) => s.kind), ["push", "pull", "legs"]);
  assert.deepEqual(week.sessions.map((s) => s.dateIso),
    ["2027-01-04", "2027-01-06", "2027-01-08"]);
  assert.equal(week.lifelong, true);
  assert.equal(week.firstBlock, true);
  assert.equal(week.trialRelationship.status, "gated-open");
  // Consecutive days are allowed; spacing only fails the recommendation.
  const consecutive = instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 5, weekStartDateIso: START,
    dayOffsets: [0, 1, 2], durationMin: 30,
  });
  assert.equal(consecutive.schedule.allowed, true);
  assert.equal(consecutive.schedule.recommendationMet, false);
  assert.equal(consecutive.firstBlock, false);
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2], durationMin: 30,
  }), /any 3 unique day offsets/);
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 0, 2], durationMin: 30,
  }), /any 3 unique day offsets/);
});

test("legs recovery is a recommendation only (2 rest days after legs)", () => {
  const good = scheduleAssessment(TEMPLATE_CONFIG, "flagship", [0, 2, 4]);
  assert.equal(good.recommendationMet, true);
  assert.deepEqual(good.gaps.map((g) => g.restDays), [1, 1, 2]);
  const tight = scheduleAssessment(TEMPLATE_CONFIG, "flagship", [0, 2, 6]);
  assert.equal(tight.allowed, true);
  assert.equal(tight.recommendationMet, false);
  assert.equal(tight.recommendationStatus, "recommendation-not-rule");
});

test("flagship is lifelong: week 200 instantiates; duration seam explicit", () => {
  const week = instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 200, weekStartDateIso: START,
    dayOffsets: [1, 3, 5], durationMin: 30,
  });
  assert.equal(week.sessions.length, 3);
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START, dayOffsets: [0, 2, 4],
  }), /duration seam/);
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 45,
  }), /duration must be one of 30\/60/);
});

test("duration toggle never invents or drops slots while seams are open", () => {
  const week = instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  for (const durationMin of [30, 60]) {
    const fit = fitDuration(TEMPLATE_CONFIG, week.sessions[0], durationMin);
    assert.equal(fit.estimateOwed, true);
    assert.equal(fit.estimatedMinutes, null);
    assert.deepEqual(fit.slots.map((s) => s.slotId),
      week.sessions[0].slots.map((s) => s.slotId));
    assert.deepEqual(fit.droppedSlotIds, []);
  }
});

test("duration toggle with fixture content: same workout, subset only", () => {
  const config = fixtureConfig();
  const week = instantiateWeek(config, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const fit30 = fitDuration(config, week.sessions[0], 30);
  const fit60 = fitDuration(config, week.sessions[0], 60);
  const ids60 = new Set(fit60.slots.map((s) => s.contentId));
  assert.ok(fit30.slots.every((s) => ids60.has(s.contentId)));
  assert.ok(fit30.estimatedMinutes <= 30);
  assert.equal(fit60.slots.length, 3);
});

test("adaptation seams: equipment > level > feedback, nothing invented", () => {
  const week = instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const adapted = adaptSession(TEMPLATE_CONFIG, week.sessions[0], {
    equipment: ["none"], level: "starting", feedback: "too-hard",
  });
  assert.deepEqual(adapted.trace.map((t) => t.stage), ["equipment", "level", "feedback"]);
  assert.ok(adapted.seams.includes("push.slot-1.equipment"));
  assert.ok(adapted.seams.includes("level-parameters"));
  assert.ok(adapted.seams.includes("feedback-parameters"));
  assert.ok(adapted.slots.every((s) => s.fittedContentId === null));
  assert.throws(() => adaptSession(TEMPLATE_CONFIG, week.sessions[0], {
    equipment: ["spaceship"], level: "starting", feedback: null,
  }), /known equipment/);
  assert.throws(() => adaptSession(TEMPLATE_CONFIG, week.sessions[0], {
    equipment: ["none"], level: "starting", feedback: null, priceMinor: 1,
  }), /unknown field/);
});

test("adaptation with fixture substitutes fits equipment, feedback bounded", () => {
  const config = fixtureConfig();
  config.programs.flagship.sessionTemplates.push.slots[0].equipment = "gym";
  config.programs.flagship.sessionTemplates.push.slots[0].substitutes =
    [{ contentId: "fixture:content:00000099", equipment: "bands" }];
  config.adaptation.feedbackParameters = { "too-easy": { volumeScaleDelta: 0.25, guidanceCopyKey: null } };
  const week = instantiateWeek(config, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const adapted = adaptSession(config, week.sessions[0], {
    equipment: ["bands"], level: "experienced", feedback: "too-easy",
  });
  assert.equal(adapted.slots[0].fittedContentId, "fixture:content:00000099");
  assert.equal(adapted.slots[0].substituted, true);
  assert.equal(adapted.trace[2].volumeScaleDelta, 0.25);
  // Out-of-bound / NaN parameters are rejected at validation.
  for (const badDelta of [9, Number.NaN, Number.POSITIVE_INFINITY, "0.1"]) {
    const bad = fixtureConfig();
    bad.adaptation.feedbackParameters = { "too-easy": { volumeScaleDelta: badDelta, guidanceCopyKey: null } };
    assert.throws(() => validateTemplateConfig(bad), /volumeScaleDelta/, String(badDelta));
  }
});

test("last-time view (proposed G88): per-set weight/reps + days ago", () => {
  const history = [
    { slotId: "push.slot-1", dateIso: "2026-12-28", sets: [{ weight: 5, unit: "lb", reps: 6 }] },
    { slotId: "push.slot-1", dateIso: "2026-12-31", sets: [{ weight: 10, unit: "lb", reps: 8 }, { weight: null, unit: null, reps: null }] },
    { slotId: "push.slot-1", dateIso: "2027-01-10", sets: [{ weight: 99, unit: "lb", reps: 99 }] },
  ];
  const view = lastTimeView(history, "push.slot-1", START);
  assert.equal(view.status, "proposed-g88");
  assert.equal(view.dateIso, "2026-12-31"); // future fact excluded
  assert.equal(view.daysAgo, 4);
  assert.deepEqual(view.sets[0], { weight: 10, unit: "lb", reps: 8 });
  assert.equal(view.sets[1].weight, null); // unknown never zero
  const none = lastTimeView([], "push.slot-1", START);
  assert.equal(none.hasHistory, false);
  assert.equal(none.daysAgo, null);
  assert.throws(() => lastTimeView(
    [{ slotId: "push.slot-1", dateIso: START, sets: [], exerciseName: "x" }],
    "push.slot-1", START), /unknown field/);
});

test("baseline Day 1 / retest Day 42 seam", () => {
  const seam = baselineRetestSeam(TEMPLATE_CONFIG, "starter", START);
  assert.equal(seam.baseline.dateIso, "2027-01-04");
  assert.equal(seam.retest.day, 42);
  assert.equal(seam.retest.dateIso, "2027-02-14");
  assert.equal(seam.protocolId, null);
  assert.equal(seam.status, "seam-owed");
});

test("access seam: ownership vs membership, unknown stays unknown", () => {
  assert.equal(accessView(TEMPLATE_CONFIG, "flagship",
    { ownership: true, membership: false, trial: null }).basis, "ownership");
  assert.equal(accessView(TEMPLATE_CONFIG, "flagship",
    { ownership: false, membership: true, trial: null }).basis, "membership");
  assert.equal(accessView(TEMPLATE_CONFIG, "flagship",
    { ownership: false, membership: false, trial: null }).basis, "none");
  assert.equal(accessView(TEMPLATE_CONFIG, "flagship",
    { ownership: null, membership: null, trial: null }).basis, null);
  assert.equal(accessView(TEMPLATE_CONFIG, "flagship",
    { ownership: null, membership: false, trial: true }).basis, null);
});

test("starter shape: 6 weeks, 18 sessions, 30 minutes only", () => {
  const sessions = starterSessions(TEMPLATE_CONFIG);
  assert.equal(sessions.length, 18);
  assert.deepEqual(sessions.map((s) => s.sessionNumber),
    Array.from({ length: 18 }, (_, i) => i + 1));
  assert.ok(sessions.every((s) => s.durationMin === 30));
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "starter", weekIndex: 7, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  }), /exactly 6 weeks/);
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "starter", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 60,
  }), /duration must be one of 30/);
});

test("real starter/flagship engines refuse logging while seams open", () => {
  const engine = createProgramEngine(TEMPLATE_CONFIG, {
    programId: "starter", memberId: "m1", startDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  assert.equal(engine.completeness.trainable, false);
  assert.throws(() => engine.logSession({
    eventId: "e1", type: "session_log",
    sessionId: engine.trackerPrescription()[0].sessionId,
    dateIso: START, sets: [{ slotId: "starter.slot-1", setIndex: 1, reps: 1, weight: 1 }],
  }), /not trainable/);
});

test("starter completion: 17 full is not complete, 18th full completes", () => {
  const config = fixtureConfig();
  const engine = starterEngine(config);
  const sessions = starterSessions(config);
  sessions.slice(0, 17).forEach((s, i) =>
    engine.logSession(fullLogEvent(s, `log-${i + 1}`)));
  let result = engine.evaluate(sessions[17].dateIso);
  assert.equal(result.completion.fullSessions, 17);
  assert.equal(result.completion.completed, false);
  assert.equal(result.completion.completedOn, null);
  engine.logSession(fullLogEvent(sessions[17], "log-18"));
  result = engine.evaluate(sessions[17].dateIso);
  assert.equal(result.completion.completed, true);
  assert.equal(result.completion.completedOn, sessions[17].dateIso);
  // Completer stays gated even after completion: no price granted.
  assert.equal(result.completion.completer.eligible, null);
  assert.equal(result.completion.completer.priceMinor, null);
  assert.equal(result.completion.completer.status, "open-not-decided");
});

test("partial session never completes; completing it later does", () => {
  const config = fixtureConfig();
  const engine = starterEngine(config);
  const sessions = starterSessions(config);
  sessions.slice(0, 17).forEach((s, i) =>
    engine.logSession(fullLogEvent(s, `log-${i + 1}`)));
  const last = sessions[17];
  const receipt = engine.logSession({
    eventId: "partial", type: "session_log", sessionId: last.sessionId,
    dateIso: last.dateIso,
    sets: [{ slotId: last.slots[0].slotId, setIndex: 1, reps: 8, weight: null }],
  });
  assert.equal(receipt.status, "partial");
  assert.equal(engine.evaluate(last.dateIso).completion.completed, false);
  engine.logSession(fullLogEvent(last, "finish"));
  assert.equal(engine.evaluate(last.dateIso).completion.completed, true);
});

test("future-dated 18th session does not count as-of an earlier date", () => {
  const config = fixtureConfig();
  const engine = starterEngine(config);
  const sessions = starterSessions(config);
  sessions.slice(0, 17).forEach((s, i) =>
    engine.logSession(fullLogEvent(s, `log-${i + 1}`)));
  engine.logSession(fullLogEvent(sessions[17], "log-18", "2027-03-01"));
  assert.equal(engine.evaluate("2027-02-14").completion.completed, false);
  assert.equal(engine.evaluate("2027-03-01").completion.completed, true);
  assert.equal(engine.evaluate("2027-03-01").completion.completedOn, "2027-03-01");
});

test("replay is idempotent, including mutated replay", () => {
  const config = fixtureConfig();
  const engine = starterEngine(config);
  const sessions = starterSessions(config);
  const event = fullLogEvent(sessions[0], "log-1");
  const first = engine.logSession(event);
  assert.equal(first.status, "full");
  const replay = engine.logSession(clone(event));
  assert.equal(replay.duplicate, true);
  const mutated = clone(event);
  mutated.sets = [{ slotId: sessions[1].slots[0].slotId, setIndex: 1, reps: 1, weight: 1 }];
  mutated.sessionId = sessions[1].sessionId;
  assert.equal(engine.logSession(mutated).duplicate, true);
  const result = engine.evaluate(sessions[17].dateIso);
  assert.equal(result.fullSessions, 1);
  assert.equal(engine.receipts().length, 1);
});

test("no banking/substitution: extra sets and wrong slots never substitute", () => {
  const config = fixtureConfig();
  const engine = starterEngine(config);
  const sessions = starterSessions(config);
  assert.throws(() => engine.logSession({
    eventId: "wrong-slot", type: "session_log", sessionId: sessions[0].sessionId,
    dateIso: START,
    sets: [{ slotId: "push.slot-1", setIndex: 1, reps: 8, weight: 10 }],
  }), /no substitution/);
  // Extra sets on one slot do not cover another slot's prescribed sets.
  const extraOnly = {
    eventId: "extra", type: "session_log", sessionId: sessions[0].sessionId,
    dateIso: START,
    sets: Array.from({ length: 6 }, (_, i) => ({
      slotId: sessions[0].slots[0].slotId, setIndex: i + 1, reps: 8, weight: 10,
    })),
  };
  assert.equal(engine.logSession(extraOnly).status, "partial");
  // Logging the same session again cannot bank toward the next session.
  engine.logSession(fullLogEvent(sessions[0], "full-1"));
  engine.logSession(fullLogEvent(sessions[0], "full-1-again"));
  assert.equal(engine.evaluate(sessions[17].dateIso).fullSessions, 1);
});

test("recorded values never rewritten; missing fields fill only", () => {
  const config = fixtureConfig();
  const engine = starterEngine(config);
  const sessions = starterSessions(config);
  const slotId = sessions[0].slots[0].slotId;
  engine.logSession({
    eventId: "a", type: "session_log", sessionId: sessions[0].sessionId,
    dateIso: START, sets: [{ slotId, setIndex: 1, reps: 8, weight: null }],
  });
  const receipt = engine.logSession({
    eventId: "b", type: "session_log", sessionId: sessions[0].sessionId,
    dateIso: START, sets: [{ slotId, setIndex: 1, reps: 99, weight: 10 }],
  });
  assert.equal(receipt.completeSets, 1);
  // Weight 0 is a logged value, not missing.
  const zero = engine.logSession({
    eventId: "c", type: "session_log", sessionId: sessions[0].sessionId,
    dateIso: START, sets: [{ slotId, setIndex: 2, reps: 8, weight: 0 }],
  });
  assert.equal(zero.completeSets, 2);
});

test("thrown log call consumes no event id; unknown event fields rejected", () => {
  const config = fixtureConfig();
  const engine = starterEngine(config);
  const sessions = starterSessions(config);
  assert.throws(() => engine.logSession({
    eventId: "retry", type: "session_log", sessionId: "nope",
    dateIso: START, sets: [{ slotId: "starter.slot-1", setIndex: 1, reps: 1, weight: 1 }],
  }), /not prescribed/);
  assert.equal(engine.logSession(fullLogEvent(sessions[0], "retry")).status, "full");
  assert.throws(() => engine.logSession({
    ...fullLogEvent(sessions[1], "x"), priceMinor: 5,
  }), /unknown field/);
});

test("tracker-compatible prescription and unknown rate never zero", () => {
  const config = fixtureConfig();
  const engine = starterEngine(config);
  const prescription = engine.trackerPrescription();
  assert.equal(prescription.length, 18);
  assert.equal(prescription[0].exercises[0].prescribedSets, 2);
  assert.match(prescription[0].exercises[0].exerciseId, /^fixture:content:[a-f0-9]{8}$/);
  const before = engine.evaluate("2027-01-03");
  assert.equal(before.dueSessions, 0);
  assert.equal(before.fullRateOfDue, null);
});

test("flagship engine prescribes week by week, lifelong", () => {
  const config = fixtureConfig();
  const engine = createProgramEngine(config, {
    programId: "flagship", memberId: "m1", startDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  assert.equal(engine.trackerPrescription().length, 3);
  engine.prescribeWeek(2, "2027-01-11");
  assert.equal(engine.trackerPrescription().length, 6);
  assert.throws(() => engine.prescribeWeek(2, "2027-01-11"), /in order/);
  const result = engine.evaluate("2027-01-17");
  assert.equal(result.prescribedSessions, 6);
  assert.equal(result.completion, undefined);
});

test("view-models: gated real screens, labelled fixture screens, no prices", () => {
  const all = screens();
  assert.deepEqual(all.map((s) => s.id),
    ["flagship-week", "workout-session", "starter-progress", "gated-content"]);
  const text = JSON.stringify(all);
  assert.ok(!/\$\s?\d/.test(text), "no currency amounts in view-models");
  assert.ok(text.includes("blank (gated)"));
  assert.ok(text.includes("proposed G88"));
  assert.equal(all[0].synthetic, false);
  assert.equal(all[1].synthetic, true);
  assert.equal(all[2].synthetic, true);
  assert.equal(all[3].synthetic, false);
});

test("palette contrast ratios are at least 4.5 for text pairs", () => {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  for (const [fg, bg] of [
    [PALETTE.ink, PALETTE.card], [PALETTE.muted, PALETTE.card],
    [PALETTE.muted, PALETTE.bg], [PALETTE.seamInk, PALETTE.seamBg],
    [PALETTE.navy, PALETTE.amber], ["#FFFFFF", PALETTE.navy],
  ]) {
    assert.ok(ratio(fg, bg) >= 4.5, `${fg} on ${bg} = ${ratio(fg, bg).toFixed(2)}`);
  }
});

test("banned names scan over this slice", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const banned = [["hor", "mozi"], ["al", "ex"], ["gym ", "launch"]]
    .map((parts) => parts.join(""));
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
  for (const file of walk(here)) {
    const text = readFileSync(file, "utf8").toLowerCase();
    for (const term of banned) {
      assert.ok(!new RegExp(`(?<![a-z])${term}(?:e?s)?(?![a-z])`).test(text),
        `${file} contains a banned name`);
    }
  }
});

test("audit regressions: no logging before prescribed date, ordered weeks", () => {
  const config = fixtureConfig();
  const engine = starterEngine(config);
  const sessions = starterSessions(config);
  assert.throws(() => engine.logSession(fullLogEvent(sessions[17], "early", START)),
    /no banking ahead/);
  assert.equal(engine.evaluate(START).completion.completed, false);
  const flagship = createProgramEngine(config, {
    programId: "flagship", memberId: "m1", startDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  assert.throws(() => flagship.prescribeWeek(3, "2027-01-18"), /in order/);
  assert.equal(scheduleAssessment(TEMPLATE_CONFIG, "starter", [0, 2, 4]).recommendationMet, true);
  const badParams = clone(TEMPLATE_CONFIG);
  badParams.adaptation.levelParameters = { starting: { copy: "invented", guidanceCopyKey: null } };
  assert.throws(() => validateTemplateConfig(badParams), /unknown field/);
});

// --- Checker regression tests (validation smuggling, dates, reps,
// week monotonicity, adaptation bounds, freeze, sellable, P3) ---

test("P1-1 every gated status/object smuggle variant is rejected", () => {
  const variants = [
    ["completer status decided", (c) => { c.programs.starter.completer.status = "decided"; c.programs.starter.completer.eligibility = true; }],
    ["completer extra field", (c) => { c.programs.starter.completer.priceMinor = 1; }],
    ["completer missing field", (c) => { delete c.programs.starter.completer.eligibility; }],
    ["access status decided", (c) => { c.programs.flagship.access.status = "decided"; }],
    ["access bases smuggled", (c) => { c.programs.flagship.access.bases = ["ownership", "membership", "trial"]; }],
    ["access extra field", (c) => { c.programs.starter.access.granted = true; }],
    ["schedule extra field", (c) => { c.programs.flagship.schedule.rule = "strict"; }],
    ["recommendedRestDaysAfter extra field", (c) => { c.programs.flagship.schedule.recommendedRestDaysAfter.bonus = 0; }],
    ["recommendedRestDaysAfter value changed", (c) => { c.programs.flagship.schedule.recommendedRestDaysAfter.legs = 0; }],
    ["recommendedGapPattern changed", (c) => { c.programs.starter.schedule.recommendedGapPattern = [0, 0, 0]; }],
    ["anyThreeDays false", (c) => { c.programs.flagship.schedule.anyThreeDays = false; }],
    ["spacing turned into rule", (c) => { c.programs.flagship.schedule.recommendationStatus = "rule"; }],
    ["minWeekStartGapDays lowered", (c) => { c.programs.flagship.schedule.minWeekStartGapDays = 1; }],
    ["founder status decided", (c) => { c.programs.flagship.founder.status = "decided"; c.programs.flagship.founder.eligibility = true; }],
    ["founder extra mechanics", (c) => { c.programs.flagship.founder.mechanics = {}; }],
    ["claim status decided", (c) => { c.programs.starter.claim.status = "decided"; c.programs.starter.claim.mechanics = {}; }],
    ["claim extra eligibility", (c) => { c.programs.starter.claim.eligibility = true; }],
    ["trial status decided", (c) => { c.programs.flagship.trialRelationship.status = "decided"; c.programs.flagship.trialRelationship.terms = { days: 28 }; }],
    ["trial extra field", (c) => { c.programs.flagship.trialRelationship.priceMinor = 1; }],
    ["placement status decided", (c) => { c.programs.starter.placement.status = "decided"; c.programs.starter.placement.shape = "front-door"; }],
    ["placement audience changed", (c) => { c.programs.starter.placement.audience = "everyone"; }],
    ["placement extra field", (c) => { c.programs.starter.placement.copy = "invented"; }],
    ["completion required lowered", (c) => { c.programs.starter.completion.requiredFullSessions = 17; }],
    ["partial counts", (c) => { c.programs.starter.completion.partialCounts = true; }],
    ["completion extra field", (c) => { c.programs.starter.completion.bonus = 1; }],
    ["copyStatus decided", (c) => { c.copyStatus = "decided"; }],
    ["flagship slotCountStatus confirmed", (c) => { c.programs.flagship.slotCountStatus = "confirmed"; }],
    ["starter slotCountStatus confirmed", (c) => { c.programs.starter.slotCountStatus = "confirmed"; }],
    ["price status decided", (c) => { c.programs.flagship.price.status = "decided"; }],
    ["price extra priceMinor", (c) => { c.programs.flagship.price.priceMinor = 100; }],
    ["flagship default duration decided", (c) => { c.programs.flagship.defaultDurationMin = 30; }],
    ["equipmentOptions authored", (c) => { c.adaptation.equipmentOptions.push("authored-kit"); }],
    ["levelOptions changed", (c) => { c.adaptation.levelOptions = ["starting"]; }],
    ["feedbackChoices changed", (c) => { c.adaptation.feedbackChoices.push("authored-choice"); }],
    ["equipmentImplies none grants gym", (c) => { c.adaptation.equipmentImplies = { none: ["gym"] }; }],
    ["equipmentImplies gym incomplete", (c) => { c.adaptation.equipmentImplies.gym = ["none"]; }],
    ["equipmentImplies authored id", (c) => { c.adaptation.equipmentImplies.gym.push("authored-kit"); }],
    ["equipmentImplies extra key", (c) => { c.adaptation.equipmentImplies.bands = ["gym"]; }],
    ["adaptation order changed", (c) => { c.adaptation.order = ["feedback", "level", "equipment"]; }],
    ["feedbackMaxVolumeDelta NaN", (c) => { c.adaptation.feedbackMaxVolumeDelta = Number.NaN; }],
    ["feedbackMaxVolumeDelta huge", (c) => { c.adaptation.feedbackMaxVolumeDelta = 1; }],
    ["feedbackMaxVolumeDelta negative", (c) => { c.adaptation.feedbackMaxVolumeDelta = -0.1; }],
    ["protocolId authored", (c) => { c.measurement.protocolId = "authored-protocol"; }],
    ["laterCadence authored", (c) => { c.measurement.laterCadence = "every-month"; }],
    ["measurement extra field", (c) => { c.measurement.copy = "invented"; }],
    ["flagship carries starter completion", (c) => { c.programs.flagship.completion = { requiredFullSessions: 1, partialCounts: true }; }],
    ["starter carries trialRelationship", (c) => { c.programs.starter.trialRelationship = { status: "decided", terms: {} }; }],
    ["program missing founder", (c) => { delete c.programs.flagship.founder; }],
    ["sessionTemplates extra kind", (c) => { c.programs.flagship.sessionTemplates.arms = { kind: "arms", slots: [] }; }],
    ["sessionTemplates missing kind", (c) => { delete c.programs.flagship.sessionTemplates.legs; }],
    ["slot count lowered", (c) => { c.programs.flagship.sessionTemplates.push.slots.pop(); }],
    ["slot count raised", (c) => { c.programs.flagship.sessionTemplates.push.slots.push(clone(c.programs.flagship.sessionTemplates.push.slots[0])); }],
    ["slotId authored", (c) => { c.programs.flagship.sessionTemplates.push.slots[0].slotId = "push.barbell-squat"; }],
    ["movementPattern authored", (c) => { c.programs.flagship.sessionTemplates.push.slots[0].movementPattern = "barbell-squat"; }],
    ["operating relabelled synthetic", (c) => { c.configKind = "synthetic-fixture"; }],
    ["profileId authored", (c) => { c.profileId = "authored-profile"; }],
    ["minRepsPerFullSet zero", (c) => { c.logging.minRepsPerFullSet = 0; }],
    ["logging extra field", (c) => { c.logging.bonus = 1; }],
    ["slot equipment authored", (c) => { c.programs.flagship.sessionTemplates.push.slots[0].equipment = "authored-kit"; }],
    ["cueId authored", (c) => { c.programs.flagship.sessionTemplates.push.slots[0].cueId = "keep-chest-up"; }],
    ["demoId authored", (c) => { c.programs.flagship.sessionTemplates.push.slots[0].demoId = "watch-this"; }],
    ["reps authored", (c) => { c.programs.flagship.sessionTemplates.push.slots[0].reps = "eight-to-twelve"; }],
    ["priority authored", (c) => { c.programs.flagship.sessionTemplates.push.slots[0].priority = "main"; }],
    ["sets zero", (c) => { c.programs.flagship.sessionTemplates.push.slots[0].sets = 0; }],
    ["minutes zero", (c) => { c.programs.flagship.sessionTemplates.push.slots[0].minutes = 0; }],
    ["restSeconds zero", (c) => { c.programs.flagship.sessionTemplates.push.slots[0].restSeconds = 0; }],
    ["substitutes empty list", (c) => { c.programs.flagship.sessionTemplates.push.slots[0].substitutes = []; }],
    ["substitute authored content", (c) => { c.programs.flagship.sessionTemplates.push.slots[0].substitutes = [{ contentId: "band-row", equipment: "bands" }]; }],
  ];
  for (const [name, mutate] of variants) {
    const config = clone(TEMPLATE_CONFIG);
    mutate(config);
    assert.throws(() => validateTemplateConfig(config), RangeError, name);
  }
  // Fixture relabelled operating, and duplicate seam ids, also fail.
  const relabelled = fixtureConfig();
  relabelled.configKind = "operating-template";
  assert.throws(() => validateTemplateConfig(relabelled), /synthetic-fixture/);
  const duplicate = fixtureConfig();
  duplicate.programs.flagship.sessionTemplates.pull.slots[0].contentId =
    duplicate.programs.flagship.sessionTemplates.push.slots[0].contentId;
  assert.throws(() => validateTemplateConfig(duplicate), /duplicate contentId/);
  const allOptional = fixtureConfig();
  for (const slot of allOptional.programs.flagship.sessionTemplates.push.slots) {
    slot.priority = "optional";
  }
  assert.throws(() => validateTemplateConfig(allOptional), /at least one core/);
});

test("P1-2 later log never moves a set date or erases as-of completion", () => {
  const config = fixtureConfig();
  const engine = starterEngine(config);
  const sessions = starterSessions(config);
  sessions.forEach((s, i) => engine.logSession(fullLogEvent(s, `log-${i + 1}`)));
  const completedOn = sessions[17].dateIso;
  assert.equal(engine.evaluate(completedOn).completion.completed, true);
  assert.equal(engine.evaluate(completedOn).completion.completedOn, completedOn);
  // A later log for the 18th session must not move its date.
  engine.logSession(fullLogEvent(sessions[17], "log-18-later", "2027-03-01"));
  assert.equal(engine.evaluate(completedOn).completion.completed, true);
  assert.equal(engine.evaluate(completedOn).completion.completedOn, completedOn);
  assert.equal(engine.evaluate("2027-03-01").completion.completedOn, completedOn);
  // Filling missing fields keeps the first recorded date.
  const fill = starterEngine(fixtureConfig());
  const first = starterSessions(fixtureConfig())[0];
  fill.logSession({
    eventId: "reps-only", type: "session_log", sessionId: first.sessionId,
    dateIso: first.dateIso,
    sets: first.slots.flatMap((slot) => [1, 2].map((setIndex) =>
      ({ slotId: slot.slotId, setIndex, reps: 8, weight: null }))),
  });
  fill.logSession({
    eventId: "weight-fill", type: "session_log", sessionId: first.sessionId,
    dateIso: "2027-01-10",
    sets: first.slots.flatMap((slot) => [1, 2].map((setIndex) =>
      ({ slotId: slot.slotId, setIndex, reps: null, weight: 10 }))),
  });
  const asOfFirst = fill.evaluate(first.dateIso);
  assert.equal(asOfFirst.sessions[0].status, "full");
  assert.equal(asOfFirst.sessions[0].fullOn, first.dateIso);
  // First recorded date wins even against an earlier-dated later log.
  const lateFirst = starterEngine(fixtureConfig());
  lateFirst.logSession(fullLogEvent(first, "late", "2027-01-10"));
  lateFirst.logSession(fullLogEvent(first, "earlier", first.dateIso));
  assert.equal(lateFirst.evaluate(first.dateIso).sessions[0].status, "not-started");
  assert.equal(lateFirst.evaluate("2027-01-10").sessions[0].fullOn, "2027-01-10");
});

test("P2-1 reps 0 never counts as full; weight 0 still counts", () => {
  const config = fixtureConfig();
  const engine = starterEngine(config);
  const sessions = starterSessions(config);
  sessions.forEach((s, i) => engine.logSession({
    eventId: `zero-reps-${i + 1}`, type: "session_log", sessionId: s.sessionId,
    dateIso: s.dateIso,
    sets: s.slots.flatMap((slot) => [1, 2].map((setIndex) =>
      ({ slotId: slot.slotId, setIndex, reps: 0, weight: 10 }))),
  }));
  const result = engine.evaluate(sessions[17].dateIso);
  assert.equal(result.fullSessions, 0);
  assert.equal(result.completion.completed, false);
  const zeroWeight = starterEngine(fixtureConfig());
  const receipt = zeroWeight.logSession({
    eventId: "zero-weight", type: "session_log", sessionId: sessions[0].sessionId,
    dateIso: sessions[0].dateIso,
    sets: sessions[0].slots.flatMap((slot) => [1, 2].map((setIndex) =>
      ({ slotId: slot.slotId, setIndex, reps: 8, weight: 0 }))),
  });
  assert.equal(receipt.status, "full");
});

test("P2-2 flagship weeks monotonic, non-overlapping, no compression", () => {
  const flagship = (dayOffsets) => createProgramEngine(fixtureConfig(), {
    programId: "flagship", memberId: "m1", startDateIso: START,
    dayOffsets, durationMin: 30,
  });
  const tight = flagship([0, 1, 2]); // sessions Jan 4,5,6
  assert.throws(() => tight.prescribeWeek(2, "2027-01-04"), /backwards\/overlapping/);
  assert.throws(() => tight.prescribeWeek(2, "2027-01-07"), /compression/);
  assert.throws(() => tight.prescribeWeek(2, "2027-01-10"), /compression/);
  assert.equal(tight.prescribeWeek(2, "2027-01-11").sessions.length, 3);
  assert.throws(() => tight.prescribeWeek(3, "2027-01-11"), /backwards\/overlapping|compression/);
  // Any 3 offsets at weekly cadence stay allowed, incl. Sun -> Mon.
  const weekly = flagship([0, 2, 6]);
  assert.equal(weekly.prescribeWeek(2, "2027-01-11").sessions[0].dateIso, "2027-01-11");
  const lateWeek = flagship([4, 5, 6]);
  assert.equal(lateWeek.prescribeWeek(2, "2027-01-11").sessions[0].dateIso, "2027-01-15");
});

test("P2-3 adaptation parameters bounded numeric shapes, NaN impossible", () => {
  for (const badScale of [Number.NaN, Number.POSITIVE_INFINITY, 0, -1, 3, "1"]) {
    const config = clone(TEMPLATE_CONFIG);
    config.adaptation.levelParameters = {
      starting: { volumeScale: badScale, guidanceCopyKey: null },
    };
    assert.throws(() => validateTemplateConfig(config), /volumeScale/, String(badScale));
  }
  const authoredKey = clone(TEMPLATE_CONFIG);
  authoredKey.adaptation.levelParameters = {
    authored: { volumeScale: 1, guidanceCopyKey: null },
  };
  assert.throws(() => validateTemplateConfig(authoredKey), /unknown field/);
  const authoredCopy = clone(TEMPLATE_CONFIG);
  authoredCopy.adaptation.feedbackParameters = {
    "too-hard": { volumeScaleDelta: -0.1, guidanceCopyKey: "take-it-easy" },
  };
  assert.throws(() => validateTemplateConfig(authoredCopy), /registry-issued/);
  const missingNumeric = clone(TEMPLATE_CONFIG);
  missingNumeric.adaptation.feedbackParameters = {
    "too-hard": { guidanceCopyKey: null },
  };
  assert.throws(() => validateTemplateConfig(missingNumeric), /missing field/);
  const impliesShape = clone(TEMPLATE_CONFIG);
  impliesShape.adaptation.equipmentImplies = ["gym"];
  assert.throws(() => validateTemplateConfig(impliesShape), /must be an object/);
});

test("P2-4 engine deep-freezes/clones config; post-creation mutation inert", () => {
  const config = fixtureConfig();
  const options = {
    programId: "flagship", memberId: "m1", startDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  };
  const engine = createProgramEngine(config, options);
  config.programs.flagship.sessionTemplates.push.slots[0].sets = 99;
  config.logging.minRepsPerFullSet = 99;
  config.programs.flagship.schedule.minWeekStartGapDays = 1;
  options.dayOffsets[0] = 6;
  const week2 = engine.prescribeWeek(2, "2027-01-11");
  assert.equal(week2.sessions[0].dateIso, "2027-01-11");
  assert.equal(week2.sessions[0].slots[0].sets, 2);
  const first = engine.prescribedSessions()[0];
  assert.equal(engine.logSession(fullLogEvent(first, "full")).status, "full");
  // Mutating returned copies does not reach the engine either.
  first.slots[0].sets = 99;
  engine.completeness.trainable = false;
  assert.equal(engine.prescribedSessions()[0].slots[0].sets, 2);
  assert.equal(engine.evaluate(START).trainable, true);
  const invalid = fixtureConfig();
  invalid.copyStatus = "decided";
  assert.throws(() => createProgramEngine(invalid, {
    programId: "flagship", memberId: "m1", startDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  }), /copyStatus/);
});

test("P2-5 sellable fail-closed with named blockers until every gate closes", () => {
  const starter = templateCompleteness(fixtureConfig(), "starter",
    { starter: { priceMinor: 100, currency: "USD", status: "decided" } });
  assert.equal(starter.sellable, false);
  for (const blocker of ["starter-placement-open", "starter-completer-open",
    "copy-owed", "adaptation-parameters-owed", "measurement-protocol-owed",
    "access-basis-seam", "founder-eligibility-open", "claim-mechanics-open",
    "slot-count-placeholder", "synthetic-fixture-not-sellable"]) {
    assert.ok(starter.sellableBlockers.includes(blocker), blocker);
  }
  // Even an operating config with registry content, decided price,
  // complete adaptation, and measurement ids stays unsellable while
  // copy/access/founder/claim/trial/slot-count gates remain open.
  const operating = fixtureConfig();
  operating.configKind = "operating-template";
  const toRegistry = (value) => value.replace("fixture:", "reg:");
  for (const program of Object.values(operating.programs)) {
    for (const template of Object.values(program.sessionTemplates)) {
      for (const slot of template.slots) {
        slot.contentId = toRegistry(slot.contentId);
        slot.cueId = toRegistry(slot.cueId);
        slot.demoId = toRegistry(slot.demoId);
        slot.reps = toRegistry(slot.reps);
        slot.substitutes = slot.substitutes.map((sub) =>
          ({ ...sub, contentId: toRegistry(sub.contentId) }));
      }
    }
  }
  operating.measurement.protocolId = "reg:protocol:00000001";
  operating.measurement.laterCadence = "reg:cadence:00000001";
  operating.adaptation.levelParameters = Object.fromEntries(
    ["starting", "some-experience", "experienced"].map((id, i) =>
      [id, { volumeScale: 1, guidanceCopyKey: `reg:copy:0000000${i + 1}` }]));
  operating.adaptation.feedbackParameters = Object.fromEntries(
    ["too-hard", "about-right", "too-easy"].map((id, i) =>
      [id, { volumeScaleDelta: 0, guidanceCopyKey: `reg:copy:0000001${i}` }]));
  const priced = templateCompleteness(operating, "flagship",
    { flagship: { priceMinor: 100, currency: "USD", status: "decided" } });
  assert.equal(priced.synthetic, false);
  assert.equal(priced.contentPriceReady, true);
  assert.equal(priced.sellable, false);
  assert.deepEqual([...priced.sellableBlockers].sort(), [
    "access-basis-seam", "claim-mechanics-open", "copy-owed",
    "flagship-default-duration-open", "founder-eligibility-open",
    "slot-count-placeholder", "trial-relationship-gated-open",
  ]);
  // Degenerate price shapes rejected.
  assert.throws(() => resolvePrice(
    { flagship: { priceMinor: 0, currency: "USD", status: "decided" } }, "flagship"),
  /price 0 rejected/);
  assert.throws(() => resolvePrice(
    { flagship: { priceMinor: 100, currency: "authored-currency", status: "decided" } }, "flagship"),
  /ISO-style/);
  assert.throws(() => resolvePrice(
    { flagship: { priceMinor: null, currency: "USD", status: "open" } }, "flagship"),
  /must not carry/);
});

test("P3 day offsets are offsets from week start, not weekday ids", () => {
  const week = instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: "2027-01-06",
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  assert.deepEqual(week.sessions.map((s) => s.dateIso),
    ["2027-01-06", "2027-01-08", "2027-01-10"]);
  assert.deepEqual(week.sessions.map((s) => s.dayOffset), [0, 2, 4]);
  assert.deepEqual(week.dayOffsets, [0, 2, 4]);
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    days: [0, 2, 4], durationMin: 30,
  }), /unknown field/);
});

test("P3 adaptSession/fitDuration validate session shape", () => {
  const config = fixtureConfig();
  const week = instantiateWeek(config, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const session = week.sessions[0];
  const variants = [
    ["extra field", (s) => { s.copy = "invented"; }],
    ["missing field", (s) => { delete s.dayOffset; }],
    ["authored slotId", (s) => { s.slots[0].slotId = "push.barbell-squat"; }],
    ["wrong sessionId", (s) => { s.sessionId = "authored-session"; }],
    ["unknown kind", (s) => { s.kind = "arms"; }],
    ["slots truncated", (s) => { s.slots.pop(); }],
    ["slot extra field", (s) => { s.slots[0].exerciseName = "invented"; }],
    ["authored contentId", (s) => { s.slots[0].contentId = "barbell-squat"; }],
  ];
  for (const [name, mutate] of variants) {
    const bad = clone(session);
    mutate(bad);
    assert.throws(() => adaptSession(config, bad,
      { equipment: ["none"], level: "starting", feedback: null }), RangeError, name);
    assert.throws(() => fitDuration(config, bad, 30), RangeError, name);
  }
  assert.throws(() => adaptSession(config, session,
    { equipment: ["none", "none"], level: "starting", feedback: null }),
  /unique known equipment/);
  // Returned slots are copies; mutating them cannot reach the session.
  const fit = fitDuration(config, session, 60);
  fit.slots[0].sets = 99;
  assert.equal(session.slots[0].sets, 2);
});

test("P3 last-time empty sets never mask history; ties deterministic", () => {
  const history = [
    { slotId: "push.slot-1", dateIso: "2026-12-28", sets: [{ weight: 5, unit: "lb", reps: 6 }] },
    { slotId: "push.slot-1", dateIso: "2026-12-31", sets: [] },
    { slotId: "push.slot-1", dateIso: "2027-01-02", sets: [{ weight: null, unit: null, reps: null }] },
  ];
  const view = lastTimeView(history, "push.slot-1", START);
  assert.equal(view.dateIso, "2026-12-28");
  assert.equal(view.sets[0].weight, 5);
  const tieA = { slotId: "push.slot-1", dateIso: "2026-12-31", sets: [{ weight: 10, unit: "lb", reps: 8 }] };
  const tieB = { slotId: "push.slot-1", dateIso: "2026-12-31", sets: [{ weight: 20, unit: "lb", reps: 8 }] };
  assert.deepEqual(lastTimeView([tieA, tieB], "push.slot-1", START),
    lastTimeView([tieB, tieA], "push.slot-1", START));
  assert.throws(() => lastTimeView(
    [{ slotId: "push.slot-1", dateIso: START, sets: [{ weight: 1, unit: "authored-unit", reps: 1 }] }],
    "push.slot-1", START), /unit must be/);
  assert.throws(() => lastTimeView(
    [{ slotId: "push.slot-1", dateIso: START, sets: [{ weight: 1, unit: "lb", reps: 1.5 }] }],
    "push.slot-1", START), /reps must be/);
});

test("P3 synthetic labelling derived from config, not hardcoded", () => {
  assert.equal(isSyntheticConfig(TEMPLATE_CONFIG), false);
  assert.equal(isSyntheticConfig(fixtureConfig()), true);
  assert.equal(flagshipWeekScreen().synthetic, false);
  assert.equal(flagshipWeekScreen(fixtureConfig()).synthetic, true);
  assert.equal(gatedContentScreen().synthetic, false);
  assert.equal(gatedContentScreen(fixtureConfig()).synthetic, true);
});

test("P1-1 symbol/array-property/getter smuggling cannot bypass validation", () => {
  const symbolField = clone(TEMPLATE_CONFIG);
  symbolField.programs.flagship.founder[Symbol("extra")] = true;
  assert.throws(() => validateTemplateConfig(symbolField), /unknown field/);
  const arrayProp = clone(TEMPLATE_CONFIG);
  arrayProp.programs.flagship.durationsMin.priceMinor = 100;
  assert.throws(() => validateTemplateConfig(arrayProp), /durationsMin/);
  const slotsProp = clone(TEMPLATE_CONFIG);
  slotsProp.programs.flagship.sessionTemplates.push.slots.copy = "invented";
  // validateTemplateConfig strict-clones first, so the smuggled array
  // property rejects in the clone with its path named.
  assert.throws(() => validateTemplateConfig(slotsProp),
    /sessionTemplates\.push\.slots: array extra properties/);
  // A getter that flips after first read is snapshotted once by the
  // engine; the frozen snapshot is what gets validated and used.
  const config = fixtureConfig();
  let reads = 0;
  Object.defineProperty(config, "copyStatus", {
    enumerable: true,
    get() { reads += 1; return reads === 1 ? "owed" : "decided"; },
  });
  const engine = createProgramEngine(config, {
    programId: "flagship", memberId: "m1", startDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  assert.equal(engine.evaluate(START).trainable, true);
  assert.equal(engine.completeness.sellable, false);
});

test("P2 adaptSession names missing-content seam for every unfitted slot", () => {
  // Equipment seam open AND content owed: both seams named per slot.
  const week = instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const adapted = adaptSession(TEMPLATE_CONFIG, week.sessions[0], {
    equipment: ["none"], level: "starting", feedback: null,
  });
  for (const slot of adapted.slots) {
    assert.equal(slot.fittedContentId, null);
    assert.ok(slot.seams.includes(`${slot.slotId}.contentId`), slot.slotId);
    assert.ok(slot.seams.includes(`${slot.slotId}.equipment`), slot.slotId);
    assert.ok(adapted.seams.includes(`${slot.slotId}.contentId`), slot.slotId);
  }
  // Equipment fits but content is still owed: unfitted, content seam
  // named, no silent null.
  const equipmentOnly = clone(TEMPLATE_CONFIG);
  for (const slot of equipmentOnly.programs.flagship.sessionTemplates.push.slots) {
    slot.equipment = "none";
  }
  const week2 = instantiateWeek(equipmentOnly, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const adapted2 = adaptSession(equipmentOnly, week2.sessions[0], {
    equipment: ["none"], level: "starting", feedback: null,
  });
  for (const slot of adapted2.slots) {
    assert.equal(slot.fittedContentId, null);
    assert.deepEqual(slot.seams, [`${slot.slotId}.contentId`]);
  }
  // Content present, equipment unavailable, no substitute: unfitted
  // with the substitutes seam named.
  const contentOnly = clone(TEMPLATE_CONFIG);
  contentOnly.programs.flagship.sessionTemplates.push.slots[0].contentId =
    "reg:content:0123abcd";
  contentOnly.programs.flagship.sessionTemplates.push.slots[0].equipment = "gym";
  const week3 = instantiateWeek(contentOnly, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const adapted3 = adaptSession(contentOnly, week3.sessions[0], {
    equipment: ["none"], level: "starting", feedback: null,
  });
  assert.equal(adapted3.slots[0].fittedContentId, null);
  assert.deepEqual(adapted3.slots[0].seams, ["push.slot-1.substitutes"]);
});

test("P3 session tied to config template in adapt/fit or rejected", () => {
  const fixture = fixtureConfig();
  const fixtureWeek = instantiateWeek(fixture, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const realWeek = instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const inputs = { equipment: ["none"], level: "starting", feedback: null };
  // Synthetic session under operating config, and vice versa.
  assert.throws(() => adaptSession(TEMPLATE_CONFIG, fixtureWeek.sessions[0], inputs),
    /must match the config template/);
  assert.throws(() => fitDuration(TEMPLATE_CONFIG, fixtureWeek.sessions[0], 30),
    /must match the config template/);
  assert.throws(() => adaptSession(fixture, realWeek.sessions[0], inputs),
    /must match the config template/);
  assert.throws(() => fitDuration(fixture, realWeek.sessions[0], 30),
    /must match the config template/);
  // Registry-id session under a synthetic config.
  const reg = clone(TEMPLATE_CONFIG);
  reg.programs.flagship.sessionTemplates.push.slots[0].contentId = "reg:content:0123abcd";
  const regWeek = instantiateWeek(reg, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  assert.throws(() => adaptSession(fixture, regWeek.sessions[0], inputs),
    /must match the config template/);
  // Content swapped between slots no longer matches the template.
  const swapped = clone(fixtureWeek.sessions[0]);
  [swapped.slots[0].contentId, swapped.slots[1].contentId] =
    [swapped.slots[1].contentId, swapped.slots[0].contentId];
  assert.throws(() => adaptSession(fixture, swapped, inputs),
    /must match the config template/);
  assert.throws(() => fitDuration(fixture, swapped, 30),
    /must match the config template/);
  // Kind/session-number mismatch: push is session 1, never 2.
  const wrongNumber = clone(fixtureWeek.sessions[0]);
  wrongNumber.sessionNumber = 2;
  wrongNumber.sessionId = "flagship-w1-push-2";
  assert.throws(() => adaptSession(fixture, wrongNumber, inputs),
    /kind\/sessionNumber mismatch/);
  assert.throws(() => fitDuration(fixture, wrongNumber, 30),
    /kind\/sessionNumber mismatch/);
  // Core-required: all-optional slots rejected.
  const noCore = clone(fixtureWeek.sessions[0]);
  for (const slot of noCore.slots) slot.priority = "optional";
  assert.throws(() => adaptSession(fixture, noCore, inputs), /core slot required/);
  assert.throws(() => fitDuration(fixture, noCore, 30), /core slot required/);
});

test("P3 array/symbol props on equipmentImplies.gym and clone-first entry points reject", () => {
  const gymProp = clone(TEMPLATE_CONFIG);
  gymProp.adaptation.equipmentImplies.gym.priceMinor = 100;
  assert.throws(() => validateTemplateConfig(gymProp), /equipmentImplies\.gym/);
  const gymSymbol = clone(TEMPLATE_CONFIG);
  gymSymbol.adaptation.equipmentImplies.gym[Symbol("extra")] = true;
  assert.throws(() => validateTemplateConfig(gymSymbol), /equipmentImplies\.gym/);
  assert.throws(() => templateCompleteness(gymSymbol, "flagship"), /array extra|unknown field|equipmentImplies/);
  // Clone-first config entry points reject symbol/array props instead
  // of silently dropping them in the clone.
  const symbolConfig = clone(TEMPLATE_CONFIG);
  symbolConfig.programs.flagship.founder[Symbol("extra")] = true;
  assert.throws(() => templateCompleteness(symbolConfig, "flagship"), /unknown field/);
  assert.throws(() => baselineRetestSeam(symbolConfig, "flagship", START), /unknown field/);
  assert.throws(() => accessView(symbolConfig, "flagship", {}), /unknown field/);
  assert.throws(() => scheduleAssessment(symbolConfig, "flagship", [0, 2, 4]), /unknown field/);
  assert.throws(() => createProgramEngine(symbolConfig, {
    programId: "flagship", memberId: "m1", startDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  }), /unknown field/);
  const arrayConfig = clone(TEMPLATE_CONFIG);
  arrayConfig.programs.flagship.durationsMin.priceMinor = 100;
  assert.throws(() => templateCompleteness(arrayConfig, "flagship"), /array extra/);
  assert.throws(() => instantiateWeek(arrayConfig, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  }), /array extra/);
  // Clone-first options/inputs/session/history/price/event props.
  const fixture = fixtureConfig();
  const week = instantiateWeek(fixture, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const session = week.sessions[0];
  const symbolSession = clone(session);
  symbolSession.slots[0][Symbol("extra")] = true;
  assert.throws(() => adaptSession(fixture, symbolSession,
    { equipment: ["none"], level: "starting", feedback: null }), /unknown field/);
  assert.throws(() => fitDuration(fixture, symbolSession, 30), /unknown field/);
  const equipmentProp = ["none"];
  equipmentProp.copy = "invented";
  assert.throws(() => adaptSession(fixture, session,
    { equipment: equipmentProp, level: "starting", feedback: null }), /array extra/);
  const offsetsProp = [0, 2, 4];
  offsetsProp[Symbol("extra")] = true;
  assert.throws(() => instantiateWeek(fixture, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: offsetsProp, durationMin: 30,
  }), /array extra/);
  assert.throws(() => createProgramEngine(fixture, {
    programId: "flagship", memberId: "m1", startDateIso: START,
    dayOffsets: offsetsProp, durationMin: 30,
  }), /array extra/);
  const historyEntry = { slotId: "push.slot-1", dateIso: START, sets: [{ weight: 1, unit: "lb", reps: 1 }] };
  historyEntry.sets.copy = "invented";
  assert.throws(() => lastTimeView([historyEntry], "push.slot-1", START), /array extra/);
  const priceResult = { priceMinor: 100, currency: "USD", status: "decided" };
  priceResult[Symbol("extra")] = true;
  assert.throws(() => resolvePrice({ flagship: priceResult }, "flagship"), /unknown field/);
  const engine = starterEngine();
  const sessions = engine.prescribedSessions();
  const event = fullLogEvent(sessions[0], "symbol-event");
  event.sets[Symbol("extra")] = true;
  assert.throws(() => engine.logSession(event), /array extra/);
});

test("P3 last-time canonical tie-break is key-order independent", () => {
  const a = { slotId: "push.slot-1", dateIso: "2026-12-31", sets: [{ weight: 10, unit: "lb", reps: 8 }] };
  const b = { slotId: "push.slot-1", dateIso: "2026-12-31", sets: [{ weight: 10, unit: "lb", reps: 9 }] };
  const bReordered = { sets: [{ reps: 9, unit: "lb", weight: 10 }], dateIso: "2026-12-31", slotId: "push.slot-1" };
  const aReordered = { dateIso: "2026-12-31", slotId: "push.slot-1", sets: [{ reps: 8, weight: 10, unit: "lb" }] };
  assert.deepEqual(lastTimeView([a, b], "push.slot-1", START),
    lastTimeView([bReordered, aReordered], "push.slot-1", START));
  assert.deepEqual(lastTimeView([a, b], "push.slot-1", START).sets,
    [{ weight: 10, unit: "lb", reps: 9 }]);
});

test("P3 view-model titles derived from config synthetic state", () => {
  assert.match(flagshipWeekScreen().title, /real template state/);
  assert.match(flagshipWeekScreen(fixtureConfig()).title, /synthetic fixture/);
  assert.doesNotMatch(flagshipWeekScreen(fixtureConfig()).title, /real/);
  assert.match(gatedContentScreen().title, /real config/);
  assert.match(gatedContentScreen(fixtureConfig()).title, /synthetic fixture/);
  assert.doesNotMatch(gatedContentScreen(fixtureConfig()).title, /real/);
  for (const screen of screens()) {
    if (screen.synthetic) assert.match(screen.title, /synthetic fixture/, screen.id);
    else assert.doesNotMatch(screen.title, /synthetic/, screen.id);
  }
});

test("P3 baseline status not ready when cadence/protocol incomplete", () => {
  const protocolOnly = clone(TEMPLATE_CONFIG);
  protocolOnly.measurement.protocolId = "reg:protocol:0123abcd";
  assert.equal(baselineRetestSeam(protocolOnly, "flagship", START).status, "seam-owed");
  const cadenceOnly = clone(TEMPLATE_CONFIG);
  cadenceOnly.measurement.laterCadence = "reg:cadence:0123abcd";
  assert.equal(baselineRetestSeam(cadenceOnly, "flagship", START).status, "seam-owed");
  const both = clone(TEMPLATE_CONFIG);
  both.measurement.protocolId = "reg:protocol:0123abcd";
  both.measurement.laterCadence = "reg:cadence:0123abcd";
  assert.equal(baselineRetestSeam(both, "flagship", START).status, "ready");
});

test("P3 substitute contentId uniqueness vs all slots/substitutes", () => {
  const push = (c) => c.programs.flagship.sessionTemplates.push.slots;
  // Substitute reusing another slot's contentId.
  const vsSlot = fixtureConfig();
  vsSlot.programs.flagship.sessionTemplates.pull.slots[0].substitutes =
    [{ contentId: push(vsSlot)[1].contentId, equipment: "none" }];
  assert.throws(() => validateTemplateConfig(vsSlot), /duplicate contentId/);
  // Substitute reusing a Starter slot's contentId (cross-program).
  const vsStarter = fixtureConfig();
  vsStarter.programs.flagship.sessionTemplates.pull.slots[0].substitutes =
    [{ contentId: vsStarter.programs.starter.sessionTemplates.starter.slots[0].contentId, equipment: "none" }];
  assert.throws(() => validateTemplateConfig(vsStarter), /duplicate contentId/);
  // Substitute reusing another slot's substitute contentId.
  const vsSubstitute = fixtureConfig();
  vsSubstitute.programs.flagship.sessionTemplates.pull.slots[0].substitutes =
    [{ contentId: push(vsSubstitute)[0].substitutes[0].contentId, equipment: "none" }];
  assert.throws(() => validateTemplateConfig(vsSubstitute), /duplicate contentId/);
  // Slot contentId reusing an earlier substitute's contentId.
  const slotVsSubstitute = fixtureConfig();
  slotVsSubstitute.programs.flagship.sessionTemplates.pull.slots[0].contentId =
    push(slotVsSubstitute)[0].substitutes[0].contentId;
  assert.throws(() => validateTemplateConfig(slotVsSubstitute), /duplicate contentId/);
});

test("decision queue: fill-missing completion backdated, owed before completer pricing", () => {
  const entry = DECISION_QUEUE.find((d) => d.id === "fill-missing-completion-date");
  assert.ok(entry, "fill-missing-completion-date decision recorded");
  assert.notEqual(entry.status, "decided");
  assert.match(entry.note, /backdated/);
  assert.match(entry.note, /first recorded log date/);
  assert.match(entry.note, /owed before completer pricing/);
  // Behaviour the note describes: filling missing weight later
  // completes Starter as of the 18th session's first log date.
  const engine = starterEngine();
  const sessions = engine.prescribedSessions();
  sessions.slice(0, 17).forEach((s, i) => engine.logSession(fullLogEvent(s, `fill-${i + 1}`)));
  const last = sessions[17];
  engine.logSession({
    eventId: "fill-partial", type: "session_log", sessionId: last.sessionId,
    dateIso: last.dateIso,
    sets: last.slots.flatMap((slot) => Array.from({ length: slot.sets }, (_, i) => ({
      slotId: slot.slotId, setIndex: i + 1, reps: 8, weight: null,
    }))),
  });
  engine.logSession({
    eventId: "fill-weight", type: "session_log", sessionId: last.sessionId,
    dateIso: "2027-03-01",
    sets: last.slots.flatMap((slot) => Array.from({ length: slot.sets }, (_, i) => ({
      slotId: slot.slotId, setIndex: i + 1, reps: null, weight: 10,
    }))),
  });
  const result = engine.evaluate("2027-03-01");
  assert.equal(result.completion.completed, true);
  assert.equal(result.completion.completedOn, last.dateIso); // backdated
});

test("P2 isSyntheticConfig snapshots once: flipping configKind getter cannot mislabel", () => {
  // Fixture ids with a configKind getter that flips to operating
  // after its first read: the single snapshot read is the validated
  // label, so the fixture can never be reported as operating.
  const fixture = fixtureConfig();
  let fixtureReads = 0;
  Object.defineProperty(fixture, "configKind", {
    enumerable: true,
    get() {
      fixtureReads += 1;
      return fixtureReads === 1 ? "synthetic-fixture" : "operating-template";
    },
  });
  assert.equal(isSyntheticConfig(fixture), true);
  assert.equal(fixtureReads, 1);
  // Reverse flip: operating config cannot be reported synthetic.
  const operating = clone(TEMPLATE_CONFIG);
  let operatingReads = 0;
  Object.defineProperty(operating, "configKind", {
    enumerable: true,
    get() {
      operatingReads += 1;
      return operatingReads === 1 ? "operating-template" : "synthetic-fixture";
    },
  });
  assert.equal(isSyntheticConfig(operating), false);
  assert.equal(operatingReads, 1);
});

test("P2 screens snapshot config once: mutating configKind+programs getter cannot contradict", () => {
  // Both getters flip together after their first read, so every
  // individual snapshot is a valid config — but a screen that
  // re-snapshotted per subcall could mix them (synthetic-fixture
  // trainable content under a real-template label, or vice versa).
  // Each screen must snapshot ONCE at entry: the first-read state
  // is the whole screen, and each getter is read exactly once.
  const mutatingConfig = (firstSynthetic) => {
    const fixturePrograms = fixtureConfig().programs;
    const operatingPrograms = clone(TEMPLATE_CONFIG).programs;
    const config = clone(TEMPLATE_CONFIG);
    const reads = { configKind: 0, programs: 0 };
    const syntheticOn = (read) => (read === 1) === firstSynthetic;
    Object.defineProperty(config, "configKind", {
      enumerable: true,
      get() {
        reads.configKind += 1;
        return syntheticOn(reads.configKind)
          ? "synthetic-fixture" : "operating-template";
      },
    });
    Object.defineProperty(config, "programs", {
      enumerable: true,
      get() {
        reads.programs += 1;
        return syntheticOn(reads.programs) ? fixturePrograms : operatingPrograms;
      },
    });
    return { config, reads };
  };
  const line = (screen, key) => screen.lines.find(([k]) => k === key)?.[1];

  // Flagship week, synthetic first: labelled synthetic AND trainable.
  let mutating = mutatingConfig(true);
  let screen = flagshipWeekScreen(mutating.config);
  assert.equal(screen.synthetic, true);
  assert.match(screen.title, /synthetic fixture/);
  assert.equal(screen.badge, "trainable");
  assert.equal(line(screen, "Content"), "Synthetic fixture ids fill every seam");
  assert.deepEqual(mutating.reads, { configKind: 1, programs: 1 });

  // Flagship week, operating first: real label AND not trainable —
  // never the contradictory real/trainable screen.
  mutating = mutatingConfig(false);
  screen = flagshipWeekScreen(mutating.config);
  assert.equal(screen.synthetic, false);
  assert.match(screen.title, /real template state/);
  assert.equal(screen.badge, "not trainable / not sellable");
  assert.equal(line(screen, "Content"), "Seam: exercise content, cues, demos owed");
  assert.deepEqual(mutating.reads, { configKind: 1, programs: 1 });

  // Gated content, synthetic first: labelled synthetic AND trainable.
  mutating = mutatingConfig(true);
  screen = gatedContentScreen(mutating.config);
  assert.equal(screen.synthetic, true);
  assert.match(screen.title, /synthetic fixture/);
  assert.equal(line(screen, "Flagship trainable"), "true");
  assert.equal(line(screen, "Starter trainable"), "true");
  assert.deepEqual(mutating.reads, { configKind: 1, programs: 1 });

  // Gated content, operating first: real label AND not trainable.
  mutating = mutatingConfig(false);
  screen = gatedContentScreen(mutating.config);
  assert.equal(screen.synthetic, false);
  assert.match(screen.title, /real config/);
  assert.equal(line(screen, "Flagship trainable"), "false");
  assert.equal(line(screen, "Starter trainable"), "false");
  assert.deepEqual(mutating.reads, { configKind: 1, programs: 1 });
});

test("P3 clonePlain rejects __proto__ at every clone-first entry point", () => {
  const withProto = (obj, value = null) => {
    Object.defineProperty(obj, "__proto__", { value, enumerable: true });
    return obj;
  };
  const protoError = /unknown field "__proto__" rejected/;
  const fixture = fixtureConfig();
  const week = instantiateWeek(fixture, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  });
  const session = week.sessions[0];
  const inputs = { equipment: ["none"], level: "starting", feedback: null };
  // Config entries (top-level and nested; null is the value that
  // previously slipped through by setting the clone's prototype).
  const nestedProtoConfig = clone(TEMPLATE_CONFIG);
  withProto(nestedProtoConfig.programs.flagship.founder);
  const topProtoConfig = withProto(clone(TEMPLATE_CONFIG), { polluted: true });
  for (const badConfig of [nestedProtoConfig, topProtoConfig]) {
    assert.throws(() => validateTemplateConfig(badConfig), protoError);
    assert.throws(() => frozenConfigSnapshot(badConfig), protoError);
    assert.throws(() => templateCompleteness(badConfig, "flagship"), protoError);
    assert.throws(() => isSyntheticConfig(badConfig), protoError);
    assert.throws(() => baselineRetestSeam(badConfig, "flagship", START), protoError);
    assert.throws(() => scheduleAssessment(badConfig, "flagship", [0, 2, 4]), protoError);
    assert.throws(() => accessView(badConfig, "flagship", {}), protoError);
    assert.throws(() => instantiateWeek(badConfig, {
      programId: "flagship", weekIndex: 1, weekStartDateIso: START,
      dayOffsets: [0, 2, 4], durationMin: 30,
    }), protoError);
    assert.throws(() => adaptSession(badConfig, session, inputs), protoError);
    assert.throws(() => fitDuration(badConfig, session, 30), protoError);
    assert.throws(() => createProgramEngine(badConfig, {
      programId: "flagship", memberId: "m1", startDateIso: START,
      dayOffsets: [0, 2, 4], durationMin: 30,
    }), protoError);
  }
  // Options / session / inputs entries.
  assert.throws(() => instantiateWeek(fixture, withProto({
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  })), protoError);
  assert.throws(() => adaptSession(fixture, withProto(clone(session)), inputs), protoError);
  assert.throws(() => fitDuration(fixture, withProto(clone(session)), 30), protoError);
  const nestedProtoSession = clone(session);
  withProto(nestedProtoSession.slots[0], { polluted: true });
  assert.throws(() => adaptSession(fixture, nestedProtoSession, inputs), protoError);
  assert.throws(() => fitDuration(fixture, nestedProtoSession, 30), protoError);
  assert.throws(() => adaptSession(fixture, session, withProto(clone(inputs))), protoError);
  assert.throws(() => accessView(TEMPLATE_CONFIG, "flagship",
    withProto({ ownership: true, membership: false, trial: null })), protoError);
  // History entry and nested set entries.
  assert.throws(() => lastTimeView([withProto({
    slotId: "push.slot-1", dateIso: START,
    sets: [{ weight: 1, unit: "lb", reps: 1 }],
  })], "push.slot-1", START), protoError);
  assert.throws(() => lastTimeView([{
    slotId: "push.slot-1", dateIso: START,
    sets: [withProto({ weight: 1, unit: "lb", reps: 1 })],
  }], "push.slot-1", START), protoError);
  // Price resolver result entry (any value, incl. Object.prototype).
  assert.throws(() => resolvePrice({ flagship: withProto(
    { priceMinor: 100, currency: "USD", status: "decided" }, Object.prototype) },
  "flagship"), protoError);
  // Engine options and log event / nested logged set entries.
  assert.throws(() => createProgramEngine(fixture, withProto({
    programId: "flagship", memberId: "m1", startDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  })), protoError);
  const engine = starterEngine();
  const sessions = engine.prescribedSessions();
  assert.throws(() => engine.logSession(
    withProto(fullLogEvent(sessions[0], "proto-event"))), protoError);
  const nestedProtoEvent = fullLogEvent(sessions[0], "proto-set-event");
  withProto(nestedProtoEvent.sets[0]);
  assert.throws(() => engine.logSession(nestedProtoEvent), protoError);
  // A rejected event consumes no event id, and nothing polluted
  // Object.prototype along the way.
  assert.equal(engine.logSession(fullLogEvent(sessions[0], "proto-event")).status, "full");
  assert.equal({}.polluted, undefined);
});

test("P3 -0 weight is normalized to +0 in last-time view and logging", () => {
  const view = lastTimeView([{
    slotId: "push.slot-1", dateIso: "2026-12-31",
    sets: [{ weight: -0, unit: "lb", reps: 8 }],
  }], "push.slot-1", START);
  assert.equal(Object.is(view.sets[0].weight, 0), true);
  assert.equal(Object.is(view.sets[0].weight, -0), false);
  assert.deepEqual(view.sets, [{ weight: 0, unit: "lb", reps: 8 }]);
  // Same-date -0 vs +0 entries tie identically after normalization,
  // independent of input order.
  const negZero = { slotId: "push.slot-1", dateIso: "2026-12-31", sets: [{ weight: -0, unit: "lb", reps: 8 }] };
  const posZero = { slotId: "push.slot-1", dateIso: "2026-12-31", sets: [{ weight: 0, unit: "lb", reps: 8 }] };
  assert.deepEqual(lastTimeView([negZero, posZero], "push.slot-1", START),
    lastTimeView([posZero, negZero], "push.slot-1", START));
  // Engine logging: -0 weight is a logged zero and counts toward
  // full, including when it fills a missing weight later.
  const engine = starterEngine();
  const sessions = engine.prescribedSessions();
  const receipt = engine.logSession({
    eventId: "neg-zero-weight", type: "session_log",
    sessionId: sessions[0].sessionId, dateIso: sessions[0].dateIso,
    sets: sessions[0].slots.flatMap((slot) => [1, 2].map((setIndex) =>
      ({ slotId: slot.slotId, setIndex, reps: 8, weight: -0 }))),
  });
  assert.equal(receipt.status, "full");
  const fill = starterEngine();
  fill.logSession({
    eventId: "neg-zero-reps-only", type: "session_log",
    sessionId: sessions[0].sessionId, dateIso: sessions[0].dateIso,
    sets: sessions[0].slots.flatMap((slot) => [1, 2].map((setIndex) =>
      ({ slotId: slot.slotId, setIndex, reps: 8, weight: null }))),
  });
  const filled = fill.logSession({
    eventId: "neg-zero-fill", type: "session_log",
    sessionId: sessions[0].sessionId, dateIso: sessions[0].dateIso,
    sets: sessions[0].slots.flatMap((slot) => [1, 2].map((setIndex) =>
      ({ slotId: slot.slotId, setIndex, reps: null, weight: -0 }))),
  });
  assert.equal(filled.status, "full");
});

test("F1 validateTemplateConfig snapshots once, validates frozen snapshot, returns it", () => {
  // Exact checker sequence: configKind+programs getters flip together
  // after their first read, so each individual state is a valid
  // config but a multi-read validation mixes them (previously
  // configKind read 4-5x, programs 5-6x, and the mixture passed).
  // The single snapshot is the whole validation: first-read state,
  // each getter read exactly once, frozen snapshot returned.
  const mutatingConfig = (configKindFirstSynthetic, programsFirstSynthetic) => {
    const fixturePrograms = fixtureConfig().programs;
    const operatingPrograms = clone(TEMPLATE_CONFIG).programs;
    const config = clone(TEMPLATE_CONFIG);
    const reads = { configKind: 0, programs: 0 };
    Object.defineProperty(config, "configKind", {
      enumerable: true,
      get() {
        reads.configKind += 1;
        return (reads.configKind === 1) === configKindFirstSynthetic
          ? "synthetic-fixture" : "operating-template";
      },
    });
    Object.defineProperty(config, "programs", {
      enumerable: true,
      get() {
        reads.programs += 1;
        return (reads.programs === 1) === programsFirstSynthetic
          ? fixturePrograms : operatingPrograms;
      },
    });
    return { config, reads };
  };
  for (const firstSynthetic of [true, false]) {
    const { config, reads } = mutatingConfig(firstSynthetic, firstSynthetic);
    const snapshot = validateTemplateConfig(config);
    assert.deepEqual(reads, { configKind: 1, programs: 1 });
    assert.notEqual(snapshot, config);
    assert.equal(snapshot.configKind,
      firstSynthetic ? "synthetic-fixture" : "operating-template");
    assert.equal(
      snapshot.programs.flagship.sessionTemplates.push.slots[0].contentId === null,
      !firstSynthetic);
    assert.equal(Object.isFrozen(snapshot), true);
    assert.equal(Object.isFrozen(snapshot.programs.flagship), true);
    assert.equal(Object.isFrozen(
      snapshot.programs.flagship.sessionTemplates.push.slots), true);
    assert.equal(Object.isFrozen(
      snapshot.programs.flagship.sessionTemplates.push.slots[0]), true);
  }
  // First-read mixtures throw: neither mixed state validates, even
  // though the flipped second read would be a valid config.
  let mutating = mutatingConfig(true, false); // synthetic label, operating programs
  assert.throws(() => validateTemplateConfig(mutating.config), /synthetic-fixture/);
  assert.deepEqual(mutating.reads, { configKind: 1, programs: 1 });
  mutating = mutatingConfig(false, true); // operating label, fixture programs
  assert.throws(() => validateTemplateConfig(mutating.config),
    /fixture seam ids require configKind synthetic-fixture/);
  assert.deepEqual(mutating.reads, { configKind: 1, programs: 1 });
  // copyStatus decided -> owed previously passed on the second read;
  // the first-read state is invalid and throws, read once. The
  // reverse flip validates the first-read owed state, read once.
  for (const [first, second, shouldThrow] of [
    ["decided", "owed", true], ["owed", "decided", false],
  ]) {
    const config = clone(TEMPLATE_CONFIG);
    let reads = 0;
    Object.defineProperty(config, "copyStatus", {
      enumerable: true,
      get() { reads += 1; return reads === 1 ? first : second; },
    });
    if (shouldThrow) {
      assert.throws(() => validateTemplateConfig(config), /copyStatus must stay/);
    } else {
      assert.equal(validateTemplateConfig(config).copyStatus, "owed");
    }
    assert.equal(reads, 1);
  }
  // Nested seam getter: registry id flipping to fixture id under
  // operating config validates the first read once; fixture id
  // flipping to registry throws on the first read once.
  for (const [first, second, shouldThrow] of [
    ["reg:content:0123abcd", "fixture:content:0123abcd", false],
    ["fixture:content:0123abcd", "reg:content:0123abcd", true],
  ]) {
    const config = clone(TEMPLATE_CONFIG);
    let reads = 0;
    Object.defineProperty(
      config.programs.flagship.sessionTemplates.push.slots[0], "contentId", {
        enumerable: true,
        get() { reads += 1; return reads === 1 ? first : second; },
      });
    if (shouldThrow) {
      assert.throws(() => validateTemplateConfig(config),
        /fixture seam ids require configKind synthetic-fixture/);
    } else {
      assert.equal(validateTemplateConfig(config)
        .programs.flagship.sessionTemplates.push.slots[0].contentId, first);
    }
    assert.equal(reads, 1);
  }
  // Returned snapshot is the validated state: deep-equal to the
  // input, frozen against mutation, and inert to later mutation of
  // the caller's config. Ignoring the return stays valid API use.
  const config = clone(TEMPLATE_CONFIG);
  const snapshot = validateTemplateConfig(config);
  assert.deepEqual(snapshot, TEMPLATE_CONFIG);
  assert.throws(() => { snapshot.copyStatus = "decided"; }, TypeError);
  config.copyStatus = "decided";
  config.programs.flagship.sessionTemplates.push.slots[0].contentId =
    "reg:content:0123abcd";
  assert.equal(snapshot.copyStatus, "owed");
  assert.equal(snapshot.programs.flagship.sessionTemplates.push.slots[0].contentId, null);
  validateTemplateConfig(TEMPLATE_CONFIG);
});

test("F2 scheduleAssessment strict-clones dayOffsets once before validate/use", () => {
  // Exact checker sequences: element getters flip after first read.
  // Valid -> duplicate previously assessed [0,0,0] with negative
  // rest gaps (each element read 3x); valid -> out-of-range threw on
  // a later read. The first-read list is the whole assessment.
  const flippingOffsets = (first, rest) => {
    const reads = [0, 0, 0];
    const offsets = [0, 0, 0];
    first.forEach((value, i) => {
      Object.defineProperty(offsets, i, {
        enumerable: true,
        get() { reads[i] += 1; return reads[i] === 1 ? first[i] : rest[i]; },
      });
    });
    return { offsets, reads };
  };
  for (const [first, rest] of [
    [[0, 2, 4], [0, 0, 0]],
    [[0, 2, 4], [0, 2, 9]],
    [[4, 0, 2], [0, 0, 0]],
  ]) {
    const { offsets, reads } = flippingOffsets(first, rest);
    const result = scheduleAssessment(TEMPLATE_CONFIG, "flagship", offsets);
    assert.deepEqual(result.dayOffsets, [0, 2, 4]);
    assert.deepEqual(result.gaps.map((g) => g.restDays), [1, 1, 2]);
    assert.equal(result.recommendationMet, true);
    assert.deepEqual(reads, [1, 1, 1]);
  }
  // First-read invalid lists throw even though the flipped second
  // read would be valid, each element read exactly once.
  for (const [first, rest] of [
    [[0, 0, 4], [0, 2, 4]],
    [[0, 2, 9], [0, 2, 4]],
  ]) {
    const { offsets, reads } = flippingOffsets(first, rest);
    assert.throws(() => scheduleAssessment(TEMPLATE_CONFIG, "flagship", offsets),
      /dayOffsets must be any 3 unique day offsets in 0\.\.6/);
    assert.deepEqual(reads, [1, 1, 1]);
  }
  // Strict clone: extra/symbol properties and holes on the list
  // itself reject, never silently dropped before assessment.
  const extraProp = [0, 2, 4];
  extraProp.copy = "invented";
  assert.throws(() => scheduleAssessment(TEMPLATE_CONFIG, "flagship", extraProp),
    /dayOffsets: array extra properties/);
  const symbolProp = [0, 2, 4];
  symbolProp[Symbol("extra")] = true;
  assert.throws(() => scheduleAssessment(TEMPLATE_CONFIG, "flagship", symbolProp),
    /dayOffsets: array extra properties/);
  const protoProp = [0, 2, 4];
  Object.defineProperty(protoProp, "__proto__", { value: null, enumerable: true });
  assert.throws(() => scheduleAssessment(TEMPLATE_CONFIG, "flagship", protoProp),
    /dayOffsets: array extra properties/);
  assert.throws(() => scheduleAssessment(TEMPLATE_CONFIG, "flagship", [0, , 4]),
    /dayOffsets: array extra properties\/holes/);
  assert.throws(() => scheduleAssessment(TEMPLATE_CONFIG, "starter", [0, 0, 4]),
    /dayOffsets must be any 3 unique/);
});

test("audit: other exported entries snapshot multi-read inputs once", () => {
  // Engine options: programId/memberId/dayOffsets getters flip after
  // first read. Previously options fields were read for the missing
  // check and again in the clone (flagship -> starter built a
  // starter engine; "" -> "m1" passed the member check).
  const flippingOptions = (field, first, rest) => {
    const options = {
      programId: "flagship", memberId: "m1", startDateIso: START,
      dayOffsets: [0, 2, 4], durationMin: 30,
    };
    let reads = 0;
    Object.defineProperty(options, field, {
      enumerable: true,
      get() { reads += 1; return reads === 1 ? first : rest; },
    });
    return { options, reads: () => reads };
  };
  let flipping = flippingOptions("programId", "flagship", "starter");
  assert.equal(createProgramEngine(fixtureConfig(), flipping.options).programId, "flagship");
  assert.equal(flipping.reads(), 1);
  flipping = flippingOptions("programId", "starter", "flagship");
  assert.equal(createProgramEngine(fixtureConfig(), flipping.options).programId, "starter");
  assert.equal(flipping.reads(), 1);
  flipping = flippingOptions("memberId", "", "m1");
  assert.throws(() => createProgramEngine(fixtureConfig(), flipping.options),
    /memberId must be a non-empty string/);
  assert.equal(flipping.reads(), 1);
  flipping = flippingOptions("memberId", "m1", "");
  assert.equal(createProgramEngine(fixtureConfig(), flipping.options).memberId, "m1");
  assert.equal(flipping.reads(), 1);
  const offsetReads = [0, 0, 0];
  const flippingDayOffsets = [0, 0, 0];
  [0, 2, 4].forEach((value, i) => {
    Object.defineProperty(flippingDayOffsets, i, {
      enumerable: true,
      get() { offsetReads[i] += 1; return offsetReads[i] === 1 ? value : 0; },
    });
  });
  const engine = createProgramEngine(fixtureConfig(), {
    programId: "flagship", memberId: "m1", startDateIso: START,
    dayOffsets: flippingDayOffsets, durationMin: 30,
  });
  assert.deepEqual(engine.prescribedSessions().map((s) => s.dateIso),
    ["2027-01-04", "2027-01-06", "2027-01-08"]);
  assert.deepEqual(offsetReads, [1, 1, 1]);

  // Field-list utilities snapshot obj and list once and return the
  // snapshot: a flipping allowed element or value getter is read
  // once, and the returned value is the validated read.
  let allowedReads = 0;
  const allowed = ["a", "b"];
  Object.defineProperty(allowed, 0, {
    enumerable: true,
    get() { allowedReads += 1; return allowedReads === 1 ? "a" : "zzz"; },
  });
  const rejected = rejectUnknown({ a: 1, b: 2 }, allowed, "x");
  assert.deepEqual(rejected, { a: 1, b: 2 });
  assert.equal(allowedReads, 1);
  let valueReads = 0;
  const valueObj = {};
  Object.defineProperty(valueObj, "a", {
    enumerable: true,
    get() { valueReads += 1; return valueReads === 1 ? 1 : undefined; },
  });
  const exact = requireExactFields(valueObj, ["a"], "x");
  assert.notEqual(exact, valueObj);
  assert.equal(exact.a, 1);
  assert.equal(valueReads, 1);
  let missingReads = 0;
  const missingObj = {};
  Object.defineProperty(missingObj, "a", {
    enumerable: true,
    get() { missingReads += 1; return missingReads === 1 ? undefined : 1; },
  });
  assert.throws(() => requireExactFields(missingObj, ["a"], "x"), /missing field "a"/);
  assert.equal(missingReads, 1);

  // clonePlain: a shared reference is cloned once (its getters read
  // once, identity preserved); cycles still reject.
  let sharedReads = 0;
  const shared = {};
  Object.defineProperty(shared, "v", {
    enumerable: true,
    get() { sharedReads += 1; return sharedReads; },
  });
  const sharedClone = clonePlain({ x: shared, y: shared }, "t");
  assert.equal(sharedClone.x, sharedClone.y);
  assert.equal(sharedClone.x.v, 1);
  assert.equal(sharedReads, 1);
  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(() => clonePlain(cyclic, "t"), /circular data rejected/);

  // lastTimeView clones history at entry: entry getter read once,
  // extra properties on the history list itself reject strict.
  let historyReads = 0;
  const historyEntry = {
    slotId: "push.slot-1", dateIso: START,
    sets: [{ weight: 10, unit: "lb", reps: 8 }],
  };
  const history = [historyEntry];
  Object.defineProperty(history, 0, {
    enumerable: true,
    get() { historyReads += 1; return historyEntry; },
  });
  assert.deepEqual(lastTimeView(history, "push.slot-1", START).sets,
    [{ weight: 10, unit: "lb", reps: 8 }]);
  assert.equal(historyReads, 1);
  const historyExtra = [historyEntry];
  historyExtra.copy = "invented";
  assert.throws(() => lastTimeView(historyExtra, "push.slot-1", START),
    /history: array extra properties/);

  // adaptSession/accessView snapshot inputs before validating the
  // other argument, so input getters read once even on a throw.
  let equipmentReads = 0;
  const adaptInputs = { level: "starting", feedback: null };
  Object.defineProperty(adaptInputs, "equipment", {
    enumerable: true,
    get() { equipmentReads += 1; return ["none"]; },
  });
  assert.throws(() => adaptSession(TEMPLATE_CONFIG, { bad: 1 }, adaptInputs),
    /unknown field "bad"/);
  assert.equal(equipmentReads, 1);
  let ownershipReads = 0;
  const accessInputs = { membership: false, trial: null };
  Object.defineProperty(accessInputs, "ownership", {
    enumerable: true,
    get() { ownershipReads += 1; return true; },
  });
  assert.throws(() => accessView(TEMPLATE_CONFIG, "nope", accessInputs),
    /unknown program: nope/);
  assert.equal(ownershipReads, 1);

  // instantiateWeek options and validateSessionShape session are
  // single-read snapshots.
  let programReads = 0;
  const weekOptions = {
    weekIndex: 1, weekStartDateIso: START, dayOffsets: [0, 2, 4], durationMin: 30,
  };
  Object.defineProperty(weekOptions, "programId", {
    enumerable: true,
    get() { programReads += 1; return programReads === 1 ? "flagship" : "starter"; },
  });
  assert.equal(instantiateWeek(fixtureConfig(), weekOptions).programId, "flagship");
  assert.equal(programReads, 1);
  const fixture = fixtureConfig();
  const session = instantiateWeek(fixture, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  }).sessions[0];
  let slotsReads = 0;
  const flippingSession = clone(session);
  const realSlots = flippingSession.slots;
  Object.defineProperty(flippingSession, "slots", {
    enumerable: true,
    get() { slotsReads += 1; return slotsReads === 1 ? realSlots : []; },
  });
  assert.equal(validateSessionShape(fixture, flippingSession).slots.length, 3);
  assert.equal(slotsReads, 1);

  // programId is a plain string id everywhere: a flipping
  // toPrimitive object is rejected without ever being converted.
  let conversions = 0;
  const flippingProgramId = {
    [Symbol.toPrimitive]() {
      conversions += 1;
      return conversions === 1 ? "flagship" : "starter";
    },
  };
  assert.throws(() => scheduleAssessment(TEMPLATE_CONFIG, flippingProgramId, [0, 2, 4]),
    /programId must be a string/);
  assert.throws(() => templateCompleteness(TEMPLATE_CONFIG, flippingProgramId),
    /programId must be a string/);
  assert.throws(() => resolvePrice(null, flippingProgramId),
    /programId must be a string/);
  assert.throws(() => programOf(TEMPLATE_CONFIG, flippingProgramId),
    /programId must be a string/);
  assert.equal(conversions, 0);
  assert.equal(programOf(TEMPLATE_CONFIG, "flagship").id, "flagship");

  // fullLogEvent snapshots the session once: dateIso/sessionId
  // getters read once and the event carries the first read.
  let dateReads = 0;
  const flippingLogSession = clone(session);
  Object.defineProperty(flippingLogSession, "dateIso", {
    enumerable: true,
    get() { dateReads += 1; return dateReads === 1 ? session.dateIso : "2027-02-02"; },
  });
  assert.equal(fullLogEvent(flippingLogSession, "audit-event").dateIso, session.dateIso);
  assert.equal(dateReads, 1);
});

test("P3 inherited-key programId is uniformly unknown program at every entry", () => {
  const inherited = ["__proto__", "constructor", "toString", "hasOwnProperty"];
  const fixture = fixtureConfig();
  const session = instantiateWeek(fixture, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  }).sessions[0];
  // Allowlisted ids still work everywhere they did before.
  assert.equal(requireProgramId("flagship"), "flagship");
  assert.equal(requireProgramId("starter"), "starter");
  assert.equal(programOf(TEMPLATE_CONFIG, "starter").id, "starter");
  assert.equal(resolvePrice(null, "flagship").status, "gated-null");
  for (const id of [...inherited, "nope"]) {
    const unknownProgram = (e) =>
      e instanceof RangeError && e.message === `unknown program: ${id}`;
    let resolverCalls = 0;
    const entries = [
      ["requireProgramId", () => requireProgramId(id)],
      ["programOf", () => programOf(TEMPLATE_CONFIG, id)],
      ["templateCompleteness", () => templateCompleteness(TEMPLATE_CONFIG, id)],
      ["scheduleAssessment", () => scheduleAssessment(TEMPLATE_CONFIG, id, [0, 2, 4])],
      ["instantiateWeek", () => instantiateWeek(TEMPLATE_CONFIG, {
        programId: id, weekIndex: 1, weekStartDateIso: START,
        dayOffsets: [0, 2, 4], durationMin: 30,
      })],
      ["baselineRetestSeam", () => baselineRetestSeam(TEMPLATE_CONFIG, id, START)],
      ["accessView", () => accessView(TEMPLATE_CONFIG, id,
        { ownership: null, membership: null, trial: null })],
      ["resolvePrice null", () => resolvePrice(null, id)],
      ["resolvePrice object", () => resolvePrice({}, id)],
      ["resolvePrice function", () => resolvePrice(
        () => { resolverCalls += 1; return null; }, id)],
      ["createProgramEngine", () => createProgramEngine(fixture, {
        programId: id, memberId: "m1", startDateIso: START,
        dayOffsets: [0, 2, 4], durationMin: 30,
      })],
      ["validateSessionShape", () =>
        validateSessionShape(fixture, { ...clone(session), programId: id })],
      ["adaptSession", () => adaptSession(fixture,
        { ...clone(session), programId: id },
        { equipment: ["none"], level: "starting", feedback: null })],
      ["fitDuration", () =>
        fitDuration(fixture, { ...clone(session), programId: id }, 30)],
    ];
    for (const [name, fn] of entries) {
      assert.throws(fn, unknownProgram, `${name} programId=${id}`);
    }
    // A resolver function is never invoked for a nonexistent program.
    assert.equal(resolverCalls, 0, `resolver called for ${id}`);
  }
  // Price lookup is own-property too: an inherited flagship price on
  // the resolver's prototype is absent, never a decided price.
  const inheritedPrice = Object.create({
    flagship: { priceMinor: 100, currency: "USD", status: "decided" },
  });
  assert.equal(resolvePrice(inheritedPrice, "flagship").status, "gated-null");
});

test("P3 inherited-key audit: kind, equipment, level, feedback, slot ids", () => {
  const inherited = ["__proto__", "constructor", "toString", "hasOwnProperty"];
  const fixture = fixtureConfig();
  const session = instantiateWeek(fixture, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    dayOffsets: [0, 2, 4], durationMin: 30,
  }).sessions[0];
  const engine = starterEngine();
  const prescribed = engine.prescribedSessions()[0];
  for (const id of inherited) {
    const badKind = { ...clone(session), kind: id };
    assert.throws(() => validateSessionShape(fixture, badKind),
      /session kind must be one of push\/pull\/legs/, `kind=${id}`);
    assert.throws(() => adaptSession(fixture, badKind,
      { equipment: ["none"], level: "starting", feedback: null }),
    /session kind must be one of/, `adapt kind=${id}`);
    assert.throws(() => fitDuration(fixture, badKind, 30),
      /session kind must be one of/, `fit kind=${id}`);
    assert.throws(() => adaptSession(fixture, session,
      { equipment: [id], level: "starting", feedback: null }),
    /equipment must list unique known equipment option ids/, `equipment=${id}`);
    assert.throws(() => adaptSession(fixture, session,
      { equipment: ["none"], level: id, feedback: null }),
    /level must be a known level option id/, `level=${id}`);
    assert.throws(() => adaptSession(fixture, session,
      { equipment: ["none"], level: "starting", feedback: id }),
    /feedback must be a known feedback choice id or null/, `feedback=${id}`);
    assert.throws(() => lastTimeView([], id, START),
      /slotId must be a structural slot id/, `slotId=${id}`);
    assert.throws(() => lastTimeView(
      [{ slotId: id, dateIso: START, sets: [{ weight: 1, unit: "lb", reps: 1 }] }],
      "push.slot-1", START),
    /history slotId must be a structural slot id/, `history slotId=${id}`);
    assert.throws(() => engine.logSession({
      eventId: `inherited-session-${id}`, type: "session_log",
      sessionId: id, dateIso: prescribed.dateIso,
      sets: [{ slotId: prescribed.slots[0].slotId, setIndex: 1, reps: 8, weight: 10 }],
    }), /unknown sessionId/, `sessionId=${id}`);
    assert.throws(() => engine.logSession({
      eventId: `inherited-slot-${id}`, type: "session_log",
      sessionId: prescribed.sessionId, dateIso: prescribed.dateIso,
      sets: [{ slotId: id, setIndex: 1, reps: 8, weight: 10 }],
    }), /unknown slotId/, `log slotId=${id}`);
    // Missing-field checks are own-property: an inherited name never
    // counts as present.
    assert.throws(() => requireExactFields({}, [id], "x"),
      (e) => e instanceof RangeError &&
        e.message === `x: missing field "${id}" rejected`, `field=${id}`);
    // Config-side inherited keys as own extra fields are unknown
    // fields, wherever they are smuggled in.
    for (const smuggle of [
      (c) => { Object.defineProperty(c.programs, id,
        { value: {}, enumerable: true }); },
      (c) => { Object.defineProperty(
        c.programs.flagship.sessionTemplates, id,
        { value: {}, enumerable: true }); },
      (c) => { c.adaptation.levelParameters = { [id]:
        { volumeScale: 1, guidanceCopyKey: null } }; },
      (c) => { c.adaptation.feedbackParameters = { [id]:
        { volumeScaleDelta: 0, guidanceCopyKey: null } }; },
      (c) => { Object.defineProperty(c.adaptation.equipmentImplies, id,
        { value: [], enumerable: true }); },
      (c) => { Object.defineProperty(
        c.programs.flagship.schedule.recommendedRestDaysAfter, id,
        { value: 1, enumerable: true }); },
      (c) => { c.programs.flagship.sessionTemplates.push.slots[0].equipment = id; },
    ]) {
      const bad = clone(TEMPLATE_CONFIG);
      smuggle(bad);
      assert.throws(() => validateTemplateConfig(bad), RangeError,
        `config inherited key=${id}`);
    }
    const badSubstitute = fixtureConfig();
    badSubstitute.programs.flagship.sessionTemplates.push
      .slots[0].substitutes[0].equipment = id;
    assert.throws(() => validateTemplateConfig(badSubstitute),
      /substitute equipment must be a known equipment option id/,
      `substitute equipment=${id}`);
  }
  // Own constructor/toString/hasOwnProperty fields are plain data and
  // are retained as own properties, never prototype-resolved.
  const own = { constructor: 1, toString: 2, hasOwnProperty: 3 };
  assert.deepEqual(clonePlain(own, "x"), own);
  assert.deepEqual(
    requireExactFields(own, ["constructor", "toString", "hasOwnProperty"], "x"),
    own);
  // Partial adaptation parameters / implications are own-misses, not
  // inherited hits: the seams stay named and nothing is applied.
  const partial = fixtureConfig();
  partial.adaptation.levelParameters = {};
  partial.adaptation.feedbackParameters = {};
  const adapted = adaptSession(partial, session,
    { equipment: ["bands"], level: "starting", feedback: "about-right" });
  assert.equal(adapted.trace[1].applied, false);
  assert.equal(adapted.trace[1].seam, "level-parameters");
  assert.equal(adapted.trace[2].applied, false);
  assert.equal(adapted.trace[2].seam, "feedback-parameters");
});
