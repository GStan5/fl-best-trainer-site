import Head from "next/head";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import GymLayoutStill from "../../components/partners/GymLayoutStill";
import GymModelBoundary from "../../components/partners/GymModelBoundary";
import { gymData } from "../../components/partners/gymData";

// The 3D gym view is browser-only (Three.js / WebGL), so it is
// loaded client-side only. The still layout view is a separate,
// three.js-free component passed as the loading component, so it
// renders immediately (including server-side) while the 3D chunk
// downloads — and the 3D component itself falls back to that same
// still view when WebGL is unavailable.
const GymModel3D = dynamic(
  () => import("../../components/partners/GymModel3D"),
  {
    ssr: false,
    loading: () => (
      <div>
        <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] max-h-[520px] overflow-hidden rounded-2xl bg-[#F7F9FC]">
          <GymLayoutStill />
        </div>
        <p className="text-gray-dark text-[15px] leading-relaxed mt-4 text-center">
          A still view of the gym layout — the zones and equipment are
          listed beside it. Sample layout — a real partner page is
          built from the property&apos;s laser-measured floor map, and
          shows a 3D view only where one was captured for it.
        </p>
      </div>
    ),
  },
);

// Specimen partner page for a FICTIONAL property. Everything about
// The Azure Palms Resort & Residences is invented to show partner
// businesses what their own page will look like. No stock photos of
// people are used anywhere on this page — gradients and SVG only.
//
// This page deliberately does NOT use the shared Layout: it renders
// with no site header, no site footer, and no popups (the _app-level
// cookie consent is also suppressed on this route), so the whole
// experience stays inside the place's world from first screen to last.

// The equipment list is rendered from this location's one data
// source (components/partners/gymData) — the same source the gym
// model and the still layout view read from.
const equipmentZones = gymData.zones.map((zone) => ({
  name: zone.name,
  items: zone.stations.map((station) => station.listLabel),
}));

