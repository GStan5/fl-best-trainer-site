import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import Band from "../../components/overhaul/frames/Band";
import SystemRecapStrip from "../../components/overhaul/tracker/SystemRecapStrip";
import WorkoutLogger from "../../components/overhaul/tracker/WorkoutLogger";
import { typeClass } from "../../lib/overhaul/tokens";
import { seedWorkout } from "../../lib/overhaul/seed";

// THE WORKOUT LOGGER (Wave 1) — the central action of the whole business
// (F-03). Built on the Strength for Life Method spec (2026-12-29): the
// exercise cards in the spec's order, the tap-only logger, and the system
// recap strip on screen at all times. Preview build with seeded sample
// exercises only — the real exercise library comes later, and nothing
// here touches the live database (V-14).

export default function OverhaulWorkout() {
  return (
    <Shell>
      <Head>
        <title>Today's Workout — FL Best Trainer (Preview)</title>
      </Head>

      <Band tone="bone">
        <h1 className={typeClass.l1}>{seedWorkout.title}</h1>
        <p className={`${typeClass.l3} mt-2`}>
          Slow, form first, in control the whole time. Log each set with
          taps — no typing.
        </p>
        {/* Captions on Bone are Ink-Black, never Stone (Colour Usage Standard). */}
        <p className="mt-2 text-[length:var(--fl-type-l4)] leading-relaxed text-[color:var(--fl-color-ink-black)]">
          Preview: sample exercises with sample numbers, to prove the
          logger. The full exercise library comes later.
        </p>
      </Band>

      <Band tone="white">
        {/* Bottom padding clears the fixed system recap strip. */}
        <div className="pb-36">
          <WorkoutLogger />
        </div>
      </Band>

      <SystemRecapStrip />
    </Shell>
  );
}
