"use client";

import { useState } from "react";
import { overhaulConfig } from "../../../lib/overhaul/config";
import { stepReps, stepWeight } from "../../../lib/overhaul/tracker";
import type { SeedExercise } from "../../../lib/overhaul/seed";
import { typeClass } from "../../../lib/overhaul/tokens";
import EffortChips, { type Effort } from "./EffortChips";

// THE EXERCISE CARD — the workout logger's core (method spec, 2026-12-29).
// Content in the spec's exact order:
//   1. the recommendation ABOVE (sets x reps, plus the weekly cue slot)
//   2. the explanation — how to do the motion
//   3. the target muscle AND the muscles to keep out of it
//   4. the sets, with her log
// (Item 5, the system recap, is the page-level strip — always on screen.)
//
// THE LOGGER — taps, never typing: last session's weight sits greyed out
// (the ghost); one tap confirms it. Weight moves in config-step taps
// (5 lb); reps come pre-filled from the target, one tap per rep. The only
// required entries are weight + reps; effort and notes are optional.

interface SetState {
  weightLb: number | null; // null = not yet confirmed (ghost still showing)
  reps: number;
  effort: Effort | null;
  showEffort: boolean;
}

const stepperClass =
  "min-h-[48px] min-w-[48px] rounded-[var(--fl-radius-sm)] border border-[color:var(--fl-color-slate)] bg-[var(--fl-color-white)] px-2 font-bold text-[color:var(--fl-color-slate)]";

