// S-NG6 (PLAN-006 §8.5/§8.6) — the per-subscriber, per-guide
// enrolment state machine for niche sequences. Pure logic over plain
// records (the site sequence machinery owns persistence; this module
// owns the rules). Days are integer day numbers on the enrolment's
// own clock — Day 0 is the signup day, or the dequeue day for a
// queued enrolment (§8.6).
//
// Send-gate note: §8.6 rules that steps held by the send gate
// RE-ANCHOR when the gate reopens (held-expired for superseded
// steps). That is this system's rule and differs deliberately from
// the incumbent sequence's blackout note in lib/ladder.ts, which
// governs the incumbent's machinery only.

import { marketingSendAllowed } from "../ladder";
import { nicheSequenceForGuide, type NicheStepId } from "./sequences";

export type BranchState =
  | "ungated" | "queued" | "displaced" | "engaged" | "no-signal"
  | "restarted" | "safety-stopped" | "buyer" | "not-right-plan"
  | "abandoned" | "replaced" | "finished";

export interface Enrolment {
  enrolment_id: string;
  guide_id: string;
  branch_state: BranchState;
  current_step: string; // next step id due, or "done"
  enrolled_at: number; // day number
  queued_at: number | null;
  dequeue_at: number | null; // scheduled dequeue day (also §6.2's [date])
  day0: number | null; // the day this enrolment's clock starts
  gate_branch_code: string | null; // §6.3 — branch_state "ungated" IS its absence
  gate_attestation_at: number | null;
  followup_direction_codes: string[];
  followup_seen_to: string | null;
  recheck_submitted_at: number | null;
  step3c_fired_at: number | null;
  finished_at: number | null;
  held_steps: string[]; // steps held by the send gate, re-anchored at reopening (§8.6)
}

export interface SubscriberSeq {
  active: Enrolment | null;
  queued: Enrolment | null;
  history: Enrolment[]; // closed instances, standing (§8.5)
  safety_flag: boolean; // subscriber-level (§8.2) — only doctor-confirmed lifts it
}

export function emptySubscriber(): SubscriberSeq {
  return { active: null, queued: null, history: [], safety_flag: false };
}

let seqCounter = 0;
function freshEnrolment(guideId: string, day: number): Enrolment {
  seqCounter += 1;
  return {
    enrolment_id: `enr-${guideId}-${day}-${seqCounter}`,
    guide_id: guideId,
    branch_state: "ungated",
    current_step: "step-0",
    enrolled_at: day,
    queued_at: null,
    dequeue_at: null,
    day0: null,
    gate_branch_code: null,
    gate_attestation_at: null,
    followup_direction_codes: [],
    followup_seen_to: null,
    recheck_submitted_at: null,
    step3c_fired_at: null,
    finished_at: null,
    held_steps: [],
  };
}

/** Step due-days on an enrolment's clock (§8.1): +2/+4/+7/+14 from
 *  its Day 0. The restarted track re-anchors the same offsets from
 *  its restart day (Step 3 at +7, Step 4 at +14 — §8.1). */
export function stepDueDay(enrolment: Enrolment, step: NicheStepId): number | null {
  if (enrolment.day0 === null) return null;
  const offsets: Record<string, number> = {
    "step-0": 0, "step-1": 2, "step-2": 4, "step-3a": 7, "step-3b": 7, "step-4": 14,
  };
  const off = offsets[step];
  return off === undefined ? null : enrolment.day0 + off;
}

export type SignupChoice = "queue" | "start-now" | "queue-in-place";

export interface ConfirmationContext {
  flagged: boolean;
  choice: SignupChoice;
  third: boolean; // she already has one active AND one queued
  newGuide: string;
  currentGuide: string;
  queuedGuide: string;
  dequeueDate: string; // §6.2's [date] = dequeue_at, formatted by the caller
}

/** §6.2's confirmation wordings, verbatim — one variant per exact
 *  choice, flagged variants never promise a date. */
