import Head from "next/head";
import { useEffect, useState } from "react";

// Specimen partner page for a FICTIONAL property. Everything about
// The Azure Palms Resort & Residences is invented to show partner
// businesses what their own page will look like. No stock photos of
// people are used anywhere on this page — gradients and SVG only.
//
// This page deliberately does NOT use the shared Layout: it renders
// with no site header, no site footer, and no popups (the _app-level
// cookie consent is also suppressed on this route), so the whole
// experience stays inside the place's world from first screen to last.

const equipmentZones = [
  {
    name: "Strength Zone",
    items: [
      "Dumbbell rack, 5–75 lb",
      "Adjustable benches ×3",
      "Squat rack",
      "Cable crossover",
      "Plate-loaded leg press",
      "Smith machine",
    ],
  },
  {
    name: "Free-Movement Zone",
    items: [
      "Kettlebells",
      "Resistance bands",
      "Exercise mats",
      "Foam rollers",
      "Open floor space",
    ],
  },
  {
    name: "Cardio Row",
    items: [
      "Treadmills ×4",
      "Ellipticals ×2",
      "Recumbent bikes ×2",
      "Rowing machine",
    ],
  },
  {
    name: "Balance & Mobility Corner",
    items: ["Balance pads", "Stability balls", "Stretch station"],
  },
];

