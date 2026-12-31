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

// THE REGISTRY, AS CONFORMED BY TEAM PAGE-REVIEW PLAN A ON THE
// GALLERY ("Prove the page that exists", pass set #1's top-ranked
// plan, built 2026-12-31) — the bench now proves the page that
// exists:
// - TPR-G2: the coach band and the class band are elements, proved
//   here from the same shared components home assembles — the
//   element zone now proves all five of home's sections.
// - TPR-G1 + TPR-G3: the proof counter's recorded status is the
//   counter frame of record (the gate's own pin named it so at
//   round 2). It stands in the SYSTEM zone as a frame on record —
//   no longer an element, no longer a selling part, and its label
//   no longer claims a graduation home's loop reversed (TPR-F12
//   retired the band from the home page to a quiet sentence in
//   the coach proof).
// - TPR-G1: the tracker links element is OFF the element list.
//   Home removed the tracker band (TPR-F13) and no page assembles
//   it; an element no page runs is not proved here. The band's
//   component stays in HomeSections.tsx as the member-tour band
//   in code, unrendered, until a page carries it again.
export const GALLERY_ELEMENTS: GalleryElement[] = [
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
    // TPR-G2: home's proof, proved here — the named teacher, the
    // credential, the full verified review, the counted sentence.
    id: "coach-band",
    name: "Coach band",
    zone: "element",
    graduatesTo: "Home",
    selling: true,
    lane: "showcase",
    states: ["default"],
    component: "components/overhaul/HomeSections.tsx",
  },
  {
    // TPR-G2: home's close, proved here — the class invitation and
    // its door; the element zone ends on it, as the page does.
    id: "class-band",
    name: "Class band",
    zone: "element",
    graduatesTo: "Home",
    selling: true,
    lane: "showcase",
    states: ["default"],
    component: "components/overhaul/HomeSections.tsx",
  },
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
  {
    // Gallery Plan A "Frames for the missing media" (owner-verdict
    // diagnosis 2026-12-31, RANK 1; Part 2b Gate 2): the photo frame
    // the library lacked. Proved in both states — filled with a real
    // brand photo (brandphoto11.jpg, Gavin's standing headshot, shot
    // list item 2's interim seat) and as a labelled placeholder
    // naming shot list item 1.
    id: "photo-frame",
    name: "Photo frame",
    zone: "system",
    graduatesTo: "All pages",
    selling: false,
    lane: "showcase",
    states: ["filled — real photo", "placeholder — shot named"],
    component: "components/overhaul/frames/PhotoFrame.tsx",
  },
  {
    // Gallery Plan A (as above; Part 2b Gate 2): the video frame.
    // No real video exists yet, so the proof is the placeholder
    // state, naming shot list item 5.
    id: "video-frame",
    name: "Video frame",
    zone: "system",
    graduatesTo: "All pages",
    selling: false,
    lane: "showcase",
    states: ["placeholder — video named"],
    component: "components/overhaul/frames/VideoFrame.tsx",
  },
  {
    // Gallery Plan A (as above; Part 2b Gate 3): the teaching frame —
    // the method as a reusable element, extracted from the workout
    // page, with the lat pulldown worked end to end from the seed's
    // own exercise record.
    id: "teaching-frame",
    name: "Teaching frame",
    zone: "system",
    graduatesTo: "All pages",
    selling: false,
    lane: "showcase",
    states: ["default — method + lat pulldown worked example"],
    component: "components/overhaul/frames/TeachingFrame.tsx",
  },
  {
    // TPR-G1 + TPR-G3: the counter frame of record. The band's
    // composition (gold display numeral, the counting method on
    // the surface) is a system-zone record now, not a selling
    // proof — the composition the Avatar Fit gate retired from
    // the home page (TPR-F12) does not stand in the element zone.
    id: "proof-counter",
    name: "Proof counter",
    zone: "system",
    graduatesTo: "No page — on record",
    selling: false,
    lane: "earn-its-place",
    states: ["default"],
    component: "components/overhaul/frames/StatStrip.tsx",
  },
];

/**
 * THE REAL HOME COPY — one source for the gallery's element zone and
 * the pilot home page (/overhaul/home). The gallery proves these exact
 * words at these exact lengths; the home page assembles them unchanged.
 * In her words, at a 3rd-grade reading level (Q-08).
 */

