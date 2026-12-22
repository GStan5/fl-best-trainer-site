// Client hub — types. Preview build (not linked from the live site).
// Spec: classes-experience-design-2026-12-21.md (Rev 14) +
// routine-builder-owner-input-2026-12-21.md (§§1–13).
// All state here is DEMO data (lib/client-hub/demo-data.ts) — no database,
// no production records. Demo data is labelled as demo wherever it renders.

export type PersonaKind = "class" | "online" | "pt";

export interface Persona {
  id: string;
  kind: PersonaKind;
  firstName: string;
  fullName: string;
  premium: boolean;
  /** weightlifting_classes_remaining equivalent (class lane balance). */
  sessionsRemaining: number;
  classesAttended: number;
}

export type BookingStatus = "booked" | "attended" | "waitlist";

export interface ClassSession {
  id: string;
  /** ISO date (yyyy-mm-dd) in America/New_York. */
  date: string;
  /** "6:30 AM" style label. */
  timeLabel: string;
  startHour: number; // 6.5, 7.5, 7, 8
  setLabel: string; // "Set 1" | "Set 2"
  // DEMO-MODEL ADDITIONS (classes design §11.7 owed items): the production
  // records do not hold these fields today; the demo model carries them so
  // the §11.6 stat card can be exercised. Labelled owed in the design.
  instructor: string;
  classType: "Pull" | "Push" | "Legs" | "Upper body" | "Full body";
  cap: number;
  seatsTaken: number;
}

export interface Booking {
  id: string;
  personaId: string;
  sessionId: string;
  status: BookingStatus;
  kind: "self" | "guest";
  guestName?: string;
}

export interface SetLog {
  weightLb: number | null; // null = bodyweight
  reps: number | null; // null when timed/distance
  seconds?: number;
  steps?: number;
}

export interface ExerciseLog {
  exerciseId: string;
  exerciseName: string;
  /** ISO timestamp of the completed workout. */
  at: string;
  sets: SetLog[];
}

export interface TrainerNote {
  id: string;
  personaId: string;
  classDateLabel: string;
  body: string;
  /** Optional CTA target the note points the client at (§11.4 coupling). */
  ctaTarget?: "buy-more" | "refer" | "review";
  sessionsLeftAtSend?: number;
}

export interface Partner {
  id: string;
  name: string;
  relation: "Friend" | "Family";
  email: string;
}

export type MuscleGroupId =
  | "shoulders" | "chest" | "triceps" | "biceps" | "forearms" | "grip"
  | "upper-back" | "middle-back" | "lower-back" | "abs"
  | "quads" | "hamstrings" | "glutes" | "calves";

export type GlowState = "red" | "yellow" | "green" | "none";

export interface CtaVariant {
  pieceId: string; // piece-registry style ID (STAN-PP-49 pattern, §11.3)
  action: "review" | "share-progress" | "buy-more" | "refer" | "seasonal";
  label: string;
  sub?: string;
}

export interface CtaStats {
  shown: number;
  clicked: number;
  completed: number;
}

export type RoutineBlockKind = "training" | "sleep" | "rest" | "planning";

export interface RoutineBlock {
  id: string;
  personaId: string;
  kind: RoutineBlockKind;
  title: string;
  /** Day offset from the demo week's Monday: 0=Mon … 6=Sun. */
  dayOffset: number;
  timeLabel: string;
}

export interface FocusGoal {
  group: MuscleGroupId;
  goalText: string;
  /** 0..1 progress toward the goal (demo-measured). */
  progress: number;
  nextStep: string;
}
