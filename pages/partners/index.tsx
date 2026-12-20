import Head from "next/head";
import Link from "next/link";
import Layout from "../../components/Layout";

// Landing page for the FL Best Trainer Partner Program itself.
// It explains what the program is and routes visitors to two doors:
// the example partner page (what a partner's page looks like) and the
// for-businesses page (how it works, pricing, answers, apply).
// Every statistic here is a published figure with its source printed
// beside it. No results or booking numbers are invented — this is a
// new program.

const proofStats = [
  {
    figure: "58.9%",
    label:
      "of Sarasota County paid-lodging rooms were occupied in FY2026, at a $304.91 average daily rate. Four in ten room-nights went unsold.",
    source: "Visit Sarasota County, FY2026 Economic Impact Report",
  },
  {
    figure: "81.5% vs 46.1%",
    label:
      "occupied in March 2026 versus August 2026. The seasonal swing is wide — the slow months are very slow.",
    source: "Visit Sarasota County, monthly research",
  },
  {
    figure: "68.4% are 65+",
    label:
      "68.4% of Longboat Key residents are 65 or older — one of the oldest resident bases in America.",
    source: "US Census Bureau, American Community Survey 2020–2024",
  },
  {
    figure: "$158,030",
    label:
      "is the median household income in Longboat Key — roughly double the US median of $80,734.",
    source: "US Census Bureau, American Community Survey 2020–2024",
  },
];

const whoItsFor = [
  {
    title: "Resorts & hotels",
    text: "A gym your guests can actually train in — with a program built for it — becomes a reason to book your rooms, especially in the slow months.",
  },
  {
    title: "Condo complexes & HOAs",
    text: "Your residents get workouts built for the gym they already pay for, and your building gets a page that shows the gym off to the next buyer or renter.",
  },
  {
    title: "Vacation-rental managers",
    text: "Units in buildings running the program stand out to the guests who stay longest — and every booking through the page is tracked.",
  },
  {
    title: "Clubs",
    text: "Members get programming matched to your floor, and the club gets a showcase page that turns its gym into a selling point, not a cost line.",
  },
];

export default function Partners() {
  return (
    <Layout>
      <Head>
        <title>Partner Program — FL Best Trainer</title>
        <meta
          name="description"
          content="The FL Best Trainer Partner Program: we map your gym, build your guests' and residents' workouts for your floor, and route our members to you — tracked, so every booking is provable."
        />
      </Head>

      {/* Hero — what it is */}
      <section className="pt-28 pb-16 md:pt-36 md:pb-20 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-navy-dark via-navy to-navy-light z-0"></div>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="max-w-3xl mx-auto text-center">
            <p className="text-royal-light font-heading font-semibold tracking-wide uppercase text-sm mb-4">
              The FL Best Trainer Partner Program
            </p>
            <h1 className="font-heading text-4xl md:text-5xl font-bold text-white mb-5 leading-tight">
              Your Gym, Mapped. Your Guests,{" "}
              <span className="text-royal-light">Training. Bookings You Can Prove.</span>
            </h1>
            <p className="text-white/80 text-lg md:text-xl mb-10 leading-relaxed">
              The FL Best Trainer Partner Program is simple: we map your gym,
              build your guests&apos; and residents&apos; workouts for your
              floor, and route our members to you — tracked, so every booking
              is provable.
            </p>
          </div>
        </div>
      </section>

      {/* The two doors — the page's main action */}
      <section className="py-16 md:py-20 bg-gray-lightest">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl mx-auto">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-navy mb-4 text-center">
              Two Ways In
            </h2>
            <p className="text-gray-dark text-lg leading-relaxed mb-10 max-w-3xl mx-auto text-center">
              See what a partner page looks like, or read how the program
              works, what it costs, and how to apply.
            </p>

            <div className="grid md:grid-cols-2 gap-6">
              {/* Door A — See it */}
              <div className="bg-white rounded-2xl border border-navy-100 shadow-sm p-6 sm:p-8 flex flex-col">
                <p className="text-royal font-heading font-semibold tracking-wide uppercase text-sm mb-3">
                  See It
                </p>
                <h3 className="font-heading text-2xl md:text-3xl font-bold text-navy mb-3">
                  What Your Place&apos;s Page Would Look Like
                </h3>
                <p className="text-gray-darkest text-base leading-relaxed mb-8 flex-1">
                  A full sample partner page for a fictional property: the gym
                  film, the floor map, the equipment list, and a workout built
                  for that exact room — the same page your property would get.
                </p>
                <Link
                  href="/partners/example"
                  className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px]"
                >
                  See the example page
                </Link>
                <p className="text-gray-dark text-sm mt-4">
                  That link opens a sample page for a fictional property.
                </p>
              </div>

              {/* Door B — For businesses */}
              <div className="bg-navy rounded-2xl shadow-sm p-6 sm:p-8 flex flex-col">
                <p className="text-royal-light font-heading font-semibold tracking-wide uppercase text-sm mb-3">
                  For Businesses
                </p>
                <h3 className="font-heading text-2xl md:text-3xl font-bold text-white mb-3">
                  How It Works, Pricing, Answers, Apply
                </h3>
                <p className="text-white/80 text-base leading-relaxed mb-8 flex-1">
                  What we do on our one visit, what it costs, the answers to
                  the questions every owner asks — and the application to
                  start.
                </p>
                <Link
                  href="/partners/for-businesses"
                  className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-8 rounded-xl transition min-h-[56px]"
                >
                  Read how it works
                </Link>
                <p className="text-white/60 text-sm mt-4">
                  Applying costs nothing and takes a few minutes.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Who it's for */}
      <section className="py-16 md:py-20 bg-white">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl mx-auto">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-navy mb-4">
              Who It&apos;s For
            </h2>
            <p className="text-gray-dark text-lg leading-relaxed mb-10 max-w-3xl">
              Any place with a gym and guests, residents, or members who would
              use it more if the workouts were built for that room.
            </p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {whoItsFor.map((item) => (
                <div
                  key={item.title}
                  className="bg-gray-lightest border border-navy-100 rounded-2xl p-6"
                >
                  <h3 className="font-heading text-xl font-bold text-navy mb-2">
                    {item.title}
                  </h3>
                  <p className="text-gray-dark leading-relaxed">{item.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Proof strip — published figures only, sources printed */}
      <section className="py-16 md:py-20 bg-gray-lightest">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-6xl mx-auto">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-navy mb-4">
              Why Here, in Published Numbers
            </h2>
            <p className="text-gray-dark text-lg leading-relaxed mb-10 max-w-3xl">
              This is a new program, so there are no partner results to show —
              and we won&apos;t invent any. What exists today is the published
              market data: rooms standing empty, in a place where the people
              who live and stay are exactly the people who train.
            </p>

            <div className="grid sm:grid-cols-2 gap-6">
              {proofStats.map((stat) => (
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
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-16 md:py-20 bg-navy">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="font-heading text-3xl md:text-4xl font-bold text-white mb-4">
              Start With the Example
            </h2>
            <p className="text-white/80 text-lg leading-relaxed mb-10">
              The fastest way to understand the program is to look at the page
              your property would get.
            </p>
            <Link
              href="/partners/example"
              className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-10 rounded-xl transition min-h-[56px]"
            >
              See what your page would look like
            </Link>
          </div>
        </div>
      </section>
    </Layout>
  );
}
