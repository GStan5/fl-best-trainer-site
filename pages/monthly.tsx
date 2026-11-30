import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import Layout from "../components/shared/Layout";
import SEO from "@/components/shared/SEO";
import PlanBadges from "@/components/shared/PlanBadges";
import { FaCheckCircle, FaCreditCard, FaStar } from "react-icons/fa";
import {
  FOCUS_PROGRAMS,
  FOUNDING_TIER,
  MEMBERSHIP_TIERS,
  PROPOSED_CYCLE_DELIVERY,
  earnerEffectiveCents,
  foundingEarnerVsGrowYoungCents,
  foundingListVsGrowYoungCents,
  type FocusProgramDef,
} from "@/lib/membershipTiers";

// Independent for Life — 4-Week Membership tiers page (G23 / B8).
// The page returns with the tiers: /monthly was removed from the live
// site 2026-11-28 (commit a091eeb) and comes back here.
//
// PROPOSED, NOT DECIDED: the per-cycle delivery definition on this page
// (PROPOSED_CYCLE_DELIVERY) is Alex's proposed definition for G23 —
// built to recommendation on Gavin's order to build all of Alex's
// proposed upgrades (2026-11-30). Gavin has not decided it. The page
// flags it PROPOSED in plain words; the definition itself stays open
// for Gavin. Prices, retesting every 3 cycles, the tenure earn, and
// the tier inclusions are DECIDED.
//
// The focus section takes its program defs as INPUT (props/data) —
// it does NOT import lib/tracking-programs.ts (built by another
// specialist on another branch). FOCUS_PROGRAMS is test data in the
// shape the real defs will arrive in.
//
// Membership guarantee: NONE on this page. The membership guarantee
// shape is OWED (plan §2.10) — an ongoing subscription with no finish
// — so the page carries no guarantee copy and no guarantee badge.
// Do not invent one.
//
// Subscribe buttons POST { product } to /api/stripe/checkout-online
// (subscription mode; refuses non-test keys unless
// MONTHLY_SALES_LIVE=true — same guard as the old /monthly page).
// The top tier ($196) and founding ($92) products are new in this
// build; core ($97) reuses the existing monthly-97 product.

type CheckoutProduct = "monthly-97" | "monthly-196" | "monthly-92";

interface MonthlyPageProps {
  focusPrograms?: FocusProgramDef[];
}