export function confirmationText(ctx: ConfirmationContext): string {
  const { flagged, choice, third, newGuide, currentGuide, queuedGuide, dequeueDate } = ctx;
  const tap = "once you've talked to your doctor and tapped 'I talked to my doctor' on the first page of the guide";
  if (!flagged) {
    if (!third && choice === "queue")
      return `Your ${newGuide} is yours now — its emails start when your current week finishes, on ${dequeueDate}.`;
    if (!third && choice === "start-now")
      return `Start ${newGuide} now — this stops your ${currentGuide} emails where they are. You can pick that guide up where you left it later.`;
    if (third && choice === "queue-in-place")
      return `Your ${newGuide} is yours now — it takes ${queuedGuide}'s place in line, and its emails start when your current week finishes, on ${dequeueDate}. ${queuedGuide} is still yours to read, and you can line it up again later.`;
    if (third && choice === "start-now")
      return `Start ${newGuide} now — this stops your ${currentGuide} emails where they are, and ${queuedGuide} stays lined up next. You can pick ${currentGuide} up where you left it later.`;
  } else {
    if (!third && choice === "queue")
      return `Your ${newGuide} is yours now. Its emails start ${tap}, and when it reaches the front of your line.`;
    if (!third && choice === "start-now")
      return `Your ${newGuide} is yours now. Its emails start ${tap}. Your ${currentGuide} emails have stopped where they are. You can pick ${currentGuide} up where you left it later.`;
    if (third && choice === "queue-in-place")
      return `Your ${newGuide} is yours now — it takes ${queuedGuide}'s place in line. Its emails start ${tap}, and when it reaches the front of your line. ${queuedGuide} is still yours to read, and you can line it up again later.`;
    if (third && choice === "start-now")
      return `Your ${newGuide} is yours now. Its emails start ${tap}. Your ${currentGuide} emails have stopped where they are, and ${queuedGuide} stays lined up next. You can pick ${currentGuide} up where you left it later.`;
  }
  throw new Error(`No confirmation variant for choice ${choice} third=${third}`);
}

export interface SignupResult {
  state: SubscriberSeq;
  enrolment: Enrolment;
  refused?: string; // e.g. the finished 30-day rule
}

/** A signup (or re-signup) for a guide. Handles §8.6's six re-entry
 *  cases: in-progress resume, replaced resume, finished 30-day rule,
 *  safety-stopped fresh gate, displaced re-queue, abandoned fresh
 *  enrolment. Artefact delivery is immediate in all cases — this
 *  machine governs the sequence, never the guide itself. */
export function signup(
  state: SubscriberSeq,
  guideId: string,
  day: number,
  choice: SignupChoice = "queue",
): SignupResult {
  const next: SubscriberSeq = { ...state, history: [...state.history] };

  // Same-guide re-entry cases first (§8.6's list).
  const prior = [next.active, next.queued, ...next.history].find(
    (e) => e && e.guide_id === guideId,
  ) as Enrolment | undefined;
  if (prior) {
    if (prior.branch_state === "replaced") {
      // Resume from the stopped step, no wait; gate not re-run unless
      // a safety-stop voided its attestation (it would read ungated).
      return place(next, prior, day, choice, true);
    }
    if (prior.branch_state === "finished") {
      if (prior.finished_at !== null && day < prior.finished_at + 30) {
        return { state: next, enrolment: prior, refused: "finished-restart-30-days" };
      }
      // At/after 30 days: a fresh enrolment; the finished record stands.
      return place(next, freshEnrolment(guideId, day), day, choice, false);
    }
    if (prior.branch_state === "displaced") {
      // Re-queue reads the surviving gate fields and resets the
      // clock fields (§8.5).
      prior.queued_at = day;
      prior.dequeue_at = null;
      return place(next, prior, day, "queue", true);
    }
    if (prior.branch_state === "abandoned") {
      // Fresh enrolment; the abandoned instance stands in history.
      return place(next, freshEnrolment(guideId, day), day, choice, false);
    }
    if (prior.branch_state === "safety-stopped") {
      // Fresh gate ending in doctor-confirmed where the flag requires it.
      return place(next, freshEnrolment(guideId, day), day, choice, false);
    }
    // In-progress (active or queued): resume — the same enrolment.
    return { state: next, enrolment: prior };
  }
  return place(next, freshEnrolment(guideId, day), day, choice, false);
}

function place(
  state: SubscriberSeq,
  enrolment: Enrolment,
  day: number,
  choice: SignupChoice,
  resuming: boolean,
): SignupResult {
  // Remove any stale slot pointing at this enrolment.
  if (state.active?.enrolment_id === enrolment.enrolment_id) state.active = null;
  if (state.queued?.enrolment_id === enrolment.enrolment_id) state.queued = null;
  state.history = state.history.filter((e) => e.enrolment_id !== enrolment.enrolment_id);

  if (!state.active) {
    enrolment.branch_state = enrolment.gate_branch_code ? "engaged" : "ungated";
    enrolment.day0 = day;
    state.active = enrolment;
    return { state, enrolment };
  }
  if (choice === "start-now") {
    // The active is replaced: its step position is preserved (§8.5).
    const old = state.active;
    old.branch_state = "replaced";
    state.history.push(old);
    enrolment.branch_state = enrolment.gate_branch_code ? "engaged" : "ungated";
    enrolment.day0 = day;
    if (!resuming) enrolment.current_step = "step-0";
    state.active = enrolment;
    return { state, enrolment };
  }
  if (!state.queued) {
    enrolment.branch_state = "queued";
    enrolment.queued_at = day;
    enrolment.dequeue_at = null; // scheduled when the active ends (§8.6 triggers)
    state.queued = enrolment;
    return { state, enrolment };
  }
  // Third signup, queue-in-place: the standing queued enrolment is
  // displaced (out of the queue, gate fields intact).
  const displaced = state.queued;
  displaced.branch_state = "displaced";
  state.history.push(displaced);
  enrolment.branch_state = "queued";
  enrolment.queued_at = day;
  enrolment.dequeue_at = null;
  state.queued = enrolment;
  return { state, enrolment };
}

