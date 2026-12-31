// Unit tests for the Wave 1 counter logic (lib/overhaul/counter.ts) —
// F-04/F-05 with the F-07/F-09/F-10 sub-rules and the F-06 provenance.
// Pure data checks — no DB, no network. Run with: npm test (node --test).

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  averageAgeLine,
  clientHoursByLane,
  countedMemberWorkouts,
  isCounterFresh,
  memberPoundsPublishable,
  totalMemberPounds,
} from "./counter.ts";
import { overhaulConfig } from "./config.ts";

test("F-04: the preview's counted record set is empty, so the member-pounds total is the counted truth — 0", () => {
  assert.deepEqual(countedMemberWorkouts, []);
  assert.equal(totalMemberPounds(countedMemberWorkouts), 0);
});

test("F-04/F-05: pounds sum weight x reps over logged workouts only — an unlogged workout counts nothing", () => {
  const total = totalMemberPounds([
    { logged: true, sets: [{ weightLb: 40, reps: 10 }, { weightLb: 25, reps: 12 }] },
    { logged: false, sets: [{ weightLb: 100, reps: 10 }] },
  ]);
  assert.equal(total, 40 * 10 + 25 * 12);
});

test("TPR-F3: the pounds line publishes only at or above the config threshold — the preview's counted 0 stays off the band", () => {
  const threshold = overhaulConfig.counter.poundsDisplayThreshold;
  assert.equal(memberPoundsPublishable(0), false);
  assert.equal(memberPoundsPublishable(threshold - 1), false);
  assert.equal(memberPoundsPublishable(threshold), true);
  assert.equal(memberPoundsPublishable(threshold + 1), true);
  // The preview's own counted total is below the line today.
  assert.equal(
    memberPoundsPublishable(totalMemberPounds(countedMemberWorkouts)),
    false
  );
});

test("F-06: the 845 is recomputed from its counted record — 50,700 recorded minutes across 306 classes, floored", () => {
  const rec = overhaulConfig.counter.hoursRecord;
  assert.equal(rec.recordedMinutes, 50700);
  assert.equal(rec.attendances, 845);
  assert.equal(rec.classesDelivered, 306);
  assert.equal(rec.minutesPerAttendance, 60);
  assert.equal(rec.attendances * rec.minutesPerAttendance, rec.recordedMinutes);
  assert.match(rec.source, /PR-20/);
  const lanes = clientHoursByLane({ ptSessionLog: [], onlineSessionLog: [] });
  assert.equal(lanes.classHours, 845);
  assert.equal(lanes.classHours, overhaulConfig.counter.clientHours);
  assert.equal(lanes.totalHours, 845);
});

test("F-09: the PT lane enters at 0 while no PT session log exists, and counts only from a log's records", () => {
  assert.equal(overhaulConfig.counter.ptLane.entersAtHours, 0);
  const none = clientHoursByLane({ ptSessionLog: [], onlineSessionLog: [] });
  assert.equal(none.ptHours, 0);
  const logged = clientHoursByLane({
    ptSessionLog: [{ durationMinutes: 60 }, { durationMinutes: 90 }],
    onlineSessionLog: [],
  });
  assert.equal(logged.ptHours, 2); // 150 minutes, floored — never rounded up
});

test("F-10: online sessions count at their designed duration from config; unlogged and unknown-program sessions count nothing", () => {
  assert.deepEqual(
    { ...overhaulConfig.counter.sessionDurationByProgramMinutes },
    { "flagship-30": 30, "flagship-60": 60 }
  );
  const lanes = clientHoursByLane({
    ptSessionLog: [],
    onlineSessionLog: [
      { program: "flagship-60", logged: true }, // 60 designed minutes
      { program: "flagship-30", logged: true }, // 30 designed minutes
      { program: "flagship-60", logged: false }, // started, never logged: 0
      { program: "no-such-program", logged: true }, // no designed duration in config: 0, never invented
    ],
  });
  assert.equal(lanes.onlineHours, 1); // 90 counted minutes, floored
});

test("F-10: a real logged duration takes precedence over the designed duration", () => {
  const lanes = clientHoursByLane({
    ptSessionLog: [],
    onlineSessionLog: [
      { program: "flagship-60", logged: true, loggedMinutes: 120 },
    ],
  });
  assert.equal(lanes.onlineHours, 2);
});

test("F-07: the average-age line is absent below 20 members and publishes at 20+", () => {
  assert.equal(overhaulConfig.counter.ageMinMembers, 20);
  assert.equal(averageAgeLine(Array(19).fill(60)), null);
  assert.equal(averageAgeLine([]), null);
  assert.equal(averageAgeLine(Array(20).fill(60)), "Average member age: 60");
  // Floored, never rounded up: 20 members averaging 60.9 print 60.
  assert.equal(
    averageAgeLine([...Array(19).fill(61), 59]),
    "Average member age: 60"
  );
});

test("F-04/PR-20: a counter snapshot shows only while fresh — within the daily cadence, never after", () => {
  assert.equal(overhaulConfig.counter.freshWithinDays, 1);
  assert.equal(isCounterFresh("2026-12-26", "2026-12-26"), true);
  assert.equal(isCounterFresh("2026-12-26", "2026-12-27"), true);
  assert.equal(isCounterFresh("2026-12-26", "2026-12-28"), false);
  assert.equal(isCounterFresh("2026-12-26", "2026-12-25"), false);
  assert.equal(isCounterFresh("not-a-date", "2026-12-26"), false);
});

test("F-05: the counting methods for both lines are published from config, beside the numbers", () => {
  assert.match(overhaulConfig.counter.poundsMethod, /only from workouts logged/);
  assert.match(overhaulConfig.counter.clientHoursMethod, /Nothing is estimated/);
});
