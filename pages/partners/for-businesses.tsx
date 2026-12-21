import Head from "next/head";
import Link from "next/link";
import Layout from "../../components/Layout";

// Selling page for business owners (resorts / condo communities with
// gyms on or near Longboat Key). Every statistic on this page is a
// published figure, printed with its source next to it. No results,
// testimonials, or booking numbers are invented — this is a new program.

const headlineStats = [
  {
    figure: "58.9%",
    label:
      "of Sarasota County paid-lodging rooms were occupied in FY2026, at a $304.91 average daily rate. Four in ten room-nights went unsold.",
    source: "Visit Sarasota County, FY2026 Economic Impact Report",
  },
  {
    figure: "81.5% vs 46.1%",
    label:
      "occupied in March 2026 versus August 2026. The seasonal swing is the problem — the slow months are very slow.",
    source: "Visit Sarasota County, monthly research",
  },
  {
    figure: "≈$634M",
    label:
      "of room revenue sat unsold in FY2026 — about 2.08 million county room-nights stood empty.",
    source:
      "Calculated from Visit Sarasota County's published occupancy, room-nights and ADR figures",
  },
  {
    figure: "92%",
    label:
      "of affluent travelers will spend extra for a wellness-focused stay, and 72% are more likely to book a property with specialised wellness amenities.",
    source:
      "ILTM / Altiant / Hyatt, Buzz vs. Reality, Dec 2024 — survey of 800 verified affluent travellers",
  },
];

const moreStats = [
  {
    figure: "33.7% vs 57.5%",
    text: "Vacation rentals ran 33.7% occupied in October 2025, versus hotels at 57.5% in the same month.",
    source: "Visit Sarasota County, October 2025 Visitor Profile Dashboard",
  },
  {
    figure: "68.4% are 65+",
    text: "68.4% of Longboat Key residents are 65 or older, and the median household income is $158,030.",
    source: "US Census Bureau, ACS 2020–2024",
  },
  {
    figure: "175% more",
    text: "Domestic wellness tourists spend 175% more per trip than the typical tourist.",
    source: "Global Wellness Institute",
  },
  {
    figure: "56% — $10.7 trillion",
    text: "Households aged 50+ account for 56% of all US consumer spending — $10.7 trillion.",
    source: "AARP, Longevity Economy Outlook 2026",
  },
  {
    figure: "+8.6% in 2025",
    text: "Fitness-facility members aged 65+ grew 8.6% in 2025 — the fastest growth of any age group.",
    source: "Health & Fitness Association, 2026 US Health & Fitness Consumer Report",
  },
];

const emptyGymStats = [
  {
    figure: "46% expect to — 22% do",
    text: "46% of hotel guests arrive expecting to use the gym; only 22% actually do. The room wins the booking, then sits there.",
    source:
      "Cornell Center for Hospitality Research — 782 guests at 33 hotels, surveyed before and after their stays",
  },
  {
    figure: "7% daily — ~45% almost never",
    text: "In residential communities, only 7% of residents with an on-site gym use it daily, and about 45% use it less than once a month or never.",
    source:
      "NMHC / Grace Hill, 2024 Renter Preferences Survey — more than 172,000 renters",
  },
];

const whatWeDo = [
  {
    title: "We come to you",
    text: "Our team visits the property once, by appointment. We laser-measure the gym and record every piece of equipment in it.",
  },
  {
    title: "We film and photograph the gym",
    text: "We shoot the tour film and photos of your actual gym — the room your guests will train in, not a stock room somewhere else.",
  },
  {
    title: "We build your page",
    text: "Your property gets its own page: the film, the floor map, the equipment list, and your place in your own voice. You approve it before it goes anywhere.",
  },
  {
    title: "We map our program to your equipment",
    text: "Every workout in our program is matched to the exact equipment in your gym, so a member can follow their program in your room, start to finish.",
  },
  {
    title: "Members book through your link",
    text: "Our members are routed to book through your property's own tracked link, so every booking the page produces shows up in your numbers.",
  },
  {
    title: "You do nothing else",
    text: "We write, build, and maintain everything. Zero work for the property after the visit and the page approval.",
  },
];

const tiers = [
  {
    name: "Measure",
    price: "$3,000",
    perSqFt: "+ $0.40 per sq ft above 2,000 sq ft",
    includes:
      "Laser measurement, verified floor map, full equipment inventory, and your partner page.",
    example: "$4,200",
  },
  {
    name: "Showcase",
    price: "$5,000",
    perSqFt: "+ $0.60 per sq ft above 2,000 sq ft",
    includes: "Everything in Measure, plus edited video and photo production of your gym.",
    example: "$6,800",
  },
  {
    name: "Full Production",
    price: "$7,500",
    perSqFt: "+ $0.85 per sq ft above 2,000 sq ft",
    includes: "Everything in Showcase, plus 3D and the full content package.",
    example: "$10,050",
  },
];

