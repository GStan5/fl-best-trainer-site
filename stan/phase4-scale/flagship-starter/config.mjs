// Flagship / Starter system templates — profile config.
// Preview-only pure logic. No database, network, payment, email, or site
// imports; nothing in the live site imports this.
//
// Content rule: build the system now, owner content later. Exercise
// content ids, cues, demos, equipment needs, substitutes, sets, reps,
// rest, and minutes are null seams here — never invented. Seam ids,
// when content arrives, must be registry-issued opaque ids
// (reg:<kind>:<8-32 hex>) or labelled synthetic fixture ids
// (fixture:<kind>:<8-32 hex>); free authored names are rejected.
// Slot ids are
// structural movement-pattern placeholders only (push/pull/legs/starter
// slot numbers); they name no exercise. Prices never live here: they
// arrive via a resolver input or stay null/gated. Starter shape,
// completer, founder, and claim decisions remain open/gated.

const slot = (slotId, movementPattern) => ({
  slotId,
  movementPattern,
  contentId: null, // seam: exercise content owed
  cueId: null, // seam: cue content owed
  demoId: null, // seam: demo content owed
  equipment: null, // seam: equipment need owed with content
  substitutes: null, // seam: substitution catalog owed
  priority: null, // seam: core/optional owed with content
  sets: null, // seam: prescribed sets owed
  reps: null, // seam: prescribed reps owed (id/range authored later)
  restSeconds: null, // seam: rest owed
  minutes: null, // seam: duration estimate owed
});

export const TEMPLATE_CONFIG = {
  profileId: "profile-1",
  // Operating template, not synthetic. Fixture config flips this to
  // "synthetic-fixture" and validation ties the label to fixture ids,
  // so synthetic labelling is derived from config, never hardcoded.
  configKind: "operating-template",
  copyStatus: "owed",
  // A set counts toward a full session only at >= this many reps.
  // Reps 0 is a logged value but never completes a set; weight 0 is
  // a logged value and does count. Validation rejects a minimum < 1.
  logging: { minRepsPerFullSet: 1 },

  // Adaptation concepts reused from onboarding (no site/DB import):
  // equipment first, level second, feedback third. Parameters owed.
  adaptation: {
    order: ["equipment", "level", "feedback"],
    equipmentOptions: ["none", "bands", "dumbbells", "gym"],
    equipmentImplies: { gym: ["dumbbells", "bands", "none"] },
    levelOptions: ["starting", "some-experience", "experienced"],
    levelParameters: null, // seam: owed program content
    feedbackChoices: ["too-hard", "about-right", "too-easy"],
    feedbackParameters: null, // seam: owed program content
    feedbackMaxVolumeDelta: 0.25,
  },

  // Baseline / Day 42 retest seam. Protocol content owed; Day 1 is the
  // start date, Day 42 is start + 41 calendar days.
  measurement: {
    baselineDay: 1,
    retestDay: 42,
    protocolId: null, // seam: test protocol owed
    laterCadence: null, // seam: cadence beyond Day 42 not decided here
  },

  programs: {
    flagship: {
      id: "flagship",
      kind: "lifelong",
      sessionsPerWeek: 3,
      sessionKinds: ["push", "pull", "legs"],
      // Any 3 days allowed. Spacing is a recommendation, never a rule:
      // 1 rest day after push, 1 after pull, 2 after legs.
      schedule: {
        anyThreeDays: true,
        recommendationStatus: "recommendation-not-rule",
        recommendedRestDaysAfter: { push: 1, pull: 1, legs: 2 },
        recommendedGapPattern: [1, 1, 2],
        // Prescription validity (not spacing): a new week's start is
        // at least this many days after the prior week's start and
        // after every prior session, so weeks cannot go backwards,
        // overlap, or compress 6 sessions into a shorter span.
        // Any 3 day offsets within the week stay allowed.
        minWeekStartGapDays: 7,
      },
      durationsMin: [30, 60],
      defaultDurationMin: null, // seam: opening duration not decided here
      firstBlockWeeks: 4,
      // First 4-week block / trial relationship is gated: the template
      // marks the block, it grants no trial terms.
      trialRelationship: { status: "gated-open", terms: null },
      // Ownership vs membership are distinct access bases; which basis
      // applies arrives as input, never assumed here.
      access: { bases: ["ownership", "membership"], status: "seam" },
      price: { source: "resolver", status: "gated-null" },
      founder: { status: "open-not-decided", eligibility: null },
      claim: { status: "open-not-decided", mechanics: null },
      sessionTemplates: {
        push: {
          kind: "push",
          slots: [slot("push.slot-1", "push"), slot("push.slot-2", "push"), slot("push.slot-3", "push")],
        },
        pull: {
          kind: "pull",
          slots: [slot("pull.slot-1", "pull"), slot("pull.slot-2", "pull"), slot("pull.slot-3", "pull")],
        },
        legs: {
          kind: "legs",
          slots: [slot("legs.slot-1", "legs"), slot("legs.slot-2", "legs"), slot("legs.slot-3", "legs")],
        },
      },
      slotCountStatus: "structural-placeholder-owed-confirmation",
    },
    starter: {
      id: "starter",
      kind: "fixed-term",
      weeks: 6,
      sessionsTotal: 18,
      sessionsPerWeek: 3,
      durationsMin: [30],
      defaultDurationMin: 30,
      schedule: {
        anyThreeDays: true,
        recommendationStatus: "recommendation-not-rule",
        recommendedRestDaysAfter: { starter: 1 },
        recommendedGapPattern: [1, 1, 2],
        minWeekStartGapDays: 7,
      },
      // Completion = the 18th full session logged. Partial never counts.
      completion: { requiredFullSessions: 18, partialCounts: false },
      // Placement metadata only; shape remains open.
      placement: { status: "open", shape: null, audience: "quiet-beginner-or-refusal" },
      // Completer eligibility/price gated open: completion produces a
      // receipt, never a granted price.
      completer: { status: "open-not-decided", eligibility: null, priceSource: "resolver" },
      access: { bases: ["ownership", "membership"], status: "seam" },
      price: { source: "resolver", status: "gated-null" },
      founder: { status: "open-not-decided", eligibility: null },
      claim: { status: "open-not-decided", mechanics: null },
      sessionTemplates: {
        starter: {
          kind: "starter",
          slots: [slot("starter.slot-1", "starter"), slot("starter.slot-2", "starter"), slot("starter.slot-3", "starter")],
        },
      },
      slotCountStatus: "structural-placeholder-owed-confirmation",
    },
  },
};

