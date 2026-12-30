"use client";

import { useState } from "react";
import { overhaulConfig } from "../../../lib/overhaul/config";
import {
  seedEntriesBalance,
  seedMember,
  seedWorkout,
} from "../../../lib/overhaul/seed";
import { entriesPerWorkout } from "../../../lib/overhaul/tracker";
import { recordFirstValue } from "../../../lib/pwa/installPrompt";
import { typeClass } from "../../../lib/overhaul/tokens";
import EffortChips, { type Effort } from "./EffortChips";
import ExerciseCard from "./ExerciseCard";

// THE WORKOUT LOGGER — the central action of the business (F-03: logging
// a finished workout, build target 3 taps or fewer). Flow: log the sets
// on the exercise cards (taps only) → Finish workout → the end-of-workout
// feedback ask (method spec: every workout, every time — how hard, plus a
// comment if she wants one) → the completion line (F-12) with the entries
// she earned (L-02). Preview build: seeded sample data, in-page state
// only — nothing is saved and nothing touches the live database (V-14).

type Phase = "logging" | "feedback" | "done";

const primaryButtonClass =
  "inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)]";
const secondaryButtonClass =
  "inline-flex min-h-[48px] items-center rounded-[var(--fl-radius-sm)] border border-[color:var(--fl-color-slate)] bg-[var(--fl-color-white)] px-5 font-bold text-[color:var(--fl-color-slate)]";

export default function WorkoutLogger() {
  const [phase, setPhase] = useState<Phase>("logging");
  const [workoutEffort, setWorkoutEffort] = useState<Effort | null>(null);
  const [comment, setComment] = useState("");

  const earned = entriesPerWorkout(seedMember.plan);
  const newBalance = seedEntriesBalance + earned;

  if (phase === "feedback") {
    return (
      <div className="rounded-[var(--fl-radius-none)] border border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] p-6">
        <h2 className={`${typeClass.l1} text-[color:var(--fl-color-slate)]`}>
          Before you go — how was that workout?
        </h2>
        <p className={`${typeClass.l3} mt-2`}>
          Your answers are how we make your next workout better. One tap is
          enough.
        </p>
        <div className="mt-5">
          <EffortChips
            label="How hard was it?"
            value={workoutEffort}
            onPick={setWorkoutEffort}
          />
        </div>
        <div className="mt-5">
          <label htmlFor="workout-comment" className={`${typeClass.l2} block`}>
            Anything you want to tell us? (you can skip this)
          </label>
          <textarea
            id="workout-comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            placeholder="How it felt, what hurt, what felt strong — anything"
            className="mt-2 min-h-[44px] w-full rounded-[var(--fl-radius-sm)] border border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--fl-color-door)]"
          />
        </div>
        <div className="mt-6">
          <button
            type="button"
            onClick={() => {
              // V-07: a first logged workout is first value — it unlocks
              // the install offer on this device (never before it).
              try {
                recordFirstValue(window.localStorage);
              } catch {
                // storage unavailable — the offer simply stays away
              }
              setPhase("done");
            }}
            className={primaryButtonClass}
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  if (phase === "done") {
    return (
      <div className="rounded-[var(--fl-radius-none)] border border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] p-6">
        <p
          className={`${typeClass.l1} text-[color:var(--fl-color-sage)]`}
          role="status"
        >
          ✓ {overhaulConfig.counter.completionPhrase}
        </p>
        <p className={`${typeClass.l3} mt-3`}>
          You earned {earned} entries for this workout. Your balance is now{" "}
          {newBalance} entries.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href="/overhaul/today" className={secondaryButtonClass}>
            Back to your page
          </a>
          <a href="/overhaul/entries" className={secondaryButtonClass}>
            See your entries
          </a>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="space-y-6">
        {seedWorkout.exercises.map((exercise, i) => (
          <ExerciseCard
            key={exercise.id}
            exercise={exercise}
            weeklyCue={i === 0 ? seedWorkout.weeklyCue : undefined}
          />
        ))}
      </div>
      <div className="mt-8">
        <button
          type="button"
          onClick={() => setPhase("feedback")}
          className={primaryButtonClass}
        >
          Finish workout
        </button>
        <p className={`${typeClass.l4} mt-3`}>
          Weight and reps are all you have to log. Effort and notes are there
          if you want them — never required.
        </p>
      </div>
    </div>
  );
}