const questions = [
  {
    q: "Does it actually work?",
    a: [
      "Honestly: this is a new program, and we will not invent results. There are no partner results to show you yet.",
      "What exists today is the published market data above — the guest segment, the vacancy, and the spend — and our existing training business: FL Best Trainer, in-person training and classes for older adults on Longboat Key, rated 5.0 stars on Google.",
      "Every partner gets tracked links, so results are measured in your own booking numbers, and partners see the numbers with us.",
      "We don't promise a number of bookings. We build the page, run the funnel, and count everything with you.",
    ],
  },
  {
    q: "What does it require of me?",
    a: [
      "Literally nothing beyond approving the page and giving our crew access for one scheduled visit. We measure, film, write, build, and maintain.",
      "A property can start as early as tomorrow — the first step is the application.",
    ],
  },
  {
    q: "What does it cost?",
    a: [
      "One production fee, priced by your gym's measured area — see the pricing section above. There is no revenue share on the partnership itself.",
    ],
  },
  {
    q: "What if it doesn't work for us?",
    a: [
      "The page and the content are yours — they come from the production you bought. There is no long-term lock-in on the partnership.",
      "The tracked numbers make the result plain either way. If the members don't come, you have lost a one-time production fee — not a contract.",
    ],
  },
];

export default function ForBusinesses() {
  return (
    <Layout>
      <Head>
        <title>For Businesses — Partner With FL Best Trainer</title>
        <meta
          name="description"
          content="Own a resort or condo community with a gym on or near Longboat Key? We turn your gym into the reason a whole new kind of guest books — and we do all the work."
        />
      </Head>

      {/* Hero */}
      <section className="pt-28 pb-16 md:pt-36 md:pb-20 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-navy-dark via-navy to-navy-light z-0"></div>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="max-w-3xl mx-auto text-center">
            <p className="text-royal-light font-heading font-semibold tracking-wide uppercase text-sm mb-4">
              For resorts &amp; condo communities with a gym
            </p>
            <h1 className="font-heading text-4xl md:text-5xl font-bold text-white mb-5 leading-tight">
              Your Gym Could Be the Reason a Whole New Kind of Guest{" "}
              <span className="text-royal-light">Books Your Property</span>
            </h1>
            <p className="text-white/80 text-lg md:text-xl mb-10 leading-relaxed">
              If you own or run a resort or condo community with a gym on or
              near Longboat Key: we turn your gym into the reason a whole new
              kind of guest books — and we do all the work.
            </p>
            <Link
              href="/partners/example"
              className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px]"
            >
              See what your page would look like
            </Link>
            <p className="text-white/50 text-sm mt-4">
              That link opens a sample page for a fictional property.
            </p>
          </div>
        </div>
      </section>

      {/* What the empty gym costs */}
      <section className="py-16 md:py-20 bg-white">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl mx-auto">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-navy mb-4">
              What the Empty Gym Costs
            </h2>
            <p className="text-gray-dark text-lg leading-relaxed mb-10 max-w-3xl">
              The gym is already built, and the space is already paid for. The
              question is what an unorganized room returns for it. Here is the
              published picture — an industry adviser&apos;s modelled estimate
              and the usage surveys, each with its source printed beside it.
            </p>

            {/* The cost, per year and per month */}
            <div className="bg-navy rounded-2xl p-6 sm:p-8 mb-6">
              <div className="grid sm:grid-cols-2 gap-6 text-center mb-6">
                <div className="bg-white/[0.06] border border-white/10 rounded-xl p-6">
                  <p className="text-white/70 text-sm font-heading font-semibold uppercase tracking-wide mb-2">
                    Per year
                  </p>
                  <p className="font-heading text-4xl md:text-5xl font-bold text-white">
                    ≈$100,000
                  </p>
                </div>
                <div className="bg-white/[0.06] border border-white/10 rounded-xl p-6">
                  <p className="text-white/70 text-sm font-heading font-semibold uppercase tracking-wide mb-2">
                    Per month
                  </p>
                  <p className="font-heading text-4xl md:text-5xl font-bold text-white">
                    ≈$8,300
                  </p>
                </div>
              </div>
              <p className="text-white/80 leading-relaxed mb-4">
                That is the opportunity cost Cushman &amp; Wakefield&apos;s
                head of hospitality research calculates for a typical 200-room
                hotel&apos;s gym — the guest rooms the same space could be —
                on the assumption that only about 20% of guests ever use the
                gym. The monthly figure is that annual estimate divided by
                twelve. It is a modelled estimate for a typical property, not
                a measurement of yours.
              </p>
              <p className="text-white/50 text-sm">
                Source: Cushman &amp; Wakefield, modelled estimate reported by
                Hospitality Net, July 2026
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-6 mb-14">
              {emptyGymStats.map((stat) => (
                <div
                  key={stat.figure}
                  className="bg-gray-lightest rounded-2xl border border-navy-100 p-6 sm:p-8"
                >
                  <p className="font-heading text-3xl md:text-4xl font-bold text-royal mb-3">
                    {stat.figure}
                  </p>
                  <p className="text-gray-darkest text-base leading-relaxed mb-4">
                    {stat.text}
                  </p>
                  <p className="text-gray-dark text-sm">
                    Source: {stat.source}
                  </p>
                </div>
              ))}
            </div>

            <h3 className="font-heading text-2xl md:text-3xl font-bold text-navy mb-4">
              What Changes When the Gym Runs a Program
            </h3>
            <p className="text-gray-dark text-lg leading-relaxed mb-8 max-w-3xl">
              The same industry data, from the other side: properties whose
              wellness offering is a real operation — programmed and used, not
              just a room with a key card — against properties with none.
            </p>

            <div className="bg-gray-lightest rounded-2xl border border-navy-100 p-6 sm:p-8 mb-10">
              <p className="font-heading text-4xl md:text-5xl font-bold text-royal mb-3">
                108% more
              </p>
              <p className="text-gray-darkest text-base leading-relaxed mb-4">
                Total revenue per available room at hotels with a major
                wellness operation, compared with hotels with no wellness
                offering — across more than 11,000 hotels&apos; actual
                profit-and-loss data. Two fences, printed with the figure: this
                is revenue per room, not occupancy; and &ldquo;wellness&rdquo;
                in this dataset is broadly defined, including spa and leisure
                revenue. It is not a promise about any one property — it is
                the size of the gap the largest dataset in the industry
                measures.
              </p>
              <p className="text-gray-dark text-sm">
                Source: RLA Global × HotStats, Wellness Real Estate Report,
                2024 data
              </p>
            </div>

            <p className="text-gray-darkest text-lg leading-relaxed max-w-3xl">
              Your gym&apos;s number will be your own — no national figure can
              stand in for it. The arithmetic is simple: what the room costs
              you in a year, divided by how many people actually walk into it.
              The pricing further down this page is worked out the same way,
              in the open — and when you apply, we run these numbers on your
              gym&apos;s actual figures, with you.
            </p>
          </div>
        </div>
      </section>

      {/* The empty-room problem, in published numbers */}
      <section className="py-16 md:py-20 bg-gray-lightest">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl mx-auto">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-navy mb-4">
              The Empty-Room Problem, in Published Numbers
            </h2>
            <p className="text-gray-dark text-lg leading-relaxed mb-10 max-w-3xl">
              These are published figures, with the source printed next to each
              one. They describe the rooms standing empty — and the guests who
              spend the most to fill them.
            </p>

            <div className="grid sm:grid-cols-2 gap-6 mb-10">
              {headlineStats.map((stat) => (
                <div
                  key={stat.figure}
                  className="bg-white rounded-2xl border border-navy-100 shadow-sm p-6 sm:p-8"
                >
                  <p className="font-heading text-4xl md:text-5xl font-bold text-royal mb-3">
                    {stat.figure}
                  </p>
                  <p className="text-gray-darkest text-base leading-relaxed mb-4">
                    {stat.label}
                  </p>
                  <p className="text-gray-dark text-sm">
                    Source: {stat.source}
                  </p>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-6 sm:p-8">
              <ul className="divide-y divide-navy-100">
                {moreStats.map((stat) => (
                  <li key={stat.figure} className="py-5 first:pt-0 last:pb-0">
                    <p className="font-heading text-2xl font-bold text-navy mb-1">
                      {stat.figure}
                    </p>
                    <p className="text-gray-darkest text-base leading-relaxed">
                      {stat.text}
                    </p>
                    <p className="text-gray-dark text-sm mt-1">
                      Source: {stat.source}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* What we do */}
      <section className="py-16 md:py-20 bg-white">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl mx-auto">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-navy mb-4">
              What We Do
            </h2>
            <p className="text-gray-dark text-lg leading-relaxed mb-10 max-w-3xl">
              One visit from our crew. After that, the work is ours — the
              property approves the page, and we do everything else.
            </p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {whatWeDo.map((step, index) => (
                <div
                  key={step.title}
                  className="bg-gray-lightest border border-navy-100 rounded-2xl p-6"
                >
                  <span className="inline-flex w-10 h-10 rounded-full bg-navy text-white font-heading font-bold items-center justify-center mb-4">
                    {index + 1}
                  </span>
                  <h3 className="font-heading text-xl font-bold text-navy mb-2">
                    {step.title}
                  </h3>
                  <p className="text-gray-dark leading-relaxed">{step.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section className="py-16 md:py-20 bg-gray-lightest">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl mx-auto">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-navy mb-4">
              Pricing
            </h2>
            <p className="text-gray-dark text-lg leading-relaxed mb-10 max-w-3xl">
              A one-time production fee, priced by your gym&apos;s measured
              area. The first 2,000 sq ft are included in every tier.
            </p>

            <div className="grid md:grid-cols-3 gap-6 mb-10">
              {tiers.map((tier) => (
                <div
                  key={tier.name}
                  className="bg-white rounded-2xl border border-navy-100 shadow-sm p-6 sm:p-8 flex flex-col"
                >
                  <h3 className="font-heading text-xl font-bold text-navy mb-2 uppercase tracking-wide">
                    {tier.name}
                  </h3>
                  <p className="font-heading text-4xl font-bold text-royal mb-1">
                    {tier.price}
                  </p>
                  <p className="text-gray-dark text-sm mb-5">{tier.perSqFt}</p>
                  <p className="text-gray-darkest leading-relaxed flex-1">
                    {tier.includes}
                  </p>
                </div>
              ))}
            </div>

            {/* Worked example */}
            <div className="bg-navy rounded-2xl p-6 sm:p-8 mb-8">
              <h3 className="font-heading text-2xl font-bold text-white mb-4">
                Worked example: a 5,000 sq ft gym
              </h3>
              <div className="grid sm:grid-cols-3 gap-4 text-center">
                {tiers.map((tier) => (
                  <div
                    key={tier.name}
                    className="bg-white/[0.06] border border-white/10 rounded-xl p-5"
                  >
                    <p className="text-white/70 text-sm font-heading font-semibold uppercase tracking-wide mb-2">
                      {tier.name}
                    </p>
                    <p className="font-heading text-3xl font-bold text-white">
                      {tier.example}
                    </p>
                  </div>
                ))}
              </div>
              <p className="text-white/60 text-sm mt-5">
                5,000 sq ft means 3,000 sq ft above the included 2,000 sq ft,
                charged at the tier&apos;s per-square-foot rate.
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-6 sm:p-8">
              <ul className="space-y-3 text-gray-darkest leading-relaxed">
                <li className="flex items-start">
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
                  <span>
                    Travel is included within 50 miles of Longboat Key —
                    $2.00/mile beyond that.
                  </span>
                </li>
                <li className="flex items-start">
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
                  <span>
                    Changed your gym later? A refresh visit is $1,500,
                    including 1,000 sq ft of changed area.
                  </span>
                </li>
                <li className="flex items-start">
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
                  <span>
                    No revenue share on the partnership itself — the fee above
                    is the whole price of the production.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Answers to Your Questions */}
      <section className="py-16 md:py-20 bg-white">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-navy mb-10">
              Answers to Your Questions
            </h2>
            <div className="space-y-8">
              {questions.map((item) => (
                <div
                  key={item.q}
                  className="bg-gray-lightest border border-navy-100 rounded-2xl p-6 sm:p-8"
                >
                  <h3 className="font-heading text-2xl font-bold text-navy mb-4">
                    {item.q}
                  </h3>
                  <div className="space-y-3">
                    {item.a.map((paragraph) => (
                      <p
                        key={paragraph}
                        className="text-gray-darkest text-lg leading-relaxed"
                      >
                        {paragraph}
                      </p>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-16 md:py-20 bg-navy">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-white mb-4">
              Start With the Application
            </h2>
            <p className="text-white/80 text-lg leading-relaxed mb-10">
              Applying costs nothing and takes a few minutes. We review every
              application personally.
            </p>
            <Link
              href="/partners/apply"
              className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-10 rounded-xl transition min-h-[56px]"
            >
              Apply to become a partner
            </Link>
          </div>
        </div>
      </section>
    </Layout>
  );
}
