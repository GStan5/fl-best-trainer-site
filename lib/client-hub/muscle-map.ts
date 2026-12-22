// DRAFT exercise → muscle map — FOR CORRECTION.
//
// Routine input §11.4: the per-exercise muscle map (primary + secondary
// targets at fine grain, rolled up to the simplified groups of §11.3) is
// foundation work. This file is a FIRST DRAFT built from the platform's
// real exercise catalog (lib/workout-skeleton/data.ts) so the preview can
// run. It has NOT been reviewed by Gavin or Bell; every entry is a draft
// value awaiting correction, and the UI labels it as such wherever the
// labels (mainly targets / part of it) are shown.

import type { MuscleGroupId } from "./types";

export const MUSCLE_MAP_DRAFT_LABEL =
  "Draft muscle map — first pass from the exercise catalog, awaiting correction.";

export interface ExerciseMuscles {
  primary: MuscleGroupId[];
  secondary: MuscleGroupId[];
}

export const EXERCISE_MUSCLES_DRAFT: Record<string, ExerciseMuscles> = {
  "dumbbell-floor-press": { primary: ["chest"], secondary: ["triceps", "shoulders"] },
  "seated-db-shoulder-press": { primary: ["shoulders"], secondary: ["triceps"] },
  "face-pull": { primary: ["shoulders", "upper-back"], secondary: ["biceps"] },
  "chair-push-up": { primary: ["chest"], secondary: ["triceps", "shoulders"] },
  "wall-push-up": { primary: ["chest"], secondary: ["triceps", "shoulders"] },
  "band-chest-press": { primary: ["chest"], secondary: ["triceps", "shoulders"] },
  "farmer-carry": { primary: ["grip"], secondary: ["forearms", "shoulders", "abs"] },
  "one-arm-db-row": { primary: ["middle-back"], secondary: ["biceps", "upper-back"] },
  "band-row": { primary: ["middle-back"], secondary: ["biceps"] },
  "band-lat-pulldown": { primary: ["middle-back", "upper-back"], secondary: ["biceps"] },
  "straight-arm-pulldown": { primary: ["middle-back"], secondary: ["triceps"] },
  "dumbbell-curl": { primary: ["biceps"], secondary: ["forearms"] },
  "sit-to-stand": { primary: ["quads"], secondary: ["glutes"] },
  "db-romanian-deadlift": { primary: ["hamstrings", "glutes"], secondary: ["lower-back"] },
  "low-step-up": { primary: ["quads"], secondary: ["glutes", "calves"] },
  "standing-calf-raise": { primary: ["calves"], secondary: [] },
  "seated-calf-raise": { primary: ["calves"], secondary: [] },
  "supported-single-hand-hold": { primary: ["grip"], secondary: ["forearms"] },
  "towel-squeeze": { primary: ["grip"], secondary: ["forearms"] },
  "finger-spread": { primary: ["forearms"], secondary: ["grip"] },
  "dead-hang": { primary: ["grip"], secondary: ["forearms", "shoulders"] },
  "plate-pinch-hold": { primary: ["grip"], secondary: ["forearms"] },
  "supported-weight-shift": { primary: ["glutes"], secondary: ["quads", "abs"] },
  "tandem-stance-hold": { primary: ["calves"], secondary: ["quads", "abs"] },
  "supported-single-leg-hold": { primary: ["glutes"], secondary: ["quads", "calves"] },
  "supported-stepping": { primary: ["quads"], secondary: ["calves", "glutes"] },
};

export function musclesFor(exerciseId: string): ExerciseMuscles {
  return EXERCISE_MUSCLES_DRAFT[exerciseId] ?? { primary: [], secondary: [] };
}
