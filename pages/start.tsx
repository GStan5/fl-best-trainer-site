import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { event as gaEvent } from "../utils/gtag";
import Layout from "../components/shared/Layout";
import SEO from "@/components/shared/SEO";
import { recordFirstValue } from "../lib/pwa/installPrompt";
import GuideProofBlock from "../components/guide/GuideProofBlock";
import { firstTouchPayload } from "../utils/firstTouch";
import {
  FaCheckCircle,
  FaDownload,
  FaEnvelope,
  FaInfoCircle,
} from "react-icons/fa";

// Independent for Life — free 7-day guide opt-in (Phase 1).
// Reconciled 2026-12-21: the avatar-fit pass content (defining-thought
// H1, objection cards, screening panel, reworded bullets, proof above
// the form) folded into the trunk structure — first-touch recording,
// PWA first value, and the GuideProofBlock two-column proof+form
// layout (spec §6) all stay as the trunk has them.

const bullets = [
  "7 days of guided sessions using just a chair, a wall, and water bottles",
  "A Day 1 baseline test, so you can record your starting numbers and compare them on Day 7",
  "The 6 traps from the guide, explained in plain language — and a first step for each one",
  "A doctor discussion checklist to take to your next appointment",
];

const startCards = [
  {
    title: "Never lifted before?",
    body: "That is exactly who this guide is for. The sessions start where you are, with simple, step-by-step instructions.",
  },
  {
    title: "No gym? No special equipment?",
    body: "Use a chair, a wall, and water bottles at home. There is nothing to join and nothing to buy to begin.",
  },
  {
    title: "Worried about doing it wrong?",
    body: "Each movement is explained step by step. Go slowly, focus on the muscle you are using, and keep complete control. If something hurts, stop — pain is a stop sign.",
  },
];

type FormState = "idle" | "submitting" | "success" | "error";

