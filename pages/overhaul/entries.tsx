import Head from "next/head";
import Shell from "../../components/overhaul/Shell";
import Band from "../../components/overhaul/frames/Band";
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
  giveawayEntryCost,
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

export default function OverhaulEntries() {
  const { rates, freeWeeklyCap, premiumPerks } = overhaulConfig.entries;
  let running = 0;

  return (
    <Shell>
      <Head>
        <title>Your Entries — FL Best Trainer (Preview)</title>
      </Head>

      <Band tone="bone">
        <h1 className={typeClass.l1}>Your entries</h1>
        <p className={`${typeClass.l3} mt-2`}>
          One entry system. Each workout you finish earns entries. Joining
          a giveaway is free for all.
        </p>
        {/* Captions on Bone are Ink-Black, never Stone (Colour Usage Standard). */}
        <p className="mt-2 text-[length:var(--fl-type-l4)] leading-relaxed text-[color:var(--fl-color-ink-black)]">
          Preview: a sample member with sample numbers, to prove the page.
        </p>
      </Band>

      <Band tone="white">
        <p className={typeClass.l3}>
          <strong>{seedEntriesBalance} entries in your balance</strong> —{" "}
          {seedMember.planLabel} plan.
        </p>

        <h2 className={`${typeClass.l1} mt-8`}>How entries are earned</h2>
        <ul className={`${typeClass.l3} mt-3 list-disc space-y-2 pl-6`}>
          <li>
            Free — {rates.free} entry per finished workout, up to{" "}
            {freeWeeklyCap} a week
          </li>
          <li>Member — {rates.member} entries per finished workout</li>
          <li>Premium — {rates.premium} entries per finished workout</li>
          <li>
            Show Your Work earners — {rates.premium} entries per finished
            workout, the premium rate
          </li>
        </ul>

        <h2 className={`${typeClass.l1} mt-8`}>Seasons, gifts, and giveaways</h2>
        <ul className={`${typeClass.l3} mt-3 list-disc space-y-2 pl-6`}>
          <li>
            Free and member entries start fresh each season. Premium
            entries do not. They stay.
          </li>
          {entryExpiry(seedMember.plan) === "season-end" ? (
            <li>Your plan: your entries start fresh each season.</li>
          ) : (
            <li>Your plan: your entries never end.</li>
          )}
          {premiumPerks.canGift ? (
            <li>Premium members can give entries to a friend.</li>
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
              Joining a giveaway is free for all. It costs{" "}
              {giveawayEntryCost()} entries and no money.
            </li>
          ) : null}
        </ul>

        <h2 className={`${typeClass.l1} mt-8`}>Your entries so far</h2>
        <div className="mt-3 overflow-x-auto">
          <table className={`${typeClass.l3} w-full border-collapse text-left`}>
            <thead>
              <tr className="border-b border-[color:var(--fl-color-line)]">
                <th className="py-2 pr-4">When</th>
                <th className="py-2 pr-4">What</th>
                <th className="py-2 pr-4">Entries</th>
                <th className="py-2">Balance</th>
              </tr>
            </thead>
            <tbody>
              {seedLedger.map((line, i) => {
                running += line.entries;
                return (
                  <tr
                    key={i}
                    className="border-b border-[color:var(--fl-color-line)]"
                  >
                    <td className="py-2 pr-4">{line.when}</td>
                    <td className="py-2 pr-4">{line.label}</td>
                    <td className="py-2 pr-4">+{line.entries}</td>
                    <td className="py-2">{running}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className={`${typeClass.l4} mt-3`}>
          Sample lines for the preview. When this goes live, this list is
          your real log. Each line is counted. No line is a guess.
        </p>
      </Band>
    </Shell>
  );
}
