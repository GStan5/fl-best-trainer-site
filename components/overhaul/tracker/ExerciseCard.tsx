"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { overhaulConfig } from "../../../lib/overhaul/config";
import {
  stepReps,
  stepWeight,
  weightUnitWord,
} from "../../../lib/overhaul/tracker";
import type { SeedExercise } from "../../../lib/overhaul/seed";
import { typeClass } from "../../../lib/overhaul/tokens";
import DemoSlot from "./DemoSlot";
import EffortChips, { type Effort } from "./EffortChips";

// THE EXERCISE CARD — the workout logger's core (method spec, 2026-12-29).
// Content in the method spec's order, AS AMENDED on the record by The
// Look-Over (pass set #2 on /overhaul/workout, Plan A "The tool first,
// adopted", 2026-12-30 — see the build record below):
//   1. the recommendation ABOVE (sets x reps, plus the weekly cue slot)
//   2. the sets, with her log
//   3. the teaching, below the sets, as "the method for this one" —
//      the explanation, then the target muscle AND the muscles to
//      keep out of it, intact and in their internal order
// (Item 5 of the spec, the system recap, is the page-level strip —
// always on screen, unchanged.)
// The spec as first written (2026-12-29) ran the teaching (its items
// 2 + 3) above the sets; the amendment moves the sets above it. The
// amendment text rides this build's landing packet and is written
// into the method spec itself by the Landing role in the same landing
// (Stan's condition: page and spec never silently diverge).
//
// THE LOGGER — taps, never typing: last session's weight sits greyed out
// (the ghost); one tap confirms it. Weight moves in config-step taps
// (5 pounds); reps come pre-filled from the target, one tap per rep. The
// only required entries are weight + reps; effort and notes are optional.
//
// THE LOOK-OVER, pass set #1 Plan A — "Her coach, her words, her taps"
// (2026-12-30; built on grim/overhaul-loop, PUSH HELD under the
// PERFECT-before-preview rule, spec Part 3b):
// TPR-W2 — the unit is spelled from the one source (tracker.ts's
// weightUnitWord): "pounds" on every visible word of this card, never
// "lb" — the stepper aria-labels already said "pounds"; the visible
// words now agree with them.
// TPR-W5 — the card head tightens (top padding, head margins, cue box)
// as the page head compresses toward the first screen; the teaching
// stays intact and in the spec's order above.
// TPR-W6 — the per-set effort openers are gone: the effort question is
// asked at the two levels the method spec names (this exercise, and
// the workout ask behind Finish), not per set.
// TPR-W7 — on desktop the card composes across its measure: the sets
// take the left columns and the teaching (how-to, target, keep-out)
// takes the right measure beside them, from the card's own material.
// DOM order stays the spec's order (teaching before sets); the grid
// only places them side by side on wide screens.
// TPR-W8 — the weekly cue carries its coach: the cue box names Gavin
// Stanifer and the cue stands as his line, above the first card's
// sets. Words only — the photograph is Gavin's gated step, unrendered,
// no slot.
// TPR-W9 — one set block states its weight once per state: before a
// tap, the "Last time" line and the ghost carry it and the readout
// retires; once logged, the line reads "✓ logged" with no number and
// the readout — the steppers' working value — is the one statement.
//
// THE LOOK-OVER, pass set #2 Plan A — "The tool first, adopted"
// (2026-12-30; built on grim/overhaul-loop, PUSH HELD under the
// PERFECT-before-preview rule, spec Part 3b):
// TPR-W5 — answered whole by the deliberate card-order amendment:
// the sets lead each card and the teaching stands below them as
// "the method for this one," intact and unreworded. Set #2 judged
// the set #1 build's compression an honest limit — the first ghost
// still stood 380px below the first screen, the remaining distance
// being the teaching block itself — and took up the tool-first
// order (set #1's Plan C substance; Krug's set #1 dissent) as this
// round's Plan A. Bell's dissent for the smaller amendment is
// carried in the plan's own terms, not dismissed: the coach's cue
// box stays at the card's head, above the sets, so the person —
// and his weekly safety cue — still opens the card; the system
// recap strip stays on screen at all times at her feet; and the
// teaching, keep-out lines included, stands whole on the same card
// directly below the sets, under its own name — not cut, not
// collapsed, not behind a tap. Stan's condition binds: the
// amendment is written into the method spec itself in the same
// build — its text rides this build's landing packet for the
// Landing role to land in
// ~/workspace/stan/strength-for-life-method-2026-12-29.md.
// The desktop composition (TPR-W7) is kept: at lg the grid sets
// the sets in the left measure and the teaching in the right,
// side by side; the DOM order is now the amended order, so the
// phone stacks head → sets → teaching.
//
// THE OWNER-VERDICT BUILD — workout Plan A "Show the movement"
// (owner-verdict diagnosis 2026-12-31; Gavin's FAIL on the pushed
// pages, Business Record #478's diagnosis — built 2026-12-31):
// TPR-W10 — a demonstration slot at every card's head (DemoSlot:
// the movement's start and finish positions, labelled with the
// shot each awaits; shot list items 3 and 4). The method text
// stands UNTOUCHED — it passed the diagnosis as his actual
// teaching.
// TPR-W11 — the scaffolding compresses: a set she has logged
// collapses to one line ("Set 1 — 40 pounds × 10 ✓"), so the
// page's length is the work, not the repetition. Presentation
// only: the line is one tap to reopen, the steppers and the
// ghost behave exactly as before, and a set she confirms by
// stepping stays open while she is mid-adjustment — it
// collapses when she taps "Done changing" or confirms by the
// ghost ("Tap if the same" = this set stands as it was).
// TPR-W9's one-statement rule survives the collapse: the line
// states the set's weight and reps once, and the readout
// stands only inside the reopened block.

