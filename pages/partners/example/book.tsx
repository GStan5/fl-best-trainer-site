import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useState } from "react";

// The post-click page — the full sell, in the order an owner thinks it.
//
// Gavin's flow (2026-12-21): the specimen page hooks them (video + info)
// → they click "Go Lift Here" → THIS page answers every question they
// are thinking, in the order they will think them → then the calculator
// → then the way to inquire.
//
// Proof is DISTRIBUTED (Alex + Stan, 2026-12-21): never stacked in one
// "proof section." Each proof sits at the question it answers —
// operator proof at "who are these people," market proof at "is the
// space worth money," the fenced existence proof at "will guests come
// back," the structure itself at "what if it doesn't work" (printed at
// both decision points), the measurement promise as its own block, and
// the value stack + founding terms immediately before the inquiry.
// Every figure carries its source or label on the page. No partner
// testimonials exist, so none appear; no lift is promised anywhere.

const money = (n: number) =>
  "$" + Math.round(n).toLocaleString("en-US", { maximumFractionDigits: 0 });

const pts = (n: number) => String(Math.round(n * 100) / 100);

// Capacity ladder (owner-bundle-design.md, Design 1): one BLOCK = 4
// back-to-back classes = 4 hours, one zone. Classes are $500 each,
// prepaid (price of record). Seats per class are capped at 5 — a fixed
// constant of the product.
const LEVELS = [
  { id: 1, label: "1 block × 3 days — the recommended start", classes: 12 },
  { id: 2, label: "2 blocks × 3 days", classes: 24 },
  { id: 3, label: "3 blocks × 3 days", classes: 36 },
  { id: 4, label: "3 blocks × 6 days — the one-zone maximum", classes: 72 },
] as const;

const STAY_OPTIONS = [
  { nights: 7, label: "7 nights", bookingWord: "week-long" },
  { nights: 14, label: "14 nights", bookingWord: "two-week" },
  { nights: 28, label: "28 nights", bookingWord: "monthly" },
] as const;

function Question({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="py-10 sm:py-12 border-b border-navy-100 last:border-b-0">
      <h3 className="font-heading text-2xl sm:text-[1.7rem] sm:leading-snug font-bold tracking-[-0.01em] text-navy mb-5">
        {title}
      </h3>
      <div className="space-y-5 text-gray-darkest text-lg leading-[1.7]">
        {children}
      </div>
    </section>
  );
}

function SourceLine({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[15px] leading-relaxed text-gray-dark">{children}</p>
  );
}

// The structure as proof — printed at both decision points (beside the
// calculator and beside the inquiry), in the same words.
function StructureStrip() {
  return (
    <div className="grid sm:grid-cols-3 gap-4">
      {[
        {
          head: "Free until proof",
          body: "The partnership itself costs nothing — no fee to join, no fee to be listed.",
        },
        {
          head: "You pay only for what you elect",
          body: "A production, or classes — each a named deliverable, priced in writing before it runs.",
        },
        {
          head: "Exit is never locked",
          body: "End it in writing, at any time. What has been delivered stays yours.",
        },
      ].map((item) => (
        <div
          key={item.head}
          className="rounded-3xl border border-navy-100 bg-white shadow-[0_10px_36px_rgba(10,26,63,0.06)] px-6 py-6"
        >
          <p className="font-heading font-bold text-navy text-lg mb-2">
            {item.head}
          </p>
          <p className="text-gray-dark text-base leading-relaxed">{item.body}</p>
        </div>
      ))}
    </div>
  );
}

