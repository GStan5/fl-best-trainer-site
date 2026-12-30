// THE GALLERY REGISTRY — showcase-first hybrid (DDA 2026-12-30, Gavin
// Q1–Q3 rulings). The /overhaul gallery is GENERATED from this list plus
// the shared component files in components/overhaul/: each element is
// named once, sits in one place, in site order, and carries the name of
// the real page it graduates to. Do not hand-write gallery sections —
// add the element here and render it from its shared component.
//
// Zones (DDA F2): "element" = visitor-facing text, proven with the real
// copy below at real lengths; only element-zone proofs count toward
// graduation. "system" = frames and mechanics; system words are lawful
// there and never count as proof.
//
// Triage (Q3, reuse decides): lane "showcase" = used on 2+ pages, or a
// selling piece (selling pieces always prove here first). Lane
// "earn-its-place" = one-use, not selling: it may be built on its real
// page and joins this gallery when a second page needs it.
//
// Selling sections gate on Gavin's verdict (Q2) before graduation;
// craft-only sections graduate on team scores.

export type GalleryZone = "element" | "system";
export type GalleryLane = "showcase" | "earn-its-place";

export interface GalleryElement {
  id: string;
  /** The element's one name — used in the gallery, the gate, the record. */
  name: string;
  zone: GalleryZone;
  /** The real page this element graduates to. */
  graduatesTo: string;
  selling: boolean;
  lane: GalleryLane;
  /** The state matrix: every state the element is proven in. */
  states: string[];
  /** The shared component file that renders it — one source, no forks. */
  component: string;
}

export const GALLERY_ELEMENTS: GalleryElement[] = [
  {
    id: "site-header",
    name: "Site header",
    zone: "system",
    graduatesTo: "All pages",
    selling: false,
    lane: "showcase",
    states: ["default", "phone menu open"],
    component: "components/overhaul/frames/Header.tsx",
  },
  {
    id: "home-hero",
    name: "Home hero",
    zone: "element",
    graduatesTo: "Home",
    selling: true,
    lane: "showcase",
    states: ["default"],
    component: "components/overhaul/frames/Band.tsx",
  },
  {
    id: "three-points",
    name: "Three points cards",
    zone: "element",
    graduatesTo: "Home",
    selling: true,
    lane: "showcase",
    states: ["default"],
    component: "components/overhaul/frames/Card.tsx",
  },
  {
    id: "guide-form",
    name: "Guide form",
    zone: "element",
    graduatesTo: "Home and Guide",
    selling: true,
    lane: "showcase",
    states: ["default", "error"],
    component: "components/overhaul/frames/FormBlock.tsx",
  },
  {
    id: "proof-counter",
    name: "Proof counter",
    zone: "element",
    graduatesTo: "Home",
    selling: true,
    lane: "showcase",
    states: ["default"],
    component: "components/overhaul/frames/StatStrip.tsx",
  },
  {
    id: "tracker-links",
    name: "Tracker links",
    zone: "element",
    graduatesTo: "Home",
    selling: false,
    lane: "earn-its-place",
    states: ["default"],
    component: "components/overhaul/frames/Band.tsx",
  },
  {
    id: "band-frame",
    name: "Band frame",
    zone: "system",
    graduatesTo: "All pages",
    selling: false,
    lane: "showcase",
    states: ["ink", "slate", "bone", "white"],
    component: "components/overhaul/frames/Band.tsx",
  },
  {
    id: "card-frame",
    name: "Card frame",
    zone: "system",
    graduatesTo: "All pages",
    selling: false,
    lane: "showcase",
    states: ["on bone", "on white"],
    component: "components/overhaul/frames/Card.tsx",
  },
];

/**
 * THE REAL HOME COPY — one source for the gallery's element zone and
 * the pilot home page (/overhaul/home). The gallery proves these exact
 * words at these exact lengths; the home page assembles them unchanged.
 * In her words, at a 3rd-grade reading level (Q-08).
 */
export const homeCopy = {
  hero: {
    headline: "Strong for life, at home",
    lead: "Learn to lift weights the safe way. Short sessions. Clear steps. Real help as you learn.",
    sub: "For older adults who want to stay strong, steady, and on their own two feet.",
    lockup: "Longboat Key, Florida",
  },
  points: [
    {
      title: "Balance",
      body: "Stand tall. Walk with ease. Feel steady on your feet each day.",
    },
    {
      title: "Core strength",
      body: "A strong core helps you lift, carry, and move with less strain.",
    },
    {
      title: "Strong bones",
      body: "Lift weights the safe way, one step at a time, to keep your bones strong.",
    },
  ],
  form: {
    heading: "Get the free guide",
    lead: "The free 7-day guide shows the first steps. Plain words. No cost.",
    label: "Your email",
    placeholder: "Type your email",
    buttonLabel: "Send my guide",
    errorText: "This field is empty. Type your email to go on.",
  },
  tracker: {
    heading: "Your plan, day by day",
    lead: "Log each workout with taps. See your counts grow. No typing, no fuss.",
    links: [
      { label: "Your page — today's workout and your numbers", href: "/overhaul/today" },
      { label: "The workout log — taps only, no typing", href: "/overhaul/workout" },
      { label: "Your entries — one count, kept for you", href: "/overhaul/entries" },
    ],
  },
} as const;
