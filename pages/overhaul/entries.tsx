import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import Band from "../../components/overhaul/frames/Band";
import Card from "../../components/overhaul/frames/Card";
import PhotoFrame from "../../components/overhaul/frames/PhotoFrame";
import { typeClass } from "../../lib/overhaul/tokens";
import { overhaulConfig } from "../../lib/overhaul/config";
import {
  seedEntriesBalance,
  seedLedger,
  seedMember,
  seedProgressLines,
} from "../../lib/overhaul/seed";
import {
  canEnterGiveaway,
  entryExpiry,
} from "../../lib/overhaul/entries";

// THE ENTRIES LEDGER (Wave 1) — display only, seeded data. L-01: ONE
// entry system only, never a second currency. L-02: entries per finished
// workout — free 1 (max 3/week) · member 3 · premium 5. L-03: earners
// (Show Your Work) ride at the premium rate. L-06: giveaway entry is
// free for everyone. L-05: free and member entries reset each season;
// premium entries do not. L-04: premium perks in the same system —
// entries never expire, entries can be gifted, workouts count double
// in charity windows. Rates and rules are read from config and the
// ledger logic (lib/overhaul/entries.ts), never hardcoded. No reward
// option is shown here (L-17: an option shows only when its route is
// live, and no route is live yet).
//
// THE LOOK-OVER, pass sets #1–#3 (2026-12-30): TPR-E1…TPR-E8 built
// (see git history for the full blocks) — a person at the head of
// her ledger, her balance and ledger above the rules, the season
// named with its end, the onward door, the heading ladder, her
// words, and the ledger fitted to her hand at phone size.
//
// ENTRIES PLAN A — "Her story, not the rulebook" (owner-verdict
// diagnosis 2026-12-31, /overhaul/entries Plan A RANK 1; Part 2b
// gates; built 2026-12-31 on grim/overhaul-loop):
// TPR-E9 — the rules compress to THREE LINES in her terms (what
// entries are for, what hers do, when the season turns). The full
// mechanics (earn rates per tier, gifting, charity doubling, the
// season reset as system text) move one tap deeper behind the
// named door "How entries work" — documentation behind the door,
// never the page's content (Gate 3's composition rule, Gate 5's
// system-documentation failure form).
// TPR-E10 — the page LEADS with her story: her last workout and
// what it built, told in a sentence, standing over the ledger.
// "Start today's workout" stands in the head band, above the
// story — not under the rules at the page's foot.
// TPR-E11 — her progress read back as TEACHING: one line per
// month in her record naming what her work is building, from
// seedProgressLines (sourced from her ledger and her lifts' own
// target words — never invented). This is the page's teaching
// payload under Gate 3.
// TPR-E12 — two designed photo slots (Gate 2): a class photo band
// (labelled placeholder, shot list item 1 — Gavin coaching at
// Bayfront Park, wide; no existing brand photo honestly shows
// that shot, so nothing seats) and the coach-note band's photo
// slot, FILLED with brandphoto11.jpg (his standing headshot,
// shot list item 2's interim seat, captioned as interim, as the
// other pages seated it). The coach-note band closes the page
// and carries his line on her month in his recorded voice —
// "I am proud of the work you are putting in," his greeting line
// on /overhaul/today, verbatim. One coach's line per month is
// his standing input beyond that recorded line; it is named as
// waiting on Gavin in the set record, never invented here.
// TPR-E13 — the giveaway door states its promise honestly in
// BOTH states, from config data (entries.giveaway): open — what
// she can win, named in the config, and the tap that joins it;
// closed — when the next opens. No giveaway is open today and
// no next date stands in any record (prize and nextOpens both
// null), so the closed state says so plainly and names the
// missing date as an input in the set record — the old
// promise-of-a-future-door line ("When a giveaway opens, you
// will join it from this page") is gone.

