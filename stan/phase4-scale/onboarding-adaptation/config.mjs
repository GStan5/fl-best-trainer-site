// Stan onboarding + adaptation + free-preview — profile config.
// Preview-only pure logic. No database, network, payment, email, or site
// imports; nothing in the live site imports this.
//
// Content rule (Gavin 2026-12-04): content later, build the system now.
// Exercise names, cues, demos, screening questions, level/feedback
// parameters, prices, and customer copy are null seams or copy keys with
// an "owed" status — never invented here. Functional option ids below
// (equipment kinds, levels, days) are system inputs, not authored content;
// their final customer wording is still owed.
//
// Open decisions live in DECISION_QUEUE with a provisional default behind
// config, so a decision later is a config change, not a code change.

export const ONBOARDING_CONFIG = {
  profileId: "profile-1",

  // Screening gate seam. The medical safety package is PROPOSED, not
  // adopted: no questions exist yet, so the gate can only flag that fact.
  // It must never assert someone is cleared, and never block on criteria
  // nobody decided. If/when adopted, questions + flag rules arrive here.
  screening: {
    status: "proposed-not-adopted", // "proposed-not-adopted" | "adopted"
    questions: null, // seam: authored screening questions owed
    flaggedAnswerIds: null, // seam: which answers route to get-checked
    getCheckedCopyKey: "onboarding.screening.get-checked",
    copyStatus: "owed",
  },

  // Adaptation order is fixed: equipment first, level second, feedback
  // third. Feedback may tune a fitted session; it may never undo the
  // equipment fit (a swap the member cannot perform is not a fit).
  adaptationOrder: ["equipment", "level", "feedback"],

  equipmentOptions: [
    { id: "none", copyKey: "onboarding.equipment.none", copyStatus: "owed" },
    { id: "bands", copyKey: "onboarding.equipment.bands", copyStatus: "owed" },
    { id: "dumbbells", copyKey: "onboarding.equipment.dumbbells", copyStatus: "owed" },
    { id: "gym", copyKey: "onboarding.equipment.gym", copyStatus: "owed" },
  ],
  // "gym" implies the portable kinds for substitution purposes.
  equipmentImplies: { gym: ["dumbbells", "bands", "none"] },

  levelOptions: [
    { id: "starting", copyKey: "onboarding.level.starting", copyStatus: "owed" },
    { id: "some-experience", copyKey: "onboarding.level.some", copyStatus: "owed" },
    { id: "experienced", copyKey: "onboarding.level.experienced", copyStatus: "owed" },
  ],
  // Level parameters are program content (OWED). Null = not authored:
  // the level stage then records the seam and changes nothing, instead of
  // inventing volume/load rules. A caller/test may supply real parameters
  // shaped { volumeScale, guidanceCopyKey } per level id.
  levelParameters: null,

  // Feedback choices are system inputs; what each choice does to the next
  // session is program content (OWED, null seam, same rule as level).
  // Supplied shape: { [choiceId]: { volumeScaleDelta, guidanceCopyKey } }.
  feedbackChoices: ["too-hard", "about-right", "too-easy"],
  feedbackParameters: null,
  // Bound on any single feedback adjustment, whatever parameters arrive.
  feedbackMaxVolumeDelta: 0.25,

  // Duration toggle (decided: 30/60, same workout fitted to the day).
  durationsMin: [30, 60],
  defaultDurationMin: 30, // decision-queue default, behind config

  // Schedule: any 3 days are allowed; spacing is recommended, never
  // enforced. Day ids 0=Mon .. 6=Sun. Sessions run push/pull/legs in the
  // order of the chosen days (Gavin's stated Flagship structure).
  sessionsPerWeek: 3,
  sessionKinds: ["push", "pull", "legs"],
  recommendedDays: [0, 2, 4], // Mon/Wed/Fri: gaps 2,2,3 (decision default)
  recommendedGapPattern: [2, 2, 3],

  // Free access shape is OPEN. Provisional default (Grim + Derived owner-lens
  // recommendation, 2026-12-02 brief): decided one-session taste per
  // cycle + locked customization preview. Hard invariant, every shape:
  // free never receives the full program (see free-preview.mjs).
  freeAccess: {
    status: "open",
    shape: "taste+locked-preview", // default until Gavin decides
    alternatives: ["taste-only", "taste+locked-preview"],
    tasteSessionsPerCycle: 1, // DECIDED 2026-11-28, non-accumulating
    tasteAccumulates: false,
  },

  copyStatus: "owed",
};

