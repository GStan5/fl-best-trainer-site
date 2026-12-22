import { test } from "node:test";
import assert from "node:assert/strict";
import {
  attendanceStreakWeeks, classTypeRatio, focusReminderForDay, glowState,
  goalsAllowed, instructorMajority, muscleHistory, muscleSummaries,
  pickVariant, recordCtaEvent, summaryStrip, variantWeight,
} from "./engine";
import { CTA_VARIANTS, GLOW_THRESHOLDS_WORKING_VALUES as T } from "./config";
import type { Booking, ClassSession, ExerciseLog, Persona } from "./types";

const log = (exerciseId: string, name: string, hAgo: number, sets: number): ExerciseLog => ({
  exerciseId, exerciseName: name, at: new Date(Date.now() - hAgo * 3600_000).toISOString(),
  sets: Array.from({ length: sets }, () => ({ weightLb: 10, reps: 10 })),
});

test("glow: red → yellow → green → none, and none means ready (§13.1)", () => {
  assert.equal(glowState(2, T), "red");
  assert.equal(glowState(T.redUntilHours - 0.1, T), "red");
  assert.equal(glowState(T.redUntilHours, T), "yellow");
  assert.equal(glowState(T.yellowUntilHours, T), "green");
  assert.equal(glowState(T.greenUntilHours, T), "none");
  assert.equal(glowState(500, T), "none");
  assert.equal(glowState(null, T), "none"); // never trained = no glow = ready
});

test("muscle summaries aggregate primary + secondary and compute glow", () => {
  const now = Date.now();
  const logs = [log("farmer-carry", "Farmer Carry", 5, 2), log("dumbbell-curl", "Dumbbell Curl", 100, 3)];
  const sums = muscleSummaries(logs, now);
  const grip = sums.find((s) => s.group === "grip");
  assert.equal(grip?.totalSets, 2);
  assert.equal(grip?.glow, "red");
  const biceps = sums.find((s) => s.group === "biceps");
  assert.equal(biceps?.totalSets, 3);
  assert.equal(biceps?.glow, "none");
  // A set counts toward every group it touches (primary + secondary):
  // forearms ride both logs → 2 + 3 = 5 sets, ranked first.
  const forearms = sums.find((s) => s.group === "forearms");
  assert.equal(forearms?.totalSets, 5);
  assert.equal(sums[0].group, "forearms");
});

test("muscle history: last 3 by default, expandable, labelled primary/secondary", () => {
  const logs = [
    log("farmer-carry", "Farmer Carry", 5, 2), log("dead-hang", "Dead Hang", 10, 1),
    log("plate-pinch-hold", "Plate Pinch Hold", 20, 1), log("towel-squeeze", "Towel Squeeze", 30, 1),
    log("dumbbell-curl", "Dumbbell Curl", 40, 1), // forearms secondary only
  ];
  const last3 = muscleHistory(logs, "grip");
  assert.equal(last3.length, 3);
  assert.equal(last3[0].log.exerciseId, "farmer-carry");
  assert.ok(last3.every((e) => e.relation === "primary"));
  const full = muscleHistory(logs, "grip", null);
  assert.equal(full.length, 4);
  const forearms = muscleHistory(logs, "forearms", null);
  assert.ok(forearms.some((e) => e.relation === "secondary"));
});