export default function ExerciseCard({
  exercise,
  weeklyCue,
}: {
  exercise: SeedExercise;
  weeklyCue?: string;
}) {
  const { formLane } = overhaulConfig.progression;
  const [sets, setSets] = useState<SetState[]>(() =>
    exercise.sets.map((s) => ({
      weightLb: null,
      reps: exercise.targetReps,
      effort: null,
      showEffort: false,
    }))
  );
  const [effort, setEffort] = useState<Effort | null>(null);
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);

  const loggedCount = sets.filter((s) => s.weightLb !== null).length;

  const updateSet = (idx: number, patch: Partial<SetState>) =>
    setSets((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    );

  /** Steppers work from the ghost value when she has not confirmed yet —
   *  using one IS the confirmation (the weight becomes hers). */
  const stepSetWeight = (idx: number, direction: 1 | -1) => {
    const current = sets[idx].weightLb ?? exercise.sets[idx].lastWeightLb;
    updateSet(idx, { weightLb: stepWeight(current, direction) });
  };

  return (
    <article className="rounded-[var(--fl-radius-none)] border border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] p-6">
      <h2 className={`${typeClass.l1} text-[color:var(--fl-color-slate)]`}>
        {exercise.name}
      </h2>

      {/* 1 — the recommendation above */}
      <p className={`${typeClass.l2} mt-3`}>
        {formLane.sets} sets of {formLane.repsMin} to {formLane.repsMax} reps
        — form first
      </p>
      {weeklyCue ? (
        <p className="mt-3 rounded-[var(--fl-radius-none)] bg-[var(--fl-color-bone)] px-4 py-3">
          {weeklyCue}
        </p>
      ) : null}

      {/* 2 — how to do the motion */}
      <p className={`${typeClass.l3} mt-3`}>{exercise.howTo}</p>

      {/* 3 — the muscle, both ways */}
      <p className={`${typeClass.l3} mt-3`}>
        <strong>Target:</strong> {exercise.targetMuscle}
      </p>
      <p className={`${typeClass.l3} mt-1`}>{exercise.keepOut}</p>

      {/* 4 — the sets, with her log */}
      <div className="mt-5 space-y-5">
        {sets.map((set, idx) => {
          const ghost = exercise.sets[idx];
          const confirmed = set.weightLb !== null;
          const shownWeight = set.weightLb ?? ghost.lastWeightLb;
          return (
            <div
              key={idx}
              className="border-t border-[color:var(--fl-color-line)] pt-4"
            >
              <div className="flex flex-wrap items-center gap-3">
                <p className={`${typeClass.l2} min-w-16`}>Set {idx + 1}</p>
                {confirmed ? (
                  <p className="font-bold text-[color:var(--fl-color-sage)]">
                    ✓ {shownWeight} lb logged
                  </p>
                ) : (
                  <p className={typeClass.l3}>
                    Last time: {ghost.lastWeightLb} lb × {ghost.lastReps}{" "}
                    reps
                  </p>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="font-bold">Weight:</span>
                {!confirmed ? (
                  // The ghost: last session's weight, greyed — Ink at 70%
                  // (Stone never carries a word she must act on, per the
                  // Colour Usage Standard); the word she acts on is Door.
                  <button
                    type="button"
                    onClick={() =>
                      updateSet(idx, { weightLb: ghost.lastWeightLb })
                    }
                    className="min-h-[48px] rounded-[var(--fl-radius-sm)] border border-dashed border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] px-4"
                  >
                    <span className="text-[color:var(--fl-color-ink-black)] opacity-70">
                      {ghost.lastWeightLb} lb
                    </span>{" "}
                    <span className="font-bold text-[color:var(--fl-color-door)]">
                      Tap if the same
                    </span>
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label={`Set ${idx + 1} weight down ${overhaulConfig.tracker.weightStepLb} pounds`}
                  onClick={() => stepSetWeight(idx, -1)}
                  className={stepperClass}
                >
                  −{overhaulConfig.tracker.weightStepLb}
                </button>
                <span
                  className={`min-w-20 text-center font-bold ${
                    confirmed ? "" : "opacity-70"
                  }`}
                >
                  {shownWeight} lb
                </span>
                <button
                  type="button"
                  aria-label={`Set ${idx + 1} weight up ${overhaulConfig.tracker.weightStepLb} pounds`}
                  onClick={() => stepSetWeight(idx, 1)}
                  className={stepperClass}
                >
                  +{overhaulConfig.tracker.weightStepLb}
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="font-bold">Reps:</span>
                <button
                  type="button"
                  aria-label={`Set ${idx + 1} reps down one`}
                  onClick={() =>
                    updateSet(idx, { reps: stepReps(set.reps, -1) })
                  }
                  className={stepperClass}
                >
                  −
                </button>
                <span className="min-w-20 text-center font-bold">
                  {set.reps}
                </span>
                <button
                  type="button"
                  aria-label={`Set ${idx + 1} reps up one`}
                  onClick={() =>
                    updateSet(idx, { reps: stepReps(set.reps, 1) })
                  }
                  className={stepperClass}
                >
                  +
                </button>
                <span className={typeClass.l4}>
                  Target: {exercise.targetReps}
                </span>
              </div>

              {/* Optional per-set effort — one tap to open, one tap to pick. */}
              <div className="mt-3">
                {set.showEffort ? (
                  <EffortChips
                    label={`Set ${idx + 1} — how hard did that feel?`}
                    value={set.effort}
                    onPick={(e) => updateSet(idx, { effort: e })}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => updateSet(idx, { showEffort: true })}
                    className="min-h-[44px] font-bold text-[color:var(--fl-color-door)]"
                  >
                    Add effort for this set (you can skip it)
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <p className={`${typeClass.l4} mt-4`}>
        {loggedCount} of {sets.length} sets logged
      </p>

      {/* Optional per-exercise effort — the one-tap rating (method spec). */}
      <div className="mt-4 border-t border-[color:var(--fl-color-line)] pt-4">
        <EffortChips
          label="How hard did this exercise feel at that weight? (you can skip this)"
          value={effort}
          onPick={setEffort}
        />
      </div>

      {/* Optional note — hers, saved for her (method spec). */}
      <div className="mt-4">
        {showNote ? (
          <div>
            <label
              htmlFor={`note-${exercise.id}`}
              className={`${typeClass.l2} block`}
            >
              Your note for next time
            </label>
            <textarea
              id={`note-${exercise.id}`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="Anything you want to remember about this one"
              className="mt-2 min-h-[44px] w-full rounded-[var(--fl-radius-sm)] border border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--fl-color-door)]"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowNote(true)}
            className="min-h-[44px] font-bold text-[color:var(--fl-color-door)]"
          >
            Add your own note (you can skip it)
          </button>
        )}
      </div>
    </article>
  );
}
