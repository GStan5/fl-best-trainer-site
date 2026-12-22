// Client hub — pure logic. Everything here is testable without React or a
// database (engine.test.ts). Spec references are to the classes design
// (CD §) and the routine-builder owner input (RI §).

import { CTA_WINNER_WEIGHT_PER_COMPLETION, GLOW_THRESHOLDS_WORKING_VALUES } from "./config";
import { musclesFor } from "./muscle-map";
import type {
  Booking, ClassSession, CtaStats, CtaVariant, ExerciseLog, GlowState,
  MuscleGroupId, Persona,
} from "./types";

/* ——— Recovery glow (RI §13) ——— */

/** Glow state from hours since the muscle was last trained. Green is a
 *  RESTING state; NONE (no glow) is the ready signal (RI §13.1). */
export function glowState(
  hoursSince: number | null,
  thresholds = GLOW_THRESHOLDS_WORKING_VALUES,
): GlowState {
  if (hoursSince === null || !Number.isFinite(hoursSince)) return "none";
  if (hoursSince < thresholds.redUntilHours) return "red";
  if (hoursSince < thresholds.yellowUntilHours) return "yellow";
  if (hoursSince < thresholds.greenUntilHours) return "green";
  return "none";
}

/** Backup channel for the glow (RI §13.4 — colour must not be the only
 *  carrier): every state also has words. */
export function glowWords(state: GlowState): string {
  switch (state) {
    case "red": return "Trained recently — resting";
    case "yellow": return "Resting";
    case "green": return "Nearly rested";
    case "none": return "Ready to train again";
  }
}

/* ——— Muscle aggregation over completed workouts (RI §11.1/§11.2/§11.4) ——— */

export interface MuscleSummary {
  group: MuscleGroupId;
  totalSets: number;
  lastTrainedAt: string | null;
  hoursSince: number | null;
  glow: GlowState;
}

export function muscleSummaries(logs: ExerciseLog[], now: number): MuscleSummary[] {
  const sets = new Map<MuscleGroupId, number>();
  const last = new Map<MuscleGroupId, number>();
  for (const entry of logs) {
    const m = musclesFor(entry.exerciseId);
    const groups = new Set([...m.primary, ...m.secondary]);
    for (const g of groups) {
      sets.set(g, (sets.get(g) ?? 0) + entry.sets.length);
      const t = new Date(entry.at).getTime();
      if (t > (last.get(g) ?? 0)) last.set(g, t);
    }
  }
  const out: MuscleSummary[] = [];
  for (const [group, totalSets] of sets) {
    const lt = last.get(group) ?? null;
    const hours = lt === null ? null : (now - lt) / 3600_000;
    out.push({ group, totalSets, lastTrainedAt: lt ? new Date(lt).toISOString() : null, hoursSince: hours, glow: glowState(hours) });
  }
  return out.sort((a, b) => b.totalSets - a.totalSets);
}

/** Groups ranked by training volume — the diagram's "trained most" read. */
export function trainedMost(logs: ExerciseLog[]): MuscleGroupId[] {
  return muscleSummaries(logs, Date.now()).map((s) => s.group);
}

export interface MuscleHistoryEntry {
  log: ExerciseLog;
  relation: "primary" | "secondary";
}

/** Per-muscle exercise history (RI §11.2): newest first, each entry
 *  labelled mainly-targets vs part-of-it. `limit` implements the
 *  last-~3 default; pass null for the expanded full history. */
export function muscleHistory(
  logs: ExerciseLog[], group: MuscleGroupId, limit: number | null = 3,
): MuscleHistoryEntry[] {
  const entries: MuscleHistoryEntry[] = [];
  for (const entry of logs) {
    const m = musclesFor(entry.exerciseId);
    if (m.primary.includes(group)) entries.push({ log: entry, relation: "primary" });
    else if (m.secondary.includes(group)) entries.push({ log: entry, relation: "secondary" });
  }
  entries.sort((a, b) => b.log.at.localeCompare(a.log.at));
  return limit === null ? entries : entries.slice(0, limit);
}

/* ——— Summary strip (CD §3.1) ——— */

export interface SummaryStrip {
  nextClassLabel: string;
  bookable: number;
  bookedCount: number;
}

/** Bookable = remaining − confirmed upcoming bookings that settle against
 *  the balance (self + guest), never negative on display (CD §3.1). */