/** Gate completion (§6.3). Records the branch code + attestation —
 *  the only things recorded; answers are never transmitted or
 *  stored. `doctor-confirmation-pending` is recorded at the
 *  exception-YES moment, the named exception to completion-only. */
export function gateComplete(enrolment: Enrolment, branchCode: string, day: number): Enrolment {
  enrolment.gate_branch_code = branchCode;
  enrolment.gate_attestation_at = day;
  if (branchCode === "cleared" || branchCode === "follow-up-directed" || branchCode === "doctor-confirmed") {
    if (enrolment.branch_state === "ungated") enrolment.branch_state = "engaged";
  }
  return enrolment;
}

/** A gate completion recorded BEFORE the sunset rescues the
 *  enrolment (§8.6 rescue precedence); after abandonment, a gate
 *  completion is the deemed re-signup (§8.6). */
export function gateCompletionAfterAbandonment(guideId: string, day: number, branchCode: string): Enrolment {
  const e = freshEnrolment(guideId, day); // enrolled_at = the gate-recording day
  e.gate_branch_code = branchCode;
  e.gate_attestation_at = day; // the attestation attaches to the fresh enrolment
  e.branch_state = "engaged";
  e.day0 = day; // or its dequeue day if it queues — place() via signup governs
  return e;
}

/** Safety-stop (§8.2): clears the gate record for that guide and
 *  raises the subscriber-level flag. */
export function safetyStop(state: SubscriberSeq, enrolment: Enrolment): SubscriberSeq {
  enrolment.gate_branch_code = null;
  enrolment.gate_attestation_at = null;
  enrolment.followup_direction_codes = [];
  enrolment.followup_seen_to = null;
  enrolment.branch_state = "safety-stopped";
  state.safety_flag = true;
  return state;
}

/** Only a doctor-confirmed gate exit lifts the subscriber flag
 *  (§6.3/§8.6); an all-NO pass does not. */
export function maybeLiftFlag(state: SubscriberSeq, branchCode: string): SubscriberSeq {
  if (branchCode === "doctor-confirmed") state.safety_flag = false;
  return state;
}

/** The ungated-abandonment sunset (§8.6): no gate record 14 days
 *  after the gate reminder → abandoned, and the queue dequeues the
 *  next day. A doctor-pending pause has NO sunset, by design. */
export function applySunset(enrolment: Enrolment, gateReminderDay: number, day: number): boolean {
  if (enrolment.gate_branch_code !== null) return false; // any record rescues
  if (enrolment.branch_state !== "ungated" && enrolment.branch_state !== "queued") return false;
  if (day >= gateReminderDay + 14) {
    enrolment.branch_state = "abandoned";
    return true;
  }
  return false;
}

export type DequeueTrigger =
  | "finish" // Step 4 sent → next day
  | "buyer" // after the buyer's Step 4 check-in sends → next day
  | "not-right-plan" // → next day
  | "safety-stopped" // day after its Day-14 check-in; an early flag lift does NOT advance it
  | "sunset" // the day after abandonment
  | "flag-lift"; // the next day after the flag lifts (a safety pause has no sunset)

/** Schedule the queued enrolment's dequeue under a trigger (§8.6's
 *  table). Returns the dequeue day, or null when no queue waits. */
export function scheduleDequeue(state: SubscriberSeq, trigger: DequeueTrigger, eventDay: number): number | null {
  if (!state.queued) return null;
  const dequeueDay = eventDay + 1;
  state.queued.dequeue_at = dequeueDay;
  return dequeueDay;
}

/** Dequeue day arrives: the queued enrolment becomes active and its
 *  Day 0 is the dequeue day — dequeue day overrides any gate-day
 *  re-anchor (§8.6). */
