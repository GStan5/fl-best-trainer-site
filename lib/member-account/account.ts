// S-C4 (G1 plan Stage 3) — the member account SHELL for the online
// product: the surface the other Stage-3 slices land in. It renders,
// from records that already exist —
//   - the entitlement view (B-01's statement, via the wired driver),
//   - the onboarding resume banner (Gate 3 spec: an unfinished record
//     resumes where it stopped, never restarts),
//   - my-week: the A-01 skeleton render on the member's own record,
//     INCLUDING S-A16's in-training safety surface (the day's
//     boundary wording rendered with the day; the pain flag, which
//     records a pain event the engine's same-day suppression reads;
//     the can't-do swap, offered from the engine's cantDoTodaySwap),
//   - the banked side-plan choice state (Gate 3 A4).
// The shell depends on D-02's record + B-01's statement only (the
// plan's acyclic phasing); A-05/A-06/B-06/B-07 render inside it as
// later slices and are not the shell's dependencies.
//
// Member-state overlay: pain events and recorded swaps live in an
// account-side store keyed by email (preview: file-backed), merged
// onto the record-derived MemberState at render — the engine reads
// one MemberState, the record stays the record.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { AnswerRecord } from "../onboarding/types";
import { completionStatus, resumeStep } from "../onboarding/flow";
import { screeningFor } from "../onboarding/parq";
import { EXERCISE_BY_ID, TEMPLATES } from "../workout-skeleton/data";
import { cantDoTodaySwap, renderDay } from "../workout-skeleton/engine";
import type { DayKey, MemberState, PainEvent, RenderResult } from "../workout-skeleton/types";
import type { WiredStatement } from "../purchase-system/wired-checkout";

// ——— The account-side overlay store ———

export interface AccountOverlay {
  pain_events: PainEvent[];
  swaps: { date: string; day_key: DayKey; from_exercise_id: string; to_exercise_id: string }[];
}

const emptyOverlay = (): AccountOverlay => ({ pain_events: [], swaps: [] });

export interface AccountOverlayStore {
  read(email: string): AccountOverlay;
  write(email: string, overlay: AccountOverlay): void;
}

export class InMemoryAccountOverlayStore implements AccountOverlayStore {
  private byEmail = new Map<string, AccountOverlay>();
  read(email: string): AccountOverlay {
    return this.byEmail.get(email.toLowerCase()) ?? emptyOverlay();
  }
  write(email: string, overlay: AccountOverlay): void {
    this.byEmail.set(email.toLowerCase(), overlay);
  }
}

export class FileAccountOverlayStore implements AccountOverlayStore {
  constructor(private readonly path: string) {}
  private loadAll(): Record<string, AccountOverlay> {
    if (!existsSync(this.path)) return {};
    return JSON.parse(readFileSync(this.path, "utf8")) as Record<string, AccountOverlay>;
  }
  read(email: string): AccountOverlay {
    return this.loadAll()[email.toLowerCase()] ?? emptyOverlay();
  }
  write(email: string, overlay: AccountOverlay): void {
    const all = this.loadAll();
    all[email.toLowerCase()] = overlay;
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(all, null, 2));
  }
}

// ——— The member state the engine reads, from the record + overlay ———

export function memberStateForRecord(r: AnswerRecord, overlay: AccountOverlay): MemberState {
  const clearance = r.parq?.clearance;
  const minutes = r.quiz?.q7_time?.minutes_per_session;
  return {
    id: r.account_id ?? r.record_id,
    label: "member account",
    profile: {
      level: r.level_seed ?? 1,
      reported_problems: [...r.stated_problems],
      flagged_joints: [...(r.quiz?.q4_pushback ?? [])],
      support_level: "within_reach",
      equipment: [...(r.equipment?.equipment ?? [])],
      timezone: "America/New_York",
      date_of_birth: null,
      goals: [],
    },
    screening: {
      status: clearance === "clear_doctor_recommended" ? "cleared" : "passed",
      // S-D07 remainder (ii): real flags through (see flow.ts's
      // memberStateFor — one derivation, screeningFor, both callers).
      ...screeningFor(r),
    },
    subscription: null,
    entitlements: [{
      plan_ref: "flagship-v1",
      source: r.variant === "trial" ? "trial" : "purchase",
      owned_forever: r.variant !== "trial",
      status: "active", price_paid: null,
    }],
    flagship_duration_setting: minutes === undefined ? 60 : minutes >= 45 ? 60 : 30,
    programs: { "flagship-v1": { rest_preference: 1.0 } },
    unlock_choices: [], sessions: [],
    pain_events: [...overlay.pain_events],
    week_index: 1, slot_state: {}, rotated_out: {},
  } as MemberState;
}

// ——— The shell's view ———

export interface AccountDayView {
  day_key: DayKey;
  boundary_wording: string | null;
  blocked: string | null;
  /** Today's sharp/boundary pain flags on this day's exercises —
   *  the engine acts on them in the render itself (the flagged
   *  exercise is substituted by its safe variant or fallback, or
   *  the day blocks); the account names them in the open. */
  pain_flags: { exercise_id: string; name: string }[];
  entries: {
    entry_ref: string; exercise_id: string; name: string;
    swap_offer: string | null; // the easier variant's name, when the engine offers one
    suppressed: boolean;
  }[];
}

