import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { TEMPLATE_CONFIG, DECISION_QUEUE } from "./config.mjs";
import {
  accessView, adaptSession, baselineRetestSeam, fitDuration,
  instantiateWeek, lastTimeView, resolvePrice, scheduleAssessment,
  templateCompleteness, validateTemplateConfig,
} from "./templates.mjs";
import { createProgramEngine } from "./engine.mjs";
import { fixtureConfig, fullLogEvent } from "./fixture.mjs";
import { PALETTE, screens } from "./view-model.mjs";

const START = "2027-01-04"; // Monday
const clone = (v) => structuredClone(v);

function starterEngine(config = fixtureConfig()) {
  return createProgramEngine(config, {
    programId: "starter", memberId: "m1", startDateIso: START,
    days: [0, 2, 4], durationMin: 30,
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
      days: [0, 2, 4], durationMin: 30,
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

test("fixture content completes the template but price still gates sellable", () => {
  const config = fixtureConfig();
  const noPrice = templateCompleteness(config, "flagship");
  assert.equal(noPrice.trainable, true);
  assert.equal(noPrice.sellable, false);
  const priced = templateCompleteness(config, "flagship",
    { flagship: { priceMinor: 100, currency: "USD", status: "decided" } });
  assert.equal(priced.sellable, true);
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
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    days: [0, 2, 4], durationMin: 30, priceMinor: 1,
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
  assert.throws(() => validateTemplateConfig(trial), /no terms/);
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
  /non-negative/);
  assert.throws(() => resolvePrice(
    { starter: { priceMinor: 100, currency: "USD", status: "decided", extra: 1 } }, "starter"),
  /unknown field/);
});

test("flagship week: push/pull/legs in chosen-day order, any 3 days", () => {
  const week = instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    days: [4, 0, 2], durationMin: 60,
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
    days: [0, 1, 2], durationMin: 30,
  });
  assert.equal(consecutive.schedule.allowed, true);
  assert.equal(consecutive.schedule.recommendationMet, false);
  assert.equal(consecutive.firstBlock, false);
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    days: [0, 2], durationMin: 30,
  }), /any 3 unique/);
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    days: [0, 0, 2], durationMin: 30,
  }), /any 3 unique/);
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
    days: [1, 3, 5], durationMin: 30,
  });
  assert.equal(week.sessions.length, 3);
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START, days: [0, 2, 4],
  }), /duration seam/);
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    days: [0, 2, 4], durationMin: 45,
  }), /duration must be one of 30\/60/);
});

test("duration toggle never invents or drops slots while seams are open", () => {
  const week = instantiateWeek(TEMPLATE_CONFIG, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    days: [0, 2, 4], durationMin: 30,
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
    days: [0, 2, 4], durationMin: 30,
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
    days: [0, 2, 4], durationMin: 30,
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
    [{ contentId: "fixture-sub-push-1", equipment: "bands" }];
  config.adaptation.feedbackParameters = { "too-easy": { volumeScaleDelta: 9 } };
  const week = instantiateWeek(config, {
    programId: "flagship", weekIndex: 1, weekStartDateIso: START,
    days: [0, 2, 4], durationMin: 30,
  });
  const adapted = adaptSession(config, week.sessions[0], {
    equipment: ["bands"], level: "experienced", feedback: "too-easy",
  });
  assert.equal(adapted.slots[0].fittedContentId, "fixture-sub-push-1");
  assert.equal(adapted.slots[0].substituted, true);
  assert.equal(adapted.trace[2].volumeScaleDelta, 0.25);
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
    days: [0, 2, 4], durationMin: 30,
  }), /exactly 6 weeks/);
  assert.throws(() => instantiateWeek(TEMPLATE_CONFIG, {
    programId: "starter", weekIndex: 1, weekStartDateIso: START,
    days: [0, 2, 4], durationMin: 60,
  }), /duration must be one of 30/);
});

test("real starter/flagship engines refuse logging while seams open", () => {
  const engine = createProgramEngine(TEMPLATE_CONFIG, {
    programId: "starter", memberId: "m1", startDateIso: START,
    days: [0, 2, 4], durationMin: 30,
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
  assert.equal(prescription[0].exercises[0].exerciseId, "fixture-content-starter.slot-1");
  const before = engine.evaluate("2027-01-03");
  assert.equal(before.dueSessions, 0);
  assert.equal(before.fullRateOfDue, null);
});

test("flagship engine prescribes week by week, lifelong", () => {
  const config = fixtureConfig();
  const engine = createProgramEngine(config, {
    programId: "flagship", memberId: "m1", startDateIso: START,
    days: [0, 2, 4], durationMin: 30,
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
    days: [0, 2, 4], durationMin: 30,
  });
  assert.throws(() => flagship.prescribeWeek(3, "2027-01-18"), /in order/);
  assert.equal(scheduleAssessment(TEMPLATE_CONFIG, "starter", [0, 2, 4]).recommendationMet, true);
  const badParams = clone(TEMPLATE_CONFIG);
  badParams.adaptation.levelParameters = { starting: { copy: "invented" } };
  assert.throws(() => validateTemplateConfig(badParams), /unknown field/);
});
