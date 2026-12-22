// DEMO FOUNDATION — seeded demo clients for the preview hub.
// Preview-safe data only: generated in memory at load, relative to the
// viewer's clock so glow states and "next class" are always live-shaped.
// No database is read or written. Every surface that renders this data
// labels it DEMO. Spec: classes design §§3/6/11 + routine input §§9–13.

import type {
  Booking, ClassSession, ExerciseLog, FocusGoal, Partner, Persona,
  RoutineBlock, TrainerNote,
} from "./types";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const iso = (t: number) => new Date(t).toISOString();
const hoursAgo = (h: number) => iso(Date.now() - h * HOUR);

/** The six weekly sessions (classes design, facts of record): Tue/Thu
 *  6:30 + 7:30 AM, Sat 7:00 + 8:00 AM, cap 5, Bayfront Park. */
function buildSessions(): ClassSession[] {
  const out: ClassSession[] = [];
  const now = new Date();
  const typeByDow: Record<number, ClassSession["classType"]> = { 2: "Pull", 4: "Push", 6: "Legs" };
  for (let off = -16; off <= 12; off++) {
    const d = new Date(now.getTime() + off * DAY);
    const dow = d.getDay();
    if (!(dow in typeByDow)) continue;
    const slots = dow === 6
      ? [{ h: 7, label: "7:00 AM", set: "Set 1" }, { h: 8, label: "8:00 AM", set: "Set 2" }]
      : [{ h: 6.5, label: "6:30 AM", set: "Set 1" }, { h: 7.5, label: "7:30 AM", set: "Set 2" }];
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    for (const s of slots) {
      out.push({
        id: `sess-${dateStr}-${s.h}`,
        date: dateStr,
        timeLabel: s.label,
        startHour: s.h,
        setLabel: s.set,
        // Demo-model additions (§11.7 owed items in production data):
        instructor: s.set === "Set 2" && dow === 4 ? "Jordan Lee" : "Gavin Stanifer",
        classType: typeByDow[dow],
        cap: 5,
        seatsTaken: 2 + ((off + 20 + (s.h === 7.5 || s.h === 8 ? 1 : 0)) % 4),
      });
    }
  }
  return out;
}

export const DEMO_SESSIONS: ClassSession[] = buildSessions();
export const SESSION_BY_ID: Record<string, ClassSession> =
  Object.fromEntries(DEMO_SESSIONS.map((s) => [s.id, s]));

