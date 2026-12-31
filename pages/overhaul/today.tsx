import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import Band from "../../components/overhaul/frames/Band";
import Card from "../../components/overhaul/frames/Card";
import { typeClass } from "../../lib/overhaul/tokens";
import {
  seedEntriesBalance,
  seedMember,
  seedWorkout,
} from "../../lib/overhaul/seed";
import { loyaltyLine } from "../../lib/overhaul/tracker";

// HER PAGE (Wave 1) — the member's home. Settled scope (F-08): today's
// workout entry point, her pounds and her finished workouts, and her
// loyalty view as ONE line — her tier + distance to the next tier on her
// best track only, never three bars. Logging is full on the free plan
// and analytics is the paywall (D-09/F-02), so this page shows her own
// counted numbers only — no stats or trends. Seeded sample data,
// preview only (V-14).
//
// THE LOOK-OVER, pass set #1 Plan A — "Met first, counted second"
// (2026-12-30; built on grim/overhaul-loop, PUSH HELD under the
// PERFECT-before-preview rule, spec Part 3b):
// TPR-T1 — her coach meets her in the header band: her name and a short
// word from Gavin, words only. The photograph is Gavin's gated step —
// unrendered, no slot — until he supplies one.
// TPR-T2 — the two display-numeral counter cards are gone. Her counts
// stand as sentences in one quiet story block: tracked everything,
// shown lightly. The counting underneath is untouched.
// TPR-T3 — the story block closes with a real door to the entries
// ledger, the page that holds the counted lines the counters are
// counted from. (The door's label was "See your log" in this build;
// pass set #2 renamed it under TPR-T9 — see the set #2 block below.)
// TPR-T4 — the loyalty line leads with her progress (what she has
// done), and one more plain line explains First Light. Her surface
// says "light", never "tier" (Loyalty DDA #74).
// TPR-T5 — the entries line says what entries are for, and its door
// reads as a door.
// TPR-T6 — the wide workout card is composed from its own material:
// the week's cue and each lift's target muscle take the right-hand
// measure on desktop.
// TPR-T7 — every card on the page is the Card frame; the workout
// card's hand-rolled border (the page's second card language) is gone.
// TPR-T8 — identity (the page reading the real member it serves) stays
// FENCED to the member-data build: named here, not built. The seeded
// sample + its disclosure is the honest stand-in until then.
//
// THE LOOK-OVER, pass set #2 Plan A — "Name the door for where it
// lands" (2026-12-30; built on grim/overhaul-loop, PUSH HELD under
// the PERFECT-before-preview rule, spec Part 3b):
// TPR-T9 — the story block's door takes the destination's own name:
// it opens /overhaul/entries, so it reads "See your entries" — the
// same name the entries line's door already carries (one destination,
// one name) — and the story sentence's citation agrees with it
// ("counted from your entries"). No tap on this page promises a page
// it does not open. The entries page's own half of T9 (whether her
// counted lines stand on that page, and under what heading) is that
// page's set's input, named there, not built here. Plan C (a log page
// of its own) ranked second; Stan's dissent for C stands in the set
// record.
// TPR-T10 — her total is spoken ONCE, in the story block. The loyalty
// line stays progress-first by leading with the share of the way she
// has earned toward the light (the tracker's own ratio, from the
// counted totals), then the distance — and the unit is spelled
// "pounds" throughout, never "lb" (the tracker's unit word).

