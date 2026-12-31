import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import Band from "../../components/overhaul/frames/Band";
import WorkoutLogger from "../../components/overhaul/tracker/WorkoutLogger";
import { typeClass } from "../../lib/overhaul/tokens";
import { seedWorkout } from "../../lib/overhaul/seed";

// THE WORKOUT LOGGER (Wave 1) — the central action of the whole business
// (F-03). Built on the Strength for Life Method spec (2026-12-29): the
// exercise cards in the spec's order and the tap-only logger. (The
// system recap strip that stood on screen at all times is cut by
// workout Plan A — TPR-W13 below.) Preview build with seeded sample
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
//
// THE OWNER-VERDICT BUILD — workout Plan A "Show the movement"
// (owner-verdict diagnosis 2026-12-31 — Gavin's FAIL on the pushed
// pages; built 2026-12-31). This page carries three of the plan's
// steps; the rest stand in the tracker components (TPR-W10/W11 in
// ExerciseCard, TPR-W12 in WorkoutLogger):
// TPR-W13 — the foot method strip is CUT. The diagnosis (workout
// (a)): the strip at the page's foot restates as a slogan what she
// has already read on every card — the method stands whole on each
// card under "The method for this one," and the slogan restatement
// goes. This supersedes the method spec's card item 5 as this page
// carried it (the strip's always-on-screen place), on the owner's
// verdict authority; the SystemRecapStrip component is not deleted
// — it leaves this page, and the spec divergence is named in the
// set record for the Landing role. FLAG-WORKOUT-2 (the strip's
// live overlap, Bell's flag since set #1) is settled by the
// removal: its subject no longer exists on the page. The white
// band's bottom padding, which existed to clear the fixed strip,
// goes with it.
// TPR-W14 — the header's guide link is the wrong audience on this
// page (diagnosis, workout (e)): "Get the free guide" courts a
// stranger, and she is already in. REPLACED, not removed: the
// header's one action on this page is the entries door — "See
// your entries," the destination today's work feeds — because a
// member page's header action should be a door for the person on
// the page, and removing it would leave the header with no
// action at all. The choice and this reason stand in the set
// record, per the commission.

export default function OverhaulWorkout() {
  return (
    <Shell
      headerAction={{ label: "See your entries", href: "/overhaul/entries" }}
    >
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
        <WorkoutLogger />
      </Band>
    </Shell>
  );
}
