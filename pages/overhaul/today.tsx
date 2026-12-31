import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import Band from "../../components/overhaul/frames/Band";
import Card from "../../components/overhaul/frames/Card";
import PhotoFrame from "../../components/overhaul/frames/PhotoFrame";
import VideoFrame from "../../components/overhaul/frames/VideoFrame";
import TeachingFrame from "../../components/overhaul/frames/TeachingFrame";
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
// (2026-12-30): TPR-T1…TPR-T7 (see git history for the full block).
// Pass set #2 Plan A (2026-12-30): TPR-T9 (the story door takes the
// destination's own name, "See your entries") + TPR-T10 (her total
// spoken once, in the story block; "pounds" spelled throughout).
// TPR-T8 — identity (the page reading the real member it serves) stays
// FENCED to the member-data build: named here, not built. The seeded
// sample + its disclosure is the honest stand-in until then.
//
// TODAY PLAN A — "His face, her day" (owner-verdict diagnosis
// 2026-12-31, /overhaul/today Plan A RANK 1; Part 2b gates):
// TPR-T11 — the greeting band gains a photo slot beside his words:
// FILLED with brandphoto11.jpg, his standing headshot (shot list
// item 2's interim seat, captioned as interim, as home and the
// gallery seated it), plus a video slot for a short hello (shot
// list item 5), a labelled placeholder naming the video it awaits.
// The greeting itself stands VERBATIM — it is Gavin's voice.
// TPR-T12 — the page's order is greeting → today's workout → the
// teaching → one quiet story line. The uncarded footnote-style
// loyalty block that stood under the story card leaves the page.
// TPR-T13 — the weekly teaching is promoted above the loyalty line
// and grows by one worked detail: the week's cue and each lift's
// why stand in their own teaching band, and the TeachingFrame
// works the lat pulldown end to end from the seed's own exercise
// record (composed by the frame, never re-typed here).
// TPR-T14 — the loyalty and entries blocks are rewritten from
// system documentation into her terms, one line each. The
// progress-percentage language leaves the page's face: the loyalty
// line is one quiet sentence about what the light means for her,
// and the counted detail (the share of the way, the pounds to go)
// stands one tap deeper, behind the named door "See how close you
// are to First Light". A park photo band (shot list item 1,
// labelled placeholder) stands between the workout card and the
// story line.

export default function OverhaulToday() {
  const { totals } = seedMember;
  const loyalty = loyaltyLine(totals);
  const fmt = (n: number) => n.toLocaleString("en-US");

  return (
    <Shell>
      <Head>
        <title>Your Page — FL Best Trainer (Preview)</title>
      </Head>

      <Band tone="bone">
        <div className="md:grid md:grid-cols-2 md:gap-x-10">
          <div>
            <h1 className={typeClass.l1}>Your page</h1>
            {/* TPR-T1 + today Plan A: the greeting stands VERBATIM —
                it is Gavin's voice and the page's best writing. */}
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
            {/* TPR-T11: the video slot for his short hello — shot list
                item 5. No video of it exists yet, so the slot stands
                as a designed placeholder naming the video it awaits. */}
            <div className="mt-6 max-w-xl">
              <VideoFrame
                awaiting="A short hello video — 20 to 30 seconds, Gavin to camera, the greeting above in his own words"
                caption="Shot list item 5 — Gavin's hello, in his own voice, for the page you open each day. No video of it exists yet, so the slot stands ready for it."
              />
            </div>
          </div>
          <div className="mt-6 md:mt-0">
            {/* TPR-T11: the greeting photo slot, FILLED by
                brandphoto11.jpg — his standing headshot, shot list
                item 2's interim seat, captioned as interim. */}
            <PhotoFrame
              src="/images/brandphoto11.jpg"
              alt="Gavin Stanifer, head and shoulders, smiling at the camera."
              width={3024}
              height={4032}
              awaiting="Gavin portrait"
              caption="Gavin Stanifer — this standing headshot (brandphoto11.jpg) seats here for now, until he replaces it with a new portrait (shot list item 2)."
            />
          </div>
        </div>
      </Band>

      <Band tone="white">
        {/* The workout card: its door keeps its promise and its place
            as the page's door. The week's cue and each lift's why
            moved to the teaching band below (TPR-T13). */}
        <Card on="white" title={seedWorkout.title} titleLevel={2}>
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
        </Card>
      </Band>

      <Band tone="bone">
        {/* TPR-T13: the teaching, promoted above the loyalty line.
            The week's cue and each lift's why are the seed's own
            words; the worked detail is the TeachingFrame, which
            composes the lat pulldown end to end from the seed's
            exercise record — never re-typed here. */}
        <h2 className={typeClass.l1}>This week's teaching</h2>
        <p className={`${typeClass.l3} mt-3 max-w-xl`}>
          {seedWorkout.weeklyCue}
        </p>
        <ul className="mt-3 max-w-xl space-y-2">
          {seedWorkout.exercises.map((e) => (
            <li key={e.id} className={typeClass.l3}>
              <strong>{e.name}:</strong>{" "}
              {e.targetMuscle.charAt(0).toLowerCase() +
                e.targetMuscle.slice(1)}
            </li>
          ))}
        </ul>
        <div className="mt-6 max-w-xl">
          <TeachingFrame />
        </div>
      </Band>

      <Band tone="white">
        {/* Today Plan A: a park photo band between the workout card
            and the story line — shot list item 1, a labelled
            placeholder naming the shot. Class clients are never
            photographed (standing rule): the shot names Gavin and
            the place, clients out of frame. */}
        <div className="max-w-xl">
          <PhotoFrame
            awaiting="Gavin coaching at Bayfront Park, wide"
            caption="Shot list item 1 — Gavin in frame at the park, the class setting in view, clients out of frame. No photo like it exists yet, so the slot stands ready for it."
          />
        </div>

        {/* TPR-T2 + TPR-T3 + TPR-T9: her counts as sentences in one
            quiet block — no display numerals, no dashboard — closing
            with a real door under the destination's own name. */}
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

        {/* TPR-T14: the loyalty line in her terms — one quiet
            sentence about what the light means for her. The counted
            detail stands one tap deeper, behind its named door. */}
        <p className={`${typeClass.l3} mt-6`}>
          <strong>Loyalty:</strong>{" "}
          {loyalty.tierName ? `You are at ${loyalty.tierName}. ` : ""}
          {loyalty.nextTierName} is the next light your work is earning
          you — when you reach it, you choose a free reward, and the
          light stays yours for life.
        </p>
        <details className="mt-2 max-w-xl">
          {/* The disclosure's label is Ink-Black, not Door: on this
              page the summary is a text disclosure, and Door is
              reserved for the tappable doors proper (the colour-role
              rule the gate enforces; home's coach band precedent). */}
          <summary className="inline-flex min-h-[44px] cursor-pointer items-center font-bold text-[color:var(--fl-color-ink-black)]">
            See how close you are to {loyalty.nextTierName}
          </summary>
          <p className={`${typeClass.l3} mt-1`}>
            You are {Math.round(loyalty.share * 100)}% of the way there.{" "}
            {fmt(loyalty.remaining)} {loyalty.unit} to go to{" "}
            {loyalty.nextTierName} — your best track.
          </p>
        </details>

        {/* TPR-T14: the entries line in her terms — what entries do
            for her, in one line, with its quiet link. */}
        <p className={`${typeClass.l3} mt-4`}>
          <strong>Entries:</strong> Each workout you finish earns
          entries for the giveaways. You have {seedEntriesBalance}{" "}
          entries in your balance.{" "}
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
