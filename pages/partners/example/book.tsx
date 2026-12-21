import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";

// Sample booking destination for the specimen partner page.
//
// On a live partner page, the "Go Lift Here" button is the place's OWN
// tracked booking link: it leaves FL Best Trainer's site and lands on
// the property's own booking page, carrying the tracking reference with
// it (that tracked click is the only thing FL counts — never the
// booking itself). The Azure Palms is fictional, so this page stands in
// for the property's booking page on the preview: it shows the click
// arriving, with its reference, exactly as a real booking page would
// receive it.
export default function SampleBookingPage() {
  const router = useRouter();
  const ref = typeof router.query.ref === "string" ? router.query.ref : null;

  return (
    <div className="min-h-screen bg-navy-dark flex flex-col">
      <Head>
        <title>SAMPLE — Book your stay | The Azure Palms Resort &amp; Residences</title>
        <meta
          name="description"
          content="A sample booking page standing in for a partner property's own booking page, showing the tracked arrival from the partner page."
        />
      </Head>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-20">
        <div className="max-w-xl w-full text-center">
          <p className="text-white/60 text-[13px] font-heading font-semibold uppercase tracking-[0.18em] mb-5">
            Sample booking page
          </p>
          <h1 className="font-heading text-4xl md:text-5xl font-bold text-white leading-tight mb-5">
            The Azure Palms Resort &amp; Residences
          </h1>
          <p className="text-white/85 text-lg leading-relaxed mb-8">
            This is where the button lands. On a live partner page, this is
            the property&apos;s own booking page — the button on the partner
            page is simply the property&apos;s tracked booking link, and
            the booking itself happens here, with the property.
          </p>

          <div className="bg-white/10 border border-white/15 rounded-2xl px-6 py-5 mb-10 text-left">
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

          <Link
            href="/partners/example"
            className="inline-flex items-center justify-center bg-white text-navy-dark hover:bg-royal-light font-heading font-bold text-lg py-4 px-10 rounded-xl transition min-h-[56px]"
          >
            Back to the partner page
          </Link>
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
