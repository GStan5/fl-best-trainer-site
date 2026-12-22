import { useState } from "react";
import type { GetServerSideProps } from "next";
import Layout from "../../components/shared/Layout";
import SEO from "@/components/shared/SEO";
import { guideByNiche, type GuideEntry } from "../../lib/guides/registry";
import { GUIDES } from "../../lib/guides/registry";

// PLAN-006 S-NG3 — one dynamic route renders every built niche
// guide's landing page from its registry entry (§6.1), in the
// design system's landing pattern. Only guides whose content is
// built render a page (the first three, drafted in S-NG5); every
// other slug resolves to the general guide — never a bare 404
// (§17(c) not-found rule). Frozen elements — the not-right-for line,
// boundary wording, the disclaimer — sit outside every variation
// slot (§10.2) and render verbatim from the registry entry.
//
// The disclosure line below is /start's, verbatim (§6.1 element 8).
// §14.11 DISCLOSURE FINDING (recorded, for Gavin's tap — not a
// silent carry-over): /start's line covers delivery + during-week
// tips but does not name the end-of-week offer this system's ladder
// includes. The line is carried verbatim per §6.1 pending his tap.

const BUILT_GUIDES = ["guide-02", "guide-03", "guide-04"];

// The niche problem in plain words (§3.1's registry table — the
// defining thought's territory, never a DERIVED thought presented as
// the reader's own words, §13.2).
const PROBLEM_LINES: Record<string, string> = {
  "guide-02": "Balance — uneven ground, grass, gravel. Feeling less sure on your feet than you used to.",
  "guide-03": "Grip — holding and carrying everyday things. Jars, bags, anything you pick up all day.",
  "guide-04": "Getting up and down from a seat without grabbing for help.",
};

const DISCLAIMER =
  "This is exercise instruction, not medical advice. Check with your doctor before starting, especially if you have a condition, a joint replacement, or pain that is new or getting worse.";

type FormState = "idle" | "submitting" | "success" | "error";

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const slug = String(ctx.params?.slug ?? "");
  const guide = guideByNiche(slug);
  if (!guide || !BUILT_GUIDES.includes(guide.guide_id)) {
    return { redirect: { destination: "/start", permanent: false } };
  }
  return { props: { guide } };
};

