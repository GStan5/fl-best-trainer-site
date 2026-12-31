// SEEDED PREVIEW DATA for the Wave 1 tracker UI — sample data only, clearly
// labelled on every page that shows it. It exists to prove the UI before
// the real exercise library and member data arrive (Gavin's working order,
// 2026-12-29: UI first, gate-proven; the exercise library comes later).
// Nothing here is a claim about the business or a real member, and nothing
// here touches the live database (V-14: preview only, seeded data only).

import { overhaulConfig } from "./config.ts";
import type { Plan } from "./tracker.ts";

export interface SeedSet {
  /** Last session's weight for this set — the greyed-out ghost value. */
  lastWeightLb: number;
  /** Last session's reps for this set. */
  lastReps: number;
}

export interface SeedExercise {
  id: string;
  name: string;
  /** How to do the motion, in the method's words. */
  howTo: string;
  /** The muscle she IS trying to work (the program always names it). */
  targetMuscle: string;
  /** The muscles to keep OUT of it (method spec: know the muscle, both ways). */
  keepOut: string;
  /** Reps she aims for each set (her lane's target; pre-fills the logger). */
  targetReps: number;
  sets: SeedSet[];
  /** The demonstration this card's slot awaits, named as the shot list
   *  names it (workout Plan A "Show the movement", owner-verdict
   *  diagnosis 2026-12-31): the start position and the finish position.
   *  Each exercise names its own demonstration, so a new exercise
   *  carries its slot's words with it — never hardcoded in the card. */
  demoStart: string;
  demoFinish: string;
}

export interface SeedWorkout {
  title: string;
  /** The weekly cue slot (exercise card, item 1). Form lane: a form cue —
   *  never a "go heavier" cue (progression rule, method spec). */
  weeklyCue: string;
  exercises: SeedExercise[];
}

const { formLane } = overhaulConfig.progression;

/** Gavin's own example from the dictation: the lat pulldown. */
export const seedWorkout: SeedWorkout = {
  title: "Today's workout",
  weeklyCue:
    "This week: focus on the stretch. Get the full stretch on every rep before you initiate.",
  exercises: [
    {
      id: "lat-pulldown",
      name: "Lat Pulldown",
      howTo:
        "Sit tall and reach up. Stretch: let your arms rise until you feel a good stretch in your lats. Initiate: fix your posture — chest up, shoulders down — and focus on your lats. Squeeze: pull the bar down to your chest, squeezing your lats, and hold at the end of the movement. Stretch back out: let the bar rise back up slow, under control, until your lats are fully stretched again.",
      targetMuscle: "Your lats — the big muscles down the sides of your back.",
      keepOut:
        "Keep out: your arms doing the pulling, and your shoulders shrugging up to your ears.",
      targetReps: formLane.repsMin,
      sets: [
        { lastWeightLb: 40, lastReps: 10 },
        { lastWeightLb: 40, lastReps: 10 },
        { lastWeightLb: 40, lastReps: 9 },
      ],
      // Shot list item 3 — lat pulldown demonstration (start + finish
      // stills, or one short video; the slot takes the stills' form).
      demoStart: "Lat pulldown demonstration — start position",
      demoFinish: "Lat pulldown demonstration — finish position",
    },
    {
      id: "goblet-squat",
      name: "Goblet Squat",
      // TPR-W1 (The Look-Over, pass set #1 on /overhaul/workout): the
      // steps are named in the Method's configured order — Stretch →
      // Initiate → Squeeze → Stretch back out. This card once gave the
      // fourth step's name to the opening descent and left the closing
      // lowering unnamed, against the recap strip on the same screen;
      // the motion words were right, the labels are now right too.
      howTo:
        "Stand tall, feet under your hips, one weight held at your chest. Stretch: sit your hips back and down, slow, until your thighs are level. Initiate: fix your posture — chest up, back flat — and focus on your legs. Squeeze: push the floor away with your whole foot and squeeze your legs to stand, and hold at the end of the movement. Stretch back out: lower back down slow, under control.",
      targetMuscle: "Your legs — the fronts of your thighs and your seat.",
      keepOut: "Keep out: your lower back rounding, and your knees caving in.",
      targetReps: formLane.repsMax,
      sets: [
        { lastWeightLb: 25, lastReps: 12 },
        { lastWeightLb: 25, lastReps: 11 },
        { lastWeightLb: 25, lastReps: 10 },
      ],
      // Shot list item 4 — goblet squat demonstration (start + finish
      // stills, or one short video; the slot takes the stills' form).
      demoStart: "Goblet squat demonstration — start position",
      demoFinish: "Goblet squat demonstration — finish position",
    },
  ],
};

export interface SeedMember {
  plan: Plan;
  planLabel: string;
  /** Her first name, for the greeting on her page (TPR-T1). A sample
   *  name for the seeded sample member — TPR-T8's member-data build
   *  replaces the whole seed identity with the real member the page
   *  serves; until then the sample disclosure covers it. */
  firstName: string;
  /** Her own counted numbers (F-08: her page shows her pounds and her
   *  finished workouts). Sample figures — labelled as preview data. */
  totals: { books: number; reps: number; pounds: number };
}

export const seedMember: SeedMember = {
  plan: "member",
  planLabel: "Member",
  firstName: "Eleanor",
  totals: { books: 18, reps: 5400, pounds: 87600 },
};

export interface SeedLedgerLine {
  when: string;
  label: string;
  entries: number;
  /** The workout's counted work, in pounds (TPR-E2, The Look-Over
   *  pass set #1 on /overhaul/entries): /today's story cites this
   *  ledger as the source of her counted pounds, so each finished
   *  workout's line carries the pounds that workout counted — from
   *  the same counted record as seedMember.totals (her sample
   *  average is 87,600 pounds over 18 finished workouts). Sample
   *  figures, under the pages' sample disclosure; the real
   *  per-workout lines ride the member-data build (TPR-T8's fence
   *  family), which replaces the seed whole. */
  pounds: number;
}

/** The entries ledger (L-01/L-02): one system, display only. The balance
 *  shown anywhere is the sum of these lines plus what she earns today. */
export const seedLedger: SeedLedgerLine[] = [
  { when: "Tue, Dec 22", label: "Finished workout", entries: 3, pounds: 4840 },
  { when: "Thu, Dec 24", label: "Finished workout", entries: 3, pounds: 4890 },
  { when: "Sat, Dec 26", label: "Finished workout", entries: 3, pounds: 4870 },
];

export const seedEntriesBalance = seedLedger.reduce(
  (sum, line) => sum + line.entries,
  0
);

export interface SeedProgressLine {
  month: string;
  line: string;
}

/** Her progress read back as teaching (entries Plan A, owner-verdict
 *  diagnosis 2026-12-31; Part 2b Gate 3): one line per month in her
 *  record, naming what her work is building. Each line is sourced
 *  from her own record above — the month's finished workouts in the
 *  ledger (three, all in December) and what those workouts' lifts
 *  build, from seedWorkout's own target words (the lat pulldown:
 *  "the big muscles down the sides of your back"; the goblet squat:
 *  "your legs", stood up from in its howTo). No month stands here
 *  that her record does not carry, and no gain is claimed that her
 *  record does not show. Sample lines, under the pages' sample
 *  disclosure; the real lines ride the member-data build. */
export const seedProgressLines: SeedProgressLine[] = [
  {
    month: "December",
    line: "December — three finished workouts. Your pulldowns build strength in your back, and your squats build strength in your legs and steadiness as you stand.",
  },
];