export const DECISION_QUEUE = [
  { id: "exercise-content", status: "owed-content", default: null, note: "Content/cue/demo ids, equipment, substitutes, priority, sets, reps, rest, minutes per slot." },
  { id: "slot-counts", status: "owed-confirmation", default: "3 structural slots per session template", note: "Placeholder structure only; real slot counts arrive with content." },
  { id: "flagship-default-duration", status: "open", default: null, note: "30/60 toggle exists; opening duration not decided here." },
  { id: "first-block-trial-relationship", status: "gated-open", default: null, note: "First 4-week block marked; trial terms decided elsewhere, not granted here." },
  { id: "starter-shape-placement", status: "open", default: null, note: "Quiet beginner/refusal placement metadata only." },
  { id: "starter-completer", status: "open-not-decided", default: null, note: "Eligibility and any completer price gated; completion receipt grants nothing." },
  { id: "fill-missing-completion-date", status: "open-not-decided", default: null, note: "A later log filling missing fields completes a session as of its first recorded log date (backdated completion); whether completer eligibility/pricing uses that backdated date is a decision owed before completer pricing." },
  { id: "founder-eligibility", status: "open-not-decided", default: null, note: "Not decided in this slice." },
  { id: "claim-mechanics", status: "open-not-decided", default: null, note: "Not decided in this slice." },
  { id: "prices", status: "gated-null", default: null, note: "Resolver seam only; no price stored or invented." },
  { id: "measurement-protocol", status: "owed-content", default: null, note: "Baseline/Day 42 protocol id and later cadence owed." },
  { id: "last-time-display", status: "proposed", default: null, note: "G88 proposed: last weight/reps per set plus days ago, labelled proposed." },
  { id: "level-feedback-parameters", status: "owed-content", default: null, note: "Adaptation parameters are program content." },
];