function dollars(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export default function MonthlyPage({ focusPrograms = FOCUS_PROGRAMS }: MonthlyPageProps) {
  const router = useRouter();
  const [banner, setBanner] = useState<"success" | "cancelled" | null>(null);
  const [buying, setBuying] = useState<CheckoutProduct | null>(null);
  const [buyError, setBuyError] = useState("");

  useEffect(() => {
    if (!router.isReady) return;
    if (router.query.checkout === "success") setBanner("success");
    else if (router.query.checkout === "cancelled") setBanner("cancelled");
  }, [router.isReady, router.query.checkout]);

  async function handleSubscribe(product: CheckoutProduct) {
    setBuying(product);
    setBuyError("");
    try {
      const res = await fetch("/api/stripe/checkout-online", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setBuyError(
          data.error === "monthly enrollment is not open yet" ||
            data.error === "online checkout not enabled"
            ? "Membership checkout isn't open yet. Start with the free 7-day guide and we'll let you know the moment this opens."
            : "Something went wrong starting checkout. Please try again in a moment."
        );
        setBuying(null);
        return;
      }
      window.location.href = data.url;
    } catch {
      setBuyError("Something went wrong starting checkout. Please try again in a moment.");
      setBuying(null);
    }
  }

  return (
    <Layout>
      <SEO
        title="4-Week Membership — $97, $196, or $92 founding | Independent for Life | FL Best Trainer"
        description="Stay strong after Starter: the program, the Steady Letter weekly, your numbers retested every 3 cycles, the community — and one new focus every cycle, tested at the start and retested at the end."
        keywords="4 week membership, strength training over 50, independent for life, FL Best Trainer"
        url="/monthly"
      />

      {banner === "success" && (
        <div className="bg-emerald-900/80 border-b border-emerald-500/40 text-center px-4 py-4 pt-24">
          <p className="text-emerald-100 text-lg">
            You're in — welcome to the membership. Your first cycle starts now.
          </p>
        </div>
      )}
      {banner === "cancelled" && (
        <div className="bg-white/5 border-b border-white/10 text-center px-4 py-4 pt-24">
          <p className="text-white/80 text-lg">
            No charge was made. Your spot is still here whenever you're ready.
          </p>
        </div>
      )}

      {/* Hero */}
      <section className="pt-28 pb-14 md:pt-36 md:pb-16 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-black via-black to-[#0A0A0A] z-0"></div>
        <div className="absolute inset-0 opacity-20 bg-grid-pattern z-0"></div>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="max-w-3xl mx-auto text-center">
            <h1 className="font-heading text-4xl md:text-5xl font-bold text-white mb-5 leading-tight">
              The 4-Week Membership: Keep Showing Up,{" "}
              <span className="text-royal">Keep Building</span>
            </h1>
            <p className="text-white/80 text-lg md:text-xl leading-relaxed mb-6">
              Billed every 4 weeks — 13 payments a year, not 12. Cancel in
              one tap, no maze. The training keeps going, and so do you.
            </p>
            <PlanBadges plan="membership" />
          </div>
        </div>
      </section>

      {/* What you get every cycle — PROPOSED definition (G23, not decided) */}
      <section className="py-12 bg-[#0A0A0A]">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto">
            <h2 className="font-heading text-2xl md:text-3xl font-bold text-white mb-5">
              What you get every cycle
            </h2>
            <p className="text-amber-300/90 text-base md:text-lg leading-relaxed mb-6">
              Proposed — this definition is not decided yet. Every cycle the
              member gets:
            </p>
            <ul className="space-y-4 mb-12">
              {PROPOSED_CYCLE_DELIVERY.items.map((item) => (
                <li
                  key={item}
                  className="flex items-start text-white/90 text-base md:text-lg"
                >
                  <FaCheckCircle className="text-royal mr-3 mt-1 flex-shrink-0 text-xl" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            {/* One new focus every cycle */}
            <h2 className="font-heading text-2xl md:text-3xl font-bold text-white mb-5">
              One new focus every cycle
            </h2>
            <p className="text-white/80 text-lg leading-relaxed mb-8">
              Each cycle picks one thing to get better at. You test it at the
              start of the cycle, follow the focus, and retest at the end —
              so every cycle you see you got better at something.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-12">
              {focusPrograms.map((f) => (
                <div
                  key={f.slug}
                  className="bg-white/[0.04] border border-white/10 rounded-2xl p-6"
                >
                  <h3 className="font-heading text-xl font-bold text-white mb-2">
                    {f.name}
                  </h3>
                  <p className="text-royal text-base font-semibold mb-2">
                    Test: {f.test} ({f.unit})
                  </p>
                  <p className="text-white/75 text-base leading-relaxed">
                    {f.protocol}
                  </p>
                </div>
              ))}
            </div>

            {/* The three tiers */}
            <h2 className="font-heading text-2xl md:text-3xl font-bold text-white mb-8 text-center">
              Pick your tier
            </h2>
            <div className="space-y-8 mb-12">
              {MEMBERSHIP_TIERS.map((tier) => (
                <div
                  key={tier.key}
                  className={`rounded-2xl border p-6 sm:p-8 shadow-xl shadow-black/40 ${
                    tier.recommended
                      ? "bg-royal/10 border-royal/40"
                      : "bg-white/[0.04] border-white/10"
                  }`}
                >
                  {tier.recommended && (
                    <p className="text-yellow-300 text-sm font-bold uppercase tracking-wide mb-2 flex items-center gap-2">
                      <FaStar /> Recommended
                    </p>
                  )}
                  <h3 className="font-heading text-2xl md:text-3xl font-bold text-white mb-2">
                    {tier.name}
                  </h3>
                  <p className="mb-4">
                    <span className="font-heading font-bold text-4xl text-white">
                      {tier.priceCentsPerCycle === 0
                        ? "$0"
                        : `${dollars(tier.priceCentsPerCycle)}`}
                    </span>
                    <span className="text-white/60 text-base ml-2">
                      per 4-week cycle
                    </span>
                  </p>
                  {tier.annualCents !== null && (
                    <p className="text-white/60 text-base mb-4">
                      Or {dollars(tier.annualCents)} a year (15% off a year of
                      cycles).
                    </p>
                  )}
                  <p className="text-white/80 text-lg leading-relaxed mb-5">
                    {tier.tagline}
                  </p>
                  <ul className="space-y-3 mb-5">
                    {tier.inclusions.map((inc) => (
                      <li
                        key={inc}
                        className="flex items-start text-white/90 text-base md:text-lg"
                      >
                        <FaCheckCircle className="text-royal mr-3 mt-1 flex-shrink-0 text-xl" />
                        <span>{inc}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-white/60 text-base leading-relaxed mb-7">
                    Not included: {tier.withholds.join("; ")}.
                  </p>
                  {tier.checkoutProduct === null ? (
                    <Link
                      href="/start"
                      className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px] w-full sm:w-auto"
                    >
                      Start Free
                    </Link>
                  ) : (
                    <button
                      onClick={() =>
                        handleSubscribe(tier.checkoutProduct as CheckoutProduct)
                      }
                      disabled={buying !== null}
                      className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark disabled:opacity-60 text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px] w-full sm:w-auto"
                    >
                      <FaCreditCard className="mr-3" />
                      {buying === tier.checkoutProduct
                        ? "Taking you to checkout…"
                        : `Join ${tier.name} — ${dollars(tier.priceCentsPerCycle)} per cycle`}
                    </button>
                  )}
                </div>
              ))}

              {/* Founding — the top tier at the founder price */}
              <div className="rounded-2xl border border-amber-400/50 bg-amber-400/5 p-6 sm:p-8 shadow-xl shadow-black/40">
                <p className="text-amber-300 text-sm font-bold uppercase tracking-wide mb-2 flex items-center gap-2">
                  <FaStar /> Founding — first 20 members
                </p>
                <h3 className="font-heading text-2xl md:text-3xl font-bold text-white mb-2">
                  {FOUNDING_TIER.name}
                </h3>
                <p className="mb-4">
                  <span className="font-heading font-bold text-4xl text-white">
                    {dollars(FOUNDING_TIER.priceCentsPerCycle)}
                  </span>
                  <span className="text-white/60 text-base ml-2">
                    per 4-week cycle, locked while you stay
                  </span>
                </p>
                <p className="text-white/60 text-base mb-4">
                  Or {dollars(FOUNDING_TIER.annualCents)} a year (15% off a
                  year of cycles).
                </p>
                <p className="text-white/80 text-lg leading-relaxed mb-3">
                  Everything in Never Miss a Block, at the founding price.{" "}
                  {FOUNDING_TIER.lockNote}
                </p>
                <p className="text-white/80 text-lg leading-relaxed mb-5">
                  {FOUNDING_TIER.clubNote}
                </p>
                <p className="text-white/75 text-base leading-relaxed mb-7">
                  For members who earn their free weeks, the founding price
                  works out to{" "}
                  {dollars(earnerEffectiveCents(FOUNDING_TIER.priceCentsPerCycle))}{" "}
                  a cycle — less than Grow Young Fitness Personal Training at{" "}
                  {dollars(8954)} a cycle. At list, the founding price is{" "}
                  {dollars(foundingListVsGrowYoungCents())} more than Grow
                  Young a cycle; the earner price is the one that beats it, by{" "}
                  {dollars(-foundingEarnerVsGrowYoungCents())} a cycle.
                </p>
                <button
                  onClick={() =>
                    handleSubscribe(FOUNDING_TIER.checkoutProduct as CheckoutProduct)
                  }
                  disabled={buying !== null}
                  className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark disabled:opacity-60 text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px] w-full sm:w-auto"
                >
                  <FaCreditCard className="mr-3" />
                  {buying === FOUNDING_TIER.checkoutProduct
                    ? "Taking you to checkout…"
                    : `Join at the founding price — ${dollars(FOUNDING_TIER.priceCentsPerCycle)} per cycle`}
                </button>
              </div>
            </div>

            {buyError && (
              <p className="text-amber-300 text-base mb-4 text-center" role="alert">
                {buyError}{" "}
                <a href="/start" className="underline text-royal-light">
                  Get the free guide
                </a>
              </p>
            )}

            {/* What the $97 buys — row 18, core fix (first half) */}
            <h2 className="font-heading text-2xl md:text-3xl font-bold text-white mb-5">
              What the $97 buys
            </h2>
            <p className="text-white/80 text-lg leading-relaxed mb-8">
              Keep Building at $97 a cycle is a fair price, not a deal — the
              deal in the membership is the tenure bonuses, not a stacked
              discount. What the $97 buys: retesting every 3 cycles, the
              community, the Steady Letter, the equipment-adaptive plans, and
              the upgrade path to the top tier. The top tier at $196 adds the
              third track, the archive, a week early, the full tracker, and
              the tenure earn — and for members who earn it, 4 free weeks for
              every 12 complete weeks works out to $147 a cycle.
            </p>
            <p className="text-white/60 text-base leading-relaxed text-center">
              No 1-to-1 anywhere. No calls, no messages, no replies — the
              program, the letter, your numbers, and the community do the
              work.
            </p>
          </div>
        </div>
      </section>
    </Layout>
  );
}
