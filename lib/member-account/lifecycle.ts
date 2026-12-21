// S-E6 (G1 plan Stage 3) — lifecycle email triggers wired to
// the new system's events. Each decided trigger emits its step
// into the outbox (the mailer switch is E-03's; sends stay
// Gavin/Grim-only until launch):
//   - settlement — fires regardless of onboarding completion
//     (the settled-but-never-onboarded buyer is reached as a
//     first-class case, N6-3);
//   - onboarding completion; retest submitted; lapse;
//   - trial week-3 reach (B-12, M5-1) — keyed to the trial
//     clock, for the neither-engaged trial user, linking to the
//     floor-state Keep Your Plan surface;
//   - retest-due (A-05, M6-1) — keyed to the retest DUE DATE on
//     the member record, not to a retest happening; its link
//     lands on the retest surface (reach vs completion stays
//     measurable);
//   - screen-expiry warning (D-07, M5-3/Bell N6-1) — emits no
//     later than 30 days before expiry, while the screen is
//     still valid.
// Every subject is promise-checked against what the email and
// its destination deliver (M2-1). THE SAFETY HOLD (Bell N-4):
// an incomplete-by-safety record receives no training content
// in any lifecycle email until clearance is recorded — held
// steps are emitted as notices without training content.
// Copy is in Gavin's voice ("I"), zero-contact: every CTA is a
// link, never a reply ask. Copy approval for real sends is
// Gavin's standing gate.

import type { Person } from "../purchase-system/types";
import { subjectPromiseViolation } from "./plan-updates";

export interface LifecycleStep {
  kind:
    | "settlement_welcome" | "onboarding_complete" | "retest_received"
    | "lapse_notice" | "trial_week3_reach" | "retest_due" | "screen_expiry_warning";
  to: string;
  subject: string;
  body: string;
  cta_link: string;
  training_content: boolean;
}

const BASE = "https://flbesttrainer.com";
const DAY_MS = 24 * 3600_000;

function step(
  kind: LifecycleStep["kind"], person: Person, subject: string, body: string,
  cta: string, trainingContent: boolean, held: boolean,
): LifecycleStep {
  const violation = subjectPromiseViolation(subject, trainingContent);
  if (violation) throw new Error(violation);
  return {
    kind,
    to: person.emails[0],
    subject,
    body: held && trainingContent
      ? "I am holding your training content until your clearance is recorded — your purchase and your place are exactly as you left them, and everything opens the moment the clearance lands."
      : body,
    cta_link: cta,
    training_content: trainingContent && !held,
  };
}

const held = (p: Person & { onboarding_state?: string }) => p.onboarding_state === "incomplete-by-safety";

export function onSettlement(person: Person, now: number): LifecycleStep {
  void now;
  return step("settlement_welcome", person,
    "You're in — here's your first step",
    "Welcome. Your purchase is settled and your account is ready. Your first step is the short setup — it builds your first week around your space and your equipment.",
    `${BASE}/member-account`, true, held(person));
}

export function onOnboardingComplete(person: Person): LifecycleStep {
  return step("onboarding_complete", person,
    "Your first week is ready",
    "Your setup is done and your first week is built. It is in your account whenever you are ready to start.",
    `${BASE}/member-account`, true, held(person));
}

export function onRetestSubmitted(person: Person): LifecycleStep {
  return step("retest_received", person,
    "Your retest is in — here's what it says",
    "Your retest is recorded. Your numbers, side by side with your baseline, are in your account.",
    `${BASE}/member-account`, false, held(person));
}

export function onLapse(person: Person): LifecycleStep {
  return step("lapse_notice", person,
    "Your membership has paused — everything is still here",
    "Your membership has lapsed, so nothing new is being charged. Your plans, your credit, and your numbers are all still here whenever you come back.",
    `${BASE}/member-account`, false, held(person));
}

/** The trial week-3 reach: emits at the start of week 3 of the
 *  trial block for a user who has done NEITHER the baseline nor
 *  a proof tap — the email's only job is to bring them to the
 *  already-rendered floor-state surface. */
export function trialWeek3Reach(person: Person, input: { has_baseline: boolean; has_proof_tap: boolean }, now: number): LifecycleStep | null {
  const trial = person.trial;
  if (!trial || trial.completed_at) return null;
  if (input.has_baseline || input.has_proof_tap) return null; // the reach is for the neither-engaged only
  const week3Start = Date.parse(trial.started_at) + 14 * DAY_MS;
  if (now < week3Start) return null;
  return step("trial_week3_reach", person,
    "Your trial plan is waiting — see what it holds for you",
    "You are halfway through your free trial block. Your plan page shows the problem you came in for and what keeping the plan would hold — it takes a minute to look.",
    `${BASE}/member-account#keep-your-plan`, false, held(person));
}

/** The retest-due reach: keyed to the DUE DATE (A-05's record),
 *  emitting when the due date arrives and no retest is recorded
 *  yet. The link lands on the retest surface itself. */
export function retestDueReach(person: Person, input: { due_at: string; retest_recorded: boolean }, now: number): LifecycleStep | null {
  if (input.retest_recorded) return null;
  if (now < Date.parse(input.due_at)) return null;
  return step("retest_due", person,
    "Your retest is due — it takes a few minutes",
    "Your retest is due. It uses the same tests, in the same conditions as your baseline, and it is how we prove — in your own numbers — what the block did.",
    `${BASE}/member-account#retest`, false, held(person));
}

/** The screen-expiry warning: emits inside the final 30 days
 *  before the health screen expires, while it is still valid —
 *  never after expiry (a warning that arrives late is a lockout
 *  notice, not a warning). */
export function screenExpiryWarning(person: Person, input: { screen_expires_at: string }, now: number): LifecycleStep | null {
  const expiry = Date.parse(input.screen_expires_at);
  if (now > expiry) return null;
  if (now < expiry - 30 * DAY_MS) return null;
  return step("screen_expiry_warning", person,
    "Your health screen renewal is coming up",
    "Your health screen expires soon. Renewing it takes a few minutes and keeps your training open without a pause — the renewal is in your account.",
    `${BASE}/member-account`, false, held(person));
}
