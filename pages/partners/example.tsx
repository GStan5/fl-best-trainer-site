import Head from "next/head";
import Layout from "../../components/Layout";

// Specimen partner page for a FICTIONAL property. Everything about
// The Azure Palms Resort & Residences is invented to show partner
// businesses what their own page will look like. No stock photos of
// people are used anywhere on this page — gradients and SVG only.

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
  return (
    <Layout>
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

      {/* Example banner — this page is a labelled sample */}
      <div className="pt-24 md:pt-28">
        <div className="bg-accent-warning text-navy-dark">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-3 text-center">
            <p className="font-heading font-bold text-sm md:text-base tracking-wide uppercase">
              Example — a sample partner page for a fictional property
            </p>
          </div>
        </div>
      </div>

      {/* Block 1 — Hero led by the gym tour film */}
      <section className="pb-16 md:pb-20 pt-10 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-navy-dark via-navy to-navy-light z-0"></div>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="max-w-4xl mx-auto text-center">
            <p className="text-royal-light font-heading font-semibold tracking-wide uppercase text-sm mb-4">
              Partner Gym — Longboat Key, Florida (fictional)
            </p>
            <h1 className="font-heading text-4xl md:text-5xl font-bold text-white mb-5 leading-tight">
              The Azure Palms Resort &amp; Residences
            </h1>
            <p className="text-white/80 text-lg md:text-xl mb-10 leading-relaxed">
              Train in a gym that was measured, mapped, and programmed for —
              every workout in the program is built around the exact equipment
              in this room.
            </p>
          </div>

          {/* Gym tour film placeholder — footage goes here, no people shown */}
          <div className="max-w-4xl mx-auto">
            <div className="relative aspect-video rounded-2xl overflow-hidden border border-white/15 bg-gradient-to-br from-navy-light via-royal-dark to-navy-dark shadow-xl shadow-black/40 flex flex-col items-center justify-center">
              {/* Faceless equipment motif: simple SVG line shapes */}
              <svg
                viewBox="0 0 320 120"
                className="w-56 md:w-72 text-white/25 mb-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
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
              <span className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-royal hover:bg-royal-dark transition mb-5">
                <svg
                  viewBox="0 0 24 24"
                  className="w-9 h-9 text-white ml-1"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
              <p className="text-white font-heading font-semibold text-lg px-6 text-center">
                Gym tour film — footage placeholder
              </p>
              <p className="text-white/60 text-sm mt-2 px-6 text-center">
                On a real partner page, this is the filmed tour of the
                property&apos;s own gym.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Block 2 — The layout + equipment */}
      <section className="py-16 md:py-20 bg-gray-lightest">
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
    </Layout>
  );
}
