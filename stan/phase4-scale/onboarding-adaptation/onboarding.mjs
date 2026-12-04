// Onboarding flow: screening gate seam -> equipment -> level -> schedule
// -> duration. Pure logic, preview only. Answers are system inputs; all
// customer wording stays copy keys / owed seams (see config.mjs).
import { requireValidOnboardingConfig } from "./config.mjs";

export const ONBOARDING_STEPS = Object.freeze([
  "screening",
  "equipment",
  "level",
  "schedule",
  "duration",
]);

// Screening gate. While the medical package is proposed-not-adopted the
// gate flags that fact and asserts nothing about the person: no invented
// questions, no clearance claim, no block on undecided criteria. Once
// adopted with authored questions, missing answers block and a flagged
// answer routes to the get-checked seam instead of a program start.
export function evaluateScreening(config, answers = null) {
  requireValidOnboardingConfig(config);
  const screening = config.screening;
  if (screening.status !== "adopted") {
    return {
      outcome: "proposed-not-adopted",
      flag: "medical-screening-package",
      blocksProgression: false,
      cleared: null, // never asserted while the package is undecided
      copyKey: null,
      copyStatus: screening.copyStatus,
    };
  }
  const required = screening.questions.map((q) => q.id);
  const missing = required.filter(
    (id) => answers === null || !(id in answers),
  );
  if (missing.length > 0) {
    return {
      outcome: "answers-required",
      flag: null,
      blocksProgression: true,
      cleared: null,
      missing,
      copyKey: null,
      copyStatus: screening.copyStatus,
    };
  }
  const flagged = (screening.flaggedAnswerIds ?? []).filter(
    (id) => answers[id] === true,
  );
  if (flagged.length > 0) {
    return {
      outcome: "get-checked",
      flag: "screening-flagged-answer",
      blocksProgression: true,
      cleared: false,
      flagged,
      copyKey: screening.getCheckedCopyKey,
      copyStatus: screening.copyStatus,
    };
  }
  return {
    outcome: "passed",
    flag: null,
    blocksProgression: false,
    cleared: true,
    copyKey: null,
    copyStatus: screening.copyStatus,
  };
}

// Any 3 days are allowed. Spacing is a recommendation, never a rejection:
// the verdict only says whether the chosen days match the recommended
// gap pattern (a day off between sessions, two after legs, in rotation).
export function evaluateSchedule(config, days) {
  requireValidOnboardingConfig(config);
  if (
    !Array.isArray(days) ||
    days.length !== config.sessionsPerWeek ||
    new Set(days).size !== days.length ||
    days.some((d) => !Number.isSafeInteger(d) || d < 0 || d > 6)
  ) {
    return {
      valid: false,
      reason: `choose exactly ${config.sessionsPerWeek} different days`,
      sessions: [],
      spacing: null,
    };
  }
  const sorted = [...days].sort((a, b) => a - b);
  const gaps = sorted.map((day, i) => {
    const next = sorted[(i + 1) % sorted.length];
    return (next - day + 7) % 7 || 7;
  });
  const pattern = config.recommendedGapPattern;
  const recommended = pattern.some((_, start) =>
    pattern.every((g, i) => gaps[i] === pattern[(start + i) % pattern.length]),
  );
  return {
    valid: true,
    reason: null,
    days: sorted,
    gaps,
    spacing: recommended ? "recommended" : "allowed-not-recommended",
    recommendedDays: [...config.recommendedDays],
    sessions: sorted.map((day, i) => ({
      day,
      kind: config.sessionKinds[i],
    })),
  };
}

export function createOnboarding(config) {
  requireValidOnboardingConfig(config);
  const state = {
    stepIndex: 0,
    screening: null,
    equipment: null,
    level: null,
    schedule: null,
    durationMin: null,
    complete: false,
  };
  const equipmentIds = new Set(config.equipmentOptions.map((e) => e.id));
  const levelIds = new Set(config.levelOptions.map((l) => l.id));

  function currentStep() {
    return state.complete ? null : ONBOARDING_STEPS[state.stepIndex];
  }
  function advance() {
    state.stepIndex += 1;
    if (state.stepIndex >= ONBOARDING_STEPS.length) state.complete = true;
    return snapshot();
  }
  function snapshot() {
    return {
      step: currentStep(),
      complete: state.complete,
      screening: state.screening,
      equipment: state.equipment ? [...state.equipment] : null,
      level: state.level,
      schedule: state.schedule,
      durationMin: state.durationMin,
    };
  }
  function expect(step) {
    if (currentStep() !== step) {
      throw new RangeError(
        `onboarding is at step ${currentStep() ?? "complete"}, not ${step}`,
      );
    }
  }

  return {
    snapshot,
    answerScreening(answers = null) {
      expect("screening");
      state.screening = evaluateScreening(config, answers);
      // A blocking outcome holds the flow at screening; the flag-only
      // proposed gate records its flag and lets the preview continue.
      return state.screening.blocksProgression ? snapshot() : advance();
    },
    chooseEquipment(equipment) {
      expect("equipment");
      if (
        !Array.isArray(equipment) ||
        equipment.length === 0 ||
        equipment.some((id) => !equipmentIds.has(id))
      ) {
        throw new RangeError("choose at least one known equipment option");
      }
      // "none" means no equipment: it cannot combine with real options.
      const chosen = [...new Set(equipment)];
      state.equipment =
        chosen.length > 1 ? chosen.filter((id) => id !== "none") : chosen;
      return advance();
    },
    chooseLevel(level) {
      expect("level");
      if (!levelIds.has(level)) {
        throw new RangeError(`unknown level: ${level}`);
      }
      state.level = level;
      return advance();
    },
    chooseSchedule(days) {
      expect("schedule");
      const result = evaluateSchedule(config, days);
      if (!result.valid) throw new RangeError(result.reason);
      state.schedule = result;
      return advance();
    },
    chooseDuration(durationMin) {
      expect("duration");
      if (!config.durationsMin.includes(durationMin)) {
        throw new RangeError(
          `duration must be one of ${config.durationsMin.join("/")}`,
        );
      }
      state.durationMin = durationMin;
      return advance();
    },
    // The fitted inputs the adaptation pipeline and free preview consume.
    // Null until onboarding completes; screening flag rides along so no
    // downstream surface can pretend the gate was decided.
    fittedInputs() {
      if (!state.complete) return null;
      return {
        equipment: [...state.equipment],
        level: state.level,
        days: [...state.schedule.days],
        spacing: state.schedule.spacing,
        durationMin: state.durationMin,
        screeningFlag: state.screening.flag,
        screeningCleared: state.screening.cleared,
      };
    },
  };
}