// A sample workout route built from this gym's equipment list.
// Exercise names, equipment, and routing order ONLY — no sets, reps,
// tempo, weights, or dosage of any kind.
const workoutRoute = [
  {
    step: "Start at the cable station",
    movement: "Cable Row",
    equipment: "Cable crossover",
  },
  {
    step: "Move to the bench area",
    movement: "Dumbbell Bench Press",
    equipment: "Dumbbells and an adjustable bench",
  },
  {
    step: "Head to the leg press",
    movement: "Leg Press",
    equipment: "Plate-loaded leg press",
  },
  {
    step: "Cross to the open floor",
    movement: "Kettlebell Deadlift",
    equipment: "Kettlebell",
  },
  {
    step: "Stay on the open floor",
    movement: "Band Pull-Apart",
    equipment: "Resistance band",
  },
  {
    step: "Move to the cardio row",
    movement: "Recumbent Bike",
    equipment: "Recumbent bike",
  },
  {
    step: "Finish in the balance corner",
    movement: "Balance Pad Stand",
    equipment: "Balance pad",
  },
  {
    step: "Wind down at the mats",
    movement: "Foam Roll",
    equipment: "Foam roller",
  },
];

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
          content="A sample partner page for a fictional property, showing what a partner business page looks like: gym tour film, floor map, equipment list, and a sample workout built for that gym."
        />
      </Head>

      {/* Block 1 — Hero: the first screen belongs to the partnered
          business alone. It reads as the place's own premium video ad:
          full-viewport gym film, the place's name as the headline, one
          calm sentence naming the program (Lift Here — the FL Best
          Trainer partner program), a small-caps location line, one
          quiet tracked booking CTA ("Check Availability"), and a
          "Discover" scroll cue. */}
      <section className="relative min-h-[100svh] flex flex-col overflow-hidden bg-navy-dark">
        {/* Fallback frame — the designed placeholder (gradient + faceless
            equipment motif, no people). It shows until real gym footage
            is wired into the video element below, and wherever the video
            cannot play. */}
        <div className="absolute inset-0 bg-gradient-to-br from-navy-light via-royal-dark to-navy-dark">
          <svg
            viewBox="0 0 320 120"
            className="absolute inset-0 m-auto w-[36rem] max-w-none text-white/15"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            aria-hidden="true"
          >
            <rect x="10" y="30" width="70" height="60" rx="6" />
            <line x1="45" y1="30" x2="45" y2="90" />
            <rect x="110" y="45" width="100" height="18" rx="9" />
            <circle cx="120" cy="90" r="12" />
            <circle cx="200" cy="90" r="12" />
            <rect x="240" y="20" width="14" height="80" rx="6" />
            <rect x="266" y="20" width="14" height="80" rx="6" />
            <line x1="240" y1="38" x2="294" y2="38" />
          </svg>
        </div>

        {/* Gym film — muted, autoplaying, looping. Wired for the real
            filmed tour of this gym; until that footage exists the
            designed fallback frame above shows through. Faceless gym /
            equipment footage only — no people. */}
        <video
          className="absolute inset-0 w-full h-full object-cover"
          autoPlay
          muted
          loop
          playsInline
          aria-hidden="true"
        >
          <source src="/videos/azure-palms-gym-tour.mp4" type="video/mp4" />
        </video>

        {/* Dark gradient overlay so the hero text stays legible over the film */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/30 to-black/70"></div>

        {/* Hero content — the place's name, one calm sentence naming
            the program, the location line, and one quiet CTA */}
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-4 sm:px-6 pt-24 pb-28">
          <h1 className="font-heading text-5xl md:text-7xl font-bold text-white leading-tight mb-5 max-w-4xl">
            The Azure Palms Resort &amp; Residences
          </h1>
          <p className="text-white/90 text-xl md:text-[22px] leading-relaxed mb-5 max-w-2xl">
            Lift Here at The Azure Palms — the FL Best Trainer program: a
            serious gym, trainer-led classes at sunrise, and the Gulf beyond
            the palms.
          </p>
          <p className="text-white/85 text-[13px] md:text-sm font-heading font-semibold uppercase tracking-[0.18em] mb-12">
            Longboat Key, Florida
          </p>
          {/* The page's tracked booking CTA — the hero's one action */}
          <a
            href="https://example.com/azure-palms-book?ref=flbt"
            data-link-type="partner-booking-sample"
            className="inline-flex items-center justify-center bg-white text-navy-dark hover:bg-royal-light hover:text-navy-dark font-heading font-bold text-lg py-4 px-10 rounded-xl transition min-h-[56px]"
          >
            Check Availability
          </a>
        </div>

        {/* Discover — scroll cue to the first section below the fold.
            A slow breathing bob with a word beside the arrow; it fades
            out for good once the visitor scrolls, and is fully stilled
            for reduced-motion visitors. */}
        <a
          href="#gym"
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
      <div className="bg-accent-warning text-navy-dark">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-3 text-center">
          <p className="font-heading font-bold text-sm md:text-base tracking-wide uppercase">
            Example — a sample partner page for a fictional property
          </p>
        </div>
      </div>

      {/* Block 2 — The layout + equipment */}
      <section id="gym" className="py-16 md:py-20 bg-gray-lightest scroll-mt-20">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl mx-auto">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-navy mb-4">
              The Gym: Layout &amp; Equipment
            </h2>
            <p className="text-gray-dark text-lg leading-relaxed mb-10 max-w-3xl">
              About 3,200 square feet, measured and mapped by our team. This is
              the floor plan we program from — every zone below is a real part
              of the room.
            </p>

            <div className="grid md:grid-cols-2 gap-10 items-start">
              {/* Inline SVG floor map */}
              <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-4 sm:p-6">
                <svg
                  viewBox="0 0 800 500"
                  className="w-full h-auto"
                  role="img"
                  aria-label="Floor map of The Azure Palms gym showing the cardio row, strength zone, free-movement zone, and balance and mobility corner"
                >
                  {/* Room outline */}
                  <rect
                    x="10"
                    y="10"
                    width="780"
                    height="480"
                    rx="10"
                    fill="#F9FAFB"
                    stroke="#0A1A3F"
                    strokeWidth="3"
                  />

                  {/* Cardio row */}
                  <rect
                    x="20"
                    y="20"
                    width="760"
                    height="105"
                    rx="6"
                    fill="#DBEAFE"
                    stroke="#4169E1"
                    strokeWidth="2"
                  />
                  <text
                    x="36"
                    y="48"
                    fontSize="17"
                    fontWeight="700"
                    fill="#0A1A3F"
                  >
                    CARDIO ROW
                  </text>
                  <text x="36" y="72" fontSize="14" fill="#374561">
                    Treadmills ×4
                  </text>
                  <text x="230" y="72" fontSize="14" fill="#374561">
                    Ellipticals ×2
                  </text>
                  <text x="420" y="72" fontSize="14" fill="#374561">
                    Recumbent bikes ×2
                  </text>
                  <text x="640" y="72" fontSize="14" fill="#374561">
                    Rower
                  </text>
                  <text x="36" y="102" fontSize="13" fill="#516790">
                    Windows along the north wall
                  </text>

                  {/* Strength zone */}
                  <rect
                    x="20"
                    y="140"
                    width="370"
                    height="300"
                    rx="6"
                    fill="#E0E7FF"
                    stroke="#2A4BA8"
                    strokeWidth="2"
                  />
                  <text
                    x="36"
                    y="170"
                    fontSize="17"
                    fontWeight="700"
                    fill="#0A1A3F"
                  >
                    STRENGTH ZONE
                  </text>
                  <rect
                    x="36"
                    y="186"
                    width="160"
                    height="52"
                    rx="4"
                    fill="#FFFFFF"
                    stroke="#8A9FC1"
                  />
                  <text x="48" y="208" fontSize="13" fill="#0A1A3F">
                    Dumbbell rack
                  </text>
                  <text x="48" y="228" fontSize="13" fill="#516790">
                    5–75 lb
                  </text>
                  <rect
                    x="212"
                    y="186"
                    width="160"
                    height="52"
                    rx="4"
                    fill="#FFFFFF"
                    stroke="#8A9FC1"
                  />
                  <text x="224" y="208" fontSize="13" fill="#0A1A3F">
                    Cable crossover
                  </text>
                  <text x="224" y="228" fontSize="13" fill="#516790">
                    Cable station
                  </text>
                  <rect
                    x="36"
                    y="252"
                    width="160"
                    height="52"
                    rx="4"
                    fill="#FFFFFF"
                    stroke="#8A9FC1"
                  />
                  <text x="48" y="274" fontSize="13" fill="#0A1A3F">
                    Squat rack
                  </text>
                  <text x="48" y="294" fontSize="13" fill="#516790">
                    Smith machine
                  </text>
                  <rect
                    x="212"
                    y="252"
                    width="160"
                    height="52"
                    rx="4"
                    fill="#FFFFFF"
                    stroke="#8A9FC1"
                  />
                  <text x="224" y="274" fontSize="13" fill="#0A1A3F">
                    Leg press
                  </text>
                  <text x="224" y="294" fontSize="13" fill="#516790">
                    Plate-loaded
                  </text>
                  <rect
                    x="36"
                    y="318"
                    width="336"
                    height="52"
                    rx="4"
                    fill="#FFFFFF"
                    stroke="#8A9FC1"
                  />
                  <text x="48" y="340" fontSize="13" fill="#0A1A3F">
                    Adjustable benches ×3
                  </text>
                  <text x="48" y="360" fontSize="13" fill="#516790">
                    Along the west wall
                  </text>

                  {/* Free-movement zone */}
                  <rect
                    x="410"
                    y="140"
                    width="370"
                    height="165"
                    rx="6"
                    fill="#ECFDF5"
                    stroke="#10B981"
                    strokeWidth="2"
                  />
                  <text
                    x="426"
                    y="170"
                    fontSize="17"
                    fontWeight="700"
                    fill="#0A1A3F"
                  >
                    FREE-MOVEMENT ZONE
                  </text>
                  <text x="426" y="198" fontSize="14" fill="#374561">
                    Kettlebells · Resistance bands
                  </text>
                  <text x="426" y="224" fontSize="14" fill="#374561">
                    Mats · Foam rollers
                  </text>
                  <text x="426" y="262" fontSize="14" fill="#516790">
                    Open floor in the centre of the zone
                  </text>

                  {/* Balance & mobility corner */}
                  <rect
                    x="410"
                    y="320"
                    width="370"
                    height="120"
                    rx="6"
                    fill="#FEF3C7"
                    stroke="#F59E0B"
                    strokeWidth="2"
                  />
                  <text
                    x="426"
                    y="350"
                    fontSize="17"
                    fontWeight="700"
                    fill="#0A1A3F"
                  >
                    BALANCE &amp; MOBILITY CORNER
                  </text>
                  <text x="426" y="378" fontSize="14" fill="#374561">
                    Balance pads · Stability balls
                  </text>
                  <text x="426" y="404" fontSize="14" fill="#374561">
                    Stretch station
                  </text>

                  {/* Entrance */}
                  <rect
                    x="330"
                    y="452"
                    width="140"
                    height="26"
                    rx="4"
                    fill="#0A1A3F"
                  />
                  <text
                    x="400"
                    y="470"
                    fontSize="13"
                    fontWeight="700"
                    fill="#FFFFFF"
                    textAnchor="middle"
                  >
                    ENTRANCE
                  </text>
                </svg>
                <p className="text-gray-dark text-sm mt-4 text-center">
                  Sample floor map — a real partner page shows the
                  property&apos;s laser-measured gym.
                </p>
              </div>

              {/* Equipment list beside the map */}
              <div className="grid sm:grid-cols-2 gap-6">
                {equipmentZones.map((zone) => (
                  <div
                    key={zone.name}
                    className="bg-white rounded-2xl border border-navy-100 shadow-sm p-6"
                  >
                    <h3 className="font-heading text-xl font-bold text-navy mb-4">
                      {zone.name}
                    </h3>
                    <ul className="space-y-2">
                      {zone.items.map((item) => (
                        <li
                          key={item}
                          className="flex items-start text-gray-darkest"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className="w-5 h-5 text-royal mr-2 mt-0.5 flex-shrink-0"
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
          </div>
        </div>
      </section>

      {/* Block 3 — A sample workout generated from this gym's list */}
      <section className="py-16 md:py-20 bg-white">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-navy mb-4">
              A Sample Workout, Built for This Gym
            </h2>
            <p className="text-gray-dark text-lg leading-relaxed mb-10">
              Every movement below uses only equipment in this room, in the
              order you would walk it. This is the route — members get the full
              workout built for this gym in the program.
            </p>

            <ol className="space-y-4">
              {workoutRoute.map((item, index) => (
                <li
                  key={item.movement}
                  className="flex items-start bg-gray-lightest border border-navy-100 rounded-2xl p-5"
                >
                  <span className="flex-shrink-0 w-10 h-10 rounded-full bg-navy text-white font-heading font-bold flex items-center justify-center mr-4">
                    {index + 1}
                  </span>
                  <span>
                    <span className="block text-gray-dark text-sm mb-1">
                      {item.step}
                    </span>
                    <span className="block font-heading text-xl font-bold text-navy">
                      {item.movement}
                    </span>
                    <span className="block text-gray-dark mt-1">
                      Equipment: {item.equipment}
                    </span>
                  </span>
                </li>
              ))}
            </ol>

            <p className="text-gray-dark text-base leading-relaxed mt-8">
              Members get the full workout built for this gym in the program —
              this sample shows the route only.
            </p>
          </div>
        </div>
      </section>

      {/* Block 4 — About the place (invented copy, in the place's voice) */}
      <section className="py-16 md:py-20 bg-gray-lightest">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-navy mb-6">
              About The Azure Palms
            </h2>
            <div className="space-y-5 text-gray-darkest text-lg leading-relaxed">
              <p>
                The Azure Palms sits behind the dunes on a quiet stretch of
                Gulf shoreline, where the mornings start with coffee on the
                terrace and the water is the first thing you see from almost
                every room. Our residences and guest suites were built for
                people who come to slow down — wide verandas, shaded palms, and
                a beach path that starts at the back gate.
              </p>
              <p>
                Days here are simple on purpose. Swim in the Gulf or the
                courtyard pool, take the shuttle into the village for lunch,
                and end the evening on the sunset deck. Our fitness room looks
                out over the palms, so keeping up your routine on holiday never
                feels like leaving the holiday.
              </p>
              <p>
                Whether you stay for a week or own a residence and stay for the
                season, our small team knows your name by the second day — and
                the beach is never more than a short walk from your door.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Block 5 — The one primary CTA */}
      <section className="py-16 md:py-20 bg-navy">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-white mb-4">
              Stay at The Azure Palms
            </h2>
            <p className="text-white/80 text-lg leading-relaxed mb-10">
              Book direct with the property, and your training program is
              already matched to the gym waiting for you there.
            </p>
            <a
              href="https://example.com/azure-palms-book?ref=flbt"
              data-link-type="partner-booking-sample"
              className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-10 rounded-xl transition min-h-[56px]"
            >
              Book your stay at The Azure Palms
            </a>
            <p className="text-white/50 text-sm mt-5">
              This button uses the place&apos;s own tracked booking link
              (sample — placeholder link).
            </p>
          </div>
        </div>
      </section>

      {/* Small print */}
      <section className="py-8 bg-navy-dark">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <p className="text-white/50 text-sm text-center max-w-3xl mx-auto">
            The Azure Palms Resort &amp; Residences is a fictional property
            created to show partner businesses what their page will look like.
          </p>
        </div>
      </section>
    </div>
  );
}