export default function GuideLandingPage({ guide }: { guide: GuideEntry }) {
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [state, setState] = useState<FormState>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [fieldError, setFieldError] = useState("");

  const siblings = GUIDES.filter((g) => BUILT_GUIDES.includes(g.guide_id) && g.guide_id !== guide.guide_id);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (state === "submitting") return; // double-submit: the second tap does nothing (§6.2)
    setFieldError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFieldError("That email looks incomplete — check for a missing @");
      return;
    }
    if (firstName.trim() === "") {
      setFieldError("Your first name is missing — that is the only other thing we need.");
      return;
    }
    setState("submitting");
    try {
      const res = await fetch("/api/guide-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: firstName.trim(),
          email: email.trim(),
          source: guide.sourceValue ?? "guide",
          website: honeypot, // honeypot — a filled field is a bot (§6.2 abuse path)
          guide_id: guide.guide_id,
        }),
      });
      if (!res.ok) throw new Error("signup failed");
      setState("success");
    } catch {
      setState("error");
      setErrorMsg("That did not go through. Nothing was recorded — please try again.");
    }
  }

  return (
    <Layout>
      <SEO
        title={`${guide.public_title} — a free 7-day week | FL Best Trainer`}
        description={`A free 7-day ${guide.niche} week for adults 50+, from Independent for Life. A Day 1 baseline test, short daily sessions, and a practice re-check at the end of the week.`}
        url={`https://www.flbesttrainer.com/guides/${guide.niche}`}
      />
      <section className="bg-[#0d1b2e] text-white">
        <div className="max-w-3xl mx-auto px-5 py-14">
          {/* Slot 1 — headline (control piece; §10.1 order) */}
          <h1 className="font-heading font-bold text-4xl mb-4">{guide.public_title}</h1>
          {/* Slot 2 — hero image: asset seam (assetRef null in the registry until an asset is recorded) */}
          {/* Slot 3 — subheadline: the niche problem, in plain words */}
          <p className="text-lg text-white/85 mb-6">{PROBLEM_LINES[guide.guide_id]}</p>

          <p className="text-lg mb-6">
            Seven days. Short sessions at home, a Day 1 baseline test so you can see where you
            start, and a practice re-check at the end of the week so you can see what changed.
          </p>

          {/* Frozen (§10.2): who it is not right for, before the form (§6.1 element 6) */}
          {guide.not_right_plan_when && (
            <div className="bg-white/10 rounded-xl p-5 mb-8">
              <h2 className="font-heading font-bold text-xl mb-2">Who this week is not right for</h2>
              <p className="text-lg">{guide.not_right_plan_when}</p>
              {guide.boundary_wording && <p className="text-lg mt-3">{guide.boundary_wording}</p>}
            </div>
          )}

          {/* Proof block (§6.1 element 7): conditional — omitted. No
              niche-specific proof exists for these guides yet, and no
              general review may sit as implied guide-outcome proof. */}

          {state === "success" ? (
            <div className="bg-white/10 rounded-xl p-6">
              <h2 className="font-heading font-bold text-2xl mb-3">Your {guide.public_title} is on its way</h2>
              <p className="text-lg mb-3">
                The guide is in your email now. If it is not there in a few minutes, check your
                spam folder.
              </p>
              <p className="text-lg mb-5">
                One thing before Day 1: the first page is a short screening — a few questions
                that make sure this week is right for you. Do that first, then the baseline test.
              </p>
              <button
                type="button"
                onClick={submit}
                className="bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px]"
              >
                Resend my guide
              </button>
            </div>
          ) : (
            <form onSubmit={submit} noValidate>
              <label className="block text-lg font-bold mb-2" htmlFor="ng-first-name">First name</label>
              <input
                id="ng-first-name"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full mb-5 rounded-xl bg-black/40 border border-white/20 px-4 py-4 text-lg text-white placeholder-white/40 focus:outline-none focus:border-royal min-h-[56px]"
                placeholder="Your first name"
                autoComplete="given-name"
              />
              <label className="block text-lg font-bold mb-2" htmlFor="ng-email">Email</label>
              <input
                id="ng-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full mb-5 rounded-xl bg-black/40 border border-white/20 px-4 py-4 text-lg text-white placeholder-white/40 focus:outline-none focus:border-royal min-h-[56px]"
                placeholder="you@example.com"
                autoComplete="email"
              />
              <input
                type="text"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                className="hidden"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
              />
              {fieldError && <p className="text-red-300 text-lg mb-4" role="alert">{fieldError}</p>}
              {state === "error" && <p className="text-red-300 text-lg mb-4" role="alert">{errorMsg}</p>}
              <button
                type="submit"
                disabled={state === "submitting"}
                className="w-full bg-royal hover:bg-royal-dark disabled:opacity-60 text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px]"
              >
                {state === "submitting" ? "Sending…" : `Send My Free ${guide.public_title}`}
              </button>
            </form>
          )}

          {/* §6.1 element 8 — /start's disclosure line, verbatim (see the §14.11 finding above) */}
          <p className="text-white/50 text-sm text-center mt-8">
            Free forever. No spam, no pressure. I&apos;ll also send you a few short tips over the
            next week, then one short email a week. Unsubscribe anytime.
          </p>
          <p className="text-white/50 text-sm text-center mt-3">{DISCLAIMER}</p>

          {/* Routing block (§6.2): a wrong-door reader is routed, not lost */}
          <div className="mt-10 bg-white/5 rounded-xl p-5">
            <h2 className="font-heading font-bold text-xl mb-3">Wrong door?</h2>
            <ul className="text-lg space-y-2">
              {siblings.map((g) => (
                <li key={g.guide_id}>
                  <a className="underline" href={`/guides/${g.niche}`}>{g.public_title}</a>
                  {" — "}{PROBLEM_LINES[g.guide_id]}
                </li>
              ))}
              <li>
                <a className="underline" href="/start">The 7-Day Start</a>
                {" — "}never lifted before, and not sure where to begin.
              </li>
            </ul>
          </div>
        </div>
      </section>
    </Layout>
  );
}
