import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import Band from "../../components/overhaul/frames/Band";
import Card from "../../components/overhaul/frames/Card";
import { typeClass } from "../../lib/overhaul/tokens";
import { overhaulConfig } from "../../lib/overhaul/config";
import {
  seedEntriesBalance,
  seedLedger,
  seedMember,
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
// THE LOOK-OVER, pass set #1 Plan A — "Hers first, counted here"
// (2026-12-30; built on grim/overhaul-loop, PUSH HELD under the
// PERFECT-before-preview rule, spec Part 3b):
// TPR-E1 — a person stands at the head of her ledger: her name and a
// short word from Gavin, words only, under the standing sample
// disclosure. The photograph is Gavin's gated step — unrendered, no
// slot. The real identity behind the sample stays FENCED to the
// member-data build (TPR-T8's fence family).
// TPR-E3 — her balance and her ledger rise directly under the head;
// the rules move below as "How it works" — the explanation of her
// count, not its preamble.
// TPR-E2 — the ledger carries the counted lines /today's citation
// names (TPR-T9's destination leg, answered here, not by re-wording
// /today): each finished workout's line shows the pounds that
// workout counted, and her counted total stands beside the lines,
// read from the same counted source the story block reads
// (seedMember.totals). The real per-workout lines ride the
// member-data build, named here as the plan's fenced leg.
// TPR-E4 — the season is named, with its end, from config data
// (entries.currentSeason), and the reset is stated once, with the
// date — a rule she can act on.
// TPR-E5 — the page closes with a real door onward, to the workout
// that earns the next entries (the same door, under the same name,
// /today carries). The giveaway and gift lines carry their honest
// not-yet wording; their doors stay FENCED to their live routes
// (L-17) — unbuilt, unpromised.
// TPR-E6 — a real heading ladder (the page's h1 at l1, the section
// cards' h2s at l2, via the Card frame's titleSize) and the shell's
// card language; the ledger card composes across the desktop
// measure from its own material — the table one side, her counted
// total the other.
// TPR-E7 — insider terms explained in her words ("Show Your Work"
// named and explained in one line), and free said once, in the
// plain word — the cost-framed third telling ("It costs 0 entries
// and no money") is gone.
//
// THE LOOK-OVER, pass set #2 Plan A — "Fit the ledger to her hand"
// (2026-12-31; built on grim/overhaul-loop, PUSH HELD under the
// same rule):
// TPR-E8 — at phone size the ledger's lines leave the five-column
// table — whose Balance column stood past the table's scroll edge
// at 390x844, the column added for TPR-E2 having pushed it out of
// her screen — and stand as stacked blocks: each finished workout
// its own block (date + what, then its pounds counted · entries ·
// balance in one reading line), so all five values stand inside
// her screen with no sideways scroll. The desktop table stands
// exactly as composed. Schoger's dissent (a ledger is a table;
// the reflow dissolves the form) is carried in the plan's own
// terms: the table's form stands whole at desktop, and the phone
// blocks keep the ledger's order and its words. The photograph
// (TPR-E1's gated step), the real identity and the full 18-line
// log (the member-data build), and the giveaway/gift doors (L-17)
// stay FENCED, as filed.

export default function OverhaulEntries() {
  const { rates, freeWeeklyCap, premiumPerks, currentSeason } =
    overhaulConfig.entries;
  const { totals } = seedMember;
  const fmt = (n: number) => n.toLocaleString("en-US");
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
            her name, and a short word from Gavin in his voice. Words
            only; the photograph is Gavin's gated step. */}
        <p className={`${typeClass.l3} mt-2`}>
          Hello, {seedMember.firstName} — Gavin here. This page is the
          record of your work. I keep it counted, so you do not have
          to.
        </p>
        <p className={`${typeClass.l3} mt-2`}>
          Entries are how you join giveaways. Each workout you finish
          earns them.
        </p>
        {/* Captions on Bone are Ink-Black, never Stone (Colour Usage Standard). */}
        <p className="mt-2 text-[length:var(--fl-type-l4)] leading-relaxed text-[color:var(--fl-color-ink-black)]">
          Preview: a sample member with sample numbers, to prove the page.
        </p>
      </Band>

      <Band tone="white">
        {/* TPR-E3 + TPR-E6: her record leads the page, in the shell's
            card language, its title a step below the page's. */}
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
            {/* TPR-E8: at phone size the ledger's lines leave the
                five-column table and stand as stacked blocks — each
                finished workout its own block (date + what, then its
                pounds counted · entries · balance in one reading
                line), all five values inside her screen, no sideways
                scroll. The desktop table below stands exactly as
                composed; the blocks keep the ledger's order and its
                words. */}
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
                  from the same counted source /today's story reads —
                  the page the citation names is the page that proves
                  it. */}
              <p>
                You have lifted {fmt(totals.pounds)} pounds in all, over{" "}
                {fmt(totals.books)} finished workouts. Every pound is
                counted from a finished workout, one line at a time.
              </p>
              {/* Captions on Bone are Ink-Black, never Stone (Colour
                  Usage Standard) — the head band's disclosure takes
                  the same form. */}
              <p className="mt-3 text-[length:var(--fl-type-l4)] leading-relaxed text-[color:var(--fl-color-ink-black)]">
                Sample lines for the preview. When this goes live, this
                list is your real log.
              </p>
            </div>
          </div>
        </Card>

        {/* TPR-E3: the rules stand below her record, as its
            explanation — one card, "How it works". */}
        <div className="mt-6">
          <Card on="white" title="How it works" titleLevel={2} titleSize="l2">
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
                  Joining a giveaway is free for everyone. When a
                  giveaway opens, you will join it from this page.
                </li>
              ) : null}
            </ul>
          </Card>
        </div>

        {/* TPR-E5: the page closes with the one action it can
            honestly offer — the workout that earns the next entries.
            The same door, under the same name, /today carries. */}
        <div className="mt-6">
          <p className={typeClass.l3}>
            Your next entries come from your next workout.
          </p>
          <a
            href="/overhaul/workout"
            className="mt-3 inline-flex min-h-[56px] items-center rounded-[var(--fl-radius-sm)] bg-[var(--fl-color-ink-black)] px-5 font-bold text-[color:var(--fl-color-white)]"
          >
            Start today's workout
          </a>
        </div>
      </Band>
    </Shell>
  );
}