export function summaryStrip(
  persona: Persona, bookings: Booking[], sessions: Record<string, ClassSession>, now: number,
): SummaryStrip {
  const mine = bookings.filter((b) => b.personaId === persona.id);
  const upcoming = mine.filter((b) => {
    if (b.status !== "booked") return false;
    const s = sessions[b.sessionId];
    return s ? new Date(`${s.date}T12:00:00`).getTime() >= now - 12 * 3600_000 : false;
  });
  const held = upcoming.length; // self + guest seats both settle (Option A)
  const selfUpcoming = upcoming.filter((b) => b.kind === "self");
  const next = selfUpcoming
    .map((b) => sessions[b.sessionId])
    .filter(Boolean)
    .sort((a, b) => `${a.date}${a.startHour}`.localeCompare(`${b.date}${b.startHour}`))[0];
  const dayName = next
    ? new Date(`${next.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" })
    : null;
  return {
    nextClassLabel: next ? `${dayName} at ${next.timeLabel} — ${next.setLabel}` : "No class booked yet",
    bookable: Math.max(0, persona.sessionsRemaining - held),
    bookedCount: selfUpcoming.length,
  };
}

/* ——— Stat card + personal stats (CD §11.2/§11.6) ——— */

export function instructorMajority(attendedSessions: ClassSession[]): string | null {
  if (!attendedSessions.length) return null;
  const counts = new Map<string, number>();
  for (const s of attendedSessions) counts.set(s.instructor, (counts.get(s.instructor) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

export function classTypeRatio(attendedSessions: ClassSession[]): { type: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of attendedSessions) counts.set(s.classType, (counts.get(s.classType) ?? 0) + 1);
  return [...counts.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count);
}

export function favouriteTime(attendedSessions: ClassSession[]): string | null {
  if (!attendedSessions.length) return null;
  const counts = new Map<string, number>();
  for (const s of attendedSessions) counts.set(s.timeLabel, (counts.get(s.timeLabel) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** Current attendance streak in weeks (at least one attended class in
 *  each of the last n weeks) — a stat the records actually hold (§11.2). */
export function attendanceStreakWeeks(attendedSessions: ClassSession[], now: number): number {
  if (!attendedSessions.length) return 0;
  const weeks = new Set(attendedSessions.map((s) => {
    const d = new Date(`${s.date}T12:00:00`);
    const monday = new Date(d); monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return monday.toISOString().slice(0, 10);
  }));
  let streak = 0;
  const cursor = new Date(now);
  cursor.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7));
  for (let i = 0; i < 52; i++) {
    const key = cursor.toISOString().slice(0, 10);
    if (weeks.has(key)) { streak++; cursor.setDate(cursor.getDate() - 7); }
    else if (i === 0) { cursor.setDate(cursor.getDate() - 7); } // current week may be in progress
    else break;
  }
  return streak;
}

/* ——— Dynamic CTA slot (CD §11.3): tracked pieces + winner weighting ——— */

export function variantWeight(stats: CtaStats | undefined): number {
  return 1 + (stats?.completed ?? 0) * CTA_WINNER_WEIGHT_PER_COMPLETION;
}

/** Weighted pick with an injected rng (0..1) so tests are deterministic.
 *  Winners (more completions) are shown more; every variant keeps weight ≥ 1. */
export function pickVariant(
  variants: CtaVariant[], statsByPiece: Record<string, CtaStats>, rng: number,
): CtaVariant {
  const weights = variants.map((v) => variantWeight(statsByPiece[v.pieceId]));
  const total = weights.reduce((a, b) => a + b, 0);
  let x = rng * total;
  for (let i = 0; i < variants.length; i++) {
    x -= weights[i];
    if (x <= 0) return variants[i];
  }
  return variants[variants.length - 1];
}

export function recordCtaEvent(
  statsByPiece: Record<string, CtaStats>, pieceId: string, event: keyof CtaStats,
): Record<string, CtaStats> {
  const cur = statsByPiece[pieceId] ?? { shown: 0, clicked: 0, completed: 0 };
  return { ...statsByPiece, [pieceId]: { ...cur, [event]: cur[event] + 1 } };
}

/* ——— Eligibility (RI §11.7 matrix) ——— */

/** Goals + coaching layer: private (1-on-1) and online training clients
 *  only — NOT group-class-only clients. The diagram is for all clients. */
export function goalsAllowed(persona: Persona): boolean {
  return persona.kind === "pt" || persona.kind === "online";
}

/* ——— Retest surface (RI §12.3) ——— */

export interface RetestMeasure {
  id: string;
  name: string;
  unit: string;
  /** "real" = a test definition that exists today (workout-skeleton
   *  templates); "owed" = niche definition not yet written (§12.5 #17) —
   *  rendered as a placeholder, never as an invented test. */
  status: "real" | "owed";
  note?: string;
}

export const RETEST_MEASURES: RetestMeasure[] = [
  { id: "chair-stands", name: "Chair stands in 30 seconds", unit: "reps", status: "real" },
  { id: "single-leg-stand", name: "Single-leg stand, each leg", unit: "seconds", status: "real" },
  { id: "farmer-carry-test", name: "Farmer carry hold-and-walk", unit: "steps", status: "real" },
  { id: "timed-hold", name: "Timed hold, weaker hand (grip)", unit: "seconds", status: "real" },
  { id: "posture-check", name: "Posture improvement check", unit: "—", status: "owed", note: "Definition owed — the posture measure is not defined yet, so no test is shown." },
  { id: "balance-path", name: "Balance path check", unit: "—", status: "owed", note: "Definition owed — beyond the single-leg stand above, the balance-path measure is not defined yet." },
];

/* ——— Day-matched focus reminders (RI §11.7 coaching layer) ——— */

/** A reminder fires only on a day whose training hits the focus group.
 *  Cue content is NEVER invented here: reminder text is a marked
 *  placeholder owed from Gavin's own in-class cues (§12.2/§12.4). */
export function focusReminderForDay(
  focusGroups: MuscleGroupId[], dayGroups: MuscleGroupId[],
): MuscleGroupId | null {
  return focusGroups.find((g) => dayGroups.includes(g)) ?? null;
}

export const CUE_PLACEHOLDER_TEXT =
  "Focus reminder — Gavin's cue for this muscle goes here. (Placeholder: cue content is owed from Gavin's own in-class cues and is never invented.)";
