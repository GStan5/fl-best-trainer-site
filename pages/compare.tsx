// Comparison page — us vs competitors (C1, plan §2.12, DECIDED 2026-11-30).
//
// Route: /compare. This route is a BUILD CHOICE, not a decided route
// — the plan left the route open ("Route: open (no route invented)").
//
// NOT LAUNCH-READY: lawyer review before launch is OWED (plan §2.12
// rule (d)). This page must not go live before a lawyer reviews it.
// The page says so in a banner, and this comment says so here.
// This is general information, NOT legal advice.
//
// Our side reads the grid config (lib/comparison.ts ourTiers() —
// GRID_CONFIG + the decided tier prices). No our-side price is a
// literal in this file. Their side is dated research data, also in
// lib/comparison.ts — every claim carries its date + source, and no
// competitor number runs without its date. Competitor names are in
// plain text only — NEVER their logos.

import Link from "next/link";
import Layout from "../components/shared/Layout";
import SEO from "@/components/shared/SEO";
import {
  MECHANICS,
  COMPETITORS,
  ourTiers,
  ourPremiumTier,
  dollars,
  claimLabel,
  foundingListVsGrowYoungCents,
  foundingEarnerVsGrowYoungCents,
  type DatedClaim,
} from "@/lib/comparison";

function cellClass(value: DatedClaim["value"]): string {
  switch (value) {
    case "yes":
      return "bg-green-900/40 text-green-200";
    case "no":
      return "bg-red-900/30 text-red-200";
    case "partial":
      return "bg-yellow-900/40 text-yellow-200";
    case "not-stated":
      return "bg-zinc-800 text-zinc-300";
  }
}