export interface AccountView {
  email: string;
  owns: string[];
  credit_basis: number | null;
  bridge_covered_cycles: number;
  next_cycle_charge: { amount: number; starts_at: string } | null;
  resume_step: string | null;
  onboarding_complete: boolean;
  safety_hold: boolean;
  banked_side_plan_choice: boolean;
  week: AccountDayView[];
}

export interface AccountInputs {
  email: string;
  statement: WiredStatement | null;
  record: AnswerRecord | null;
  overlay: AccountOverlay;
  todayISO: string;
  nowISO: string;
}

export function buildAccountView(input: AccountInputs): AccountView {
  const { record, overlay } = input;
  const status = record ? completionStatus(record, input.nowISO) : null;
  const safetyHold = status?.state === "incomplete_by_safety";
  let week: AccountDayView[] = [];
  if (record && !safetyHold) {
    const member = memberStateForRecord(record, overlay);
    const template = TEMPLATES["flagship-v1"];
    week = template.days.map((day) => {
      const rendered: RenderResult = renderDay(member, template, day.day_key, input.todayISO);
      const entries = rendered.entries.map((e) => {
        const swap = cantDoTodaySwap(member, e.exercise, day.day_key, input.todayISO);
        return {
          entry_ref: e.entry_ref,
          exercise_id: e.exercise.id,
          name: e.exercise.name,
          swap_offer: swap.ok ? swap.exercise.name : null,
          suppressed: false,
        };
      });
      // The engine's same-day suppression REMOVES a pain-flagged
      // exercise from the render and lists it in daily_inactive —
      // the account shows it as suppressed (what happened, in the
      // open), never silently missing.
      for (const inactive of rendered.daily_inactive) {
        if (entries.some((e) => e.exercise_id === inactive.exercise_id)) continue;
        entries.push({
          entry_ref: inactive.exercise_id,
          exercise_id: inactive.exercise_id,
          name: EXERCISE_BY_ID[inactive.exercise_id]?.name ?? inactive.exercise_id,
          swap_offer: null,
          suppressed: true,
        });
      }
      return {
        day_key: day.day_key,
        boundary_wording: template.boundary_wording,
        blocked: rendered.blocked,
        // A flag is attributed by the exercise's own day_fit — the
        // flagged exercise may already be substituted out of the
        // render by the time the view is built, so the render
        // itself cannot say which day it belonged to.
        pain_flags: overlay.pain_events
          .filter((p) => p.date === input.todayISO && p.kind === "sharp/boundary"
            && ((EXERCISE_BY_ID[p.exercise_id]?.day_fit ?? []) as string[]).includes(day.day_key))
          .map((p) => ({ exercise_id: p.exercise_id, name: EXERCISE_BY_ID[p.exercise_id]?.name ?? p.exercise_id })),
        entries,
      };
    });
  }
  return {
    email: input.email,
    owns: input.statement?.owns ?? [],
    credit_basis: input.statement?.credit_basis ?? null,
    bridge_covered_cycles: input.statement?.bridge_covered_cycles ?? 0,
    next_cycle_charge: input.statement?.next_cycle_charge ?? null,
    resume_step: record ? resumeStep(record) : null,
    onboarding_complete: status?.state === "complete",
    safety_hold: safetyHold,
    banked_side_plan_choice: record?.free_plan_banked ?? false,
    week,
  };
}

// ——— S-A16 actions: the pain flag + the can't-do swap ———

/** Flag pain on an exercise: records the pain event the engine's
 *  same-day suppression reads (sharp/boundary suppresses the day). */
export function flagPain(
  store: AccountOverlayStore, email: string,
  input: { exercise_id: string; date: string; kind: PainEvent["kind"] },
): AccountOverlay {
  const overlay = store.read(email);
  overlay.pain_events.push({ exercise_id: input.exercise_id, date: input.date, kind: input.kind });
  store.write(email, overlay);
  return overlay;
}

/** Take the can't-do swap the engine offers; records the choice.
 *  No offer → throws, so a surface can never record a swap the
 *  engine did not offer. */
export function takeSwap(
  store: AccountOverlayStore, email: string, member: MemberState,
  input: { day_key: DayKey; exercise_id: string; date: string },
): AccountOverlay {
  const rendered = renderDay(member, TEMPLATES["flagship-v1"], input.day_key, input.date);
  const entry = rendered.entries.find((e) => e.exercise.id === input.exercise_id);
  if (!entry) throw new Error(`account: ${input.exercise_id} is not on the ${input.day_key} day`);
  const swap = cantDoTodaySwap(member, entry.exercise, input.day_key, input.date);
  if (!swap.ok) throw new Error(`account: no swap is offered for ${input.exercise_id} today`);
  const overlay = store.read(email);
  overlay.swaps.push({
    date: input.date, day_key: input.day_key,
    from_exercise_id: input.exercise_id, to_exercise_id: swap.exercise.id,
  });
  store.write(email, overlay);
  return overlay;
}