export function applyDequeue(state: SubscriberSeq, day: number): SubscriberSeq {
  const q = state.queued;
  if (!q || q.dequeue_at === null || day < q.dequeue_at) return state;
  if (state.active) state.history.push(state.active);
  q.branch_state = q.gate_branch_code ? "engaged" : "ungated";
  q.day0 = day;
  q.dequeue_at = null;
  state.active = q;
  state.queued = null;
  return state;
}

/** Step 4 sent: the active finishes — finished_at is that day, the
 *  only finish event the rules name (§8.5). */
export function finishActive(state: SubscriberSeq, day: number): SubscriberSeq {
  const a = state.active;
  if (!a) return state;
  a.branch_state = "finished";
  a.finished_at = day;
  a.current_step = "done";
  state.history.push(a);
  state.active = null;
  scheduleDequeue(state, "finish", day);
  return state;
}

/** Step 3c (§8.1): fires once per enrolment, on the first qualifying
 *  re-check submission, only before Step 4 sends. A worse/stopped
 *  re-check routes to §8.2 instead and never fires it. */
export function fireStep3c(
  enrolment: Enrolment,
  opts: { day: number; step4Sent: boolean; recheckOutcome: "ok" | "worse-or-stopped" },
): "fired" | "already-fired" | "after-step-4" | "routed-to-safety" {
  if (opts.recheckOutcome === "worse-or-stopped") return "routed-to-safety";
  if (opts.step4Sent) return "after-step-4";
  if (enrolment.step3c_fired_at !== null) return "already-fired";
  enrolment.recheck_submitted_at = opts.day;
  enrolment.step3c_fired_at = opts.day;
  return "fired";
}

export interface SendCheck {
  allowed: boolean;
  blockedBy: string | null;
}

/** §8.6's pre-send checks. Step 0's carve-out is scoped by name:
 *  exempt from the active-sequence, subscriber-flag, buyer/trial and
 *  gate-branch checks — still subject to the send gate (and to the
 *  sequence being active, which at build it never is). */
export function canSendNicheStep(
  guideId: string,
  step: NicheStepId,
  enrolment: Enrolment,
  subscriber: SubscriberSeq,
  email: string,
): SendCheck {
  // The send gate applies to every step, Step 0 by name (§14.8).
  if (!marketingSendAllowed(email)) return { allowed: false, blockedBy: "send-gate" };
  const seq = nicheSequenceForGuide(guideId);
  if (!seq || !seq.active) return { allowed: false, blockedBy: "sequence-inactive" };
  if (step === "step-0") return { allowed: true, blockedBy: null };
  if (subscriber.safety_flag) return { allowed: false, blockedBy: "subscriber-flag" };
  if (enrolment.branch_state === "not-right-plan") return { allowed: false, blockedBy: "not-right-plan" };
  if (enrolment.branch_state === "buyer" && step !== "step-4") return { allowed: false, blockedBy: "buyer" };
  if (enrolment.gate_branch_code === null || enrolment.gate_branch_code === "doctor-confirmation-pending") {
    // Beyond the gate reminder / doctor-first message, an ungated or
    // doctor-pending enrolment receives nothing (§8.6).
    if (step !== "gate-reminder" && step !== "doctor-first") {
      return { allowed: false, blockedBy: "gate-branch" };
    }
  }
  if (subscriber.active?.enrolment_id !== enrolment.enrolment_id && step !== "gate-reminder") {
    return { allowed: false, blockedBy: "not-active-sequence" };
  }
  return { allowed: true, blockedBy: null };
}

/** Send-gate reopening (§8.6): held steps re-anchor — earliest sends
 *  at reopening, later steps re-space on the cadence; superseded
 *  steps are recorded held-expired, never silently dropped. */
export function reanchorHeldSteps(enrolment: Enrolment, reopenDay: number): { reanchoredTo: number; expired: string[] } {
  const expired: string[] = [];
  // Steps whose content a later step has superseded expire; the rest
  // re-anchor by moving Day 0 so the next due step lands on reopenDay.
  const order: NicheStepId[] = ["step-0", "step-1", "step-2", "step-3a", "step-4"];
  const nextIdx = order.indexOf(enrolment.current_step as NicheStepId);
  for (const held of enrolment.held_steps) {
    if (order.indexOf(held) < nextIdx) expired.push(held);
  }
  enrolment.held_steps = [];
  if (enrolment.day0 !== null && nextIdx >= 0) {
    const offsets: Record<string, number> = { "step-0": 0, "step-1": 2, "step-2": 4, "step-3a": 7, "step-4": 14 };
    enrolment.day0 = reopenDay - (offsets[enrolment.current_step] ?? 0);
  }
  return { reanchoredTo: reopenDay, expired };
}