// Every open/proposed item this slice depends on, with its provisional
// default. Nothing here is decided by being listed.
export const DECISION_QUEUE = [
  {
    id: "free-access-shape",
    status: "open",
    default: "taste+locked-preview",
    note: "Taste itself decided 2026-11-28; locked preview is the Grim/owner-lens-derived recommendation, not yet tapped.",
  },
  {
    id: "medical-screening-package",
    status: "proposed-not-adopted",
    default: "flag-only gate, no questions asserted",
    note: "Screening questions, flag rules, and get-checked wording owed if adopted.",
  },
  {
    id: "level-parameters",
    status: "owed-content",
    default: null,
    note: "Per-level volume/guidance parameters are Gavin program content.",
  },
  {
    id: "feedback-parameters",
    status: "owed-content",
    default: null,
    note: "What too-hard/about-right/too-easy change next session is Gavin program content.",
  },
  {
    id: "substitution-catalog",
    status: "owed-content",
    default: null,
    note: "Which movement substitutes for which, per equipment, arrives with exercise content.",
  },
  {
    id: "default-duration",
    status: "open",
    default: 30,
    note: "30/60 toggle decided; which one a first session opens on is a config default.",
  },
  {
    id: "recommended-days",
    status: "open",
    default: [0, 2, 4],
    note: "Any 3 days allowed (decided); the recommended spacing shown is a config default.",
  },
  {
    id: "onboarding-copy",
    status: "owed-content",
    default: null,
    note: "All customer wording is copy keys; preview screens use plain functional labels only.",
  },
];

export function validateOnboardingConfig(config) {
  const errors = [];
  if (config === null || typeof config !== "object") {
    return ["config must be an object"];
  }
  const order = config.adaptationOrder;
  if (
    !Array.isArray(order) ||
    order.join(",") !== "equipment,level,feedback"
  ) {
    errors.push("adaptationOrder must be equipment,level,feedback");
  }
  if (!["proposed-not-adopted", "adopted"].includes(config.screening?.status)) {
    errors.push("screening.status must be proposed-not-adopted or adopted");
  }
  if (
    config.screening?.status === "adopted" &&
    (!Array.isArray(config.screening.questions) ||
      config.screening.questions.length === 0)
  ) {
    errors.push("adopted screening requires authored questions");
  }
  const equipIds = (config.equipmentOptions ?? []).map((e) => e?.id);
  if (equipIds.length === 0 || new Set(equipIds).size !== equipIds.length) {
    errors.push("equipmentOptions need unique ids");
  }
  if (!equipIds.includes("none")) {
    errors.push("equipmentOptions must include the no-equipment option");
  }
  const levelIds = (config.levelOptions ?? []).map((l) => l?.id);
  if (levelIds.length === 0 || new Set(levelIds).size !== levelIds.length) {
    errors.push("levelOptions need unique ids");
  }
  if (
    !Array.isArray(config.durationsMin) ||
    config.durationsMin.length === 0 ||
    config.durationsMin.some((d) => !Number.isSafeInteger(d) || d <= 0)
  ) {
    errors.push("durationsMin must be positive integers");
  } else if (!config.durationsMin.includes(config.defaultDurationMin)) {
    errors.push("defaultDurationMin must be one of durationsMin");
  }
  if (config.sessionsPerWeek !== 3 || config.sessionKinds?.length !== 3) {
    errors.push("Flagship shape is 3 sessions/week: push, pull, legs");
  }
  const rec = config.recommendedDays ?? [];
  if (
    rec.length !== 3 ||
    new Set(rec).size !== 3 ||
    rec.some((d) => !Number.isSafeInteger(d) || d < 0 || d > 6)
  ) {
    errors.push("recommendedDays must be 3 unique day ids in 0..6");
  }
  const free = config.freeAccess ?? {};
  if (!free.alternatives?.includes(free.shape)) {
    errors.push("freeAccess.shape must be one of its alternatives");
  }
  if (free.shape === "full-program" || free.alternatives?.includes("full-program")) {
    errors.push("free access may never be the full program");
  }
  if (free.tasteSessionsPerCycle !== 1 || free.tasteAccumulates !== false) {
    errors.push("decided taste: one session per cycle, non-accumulating");
  }
  if (
    typeof config.feedbackMaxVolumeDelta !== "number" ||
    !(config.feedbackMaxVolumeDelta > 0) ||
    config.feedbackMaxVolumeDelta > 1
  ) {
    errors.push("feedbackMaxVolumeDelta must be in (0, 1]");
  }
  return errors;
}

export function requireValidOnboardingConfig(config) {
  const errors = validateOnboardingConfig(config);
  if (errors.length > 0) {
    throw new RangeError(`invalid onboarding config: ${errors.join("; ")}`);
  }
  return config;
}