interface SetState {
  weightLb: number | null; // null = not yet confirmed (ghost still showing)
  reps: number;
}

const stepperClass =
  "min-h-[48px] min-w-[48px] rounded-[var(--fl-radius-sm)] border border-[color:var(--fl-color-slate)] bg-[var(--fl-color-white)] px-2 font-bold text-[color:var(--fl-color-slate)]";

export default function ExerciseCard({
  exercise,
  weeklyCue,
  footNote,
  onLoggedCount,
}: {
  exercise: SeedExercise;
  weeklyCue?: string;
  /** A closing line at the card's foot (the first card carries the
   *  page's preview disclosure, moved down from the title band by
   *  TPR-W5 so the page head can compress). */
  footNote?: ReactNode;
  /** Reports this card's logged-set count up to the logger, whose
   *  honest Finish (TPR-W3) reads the workout's total. */
  onLoggedCount?: (count: number) => void;
}) {
  const { formLane } = overhaulConfig.progression;
  const [sets, setSets] = useState<SetState[]>(() =>
    exercise.sets.map((s) => ({
      weightLb: null,
      reps: exercise.targetReps,
    }))
  );
  const [effort, setEffort] = useState<Effort | null>(null);
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  // TPR-W11: a logged set stands collapsed to one line unless she
  // has reopened it to change it. A set confirmed by stepping
  // opens itself (she is mid-adjustment); a set confirmed by the
  // ghost never opens — it collapses on the tap.
  const [openSets, setOpenSets] = useState<Record<number, boolean>>({});

  const loggedCount = sets.filter((s) => s.weightLb !== null).length;

  const lastReported = useRef<number | null>(null);
  useEffect(() => {
    if (lastReported.current !== loggedCount) {
      lastReported.current = loggedCount;
      onLoggedCount?.(loggedCount);
    }
  });

  const updateSet = (idx: number, patch: Partial<SetState>) =>
    setSets((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    );

  /** Steppers work from the ghost value when she has not confirmed yet —
   *  using one IS the confirmation (the weight becomes hers). A set
   *  confirmed this way stays open (TPR-W11): she is mid-adjustment,
   *  and the block folds only when she says she is done changing it. */
  const stepSetWeight = (idx: number, direction: 1 | -1) => {
    const current = sets[idx].weightLb ?? exercise.sets[idx].lastWeightLb;
    if (sets[idx].weightLb === null) {
      setOpenSets((prev) => ({ ...prev, [idx]: true }));
    }
    updateSet(idx, { weightLb: stepWeight(current, direction) });
  };

  return (
    <article className="rounded-[var(--fl-radius-none)] border border-[color:var(--fl-color-line)] bg-[var(--fl-color-white)] px-6 pb-6 pt-4">
      <h2 className={`${typeClass.l1} text-[color:var(--fl-color-slate)]`}>
        {exercise.name}
      </h2>

      {/* 1 — the recommendation above */}
      <p className={`${typeClass.l2} mt-2`}>
        {formLane.sets} sets of {formLane.repsMin} to {formLane.repsMax} reps
        — form first
      </p>
      {weeklyCue ? (
        // TPR-W8: the cue carries its coach — his name, and the cue as
        // his line — at the head of the workout, above the first
        // card's sets. Words only; no photograph, no slot.
        <p className="mt-2 rounded-[var(--fl-radius-none)] bg-[var(--fl-color-bone)] px-4 py-2">
          <strong>From your coach, Gavin Stanifer:</strong> {weeklyCue}
        </p>
      ) : null}

      {/* TPR-W10 — the demonstration slot at the card's head: the
          movement's start and finish positions, each frame labelled
          with the shot it awaits (workout Plan A — on this page the
          slot is the teaching's medium). */}
      <DemoSlot exercise={exercise} />

      {/* TPR-W7 composition, in the amended order (TPR-W5): at lg
          the sets and the teaching compose side by side — sets in
          the left measure, teaching in the right. The DOM order is
          the amended spec order — the sets lead, the teaching below
          them — so on the phone the card stacks head → sets →
          teaching. */}
      <div className="lg:grid lg:grid-cols-5 lg:gap-8">
        {/* The sets, with her log — they lead the card now */}
        <div className="mt-2 space-y-5 lg:col-span-3 lg:col-start-1 lg:row-start-1 lg:mt-0">
        {sets.map((set, idx) => {
          const ghost = exercise.sets[idx];
          const confirmed = set.weightLb !== null;
          const shownWeight = set.weightLb ?? ghost.lastWeightLb;
          if (confirmed && !openSets[idx]) {
            // TPR-W11 — the completed set, collapsed to one line:
            // the set, its weight and reps, and the done mark —
            // stated once (TPR-W9's rule, carried into the line).
            // The line is a button: one tap reopens the set's
            // block, steppers and all, exactly as it stood.
            return (
              <div
                key={idx}
                className="border-t border-[color:var(--fl-color-line)] pt-4"
              >
                <button
                  type="button"
                  onClick={() =>
                    setOpenSets((prev) => ({ ...prev, [idx]: true }))
                  }
                  aria-label={`Set ${idx + 1} logged: ${shownWeight} ${weightUnitWord}, ${set.reps} reps. Tap to change it.`}
                  className="flex min-h-[48px] w-full flex-wrap items-center gap-3 text-left"
                >
                  <span className={typeClass.l2}>
                    Set {idx + 1} — {shownWeight} {weightUnitWord} ×{" "}
                    {set.reps}{" "}
                    <span className="text-[color:var(--fl-color-sage)]">
                      ✓
                    </span>
                  </span>
                  <span className="font-bold text-[color:var(--fl-color-door)]">
                    Change
                  </span>
                </button>
              </div>
            );
          }
          return (
            <div
              key={idx}
              className="border-t border-[color:var(--fl-color-line)] pt-4"
            >
              <div className="flex flex-wrap items-center gap-3">
                <p className={`${typeClass.l2} min-w-16`}>Set {idx + 1}</p>
                {confirmed ? (
                  // TPR-W9: the logged line drops its repeated number —
                  // the readout below is the block's one statement of
                  // the weight once the set is logged.
                  <p className="font-bold text-[color:var(--fl-color-sage)]">
                    ✓ logged
                  </p>
                ) : (
                  <p className={typeClass.l3}>
                    Last time: {ghost.lastWeightLb} {weightUnitWord} ×{" "}
                    {ghost.lastReps} reps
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
                      {ghost.lastWeightLb} {weightUnitWord}
                    </span>{" "}
                    <span className="font-bold text-[color:var(--fl-color-door)]">
                      Tap if the same
                    </span>
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label={`Set ${idx + 1} weight down ${overhaulConfig.tracker.weightStepLb} ${weightUnitWord}`}
                  onClick={() => stepSetWeight(idx, -1)}
                  className={stepperClass}
                >
                  −{overhaulConfig.tracker.weightStepLb}
                </button>
                {/* TPR-W9: the readout stands only once the set is
                    logged — while the ghost stands, the "Last time"
                    line and the ghost already state the weight, and a
                    third statement retires. Stepping from the ghost
                    confirms the set, and the readout appears with the
                    stepped value. */}
                {confirmed ? (
                  <span className="min-w-20 text-center font-bold">
                    {shownWeight} {weightUnitWord}
                  </span>
                ) : null}
                <button
                  type="button"
                  aria-label={`Set ${idx + 1} weight up ${overhaulConfig.tracker.weightStepLb} ${weightUnitWord}`}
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

              {/* TPR-W6: no per-set effort ask stands here any more —
                  the effort question is asked at the exercise level
                  below and at the workout level behind Finish, the
                  two levels the method spec names. */}

              {confirmed ? (
                // TPR-W11: a reopened (or stepper-confirmed) set
                // folds back to its one line when she is done
                // changing it — the collapse is hers to close.
                <button
                  type="button"
                  onClick={() =>
                    setOpenSets((prev) => ({ ...prev, [idx]: false }))
                  }
                  className="mt-3 min-h-[48px] font-bold text-[color:var(--fl-color-door)]"
                >
                  Done changing
                </button>
              ) : null}
            </div>
          );
        })}
        </div>

        {/* The teaching, below the sets — "the method for this one."
            Its words and its internal order (the explanation, the
            target muscle, the muscles to keep out of it) are the
            spec's, intact and unreworded; only their place on the
            card moved (TPR-W5, the tool-first amendment). */}
        <div className="mt-6 lg:col-span-2 lg:col-start-4 lg:row-start-1 lg:mt-0">
          <h3 className={typeClass.l2}>The method for this one</h3>
          {/* how to do the motion */}
          <p className={`${typeClass.l3} mt-2`}>{exercise.howTo}</p>

          {/* the muscle, both ways */}
          <p className={`${typeClass.l3} mt-2`}>
            <strong>Target:</strong> {exercise.targetMuscle}
          </p>
          <p className={`${typeClass.l3} mt-1`}>{exercise.keepOut}</p>
        </div>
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

      {/* The card's foot — the first card carries the page's preview
          disclosure here (TPR-W5: moved down from the title band so
          the page head can compress). */}
      {footNote}
    </article>
  );
}