export default function PartnerExample() {
  // The scroll cue is an invitation, not an animation: once the visitor
  // scrolls, it fades out and never comes back.
  const [cueGone, setCueGone] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      if (window.scrollY > 24) {
        setCueGone(true);
        window.removeEventListener("scroll", onScroll);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-white">
      <Head>
        <title>
          EXAMPLE — The Azure Palms Resort &amp; Residences | FL Best Trainer
          Partner Page
        </title>
        <meta
          name="description"
          content="A sample partner page for a fictional property, showing what a partner business page looks like: the gym layout, the equipment list, and the classes that run in this gym."
        />
      </Head>

      {/* Block 1 — Hero: the first screen belongs to the partnered
          business alone. It reads as the place's own premium ad:
          the designed dawn frame, the place's name as the headline, one
          calm sentence naming the program (Go Lift Here — the FL Best
          Trainer partner program), a small-caps location line, one
          quiet tracked booking CTA ("Go Lift Here"), and a
          "Discover" scroll cue. */}
      <section className="relative min-h-[100svh] flex flex-col overflow-hidden bg-navy-dark">
        {/* Fallback frame — a composed still in place of the film: deep
            pre-dawn navy, first light gathering low over the Gulf, palm
            silhouettes framing the shore, a whisper of film grain. It
            stands as the hero image — so it is designed
            as the hero's portrait, not a placeholder. No people. */}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,#04091c_0%,#081638_42%,#0a1f47_68%,#061029_100%)]">
          {/* First light on the horizon */}
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_58%_42%_at_50%_86%,rgba(245,166,66,0.22),rgba(245,166,66,0.05)_52%,transparent_72%)]" />
          {/* Cool sheen from the top of the frame */}
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_65%_50%_at_50%_-10%,rgba(107,142,242,0.20),transparent_70%)]" />

          {/* Shoreline scene — distant shore, water light, palms */}
          <svg
            viewBox="0 0 1440 810"
            preserveAspectRatio="xMidYMax slice"
            className="absolute inset-0 w-full h-full"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <g id="hero-palm">
                <path
                  d="M0 0 C -5 -64 -13 -132 -33 -198"
                  strokeWidth="13"
                  strokeLinecap="round"
                />
                <g strokeWidth="8" strokeLinecap="round">
                  <path d="M-33 -198 C -68 -220 -104 -224 -138 -214" />
                  <path d="M-33 -198 C -58 -232 -94 -244 -128 -240" />
                  <path d="M-33 -198 C -36 -234 -56 -258 -88 -268" />
                  <path d="M-33 -198 C -12 -232 4 -256 28 -268" />
                  <path d="M-33 -198 C -4 -222 32 -228 62 -220" />
                  <path d="M-33 -198 C -12 -208 8 -200 26 -186" />
                  <path d="M-33 -198 C -52 -206 -74 -200 -90 -186" />
                </g>
                <circle cx="-26" cy="-192" r="6" fill="currentColor" stroke="none" />
                <circle cx="-40" cy="-188" r="5" fill="currentColor" stroke="none" />
              </g>
            </defs>

            {/* Distant shore and a far palm, in the haze */}
            <g stroke="#3d5a8f" opacity="0.5">
              <use href="#hero-palm" transform="translate(1052 806) scale(0.62)" />
            </g>
            <path
              d="M0 742 C 240 724 460 736 720 730 C 980 724 1200 734 1440 722 L1440 810 L0 810 Z"
              fill="#0a1c40"
              opacity="0.65"
            />

            {/* Light resting on the water */}
            <g stroke="#f5c877" strokeLinecap="round">
              <line x1="648" y1="668" x2="792" y2="668" strokeWidth="2.5" opacity="0.20" />
              <line x1="676" y1="690" x2="764" y2="690" strokeWidth="2.5" opacity="0.14" />
              <line x1="618" y1="714" x2="822" y2="714" strokeWidth="2" opacity="0.10" />
              <line x1="700" y1="738" x2="748" y2="738" strokeWidth="2" opacity="0.08" />
            </g>

            {/* The near shore */}
            <path
              d="M0 776 C 260 758 520 770 780 762 C 1040 754 1240 766 1440 756 L1440 810 L0 810 Z"
              fill="#040b20"
            />

            {/* Framing palms, cropped by the edges of the frame */}
            <g stroke="#03081a" opacity="0.92">
              <use href="#hero-palm" transform="translate(96 824) scale(1.42)" />
              <use href="#hero-palm" transform="translate(1352 824) scale(-1.22 1.22)" />
            </g>
          </svg>

          {/* Film grain, barely there */}
          <svg
            className="absolute inset-0 w-full h-full opacity-[0.05] mix-blend-overlay pointer-events-none"
            aria-hidden="true"
          >
            <filter id="hero-grain">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.8"
                numOctaves="2"
                stitchTiles="stitch"
              />
              <feColorMatrix type="saturate" values="0" />
            </filter>
            <rect width="100%" height="100%" filter="url(#hero-grain)" />
          </svg>

          {/* Vignette — the edges fall away so the centre holds the eye */}
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_90%_80%_at_50%_45%,transparent_55%,rgba(2,6,18,0.55)_100%)]" />
        </div>

        {/* Dark gradient overlay so the hero text stays legible over the frame */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/25 to-black/70"></div>

        {/* Hero content — the place's name, one calm sentence naming
            the program, the location line, and one quiet CTA */}
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-5 sm:px-6 pt-24 pb-32">
          <div
            className="w-12 h-px bg-amber-200/80 mb-8"
            aria-hidden="true"
          ></div>
          <h1 className="font-heading text-[2.6rem] leading-[1.08] sm:text-6xl md:text-6xl font-bold tracking-[-0.01em] text-white mb-6 max-w-4xl">
            The Azure Palms Resort &amp; Residences
          </h1>
          <p className="text-white/90 text-xl md:text-[22px] leading-relaxed mb-6 max-w-2xl">
            Go Lift Here — the FL Best Trainer program: a serious gym,
            trainer-led classes at sunrise, and the Gulf beyond the palms.
          </p>
          <p className="text-white/85 text-[13px] md:text-sm font-heading font-semibold uppercase tracking-[0.22em] mb-14">
            Longboat Key, Florida
          </p>
          {/* The page's tracked booking CTA — the hero's one action */}
          <a
            href="/partners/example/book?ref=flbt"
            data-link-type="partner-booking-sample"
            className="inline-flex items-center justify-center bg-white text-navy-dark hover:bg-royal-light hover:text-navy-dark font-heading font-bold text-lg tracking-wide py-4 px-12 rounded-full shadow-[0_18px_40px_rgba(0,0,0,0.35)] transition min-h-[60px]"
          >
            Go Lift Here
          </a>
        </div>

        {/* Discover — scroll cue to the first section below the fold.
            A slow breathing bob with a word beside the arrow; it fades
            out for good once the visitor scrolls, and is fully stilled
            for reduced-motion visitors. */}
        <a
          href="#classes"
          className={`hero-scroll-cue absolute bottom-8 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center text-white/85 hover:text-white transition-opacity duration-700 ${
            cueGone
              ? "hero-scroll-cue-gone opacity-0 pointer-events-none"
              : "opacity-100"
          }`}
          aria-label="Discover more about The Azure Palms"
          aria-hidden={cueGone}
          tabIndex={cueGone ? -1 : undefined}
        >
          <span className="font-heading font-semibold tracking-[0.18em] uppercase text-[13px] mb-2">
            Discover
          </span>
          <svg
            viewBox="0 0 24 24"
            className="w-7 h-7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M19 9l-7 7-7-7"
            />
          </svg>
        </a>

        <style jsx>{`
          @keyframes hero-bob {
            0%,
            100% {
              transform: translate(-50%, 0);
            }
            50% {
              transform: translate(-50%, 8px);
            }
          }
          .hero-scroll-cue {
            animation: hero-bob 5s ease-in-out infinite;
          }
          .hero-scroll-cue:hover,
          .hero-scroll-cue:focus-visible {
            animation-play-state: paused;
          }
          .hero-scroll-cue-gone {
            animation: none;
          }
          @media (prefers-reduced-motion: reduce) {
            .hero-scroll-cue {
              animation: none;
            }
          }
        `}</style>
      </section>

      {/* Example banner — this page is a labelled sample. Kept directly
          below the hero so the disclosure stays prominent without
          branding the hero's first screen. */}
      <div className="bg-navy-dark text-amber-200 border-y border-white/10">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-3.5 text-center">
          <p className="font-heading font-bold text-[13px] md:text-sm tracking-[0.18em] uppercase">
            Example — a sample partner page for a fictional property
          </p>
        </div>
      </div>

      {/* The class experience — in customer language: who leads the
          classes, how small they are, who they are for, and when they
          run. No programming detail and no health or outcome claims. */}
      <section id="classes" className="py-20 md:py-28 bg-gray-lightest scroll-mt-20">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto">
            <div className="w-12 h-[2px] bg-amber-500/70 mb-6" aria-hidden="true"></div>
            <h2 className="font-heading text-3xl md:text-[2.6rem] md:leading-[1.15] font-bold tracking-[-0.01em] text-navy mb-5">
              Classes in This Gym
            </h2>
            <p className="text-gray-dark text-[15px] leading-relaxed mb-6">
              Sample class times — a real partner page shows the
              property&apos;s own class times.
            </p>
            <p className="text-gray-darkest text-lg leading-[1.75] mb-10">
              Everything here is for the people staying at The Azure
              Palms — this is not a public gym, and nothing here is open
              to anyone passing by. The classes are led by professionally trained trainers
              who specialise in lifting form. Groups stay small — every
              class is capped at 5 people — and the classes are designed
              for people over 50, aging well, who want a proper gym and a
              trainer watching their form while they use it.
            </p>
            <p className="font-heading text-xl font-bold text-navy mb-4">
              The morning
            </p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { t: "6:30 AM", n: "Morning class" },
                { t: "7:30 AM", n: "Morning class" },
                { t: "8:30 AM", n: "Morning class" },
                { t: "9:30 AM", n: "Morning class" },
              ].map((c) => (
                <div
                  key={c.t}
                  className="bg-white border border-navy-100 rounded-3xl p-6 text-center"
                >
                  <p className="font-heading text-2xl font-bold text-navy">{c.t}</p>
                  <p className="text-gray-dark text-base mt-1">{c.n} · 5 people at most</p>
                </div>
              ))}
            </div>
            <div className="bg-navy rounded-3xl p-7 mt-4">
              <p className="font-heading text-xl font-bold text-white mb-2">The Sunrise Hour</p>
              <p className="text-white/85 text-base leading-relaxed">
                A special class at first light, with the Gulf brightening
                beyond the palms.
              </p>
              <p className="text-white/70 text-base mt-3">5 people at most</p>
            </div>
            <div className="bg-amber-50 border border-amber-300 rounded-3xl p-7 mt-4">
              <p className="font-heading text-lg font-bold text-navy mb-2">
                The Sunrise Hour puts your training in the brightest, most clock-setting light of the day.
              </p>
              <p className="text-gray-darkest text-lg leading-relaxed">
                Morning light is the strongest signal that sets the human body clock — in studies, bright morning light improved sleep, and a week lived by natural light alone moved people&apos;s internal night about two hours earlier, to begin at sunset and end at sunrise.
              </p>
            </div>
            <p className="font-heading text-xl font-bold text-navy mt-12 mb-4">
              The evening
            </p>
            <p className="text-gray-darkest text-lg leading-[1.75] mb-6">
              The evening brings a second run of classes — four of them,
              timed to the light. The evening class times move through
              the year with the sunset, so they are posted for the season
              and confirmed for your stay. The first three train in the
              building golden light, with the Gulf in view beyond the
              palms. The evening builds, class by class, toward its
              last one:
            </p>
            <div className="grid sm:grid-cols-3 gap-4">
              {[
                {
                  t: "Late light",
                  n: "Evening class",
                  card: "bg-amber-50 border-amber-200",
                  title: "text-navy",
                  sub: "text-gray-dark",
                },
                {
                  t: "Golden light",
                  n: "Evening class",
                  card: "bg-amber-200 border-amber-300",
                  title: "text-navy",
                  sub: "text-gray-dark",
                },
                {
                  t: "Deepening gold",
                  n: "Evening class",
                  card: "bg-[#1F2A44] border-navy-800",
                  title: "text-white",
                  sub: "text-white/80",
                },
              ].map((c) => (
                <div
                  key={c.t}
                  className={`${c.card} border rounded-3xl p-6 text-center`}
                >
                  <p className={`font-heading text-2xl font-bold ${c.title}`}>{c.t}</p>
                  <p className={`${c.sub} text-base mt-1`}>{c.n} · 5 people at most</p>
                </div>
              ))}
            </div>
            <div className="bg-[#020617] rounded-3xl p-10 sm:p-12 mt-4">
              <p className="font-heading text-3xl md:text-4xl font-bold text-white mb-3">The Sunset Hour</p>
              <p className="text-white/85 text-lg leading-relaxed">
                The final class of the day — it finishes in the day&apos;s
                softest light, as the sun goes down over the Gulf.
              </p>
              <p className="text-white/75 text-base mt-4">5 people at most</p>
            </div>
            <p className="text-gray-dark text-lg leading-relaxed mt-8">
              For adults 18 and over, and designed for adults over 50.
            </p>
          </div>
        </div>
      </section>

      {/* Block 2 — The layout + equipment */}
      <section id="gym" className="py-20 md:py-28 bg-white scroll-mt-20">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl mx-auto">
            <div className="w-12 h-[2px] bg-amber-500/70 mb-6" aria-hidden="true"></div>
            <h2 className="font-heading text-3xl md:text-[2.6rem] md:leading-[1.15] font-bold tracking-[-0.01em] text-navy mb-5">
              The Gym: Layout &amp; Equipment
            </h2>
            <p className="text-gray-dark text-lg leading-relaxed mb-12 max-w-3xl">
              A sample gym of about 3,200 square feet. A real partner
              page opens with the property&apos;s own gym — measured
              and mapped by our team — and every zone in the view is a
              real part of that room. Take a look around.
            </p>

            <div className="grid md:grid-cols-2 gap-10 items-start">
              {/* Sample 3D view of the gym — drag to look around.
                  Falls back to the still view of the same zone
                  layout when WebGL is unavailable. */}
              <div className="bg-white rounded-3xl border border-navy-100 shadow-[0_10px_36px_rgba(10,26,63,0.07)] p-5 sm:p-7">
                <GymModelBoundary>
                  <GymModel3D />
                </GymModelBoundary>
              </div>

              {/* Equipment list beside the model */}
              <div className="grid sm:grid-cols-2 gap-6">
                {equipmentZones.map((zone) => (
                  <div
                    key={zone.name}
                    className="bg-gray-lightest rounded-3xl border border-navy-100 shadow-[0_10px_36px_rgba(10,26,63,0.07)] p-7"
                  >
                    <h3 className="font-heading text-xl font-bold text-navy mb-5">
                      {zone.name}
                    </h3>
                    <ul className="space-y-2.5">
                      {zone.items.map((item) => (
                        <li
                          key={item}
                          className="flex items-start text-gray-darkest text-[1.05rem] leading-relaxed"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className="w-5 h-5 text-royal mr-2.5 mt-1 flex-shrink-0"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            aria-hidden="true"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M5 13l4 4L19 7"
                            />
                          </svg>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-10 bg-gray-lightest rounded-3xl border border-amber-300/60 shadow-[0_10px_36px_rgba(10,26,63,0.07)] p-7 sm:p-8">
              <p className="font-heading font-bold text-navy text-xl mb-2">
                A highlight of this gym
              </p>
              <p className="text-gray-dark text-lg leading-relaxed">
                The Smith machine and the plate-loaded leg press — pieces
                many hotel gyms never carry — sit in the Strength Zone,
                alongside the dumbbell rack that runs from 5 to 75 lb.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Wellness & recovery — the place's own complements to the gym */}
      <section className="py-20 md:py-28 bg-gray-lightest">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto">
            <div className="w-12 h-[2px] bg-amber-500/70 mb-6" aria-hidden="true"></div>
            <h2 className="font-heading text-3xl md:text-[2.6rem] md:leading-[1.15] font-bold tracking-[-0.01em] text-navy mb-7">
              Wellness &amp; Recovery
            </h2>
            <p className="text-gray-darkest text-lg leading-[1.75] mb-8">
              Training is only part of a stay here. The rest of the day is
              built for taking it easy, in rooms made for exactly that —
              and, like the gym, they are for the people staying here,
              and no one else.
            </p>
            <ul className="grid sm:grid-cols-2 gap-4">
              {[
                { h: "The spa", b: "Treatment rooms off the courtyard, open daily." },
                { h: "Massage", b: "Bookable at the front desk, in the spa or in your room." },
                { h: "Sauna & steam", b: "A sauna and a steam room beside the gym, open from early morning." },
                { h: "The courtyard pool", b: "A quiet pool at the centre of the grounds, shaded by palms." },
                { h: "The Gulf", b: "Swimming from the beach at the back gate, a short walk from every room." },
                { h: "Quiet corners", b: "Shaded verandas and a sunset deck made for sitting, not rushing." },
              ].map((w) => (
                <li key={w.h} className="bg-white rounded-3xl border border-navy-100 shadow-[0_10px_36px_rgba(10,26,63,0.07)] p-6">
                  <p className="font-heading text-lg font-bold text-navy mb-1.5">{w.h}</p>
                  <p className="text-gray-dark text-base leading-relaxed">{w.b}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Block 4 — About the place (invented copy, in the place's voice) */}
      <section className="py-20 md:py-28 bg-white">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto">
            <div className="w-12 h-[2px] bg-amber-500/70 mb-6" aria-hidden="true"></div>
            <h2 className="font-heading text-3xl md:text-[2.6rem] md:leading-[1.15] font-bold tracking-[-0.01em] text-navy mb-7">
              About The Azure Palms
            </h2>
            <p className="text-gray-darkest text-lg leading-[1.75] mb-8">
              A small resort and residences on a quiet stretch of Gulf
              shoreline on Longboat Key — built for slowing down, with the
              water as the first thing you see in the morning.
            </p>
            <ul className="space-y-3.5 text-gray-darkest text-lg leading-relaxed">
              <li><strong className="text-navy">The beach:</strong> a short walk from every door, down the beach path that starts at the back gate.</li>
              <li><strong className="text-navy">The gym:</strong> about 3,200 square feet, looking out over the palms.</li>
              <li><strong className="text-navy">The rooms:</strong> guest suites and residences, with wide verandas and shaded palms outside.</li>
              <li><strong className="text-navy">The pool:</strong> a courtyard pool at the centre of the grounds.</li>
              <li><strong className="text-navy">The evenings:</strong> a sunset deck facing the Gulf, and a shuttle into the village for lunch or dinner.</li>
              <li><strong className="text-navy">The stay:</strong> a week as a guest, or a season as a resident — the same small team, who know your name by the second day.</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Block 5 — The one primary CTA */}
      <section className="relative py-20 md:py-28 bg-navy overflow-hidden">
        <div
          className="absolute inset-0 bg-[radial-gradient(ellipse_55%_60%_at_50%_110%,rgba(245,166,66,0.13),transparent_70%)]"
          aria-hidden="true"
        ></div>
        <div className="relative container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto text-center">
            <div
              className="w-12 h-px bg-amber-200/80 mx-auto mb-8"
              aria-hidden="true"
            ></div>
            <h2 className="font-heading text-3xl md:text-[2.6rem] md:leading-[1.15] font-bold tracking-[-0.01em] text-white mb-5">
              Stay at The Azure Palms
            </h2>
            <p className="text-white/85 text-lg leading-relaxed mb-12">
              Book direct with the property, and your training program is
              already matched to the gym waiting for you there — a
              complete, private wellness place, for the people who stay
              here.
            </p>
            <a
              href="/partners/example/book?ref=flbt"
              data-link-type="partner-booking-sample"
              className="text-white font-heading font-semibold text-lg underline underline-offset-4 hover:text-amber-200 transition-colors"
            >
              Book your stay at The Azure Palms
            </a>
            <p className="text-white/65 text-sm leading-relaxed mt-6">
              This link uses the place&apos;s own tracked booking link
              (sample — it leads to a sample booking page).
            </p>
          </div>
        </div>
      </section>

      {/* Small print */}
      <section className="py-10 bg-navy-dark">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <p className="text-white/65 text-sm leading-relaxed text-center max-w-3xl mx-auto">
            The Azure Palms Resort &amp; Residences is a fictional property
            created to show partner businesses what their page will look like.
          </p>
          <p className="text-white/65 text-sm leading-relaxed text-center max-w-3xl mx-auto mt-4">
            Sources: van Maanen et al. (2016), Sleep Medicine Reviews;
            Wright et al. (2013), Current Biology; Brown et al. (2022),
            PLoS Biology.
          </p>
        </div>
      </section>
    </div>
  );
}
