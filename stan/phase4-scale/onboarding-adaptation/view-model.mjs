// Screen view-models for the static preview. Plain functional labels
// only; every price, claim, cue, demo, exercise name, and screening
// question is a null seam rendered as a labelled placeholder.
import { ONBOARDING_CONFIG } from "./config.mjs";

export const SCREENS = Object.freeze([
  { id: "screening", label: "Start" },
  { id: "equipment", label: "Equipment" },
  { id: "level", label: "Level" },
  { id: "schedule", label: "Days" },
  { id: "session", label: "Session" },
  { id: "taste", label: "Taste" },
  { id: "locked", label: "Fit preview" },
]);

export const PALETTE = Object.freeze({
  navy: "#0A1A3F",
  ink: "#0A1A3F",
  muted: "#33415C",
  bg: "#F5F7FA",
  card: "#FFFFFF",
  line: "#C9D4E6",
  amber: "#F59E0B",
  seamBg: "#FFF4E0",
  seamInk: "#7A4A00",
});

export function seam(value, label) {
  return value == null ? `[${label} — content seam]` : String(value);
}

export function screeningView(config = ONBOARDING_CONFIG) {
  return {
    heading: "Start",
    // Honest flag, not invented questions: the package is proposed.
    status: config.screening.status,
    flagLabel:
      config.screening.status === "adopted"
        ? null
        : "Safety questions are not decided yet. This step is a placeholder and does not clear anyone to train.",
    questions: config.screening.questions, // null seam
    primaryActionLabel: "Continue",
  };
}

export function equipmentView(config = ONBOARDING_CONFIG) {
  const labels = {
    none: "No equipment",
    bands: "Bands",
    dumbbells: "Dumbbells",
    gym: "Gym",
  };
  return {
    heading: "What do you have?",
    help: "Pick everything you can use. Your plan fits what you have.",
    options: config.equipmentOptions.map((e) => ({
      id: e.id,
      label: labels[e.id] ?? seam(null, e.id),
      copyStatus: e.copyStatus,
    })),
    primaryActionLabel: "Continue",
  };
}

export function levelView(config = ONBOARDING_CONFIG) {
  const labels = {
    starting: "Just starting",
    "some-experience": "Some experience",
    experienced: "Experienced",
  };
  return {
    heading: "Where are you starting?",
    help: "This sets how the plan fits you. You can change it later.",
    options: config.levelOptions.map((l) => ({
      id: l.id,
      label: labels[l.id] ?? seam(null, l.id),
      copyStatus: l.copyStatus,
    })),
    primaryActionLabel: "Continue",
  };
}

export function scheduleView(config = ONBOARDING_CONFIG) {
  return {
    heading: "Pick your 3 days",
    help: "Any 3 days work. A day off between workouts is recommended.",
    days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
      (label, id) => ({ id, label, recommended: config.recommendedDays.includes(id) }),
    ),
    sessionKinds: config.sessionKinds,
    primaryActionLabel: "Continue",
  };
}

export function sessionView(config = ONBOARDING_CONFIG, state = {}) {
  const duration = config.durationsMin.includes(state.durationMin)
    ? state.durationMin
    : config.defaultDurationMin;
  return {
    heading: "Session",
    help: "Same workout, fitted to the time you have today.",
    durations: config.durationsMin,
    durationMin: duration,
    rows: ["A", "B", "C"].map((letter) => ({
      name: seam(null, `Exercise ${letter}`),
      lastTime: {
        weight: seam(null, "last weight"),
        reps: seam(null, "last reps"),
        daysAgo: seam(null, "days ago"),
      },
    })),
    primaryActionLabel: "Start workout",
  };
}

export function tasteViewModel(config = ONBOARDING_CONFIG) {
  return {
    heading: "Your free taste",
    help: "One full session each cycle, free. It does not build up if you miss one.",
    session: seam(null, "Taste session"),
    closes: seam(null, "Closes"),
    primaryActionLabel: "Open taste session",
  };
}

export function lockedView(config = ONBOARDING_CONFIG) {
  return {
    heading: "How your plan would fit you",
    help: "A preview of the fit. The fitted program itself is paid.",
    shapeStatus: config.freeAccess.status,
    rows: [
      { label: "For your equipment", value: seam(null, "Movements that would change") },
      { label: "For your time", value: seam(null, "30 vs 60 minutes") },
      { label: "For your level", value: seam(null, "Level fit") },
    ],
    price: seam(null, "Price not set"),
    primaryActionLabel: "See paid options",
  };
}