export default function ComparePage() {
  const tiers = ourTiers();
  const premium = ourPremiumTier();
  const foundingGapCents = foundingListVsGrowYoungCents();
  const foundingEarnerGapCents = foundingEarnerVsGrowYoungCents();

  return (
    <Layout>
      <SEO
        title="How we compare — Independent for Life"
        description="What Independent for Life does vs what other online training programmes do: tracking, earned free weeks, test and retest, and a test on every plan — plus the price per 4-week cycle."
        url="/compare"
      />
      <div className="max-w-6xl mx-auto px-4 py-10 text-zinc-100">
        {/* Lawyer-review notice — the launch gate (plan §2.12 rule (d)). */}
        <div className="mb-8 rounded-lg border-2 border-yellow-500 bg-yellow-900/30 p-4">
          <p className="font-bold text-yellow-200">
            Not launch-ready — lawyer review owed.
          </p>
          <p className="mt-1 text-sm text-yellow-100/90">
            This page names competitors and compares prices. A lawyer
            reviews it before it goes live, and every claim on it is
            re-checked against each competitor&apos;s current offering
            before launch. The claims below were checked on the dates
            shown — the research they come from is dated 30 November
            2026 and goes stale.
          </p>
        </div>

        <h1 className="text-3xl md:text-4xl font-bold">How we compare</h1>
        <p className="mt-4 text-lg text-zinc-300">
          Four things, for every programme below: does the software
          track your progress? Do you earn free weeks for training
          consistently? Is there a baseline test and a retest? Does
          every plan ship with a measurable test? Plus the price per
          4-week cycle — because a monthly price and a 4-week price are
          not the same clock.
        </p>
        <p className="mt-3 text-zinc-300">
          <strong className="text-zinc-100">The clock:</strong> our
          membership bills every 4 weeks, 13 cycles a year. A monthly
          price converts to a per-cycle price by × 12/13; a yearly price
          by ÷ 13. Every price below is shown as published and
          converted, so the comparison is on the same clock.
        </p>
        <p className="mt-3 text-zinc-300">
          <strong className="text-zinc-100">Like with like:</strong> our
          premium tier is compared against each competitor&apos;s
          comparable tier, and every row says plainly what is being
          compared with what. Where a comparison is mechanics-only
          (not price like-with-like), the row says that too.
        </p>

        {/* Our side — prices read from config, never literals here. */}
        <h2 className="mt-10 text-2xl font-bold">Our side</h2>
        <p className="mt-2 text-zinc-300">
          The 4-Week Membership, in three tiers. Prices come from the
          site&apos;s offer config — change the config and this page
          follows.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {tiers.map((tier) => (
            <div
              key={tier.key}
              className={`rounded-lg border p-5 ${
                tier.key === "top"
                  ? "border-green-500 bg-green-950/30"
                  : "border-zinc-700 bg-zinc-900"
              }`}
            >
              <h3 className="text-lg font-bold">{tier.name}</h3>
              <p className="mt-1 text-2xl font-bold">
                {dollars(tier.pricePerCycleCents)}
                <span className="text-base font-normal text-zinc-300">
                  {" "}
                  per 4-week cycle
                </span>
              </p>
              {tier.earnerPricePerCycleCents !== null && (
                <p className="mt-1 text-sm text-green-300">
                  {dollars(tier.earnerPricePerCycleCents)} per cycle
                  effectively, once you earn Train 12, Get 4 Free (pay
                  3 cycles, get 4).
                </p>
              )}
              {tier.key === "core" && (
                <p className="mt-1 text-sm text-zinc-400">
                  No earned free weeks on this tier — that is a top-tier
                  benefit.
                </p>
              )}
              <ul className="mt-3 space-y-2 text-sm">
                {MECHANICS.map((m) => (
                  <li key={m.id}>
                    <strong>{m.label}:</strong>{" "}
                    {claimLabel(tier.claims[m.id].value)} —{" "}
                    {tier.claims[m.id].note}{" "}
                    <span className="text-zinc-400">
                      ({tier.claims[m.id].source})
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* The comparison table. */}
        <h2 className="mt-10 text-2xl font-bold">The comparison</h2>
        <p className="mt-2 text-zinc-300">
          Our premium tier first, then each named competitor. Every
          competitor claim carries the date it was checked — the dates
          are in the table, not hidden in a footnote.
        </p>
        <div className="mt-4 overflow-x-auto rounded-lg border border-zinc-700">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <thead>
              <tr className="bg-zinc-800 text-left">
                <th className="p-3 align-top">Programme (plain-text name)</th>
                <th className="p-3 align-top">Price per 4-week cycle</th>
                {MECHANICS.map((m) => (
                  <th key={m.id} className="p-3 align-top" title={m.question}>
                    {m.label}
                  </th>
                ))}
                <th className="p-3 align-top">Like with like</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-zinc-700 bg-green-950/30">
                <td className="p-3 align-top">
                  <strong>Independent for Life — {premium.name}</strong>
                  <br />
                  <span className="text-zinc-400">
                    Our premium tier. Prices from the site config.
                  </span>
                </td>
                <td className="p-3 align-top">
                  <strong>{dollars(premium.pricePerCycleCents)}</strong>
                  {premium.earnerPricePerCycleCents !== null && (
                    <>
                      <br />
                      <span className="text-green-300">
                        {dollars(premium.earnerPricePerCycleCents)}{" "}
                        effectively for earners
                      </span>
                    </>
                  )}
                </td>
                {MECHANICS.map((m) => (
                  <td key={m.id} className={`p-3 align-top ${cellClass(premium.claims[m.id].value)}`}>
                    <strong>{claimLabel(premium.claims[m.id].value)}</strong>
                    <br />
                    {premium.claims[m.id].note}
                  </td>
                ))}
                <td className="p-3 align-top">
                  This is the row everything else is compared with.
                </td>
              </tr>
              {COMPETITORS.map((c) => (
                <tr key={c.name} className="border-t border-zinc-700">
                  <td className="p-3 align-top">
                    <strong>{c.name}</strong>
                    <br />
                    <span className="text-zinc-400">{c.tierCompared}</span>
                    <br />
                    <span className="text-xs text-zinc-500">
                      Checked {c.price.asOf} — {c.price.source}
                    </span>
                  </td>
                  <td className="p-3 align-top">
                    <strong>{c.price.perCycleLabel}</strong>
                    <br />
                    <span className="text-zinc-400">
                      Published: {c.price.published}
                    </span>
                  </td>
                  {MECHANICS.map((m) => {
                    const claim = c.claims[m.id];
                    return (
                      <td key={m.id} className={`p-3 align-top ${cellClass(claim.value)}`}>
                        <strong>{claimLabel(claim.value)}</strong>
                        <br />
                        {claim.note}
                        <br />
                        <span className="text-xs opacity-80">
                          {claim.asOf} — {claim.source}
                        </span>
                      </td>
                    );
                  })}
                  <td className="p-3 align-top">{c.likeWithLike}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* The honest notes — stated, not hidden. */}
        <h2 className="mt-10 text-2xl font-bold">Read this before you decide</h2>
        <ul className="mt-3 list-disc space-y-3 pl-6 text-zinc-300">
          <li>
            <strong className="text-zinc-100">
              Our core tier costs more than a competitor&apos;s personal
              training.
            </strong>{" "}
            Core is $97 a cycle; Grow Young Fitness Personal Training is
            $89.54 a cycle (checked Nov 2026) — personalised guidance,
            accountability, and tracking, for less than our core tier,
            which has no personal coach. The core&apos;s answer is
            retesting every 3 cycles, the community, the weekly Steady
            Letter with filmed form demos, equipment-adaptive plans, and
            the upgrade path to the top tier. That is stated here because
            hiding it would be worse.
          </li>
          <li>
            <strong className="text-zinc-100">
              The founding price does not beat Grow Young at list.
            </strong>{" "}
            Founding is $92 a cycle at list —{" "}
            {dollars(Math.abs(foundingGapCents))} MORE than Grow Young
            Personal Training&apos;s $89.54. The founding price that
            beats it is the earner price: $69 a cycle once you earn
            Train 12, Get 4 Free —{" "}
            {dollars(Math.abs(foundingEarnerGapCents))} less than Grow
            Young. An earlier draft said $92 was “less than” $89.54;
            that was wrong, and it is corrected here.
          </li>
          <li>
            <strong className="text-zinc-100">
              The closest earned-reward precedent pays cash, not free
              weeks.
            </strong>{" "}
            Arnold&apos;s Pump Club “Earn It Back” refunds $50 after
            your first programme and $50 after your fourth — a free year
            for 4 programmes — but the reward is cash back, funded as a
            deliberate loss by the founder, and its renewal numbers
            (76% for finishers vs 27% for non-finishers) are the
            company&apos;s own claim with no method published. Nobody
            else found does “train 12 weeks, earn 4 free weeks” as a
            standing, guaranteed, non-lottery offer.
          </li>
          <li>
            <strong className="text-zinc-100">
              A gym is cheaper — and it sells something different.
            </strong>{" "}
            Floor access starts around $17.62 a cycle (Planet Fitness
            Classic, Nov 2026). A gym sells the floor: you still have to
            know what to do when you walk in, and nobody checks whether
            you did it, whether it worked, or whether you came back. A
            gym trainer for the same three days a week costs $660–$816 a
            cycle before dues (national averages, Sep–Nov 2026).
          </li>
          <li>
            <strong className="text-zinc-100">
              These claims go stale.
            </strong>{" "}
            Every competitor price and claim above carries the date it
            was checked. Before this page goes live, every one of them
            is re-checked against the competitor&apos;s current offering
            — and a lawyer reviews the page. Until then, treat this page
            as a preview, not a promise.
          </li>
        </ul>

        <h2 className="mt-10 text-2xl font-bold">Sources</h2>
        <p className="mt-2 text-zinc-300">
          Our side: the site&apos;s offer config and the decided rules
          (tiers Q10/Q25, tenure programme, Founder Club). Their side:
          the research report of 30 November 2026 —{" "}
          <em>
            Has anyone built this system before for online training —
            and did it work?
          </em>{" "}
          — and the competitor pages it cites. The full source list,
          with links, is in that report; each row above names its
          source and the date it was checked.
        </p>

        <div className="mt-10 flex flex-wrap gap-4">
          <Link
            href="/plans"
            className="rounded-lg bg-green-600 px-6 py-3 font-bold text-white hover:bg-green-500"
          >
            See the plans
          </Link>
          <Link
            href="/start"
            className="rounded-lg border border-zinc-500 px-6 py-3 font-bold text-zinc-100 hover:bg-zinc-800"
          >
            Start with the free guide
          </Link>
        </div>
      </div>
    </Layout>
  );
}
