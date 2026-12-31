import { typeClass } from "../../../lib/overhaul/tokens";
import { seedWorkout, type SeedExercise } from "../../../lib/overhaul/seed";

// Teaching frame — gallery Plan A "Frames for the missing media"
// (owner-verdict diagnosis 2026-12-31, gallery Plan A RANK 1; Part 2b
// Gate 3). The Strength for Life method as ONE reusable element,
// extracted from the workout page: pages compose teaching from here
// instead of re-typing it. The worked example's words are read from
// the seed's exercise record (the same source the workout page's
// logger renders) — never retyped here, so the frame and the workout
// page can never drift apart.
//
// The method, in Gavin's order (method spec 2026-12-29; MEMORY):
// Stretch → Initiate (fix posture + focus the named target muscle) →
// Squeeze, HOLD at the end → stretch back out SLOW, controlling the
// weight the whole time.

export const METHOD_LINE =
  "Stretch → Initiate → Squeeze, HOLD → stretch back out SLOW";

export const METHOD_STEPS = [
  {
    name: "Stretch",
    line: "Let the muscle stretch out fully first.",
  },
  {
    name: "Initiate",
    line: "Fix your posture, then focus on the muscle named for this one.",
  },
  {
    name: "Squeeze, HOLD",
    line: "Squeeze the muscle and hold at the end of the movement.",
  },
  {
    name: "Stretch back out SLOW",
    line: "Let it stretch back out slow. You are in control of the weight the whole time.",
  },
] as const;

export default function TeachingFrame({
  exercise,
}: {
  /** The worked example, end to end. Defaults to the lat pulldown —
   *  Gavin's own example from the method dictation, the exercise the
   *  diagnosis names for this frame. */
  exercise?: SeedExercise;
}) {
  const worked =
    exercise ?? seedWorkout.exercises.find((e) => e.id === "lat-pulldown")!;
  return (
    <div className="bg-[var(--fl-color-white)] p-6">
      <h3 className={`${typeClass.l1} text-[color:var(--fl-color-slate)]`}>
        The method, on every rep
      </h3>
      <p className={`${typeClass.l2} mt-3 text-[color:var(--fl-color-ink-black)]`}>
        {METHOD_LINE}
      </p>
      <ol className="mt-4 space-y-3">
        {METHOD_STEPS.map((step, i) => (
          <li key={step.name} className={typeClass.l3}>
            <span className="font-bold">
              {i + 1}. {step.name}:
            </span>{" "}
            {step.line}
          </li>
        ))}
      </ol>
      <h4 className={`${typeClass.l2} mt-6 text-[color:var(--fl-color-slate)]`}>
        Worked end to end: {worked.name}
      </h4>
      <p className={`${typeClass.l3} mt-2`}>{worked.howTo}</p>
      <p className={`${typeClass.l3} mt-3`}>
        <span className="font-bold">Target:</span> {worked.targetMuscle}
      </p>
      <p className={`${typeClass.l3} mt-2`}>{worked.keepOut}</p>
    </div>
  );
}