export default function ExampleBookingPage() {
  const router = useRouter();
  const ref = typeof router.query.ref === "string" ? router.query.ref : null;

  // Calculator state. The prospect's inputs start BLANK (calculator
  // fence: no pre-filled return); the worked example is a labelled
  // one-tap fill, never a silent default.
  const [rooms, setRooms] = useState("");
  const [adr, setAdr] = useState("");
  const [occ, setOcc] = useState("");
  const [levelId, setLevelId] = useState<number>(1);
  const [pattern, setPattern] = useState<number>(3);
  const [guestsPerBooking, setGuestsPerBooking] = useState<number>(2);
  const [stayNights, setStayNights] = useState<number>(14);
  const [exampleUsed, setExampleUsed] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const roomsN = parseFloat(rooms);
  const adrN = parseFloat(adr);
  const occN = parseFloat(occ);
  const hasCore = Number.isFinite(roomsN) && roomsN > 0 && Number.isFinite(adrN) && adrN > 0;
  const hasOcc = hasCore && Number.isFinite(occN) && occN >= 0 && occN < 100;

  const level = LEVELS.find((l) => l.id === levelId) ?? LEVELS[0];
  const classesPerWeek = level.classes;
  const seatsPerWeek = classesPerWeek * 5;
  const costPerWeek = classesPerWeek * 500;
  // Weekly ceiling chain (Design 1): seats ÷ (guests per booking ×
  // sessions per guest per week) = bookings carried → × 7 room-nights.
  const bookingsCarried = seatsPerWeek / (guestsPerBooking * pattern);
  const ceilingRoomNights = bookingsCarried * 7;
  const ceilingWeekly = ceilingRoomNights * (Number.isFinite(adrN) ? adrN : 0);
  const ceilingPoints =
    hasCore && roomsN > 0 ? (ceilingRoomNights / (roomsN * 7)) * 100 : 0;
  const breakEvenShare =
    ceilingWeekly > 0 ? (costPerWeek / ceilingWeekly) * 100 : 0;
  const stay = STAY_OPTIONS.find((s) => s.nights === stayNights) ?? STAY_OPTIONS[1];
  const oneBookingValue = stayNights * (Number.isFinite(adrN) ? adrN : 0);
  const bookingsToBreakEven =
    oneBookingValue > 0 ? Math.ceil(costPerWeek / oneBookingValue) : 0;

  const pointYear = hasCore ? roomsN * 365 * 0.01 * adrN : 0;
  const pointMonth = pointYear / 12;
  const emptyYear = hasOcc
    ? roomsN * 365 * (1 - occN / 100) * adrN
    : 0;
  const headroom = hasOcc ? 100 - occN : 0;

  const fillExample = () => {
    setRooms("200");
    setAdr("304.91");
    setOcc("58.9");
    setExampleUsed(true);
  };
  const typed = (setter: (v: string) => void) => (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setter(e.target.value);
    setExampleUsed(false);
  };

  const inputClass =
    "w-full rounded-xl bg-white text-navy-dark font-heading font-bold text-lg px-4 py-3.5 min-h-[56px] border border-white/40 focus:outline-none focus:ring-2 focus:ring-amber-300";
  const labelClass =
    "block text-white/70 text-[13px] font-heading font-semibold uppercase tracking-[0.16em] mb-2.5";

  return (
    <div className="relative min-h-screen flex flex-col overflow-x-clip bg-navy-dark">
      <Head>
        <title>SAMPLE — Book your stay | The Azure Palms Resort &amp; Residences</title>
        <meta
          name="description"
          content="An example booking page for the specimen partner page: the tracked arrival from the Go Lift Here button, the answers to a business's questions in the order it thinks them, the calculator, and the way to inquire."
        />
      </Head>

      {/* ── 1 · THE ARRIVAL ─────────────────────────────────────────── */}
      <header className="relative overflow-hidden bg-[linear-gradient(180deg,#04091c_0%,#081638_45%,#0a1f47_72%,#061029_100%)]">
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_58%_42%_at_50%_88%,rgba(245,166,66,0.18),rgba(245,166,66,0.04)_52%,transparent_72%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_65%_50%_at_50%_-10%,rgba(107,142,242,0.16),transparent_70%)]" />
          <svg
            viewBox="0 0 1440 810"
            preserveAspectRatio="xMidYMax slice"
            className="absolute inset-0 w-full h-full"
            fill="none"
          >
            <defs>
              <g id="book-palm">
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
            <path
              d="M0 776 C 260 758 520 770 780 762 C 1040 754 1240 766 1440 756 L1440 810 L0 810 Z"
              fill="#040b20"
              opacity="0.8"
            />
            <g stroke="#03081a" opacity="0.55">
              <use href="#book-palm" transform="translate(72 824) scale(1.15)" />
              <use href="#book-palm" transform="translate(1372 824) scale(-0.98 0.98)" />
            </g>
          </svg>
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_90%_80%_at_50%_45%,transparent_55%,rgba(2,6,18,0.5)_100%)]" />
        </div>

        <div className="relative max-w-2xl mx-auto text-center px-5 sm:px-6 pt-16 sm:pt-20 pb-16">
          <p className="text-amber-200/90 text-[13px] font-heading font-semibold uppercase tracking-[0.22em] mb-6">
            Example booking page
          </p>
          <div className="w-12 h-px bg-amber-200/80 mx-auto mb-8" aria-hidden="true"></div>
          <h1 className="font-heading text-[2.6rem] leading-[1.08] sm:text-6xl font-bold tracking-[-0.01em] text-white mb-6">
            The Azure Palms Resort &amp; Residences
          </h1>
          <p className="text-white/90 text-xl leading-relaxed max-w-xl mx-auto">
            This is where the button lands. On a live partner page, this is
            the property&apos;s own booking page — the button is simply the
            property&apos;s tracked booking link, and the booking itself
            happens here, with the property.
          </p>

          {/* The tracked arrival, compact — one card, not the main act */}
          <div className="mt-10 rounded-[1.75rem] border border-white/15 bg-white/[0.07] backdrop-blur-md shadow-[0_24px_60px_rgba(0,0,0,0.35)] px-7 sm:px-9 py-7 text-left">
            <p className="text-white/70 text-[13px] font-heading font-semibold uppercase tracking-[0.18em] mb-4">
              How your click arrived
            </p>
            <p className="text-white text-lg leading-relaxed flex flex-wrap items-center gap-x-3 gap-y-2">
              <span>Tracking reference:</span>
              <span className="inline-block rounded-full border border-white/20 bg-white/10 px-4 py-1.5 font-heading font-bold text-base tracking-wide">
                {ref ? `ref=${ref}` : "no reference on this visit"}
              </span>
            </p>
            <div className="border-t border-white/10 my-5" aria-hidden="true"></div>
            <p className="text-white/75 text-base leading-relaxed">
              FL Best Trainer counts this click. It never sees or counts the
              booking — the property reports its own bookings.
            </p>
          </div>
        </div>
      </header>

      {/* The light body — questions, measurement, calculator, inquiry */}
      <main className="relative flex-1 bg-[#f7f9fc]">
        <div className="max-w-3xl mx-auto px-5 sm:px-6 py-14 sm:py-20">

          {/* ── 2 · ANSWERS TO YOUR QUESTIONS ──────────────────────── */}
          <div>
            <p className="text-royal text-[13px] font-heading font-semibold uppercase tracking-[0.2em] mb-4">
              For the business reading this
            </p>
            <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.01em] text-navy leading-[1.15]">
              Answers to Your Questions
            </h2>
            <p className="text-gray-dark text-lg leading-[1.7] mt-5">
              In the order owners ask them — biggest first. Every figure on
              this page carries its source or its label, because that is
              the whole way we do business.
            </p>
          </div>

          <Question title="What exactly is this?">
            <p>
              We help you turn your business into a complete wellness
              place — private, and only available to the people who stay
              there — and we provide all the tools needed to make that
              happen: the page, the film, the mapping, the classes, the
              promotion, the tracking, and the reporting. The classes are
              one tool among them, not the whole offer.
            </p>
            <p>
              Go Lift Here is FL Best Trainer&apos;s program for places
              whose guests and residents train. We map your gym, build your
              place&apos;s page in the program, and run trainer-led strength
              classes in your gym for the people staying with you — free to
              them, arranged before they arrive. The program is built so
              members can choose where to stay and where to live by where
              they can keep training — partner places are where they can.
            </p>
            <p>
              The partnership itself is free. What a place pays for, only
              if it elects to, is a production — your gym measured, filmed,
              and mapped — and classes, at a stated price per class. The
              tracked link on your page is yours: we count the clicks
              toward it, and we never see or count your bookings.
            </p>
          </Question>

          <Question title="Who are these people?">
            <p>
              The program already runs — not as a concept, but as a working
              class business for older adults on Longboat Key, six sessions
              a week, every class capped at five people. Counted from our
              own booking system:
            </p>
            <div className="grid grid-cols-2 gap-4 not-prose">
              {[
                { n: "302", l: "classes delivered" },
                { n: "829", l: "attendances in those classes" },
                { n: "12 of 18", l: "ten-pack buyers who bought again" },
                { n: "108", l: "future classes one client holds, booked ahead" },
              ].map((s) => (
                <div
                  key={s.l}
                  className="rounded-3xl border border-navy-100 bg-white shadow-[0_10px_36px_rgba(10,26,63,0.06)] px-6 py-6"
                >
                  <p className="font-heading text-3xl sm:text-4xl font-bold text-navy">
                    {s.n}
                  </p>
                  <p className="text-gray-dark text-base leading-snug mt-1.5">
                    {s.l}
                  </p>
                </div>
              ))}
            </div>
            <p>
              It runs at premium prices — $55 a class, $400 for a ten-pack —
              and holds a 5.0-star Google rating. Seventy-nine ten-packs
              have been sold; the heaviest buyer has bought thirteen.
            </p>
            <SourceLine>
              Counted 20 December 2026 from FL Best Trainer&apos;s own class
              booking system (classes delivered and attendances since
              October 2025); Google rating as listed. This proves we run
              the program, for exactly the guests you host. It says nothing
              about any partner property — no partner has run it yet, and
              we will not pretend otherwise.
            </SourceLine>
          </Question>

          <Question title="What does it cost me — all of it?">
            <p>
              The partnership costs nothing, at any point. The paid pieces
              are named, priced, and complete — there is no cost in this
              offer that you would discover after signing:
            </p>
            <ul className="space-y-3.5">
              <li>
                <strong className="text-navy">The production</strong> — a
                one-off visit that measures, films, and maps your gym.
                Measure $3,000, Showcase $5,000, Full Production $7,500 —
                each a flat call-out including the first 2,000 square feet,
                then $0.40 / $0.60 / $0.85 per square foot above it, from
                our laser measurement, never your estimate. A refresh when
                your floor changes is $1,500.
              </li>
              <li>
                <strong className="text-navy">Classes</strong> — $500 per
                class, prepaid on a 28-day schedule, only for classes you
                buy. Places that stand up the program&apos;s machinery can
                also earn free class packages — the criteria are the same
                seven at every place.
              </li>
              <li>
                <strong className="text-navy">The standing charges</strong>{" "}
                — the whole list is two: page upkeep of $300 a year, only
                for a mapped place with a live page; and, only if a
                delivered partner later elects it, advertising management
                at $800 a month, with your ad spend always paid by you,
                directly to the platform — we never hold it.
              </li>
            </ul>
            <SourceLine>
              Prices of record, FL Best Trainer partner program, December
              2026. The $300 upkeep figure is a working value until it is
              set at a place&apos;s activation.
            </SourceLine>
          </Question>

          <Question title="What do I have to do?">
            <p>
              Almost nothing — that is a design rule of the system, not a
              sales line. If anyone other than you could lawfully do a
              step, we do it: we draft, we build, we chase, we file, we
              deliver. Your whole part is the acts only you can perform:
            </p>
            <ul className="space-y-3.5">
              <li>
                <strong className="text-navy">Say yes, and give us your facts</strong>{" "}
                — one reply, plus the contacts and channels we should work
                through. About ten minutes.
              </li>
              <li>
                <strong className="text-navy">Walk your own gym once</strong>{" "}
                — the equipment checklist is your facts about your floor,
                against a list we supply. About forty-five minutes, once.
              </li>
              <li>
                <strong className="text-navy">Adopt your waiver</strong> —
                one written yes on a document our lawyers draft for your
                building. About five minutes, per version.
              </li>
              <li>
                <strong className="text-navy">Approve what runs in your name</strong>{" "}
                — a promotion we build for you gets your named
                contact&apos;s yes before it runs. About ten minutes each.
                Silence is never taken as a yes.
              </li>
            </ul>
            <p>
              No customer list is ever asked for. No meeting cadence, no
              staff time beyond those acts, and no work you could hand to
              us instead.
            </p>
          </Question>
          <Question title="Does it actually bring bookings?">
            <p>
              The honest answer first: we do not know yet, and anyone who
              tells you they do is guessing. No partner property has run
              this program; FL Best Trainer&apos;s funnel has delivered
              nothing yet and is measured at $0 and unproven. What we can
              show you is the shape of the opportunity, the published
              evidence around it, and exactly what we will measure at your
              property — that measurement plan is set out below the
              questions.
            </p>
            <h4 className="font-heading text-xl font-bold text-navy pt-3">How many rooms are standing empty around here?</h4>
            <p>
              <strong className="text-navy">The space is worth money.</strong>{" "}
              Sarasota County&apos;s paid lodging ran 58.9% full in FY2026
              at an average rate of $304.91 a night — which means roughly
              41 of every 100 room-nights stood empty. The year is a
              canyon: March runs 81.5% full at $402.36 a night; August
              falls to 46.1% at $266.91. The empty nights are concentrated
              exactly where a reason to book is worth the most.
            </p>
            <SourceLine>
              Visit Sarasota County / Downs &amp; St. Germain, FY2026
              county lodging figures.
            </SourceLine>
            <h4 className="font-heading text-xl font-bold text-navy pt-3">What is my gym space costing me while it sits idle?</h4>
            <p>
              Cushman &amp; Wakefield model a typical 200-room hotel&apos;s
              gym — about 75 square metres — at roughly $100,000 a year of
              opportunity cost, on about 20% guest usage: space that costs
              six figures a year and sits mostly idle.
            </p>
            <SourceLine>
              Cushman &amp; Wakefield — a modelled calculation for a
              typical property, not a measured rate.
            </SourceLine>
            <h4 className="font-heading text-xl font-bold text-navy pt-3">Do guests actually use a gym like mine?</h4>
            <p>
              The people are there: in a 2024 survey of more than 172,000 renters, 55% of
              residents with an on-site gym used it at least monthly —
              while about 45% used it less than monthly or never. The gap
              between having a gym and having a gym people actually use is
              the gap this program is built to close.
            </p>
            <SourceLine>
              NMHC / Grace Hill Renter Preferences Survey, 2024.
            </SourceLine>
            <h4 className="font-heading text-xl font-bold text-navy pt-3">Will guests come back?</h4>
            <p>
              That is the claim this program stands or falls on, and we
              will not print it as a fact until our own pilot measures it.
              What exists today is an existence proof: Rancho La Puerta, a
              resort whose product is a fitness-class program, reports that
              60% of the guests in any week are repeat visitors, and that
              repeat guests name the friendships made there as the top
              reason they return — many booking the same week each year to
              reunite. One property, immersive, self-reported: it proves
              the pattern can exist, never that your property will see it.
            </p>
            <SourceLine>
              Rancho La Puerta, &ldquo;By the Numbers&rdquo; (2019) and
              National Geographic (2025) — operator-reported, single
              property.
            </SourceLine>
            <h4 className="font-heading text-xl font-bold text-navy pt-3">Does training together make people show up?</h4>
            <p>
              The mechanism underneath it is studied: in a trial of an
              over-65 community exercise program, classes designed as real
              groups — the same people, together — improved attendance
              adherence over matched individual programs. Our classes are
              capped at five and run as a three-day set, shaped to make
              that kind of group possible. Whether it produces repeat
              bookings at a partner property is precisely what the pilot
              measures.
            </p>
            <SourceLine>
              The GOAL trial — age-matched group design and class
              attendance adherence in over-65s (effect size d = 0.51).
              Adherence only; it measures showing up, not booking.
            </SourceLine>
            <h4 className="font-heading text-xl font-bold text-navy pt-3">What does the club data say?</h4>
            <p>
              Club data points the same direction: class attendees visit
              65% more often, stay 39% longer, and carry 27% higher
              lifetime value than non-class members, on the
              publisher&apos;s figures — gyms, not hotels, and
              vendor-published, so we print it as a picture, never a
              promise.
            </p>
            <SourceLine>
              Les Mills / 4GLOBAL club research, as published by the
              publisher.
            </SourceLine>
          </Question>

          <Question title="What if it doesn't work?">
            <p>
              Then the structure is what protects you, because the
              structure is the offer: the partnership is free, every paid
              piece is a named deliverable priced before it runs, and the
              exit is never locked. You can end the partnership in writing
              at any time — classes you have prepaid but we have not
              dispatched are credited, and what has been delivered — your
              map, your inventory, your film — stays yours. The mapping
              carries no subscription: if our map or inventory is wrong,
              we correct it free, and when your floor changes, a refresh
              visit re-measures it. If a property is not seeing the value,
              the honest end is a short one — and we would rather earn the
              renewal than fence you in.
            </p>
          </Question>

          <Question title="Who runs the classes — and what about liability and insurance?">
            <p>
              Our trainers run them: FL Best Trainer&apos;s trainers,
              screened guests, and classes capped at five, for adults 18
              and over. Before a guest&apos;s booking completes, they
              complete a health screening (the PAR-Q+) and sign a waiver
              online — a waiver drafted by our lawyers for your building,
              which your building adopts with one written yes. We keep a
              copy; your building gets its copy. FL Best Trainer carries
              liability insurance for the company and its trainers.
            </p>
            <p>
              Your building obtains nothing — no policy to take out, no
              paperwork of ours to hold. We never own, maintain, or warrant
              your equipment or your space; maintenance stays yours, as it
              does today. If a trainer spots an equipment problem, we send
              your named contact a short courtesy note — a report, never
              an inspection. And one gate is ours to clear, not yours: no
              class runs at a building until our counsel&apos;s written
              determination for that building is on record.
            </p>
          </Question>

          <Question title="What do my guests get?">
            <p>
              Classes in your gym, free to them, claimed before they arrive
              through a tracked link in your own booking-confirmation
              email — no app to download, no account to create. The classes
              run as a three-day set across the week — pull, push, legs —
              a complete program, not a taster: small classes capped at
              five people, led by a trainer, built for adults over 50, and
              built from your gym&apos;s own equipment list, so what they
              learn is what they can keep doing. Two seats in each class
              are held for each booking party as a standing claim, with any
              further staying adults able to claim at the 48-hour mark. At
              gyms with a view, the set is joined by two special classes —
              the Sunrise Hour and the Sunset Hour — held at the
              day&apos;s best light.
            </p>
          </Question>

          <Question title="What does my gym need?">
            <p>
              Nothing bought, and nothing built by you. What it needs is
              one production visit: our crew comes to your gym, measures
              the floor by laser, inventories every piece of equipment,
              and — at Showcase and above — films it and builds your
              place&apos;s page in the program. The visit needs an empty
              gym on the scheduled date, and the measurement is ours: the
              square footage on your price comes from our laser, never
              your estimate. After that, your gym simply hosts what it
              already has — the classes run in the space as it stands.
            </p>
          </Question>

          {/* ── THE MEASUREMENT PROMISE ────────────────────────────── */}
          <div className="mt-14 sm:mt-16 rounded-[2rem] bg-navy-dark text-white px-7 sm:px-10 py-10 sm:py-12 shadow-[0_30px_70px_rgba(10,26,63,0.30)] relative overflow-hidden">
            <div
              className="absolute inset-0 bg-[radial-gradient(ellipse_60%_45%_at_50%_110%,rgba(245,166,66,0.14),transparent_70%)] pointer-events-none"
              aria-hidden="true"
            />
            <div className="relative">
              <p className="text-amber-200/90 text-[13px] font-heading font-semibold uppercase tracking-[0.2em] mb-4">
                The measurement promise
              </p>
              <h3 className="font-heading text-2xl sm:text-3xl font-bold tracking-[-0.01em] leading-snug mb-5">
                What we will measure at your property
              </h3>
              <p className="text-white/85 text-lg leading-[1.7] mb-8">
                Every guest this program attracts is tracked through our
                system — the click on your page, the class signup, and the
                stay it belongs to, matched against your own booking
                records. And the numbers are not ours to keep: we send
                them to you. These are the six we will report at your
                property:
              </p>
              <ol className="space-y-5">
                {[
                  {
                    h: "Who comes back",
                    b: "The headline: of your first-stay guests, the share with a second stay at your property within 24 months — split by those who took a class and those who did not.",
                  },
                  {
                    h: "Whether they train again",
                    b: "Of guests who return, how many take classes on the return stay, and how much.",
                  },
                  {
                    h: "Parties and referrals",
                    b: "Whether repeat bookings grow — larger parties, and bookings that include someone met through the program.",
                  },
                  {
                    h: "The same-week return",
                    b: "Whether repeat bookings land on the same week as the first stay — the reunion signature.",
                  },
                  {
                    h: "Trainer continuity",
                    b: "Whether guests return when their trainer is there — classes are capped at five so a group can actually form.",
                  },
                  {
                    h: "Two questions, after the stay",
                    b: "\u201CThe class felt like my group.\u201D \u201CI would choose a week when my class and trainer are there.\u201D",
                  },
                ].map((m, i) => (
                  <li key={m.h} className="flex gap-4">
                    <span className="flex-shrink-0 flex items-center justify-center w-9 h-9 rounded-full bg-white/10 border border-white/20 font-heading font-bold text-amber-200 text-base">
                      {i + 1}
                    </span>
                    <div>
                      <p className="font-heading font-bold text-lg">{m.h}</p>
                      <p className="text-white/75 text-base leading-relaxed mt-0.5">
                        {m.b}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
              <p className="text-white/70 text-base leading-relaxed mt-8 border-t border-white/10 pt-6">
                You receive them two ways: a weekly report, sent to you,
                and a dashboard that is yours to open any time — your
                occupancy and your rate, before the program and after.
                Measuring needs one thing from you: an export of your
                booking system&apos;s stay records — records you already
                keep. Nothing new to collect, and nothing about your guests
                is ever sold or shared.
              </p>
            </div>
          </div>
          {/* ── 3 · THE CALCULATOR ─────────────────────────────────── */}
          <div className="mt-16 sm:mt-20">
            <p className="text-royal text-[13px] font-heading font-semibold uppercase tracking-[0.2em] mb-4">
              The arithmetic
            </p>
            <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.01em] text-navy leading-[1.15] mb-5">
              What one point of occupancy is worth at your property
            </h2>
            <p className="text-gray-darkest text-lg leading-[1.7]">
              Arithmetic on your inputs and published averages — a
              projection of averages, never a promise about your property.
              FL Best Trainer&apos;s funnel has delivered nothing yet and
              is measured at $0 and unproven; nothing here is a result we
              have produced.
            </p>
          </div>

          <div className="mt-8 rounded-[2rem] bg-navy-dark text-white px-6 sm:px-10 py-9 sm:py-11 shadow-[0_30px_70px_rgba(10,26,63,0.30)] relative overflow-hidden">
            <div
              className="absolute inset-0 bg-[radial-gradient(ellipse_60%_40%_at_50%_-10%,rgba(107,142,242,0.14),transparent_70%)] pointer-events-none"
              aria-hidden="true"
            />
            <div className="relative">
              <div className="grid sm:grid-cols-3 gap-5">
                <div>
                  <label htmlFor="calc-rooms" className={labelClass}>
                    Rooms (or units)
                  </label>
                  <input
                    id="calc-rooms"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    value={rooms}
                    onChange={typed(setRooms)}
                    placeholder="e.g. 200"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="calc-adr" className={labelClass}>
                    Your average rate, $
                  </label>
                  <input
                    id="calc-adr"
                    type="number"
                    inputMode="decimal"
                    min="1"
                    step="0.01"
                    value={adr}
                    onChange={typed(setAdr)}
                    placeholder="e.g. 304.91"
                    className={inputClass}
                  />
                  <p className="text-white/55 text-sm mt-2">
                    The county average is $304.91 a night (FY2026).
                  </p>
                </div>
                <div>
                  <label htmlFor="calc-occ" className={labelClass}>
                    Occupancy today, %
                  </label>
                  <input
                    id="calc-occ"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="99.9"
                    step="0.1"
                    value={occ}
                    onChange={typed(setOcc)}
                    placeholder="e.g. 58.9"
                    className={inputClass}
                  />
                  <p className="text-white/55 text-sm mt-2">
                    The county average is 58.9% (FY2026).
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={fillExample}
                className="mt-6 inline-flex items-center justify-center rounded-full border border-amber-200/50 bg-amber-400/10 hover:bg-amber-400/20 transition-colors text-amber-100 font-heading font-semibold text-base px-7 py-3 min-h-[56px]"
              >
                Fill in the worked example — 200 rooms, $304.91, 58.9%
              </button>
              <p className="text-white/55 text-sm mt-3">
                The worked example uses Sarasota County&apos;s published
                averages. Your own numbers replace them the moment you type.
              </p>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 mt-8">
                <div>
                  <label htmlFor="calc-level" className={labelClass}>
                    Classes running each week
                  </label>
                  <select
                    id="calc-level"
                    value={levelId}
                    onChange={(e) => setLevelId(Number(e.target.value))}
                    className={inputClass}
                  >
                    {LEVELS.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label} — {l.classes} classes
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="calc-pattern" className={labelClass}>
                    Sessions per guest, per week
                  </label>
                  <select
                    id="calc-pattern"
                    value={pattern}
                    onChange={(e) => setPattern(Number(e.target.value))}
                    className={inputClass}
                  >
                    <option value={3}>3 — the full-body set: pull, push, legs</option>
                    <option value={6}>6 — both day-sets, where they run</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="calc-guests" className={labelClass}>
                    Guests per booking
                  </label>
                  <select
                    id="calc-guests"
                    value={guestsPerBooking}
                    onChange={(e) => setGuestsPerBooking(Number(e.target.value))}
                    className={inputClass}
                  >
                    {[1, 2, 3, 4].map((g) => (
                      <option key={g} value={g}>
                        {g} guest{g === 1 ? "" : "s"} per booking
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="calc-stay" className={labelClass}>
                    Stay length — for the break-even
                  </label>
                  <select
                    id="calc-stay"
                    value={stayNights}
                    onChange={(e) => setStayNights(Number(e.target.value))}
                    className={inputClass}
                  >
                    {STAY_OPTIONS.map((s) => (
                      <option key={s.nights} value={s.nights}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="border-t border-white/12 mt-9 pt-8" aria-hidden="true"></div>

              {!hasCore ? (
                <div className="rounded-3xl border border-dashed border-white/25 px-7 py-9 text-center">
                  <p className="text-white/80 text-lg leading-relaxed max-w-lg mx-auto">
                    Type your rooms and your average rate — or fill in the
                    worked example — and this panel prices a point of
                    occupancy for your property, the ceiling the classes
                    could reach, and the bookings that would pay for them.
                    Nothing appears here until the inputs are yours.
                  </p>
                </div>
              ) : (
                <div className="space-y-10">
                  <div>
                    <p className="text-white/70 text-[13px] font-heading font-semibold uppercase tracking-[0.18em] mb-3">
                      One point of occupancy at your property
                    </p>
                    <p className="font-heading text-4xl sm:text-5xl font-bold tracking-[-0.01em]">
                      {money(pointMonth)}{" "}
                      <span className="text-white/60 text-2xl font-semibold">a month</span>
                      {"  ·  "}
                      {money(pointYear)}{" "}
                      <span className="text-white/60 text-2xl font-semibold">a year</span>
                    </p>
                    <p className="text-white/70 text-base leading-relaxed mt-3 max-w-xl">
                      Gross room revenue, before your margin. This prices
                      the prize; it does not promise any part of it.
                    </p>
                    {hasOcc ? (
                      <p className="text-white/85 text-lg leading-relaxed mt-4">
                        At {occ}% full, your empty room-nights are about{" "}
                        {money(emptyYear / 12)} a month — {money(emptyYear)} a
                        year — of gross room revenue standing empty.
                      </p>
                    ) : (
                      <p className="text-white/60 text-base leading-relaxed mt-4">
                        Add your occupancy above and this panel also prices
                        your empty room-nights.
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="text-white/70 text-[13px] font-heading font-semibold uppercase tracking-[0.18em] mb-2">
                      If occupancy moved
                    </p>
                    {[1, 2, 3, 5].map((d) => (
                      <div
                        key={d}
                        className="flex items-baseline justify-between gap-4 py-3 border-b border-white/10 last:border-b-0"
                      >
                        <span className="font-heading font-semibold text-lg">
                          +{d} point{d > 1 ? "s" : ""}
                        </span>
                        <span className="text-white/85 text-lg text-right">
                          {money(pointMonth * d)} a month · {money(pointYear * d)} a year
                        </span>
                      </div>
                    ))}
                  </div>

                  <div>
                    <p className="text-white/70 text-[13px] font-heading font-semibold uppercase tracking-[0.18em] mb-2">
                      The ceiling — {classesPerWeek} classes a week, every seat
                      a guest in a room
                    </p>
                    {[
                      { share: 1, name: "The ceiling — every class full, every guest in a room" },
                      { share: 0.5, name: "Half of the ceiling" },
                      { share: 0.25, name: "A quarter of the ceiling" },
                    ].map((row) => (
                      <div
                        key={row.share}
                        className={`flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 sm:gap-4 py-3 border-b border-white/10 last:border-b-0 ${
                          row.share === 1 ? "text-amber-100" : ""
                        }`}
                      >
                        <span className="font-heading font-semibold text-lg sm:max-w-[55%]">
                          {row.name}
                        </span>
                        <span className="text-lg sm:text-right">
                          {money(ceilingWeekly * row.share)} a week ·{" "}
                          {pts(ceilingRoomNights * row.share)} room-nights ·{" "}
                          {pts(ceilingPoints * row.share)} points
                        </span>
                      </div>
                    ))}
                    <p className="text-white/60 text-sm leading-relaxed mt-3">
                      Scenario arithmetic in your numbers — not a forecast, not a result
                    </p>
                    <p className="text-white/70 text-base leading-relaxed mt-4">
                      Weekly figures, counting each booking the classes
                      carry with its full stay. &ldquo;Incremental&rdquo;
                      means bookings that happen — or extend — because of
                      the classes. The set behind this ceiling costs{" "}
                      {money(costPerWeek)} a week ({classesPerWeek} classes ×
                      $500) — about {Math.ceil(breakEvenShare)}% of the
                      ceiling, printed as ≈{Math.ceil(breakEvenShare)}% and
                      never rounded down.
                    </p>
                    {hasOcc && ceilingPoints > headroom && (
                      <p className="text-amber-100/90 text-base leading-relaxed mt-3">
                        A caution from your own occupancy: at {occ}% full,
                        your empty room-nights are about {pts(headroom)}{" "}
                        points of your property. A ceiling above that is
                        arithmetic your empty rooms cannot hold — read the
                        lower rows first.
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="text-white/70 text-[13px] font-heading font-semibold uppercase tracking-[0.18em] mb-3">
                      The break-even, in bookings
                    </p>
                    <p className="text-white text-lg leading-[1.7]">
                      One booking that happens — or extends — because of the
                      classes is worth {stayNights} nights at your rate, ≈{" "}
                      {money(oneBookingValue)} in gross room revenue. About{" "}
                      <strong className="text-amber-100">
                        {bookingsToBreakEven} extra {stay.bookingWord}{" "}
                        booking{bookingsToBreakEven === 1 ? "" : "s"} a week
                      </strong>{" "}
                      pays for the set. Shorter stays need more of them:{" "}
                      {STAY_OPTIONS.map(
                        (s) =>
                          `${s.label} → ${Math.ceil(
                            costPerWeek / (s.nights * adrN)
                          )}`
                      ).join(" · ")}
                      .
                    </p>
                  </div>

                  <div>
                    <p className="text-white/70 text-[13px] font-heading font-semibold uppercase tracking-[0.18em] mb-2">
                      What the program&apos;s prices cost, in points of your
                      gross room revenue
                    </p>
                    {[
                      {
                        name: "Partner Advertising, if elected — $800 a month",
                        v: 9600,
                        per: "a year",
                      },
                      {
                        name: "A Full Production — $7,500, once",
                        v: 7500,
                        per: "once",
                      },
                      {
                        name: "One weekly class slot — $500 a class",
                        v: 26000,
                        per: "a year",
                      },
                      {
                        name: `The classes above — ${classesPerWeek} a week`,
                        v: costPerWeek * 52,
                        per: "a year",
                      },
                    ].map((f) => (
                      <div
                        key={f.name}
                        className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 sm:gap-4 py-3 border-b border-white/10 last:border-b-0"
                      >
                        <span className="font-heading font-semibold text-lg sm:max-w-[60%]">
                          {f.name}
                        </span>
                        <span className="text-white/85 text-lg sm:text-right">
                          ≈ {(Math.round((f.v / pointYear) * 100) / 100).toFixed(2)} of
                          a point, {f.per}
                        </span>
                      </div>
                    ))}
                    <p className="text-white/60 text-sm leading-relaxed mt-4">
                      {exampleUsed
                        ? "Worked-example figures — Sarasota County paid lodging, FY2026 (Visit Sarasota County / Downs & St. Germain). Type your own numbers and every figure above becomes yours."
                        : "Computed from your inputs above. Published averages used: none, beyond the class arithmetic stated."}{" "}
                      Gross room revenue, before margin, as is every figure
                      in this panel.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Structure as proof — decision point 1 */}
          <div className="mt-10">
            <StructureStrip />
          </div>

          {/* ── THE VALUE STACK + FOUNDING TERMS ───────────────────── */}
          <div className="mt-16 sm:mt-20">
            <p className="text-royal text-[13px] font-heading font-semibold uppercase tracking-[0.2em] mb-4">
              Before you inquire
            </p>
            <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.01em] text-navy leading-[1.15] mb-6">
              What a partner place gets
            </h2>
            <ul className="space-y-4 text-gray-darkest text-lg leading-[1.7]">
              <li>
                <strong className="text-navy">A measured gym.</strong> A
                laser-measured floor plan and a complete equipment
                inventory — documents your place owns.
              </li>
              <li>
                <strong className="text-navy">A filmed gym and a page of your own.</strong>{" "}
                Your gym photographed and filmed, and your place&apos;s own
                page in the program (Showcase productions and above).
              </li>
              <li>
                <strong className="text-navy">Classes, run end to end.</strong>{" "}
                Trainer-led classes for your guests — screened, waivered,
                insured for our company and trainers — free to them,
                arranged before they arrive.
              </li>
              <li>
                <strong className="text-navy">Built so members can come to you.</strong>{" "}
                The program is built so members can choose where to stay
                and where to live by where they can keep training —
                partner places are where they can.
              </li>
              <li>
                <strong className="text-navy">Reporting on your own numbers.</strong>{" "}
                Your occupancy and your rate, before the program and after
                — the before-and-after no other vendor in this stack
                provides.
              </li>
            </ul>
            <p className="text-gray-darkest text-lg leading-[1.7] mt-7">
              Bought separately — a gym consultant, a production crew, an
              agency, instructors, an attribution system — the same stack
              runs to ≈ $149,900–$227,000 in year one. Ours, at three
              classes a week, is about $95,400 in year one — and the classes
              line is not the cheap part: $500 buys a delivered class, not
              an instructor&apos;s hour. What separate buying cannot buy at
              any price is the tracked booking and the before-and-after
              report.
            </p>
            <p className="text-gray-darkest text-lg leading-[1.7] mt-5">
              What buying separately buys <em>more</em> of — stated
              plainly, because it is true:
            </p>
            <ul className="space-y-3.5 text-gray-darkest text-lg leading-[1.7] mt-4">
              <li>
                <strong className="text-navy">Full-time staffing.</strong>{" "}
                An operator&apos;s attendants are in the gym all operating
                hours, cleaning, supervising, present. We dispatch a
                trainer for scheduled classes and are otherwise not in the
                room — deliberately: this is classes at set times, not a
                staffed facility.
              </li>
              <li>
                <strong className="text-navy">Agency depth.</strong>{" "}
                A full hospitality retainer can carry a dedicated account
                team and more channels than ours.
              </li>
              <li>
                <strong className="text-navy">Content volume.</strong>{" "}
                Standalone production buys more shoot days and broader
                licensing than one production&apos;s footage pool.
              </li>
              <li>
                <strong className="text-navy">A locals&apos;-membership business.</strong>{" "}
                A staffed operator can sell memberships to people off the
                street. At a partner place, our classes are for the
                place&apos;s own people — the gym never becomes a public
                gym.
              </li>
            </ul>
            <SourceLine>
              The separate figure sums six vendors&apos; published ranges —
              one agency would bundle some of it for less, and its top end
              understates a fully-staffed operator contract. Their figures
              are sourced market ranges; ours are our actual prices.
            </SourceLine>
            <div className="mt-8 rounded-3xl border border-amber-300/60 bg-amber-50 px-7 sm:px-8 py-7">
              <p className="font-heading font-bold text-navy text-lg mb-2">
                The founding terms
              </p>
              <p className="text-gray-darkest text-base leading-relaxed">
                The first 3 mapped places in the first 6 months from the
                first production sale earn priority scheduling. For the
                specimen place, that priority expires at the earlier of
                its own first-shown date or 12 months from its own map
                delivery; for each of the other founding places, that
                priority expires 12 months from that place&apos;s own
                map delivery. It applies only inside the queue of
                productions and refreshes of the same kind. It never
                displaces a change-flag or map-error refresh —
                correctness work is scheduled first by rule. Specimen
                status attaches only to the one place whose map is
                actually used as the specimen, and only with that
                place&apos;s written consent. The prices are the same as
                for everyone after them — being early earns position, not
                a discount. Our production capacity is four places a
                month, and it is genuinely capped: when a month&apos;s
                four are spoken for, the next place waits.
              </p>
            </div>
          </div>

          {/* ── 4 · THE INQUIRY ────────────────────────────────────── */}
          <div className="mt-16 sm:mt-20">
            <p className="text-royal text-[13px] font-heading font-semibold uppercase tracking-[0.2em] mb-4">
              The way in
            </p>
            <h2 className="font-heading text-3xl sm:text-4xl font-bold tracking-[-0.01em] text-navy leading-[1.15] mb-5">
              Inquire about Go Lift Here at your business
            </h2>
            <p className="text-gray-dark text-lg leading-[1.7] mb-8">
              This is the front door of the staged intake — the first stage
              only. Nothing later is ever asked early.
            </p>
            <StructureStrip />
          </div>

          <form
            className="mt-8 rounded-[2rem] bg-white border border-navy-100 shadow-[0_24px_60px_rgba(10,26,63,0.10)] px-6 sm:px-10 py-9 sm:py-11"
            onSubmit={(e) => {
              e.preventDefault();
              setSubmitted(true);
            }}
          >
            <div className="flex flex-wrap items-center gap-3 mb-8">
              <span className="inline-block rounded-full bg-amber-100 text-amber-900 border border-amber-300/70 px-4 py-1.5 text-[13px] font-heading font-bold uppercase tracking-[0.16em]">
                Sample form
              </span>
              <p className="text-gray-dark text-base">
                On this preview, it submits nowhere.
              </p>
            </div>

            {submitted && (
              <div className="rounded-2xl border border-royal/30 bg-royal/5 px-6 py-5 mb-8">
                <p className="text-navy text-base leading-relaxed">
                  <strong>Sample form — nothing was sent.</strong> On the
                  live page, this creates your place&apos;s record, and the
                  follow-up runs on stated clocks: an acknowledgement first,
                  then the next step in writing.
                </p>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-5">
              <div className="sm:col-span-2">
                <h3 className="font-heading text-xl font-bold text-navy">Your place</h3>
              </div>
              <div>
                <label htmlFor="inq-place" className="block text-navy font-heading font-semibold text-[15px] mb-2">
                  The place&apos;s name <span className="text-royal font-semibold">· Required</span>
                </label>
                <p className="text-gray-dark text-sm mb-2">Required — without it, no record for your place can be opened.</p>
                <input id="inq-place" type="text" autoComplete="organization" className="w-full rounded-xl border border-navy-100 bg-[#f7f9fc] px-4 py-3.5 min-h-[52px] text-lg text-navy-dark focus:outline-none focus:ring-2 focus:ring-royal/50" />
              </div>
              <div>
                <label htmlFor="inq-type" className="block text-navy font-heading font-semibold text-[15px] mb-2">
                  Type of place <span className="text-royal font-semibold">· Required</span>
                </label>
                <p className="text-gray-dark text-sm mb-2">Required — without it, the entry record is incomplete.</p>
                <input id="inq-type" type="text" placeholder="Hotel, resort, residential community…" className="w-full rounded-xl border border-navy-100 bg-[#f7f9fc] px-4 py-3.5 min-h-[52px] text-lg text-navy-dark focus:outline-none focus:ring-2 focus:ring-royal/50" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="inq-address" className="block text-navy font-heading font-semibold text-[15px] mb-2">
                  Destination / address <span className="text-royal font-semibold">· Required</span>
                </label>
                <p className="text-gray-dark text-sm mb-2">Required — without it, the entry record is incomplete.</p>
                <input id="inq-address" type="text" autoComplete="street-address" className="w-full rounded-xl border border-navy-100 bg-[#f7f9fc] px-4 py-3.5 min-h-[52px] text-lg text-navy-dark focus:outline-none focus:ring-2 focus:ring-royal/50" />
              </div>
              <div className="sm:col-span-2">
                <h3 className="font-heading text-xl font-bold text-navy mt-2">You</h3>
              </div>
              <div>
                <label htmlFor="inq-name" className="block text-navy font-heading font-semibold text-[15px] mb-2">
                  Your name <span className="text-royal font-semibold">· Required</span>
                </label>
                <p className="text-gray-dark text-sm mb-2">Required — you are the named contact this record runs through.</p>
                <input id="inq-name" type="text" autoComplete="name" className="w-full rounded-xl border border-navy-100 bg-[#f7f9fc] px-4 py-3.5 min-h-[52px] text-lg text-navy-dark focus:outline-none focus:ring-2 focus:ring-royal/50" />
              </div>
              <div>
                <label htmlFor="inq-role" className="block text-navy font-heading font-semibold text-[15px] mb-2">
                  Your role <span className="text-gray-dark font-semibold">· Optional</span>
                </label>
                <p className="text-gray-dark text-sm mb-2">Optional — if left blank, we work with you as the contact of record.</p>
                <input id="inq-role" type="text" autoComplete="organization-title" className="w-full rounded-xl border border-navy-100 bg-[#f7f9fc] px-4 py-3.5 min-h-[52px] text-lg text-navy-dark focus:outline-none focus:ring-2 focus:ring-royal/50" />
              </div>
              <div>
                <label htmlFor="inq-email" className="block text-navy font-heading font-semibold text-[15px] mb-2">
                  Your email <span className="text-royal font-semibold">· Required</span>
                </label>
                <p className="text-gray-dark text-sm mb-2">Required — this system runs email-first; without it, nothing can be sent to you.</p>
                <input id="inq-email" type="email" autoComplete="email" className="w-full rounded-xl border border-navy-100 bg-[#f7f9fc] px-4 py-3.5 min-h-[52px] text-lg text-navy-dark focus:outline-none focus:ring-2 focus:ring-royal/50" />
              </div>
              <div>
                <label htmlFor="inq-phone" className="block text-navy font-heading font-semibold text-[15px] mb-2">
                  Your phone <span className="text-gray-dark font-semibold">· Optional</span>
                </label>
                <p className="text-gray-dark text-sm mb-2">Optional — if left blank, everything reaches you by email.</p>
                <input id="inq-phone" type="tel" autoComplete="tel" className="w-full rounded-xl border border-navy-100 bg-[#f7f9fc] px-4 py-3.5 min-h-[52px] text-lg text-navy-dark focus:outline-none focus:ring-2 focus:ring-royal/50" />
              </div>
            </div>

            <div className="border-t border-navy-100 my-9" aria-hidden="true"></div>

            <h3 className="font-heading text-xl font-bold text-navy mb-5">Who we coordinate with</h3>
            <div className="grid sm:grid-cols-2 gap-5">
              <div>
                <label htmlFor="inq-sched" className="block text-navy font-heading font-semibold text-[15px] mb-2">
                  Scheduling contact — name and role <span className="text-gray-dark font-semibold">· Optional</span>
                </label>
                <input id="inq-sched" type="text" className="w-full rounded-xl border border-navy-100 bg-[#f7f9fc] px-4 py-3.5 min-h-[52px] text-lg text-navy-dark focus:outline-none focus:ring-2 focus:ring-royal/50" />
                <p className="text-gray-dark text-sm mt-2">Optional — if left blank, all activation traffic routes through your named contact above, and no event scheduling begins until an event-day contact is named.</p>
              </div>
              <div>
                <label htmlFor="inq-sched-email" className="block text-navy font-heading font-semibold text-[15px] mb-2">
                  Scheduling contact — email <span className="text-gray-dark font-semibold">· Optional</span>
                </label>
                <input id="inq-sched-email" type="email" className="w-full rounded-xl border border-navy-100 bg-[#f7f9fc] px-4 py-3.5 min-h-[52px] text-lg text-navy-dark focus:outline-none focus:ring-2 focus:ring-royal/50" />
                <p className="text-gray-dark text-sm mt-2">Optional — if left blank, all activation traffic routes through your named contact above, and no event scheduling begins until an event-day contact is named.</p>
              </div>
              <div>
                <label htmlFor="inq-maint" className="block text-navy font-heading font-semibold text-[15px] mb-2">
                  Maintenance contact — name and role <span className="text-gray-dark font-semibold">· Optional</span>
                </label>
                <input id="inq-maint" type="text" className="w-full rounded-xl border border-navy-100 bg-[#f7f9fc] px-4 py-3.5 min-h-[52px] text-lg text-navy-dark focus:outline-none focus:ring-2 focus:ring-royal/50" />
                <p className="text-gray-dark text-sm mt-2">Optional — if left blank, equipment courtesy notes are still recorded and any safety pull still happens, and the notice goes to your approval contact — and, if no approval contact is on record, to your place&apos;s contact email on record — until a maintenance contact is named.</p>
              </div>
              <div>
                <label htmlFor="inq-maint-email" className="block text-navy font-heading font-semibold text-[15px] mb-2">
                  Maintenance contact — email <span className="text-gray-dark font-semibold">· Optional</span>
                </label>
                <input id="inq-maint-email" type="email" className="w-full rounded-xl border border-navy-100 bg-[#f7f9fc] px-4 py-3.5 min-h-[52px] text-lg text-navy-dark focus:outline-none focus:ring-2 focus:ring-royal/50" />
                <p className="text-gray-dark text-sm mt-2">Optional — if left blank, equipment courtesy notes are still recorded and any safety pull still happens, and the notice goes to your approval contact — and, if no approval contact is on record, to your place&apos;s contact email on record — until a maintenance contact is named.</p>
              </div>
            </div>

            <div className="border-t border-navy-100 my-9" aria-hidden="true"></div>

            <fieldset>
              <legend className="text-navy font-heading font-semibold text-[15px] mb-3">
                The channels your place carries things through <span className="text-royal font-semibold">· Required</span>
              </legend>
              <p className="text-gray-dark text-sm mb-3">Required — if none are named, the commitment is incomplete and no special window opens until they are.</p>
              <div className="flex flex-wrap gap-3">
                {["Email newsletter", "Social accounts", "On-property — signage, in-room", "Other"].map(
                  (c) => (
                    <label
                      key={c}
                      className="inline-flex items-center gap-2.5 rounded-full border border-navy-100 bg-[#f7f9fc] px-5 py-3 text-base text-navy-dark cursor-pointer has-[:checked]:border-royal has-[:checked]:bg-royal/5"
                    >
                      <input type="checkbox" className="w-4.5 h-4.5 accent-[#2c4f9e]" />
                      {c}
                    </label>
                  )
                )}
              </div>
            </fieldset>

            <div className="mt-7">
              <label htmlFor="inq-space" className="block text-navy font-heading font-semibold text-[15px] mb-2">
                Your class space, in your own words <span className="text-gray-dark font-semibold">· Optional</span>
              </label>
              <p className="text-gray-dark text-sm mb-2">Optional — if left blank, nothing class-shaped is proposed, scheduled, or implied for your place; everything else runs.</p>
              <textarea
                id="inq-space"
                rows={4}
                placeholder="Is there a space where a class of five could run? Roughly how big — and anything we should know about it?"
                className="w-full rounded-xl border border-navy-100 bg-[#f7f9fc] px-4 py-3.5 text-lg text-navy-dark leading-relaxed focus:outline-none focus:ring-2 focus:ring-royal/50"
              />
            </div>

            <button
              type="submit"
              className="mt-10 w-full sm:w-auto inline-flex items-center justify-center bg-gold hover:bg-gold-dark text-navy-dark font-heading font-bold text-lg sm:text-xl px-10 sm:px-12 py-4 min-h-[60px] rounded-full shadow-[0_16px_36px_rgba(201,162,75,0.35)] transition-colors"
            >
              Inquire about running Go Lift Here at your business
            </button>
          </form>

          <p className="text-center mt-12">
            <Link
              href="/partners/example"
              className="text-royal font-heading font-semibold text-lg hover:underline underline-offset-4"
            >
              ← Back to the partner page
            </Link>
          </p>
        </div>
      </main>

      <footer className="bg-navy-dark">
        <div className="max-w-2xl mx-auto text-center px-5 sm:px-6 py-12">
          <p className="text-white/65 text-base leading-relaxed">
            The Azure Palms Resort &amp; Residences is a fictional property.
            This example booking page exists only to show what the Go Lift
            Here button on a partner page does.
          </p>
        </div>
      </footer>
    </div>
  );
}