function sessionNear(daysOff: number, hour: number): ClassSession {
  const target = new Date(Date.now() + daysOff * DAY);
  const dateStr = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, "0")}-${String(target.getDate()).padStart(2, "0")}`;
  const found = DEMO_SESSIONS.find((s) => s.date === dateStr && s.startHour === hour);
  if (found) return found;
  // Fall back to the nearest session on/after the target day at that hour.
  const after = DEMO_SESSIONS.filter((s) => s.date >= dateStr && s.startHour === hour);
  return after[0] ?? DEMO_SESSIONS[DEMO_SESSIONS.length - 1];
}

export const DEMO_PERSONAS: Persona[] = [
  { id: "marilyn", kind: "class", firstName: "Marilyn", fullName: "Marilyn Demo", premium: false, sessionsRemaining: 3, classesAttended: 14 },
  { id: "carol", kind: "class", firstName: "Carol", fullName: "Carol Demo", premium: true, sessionsRemaining: 8, classesAttended: 31 },
  { id: "david", kind: "online", firstName: "David", fullName: "David Demo", premium: true, sessionsRemaining: 0, classesAttended: 0 },
  { id: "susan", kind: "pt", firstName: "Susan", fullName: "Susan Demo", premium: true, sessionsRemaining: 6, classesAttended: 22 },
];

/** Bookings for the class personas: attended history + upcoming, computed
 *  against the generated session grid. */
function buildBookings(): Booking[] {
  const out: Booking[] = [];
  let n = 0;
  const add = (personaId: string, s: ClassSession, status: Booking["status"], kind: Booking["kind"] = "self", guestName?: string) =>
    out.push({ id: `bk-${++n}`, personaId, sessionId: s.id, status, kind, guestName });
  const past = DEMO_SESSIONS.filter((s) => new Date(`${s.date}T12:00:00`).getTime() < Date.now());
  const future = DEMO_SESSIONS.filter((s) => new Date(`${s.date}T12:00:00`).getTime() >= Date.now());
  // Marilyn: attended her last 6 Set-1 sessions; next two booked; one guest seat.
  const marilynPast = past.filter((s) => s.setLabel === "Set 1").slice(-6);
  marilynPast.forEach((s) => add("marilyn", s, "attended"));
  const marilynFuture = future.filter((s) => s.setLabel === "Set 1").slice(0, 2);
  marilynFuture.forEach((s) => add("marilyn", s, "booked"));
  if (marilynFuture[0]) add("marilyn", marilynFuture[0], "booked", "guest", "Joan (sister)");
  // Carol: attended 8, booked next 3.
  past.slice(-8).forEach((s) => add("carol", s, "attended"));
  future.slice(0, 3).forEach((s) => add("carol", s, "booked"));
  // Susan (PT client who also takes classes): attended 5, booked 1.
  past.filter((s) => s.setLabel === "Set 2").slice(-5).forEach((s) => add("susan", s, "attended"));
  if (future[1]) add("susan", future[1], "booked");
  return out;
}

export const DEMO_BOOKINGS: Booking[] = buildBookings();

export const DEMO_NOTES: TrainerNote[] = [
  {
    id: "note-1", personaId: "marilyn", classDateLabel: "this morning's class",
    body: "Strong rows today, Marilyn — your form on the one-arm row was the best I've seen it. You have 3 sessions left — tap the button below to add 10 more whenever you're ready.",
    ctaTarget: "buy-more", sessionsLeftAtSend: 3,
  },
  {
    id: "note-2", personaId: "carol", classDateLabel: "Saturday's class",
    body: "Thank you for Saturday — great energy in the room. Your step-ups looked strong.",
  },
];

export const DEMO_PARTNERS: Record<string, Partner[]> = {
  marilyn: [
    { id: "p-joan", name: "Joan Alvarez", relation: "Family", email: "joan@example.com" },
    { id: "p-pete", name: "Pete Wilson", relation: "Friend", email: "pete@example.com" },
  ],
  carol: [],
  david: [{ id: "p-ruth", name: "Ruth Kim", relation: "Friend", email: "ruth@example.com" }],
  susan: [{ id: "p-tom", name: "Tom Baker", relation: "Family", email: "tom@example.com" }],
};

const log = (exerciseId: string, exerciseName: string, hAgo: number, sets: ExerciseLog["sets"]): ExerciseLog =>
  ({ exerciseId, exerciseName, at: hoursAgo(hAgo), sets });
const w = (weightLb: number, reps: number) => ({ weightLb, reps });
const bw = (reps: number) => ({ weightLb: null, reps });

/** Completed workouts per persona, timestamps spread so the recovery glow
 *  shows every state somewhere: red (<24h), yellow (24–48h), green (48–72h),
 *  none (>72h). */
export const DEMO_WORKOUTS: Record<string, ExerciseLog[]> = {
  marilyn: [
    log("one-arm-db-row", "One-Arm Dumbbell Row", 4, [w(20, 10), w(20, 10), w(25, 8)]),
    log("dumbbell-curl", "Dumbbell Curl", 4, [w(10, 12), w(10, 10)]),
    log("sit-to-stand", "Sit-to-Stand", 52, [bw(12), bw(12), bw(10)]),
    log("standing-calf-raise", "Standing Calf Raise", 52, [bw(15), bw(15)]),
    log("band-chest-press", "Band Chest Press", 100, [w(15, 12), w(15, 12)]),
  ],
  carol: [
    log("farmer-carry", "Farmer Carry", 6, [{ weightLb: 35, reps: null, steps: 60 }, { weightLb: 35, reps: null, steps: 60 }]),
    log("dead-hang", "Dead Hang", 6, [{ weightLb: null, reps: null, seconds: 30 }, { weightLb: null, reps: null, seconds: 25 }]),
    log("plate-pinch-hold", "Plate Pinch Hold", 30, [{ weightLb: 10, reps: null, seconds: 20 }, { weightLb: 10, reps: null, seconds: 18 }]),
    log("low-step-up", "Low Step-Up", 30, [bw(10), bw(10)]),
    log("seated-db-shoulder-press", "Seated Dumbbell Shoulder Press", 80, [w(12, 10), w(12, 10)]),
  ],
  david: [
    log("db-romanian-deadlift", "Dumbbell Romanian Deadlift", 8, [w(40, 10), w(40, 10), w(45, 8)]),
    log("sit-to-stand", "Sit-to-Stand", 8, [bw(15), bw(15), bw(12)]),
    log("seated-db-shoulder-press", "Seated Dumbbell Shoulder Press", 30, [w(15, 10), w(15, 9)]),
    log("face-pull", "Face Pull", 30, [w(20, 12), w(20, 12)]),
    log("dumbbell-floor-press", "Dumbbell Floor Press", 56, [w(25, 10), w(25, 10)]),
    log("dumbbell-curl", "Dumbbell Curl", 56, [w(15, 12), w(15, 10), w(15, 8)]),
    log("band-row", "Band Row", 104, [w(25, 12), w(25, 12)]),
    log("farmer-carry", "Farmer Carry", 104, [{ weightLb: 40, reps: null, steps: 80 }]),
  ],
  susan: [
    log("farmer-carry", "Farmer Carry", 5, [{ weightLb: 30, reps: null, steps: 70 }, { weightLb: 30, reps: null, steps: 70 }]),
    log("towel-squeeze", "Towel Squeeze", 5, [bw(15), bw(15)]),
    log("supported-single-leg-hold", "Supported Single-Leg Hold", 28, [{ weightLb: null, reps: null, seconds: 40 }]),
    log("one-arm-db-row", "One-Arm Dumbbell Row", 28, [w(22, 10), w(22, 10)]),
    log("standing-calf-raise", "Standing Calf Raise", 90, [bw(18), bw(18)]),
  ],
};

/** Focus marks (muscle-tab §11.7) seeded per persona. */
export const DEMO_FOCUS: Record<string, string[]> = {
  marilyn: ["middle-back"],
  carol: ["grip"],
  david: ["biceps"],
  susan: ["grip"],
};

/** Goals — only PT + online personas may hold them (§11.7 matrix). */
export const DEMO_GOALS: Record<string, FocusGoal[]> = {
  david: [{ group: "biceps", goalText: "Curl 20 lb for 12 reps, both arms", progress: 0.55, nextStep: "Add one slow set of curls on Push day this week." }],
  susan: [{ group: "grip", goalText: "Carry 40 lb in each hand for 80 steps", progress: 0.7, nextStep: "Measure your grip hold on Saturday and log it." }],
};

/** Routine blocks (routine mode): the routine model's pillars as block
 *  kinds — training, sleep, rest, planning (§2). Day offsets: 0=Mon…6=Sun
 *  of the current week. */
export const DEMO_ROUTINE_BLOCKS: RoutineBlock[] = [
  { id: "rb-1", personaId: "david", kind: "training", title: "Program workout — Legs day", dayOffset: 1, timeLabel: "7:00 AM" },
  { id: "rb-2", personaId: "david", kind: "sleep", title: "Lights out — sleep schedule", dayOffset: 1, timeLabel: "10:00 PM" },
  { id: "rb-3", personaId: "david", kind: "rest", title: "Rest day — walk only", dayOffset: 2, timeLabel: "All day" },
  { id: "rb-4", personaId: "david", kind: "planning", title: "Plan the week's sessions", dayOffset: 6, timeLabel: "5:00 PM" },
  { id: "rb-5", personaId: "marilyn", kind: "sleep", title: "Lights out — sleep schedule", dayOffset: 0, timeLabel: "9:30 PM" },
  { id: "rb-6", personaId: "marilyn", kind: "rest", title: "Rest day", dayOffset: 3, timeLabel: "All day" },
  { id: "rb-7", personaId: "susan", kind: "training", title: "Home session — grip focus", dayOffset: 4, timeLabel: "8:00 AM" },
  { id: "rb-8", personaId: "susan", kind: "planning", title: "Measure grip + log the week", dayOffset: 5, timeLabel: "9:00 AM" },
];

/** Retest demo results (real measures only — engine.ts owns the list). */
export const DEMO_RETEST_RESULTS: Record<string, Record<string, { last: string; before: string }>> = {
  david: {
    "chair-stands": { last: "14 reps", before: "11 reps" },
    "single-leg-stand": { last: "38 sec", before: "29 sec" },
    "farmer-carry-test": { last: "96 steps", before: "80 steps" },
    "timed-hold": { last: "34 sec", before: "27 sec" },
  },
  susan: {
    "chair-stands": { last: "16 reps", before: "14 reps" },
    "single-leg-stand": { last: "45 sec", before: "36 sec" },
    "farmer-carry-test": { last: "110 steps", before: "92 steps" },
    "timed-hold": { last: "41 sec", before: "33 sec" },
  },
  marilyn: {
    "chair-stands": { last: "12 reps", before: "10 reps" },
    "single-leg-stand": { last: "31 sec", before: "26 sec" },
  },
};
