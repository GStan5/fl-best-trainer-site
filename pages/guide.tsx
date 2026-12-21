import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import SEO from "@/components/shared/SEO";

// Paid-ads landing page — website-additions spec §17 (the reversible
// option only: ONE guide-offer page, preview-only, one CTA, full UTM
// passthrough). Built 2026-12-18 on preview; it goes live only as part
// of a Gavin-approved ad test (spend gate — not part of this build).
//
// PREVIEW ONLY. Not linked from site navigation or the blog (§17.5).
// No site Layout on purpose: no header nav, no footer links, nothing
// off the page (§17.1). The only action is the guide signup below.
//
// COPY: every line on this page is copied verbatim from the approved
// guide page, pages/start.tsx (PAGE_COPY.md PAGE 1). No new claims, no
// new numbers, no new proof. The testimonial is the one /start itself
// carries. Any future wording change is DRAFT until Gavin approves it.
//
// Customer thought + timing (§17): the ad clicker arrives thinking
// "the ad said one thing — is this page that thing?" The first screen
// answers with the guide's own headline and the one signup — same
// offer, same words, one action. Any second idea on the page is a leak.
//
// SIGNUP MACHINERY: identical to /start — same form, same POST to
// /api/guide-signup, same delivery (guide email + on-page download).
// Attribution mirrors /start exactly: ?from=<post-id> plus
// utm_source / utm_medium / utm_campaign from the ad URL are carried
// into the signup and stored on the lead (the analytics-tracking
// fields). First-touch persistence (spec §2) is NOT built here; the
// seam is the same attribution state below — when §2 lands, the stored
// first touch feeds this same payload.

const bullets = [
  "7 days of guided sessions using just a chair, a wall, and water bottles",
  "A Day 1 baseline test so you can measure exactly what changes",
  "The 6 traps that steal independence after 50 — and how to start beating them",
  "A doctor discussion checklist to take to your next appointment",
];