// TPR-F16 (Plan A loop 4, "One proof, spoken once", pass set #3's
// top-ranked plan, built 2026-12-31): Ozzie Berling's Google review is
// held ONCE, here — the full sentence the coach band quotes. The
// hero's line is an excerpt OF THIS STRING, cut from it in code (the
// first clause, up to " and have noticed"), never retyped and never
// paraphrased, so the two appearances can never drift apart and the
// full review is read exactly once on the page (KANE3-1).
const berlingReviewFull =
  "I have been training with Gavin for over six months and have noticed a significant improvement in my strength, toning, balance, and flexibility.";
const berlingReviewExcerpt = berlingReviewFull.slice(
  0,
  berlingReviewFull.indexOf(" and have noticed"),
);

export const homeCopy = {
  hero: {
    // Home Plan A "The coach's page" (owner-verdict diagnosis
    // 2026-12-31, RANK 1) + TPR-G10 (name sweep 2026-12-31): the
    // headline is the locked name from the Names Register
    // (names-register-2026-12-31.md), character for character —
    // "Strength for Life". The old "Strong for life, at home" was a
    // forbidden name+place variant; it is NOT "Strength for Life
    // Anywhere" either — that name belongs to the flagship program
    // alone, and this hero names the training generally.
    headline: "Strength for Life",
    lead: "Learn to lift weights the safe way. Short sessions. Clear steps. I am right there with you as you learn.",
    sub: "For older adults who want to stay strong, steady, and on their own two feet.",
    lockup: "Longboat Key, Florida",
    // TPR-F14 (Plan A round 2, step 1): the named-teacher line rides
    // in the hero's support lines — Gavin's name, that he teaches
    // older adults in Longboat Key, one plain sentence — so the
    // first screen carries a person before any apparatus. The hero's
    // second human element is the verified review line itself,
    // read from the coach copy below (one source, never retyped).
    // TPR-F16 (loop 4): that line is now the short excerpt of the
    // review (quoteExcerpt below); the full review stands in the
    // coach band only, so the proof is spoken once.
    teacherLine: "Gavin Stanifer teaches older adults in Longboat Key.",
    // The hero's action scrolls to this page's own guide form — one
    // element, one behaviour (the header keeps the site-wide /guide
    // door; the hero's job is the form below it, and the form now
    // truly delivers). Maze C13, team page-review Plan A step 2.
    actionLabel: "Get the free guide",
    actionHref: "#guide-form",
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
      // TPR-F4 (Plan A step 4): PR-05's governed line, whole and
      // unshortened — Gavin's ruling, 2026-12-30 (Business Record
      // #289). The old "keep your bones strong" form is retired
      // everywhere; any edit that drops the second sentence voids
      // the claim (proof-claim-registry PR-05).
      body: "Exercise has been shown to improve bone density slightly. It has not been shown to prevent fractures, and we won't claim it does.",
      linkLabel: "Read more about bones",
      linkHref: "/blog/osteoporosis-weight-lifting",
    },
  ],
  form: {
    heading: "Get the free guide",
    // Home Plan A (Gate 5 — VOICE; Gate 4 — CLICK-PULL): the guide's
    // promise carries its own reassurance in one line — free, stays
    // free, no card, no bill — in Gavin's voice, in the lead itself.
    // The old defensive FAQ column beside the form (three answers to
    // objections she has not raised) is cut; see HomeSections.
    lead: "I will send you the free 7-day guide. It shows the first steps, in plain words. It is free, and it stays free. No card. No bill comes later.",
    nameLabel: "Your first name",
    namePlaceholder: "Type your first name",
    label: "Your email",
    placeholder: "Type your email",
    buttonLabel: "Send my guide",
    sendingLabel: "Sending…",
    errorText: "This field is empty. Type your email to go on.",
    nameErrorText: "This field is empty. Type your first name to go on.",
    invalidEmailText: "That email looks off. Check it, then type it once more.",
    sendErrorText:
      "It did not send. Check your name and email, then tap the button once more.",
    successHeading: "Your guide is on its way",
    successBody:
      "We sent the guide to {email}. Look in your inbox. If it is not there in a few minutes, look in your spam box.",
    downloadLabel: "Save the guide now",
    // Home Plan A: the old "answers" array (the defensive FAQ column
    // — "What happens next / What it costs / Where it comes from")
    // is REMOVED with this build. Its one true reassurance (free,
    // stays free, no card, no bill) now stands in the lead above, in
    // one line, as the plan directs. Nothing else from the column
    // survives: a selling block does not answer objections she has
    // not raised (Part 2b Gate 5, defensive-copy failure form).
    // TPR-F7 (Plan A step 5): the safety frame — the beginner/joints
    // reassurance in Gavin's own words (his Method control line,
    // dictated 2026-12-29) beside the offer, and the screening
    // pointer (PR-13's mechanism, plain form) inside the guide flow,
    // before any exercise content is promised.
    safetyLine:
      "New to lifting, or sore joints? Start light. Go slow. You are in control of the weight the whole time.",
    screeningLine:
      "First, a short health check. The guide starts with one. If it flags chest pain or dizzy spells, stop and see your doctor first.",
  },
  coach: {
    // TPR-F5 (Plan A step 9): human proof — the teacher named with
    // his credential as the business states it, and one Google
    // review line, verbatim. The quote is a complete sentence from
    // Ozzie Berling's Google review, word-for-word as published on
    // the live blog (Post 6, 2026-12-11, verified against the live
    // listing then); the credit names the review's own byline and
    // links to the listing, with the rating and the review count
    // printed together (proof-claim-registry rule for the listing:
    // 5.0 stars, 5 reviews).
    heading: "Your coach",
    nameLine: "Gavin Stanifer — NASM-CPT",
    // Home Plan A (Gate 5 — VOICE): his line in his own voice.
    line: "I lead the classes at the park. I wrote the guide. Come as you are — we start where you are.",
    // TPR-F12 (Plan A round 2, step 2): the counted hours leave the
    // gold display band and live here as a quiet sentence inside the
    // human proof — the plan's own words, with the counted number
    // itself composed from the counted record (lib/overhaul/counter)
    // at render, never typed here. The one-sentence how-we-count and
    // the full count ride with this sentence (config counter keys).
    hoursSentence: "hours of classes taught, counted one by one.",
    quote: berlingReviewFull,
    // Home Plan A supersedes TPR-F16's excerpt arrangement: the
    // client voice on the first screen is no longer cut to a teaser
    // — the hero now carries this FULL sentence (the quote field
    // above, read whole), and the coach band no longer repeats it
    // (it keeps her credit and the rating). quoteExcerpt stands on
    // the record for the earlier build; no section reads it now.
    quoteExcerpt: berlingReviewExcerpt,
    credit: "Ozzie Berling, Google review",
    creditHref:
      "https://www.google.com/maps/place/?q=place_id:ChIJBeKJaOk0m4URoAJ6kSwV3HQ",
    ratingLine: "5.0 stars — 5 reviews on Google",
  },
  classes: {
    // TPR-F6, class leg (Plan A step 7): the class door — hours and
    // place ride from config (site.whereLines / site.hoursLines, the
    // same source the footer reads); how to join resolves to the
    // live booking link. The program leg is FENCED to the PLAN-029
    // door build — nothing on this page names the Starter.
    heading: "Train with us at the park",
    lead: "Small group classes. Five people at most in each one.",
    // TPR-F13 (Plan A round 2, step 3): the class invitation's
    // second half — the plan's own words for where a beginner
    // stands on her first day.
    beginnerLine: "Beginners start where they are.",
    joinLine: "Book your first class online. Pick a time that suits you.",
    linkLabel: "Book a class",
    linkHref: "/booking",
  },
  tracker: {
    heading: "Your plan, day by day",
    // TPR-F10 (Plan A step 8): the band is labelled for a non-member,
    // and carries the same sample disclosure the destination pages
    // carry on their own faces.
    memberLabel: "Member pages — here is a look inside.",
    lead: "Members log each workout with taps and watch their counts grow. These pages show a sample member with sample numbers.",
    links: [
      { label: "Your page — today's workout and your numbers", href: "/overhaul/today" },
      { label: "The workout log — taps only, no typing", href: "/overhaul/workout" },
      { label: "Your entries — one count, kept for you", href: "/overhaul/entries" },
    ],
  },
} as const;