export default function OverhaulToday() {
  const { totals } = seedMember;
  const loyalty = loyaltyLine(totals);
  const fmt = (n: number) => n.toLocaleString("en-US");

  // TPR-T10: the loyalty line leads with the share of the way she has
  // earned toward the light (the tracker's ratio, computed from the
  // counted totals), shown as a whole percent — progress first,
  // without re-speaking the total the story block already spoke. The
  // exact counts stand in the story block above.

  return (
    <Shell>
      <Head>
        <title>Your Page — FL Best Trainer (Preview)</title>
      </Head>

      <Band tone="bone">
        <h1 className={typeClass.l1}>Your page</h1>
        {/* TPR-T1: a person meets her in the first screen — her name,
            and a short word from Gavin in his voice. Words only. */}
        <p className={`${typeClass.l3} mt-2`}>
          Hello, {seedMember.firstName} — Gavin here. One workout at a
          time: go slow, keep your form, and come back for the next one.
          I am proud of the work you are putting in.
        </p>
        <p className={`${typeClass.l3} mt-2`}>
          Everything you have done, counted. Nothing estimated.
        </p>
        {/* Captions on Bone are Ink-Black, never Stone (Colour Usage Standard). */}
        <p className="mt-2 text-[length:var(--fl-type-l4)] leading-relaxed text-[color:var(--fl-color-ink-black)]">
          Preview: a sample member with sample numbers, to prove the page.
        </p>
      </Band>

      <Band tone="white">
        {/* TPR-T6 + TPR-T7: the workout card is the Card frame now, and
            on desktop its own material — the week's cue and each lift's
            target muscle — composes the right-hand measure. */}
        <Card on="white" title={seedWorkout.title} titleLevel={2}>
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <p>
                {seedWorkout.exercises.map((e) => e.name).join(" · ")} —
                slow, form first, in control the whole time.
              </p>
              <a
                href="/overhaul/workout"
                className="mt-4 inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)]"
              >
                Start today's workout
              </a>
            </div>
            <div>
              <p>{seedWorkout.weeklyCue}</p>
              <ul className="mt-3 space-y-2">
                {seedWorkout.exercises.map((e) => (
                  <li key={e.id}>
                    <strong>{e.name}:</strong>{" "}
                    {e.targetMuscle.charAt(0).toLowerCase() +
                      e.targetMuscle.slice(1)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>

        {/* TPR-T2 + TPR-T3: her counts as sentences in one quiet block —
            no display numerals, no dashboard — closing with a real door.
            TPR-T9: the door takes the destination's own name — it opens
            /overhaul/entries, so it reads "See your entries", and the
            story sentence's citation names the same place. */}
        <div className="mt-6">
          <Card on="white" title="Your story so far">
            <p>
              You have finished {fmt(totals.books)} workouts. You have
              lifted {fmt(totals.pounds)} pounds — every one counted from
              your entries.
            </p>
            <p className="mt-2">
              <a
                href="/overhaul/entries"
                className="inline-flex min-h-[44px] items-center font-bold text-[color:var(--fl-color-door)]"
              >
                See your entries
              </a>
            </p>
          </Card>
        </div>

        {/* F-08: the loyalty view is one line — never three bars.
            TPR-T4: it leads with her progress; the line under it
            explains the next light in plain words. TPR-T10: the
            progress lead is the share of the way she has earned — her
            total is spoken once, in the story block above — and the
            unit is spelled "pounds" throughout. */}
        <p className={`${typeClass.l3} mt-6`}>
          <strong>Loyalty:</strong>{" "}
          {loyalty.tierName ? `You are at ${loyalty.tierName}. ` : ""}
          You are {Math.round(loyalty.share * 100)}% of the way there.{" "}
          {fmt(loyalty.remaining)} {loyalty.unit} to go to{" "}
          {loyalty.nextTierName} — your best track.
        </p>
        <p className={`${typeClass.l3} mt-2`}>
          {loyalty.nextTierName} is a light you earn with your counted
          work. When you reach it, you choose a free reward — and the
          light stays yours for life.
        </p>

        {/* TPR-T5: the entries line says what entries are for, and the
            door reads as a door. */}
        <p className={`${typeClass.l3} mt-4`}>
          <strong>Entries:</strong> Entries are how you join giveaways —
          each workout you finish earns them. You have{" "}
          {seedEntriesBalance} entries in your balance.{" "}
          <a
            href="/overhaul/entries"
            className="inline-flex min-h-[44px] items-center font-bold text-[color:var(--fl-color-door)]"
          >
            See your entries
          </a>
        </p>
      </Band>
    </Shell>
  );
}