export default function StartPage() {
  const router = useRouter();
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [state, setState] = useState<FormState>("idle");
  // GA4 funnel events (traffic-truth fix, 2027-01-01): guide_signup_start
  // fires once, at first interaction with the form; guide_signup fires when
  // a signup completes. Before this, no GA4 event fired anywhere on the
  // guide path, so GA4 conversions read 0 no matter how many signed up.
  const signupStartedRef = useRef(false);
  function markSignupStart() {
    if (signupStartedRef.current) return;
    signupStartedRef.current = true;
    gaEvent({
      action: "guide_signup_start",
      category: "guide",
      label: "start_page",
      params: { magnet_id: "fl-guide", placement_id: "start_page" },
    });
  }
  const [errorMsg, setErrorMsg] = useState("");
  // Attribution (analytics, 2026-11-24): carried from the URL into
  // the signup so the lead is attributed to the post that sent the
  // reader (?from=<post-id>, added by the blog post view) and the
  // channel (utm_source/medium/campaign — ad URLs carry these).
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
          // First touch (spec §2): the stored first source, in its
          // own fields — the signup-URL fields above keep carrying
          // this visit's values. With nothing stored, the helper
          // falls back to the signup URL's values (same-trip signup).
          ...firstTouchPayload({
            postId: attribution.postId || undefined,
            utm_source: attribution.utm_source || undefined,
            utm_medium: attribution.utm_medium || undefined,
            utm_campaign: attribution.utm_campaign || undefined,
          }),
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
      gaEvent({
        action: "guide_signup",
        category: "guide",
        label: "start_page",
        params: {
          magnet_id: "fl-guide",
          placement_id: "start_page",
          ...(attribution.utm_source ? { utm_source: attribution.utm_source } : {}),
          ...(attribution.utm_medium ? { utm_medium: attribution.utm_medium } : {}),
          ...(attribution.utm_campaign ? { utm_campaign: attribution.utm_campaign } : {}),
        },
      });
      // First value (PWA §4): the guide is in hand from this moment, so
      // this device may now be offered the home-screen install — never
      // before. Device-local only; nothing is sent anywhere.
      recordFirstValue(window.localStorage);
    } catch {
      setErrorMsg("Something went wrong. Please try again in a moment.");
      setState("error");
    }
  }

  return (
    <Layout>
      <SEO
        title="I’ve Never Lifted. Where Do I Start? | Free 7-Day Guide | FL Best Trainer"
        description="A free 7-day guide for adults 50+ starting at home. Short, step-by-step sessions use a chair, a wall, and water bottles — no gym or special equipment needed."
        keywords="free fitness guide over 50, senior strength training, balance exercises at home, independent for life, FL Best Trainer"
        url="/start"
      />

      {/* Hero */}
      <section className="pt-28 pb-16 md:pt-36 md:pb-20 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-black via-black to-[#0A0A0A] z-0"></div>
        <div className="absolute inset-0 opacity-20 bg-grid-pattern z-0"></div>

        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="max-w-3xl mx-auto text-center">
            <p className="text-royal font-heading font-bold tracking-wide text-sm md:text-base mb-5 uppercase">
              Free 7-day guide · For adults 50+ starting at home
            </p>
            <h1 className="font-heading text-4xl md:text-6xl font-bold text-white mb-6 leading-tight">
              &ldquo;I&rsquo;ve never lifted. Where do I even start?&rdquo;
            </h1>
            <p className="text-white text-xl md:text-2xl font-semibold mb-5 leading-relaxed">
              Start here — at home, at your own pace. This first week is a
              way to begin proving to yourself what you can still do.
            </p>
            <p className="text-white/80 text-lg md:text-xl mb-8 leading-relaxed">
              I made this free guide to give you clear first steps: seven
              short, guided sessions of 10–15 minutes a day, using a chair,
              a wall, and water bottles. No gym. No special equipment.
            </p>
            <a
              href="#guide-form"
              className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px]"
            >
              Show me where to start
            </a>
            <p className="text-white/60 text-base mt-5">
              From Gavin Stanifer, a NASM Certified Personal Trainer who
              works with adults 50+ every day.
            </p>
          </div>

          {/* Objection cards, in her recorded click-sequence order */}
          <div className="max-w-5xl mx-auto mt-16">
            <h2 className="font-heading text-3xl font-bold text-white text-center mb-8">
              A first start that meets you where you are
            </h2>
            <div className="grid gap-5 md:grid-cols-3">
              {startCards.map((card) => (
                <article
                  key={card.title}
                  className="bg-white/[0.04] border border-white/10 rounded-2xl p-6"
                >
                  <h3 className="font-heading text-xl font-bold text-white mb-3">
                    {card.title}
                  </h3>
                  <p className="text-white/75 text-base leading-relaxed">
                    {card.body}
                  </p>
                </article>
              ))}
            </div>
          </div>

          <div className="max-w-2xl lg:max-w-5xl mx-auto mt-16">
            <h2 className="font-heading text-3xl font-bold text-white text-center mb-8">
              What you get in the free guide
            </h2>
            <ul className="space-y-4 mb-12 lg:max-w-2xl lg:mx-auto">
              {bullets.map((b) => (
                <li
                  key={b}
                  className="flex items-start text-white/90 text-base md:text-lg"
                >
                  <FaCheckCircle className="text-royal mr-3 mt-1 flex-shrink-0 text-xl" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>

            {/* Screening panel (avatar pass §3 #11): disclaimer, PAR-Q+
                step, doctor-first cases, stop rules — before the form. */}
            <div className="border border-royal/40 bg-royal/10 rounded-2xl p-6 sm:p-8 mb-12 lg:max-w-2xl lg:mx-auto">
              <div className="flex items-start">
                <FaInfoCircle className="text-royal mr-3 mt-1 flex-shrink-0 text-2xl" />
                <div>
                  <h2 className="font-heading text-2xl font-bold text-white mb-3">
                    Before Day 1: screen first, then start
                  </h2>
                  <p className="text-white/80 text-base md:text-lg leading-relaxed mb-4">
                    This guide is general education, not medical advice.
                    Complete the PAR-Q+ self-screen before your first
                    session, and use the doctor discussion checklist in the
                    guide if you need to talk through a health question
                    first.
                  </p>
                  <p className="text-white/80 text-base md:text-lg leading-relaxed mb-4">
                    If you have chest pain, dizziness, or have been told to
                    exercise only under medical supervision, talk with your
                    doctor before you start.
                  </p>
                  <p className="text-white/80 text-base md:text-lg leading-relaxed">
                    During any session, stop right away if you feel pain,
                    dizziness, chest pain, or unusual shortness of breath,
                    and get medical help for urgent symptoms.
                  </p>
                </div>
              </div>
            </div>

            <p className="text-white/70 text-base md:text-lg mb-10 text-center leading-relaxed lg:max-w-2xl lg:mx-auto">
              Gavin Stanifer is a NASM Certified Personal Trainer in Longboat
              Key, Florida, specializing in strength, balance, and bone density
              for adults 50+.
            </p>

            {/* Testimonial strip — above the proof+form row (avatar
                pass intent: the quote answers "someone like me / can I
                trust this" before the ask, never buried below it). */}
            <div className="mb-12 text-center lg:max-w-2xl lg:mx-auto">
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

            {/* Proof block + form: beside each other on wide screens
                (spec §6). On phone the form comes first so the block
                never buries the ask (spec 6.4). */}
            <div className="flex flex-col gap-8 lg:grid lg:grid-cols-2 lg:items-start">
              <GuideProofBlock className="order-2 lg:order-1" />

            {/* Form card */}
            <div
              id="guide-form"
              className="order-1 lg:order-2 scroll-mt-28 bg-white/[0.04] border border-white/10 rounded-2xl p-6 sm:p-8 shadow-xl shadow-black/40"
            >
              {state === "success" ? (
                <div className="text-center">
                  <FaEnvelope className="text-royal text-4xl mx-auto mb-4" />
                  <h2 className="font-heading text-2xl font-bold text-white mb-3">
                    Your guide is on its way
                  </h2>
                  <p className="text-white/80 text-lg mb-6 leading-relaxed">
                    Check your email — I&rsquo;ve sent the 7-Day Starter Guide to{" "}
                    <span className="text-white font-semibold">{email}</span>.
                    (If it doesn't show up in a few minutes, look in your spam
                    folder, just in case.)
                  </p>
                  <p className="text-white/70 text-base mb-6">
                    Before Day 1, complete the PAR-Q+ self-screen above.
                    Don&rsquo;t want to wait? Download the guide right now:
                  </p>
                  <a
                    href="/downloads/independent-for-life-guide.pdf"
                    className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px]"
                  >
                    <FaDownload className="mr-3" />
                    Download My Free Guide
                  </a>
                </div>
              ) : (
                <>
                  <h2 className="font-heading text-2xl font-bold text-white mb-3 text-center">
                    Send me the free 7-day guide
                  </h2>
                  <p className="text-white/70 text-base md:text-lg text-center mb-6 leading-relaxed">
                    Starting costs nothing. I only need your first name and
                    email to send it.
                  </p>
                  <form onSubmit={handleSubmit} onFocus={markSignupStart} data-journey-form="guide_form" noValidate>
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
            </div>

            <p className="text-white/50 text-sm text-center mt-10 lg:max-w-2xl lg:mx-auto">
              Free forever. No spam, no pressure. I&apos;ll also send you a
              few short tips over the next week, then one short email a
              week. Unsubscribe anytime.
            </p>
          </div>
        </div>
      </section>
    </Layout>
  );
}
