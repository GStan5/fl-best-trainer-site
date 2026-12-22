// S-NG6 (PLAN-006 §8, §14.8) — the niche during-week sequences for
// the first three guides, BUILT BUT INACTIVE. Every sequence ships
// with active: false; the newsletter send gate
// (lib/ladder.ts NEWSLETTER_SEND_GATE_ON) stays ON; activation needs
// the guide live + Gavin's standing send-gate tap, which this system
// never asks for (§8.4). Bodies live in the governed draft artefacts
// (copyRef) — this module carries structure, subjects per §17(f)'s
// patterns, and timing only.

export type NicheStepId =
  | "step-0" // delivery, Day 0
  | "gate-reminder"
  | "step-1" // teaching, +2
  | "step-2" // mid-week, +4
  | "step-3a" // retest + upsell, +7
  | "step-3b" // restart branch, +7 (no-signal track, re-anchored)
  | "step-3c" // re-check follow-up, event-triggered
  | "step-4" // check-in, +14
  | "doctor-first"; // event-triggered safety message

export interface NicheStepDef {
  step: NicheStepId;
  // Days after Day 0 for clock steps; null for event-triggered steps.
  sendAfterDays: number | null;
  trigger: "clock" | "recheck-submit" | "gate-branch";
  subjectPattern: string; // §17(f) — [Guide] and bracketed slots fill at send
  primaryCtaLabel: string | null; // §17(f): the label IS the destination's name
  primaryCtaDestination: string | null;
}

const STEPS: NicheStepDef[] = [
  { step: "step-0", sendAfterDays: 0, trigger: "clock", subjectPattern: "[Guide] — your free week is here", primaryCtaLabel: "Your screening and first steps", primaryCtaDestination: "gate" },
  { step: "gate-reminder", sendAfterDays: null, trigger: "gate-branch", subjectPattern: "[Guide] — your first step is still waiting", primaryCtaLabel: "Your screening and first steps", primaryCtaDestination: "gate" },
  { step: "step-1", sendAfterDays: 2, trigger: "clock", subjectPattern: "[Guide] — Day 2: [the teaching point in plain words]", primaryCtaLabel: "Today's session", primaryCtaDestination: "day-page" },
  { step: "step-2", sendAfterDays: 4, trigger: "clock", subjectPattern: "[Guide] — Day 4: [the sticking point in plain words]", primaryCtaLabel: "Today's session", primaryCtaDestination: "day-page" },
  { step: "step-3a", sendAfterDays: 7, trigger: "clock", subjectPattern: "[Guide] — Day 7: your re-check", primaryCtaLabel: "Your re-check", primaryCtaDestination: "recheck-page" },
  { step: "step-3b", sendAfterDays: 7, trigger: "clock", subjectPattern: "[Guide] — start again smaller, when you're ready", primaryCtaLabel: "Today's session", primaryCtaDestination: "day-page" },
  { step: "step-3c", sendAfterDays: null, trigger: "recheck-submit", subjectPattern: "[Guide] — your two numbers", primaryCtaLabel: "Your re-check", primaryCtaDestination: "recheck-page" },
  { step: "step-4", sendAfterDays: 14, trigger: "clock", subjectPattern: "[Guide] — your check-in, the test if you want it, and smaller doors", primaryCtaLabel: "Find your number", primaryCtaDestination: "test-surface" },
  { step: "doctor-first", sendAfterDays: null, trigger: "gate-branch", subjectPattern: "[Guide] — please read this first", primaryCtaLabel: "What to do next", primaryCtaDestination: "not-right-plan-page" },
];

export interface NicheSequence {
  sequence_id: string;
  guide_id: string;
  active: false; // always false at build (§8.4)
  copyRef: string;
  steps: NicheStepDef[];
}

export const NICHE_SEQUENCES: NicheSequence[] = [
  { sequence_id: "niche-guide-02", guide_id: "guide-02", active: false, copyRef: "guide-drafts/guide-02-balance-DRAFT.md", steps: STEPS },
  { sequence_id: "niche-guide-03", guide_id: "guide-03", active: false, copyRef: "guide-drafts/guide-03-grip-DRAFT.md", steps: STEPS },
  { sequence_id: "niche-guide-04", guide_id: "guide-04", active: false, copyRef: "guide-drafts/guide-04-sit-stand-DRAFT.md", steps: STEPS },
];

export function nicheSequenceForGuide(guideId: string): NicheSequence | null {
  return NICHE_SEQUENCES.find((s) => s.guide_id === guideId) ?? null;
}

export function stepDef(sequence: NicheSequence, step: NicheStepId): NicheStepDef {
  const def = sequence.steps.find((s) => s.step === step);
  if (!def) throw new Error(`No step def ${step} in ${sequence.sequence_id}`);
  return def;
}