test("summary strip: bookable subtracts held self + guest seats, floors at 0 (§3.1)", () => {
  const persona: Persona = { id: "p1", kind: "class", firstName: "A", fullName: "A A", premium: false, sessionsRemaining: 3, classesAttended: 9 };
  const sess: ClassSession = { id: "s1", date: "2999-01-05", timeLabel: "6:30 AM", startHour: 6.5, setLabel: "Set 1", instructor: "Gavin Stanifer", classType: "Pull", cap: 5, seatsTaken: 3 };
  const bookings: Booking[] = [
    { id: "b1", personaId: "p1", sessionId: "s1", status: "booked", kind: "self" },
    { id: "b2", personaId: "p1", sessionId: "s1", status: "booked", kind: "guest", guestName: "Joan" },
  ];
  const strip = summaryStrip(persona, bookings, { s1: sess }, Date.now());
  assert.equal(strip.bookable, 1); // 3 remaining − 2 held
  assert.equal(strip.bookedCount, 1); // guest seat never counts as a class they are in
  const broke: Persona = { ...persona, sessionsRemaining: 1 };
  assert.equal(summaryStrip(broke, bookings, { s1: sess }, Date.now()).bookable, 0);
});

test("stat card helpers read only what the records hold (§11.6)", () => {
  const mk = (instructor: string, classType: ClassSession["classType"], timeLabel: string): ClassSession =>
    ({ id: Math.random().toString(), date: "2026-12-01", timeLabel, startHour: 6.5, setLabel: "Set 1", instructor, classType, cap: 5, seatsTaken: 4 });
  const attended = [mk("Gavin Stanifer", "Pull", "6:30 AM"), mk("Gavin Stanifer", "Push", "6:30 AM"), mk("Jordan Lee", "Pull", "7:30 AM")];
  assert.equal(instructorMajority(attended), "Gavin Stanifer");
  assert.equal(classTypeRatio(attended)[0].type, "Pull");
  assert.equal(instructorMajority([]), null);
});

test("attendance streak counts consecutive weeks with a class", () => {
  const mk = (daysAgo: number): ClassSession => {
    const d = new Date(Date.now() - daysAgo * 86400_000);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { id: date, date, timeLabel: "6:30 AM", startHour: 6.5, setLabel: "Set 1", instructor: "Gavin Stanifer", classType: "Pull", cap: 5, seatsTaken: 4 };
  };
  assert.ok(attendanceStreakWeeks([mk(2), mk(9), mk(16)], Date.now()) >= 2);
  assert.equal(attendanceStreakWeeks([], Date.now()), 0);
});

test("CTA rotation: completions raise weight; pick honours weights (§11.3)", () => {
  assert.equal(variantWeight(undefined), 1);
  assert.equal(variantWeight({ shown: 9, clicked: 3, completed: 2 }), 5);
  const stats = { [CTA_VARIANTS[0].pieceId]: { shown: 10, clicked: 5, completed: 4 } };
  // First variant weight 9 of total 12 → rng 0.5 lands inside it.
  assert.equal(pickVariant(CTA_VARIANTS, stats, 0.5).pieceId, CTA_VARIANTS[0].pieceId);
  assert.equal(pickVariant(CTA_VARIANTS, stats, 0.99).pieceId, CTA_VARIANTS[CTA_VARIANTS.length - 1].pieceId);
  const next = recordCtaEvent(stats, CTA_VARIANTS[1].pieceId, "clicked");
  assert.equal(next[CTA_VARIANTS[1].pieceId].clicked, 1);
  assert.equal(stats[CTA_VARIANTS[1].pieceId], undefined); // immutable
});

test("goals eligibility: PT + online only, never class-only (§11.7)", () => {
  const base = { firstName: "X", fullName: "X X", premium: true, sessionsRemaining: 0, classesAttended: 0 };
  assert.equal(goalsAllowed({ ...base, id: "a", kind: "pt" }), true);
  assert.equal(goalsAllowed({ ...base, id: "b", kind: "online" }), true);
  assert.equal(goalsAllowed({ ...base, id: "c", kind: "class" }), false);
  assert.equal(goalsAllowed({ ...base, id: "d", kind: "class", premium: true }), false);
});

test("focus reminder fires only on a day that trains the focus group (§11.7)", () => {
  assert.equal(focusReminderForDay(["grip"], ["quads", "glutes"]), null);
  assert.equal(focusReminderForDay(["grip"], ["grip", "forearms"]), "grip");
});
