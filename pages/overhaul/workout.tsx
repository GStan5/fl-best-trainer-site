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
//
// THE LOOK-OVER, pass set #1 Plan A — "Her coach, her words, her taps"
// (2026-12-30; built on grim/overhaul-loop, PUSH HELD under the
// PERFECT-before-preview rule, spec Part 3b). The plan's rows are built
// in the tracker components and the seed (TPR-W1…W9); this page carries
// its share of TPR-W5: the page head compresses — both bands take the
// Band frame's tight padding, and the preview disclosure moves from
// the title band to the first card's foot (WorkoutLogger passes it
// down) — so the first set's controls stand as high on the first
// screen as the teaching above them allows. The teaching itself is
// intact and in the method spec's order; nothing was cut to make the
// distance.
//
// THE LOOK-OVER, pass set #2 Plan A — "The tool first, adopted"
// (2026-12-30; built on grim/overhaul-loop, PUSH HELD, Part 3b):
// set #2 judged that compression an honest limit (the first ghost
// still stood 380px below the first screen) and amended the method
// spec's card order on the record: the sets now lead each card and
// the teaching stands below them as "the method for this one"
// (TPR-W5 answered whole; the amendment text rides the build's
// landing packet into the method spec itself — Stan's condition).
// The page head's compression above stands as built; what changed
// is the card's order, in ExerciseCard.

export default function OverhaulWorkout() {
  return (
    <Shell>
      <Head>
        <title>Today's Workout — FL Best Trainer (Preview)</title>
      </Head>

      <Band tone="bone" tight>
        <h1 className={typeClass.l1}>{seedWorkout.title}</h1>
        <p className={`${typeClass.l3} mt-2`}>
          Slow, form first, in control the whole time. Log each set with
          taps — no typing.
        </p>
      </Band>

      <Band tone="white" tight>
        {/* Bottom padding clears the fixed system recap strip. */}
        <div className="pb-36">
          <WorkoutLogger />
        </div>
      </Band>

      <SystemRecapStrip />
    </Shell>
  );
}
