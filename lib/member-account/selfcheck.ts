// S-A6b (G1 plan Stage 3) — the weekly self-check, built to the
// S-A6a spec: three questions, under a minute, one per week,
// written to the member's check record. The two spec rules the
// build must not drift from:
//   (a) a sharp-pain answer is a boundary event, not a timestamp —
//       it writes the pain event the engine's suppression reads
//       and surfaces the stop-and-get-checked wording;
//   (b) an uncompleted check is NOT a claim blocker — the record
//       is evidence the guarantee evaluation can read; nothing in
//       this module gates, denies, or discounts a claim.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { TEMPLATES } from "../workout-skeleton/data";
import { DAY_LEVEL_PAIN_EXERCISE_ID } from "../workout-skeleton/types";
import type { AccountOverlayStore } from "./account";
import { flagPain } from "./account";

export type SessionsAnswer = "all" | "most" | "some" | "none";
export type BodyAnswer = "fine" | "soreness_settled" | "sharp_pain";
export type DailyLifeAnswer = { item: string; change: "easier" | "same" | "harder" } | null;

/** The S-A6a spec's three boundary triggers (S-A6c wired the two
 *  the first build could not surface): sharp pain, dizziness, and a
 *  failed form check. Any one of them takes the boundary path —
 *  the stop-and-get-checked wording plus a pain event the engine's
 *  suppression reads. */
export type BoundaryTrigger = "sharp_pain" | "dizziness" | "form_check";

export interface SelfCheck {
  week_index: number;
  sessions: SessionsAnswer;
  body: BodyAnswer;
  daily_life: DailyLifeAnswer;
  recorded_at: string;
  /** Set when the body answer was a boundary event: the surface
   *  showed the stop-and-get-checked wording at this timestamp. */
  boundary_shown_at: string | null;
  /** Which boundary triggers this check carried (S-A6c). Empty for
   *  an ordinary check. (Records written before S-A6c predate the
   *  field; readers treat a missing field as the body answer only.) */
  boundary_triggers?: BoundaryTrigger[];
}

export interface SelfCheckStore {
  read(email: string): SelfCheck[];
  write(email: string, checks: SelfCheck[]): void;
}

export class InMemorySelfCheckStore implements SelfCheckStore {
  private byEmail = new Map<string, SelfCheck[]>();
  read(email: string): SelfCheck[] {
    return this.byEmail.get(email.toLowerCase()) ?? [];
  }
  write(email: string, checks: SelfCheck[]): void {
    this.byEmail.set(email.toLowerCase(), checks);
  }
}

export class FileSelfCheckStore implements SelfCheckStore {
  constructor(private readonly path: string) {}
  private loadAll(): Record<string, SelfCheck[]> {
    if (!existsSync(this.path)) return {};
    return JSON.parse(readFileSync(this.path, "utf8")) as Record<string, SelfCheck[]>;
  }
  read(email: string): SelfCheck[] {
    return this.loadAll()[email.toLowerCase()] ?? [];
  }
  write(email: string, checks: SelfCheck[]): void {
    const all = this.loadAll();
    all[email.toLowerCase()] = checks;
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(all, null, 2));
  }
}

export interface CompleteCheckInput {
  week_index: number;
  sessions: SessionsAnswer;
  body: BodyAnswer;
  daily_life: DailyLifeAnswer;
  /** The exercise the pain answer is about, where the member names
   *  one; the pain event lands on it. When none is named, the event
   *  is day-level (S-A6c): it suppresses the whole day rather than
   *  recording against an exercise the member never named. */
  pain_exercise_id?: string;
  /** S-A6c: the check's dizziness answer — a boundary trigger. */
  dizziness?: boolean;
  /** S-A6c: the check's form-check answer — a failed form check is
   *  a boundary trigger. */
  form_check_failed?: boolean;
  dateISO: string;
  atISO: string;
}

export interface CompleteCheckResult {
  check: SelfCheck;
  boundary_wording: string | null; // non-null when the boundary surfaced
}

/** Complete this week's check. One per week: a second completion
 *  for the same week replaces the first only before the week
 *  closes — here, same-week completion is refused in the open so
 *  the record stays a record, not a draft. */
export function completeSelfCheck(
  store: SelfCheckStore, overlayStore: AccountOverlayStore, email: string,
  input: CompleteCheckInput,
): CompleteCheckResult {
  const checks = store.read(email);
  if (checks.some((c) => c.week_index === input.week_index)) {
    throw new Error(`self-check: week ${input.week_index} already has its check — the record stands`);
  }
  // S-A6c: all three of the spec's triggers take the boundary path.
  const triggers: BoundaryTrigger[] = [];
  if (input.body === "sharp_pain") triggers.push("sharp_pain");
  if (input.dizziness) triggers.push("dizziness");
  if (input.form_check_failed) triggers.push("form_check");
  let boundaryWording: string | null = null;
  if (triggers.length > 0) {
    boundaryWording = TEMPLATES["flagship-v1"].boundary_wording;
    if (input.body === "sharp_pain" && input.pain_exercise_id) {
      flagPain(overlayStore, email, {
        exercise_id: input.pain_exercise_id, date: input.dateISO, kind: "sharp/boundary",
      });
    }
    // Day-level: unnamed sharp pain, dizziness, and a failed form
    // check name no single exercise — one day-level event suppresses
    // the day (the engine reads DAY_LEVEL_PAIN_EXERCISE_ID as every
    // exercise for that date), however many of the three fired.
    const dayLevel = (input.body === "sharp_pain" && !input.pain_exercise_id)
      || Boolean(input.dizziness) || Boolean(input.form_check_failed);
    if (dayLevel) {
      flagPain(overlayStore, email, {
        exercise_id: DAY_LEVEL_PAIN_EXERCISE_ID, date: input.dateISO, kind: "sharp/boundary",
      });
    }
  }
  const check: SelfCheck = {
    week_index: input.week_index,
    sessions: input.sessions,
    body: input.body,
    daily_life: input.daily_life,
    recorded_at: input.atISO,
    boundary_shown_at: boundaryWording ? input.atISO : null,
    boundary_triggers: triggers,
  };
  checks.push(check);
  store.write(email, checks);
  return { check, boundary_wording: boundaryWording };
}

/** The dated facts the guarantee evaluation reads (B-06/C-01 F5's
 *  training feed includes this record): weeks checked, weeks
 *  missed in the span, and the daily-life trajectory. Reading is
 *  all the guarantee does with it — spec rule (b): no claim is
 *  gated on any of this. */
export function selfCheckFeed(store: SelfCheckStore, email: string, currentWeek: number): {
  completed_weeks: number[];
  missed_weeks: number[];
  daily_life: { week_index: number; item: string; change: string }[];
} {
  const checks = store.read(email);
  const done = new Set(checks.map((c) => c.week_index));
  const missed: number[] = [];
  for (let w = 1; w < currentWeek; w++) if (!done.has(w)) missed.push(w);
  return {
    completed_weeks: [...done].sort((a, b) => a - b),
    missed_weeks: missed,
    daily_life: checks
      .filter((c) => c.daily_life)
      .map((c) => ({ week_index: c.week_index, item: c.daily_life!.item, change: c.daily_life!.change })),
  };
}
