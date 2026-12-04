// Stan PWA preview — pure view-model. Preview/docs only.
// No DB, no network, no real customer data. Every price, claim, cue,
// demo, and exercise name is a config seam (null) until content lands
// (Gavin 2026-12-04: content later, build system now).

export const CONFIG = Object.freeze({
  brandName: "Independent for Life",
  prices: null, // seam: no price renders until set by a decided offer
  copyClaims: null, // seam: no marketing claim renders until approved
  exerciseContent: null, // seam: names/cues/demos arrive with content
  installCopy: null, // seam: store/home-screen wording later
});

export const SCREENS = Object.freeze([
  { id: "today", label: "Today" },
  { id: "workout", label: "Workout" },
  { id: "keep", label: "Keep Your Plan" },
  { id: "tracker", label: "My Progress" },
  { id: "install", label: "Home Screen" },
  { id: "offline", label: "Saved Offline" },
]);

export const DURATIONS = Object.freeze([30, 60]);

// A seam renders as a labelled placeholder, never invented content.
export function seam(value, label) {
  return value == null ? `[${label} — content seam]` : String(value);
}

export function todayView(state = {}) {
  return {
    heading: "Today",
    nextAction: seam(state.nextWorkoutName ?? CONFIG.exerciseContent, "Next workout"),
    primaryActionLabel: "Start workout",
    weekLabel: seam(state.weekLabel ?? null, "This week"),
  };
}

export function workoutView(state = {}) {
  const duration = DURATIONS.includes(state.durationMin) ? state.durationMin : 30;
  const rows = (state.exercises ?? [null, null, null]).map((ex, i) => ({
    name: seam(ex?.name ?? null, `Exercise ${String.fromCharCode(65 + i)}`),
    // Last-time seam: weight / reps / days-ago, all null until tracker data exists.
    lastTime: {
      weight: seam(ex?.lastWeight ?? null, "last weight"),
      reps: seam(ex?.lastReps ?? null, "last reps"),
      daysAgo: seam(ex?.lastDaysAgo ?? null, "days ago"),
    },
  }));
  return { heading: "Workout", durationMin: duration, durations: DURATIONS, rows };
}

export function keepYourPlanView(state = {}) {
  return {
    heading: "Keep Your Plan",
    rows: [
      { label: "Your goal", value: seam(state.problem ?? null, "Goal") },
      { label: "Your proof so far", value: seam(state.proof ?? null, "Proof") },
      { label: "What you keep", value: seam(state.keeps ?? null, "What you keep") },
    ],
    price: seam(CONFIG.prices?.keepPlan ?? null, "Price not set"),
  };
}

export function trackerView(state = {}) {
  return {
    heading: "My Progress",
    abilities: (state.abilities ?? [null, null, null]).map((a, i) => ({
      label: seam(a?.label ?? null, `Ability ${i + 1}`),
      latest: seam(a?.latest ?? null, "latest result"),
    })),
    retest: seam(state.retestLabel ?? null, "Next retest"),
  };
}

export function installView() {
  return {
    heading: "Put this on your home screen",
    steps: [1, 2, 3].map((n) => seam(CONFIG.installCopy?.[n - 1] ?? null, `Step ${n}`)),
  };
}

export function offlineView(state = {}) {
  const queued = state.queued ?? [];
  return {
    heading: "Saved on this phone",
    status: queued.length ? `${queued.length} waiting to sync` : "All saved",
    queued: queued.map((q) => seam(q?.label ?? null, "Saved item")),
  };
}
