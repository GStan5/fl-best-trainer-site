import PhotoFrame from "../frames/PhotoFrame";
import type { SeedExercise } from "../../../lib/overhaul/seed";

// THE DEMONSTRATION SLOT — workout Plan A "Show the movement"
// (owner-verdict diagnosis 2026-12-31, /overhaul/workout Plan A
// RANK 1; Part 2b Gate 2). On this page the slot IS the teaching:
// a page whose whole job is teaching physical movement to
// beginners carried no visual of any movement — the diagnosis's
// sharpest finding (workout (c)). Every exercise card now carries
// this slot at its head: a photo strip of the movement's two
// positions — start and finish — composed from the PhotoFrame
// (gallery Plan A), each frame labelled with the exact shot it
// awaits, in the seed's own words for that exercise (demoStart /
// demoFinish — the slot's words are data, never hardcoded here).
//
// Shot list: the lat pulldown's strip awaits item 3 and the
// goblet squat's awaits item 4 (start + finish stills, or one
// short video each — the strip takes the stills' form; if Gavin
// films instead, the strip's frames are the video's two ends).
// Exercises beyond those two carry slots in the same form, each
// labelled with its own demonstration, as the library grows.
// No brand photograph in public/images/ honestly shows either
// movement's positions, so both strips stand as labelled
// placeholders — never stock, never a generated person, and
// class clients are never photographed (standing rule).

export default function DemoSlot({ exercise }: { exercise: SeedExercise }) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-3">
      <PhotoFrame awaiting={exercise.demoStart} />
      <PhotoFrame awaiting={exercise.demoFinish} />
    </div>
  );
}