type FormState = "idle" | "submitting" | "success" | "error";

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="currentColor"
      className="text-royal mr-3 mt-1 flex-shrink-0 w-5 h-5"
    >
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export default function GuideLandingPage() {
  const router = useRouter();
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [state, setState] = useState<FormState>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  // Attribution: carried from the URL into the signup, identical to
  // /start (post id + UTM channel fields from the ad URL).
  const [attribution, setAttribution] = useState({
    postId: "",
    utm_source: "",
    utm_medium: "",
    utm_campaign: "",
  });
  useEffect(() => {
    if (!router.isReady) return;
    const first = (v: string | string[] | undefined) =>
      Array.isArray(v) ? v[0] ?? "" : v ?? "";
    setAttribution({
      postId: first(router.query.from),
      utm_source: first(router.query.utm_source),
      utm_medium: first(router.query.utm_medium),
      utm_campaign: first(router.query.utm_campaign),
    });
  }, [router.isReady, router.query]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setState("submitting");
    setErrorMsg("");
    try {
      const res = await fetch("/api/guide-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName,
          email,
          postId: attribution.postId || undefined,
          utm_source: attribution.utm_source || undefined,
          utm_medium: attribution.utm_medium || undefined,
          utm_campaign: attribution.utm_campaign || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(
          data.error || "Something went wrong. Please check your details and try again."
        );
        setState("error");
        return;
      }
      setState("success");
    } catch {
      setErrorMsg("Something went wrong. Please try again in a moment.");
      setState("error");
    }
  }

  return (
    <div className="min-h-screen bg-black">
      <SEO
        title="Free 7-Day Guide | Stay Strong, Steady, and Independent After 50 | FL Best Trainer"
        description="A free 7-day starter program from a NASM-certified personal trainer who works with adults 50+ every day. 10–15 minutes a day. No gym. No getting hurt."
        keywords="free fitness guide over 50, senior strength training, balance exercises at home, independent for life, FL Best Trainer"
        url="/guide"
      />

      {/* Brand line — plain text, not a link (§17.1: no navigation). */}
      <header className="pt-8">
        <p className="text-center font-heading text-white/70 text-lg tracking-wide">
          FL Best Trainer
        </p>
      </header>

      {/* Hero + form — the whole page (§17: one offer, one action). */}
      <main className="pt-10 pb-16 md:pt-14 md:pb-20 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-black via-black to-[#0A0A0A] z-0"></div>
        <div className="absolute inset-0 opacity-20 bg-grid-pattern z-0"></div>

        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="max-w-3xl mx-auto text-center">
            <h1 className="font-heading text-4xl md:text-5xl font-bold text-white mb-5 leading-tight">
              I&rsquo;ve never lifted.{" "}
              <span className="text-royal">Where do I even start?</span>
            </h1>
            <p className="text-white text-xl md:text-2xl font-semibold mb-3">
              Stay Strong, Steady, and Independent After 50
            </p>
            <p className="text-white/80 text-lg md:text-xl mb-10 leading-relaxed">
              A free 7-day starter program from a NASM-certified personal
              trainer who works with adults 50+ every day. 10–15 minutes a
              day. No gym. No getting hurt.
            </p>
          </div>

          <div className="max-w-2xl mx-auto">
            <ul className="space-y-4 mb-10">
              {bullets.map((b) => (
                <li
                  key={b}
                  className="flex items-start text-white/90 text-base md:text-lg"
                >
                  <CheckIcon />
                  <span>{b}</span>
                </li>
              ))}
            </ul>

            <p className="text-white/70 text-base md:text-lg mb-12 text-center leading-relaxed">
              Gavin Stanifer is a NASM Certified Personal Trainer in Longboat
              Key, Florida, specializing in strength, balance, and bone density
              for adults 50+.
            </p>

            {/* Form card — the page's one CTA (§17.1). */}
            <div className="bg-white/[0.04] border border-white/10 rounded-2xl p-6 sm:p-8 shadow-xl shadow-black/40">
              {state === "success" ? (
                <div className="text-center">
                  <h2 className="font-heading text-2xl font-bold text-white mb-3">
                    Your guide is on its way
                  </h2>
                  <p className="text-white/80 text-lg mb-6 leading-relaxed">
                    Check your email — we've sent the 7-Day Starter Guide to{" "}
                    <span className="text-white font-semibold">{email}</span>.
                    (If it doesn't show up in a few minutes, look in your spam
                    folder, just in case.)
                  </p>
                  <p className="text-white/70 text-base mb-6">
                    Don't want to wait? Download it right now:
                  </p>
                  <a
                    href="/downloads/independent-for-life-guide.pdf"
                    className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px]"
                  >
                    Download My Free Guide
                  </a>
                </div>
              ) : (
                <>
                  <h2 className="font-heading text-2xl font-bold text-white mb-6 text-center">
                    Send me the free 7-day guide
                  </h2>
                  <form onSubmit={handleSubmit} noValidate>
                    <label
                      htmlFor="firstName"
                      className="block text-white/80 text-base font-medium mb-2"
                    >
                      First name
                    </label>
                    <input
                      id="firstName"
                      name="firstName"
                      type="text"
                      autoComplete="given-name"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full mb-5 rounded-xl bg-black/40 border border-white/20 px-4 py-4 text-lg text-white placeholder-white/40 focus:outline-none focus:border-royal min-h-[56px]"
                      placeholder="Your first name"
                    />
                    <label
                      htmlFor="email"
                      className="block text-white/80 text-base font-medium mb-2"
                    >
                      Email
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full mb-6 rounded-xl bg-black/40 border border-white/20 px-4 py-4 text-lg text-white placeholder-white/40 focus:outline-none focus:border-royal min-h-[56px]"
                      placeholder="you@example.com"
                    />
                    {state === "error" && (
                      <p className="text-red-400 text-base mb-4" role="alert">
                        {errorMsg}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={state === "submitting"}
                      className="w-full bg-royal hover:bg-royal-dark disabled:opacity-60 text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px]"
                    >
                      {state === "submitting" ? "Sending…" : "Send My Free Guide"}
                    </button>
                  </form>
                </>
              )}
            </div>

            {/* Testimonial strip — the same one /start carries (§17:
                nothing on this page that the guide page does not carry). */}
            <div className="mt-12 text-center">
              <p className="text-royal italic text-lg mb-3">
                What my in-person clients say:
              </p>
              <blockquote className="text-white/85 text-xl md:text-2xl leading-relaxed">
                "improvements in strength, balance, flexibility, and toning."
              </blockquote>
              <p className="text-white/60 text-base mt-3">
                — Jackie Berling, 65, Longboat Key
              </p>
            </div>

            <p className="text-white/50 text-sm text-center mt-10">
              Free forever. No spam, no pressure. I&apos;ll also send you a
              few short tips over the next week, then one short email a
              week. Unsubscribe anytime.
            </p>

            {/* Plain-text footer line — no links (§17.1). */}
            <p className="text-white/40 text-sm text-center mt-8">
              FL Best Trainer · Longboat Key, Florida
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
