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
        <h1 className={typeClass.l1}>Your page</h1>
        <p className={`${typeClass.l3} mt-2`}>
          Everything you have done, counted. Nothing estimated.
        </p>
        {/* Captions on Bone are Ink-Black, never Stone (Colour Usage Standard). */}
        <p className="mt-2 text-[length:var(--fl-type-l4)] leading-relaxed text-[color:var(--fl-color-ink-black)]">
          Preview: a sample member with sample numbers, to prove the page.
        </p>
      </Band>

      <Band tone="white">
        <div className="rounded-[var(--fl-radius-none)] border border-[color:var(--fl-color-line)] bg-[var(--fl-color-bone)] p-6">
          <h2 className={typeClass.l1}>{seedWorkout.title}</h2>
          <p className={`${typeClass.l3} mt-2`}>
            {seedWorkout.exercises.map((e) => e.name).join(" · ")} — slow,
            form first, in control the whole time.
          </p>
          <a
            href="/overhaul/workout"
            className="mt-4 inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)]"
          >
            Start today's workout
          </a>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <Card on="white" title="Workouts finished">
            <p
              className="font-bold leading-none"
              style={{ fontSize: "var(--fl-counter-number)" }}
            >
              {fmt(totals.books)}
            </p>
            <p className="mt-2">Finished workouts, counted from your log.</p>
          </Card>
          <Card on="white" title="Pounds lifted">
            <p
              className="font-bold leading-none"
              style={{ fontSize: "var(--fl-counter-number)" }}
            >
              {fmt(totals.pounds)}
            </p>
            <p className="mt-2">Pounds you have lifted, counted from your log.</p>
          </Card>
        </div>

        {/* F-08: the loyalty view is one line — never three bars. */}
        <p className={`${typeClass.l3} mt-6`}>
          <strong>Loyalty:</strong>{" "}
          {loyalty.tierName
            ? `You are at ${loyalty.tierName}. `
            : "Your first tier is ahead of you. "}
          {fmt(loyalty.remaining)} {loyalty.unit} to go to{" "}
          {loyalty.nextTierName} — your best track is {loyalty.bestTrack}.
        </p>

        <p className={`${typeClass.l3} mt-4`}>
          <strong>Entries:</strong> {seedEntriesBalance} entries in your
          balance.{" "}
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
