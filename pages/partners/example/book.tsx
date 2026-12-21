import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";

// Example booking page for the specimen partner page — it has two jobs.
//
// First, it is where the "Go Lift Here" button lands: on a live partner
// page that button is the place's OWN tracked booking link, and the
// booking happens on the property's own page. The Azure Palms is
// fictional, so this page stands in for that arrival and shows the
// tracked click landing, reference and all.
//
// Second — because the people viewing this specimen are businesses, not
// guests — this page sells the business model to them: you clicked that
// button exactly as your guests will; here is what the program does for
// the property, and where to see the full picture.
export default function ExampleBookingPage() {
  const router = useRouter();
  const ref = typeof router.query.ref === "string" ? router.query.ref : null;

  return (
    <div className="min-h-screen bg-navy-dark flex flex-col">
      <Head>
        <title>SAMPLE — Book your stay | The Azure Palms Resort &amp; Residences</title>
        <meta
          name="description"
          content="An example booking page for the specimen partner page: the tracked arrival from the Go Lift Here button, and the business model for properties interested in the program."
        />
      </Head>

      <main className="flex-1 px-4 sm:px-6 py-20">
        <div className="max-w-xl mx-auto text-center">
          <p className="text-white/60 text-[13px] font-heading font-semibold uppercase tracking-[0.18em] mb-5">
            Example booking page
          </p>
          <h1 className="font-heading text-4xl md:text-5xl font-bold text-white leading-tight mb-5">
            The Azure Palms Resort &amp; Residences
          </h1>
          <p className="text-white/85 text-lg leading-relaxed mb-8">
            This is where the button lands. On a live partner page, this is
            the property&apos;s own booking page — the button is simply the
            property&apos;s tracked booking link, and the booking itself
            happens here, with the property.
          </p>

          <div className="bg-white/10 border border-white/15 rounded-2xl px-6 py-5 mb-14 text-left">
            <p className="text-white/70 text-sm font-heading font-semibold uppercase tracking-[0.14em] mb-2">
              How your click arrived
            </p>
            <p className="text-white text-base leading-relaxed">
              Tracking reference:{" "}
              <span className="font-bold">
                {ref ? `ref=${ref}` : "no reference on this visit"}
              </span>
            </p>
            <p className="text-white/70 text-sm leading-relaxed mt-2">
              FL Best Trainer counts this click. It never sees or counts the
              booking — the property reports its own bookings.
            </p>
          </div>
        </div>

        {/* The sell to the business viewing the specimen */}
        <div className="max-w-2xl mx-auto bg-white rounded-2xl px-6 sm:px-10 py-10 text-center shadow-xl">
          <p className="text-royal text-[13px] font-heading font-semibold uppercase tracking-[0.18em] mb-4">
            For the business reading this
          </p>
          <h2 className="font-heading text-3xl font-bold text-navy leading-tight mb-4">
            You just did what your guests will do
          </h2>
          <p className="text-gray-dark text-lg leading-relaxed mb-6">
            Go Lift Here puts FL Best Trainer&apos;s classes in your gym —
            free to your guests, run end to end by our trainers, and
            promoted to our members, who choose where to stay by where they
            can keep training. Your gym stops being a cost on the floor
            plan and starts being a reason people book — and book again.
          </p>
          <p className="text-gray-dark text-lg leading-relaxed mb-8">
            The math, on an example property: at 200 rooms and Sarasota
            County&apos;s average rate, one set of classes — twelve a week
            — pays for itself if it brings roughly{" "}
            <strong className="text-navy">
              three extra week-long bookings a week
            </strong>{" "}
            that wouldn&apos;t have happened otherwise. Two two-week
            bookings do it. One monthly booking nearly does it alone.
          </p>
          <Link
            href="/partners/for-businesses"
            className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-10 rounded-xl transition min-h-[56px]"
          >
            See how it works for your business
          </Link>
          <p className="mt-6">
            <Link
              href="/partners/example"
              className="text-royal font-heading font-semibold hover:underline"
            >
              Back to the partner page
            </Link>
          </p>
        </div>
      </main>

      <footer className="py-8 px-4">
        <p className="text-white/40 text-sm text-center max-w-2xl mx-auto">
          The Azure Palms Resort &amp; Residences is a fictional property
          created to show partner businesses what their page will look like.
        </p>
      </footer>
    </div>
  );
}
