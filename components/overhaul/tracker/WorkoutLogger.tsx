"use client";

import { useCallback, useState } from "react";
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
//
// THE LOOK-OVER, pass set #1 Plan A — "Her coach, her words, her taps"
// (2026-12-30; built on grim/overhaul-loop, PUSH HELD under the
// PERFECT-before-preview rule, spec Part 3b):
// TPR-W3 — an honest Finish. The cards report their logged-set counts
// up; Finish reads the workout's total. With nothing logged, Finish
// asks plainly first ("Nothing logged yet — end without entries, or
// go back and log?") and the ending it offers carries no completion
// phrase and no entries — the system's own counting discipline
// (config, F-04: a workout that was not logged counts for nothing).
// The completion + entries stand only behind a logged set.
// TPR-W4 — a way back from the feedback ask: the feedback card carries
// "Back to your sets", and the logging section stays mounted (hidden,
// never unmounted) behind every later phase, so going back returns to
// the sets exactly as she left them — an accidental Finish tap no
// longer strands the logging state.
//
// THE OWNER-VERDICT BUILD — workout Plan A "Show the movement"
// (owner-verdict diagnosis 2026-12-31, /overhaul/workout (e): the
// only door was "Finish workout" — a completion, not an invitation —
// and it led nowhere):
// TPR-W12 — Finish gains its payoff panel. The done state opens with
// what she just did, counted in one sentence (her logged sets, the
// entries they earned, her new balance), and the door to her entries
// stands as the panel's invitation, its promise stated in the door's
// own words: "See what today added to your record" (Part 2b Gate 4 —
// every door earns its click; this one is earned by the work counted
// in the sentence above it).

type Phase = "logging" | "confirm-end" | "feedback" | "done" | "ended-empty";

const primaryButtonClass =
  "inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)]";
const secondaryButtonClass =
  "inline-flex min-h-[48px] items-center rounded-[var(--fl-radius-sm)] border border-[color:var(--fl-color-slate)] bg-[var(--fl-color-white)] px-5 font-bold text-[color:var(--fl-color-slate)]";
const phaseCardClass =
  "rounded-[var(--fl-radius-none)] border border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] p-6";

export default function WorkoutLogger() {
  const [phase, setPhase] = useState<Phase>("logging");
  const [workoutEffort, setWorkoutEffort] = useState<Effort | null>(null);
  const [comment, setComment] = useState("");
  const [loggedCounts, setLoggedCounts] = useState<Record<string, number>>(
    {}
  );

  const reportLoggedCount = useCallback(
    (exerciseId: string) => (count: number) => {
      setLoggedCounts((prev) =>
        prev[exerciseId] === count ? prev : { ...prev, [exerciseId]: count }
      );
    },
    []
  );

  const totalLogged = seedWorkout.exercises.reduce(
    (sum, exercise) => sum + (loggedCounts[exercise.id] ?? 0),
    0
  );

  const earned = entriesPerWorkout(seedMember.plan);
  const newBalance = seedEntriesBalance + earned;

  return (
    <div>
      {/* The logging section stays mounted behind the later phases
          (hidden, not unmounted) so Back returns to her sets as she
          left them (TPR-W4). */}
      <div hidden={phase !== "logging"}>
        <div className="space-y-6">
          {seedWorkout.exercises.map((exercise, i) => (
            <ExerciseCard
              key={exercise.id}
              exercise={exercise}
              weeklyCue={i === 0 ? seedWorkout.weeklyCue : undefined}
              onLoggedCount={reportLoggedCount(exercise.id)}
              footNote={
                i === 0 ? (
                  // TPR-W5: the preview disclosure stands at the first
                  // card's foot now — the title band it used to sit in
                  // compresses so the first set's controls stand on
                  // the first screen.
                  <p className={`${typeClass.l4} mt-6`}>
                    Preview: sample exercises with sample numbers, to prove
                    the logger. The full exercise library comes later.
                  </p>
                ) : undefined
              }
            />
          ))}
        </div>
        <div className="mt-8">
          <button
            type="button"
            onClick={() =>
              setPhase(totalLogged > 0 ? "feedback" : "confirm-end")
            }
            className={primaryButtonClass}
          >
            Finish workout
          </button>
          <p className={`${typeClass.l4} mt-3`}>
            Weight and reps are all you have to log. Effort and notes are
            there if you want them — never required.
          </p>
        </div>
      </div>

      {phase === "confirm-end" ? (
        // TPR-W3: Finish with nothing logged asks plainly, in the
        // plan's own words, before anything ends.
        <div className={phaseCardClass}>
          <h2 className={`${typeClass.l1} text-[color:var(--fl-color-slate)]`}>
            Finish workout?
          </h2>
          <p className={`${typeClass.l3} mt-2`}>
            Nothing logged yet — end without entries, or go back and log?
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setPhase("logging")}
              className={primaryButtonClass}
            >
              Go back and log
            </button>
            <button
              type="button"
              onClick={() => setPhase("ended-empty")}
              className={secondaryButtonClass}
            >
              End without entries
            </button>
          </div>
        </div>
      ) : null}

      {phase === "ended-empty" ? (
        // The honest empty ending: no completion phrase, no entries —
        // a workout that was not logged counts for nothing (F-04).
        <div className={phaseCardClass}>
          <h2 className={`${typeClass.l1} text-[color:var(--fl-color-slate)]`}>
            Workout ended
          </h2>
          <p className={`${typeClass.l3} mt-3`}>
            Nothing was logged, so nothing was counted — no entries for
            this one. A workout counts when you log its sets.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href="/overhaul/today" className={secondaryButtonClass}>
              Back to your page
            </a>
          </div>
        </div>
      ) : null}

      {phase === "feedback" ? (
        <div className={phaseCardClass}>
          <h2 className={`${typeClass.l1} text-[color:var(--fl-color-slate)]`}>
            Before you go — how was that workout?
          </h2>
          <p className={`${typeClass.l3} mt-2`}>
            Your answers are how we make your next workout better. One tap
            is enough.
          </p>
          <div className="mt-5">
            <EffortChips
              label="How hard was it?"
              value={workoutEffort}
              onPick={setWorkoutEffort}
            />
          </div>
          <div className="mt-5">
            <label
              htmlFor="workout-comment"
              className={`${typeClass.l2} block`}
            >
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
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                // V-07: a first logged workout is first value — it
                // unlocks the install offer on this device (never
                // before it). This phase stands only behind a logged
                // set (TPR-W3), so the credit is earned when it fires.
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
            {/* TPR-W4: the way back — her sets wait as she left them. */}
            <button
              type="button"
              onClick={() => setPhase("logging")}
              className={secondaryButtonClass}
            >
              Back to your sets
            </button>
          </div>
        </div>
      ) : null}

      {phase === "done" ? (
        // TPR-W12 — the payoff panel: what she just did, counted in
        // one sentence, then the entries door carrying its promise
        // in its own words as the panel's invitation.
        <div className={phaseCardClass}>
          <p
            className={`${typeClass.l1} text-[color:var(--fl-color-sage)]`}
            role="status"
          >
            ✓ {overhaulConfig.counter.completionPhrase}
          </p>
          <p className={`${typeClass.l3} mt-3`}>
            Today you logged {totalLogged} sets, earned {earned} entries
            for them, and your balance is now {newBalance} entries.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href="/overhaul/entries" className={primaryButtonClass}>
              See what today added to your record
            </a>
            <a href="/overhaul/today" className={secondaryButtonClass}>
              Back to your page
            </a>
          </div>
        </div>
      ) : null}
    </div>
  );
}