export default function OverhaulEntries() {
  const { rates, freeWeeklyCap, premiumPerks, currentSeason, giveaway } =
    overhaulConfig.entries;
  const { totals } = seedMember;
  const fmt = (n: number) => n.toLocaleString("en-US");
  const last = seedLedger[seedLedger.length - 1];
  // The ledger's lines with their running balances, computed once —
  // the phone blocks and the desktop table below read the same rows.
  let running = 0;
  const ledgerRows = seedLedger.map((line) => {
    running += line.entries;
    return { ...line, balance: running };
  });

  return (
    <Shell>
      <Head>
        <title>Your Entries — FL Best Trainer (Preview)</title>
      </Head>

      <Band tone="bone">
        <h1 className={typeClass.l1}>Your entries</h1>
        {/* TPR-E1: a person meets her at the head of her own ledger —
            her name, and a short word from Gavin in his voice. */}
        <p className={`${typeClass.l3} mt-2`}>
          Hello, {seedMember.firstName} — Gavin here. This page is the
          record of your work. I keep it counted, so you do not have
          to.
        </p>
        {/* TPR-E10: the page leads with her story — her last workout
            and what it built, told in a sentence, from her own
            ledger's last line. */}
        <p className={`${typeClass.l2} mt-4`}>
          Your last workout, on {last.when}, counted {fmt(last.pounds)}{" "}
          pounds and added {last.entries} entries. It is building
          strength in your back and your legs.
        </p>
        {/* TPR-E10: the workout door stands above the story, in the
            head band — not under the rules at the page's foot. The
            same door, under the same name, /today carries. */}
        <p className="mt-4">
          <a
            href="/overhaul/workout"
            className="inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)]"
          >
            Start today's workout
          </a>
        </p>
        {/* Captions on Bone are Ink-Black, never Stone (Colour Usage Standard). */}
        <p className="mt-4 text-[length:var(--fl-type-l4)] leading-relaxed text-[color:var(--fl-color-ink-black)]">
          Preview: a sample member with sample numbers, to prove the page.
        </p>
      </Band>

      <Band tone="white">
        {/* TPR-E9: the rules, compressed to three lines in her
            terms — what entries are for, what hers do, when the
            season turns. The full mechanics stand behind the
            "How entries work" door at the foot of this band. */}
        <Card on="white" title="What your entries do" titleLevel={2} titleSize="l2">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              Entries are how you join giveaways. Each workout you
              finish earns them.
            </li>
            <li>
              Yours are counted here, in your balance, ready for the
              next giveaway.
            </li>
            <li>
              When the {currentSeason.name} season turns on{" "}
              {currentSeason.ends}, free and member entries start
              fresh. Premium entries stay.
            </li>
          </ul>
        </Card>

        {/* TPR-E11: her progress read back as teaching — one line
            per month in her record, naming what her work is
            building, sourced from her own record (seed). */}
        <div className="mt-6">
          <Card on="white" title="What your work is building" titleLevel={2} titleSize="l2">
            {seedProgressLines.map((line) => (
              <p key={line.month} className="mt-2 first:mt-0">
                {line.line}
              </p>
            ))}
          </Card>
        </div>

        {/* TPR-E12: one class photo band in the composition — shot
            list item 1, a labelled placeholder naming the shot.
            No existing brand photo honestly shows Gavin coaching
            at the park, wide, so nothing seats. Class clients are
            never photographed (standing rule): the shot names
            Gavin and the place, clients out of frame. */}
        <div className="mt-6 max-w-xl">
          <PhotoFrame
            awaiting="Gavin coaching at Bayfront Park, wide"
            caption="Shot list item 1 — Gavin in frame at the park, the class setting in view, clients out of frame. No photo like it exists yet, so the slot stands ready for it."
          />
        </div>

        {/* Her record: the balance and the ledger, in the shell's
            card language, its title a step below the page's. */}
        <div className="mt-6">
          <Card on="white" title="Your entries so far" titleLevel={2} titleSize="l2">
            <p>
              <strong>{seedEntriesBalance} entries in your balance</strong>{" "}
              — {seedMember.planLabel} plan.
            </p>
            {/* TPR-E6: on desktop the card composes across its measure
                from its own material — the ledger one side, her counted
                total the other. On the phone it stacks in reading
                order: balance, lines, total. */}
            <div className="mt-3 grid gap-6 md:grid-cols-[3fr_2fr]">
              {/* TPR-E8: at phone size the ledger's lines stand as
                  stacked blocks — each finished workout its own block
                  (date + what, then its pounds counted · entries ·
                  balance in one reading line), all five values inside
                  her screen, no sideways scroll. The desktop table
                  stands exactly as composed. */}
              <ul className="md:hidden">
                {ledgerRows.map((line, i) => (
                  <li
                    key={i}
                    className="border-b border-[color:var(--fl-color-line)] py-2"
                  >
                    <span className="block">
                      {line.when} — {line.label}
                    </span>
                    <span className="block">
                      {fmt(line.pounds)} pounds counted · +{line.entries}{" "}
                      entries · balance {line.balance}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[color:var(--fl-color-line)]">
                      <th className="py-2 pr-4">When</th>
                      <th className="py-2 pr-4">What</th>
                      <th className="py-2 pr-4">Pounds counted</th>
                      <th className="py-2 pr-4">Entries</th>
                      <th className="py-2">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledgerRows.map((line, i) => (
                      <tr
                        key={i}
                        className="border-b border-[color:var(--fl-color-line)]"
                      >
                        <td className="py-2 pr-4">{line.when}</td>
                        <td className="py-2 pr-4">{line.label}</td>
                        <td className="py-2 pr-4">{fmt(line.pounds)}</td>
                        <td className="py-2 pr-4">+{line.entries}</td>
                        <td className="py-2">{line.balance}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                {/* TPR-E2: her counted total stands beside the lines,
                    from the same counted source /today's story reads. */}
                <p>
                  You have lifted {fmt(totals.pounds)} pounds in all, over{" "}
                  {fmt(totals.books)} finished workouts. Every pound is
                  counted from a finished workout, one line at a time.
                </p>
                <p className="mt-3 text-[length:var(--fl-type-l4)] leading-relaxed text-[color:var(--fl-color-ink-black)]">
                  Sample lines for the preview. When this goes live, this
                  list is your real log.
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* TPR-E13: the giveaway door, honest in both states, read
            from config data (entries.giveaway). Open: the prize is
            named and the join tap stands here. Closed: when the
            next opens — and when no date stands in the records,
            the card says so and never invents one. */}
        <div className="mt-6">
          <Card on="white" title="Giveaways" titleLevel={2} titleSize="l2">
            {giveaway.open && giveaway.prize ? (
              <>
                <p>
                  A giveaway is open. You can win {giveaway.prize}.
                  Joining is free for everyone.
                </p>
                {canEnterGiveaway(seedMember.plan, seedEntriesBalance) ? (
                  <p className="mt-3">
                    <a
                      href="/overhaul/entries"
                      className="inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)]"
                    >
                      Join the giveaway
                    </a>
                  </p>
                ) : null}
              </>
            ) : (
              <>
                <p>
                  <strong>No giveaway is open today.</strong>
                </p>
                <p className="mt-2">
                  {giveaway.nextOpens
                    ? `The next one opens on ${giveaway.nextOpens}. When it opens, this page will name what you can win, and the tap to join it will stand here.`
                    : "The next one's date is not set yet, so this page will not guess it. When a date is set, it will stand here — and when the giveaway opens, this page will name what you can win, and the tap to join it will stand here."}
                </p>
                <p className="mt-2">
                  Joining is free for everyone, always. It costs no
                  entries and no money.
                </p>
              </>
            )}
          </Card>
        </div>

        {/* TPR-E9: the full mechanics, one tap deeper behind their
            named door — documentation behind the door, never the
            page's content. */}
        <details className="mt-6 max-w-xl">
          {/* The disclosure's label is Ink-Black, not Door: the
              summary is a text disclosure, and Door is reserved for
              the tappable doors proper (today/home precedent). */}
          <summary className="inline-flex min-h-[44px] cursor-pointer items-center font-bold text-[color:var(--fl-color-ink-black)]">
            How entries work
          </summary>
          <div className={`${typeClass.l3} mt-2`}>
            <p>
              <strong>How entries are earned</strong>
            </p>
            <ul className="mt-2 list-disc space-y-2 pl-6">
              <li>
                Free — {rates.free} entry per finished workout, up to{" "}
                {freeWeeklyCap} a week
              </li>
              <li>Member — {rates.member} entries per finished workout</li>
              <li>Premium — {rates.premium} entries per finished workout</li>
              <li>
                Show Your Work is the group whose members share each
                finished workout with the group. They earn at the
                premium rate — {rates.premium} entries per finished
                workout.
              </li>
            </ul>

            <p className="mt-5">
              <strong>Seasons, gifts, and giveaways</strong>
            </p>
            <ul className="mt-2 list-disc space-y-2 pl-6">
              {/* TPR-E4: the season named, with its end, from config —
                  and the reset stated once, with the date. */}
              {entryExpiry(seedMember.plan) === "season-end" ? (
                <li>
                  This is the {currentSeason.name} season. It ends on{" "}
                  {currentSeason.ends}. When a season ends, free and
                  member entries start fresh — yours too, on your{" "}
                  {seedMember.planLabel} plan. Premium entries do not
                  start fresh. They stay.
                </li>
              ) : (
                <li>
                  This is the {currentSeason.name} season. It ends on{" "}
                  {currentSeason.ends}. When a season ends, free and
                  member entries start fresh. Your premium entries do
                  not — they stay, always.
                </li>
              )}
              {premiumPerks.canGift ? (
                <li>
                  Premium members can give entries to a friend. Giving
                  is not on this page yet — this page keeps the count.
                </li>
              ) : null}
              {premiumPerks.charityWindowWorkoutMultiplier > 1 ? (
                <li>
                  In a charity month, premium workouts count{" "}
                  {premiumPerks.charityWindowWorkoutMultiplier === 2
                    ? "double"
                    : `${premiumPerks.charityWindowWorkoutMultiplier} times over`}
                  .
                </li>
              ) : null}
              {canEnterGiveaway(seedMember.plan, seedEntriesBalance) ? (
                <li>
                  Joining a giveaway is free for everyone.
                </li>
              ) : null}
            </ul>
          </div>
        </details>
      </Band>

      <Band tone="bone">
        {/* TPR-E12: the coach-note band closes the page — his face
            (the photo slot FILLED by brandphoto11.jpg, shot list
            item 2's interim seat, captioned as interim) and his
            line on her month, in his recorded voice: the greeting
            line he gives her on /overhaul/today, verbatim. A fresh
            line each month is his standing input, named in the
            set record as waiting on Gavin — never invented here. */}
        <h2 className={typeClass.l1}>A note from Gavin</h2>
        <div className="md:grid md:grid-cols-2 md:gap-x-10">
          <div>
            <p className={`${typeClass.l3} mt-3`}>
              On your month, {seedMember.firstName}:
            </p>
            <p className={`${typeClass.l2} mt-2`}>
              “I am proud of the work you are putting in.”
            </p>
          </div>
          <div className="mt-6 md:mt-3">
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
    </Shell>
  );
}
