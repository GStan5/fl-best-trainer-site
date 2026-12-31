#!/usr/bin/env node
/**
 * VISUAL + FUNCTIONAL GATE — automated visitor-size and feature check for
 * the overhaul preview.
 *
 * Gavin's directive (2026-12-29): nothing pushes to the preview branch until
 * an automated system has checked the pages at all visitor screen sizes for
 * layout breakage and correctness — and (scope expansion, same morning) the
 * gate must test actual FEATURES AND FUNCTIONS, not only screenshots: click
 * every tappable element, follow internal links, exercise the forms, and
 * catch dead buttons. Gavin should only ever need a quick scan of the
 * preview, never hours of checking.
 *
 * The gate boots the production build with dummy env values only (the
 * overhaul pages never touch the production database), renders every route
 * in the ROUTE MANIFEST below in headless Chromium (Playwright), and runs:
 *
 * VISUAL LAYER — per route, per viewport (360x800, 390x844, 768x1024,
 * 1366x768, 1920x1080):
 *   (a) a full-page screenshot saved for the human quick-scan
 *   (b) no horizontal overflow (document scrollWidth > clientWidth = FAIL)
 *   (c) named elements present exactly the expected number of times
 *       (the manifest below is the harness config — edit it there)
 *   (d) no failed image loads (broken <img> or image response >= 400)
 *   (e) no page console errors (cross-origin analytics noise and Vercel
 *       platform scripts — `/_vercel/*`, served by Vercel when deployed and
 *       404 under a local `next start` — are reported verbatim as WARN,
 *       never silently dropped; same-origin page errors FAIL)
 *   (f) on mobile viewports, every measurable tap target is >= 44x44px
 *       (the FL law, Look Bible LB-25 — the gate opened at 40px, which
 *       was Plúr's measured stepper width, not FL's floor; the shell
 *       restyle of 2026-12-30 raised it: inventory Q-03, the
 *       older-reader floor wins over the baseline)
 *
 * FUNCTIONAL LAYER — per route, at 390x844 and 1366x768:
 *   (g) every tappable element (links, buttons, inputs, controls) is
 *       clicked on a fresh page load: a click that throws, fires a page
 *       error, or navigates to an HTTP >= 400 page is a DEAD CONTROL = FAIL
 *   (h) every internal link on the page is followed one hop and the
 *       destination verified: HTTP 404 = FAIL always; HTTP >= 500 or
 *       console errors on a manifest route = FAIL; on a legacy (non-
 *       manifest) route they are reported verbatim as WARN, because this
 *       gate boots with dummy env and cannot prove a legacy data page's
 *       production behaviour — it does NOT crawl the legacy site, it only
 *       verifies the one hop the overhaul's own links take
 *   (i) forms named in the manifest are exercised: filled and submitted;
 *       the /overhaul sample form is designed to send nothing, so any
 *       non-GET request, any navigation, or any error on submit = FAIL
 *   (j) COLOUR LOCK (Gavin's fence, 2026-12-29): the overhaul uses ONLY
 *       the approved palette — the colours in lib/overhaul/tokens.ts.
 *       Per route, per viewport, the rendered computed colours
 *       (backgrounds, text, borders with a visible width/style, and
 *       box-shadows) are sampled from the live DOM; any colour that is
 *       not in the token set FAILs the gate and is listed verbatim.
 *       Fully transparent values are ignored; box-shadows may be
 *       black-alpha only. The allowed set is parsed out of tokens.ts
 *       itself, so the lock tracks the one source of truth. A text
 *       colour is sampled on the elements that carry text (an element
 *       that paints no glyphs has no rendered text colour to lock).
 *   (k) COLOUR ROLES (Gavin, 2026-12-29; the Colour Usage Standard's
 *       jobs): Pastel never carries text (not as a text colour, and no
 *       text sits on a pastel fill). Gold appears only on the ink-black
 *       band and only on a counted number; gold is never a fill. Door
 *       blue appears only on tappable elements (or inside them), and
 *       the reserved-job colours (rust, gold, pastel) never appear on
 *       tappables — ink primary buttons and slate secondaries are the
 *       standard's own button shapes and are not door's job to police.
 *       Stone is captions only: never on or inside a tappable, never a
 *       headline, and only on white (captions on bone are ink-black).
 *   (l) CONTRAST FLOORS: every rendered text element's colour is
 *       measured against its effective ground (opacity blended); body
 *       text below the floor in lib/overhaul/config.ts pageRules
 *       (4.5:1, the floor every pair in the Usage Standard meets) FAILs.
 *   (m) COUNTER HONESTY: a gold number must share its band (nearest
 *       <section>) with its "how we count" method line, or it FAILs.
 *   (n) BANNED-WORDS SCAN: the page's visible text is scanned for the
 *       banned list in lib/overhaul/config.ts pageRules.bannedWords —
 *       the legacy class title, competitor names named in Stan's
 *       studies, and the fenced claim forms from the proof-claim
 *       registry's X-rules. The list is data in config, not code here.
 *   (o) 3RD-GRADE COPY CHECK: Flesch-Kincaid grade of the page's
 *       visible text must be <= pageRules.maxReadingGrade (3, the Q-08
 *       law). A sentence unit is a punctuated sentence OR a text-block
 *       line — page copy is read block by block (headings, labels, list
 *       lines), and the counts are printed with the grade so the model
 *       is on the record. The hardest words (>= 3 syllables) are listed
 *       verbatim in the report either way — a legitimate word that
 *       trips the check is reported, never silently exempted.
 *       SCOPE (Gavin's ruling, 2026-12-29, TEAM pick): this check binds
 *       CUSTOMER-FACING routes only. Routes under a prefix listed in
 *       config pageRules.readingGradeExcludes ("/internal") are not
 *       scored: the stub-map is an internal working surface whose text
 *       mirrors the decision register's own wording, and rewriting it
 *       to grade 3 would falsify the record. On an excluded route the
 *       gate still measures and prints the grade, recorded as WARN /
 *       out of scope with the ruling named — the exclusion is Gavin's,
 *       documented here and in config, never a silent exemption. No
 *       other check is scoped: every other check binds internal routes
 *       exactly as it binds customer routes.
 *   (p) PRICES IN CONFIG ONLY: overhaul page/component/seed sources are
 *       scanned for $ price literals; any price typed outside
 *       lib/overhaul/config.ts FAILs, listed verbatim with file:line.
 *   (q) LOAD ORDER (Look Bible LB-23, added in the shell restyle,
 *       2026-12-30): the main act arrives in the first HTML. Per route,
 *       the raw server-rendered document is fetched (no browser, no
 *       script runs), script/style bodies are stripped, and the page
 *       heading plus every manifest element's named text must be
 *       present in that first HTML. An act that only appears after
 *       client script runs FAILs, named verbatim.
 *   (r) RESERVED BOXES (Look Bible LB-24, added in the shell restyle,
 *       2026-12-30): every image ships with its space reserved. Per
 *       route, per viewport, every <img>/<video> must carry width +
 *       height attributes or a CSS aspect-ratio, so late media cannot
 *       shift the page under the reader (the audit's finding was a
 *       story page shifting at CLS 0.199 despite consistent ratios —
 *       the box must be reserved, not just consistent).
 *
 * EXTENDING THE MANIFEST: when a wave adds a page, add one entry to PAGES
 * with its path, its named elements, and (if it has a form) a formTest.
 * Every check then applies to it automatically.
 *
 * Every check reports PASS/FAIL with the failing detail verbatim — never
 * summarised. One report lands in test-results/visual/REPORT.md and the
 * script exits nonzero when anything fails, so it can gate a push:
 *
 *   npm run test:visual                       # build + boot + check (the gate)
 *   VISUAL_SKIP_BUILD=1 npm run test:visual   # reuse the existing build
 *
 * Engine: Playwright (devDependency). Browser: Playwright's own Chromium if
 * installed; otherwise the newest Chromium already in ~/.cache/ms-playwright
 * is driven via executablePath (no download needed).
 */

const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const RESULTS_DIR = path.join(ROOT, "test-results", "visual");
const PORT = Number(process.env.VISUAL_PORT || 3217);
const BASE = `http://127.0.0.1:${PORT}`;

/* ------------------------------------------------------------------ */
/* HARNESS CONFIG — viewports, route manifest, named elements, forms.  */
/* ------------------------------------------------------------------ */

const VIEWPORTS = [
  { name: "360x800", width: 360, height: 800, mobile: true },
  { name: "390x844", width: 390, height: 844, mobile: true },
  { name: "768x1024", width: 768, height: 1024, mobile: false },
  { name: "1366x768", width: 1366, height: 768, mobile: false },
  { name: "1920x1080", width: 1920, height: 1080, mobile: false },
];

/* Functional pass runs at one phone and one desktop size per route. */
const FUNCTIONAL_VIEWPORTS = [
  { name: "390x844", width: 390, height: 844, mobile: true },
  { name: "1366x768", width: 1366, height: 768, mobile: false },
];

const MIN_TAP_PX = 44;

/**
 * ROUTE MANIFEST — one entry per overhaul route. `elements` are the named
 * elements the visual layer counts exactly. `formTest` (optional) tells the
 * functional layer how to exercise the route's form: which fields to fill
 * (by their labels), which button submits, and the designed behaviour —
 * either sendsNothing (any non-GET request on submit = FAIL) or, since
 * the Plan A build (2026-12-31), expectPost + successText: the submit
 * must fire exactly one POST to the named route and land on the named
 * confirmation state, and an empty submit must show the designed error
 * (emptyErrorText) and send nothing.
 */
const PAGES = [
  {
    path: "/overhaul",
    slug: "overhaul",
    elements: [
      { name: "site header", selector: "header", count: 1 },
      {
        // TPR-F12 note (Plan A round 2, 2026-12-31): this pin was
        // UNCHANGED in substance then — the gallery's element zone
        // carried the counter band (the frame of record) and did
        // not render the CoachBand, so the counted number stood in
        // one section here; F12's sentence form stands on the home
        // page, pinned there. (A round-2 draft of this pin read
        // count 2 on the assumption the gallery renders the coach
        // band; the gate's first round-2 run proved it did not —
        // found 1.)
        // TPR-G2/G3 (gallery Plan A, 2026-12-31): the count is now
        // 2, on the record — the gallery renders the CoachBand in
        // its element zone (TPR-G2), whose counted sentence carries
        // 845 in sentence form, and the counter band stands in the
        // system zone as the counter frame of record (TPR-G3),
        // carrying 845 as the gold display numeral. Each stands in
        // its ruled form, in its ruled zone; the pin counts both.
        name: "sections carrying the counted number (845) — coach sentence + counter frame of record (TPR-G2/G3)",
        selector: "section",
        textIncludes: "845",
        count: 2,
      },
      {
        // TPR-F3 (Plan A step 6, 2026-12-31): the pounds line stays OFF
        // the proof band until the counted total clears the config
        // threshold — at the preview's counted 0 it must be ABSENT.
        // Was count 1 ("counter band showing member pounds counted
        // (F-04)") until this build; the pin now asserts the absence.
        name: "pounds line off the proof band below the counted threshold (TPR-F3)",
        selector: "section",
        textIncludes: "pounds lifted by all members",
        count: 0,
      },
      {
        name: "PR-05 bone line, whole, on the points band (TPR-F4)",
        selector: "section",
        textIncludes: "improve bone density slightly",
        count: 1,
      },
      {
        name: "element zone heading",
        selector: "h2",
        textIncludes: "Real words zone",
        count: 1,
      },
      {
        // 3 three-points cards + 4 card-frame state cards. Was 5 until
        // 2026-12-30: Lane A F1 — the registry claims card-frame states
        // "on bone, on white" but only two on-bone cards rendered; the
        // on-white card now renders, so the pin moves 5 → 6.
        // TPR-G5 (gallery Plan A, 2026-12-31): the on-white state
        // completes its two-column grid with the frame's second card
        // (the empty-measure finding) — the pin moves 6 → 7.
        name: "cards (three points + card frame states)",
        selector: "article",
        count: 7,
      },
      {
        name: "guide form in two states (default + error)",
        selector: "form",
        count: 2,
      },
      { name: "page heading (h1)", selector: "h1", count: 1 },
      {
        // Gallery Plan A "Frames for the missing media" (2026-12-31):
        // the photo frame's placeholder state, naming shot list
        // item 1. Home Plan A (2026-12-31) delta, attributed: the
        // bench also renders home's shared hero and class bands,
        // which now carry their own designed placeholders (hero,
        // item 6; class band, item 1) — three sections on the bench
        // carry a placeholder label: the frame proof + those two.
        name: "photo frame placeholder naming its shot (gallery Plan A; +2 home Plan A shared bands)",
        selector: "section",
        textIncludes: "photograph to come",
        count: 3,
      },
      {
        name: "video frame placeholder naming its video (gallery Plan A)",
        selector: "section",
        textIncludes: "video to come",
        count: 1,
      },
      {
        name: "teaching frame method line (gallery Plan A)",
        selector: "section",
        textIncludes: "Squeeze, HOLD",
        count: 1,
      },
      {
        // The photo frame's filled state + home's coach band, which
        // home Plan A (2026-12-31) seats with the same real photo:
        // exactly two real <img> on the bench, both
        // brandphoto11.jpg (shot list item 2 interim). Delta
        // attributed: +1 from the coach band's filled slot.
        name: "photo frame filled state + coach band — two real images (gallery Plan A; home Plan A)",
        selector: "img",
        count: 2,
      },
    ],
    formTest: {
      nameFieldLabel: "Your first name",
      nameFillValue: "Marjorie",
      fieldLabel: "Your email",
      fillValue: "gate@example.com",
      submitLabel: "Send my guide",
      secondaryLabel: "Not now",
      expectPost: "/api/guide-signup",
      successText: "Your guide is on its way",
      emptyErrorText: "This field is empty",
    },
  },
  {
    // Pilot graduation (DDA F6-1): the real home page assembled from
    // the gallery's proven elements, same shared sections, real copy.
    path: "/overhaul/home",
    slug: "overhaul-home",
    elements: [
      { name: "site header", selector: "header", count: 1 },
      {
        // TPR-F12 (Plan A round 2, 2026-12-31): the gold stat band is
        // off this page — the counted hours stand once, as a quiet
        // sentence inside the coach proof. Was "counter band showing
        // the counted number (845)" (the StatStrip section) until
        // this build; the one remaining 845 section is the coach's.
        name: "counted hours as a sentence inside the coach proof, no stat band (TPR-F12)",
        selector: "section",
        textIncludes: "845",
        count: 1,
      },
      {
        // TPR-F3 (Plan A step 6, 2026-12-31): the pounds line stays OFF
        // the proof band until the counted total clears the config
        // threshold — at the preview's counted 0 it must be ABSENT.
        // Was count 1 ("counter band showing member pounds counted
        // (F-04)") until this build; the pin now asserts the absence.
        name: "pounds line off the proof band below the counted threshold (TPR-F3)",
        selector: "section",
        textIncludes: "pounds lifted by all members",
        count: 0,
      },
      {
        name: "PR-05 bone line, whole, on the points band (TPR-F4)",
        selector: "section",
        textIncludes: "improve bone density slightly",
        count: 1,
      },
      {
        // TPR-F14 (Plan A round 2, 2026-12-31): the named-teacher
        // line stands in the hero — the first screen carries the
        // person. New pin with this build.
        name: "named-teacher line in the hero (TPR-F14)",
        selector: "section",
        textIncludes: "teaches older adults in Longboat Key",
        count: 1,
      },
      {
        // TPR-F5, re-keyed by Plan A round 2: the pin's text was
        // "Gavin Stanifer" (count 1) until this build — the hero's
        // teacher line (TPR-F14) now names him too, so the coach
        // band's own pin keys on the credential line, which stands
        // in the coach band alone.
        name: "coach named with his credential (TPR-F5)",
        selector: "section",
        textIncludes: "NASM-CPT",
        count: 1,
      },
      {
        // Home Plan A (2026-12-31) delta, attributed: the hero's
        // photo slot now also names the park (shot list item 6,
        // "Gavin coaching one person at Bayfront Park"), so two
        // sections carry the park's name — the hero and the class
        // band. The class band's own proof is unchanged in substance.
        name: "class band with the park and the booking door (TPR-F6; + hero slot names the park, home Plan A)",
        selector: "section",
        textIncludes: "Bayfront Park",
        count: 2,
      },
      {
        // TPR-F13 (Plan A round 2, 2026-12-31): the tracker band is
        // OFF the visitor home page — the page ends on the class
        // invitation. Was count 1 ("tracker band labelled for a
        // non-member (TPR-F10)") until this build; the pin now
        // asserts the absence.
        name: "tracker band off the visitor home page (TPR-F13)",
        selector: "section",
        textIncludes: "Member pages",
        count: 0,
      },
      { name: "point cards", selector: "article", count: 3 },
      { name: "guide form", selector: "form", count: 1 },
      { name: "page heading (h1)", selector: "h1", count: 1 },
      {
        // Home Plan A (2026-12-31): the locked headline — the hero
        // section names the training "Strength for Life" (TPR-G10;
        // the forbidden "at home" variant is gone from the source).
        name: "locked headline Strength for Life in the hero (TPR-G10, home Plan A)",
        selector: "section",
        textIncludes: "Strength for Life",
        count: 1,
      },
      {
        // Home Plan A (Gate 3): the method taught on the page — the
        // teaching frame's method line stands in exactly one
        // section (the method band).
        name: "method taught on the page — teaching frame method line (home Plan A)",
        selector: "section",
        textIncludes: "Squeeze, HOLD",
        count: 1,
      },
      {
        // Home Plan A (Gate 2): two designed photo placeholders
        // stand on this page (hero, shot list item 6; class band,
        // shot list item 1) — the coach band's slot is filled with
        // a real photo and carries no placeholder label.
        name: "two designed photo placeholders — hero + class band (home Plan A)",
        selector: "section",
        textIncludes: "Photograph to come",
        count: 2,
      },
      {
        // Home Plan A (Gate 2): one video slot, in the method band,
        // awaiting the lat pulldown demonstration (item 3).
        name: "one video slot in the method band (home Plan A)",
        selector: "section",
        textIncludes: "Video to come",
        count: 1,
      },
    ],
    formTest: {
      nameFieldLabel: "Your first name",
      nameFillValue: "Marjorie",
      fieldLabel: "Your email",
      fillValue: "gate@example.com",
      submitLabel: "Send my guide",
      secondaryLabel: "Not now",
      expectPost: "/api/guide-signup",
      successText: "Your guide is on its way",
      emptyErrorText: "This field is empty",
    },
  },
  {
    // Internal working surface — its text mirrors the decision
    // register's own wording. The reading-grade check does not score
    // it (customer-facing routes only; Gavin's ruling, 2026-12-29 —
    // see check (o) and config pageRules.readingGradeExcludes). Every
    // other check binds it in full.
    path: "/internal/stub-map",
    slug: "stub-map",
    elements: [
      { name: "site header", selector: "header", count: 1 },
      { name: "main landmark", selector: "main", count: 1 },
      { name: "page heading (h1)", selector: "h1", count: 1 },
      { name: "stub + fenced tables", selector: "table", count: 2 },
    ],
  },
  {
    // Wave 1 — her page (F-08): today's workout entry point, her pounds,
    // her finished workouts, the one-line loyalty view.
    path: "/overhaul/today",
    slug: "overhaul-today",
    elements: [
      { name: "site header", selector: "header", count: 1 },
      { name: "page heading (h1)", selector: "h1", count: 1 },
      {
        name: "start today's workout link",
        selector: "a",
        textIncludes: "Start today's workout",
        count: 1,
      },
      {
        // TPR-T1 (Look-Over Plan A on /overhaul/today, pass set #1):
        // a person meets her in the first screen — her name and a word
        // from Gavin, in the header band.
        name: "coach greeting in the header band (TPR-T1)",
        selector: "p",
        textIncludes: "Gavin here",
        count: 1,
      },
      {
        // TPR-T2 (same build): the display numerals are retired — her
        // counts stand as sentences in the story block, so the pin now
        // reads the sentence that carries them. Was "Pounds you have
        // lifted" (the counter card's caption) until this build.
        // TPR-T9 (pass set #2 Plan A): the citation now names the
        // entries — "counted from your entries" — agreeing with the
        // door's new name below. Was "counted from your log" until
        // that build.
        name: "her counts in sentence form (F-08, TPR-T2)",
        selector: "p",
        textIncludes: "counted from your entries",
        count: 1,
      },
      {
        // TPR-T3 (pass set #1 build): the story block closes with a
        // real door to the ledger its counts are counted from.
        // TPR-T9 (pass set #2 Plan A): the door takes the destination's
        // own name — it opens /overhaul/entries, so it reads "See your
        // entries", joining the entries line's door (TPR-T5): one
        // destination, one name, two doors — hence count 2. Was
        // "See your log", count 1, until that build.
        name: "entries doors under the destination's own name (TPR-T3, renamed by TPR-T9)",
        selector: "a",
        textIncludes: "See your entries",
        count: 2,
      },
      {
        // TPR-T4 (same build): First Light is explained in one plain
        // line — what the light is and what it gives her.
        name: "First Light explained in one line (TPR-T4)",
        selector: "p",
        textIncludes: "you choose a free reward",
        count: 1,
      },
      {
        name: "loyalty one line (F-08)",
        selector: "p",
        textIncludes: "to go to First Light",
        count: 1,
      },
    ],
  },
  {
    // Wave 1 — the workout logger (F-03 + the method spec): two seeded
    // exercise cards, the finish flow. (The system recap strip that
    // stood on screen here is cut by workout Plan A — TPR-W13, the
    // absence pin below.)
    // The functional layer clicks every control — ghost confirm, steppers,
    // effort chips, note toggles, and Finish workout itself.
    // The Look-Over pass set #1 Plan A (2026-12-31) adds the pins below:
    // the Method's step names in order on the squat card (TPR-W1), the
    // unit spelled "pounds" with "lb" absent (TPR-W2), the per-set
    // effort openers absent (TPR-W6), and the coach named on the cue
    // (TPR-W8). The flow rows (TPR-W3/W4) are post-click states — the
    // capture pack's states prove them, not load-time pins.
    // Pass set #2's Plan A ("The tool first, adopted", 2026-12-31) adds
    // one pin: the teaching stands below the sets under its own name on
    // each card (TPR-W5 — the method-spec card-order amendment, on the
    // record). The order itself is read from the pack's words, not pins.
    // Workout Plan A "Show the movement" (owner-verdict diagnosis
    // 2026-12-31) pin deltas, each attributed in place below: the foot
    // method strip pin flips to an ABSENCE pin (TPR-W13 — the strip is
    // cut; the method stands on every card), the demonstration slots
    // are pinned by their labels (TPR-W10), and the header's action on
    // this page is pinned as the entries door with the guide action
    // absent (TPR-W14). The collapse (TPR-W11) and the payoff panel
    // (TPR-W12) are post-tap states — the capture pack's states prove
    // them, not load-time pins, as with TPR-W3/W4 before them.
    path: "/overhaul/workout",
    slug: "overhaul-workout",
    elements: [
      { name: "site header", selector: "header", count: 1 },
      { name: "page heading (h1)", selector: "h1", count: 1 },
      { name: "exercise cards", selector: "article", count: 2 },
      {
        // TPR-W13 absence pin (workout Plan A, 2026-12-31): the foot
        // method strip is CUT — it restated as a slogan what every
        // card already teaches. Was count 1 ("system recap strip
        // (the method, always on screen)", textIncludes "Initiate")
        // until this build; the pin now asserts the strip's absence
        // by its own slogan line — the strip's control line, which
        // stands nowhere else on this page (the step names
        // themselves live on in every card's teaching, as they
        // should, so they cannot carry an absence pin).
        name: "no foot method strip (TPR-W13)",
        selector: "aside",
        textIncludes: "You are in control of the weight the whole time",
        count: 0,
      },
      {
        // TPR-W10 (workout Plan A): the lat pulldown card's
        // demonstration slot names the start position it awaits —
        // shot list item 3, in the seed's own words.
        name: "lat pulldown demonstration slot, start position (TPR-W10)",
        selector: "article",
        textIncludes: "Lat pulldown demonstration — start position",
        count: 1,
      },
      {
        // TPR-W10: the same card's finish position (shot list item 3).
        name: "lat pulldown demonstration slot, finish position (TPR-W10)",
        selector: "article",
        textIncludes: "Lat pulldown demonstration — finish position",
        count: 1,
      },
      {
        // TPR-W10: the goblet squat card's start position —
        // shot list item 4, in the seed's own words.
        name: "goblet squat demonstration slot, start position (TPR-W10)",
        selector: "article",
        textIncludes: "Goblet squat demonstration — start position",
        count: 1,
      },
      {
        // TPR-W10: the same card's finish position (shot list item 4).
        name: "goblet squat demonstration slot, finish position (TPR-W10)",
        selector: "article",
        textIncludes: "Goblet squat demonstration — finish position",
        count: 1,
      },
      {
        // TPR-W14 (workout Plan A): the header's one action on this
        // page is the entries door — she is already in; the guide
        // link courts a stranger.
        name: "header action is the entries door on this page (TPR-W14)",
        selector: "header",
        textIncludes: "See your entries",
        count: 1,
      },
      {
        // TPR-W14 absence pin: the guide action stands nowhere in
        // this page's header.
        name: "no guide action in this page's header (TPR-W14)",
        selector: "header",
        textIncludes: "Get the free guide",
        count: 0,
      },
      {
        name: "finish workout button",
        selector: "button",
        textIncludes: "Finish workout",
        count: 1,
      },
      {
        name: "ghost weight buttons (last session, tap to confirm)",
        selector: "button",
        textIncludes: "Tap if the same",
        count: 6,
      },
      {
        // TPR-W1: the squat's opening descent carries the FIRST step's
        // name (it once carried the fourth's).
        name: "squat descent named Stretch (TPR-W1)",
        selector: "article",
        textIncludes: "Stretch: sit your hips back and down",
        count: 1,
      },
      {
        // TPR-W1: the closing lowering carries the fourth step's name
        // (it once stood unnamed).
        name: "squat lowering named Stretch back out (TPR-W1)",
        selector: "article",
        textIncludes: "Stretch back out: lower back down slow",
        count: 1,
      },
      {
        // TPR-W1 absence pin: the wrong label stands on no card.
        name: "no card names the descent Stretch back out (TPR-W1)",
        selector: "article",
        textIncludes: "Stretch back out: sit your hips back",
        count: 0,
      },
      {
        // TPR-W2 absence pin: the visible unit is "pounds" from the
        // one source; " lb" stands on no card.
        name: "unit spelled pounds, never lb, on the cards (TPR-W2)",
        selector: "article",
        textIncludes: " lb",
        count: 0,
      },
      {
        // TPR-W6 absence pin: the per-set effort openers are gone —
        // the effort question stands at the exercise and workout
        // levels only, as the method spec names them.
        name: "no per-set effort openers (TPR-W6)",
        selector: "button",
        textIncludes: "Add effort for this set",
        count: 0,
      },
      {
        // TPR-W8: the weekly cue carries its coach's name.
        name: "coach named on the weekly cue (TPR-W8)",
        selector: "p",
        textIncludes: "From your coach, Gavin Stanifer",
        count: 1,
      },
      {
        // TPR-W5 (pass set #2 Plan A, "The tool first, adopted"): the
        // teaching stands below the sets under its own name — the
        // method-spec card-order amendment, on the record. One
        // heading per card, both cards.
        name: "the method named below the sets on each card (TPR-W5)",
        selector: "article",
        textIncludes: "The method for this one",
        count: 2,
      },
    ],
  },
  {
    // Wave 1 — the entries ledger (L-01/L-02/L-03): one system, the
    // balance, the rates, the counted lines.
    // Plan A on /overhaul/entries (STAN-57, pass set #1 — "Hers
    // first, counted here", 2026-12-31) rebuilt the page around its
    // owner; the pin sweep below is that build's: the earner pin's
    // text moved to the explained line (TPR-E7), and one pin per
    // built row was added, each attributed in place.
    // Pass set #2's Plan A ("Fit the ledger to her hand",
    // 2026-12-31) adds one pin: the phone blocks' reading lines
    // (TPR-E8), attributed in place below.
    path: "/overhaul/entries",
    slug: "overhaul-entries",
    elements: [
      { name: "site header", selector: "header", count: 1 },
      { name: "page heading (h1)", selector: "h1", count: 1 },
      {
        // TPR-E1: a person stands at the head of her ledger — her
        // coach's word, in the head band.
        name: "the coach's word at the head of the ledger (TPR-E1)",
        selector: "p",
        textIncludes: "Gavin here",
        count: 1,
      },
      {
        name: "entries balance line (L-01/L-02)",
        selector: "p",
        textIncludes: "entries in your balance",
        count: 1,
      },
      {
        // TPR-E6: the heading ladder is real — the page's h1, then
        // the section cards at h2, nothing else at h2.
        // Delta (entries Plan A, 2026-12-31): 2 → 5 — the build adds
        // three h2 sections (the three-lines card TPR-E9, the story
        // card TPR-E11, the giveaway card TPR-E13) and the coach-note
        // band's h2 (TPR-E12) beside the two standing cards.
        name: "section headings at h2, below the page title (TPR-E6, entries Plan A)",
        selector: "h2",
        count: 5,
      },
      {
        // TPR-E10 (entries Plan A): the page leads with her story —
        // her last workout, told in a sentence, in the head band.
        name: "her story leads the page — the last workout in a sentence (TPR-E10)",
        selector: "p",
        textIncludes: "Your last workout",
        count: 1,
      },
      {
        // TPR-E9 (entries Plan A): the full mechanics stand one tap
        // deeper behind their named door — the door's label stands
        // exactly once.
        name: "the mechanics behind their named door (TPR-E9)",
        selector: "summary",
        textIncludes: "How entries work",
        count: 1,
      },
      {
        // TPR-E13 (entries Plan A): the giveaway door's closed state
        // stands on the page's face, honestly — no giveaway is open
        // and no next date stands in the records (config nulls).
        name: "the giveaway's closed state, stated plainly (TPR-E13)",
        selector: "p",
        textIncludes: "No giveaway is open today",
        count: 1,
      },
      {
        // TPR-E13 absence pin: the old promise-of-a-future-door line
        // stands nowhere on the page.
        name: "no promise-of-a-future-door line (TPR-E13)",
        selector: "p",
        textIncludes: "you will join it from this page",
        count: 0,
      },
      {
        // TPR-E11 (entries Plan A): her progress read back as
        // teaching — the December line from her own record.
        name: "her progress read back as teaching (TPR-E11)",
        selector: "p",
        textIncludes: "Your pulldowns build strength",
        count: 1,
      },
      {
        // TPR-E12 (entries Plan A): the coach-note band carries his
        // line on her month, in his recorded voice (his /today
        // greeting line, verbatim).
        name: "the coach's line on her month (TPR-E12)",
        selector: "p",
        textIncludes: "I am proud of the work you are putting in",
        count: 1,
      },
      {
        // TPR-E12 (entries Plan A, Gate 2): one designed photo
        // placeholder stands on this page (the class photo band,
        // shot list item 1) — the coach-note slot is filled with a
        // real photo and carries no placeholder label.
        name: "one designed photo placeholder — the class band (TPR-E12)",
        selector: "section",
        textIncludes: "Photograph to come",
        count: 1,
      },
      {
        name: "free rate line with the weekly cap (L-02)",
        selector: "li",
        textIncludes: "up to 3 a week",
        count: 1,
      },
      {
        // TPR-E7: the insider term is explained in her words in the
        // same line — the pin's text moved from the unexplained
        // "Show Your Work earners" to the explained line.
        name: "earner rate line, explained in her words (L-03, TPR-E7)",
        selector: "li",
        textIncludes: "Show Your Work is the group",
        count: 1,
      },
      {
        // TPR-E7 absence pin: the unexplained insider line stands
        // nowhere on the page.
        name: "no unexplained Show Your Work earners line (TPR-E7)",
        selector: "li",
        textIncludes: "Show Your Work earners",
        count: 0,
      },
      {
        // TPR-E4: the season is named with its end, from config —
        // the reset carries its date.
        name: "the season named with its end (TPR-E4)",
        selector: "li",
        textIncludes: "It ends on",
        count: 1,
      },
      {
        // TPR-E7 absence pin: free is said once, in the plain word —
        // the cost-framed telling stands nowhere.
        name: "no cost-framed telling of free (TPR-E7)",
        selector: "li",
        textIncludes: "It costs 0 entries",
        count: 0,
      },
      { name: "entries ledger table", selector: "table", count: 1 },
      {
        // TPR-E2: each finished workout's line carries the pounds
        // that workout counted — the column the citation names.
        name: "counted pounds on the ledger lines (TPR-E2)",
        selector: "th",
        textIncludes: "Pounds counted",
        count: 1,
      },
      {
        // TPR-E8 (pass set #2 Plan A — "Fit the ledger to her
        // hand", 2026-12-31): at phone size the ledger's lines
        // leave the five-column table and stand as stacked
        // blocks — one reading line per ledger line, carrying
        // its pounds counted · entries · balance. The pin counts
        // the blocks' reading lines (one per seeded ledger
        // line); the desktop table stands exactly as composed
        // (its own pins above are unchanged).
        name: "the ledger's lines as phone blocks — every value in one reading line (TPR-E8)",
        selector: "li",
        textIncludes: "pounds counted",
        count: 3,
      },
      {
        // TPR-E2: her counted total stands beside the lines, from
        // the same counted source /today's story reads.
        name: "her counted total beside the lines (TPR-E2)",
        selector: "p",
        textIncludes: "pounds in all",
        count: 1,
      },
      {
        // TPR-E5: the page closes with a real door onward — to the
        // workout that earns the next entries, under the same name
        // /today's door carries.
        name: "the onward door to the earning (TPR-E5)",
        selector: "a",
        textIncludes: "Start today's workout",
        count: 1,
      },
    ],
  },
];

const MANIFEST_PATHS = new Set(PAGES.map((p) => p.path));

/**
 * COLOUR LOCK — the approved palette, parsed from the one source of truth
 * (lib/overhaul/tokens.ts, the 2026-12-29 approval). Returns Chromium-style
 * "rgb(r, g, b)" strings. Throws if the parse does not find exactly the
 * 12 token colours — a lock that cannot read its own palette must not
 * silently pass.
 */
function loadAllowedColours() {
  const src = fs.readFileSync(path.join(ROOT, "lib", "overhaul", "tokens.ts"), "utf8");
  const hexes = [...src.matchAll(/hex:\s*"#([0-9A-Fa-f]{6})"/g)].map((m) => m[1]);
  if (hexes.length !== 12) {
    throw new Error(
      `colour lock: expected exactly 12 token colours in lib/overhaul/tokens.ts, parsed ${hexes.length} — refusing to run the gate with a broken palette read`
    );
  }
  return hexes.map((h) => {
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgb(${r}, ${g}, ${b})`;
  });
}

/** The same palette as a name -> "rgb(r, g, b)" map, for the role checks. */
function loadTokenColourMap() {
  const src = fs.readFileSync(path.join(ROOT, "lib", "overhaul", "tokens.ts"), "utf8");
  const map = {};
  for (const m of src.matchAll(/(\w+):\s*\{\s*hex:\s*"#([0-9A-Fa-f]{6})"/g)) {
    const r = parseInt(m[2].slice(0, 2), 16);
    const g = parseInt(m[2].slice(2, 4), 16);
    const b = parseInt(m[2].slice(4, 6), 16);
    map[m[1]] = `rgb(${r}, ${g}, ${b})`;
  }
  if (Object.keys(map).length !== 12) {
    throw new Error(
      `colour roles: expected exactly 12 named token colours in lib/overhaul/tokens.ts, parsed ${Object.keys(map).length}`
    );
  }
  return map;
}

/**
 * PAGE RULES — read out of lib/overhaul/config.ts (pageRules), so the
 * values the gate enforces are data in config (Principle 25), never
 * literals in this harness. Throws if a value cannot be parsed.
 */
function loadPageRules() {
  const src = fs.readFileSync(path.join(ROOT, "lib", "overhaul", "config.ts"), "utf8");
  const num = (key) => {
    const m = src.match(new RegExp(`${key}:\\s*([0-9.]+)`));
    if (!m) throw new Error(`page rules: could not parse ${key} from lib/overhaul/config.ts`);
    return parseFloat(m[1]);
  };
  const arr = (key) => {
    const m = src.match(new RegExp(`${key}:\\s*\\[([\\s\\S]*?)\\]`));
    if (!m) throw new Error(`page rules: could not parse ${key} from lib/overhaul/config.ts`);
    return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  };
  const banned = [...arr("legacyTitles"), ...arr("competitors"), ...arr("fencedClaims")];
  if (banned.length < 10) {
    throw new Error(`page rules: banned list parsed only ${banned.length} entries — refusing to run a scan that cannot read its list`);
  }
  return {
    minTextContrast: num("minTextContrast"),
    maxReadingGrade: num("maxReadingGrade"),
    readingGradeExcludes: arr("readingGradeExcludes"),
    selfRef: arr("selfRefWords"),
    banned,
  };
}

/* Flesch-Kincaid grade of a page's visible text (check o). */
function countSyllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 1;
  if (w.length <= 3) return 1;
  const trimmed = w.replace(/(?:[^laeiouy]e|ed|es)$/, "");
  const groups = trimmed.match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

function readingGrade(text) {
  /* Sentence units: punctuated sentences and text-block lines — page
     copy is read block by block. The counts print with the grade. */
  const sentences = text
    .split(/[.!?…]+|\n+/)
    .map((s) => s.trim())
    .filter((s) => /[A-Za-z0-9]/.test(s)).length;
  const words = text.match(/[A-Za-z']+|\d[\d,\.]*/g) || [];
  if (!words.length || !sentences) {
    return { grade: 0, words: words.length, sentences, hardWords: [] };
  }
  const syll = words.reduce(
    (n, w) => n + (/^\d/.test(w) ? 1 : countSyllables(w)),
    0
  );
  const grade =
    0.39 * (words.length / sentences) + 11.8 * (syll / words.length) - 15.59;
  const hard = {};
  for (const w of words) {
    if (!/^\d/.test(w) && countSyllables(w) >= 3) {
      const k = w.toLowerCase();
      hard[k] = (hard[k] || 0) + 1;
    }
  }
  const hardWords = Object.entries(hard)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([w, n]) => `${w} ×${n}`);
  return { grade: Math.round(grade * 100) / 100, words: words.length, sentences, hardWords };
}

/**
 * PRICES IN CONFIG ONLY (check p): scan overhaul page/component sources
 * and the seeded content/logic files for $ price literals. Prices may be
 * typed only in lib/overhaul/config.ts (never scanned — it is the one
 * legal home). Returns verbatim "file:line — $match" hits.
 */
function scanPriceLiterals() {
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(e.name)) files.push(p);
    }
  };
  walk(path.join(ROOT, "pages", "overhaul"));
  walk(path.join(ROOT, "components", "overhaul"));
  files.push(path.join(ROOT, "lib", "overhaul", "seed.ts"));
  files.push(path.join(ROOT, "lib", "overhaul", "tracker.ts"));
  const hits = [];
  for (const f of files) {
    fs.readFileSync(f, "utf8")
      .split("\n")
      .forEach((line, i) => {
        const m = line.match(/\$\s?\d[\d,\.]*/g);
        if (m) hits.push(`${path.relative(ROOT, f)}:${i + 1} — ${m.join(", ")}`);
      });
  }
  return { files: files.length, hits };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const DUMMY_ENV = {
  ...process.env,
  DATABASE_URL: "postgres://visualgate:visualgate@127.0.0.1:1/visualgate",
  NEXTAUTH_SECRET: "visual-gate-dummy-secret",
  NEXTAUTH_URL: BASE,
  GOOGLE_CLIENT_ID: "visual-gate-dummy",
  GOOGLE_CLIENT_SECRET: "visual-gate-dummy",
  STRIPE_SECRET_KEY: "sk_test_visual_gate_dummy",
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_visual_gate_dummy",
  STRIPE_WEBHOOK_SECRET: "whsec_visual_gate_dummy",
  NEXT_PUBLIC_GA_MEASUREMENT_ID: "",
  NEXT_PUBLIC_CLARITY_PROJECT_ID: "",
  NEXT_PUBLIC_META_PIXEL_ID: "",
  NEXT_PUBLIC_DOMAIN: "127.0.0.1",
  NODE_ENV: "production",
};

function findCachedChromium() {
  const cache = path.join(os.homedir(), ".cache", "ms-playwright");
  if (!fs.existsSync(cache)) return null;
  const candidates = [];
  for (const dir of fs.readdirSync(cache)) {
    for (const rel of [
      "chrome-linux64/chrome",
      "chrome-linux/chrome",
      "chrome-headless-shell-linux64/chrome-headless-shell",
    ]) {
      const p = path.join(cache, dir, rel);
      if (fs.existsSync(p)) candidates.push(p);
    }
  }
  candidates.sort(); // revision dirs sort ascending; take the newest
  return candidates.length ? candidates[candidates.length - 1] : null;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status > 0) return true;
    } catch {
      /* not up yet */
    }
    await sleep(1000);
  }
  return false;
}

function isLocalUrl(url) {
  if (!url) return true; // unlocated errors are page code until proven otherwise
  try {
    const u = new URL(url);
    return u.host === `127.0.0.1:${PORT}` || u.host === "localhost";
  } catch {
    return true;
  }
}

function isVercelPlatformUrl(url) {
  try {
    return new URL(url).pathname.startsWith("/_vercel/");
  } catch {
    return false;
  }
}

/**
 * Classify collected console/page errors into FAIL (page code) and WARN
 * (external services + Vercel platform scripts), keeping text verbatim.
 */
function classifyErrors(consoleErrors, pageErrors) {
  const fails = [];
  const warns = [];
  for (const e of consoleErrors) {
    if (isVercelPlatformUrl(e.url)) {
      warns.push({ ...e, note: "Vercel platform script (served by Vercel when deployed; 404 under local next start)" });
    } else if (isLocalUrl(e.url)) {
      fails.push(e);
    } else {
      warns.push({ ...e, note: "external service" });
    }
  }
  for (const e of pageErrors) fails.push({ text: `pageerror: ${e}`, url: "" });
  return { fails, warns };
}

function fmtErrors(list) {
  return list
    .map((e) => (e.url ? `${e.text} [at ${e.url}]` : e.text))
    .join(" | ");
}

/** Attach error collectors to a page; returns the buckets. */
function collectErrors(page) {
  const bucket = { consoleErrors: [], pageErrors: [], failedImages: [] };
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      bucket.consoleErrors.push({
        text: msg.text(),
        url: (msg.location() && msg.location().url) || "",
      });
    }
  });
  page.on("pageerror", (err) => bucket.pageErrors.push(String(err)));
  page.on("response", (res) => {
    try {
      if (res.request().resourceType() === "image" && res.status() >= 400) {
        bucket.failedImages.push(`${res.status()} ${res.url()}`);
      }
    } catch {
      /* ignore */
    }
  });
  return bucket;
}

async function loadPage(page, url) {
  const resp = await page.goto(url, { waitUntil: "load", timeout: 45000 });
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(400);
  return resp;
}

/* ------------------------------------------------------------------ */
/* Visual layer                                                        */
/* ------------------------------------------------------------------ */

/**
 * Colour-lock sampling (check j): walk the live DOM, read computed
 * background / text / visible-border colours and box-shadow colours, and
 * return every colour outside the approved set with example elements,
 * verbatim. Fully transparent values are ignored; box-shadow colours
 * must be black (any alpha) or an approved colour.
 */
async function sampleColours(page, allowed) {
  return page.evaluate((allowedList) => {
    const allowedSet = new Set(allowedList);
    const offenders = new Map();
    const describe = (el) =>
      `<${el.tagName.toLowerCase()}> "${(el.textContent || "")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 30)}"`;
    const note = (colour, el, prop) => {
      if (!offenders.has(colour)) offenders.set(colour, []);
      const list = offenders.get(colour);
      if (list.length < 3) list.push(`${prop} on ${describe(el)}`);
    };
    const check = (value, el, prop) => {
      if (!value || value === "transparent" || value === "rgba(0, 0, 0, 0)")
        return;
      if (!allowedSet.has(value)) note(value, el, prop);
    };
    /* Elements that never render on the page (head matter, scripts)
       are outside the lock — their UA-default colours paint nothing. */
    const NON_RENDERING = new Set([
      "HEAD", "TITLE", "META", "LINK", "SCRIPT", "STYLE", "NOSCRIPT",
      "TEMPLATE", "BASE",
    ]);
    for (const el of document.querySelectorAll("*")) {
      if (NON_RENDERING.has(el.tagName)) continue;
      const cs = window.getComputedStyle(el);
      check(cs.backgroundColor, el, "background");
      /* Text colour counts only where text actually renders — the UA
         default black on <html> paints no glyphs and is not a
         rendered colour. */
      const carriesText = [...el.childNodes].some(
        (n) => n.nodeType === 3 && n.textContent.trim().length > 0
      );
      if (carriesText) check(cs.color, el, "text");
      for (const side of ["Top", "Right", "Bottom", "Left"]) {
        const w = parseFloat(cs[`border${side}Width`]);
        const style = cs[`border${side}Style`];
        if (w > 0 && style !== "none" && style !== "hidden") {
          check(cs[`border${side}Color`], el, `border-${side.toLowerCase()}`);
        }
      }
      const shadow = cs.boxShadow;
      if (shadow && shadow !== "none") {
        for (const m of shadow.match(/rgba?\([^)]+\)/g) || []) {
          const parts = m
            .replace(/rgba?\(|\)/g, "")
            .split(",")
            .map((s) => parseFloat(s));
          const isBlack = parts[0] === 0 && parts[1] === 0 && parts[2] === 0;
          if (!isBlack && !allowedSet.has(m)) note(m, el, "box-shadow");
        }
      }
    }
    return [...offenders.entries()].map(([colour, examples]) => ({
      colour,
      examples,
    }));
  }, allowed);
}

/**
 * Page-rules sampling (checks k, l, m + the text for n and o): one DOM
 * walk returning colour-role offenders, the worst contrast pairs, and
 * counter-honesty offenders — all verbatim — plus the page's visible
 * text for the banned-words scan and the reading-grade check.
 */
async function samplePageRules(page, palette, minRatio) {
  return page.evaluate(
    ({ palette, minRatio }) => {
      const PASTEL = palette.pastel;
      const GOLD = palette.gold;
      const DOOR = palette.door;
      const STONE = palette.stone;
      const INK = palette.inkBlack;
      const WHITE = palette.white;
      const RUST = palette.rust;
      const parse = (s) => {
        const m = String(s).match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const p = m[1].split(",").map((x) => parseFloat(x));
        return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
      };
      const rgbStr = (c) =>
        c ? `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})` : "";
      const lum = (c) => {
        const f = (v) => {
          v /= 255;
          return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
      };
      const blend = (fg, bg, a) => ({
        r: fg.r * a + bg.r * (1 - a),
        g: fg.g * a + bg.g * (1 - a),
        b: fg.b * a + bg.b * (1 - a),
        a: 1,
      });
      const directText = (el) =>
        [...el.childNodes].some(
          (n) => n.nodeType === 3 && n.textContent.trim().length > 0
        );
      const describe = (el) =>
        `<${el.tagName.toLowerCase()}> "${(el.textContent || "")
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 40)}"`;
      const TAP = 'a[href], button, input, select, textarea, [role="button"]';
      const effBg = (el) => {
        let node = el;
        while (node && node.nodeType === 1) {
          const bg = parse(window.getComputedStyle(node).backgroundColor);
          if (bg && bg.a > 0) return { colour: bg, node };
          node = node.parentElement;
        }
        return { colour: { r: 255, g: 255, b: 255, a: 1 }, node: null };
      };
      const groundOf = (el) => {
        const bg = effBg(el);
        return {
          base:
            bg.colour.a < 1
              ? blend(bg.colour, { r: 255, g: 255, b: 255 }, bg.colour.a)
              : bg.colour,
          node: bg.node,
        };
      };
      const opacityTo = (el, stop) => {
        let o = 1;
        let node = el;
        while (node && node !== stop && node.nodeType === 1) {
          o *= parseFloat(window.getComputedStyle(node).opacity || "1");
          node = node.parentElement;
        }
        return o;
      };

      const roles = [];
      const contrast = [];
      const counter = [];
      for (const el of document.querySelectorAll("*")) {
        const cs = window.getComputedStyle(el);
        if (
          cs.display === "none" ||
          cs.visibility === "hidden" ||
          el.getClientRects().length === 0
        ) {
          continue;
        }
        const fg = parse(cs.color);
        const bgC = parse(cs.backgroundColor);
        const hasText = directText(el);
        const isTappable = el.matches(TAP);
        const inTappable = !!el.closest(TAP);

        /* (k) pastel never carries text */
        if (fg && rgbStr(fg) === PASTEL) {
          roles.push(`pastel carries text (pastel text colour) — ${describe(el)}`);
        }
        if (bgC && rgbStr(bgC) === PASTEL && hasText) {
          roles.push(`pastel carries text (words sit on a pastel fill) — ${describe(el)}`);
        }

        /* (k)+(m) gold: ink band only, counted numbers only, method line on the band */
        if (fg && rgbStr(fg) === GOLD) {
          const ground = groundOf(el).base;
          const txt = (el.textContent || "").trim();
          if (rgbStr(ground) !== INK) {
            roles.push(
              `gold off the ink-black band (its ground is ${rgbStr(ground)}) — ${describe(el)}`
            );
          } else if (!/^[\d][\d,\.]*$/.test(txt)) {
            roles.push(`gold on words, not a counted number ("${txt.slice(0, 30)}") — ${describe(el)}`);
          }
          const section = el.closest("section");
          if (!section || !/how we count/i.test(section.textContent || "")) {
            counter.push(
              `gold number "${txt.slice(0, 20)}" has no "how we count" line on its band — ${describe(el)}`
            );
          }
        }
        if (bgC && rgbStr(bgC) === GOLD) {
          roles.push(`gold used as a fill — ${describe(el)}`);
        }

        /* (k) door only on tappables; reserved colours never on tappables */
        const borderDoor = ["Top", "Right", "Bottom", "Left"].some((s) => {
          const w = parseFloat(cs[`border${s}Width`]);
          const st = cs[`border${s}Style`];
          const bc = parse(cs[`border${s}Color`]);
          return w > 0 && st !== "none" && st !== "hidden" && bc && rgbStr(bc) === DOOR;
        });
        const doorHere =
          (fg && rgbStr(fg) === DOOR) || (bgC && rgbStr(bgC) === DOOR) || borderDoor;
        if (doorHere && !inTappable) {
          roles.push(`door blue on a non-tappable element — ${describe(el)}`);
        }
        if (isTappable) {
          for (const [name, val] of [
            ["rust", RUST],
            ["gold", GOLD],
            ["pastel", PASTEL],
          ]) {
            if ((fg && rgbStr(fg) === val) || (bgC && rgbStr(bgC) === val)) {
              roles.push(`${name} (a reserved-job colour) on a tappable element — ${describe(el)}`);
            }
          }
        }

        /* (k) stone is captions only */
        if (fg && rgbStr(fg) === STONE && hasText) {
          if (inTappable) {
            roles.push(`stone on a word she must act on (stone text on/inside a tappable) — ${describe(el)}`);
          } else if (/^H[1-6]$/.test(el.tagName)) {
            roles.push(`stone on a headline — ${describe(el)}`);
          } else {
            const ground = groundOf(el).base;
            if (rgbStr(ground) !== WHITE) {
              roles.push(
                `stone caption off white (its ground is ${rgbStr(ground)}; captions on bone are ink-black) — ${describe(el)}`
              );
            }
          }
        }

        /* (l) contrast floor */
        if (hasText && fg) {
          const { base, node } = groundOf(el);
          const a = opacityTo(el, node);
          const fgEff = a < 1 ? blend(fg, base, a) : fg;
          const l1 = lum(fgEff);
          const l2 = lum(base);
          const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          if (ratio < minRatio) {
            contrast.push({
              ratio: Math.round(ratio * 100) / 100,
              fg: rgbStr(fgEff),
              bg: rgbStr(base),
              sample: describe(el),
            });
          }
        }
      }
      contrast.sort((x, y) => x.ratio - y.ratio);
      return {
        roles,
        contrast: contrast.slice(0, 6),
        counter,
        text: document.body ? document.body.innerText : "",
      };
    },
    { palette, minRatio }
  );
}

async function runVisual(browser, pg, vp, results, allowedColours, pageRules, palette) {
  const checks = [];
  const record = (name, status, detail) =>
    checks.push({ name, status, detail: detail || "" });

  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
    userAgent: vp.mobile
      ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
      : undefined,
  });
  const page = await context.newPage();
  const bucket = collectErrors(page);

  let status = 0;
  try {
    const resp = await loadPage(page, `${BASE}${pg.path}`);
    status = resp ? resp.status() : 0;
  } catch (e) {
    record("page loads", "FAIL", `goto threw: ${e.message}`);
    results.push({ page: pg.path, viewport: vp.name, checks });
    await context.close();
    return;
  }

  record(
    "page loads (HTTP 200)",
    status === 200 ? "PASS" : "FAIL",
    status === 200 ? `HTTP ${status}` : `HTTP ${status} (expected 200)`
  );

  /* (a) screenshot */
  const shotDir = path.join(RESULTS_DIR, pg.slug);
  fs.mkdirSync(shotDir, { recursive: true });
  const shotPath = path.join(shotDir, `${vp.name}.png`);
  try {
    await page.screenshot({ path: shotPath, fullPage: true });
    record("screenshot saved", "PASS", path.relative(ROOT, shotPath));
  } catch (e) {
    record("screenshot saved", "FAIL", `screenshot threw: ${e.message}`);
  }

  /* (b) horizontal overflow */
  const dims = await page.evaluate(() => {
    const de = document.documentElement;
    const body = document.body;
    return {
      docScrollWidth: de.scrollWidth,
      docClientWidth: de.clientWidth,
      bodyScrollWidth: body ? body.scrollWidth : 0,
    };
  });
  const overflowBy = Math.max(
    dims.docScrollWidth - dims.docClientWidth,
    dims.bodyScrollWidth - dims.docClientWidth
  );
  record(
    "no horizontal overflow",
    overflowBy <= 0 ? "PASS" : "FAIL",
    overflowBy <= 0
      ? `documentElement.scrollWidth=${dims.docScrollWidth}, clientWidth=${dims.docClientWidth}, body.scrollWidth=${dims.bodyScrollWidth}`
      : `overflow by ${overflowBy}px — documentElement.scrollWidth=${dims.docScrollWidth}, clientWidth=${dims.docClientWidth}, body.scrollWidth=${dims.bodyScrollWidth}`
  );

  /* (c) named elements, exact counts */
  for (const el of pg.elements) {
    let loc = page.locator(el.selector);
    if (el.textIncludes) loc = loc.filter({ hasText: el.textIncludes });
    const found = await loc.count();
    record(
      `element: ${el.name}`,
      found === el.count ? "PASS" : "FAIL",
      `selector "${el.selector}"${
        el.textIncludes ? ` with text "${el.textIncludes}"` : ""
      } — expected exactly ${el.count}, found ${found}`
    );
  }

  /* (d) images */
  const imgs = await page.evaluate(() =>
    Array.from(document.images).map((img) => ({
      src: img.getAttribute("src") || img.currentSrc || "",
      complete: img.complete,
      naturalWidth: img.naturalWidth,
    }))
  );
  const brokenImgs = imgs.filter((i) => !i.complete || i.naturalWidth === 0);
  if (brokenImgs.length === 0 && bucket.failedImages.length === 0) {
    record("no failed image loads", "PASS", `${imgs.length} <img> element(s), all loaded`);
  } else {
    const details = [
      ...brokenImgs.map(
        (i) => `<img src="${i.src}"> complete=${i.complete} naturalWidth=${i.naturalWidth}`
      ),
      ...bucket.failedImages.map((f) => `image response failed: ${f}`),
    ];
    record("no failed image loads", "FAIL", details.join(" | "));
  }

  /* (e) console errors */
  const { fails, warns } = classifyErrors(bucket.consoleErrors, bucket.pageErrors);
  record(
    "no page console errors",
    fails.length === 0 ? "PASS" : "FAIL",
    fails.length === 0
      ? warns.length
        ? "no same-origin page errors (external/platform noise listed separately)"
        : "no console errors at all"
      : fmtErrors(fails)
  );
  if (warns.length) {
    record(
      "external/platform console noise (not page code)",
      "WARN",
      warns.map((e) => `${e.text} [at ${e.url}] (${e.note})`).join(" | ")
    );
  }

  /* (f) tap targets on mobile viewports */
  if (vp.mobile) {
    const targets = await page.evaluate(() => {
      const els = Array.from(
        document.querySelectorAll(
          'a[href], button, input, select, textarea, [role="button"]'
        )
      );
      return els
        .map((el) => {
          const r = el.getBoundingClientRect();
          const style = window.getComputedStyle(el);
          const visible =
            r.width > 0 &&
            r.height > 0 &&
            style.visibility !== "hidden" &&
            style.display !== "none";
          return {
            tag: el.tagName.toLowerCase(),
            text: (el.textContent || el.getAttribute("aria-label") || "")
              .trim()
              .slice(0, 40),
            href: el.getAttribute("href") || "",
            w: Math.round(r.width),
            h: Math.round(r.height),
            visible,
          };
        })
        .filter((t) => t.visible);
    });
    const small = targets.filter((t) => t.w < MIN_TAP_PX || t.h < MIN_TAP_PX);
    record(
      `tap targets >= ${MIN_TAP_PX}px (mobile)`,
      small.length === 0 ? "PASS" : "FAIL",
      small.length === 0
        ? `${targets.length} measurable tap target(s), all >= ${MIN_TAP_PX}x${MIN_TAP_PX}px`
        : small
            .map(
              (t) =>
                `<${t.tag}> "${t.text}"${t.href ? ` href=${t.href}` : ""} — ${t.w}x${t.h}px (min ${MIN_TAP_PX}x${MIN_TAP_PX}px)`
            )
            .join(" | ")
    );
  }

  /* (r) reserved boxes (LB-24): every image/film ships with its space
     reserved — width+height attributes or a CSS aspect-ratio — so late
     media cannot shift the page under the reader. */
  try {
    const media = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll("img, video")) {
        const cs = window.getComputedStyle(el);
        const hasAttrs = el.hasAttribute("width") && el.hasAttribute("height");
        const hasRatio = !!cs.aspectRatio && cs.aspectRatio !== "auto";
        out.push({
          tag: el.tagName.toLowerCase(),
          src: (el.getAttribute("src") || "").slice(0, 60),
          reserved: hasAttrs || hasRatio,
          how: hasAttrs
            ? "width+height attributes"
            : hasRatio
              ? `aspect-ratio ${cs.aspectRatio}`
              : "nothing",
        });
      }
      return out;
    });
    const unreserved = media.filter((m) => !m.reserved);
    record(
      "reserved boxes (LB-24: every image ships with its space reserved)",
      unreserved.length === 0 ? "PASS" : "FAIL",
      media.length === 0
        ? "no <img> or <video> elements on this page"
        : unreserved.length === 0
          ? `${media.length} image/film element(s), every one with its space reserved (${[
              ...new Set(media.map((m) => m.how)),
            ].join(" ; ")})`
          : unreserved
              .map(
                (m) =>
                  `<${m.tag} src="${m.src}"> reserves no space (no width+height attributes, no aspect-ratio)`
              )
              .join(" | ")
    );
  } catch (e) {
    record(
      "reserved boxes (LB-24: every image ships with its space reserved)",
      "FAIL",
      `sampling threw: ${e.message}`
    );
  }

  /* (j) colour lock — approved palette only (Gavin's fence, 2026-12-29) */
  try {
    const offenders = await sampleColours(page, allowedColours);
    record(
      "colour lock (approved palette only)",
      offenders.length === 0 ? "PASS" : "FAIL",
      offenders.length === 0
        ? `every rendered background/text/border/shadow colour is one of the ${allowedColours.length} token colours`
        : offenders
            .map((o) => `${o.colour} — ${o.examples.join(" ; ")}`)
            .join(" | ")
    );
  } catch (e) {
    record("colour lock (approved palette only)", "FAIL", `sampling threw: ${e.message}`);
  }

  /* (k) colour roles · (l) contrast · (m) counter honesty · (n) banned
     words · (o) reading grade — the page-rules set (Gavin, 2026-12-29).
     Thresholds and the banned list come from lib/overhaul/config.ts. */
  try {
    const rules = await samplePageRules(page, palette, pageRules.minTextContrast);
    record(
      "colour roles (pastel / gold / door / stone jobs)",
      rules.roles.length === 0 ? "PASS" : "FAIL",
      rules.roles.length === 0
        ? "pastel carries no text; gold sits only on ink-black and only on numbers; door blue sits only on tappables; stone is captions on white only"
        : rules.roles.join(" | ")
    );
    record(
      `contrast floor (text >= ${pageRules.minTextContrast}:1)`,
      rules.contrast.length === 0 ? "PASS" : "FAIL",
      rules.contrast.length === 0
        ? `every rendered text element measures at or above ${pageRules.minTextContrast}:1 against its ground`
        : rules.contrast
            .map((c) => `${c.ratio}:1 — text ${c.fg} on ground ${c.bg} — ${c.sample}`)
            .join(" | ")
    );
    record(
      "counter honesty (gold number + how-we-count line)",
      rules.counter.length === 0 ? "PASS" : "FAIL",
      rules.counter.length === 0
        ? "every gold number shares its band with its how-we-count line"
        : rules.counter.join(" | ")
    );
    const lowerText = rules.text.toLowerCase();
    const bannedHits = [];
    for (const phrase of pageRules.banned) {
      const idx = lowerText.indexOf(phrase.toLowerCase());
      if (idx >= 0) {
        bannedHits.push(
          `"${phrase}" — …${rules.text.slice(Math.max(0, idx - 30), idx + phrase.length + 30).replace(/\s+/g, " ")}…`
        );
      }
    }
    record(
      "banned words scan (legacy title / competitors / fenced claims)",
      bannedHits.length === 0 ? "PASS" : "FAIL",
      bannedHits.length === 0
        ? `none of the ${pageRules.banned.length} banned words/phrases from lib/overhaul/config.ts appear in the visible text`
        : bannedHits.join(" | ")
    );
    /* (r) SELF-REFERENTIAL COPY SCAN (showcase-first DDA F2, hybrid
       ruling 2026-12-30): on the pilot home page — a real page built
       only from element-zone copy — words that talk about the site
       itself FAIL. The gallery's system zone may use these words; a
       real page may not. List lives in config pageRules.selfRefWords. */
    if (pg.path === "/overhaul/home") {
      const selfRefHits = [];
      for (const phrase of pageRules.selfRef || []) {
        const idx = lowerText.indexOf(phrase.toLowerCase());
        if (idx >= 0) {
          selfRefHits.push(
            `"${phrase}" — …${rules.text.slice(Math.max(0, idx - 30), idx + phrase.length + 30).replace(/\s+/g, " ")}…`
          );
        }
      }
      record(
        "self-referential copy scan (DDA F2 — real pages never talk about the build)",
        selfRefHits.length === 0 ? "PASS" : "FAIL",
        selfRefHits.length === 0
          ? `none of the ${(pageRules.selfRef || []).length} self-referential words/phrases from lib/overhaul/config.ts appear in the visible text`
          : selfRefHits.join(" | ")
      );
    }
    const g = readingGrade(rules.text);
    const gradeDetail = `grade ${g.grade} over ${g.words} words / ${g.sentences} sentences; hardest words (>= 3 syllables), verbatim: ${g.hardWords.length ? g.hardWords.join(", ") : "none"}`;
    /* Scope (Gavin's ruling, 2026-12-29): the 3rd-grade check binds
       customer-facing routes only. Routes under a prefix in config's
       readingGradeExcludes (/internal/*) are not scored — the measured
       grade still prints below, marked out of scope, so the exclusion
       is on the record and never a silent exemption. */
    const gradeExcluded = (pageRules.readingGradeExcludes || []).some((prefix) =>
      pg.path.startsWith(prefix)
    );
    if (gradeExcluded) {
      record(
        `reading grade (Flesch-Kincaid <= ${pageRules.maxReadingGrade}) — out of scope for this route`,
        "WARN",
        `not scored on ${pg.path}: the 3rd-grade check scopes to customer-facing routes only; routes under ${pageRules.readingGradeExcludes.join(", ")} are excluded by Gavin's ruling, 2026-12-29 (this page mirrors the decision register's own wording). Measured grade, printed for the record: ${gradeDetail}`
      );
    } else {
      record(
        `reading grade (Flesch-Kincaid <= ${pageRules.maxReadingGrade})`,
        g.grade <= pageRules.maxReadingGrade ? "PASS" : "FAIL",
        gradeDetail
      );
    }
  } catch (e) {
    record("page rules (roles/contrast/counter/banned/grade)", "FAIL", `sampling threw: ${e.message}`);
  }

  results.push({ page: pg.path, viewport: vp.name, checks });
  const failCount = checks.filter((c) => c.status === "FAIL").length;
  console.log(
    `[gate] visual ${pg.path} @ ${vp.name}: ${checks.length - failCount}/${checks.length} passed${failCount ? ` — ${failCount} FAIL` : ""}`
  );
  await context.close();
}

/* ------------------------------------------------------------------ */
/* Load order (LB-23)                                                  */
/* ------------------------------------------------------------------ */

/**
 * LOAD ORDER (check q): fetch the route's raw server-rendered document —
 * no browser, no script runs — strip script/style bodies (their text is
 * code, not the act), decode the entities React escapes, and require the
 * page heading plus every manifest element's named text to be present in
 * that first HTML. Media and scripts may trail after; the act may not.
 */
async function runLoadOrder(pg, results) {
  const checks = [];
  const record = (name, status, detail) =>
    checks.push({ name, status, detail: detail || "" });
  try {
    const res = await fetch(`${BASE}${pg.path}`);
    const status = res.status;
    const raw = await res.text();
    record(
      "load order (LB-23): the page document arrives (HTTP 200)",
      status === 200 ? "PASS" : "FAIL",
      `HTTP ${status} for the raw document at ${pg.path}`
    );
    const noCode = raw
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ");
    const decoded = noCode
      .replace(/&#x27;|&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
    const textOnly = decoded.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const h1 = decoded.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const h1Text = h1
      ? h1[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
      : "";
    record(
      "load order (LB-23): the page heading is in the first HTML",
      h1Text ? "PASS" : "FAIL",
      h1Text
        ? `h1 in the server-rendered document: "${h1Text.slice(0, 60)}"`
        : "no <h1> with text in the first HTML — the heading would wait on client script"
    );
    for (const el of pg.elements) {
      if (!el.textIncludes) continue;
      const found = textOnly.includes(el.textIncludes);
      if (el.count === 0) {
        /* Absence pin (count 0 — first used by TPR-F3's pounds line,
           Plan A 2026-12-31): the pin asserts the named text is NOT
           on the page. LB-23's presence demand contradicts the pin;
           the load-order form of an absence pin is that the text is
           absent from the first HTML too — it may not sneak in with
           the server document and hide behind a client-side removal. */
        record(
          `load order (LB-23): "${el.name}" is absent from the first HTML (absence pin)`,
          !found ? "PASS" : "FAIL",
          !found
            ? `"${el.textIncludes}" absent from the server-rendered document, as the pin requires`
            : `"${el.textIncludes}" IS in the first HTML — the absence pin (count 0) is broken at the source`
        );
        continue;
      }
      record(
        `load order (LB-23): "${el.name}" is in the first HTML`,
        found ? "PASS" : "FAIL",
        found
          ? `"${el.textIncludes}" present in the server-rendered document, before any script runs`
          : `"${el.textIncludes}" NOT in the first HTML — it arrives only after client script runs`
      );
    }
  } catch (e) {
    record("load order (LB-23)", "FAIL", `fetch threw: ${e.message}`);
  }
  results.push({ page: `${pg.path} — load order (LB-23)`, viewport: "—", checks });
  const failCount = checks.filter((c) => c.status === "FAIL").length;
  console.log(
    `[gate] load order ${pg.path}: ${checks.length - failCount}/${checks.length} passed${failCount ? ` — ${failCount} FAIL` : ""}`
  );
}

/* ------------------------------------------------------------------ */
/* Functional layer                                                    */
/* ------------------------------------------------------------------ */

const TAPPABLE_SELECTOR =
  'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"]';

async function describeTappables(page) {
  return page.evaluate((sel) => {
    const els = Array.from(document.querySelectorAll(sel));
    return els
      .map((el, idx) => {
        const r = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        const visible =
          r.width > 0 &&
          r.height > 0 &&
          style.visibility !== "hidden" &&
          style.display !== "none";
        return {
          idx,
          tag: el.tagName.toLowerCase(),
          type: el.getAttribute("type") || "",
          text: (
            el.textContent ||
            el.getAttribute("aria-label") ||
            el.getAttribute("placeholder") ||
            ""
          )
            .trim()
            .replace(/\s+/g, " ")
            .slice(0, 40),
          href: el.getAttribute("href") || "",
          visible,
        };
      })
      .filter((t) => t.visible);
  }, TAPPABLE_SELECTOR);
}

function tappableLabel(t) {
  return `<${t.tag}${t.type ? ` type=${t.type}` : ""}> "${t.text}"${
    t.href ? ` href=${t.href}` : ""
  }`;
}

async function runFunctional(browser, pg, vp, results) {
  const checks = [];
  const record = (name, status, detail) =>
    checks.push({ name, status, detail: detail || "" });

  const newTestPage = async () => {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.mobile,
      hasTouch: vp.mobile,
      userAgent: vp.mobile
        ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
        : undefined,
    });
    const page = await context.newPage();
    const bucket = collectErrors(page);
    return { context, page, bucket };
  };

  /* Enumerate the tappables once on a scout load. */
  let tappables = [];
  {
    const { context, page } = await newTestPage();
    await loadPage(page, `${BASE}${pg.path}`);
    tappables = await describeTappables(page);
    await context.close();
  }
  record(
    "tappable elements found",
    tappables.length > 0 ? "PASS" : "FAIL",
    `${tappables.length} visible tappable element(s): ${tappables.map(tappableLabel).join(" ; ")}`
  );

  /* (g) click every tappable on a fresh load — dead control detection. */
  for (const t of tappables) {
    const label = `click: ${tappableLabel(t)}`;
    if (t.href && /^https?:\/\//i.test(t.href)) {
      record(label, "WARN", "external link — not clicked (outside gate scope)");
      continue;
    }
    const { context, page, bucket } = await newTestPage();
    try {
      await loadPage(page, `${BASE}${pg.path}`);
      const before = bucket.pageErrors.length;
      const locator = page.locator(TAPPABLE_SELECTOR).nth(t.idx);
      const respPromise = page
        .waitForResponse(
          (r) =>
            r.request().isNavigationRequest() &&
            r.request().frame() === page.mainFrame(),
          { timeout: 3000 }
        )
        .then((r) => r.status())
        .catch(() => null);
      await locator.click({ timeout: 5000 });
      const navStatus = await respPromise;
      await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(400);
      const newPageErrors = bucket.pageErrors.slice(before);
      const finalUrl = page.url();
      if (newPageErrors.length) {
        record(label, "FAIL", `pageerror on click: ${newPageErrors.join(" | ")}`);
      } else if (navStatus !== null && navStatus >= 400) {
        record(label, "FAIL", `click navigated to ${finalUrl} — HTTP ${navStatus}`);
      } else if (navStatus !== null) {
        record(label, "PASS", `navigated to ${finalUrl} — HTTP ${navStatus}, no page errors`);
      } else {
        record(label, "PASS", `stayed on ${finalUrl}, no page errors`);
      }
    } catch (e) {
      record(label, "FAIL", `click threw: ${String(e.message).split("\n")[0]}`);
    }
    await context.close();
  }

  /* (h) follow every unique internal link one hop and verify destination. */
  const internalHrefs = [
    ...new Set(
      tappables
        .map((t) => t.href)
        .filter((h) => h && h.startsWith("/") && !h.startsWith("/api/"))
        .map((h) => h.split("#")[0])
        .filter(Boolean)
    ),
  ];
  for (const href of internalHrefs) {
    const label = `follow link: ${href}`;
    const { context, page, bucket } = await newTestPage();
    try {
      const resp = await loadPage(page, `${BASE}${href}`);
      const status = resp ? resp.status() : 0;
      const { fails, warns } = classifyErrors(bucket.consoleErrors, bucket.pageErrors);
      const isManifest = MANIFEST_PATHS.has(href);
      if (status === 404) {
        record(label, "FAIL", `destination ${href} returned HTTP 404 (dead link)`);
      } else if (status >= 500 && !isManifest) {
        record(
          label,
          "WARN",
          `destination returned HTTP ${status} under the gate's dummy env (legacy route — production behaviour not proven by this gate)${fails.length ? `; console: ${fmtErrors(fails)}` : ""}`
        );
      } else if (status >= 400) {
        record(label, "FAIL", `destination ${href} returned HTTP ${status}`);
      } else if (fails.length && isManifest) {
        record(label, "FAIL", `destination HTTP ${status} but console errors: ${fmtErrors(fails)}`);
      } else if (fails.length) {
        record(
          label,
          "WARN",
          `destination HTTP ${status}; console errors on a legacy route under dummy env: ${fmtErrors(fails)}`
        );
      } else {
        record(
          label,
          "PASS",
          `destination HTTP ${status}, no page console errors${warns.length ? ` (external/platform noise: ${warns.length})` : ""}`
        );
      }
    } catch (e) {
      record(label, "FAIL", `follow threw: ${String(e.message).split("\n")[0]}`);
    }
    await context.close();
  }

  /* (i) exercise the manifest form. */
  if (pg.formTest) {
    const ft = pg.formTest;

    /* (i-0) the empty submit: the designed error state at the field,
       and nothing sent (TPR-F1 — the state the first pass set found
       missing: the old form silently swallowed this submit). */
    if (ft.emptyErrorText) {
      const { context: c0, page: p0, bucket: b0 } = await newTestPage();
      const sent0 = [];
      p0.on("request", (req) => {
        if (req.method() !== "GET" && req.method() !== "HEAD") {
          sent0.push(`${req.method()} ${req.url()}`);
        }
      });
      try {
        await loadPage(p0, `${BASE}${pg.path}`);
        const u0 = p0.url();
        await p0.getByRole("button", { name: ft.submitLabel }).first().click({ timeout: 5000 });
        await p0.waitForTimeout(600);
        const errorVisible = await p0
          .getByText(ft.emptyErrorText, { exact: false })
          .first()
          .isVisible()
          .catch(() => false);
        record(
          "form: empty submit shows the designed error at the field",
          errorVisible ? "PASS" : "FAIL",
          errorVisible
            ? `error text "${ft.emptyErrorText}…" is visible after an empty submit`
            : `error text "${ft.emptyErrorText}…" NOT visible after an empty submit`
        );
        record(
          "form: empty submit sends nothing and does not navigate",
          sent0.length === 0 && p0.url() === u0 && b0.pageErrors.length === 0 ? "PASS" : "FAIL",
          `requests: ${sent0.length ? sent0.join(" | ") : "none"}; URL before: ${u0} — after: ${p0.url()}${b0.pageErrors.length ? `; pageerrors: ${b0.pageErrors.join(" | ")}` : ""}`
        );
      } catch (e) {
        record("form: empty submit", "FAIL", `threw: ${String(e.message).split("\n")[0]}`);
      }
      await c0.close();
    }

    const { context, page, bucket } = await newTestPage();
    const sentRequests = [];
    page.on("request", (req) => {
      if (req.method() !== "GET" && req.method() !== "HEAD") {
        sentRequests.push(`${req.method()} ${req.url()}`);
      }
    });
    try {
      await loadPage(page, `${BASE}${pg.path}`);
      const errorsBefore = bucket.pageErrors.length + bucket.consoleErrors.filter((e) => isLocalUrl(e.url) && !isVercelPlatformUrl(e.url)).length;

      if (ft.nameFieldLabel) {
        const nameField = page.getByLabel(ft.nameFieldLabel, { exact: false }).first();
        await nameField.fill(ft.nameFillValue);
        const nameValue = await nameField.inputValue();
        record(
          `form: field "${ft.nameFieldLabel}" fills`,
          nameValue === ft.nameFillValue ? "PASS" : "FAIL",
          `filled with "${ft.nameFillValue}", field now holds "${nameValue}"`
        );
      }

      const field = page.getByLabel(ft.fieldLabel, { exact: false }).first();
      await field.fill(ft.fillValue);
      const value = await field.inputValue();
      record(
        `form: field "${ft.fieldLabel}" fills`,
        value === ft.fillValue ? "PASS" : "FAIL",
        `filled with "${ft.fillValue}", field now holds "${value}"`
      );

      const urlBefore = page.url();
      /* .first(): a gallery route may show the same form in two states
         (the state matrix) — the exercise fills and submits the first. */
      await page.getByRole("button", { name: ft.submitLabel }).first().click({ timeout: 5000 });
      let successVisible = false;
      if (ft.expectPost && ft.successText) {
        /* Real delivery (Plan A): the submit posts to the designed
           route and the confirmation state replaces the form. Wait
           for the state itself, not a fixed pause — the route's saves
           are best-effort and its answer time varies. */
        successVisible = await page
          .getByText(ft.successText, { exact: false })
          .first()
          .waitFor({ state: "visible", timeout: 15000 })
          .then(() => true)
          .catch(() => false);
      } else {
        await page.waitForTimeout(800);
      }
      const errorsAfter = bucket.pageErrors.length + bucket.consoleErrors.filter((e) => isLocalUrl(e.url) && !isVercelPlatformUrl(e.url)).length;

      record(
        "form: submit does not navigate",
        page.url() === urlBefore ? "PASS" : "FAIL",
        `URL before submit: ${urlBefore} — after submit: ${page.url()}`
      );
      if (ft.sendsNothing) {
        record(
          "form: submit sends nothing (as designed)",
          sentRequests.length === 0 ? "PASS" : "FAIL",
          sentRequests.length === 0
            ? "no non-GET requests fired on submit"
            : `non-GET request(s) fired on submit: ${sentRequests.join(" | ")}`
        );
      }
      if (ft.expectPost) {
        const posts = sentRequests.filter(
          (r) => r.startsWith("POST ") && r.endsWith(ft.expectPost)
        );
        record(
          `form: submit posts exactly once to the designed route (${ft.expectPost})`,
          posts.length === 1 && sentRequests.length === 1 ? "PASS" : "FAIL",
          sentRequests.length
            ? `non-GET request(s) on submit: ${sentRequests.join(" | ")}`
            : "no non-GET request fired on submit — the delivery is not wired"
        );
        record(
          "form: confirmation state shows after submit",
          successVisible ? "PASS" : "FAIL",
          successVisible
            ? `confirmation text "${ft.successText}" is visible`
            : `confirmation text "${ft.successText}" NOT visible after submit`
        );
      }
      record(
        "form: submit produces no page errors",
        errorsAfter === errorsBefore ? "PASS" : "FAIL",
        errorsAfter === errorsBefore
          ? "no new page errors on submit"
          : `new errors on submit: ${fmtErrors(classifyErrors(bucket.consoleErrors, bucket.pageErrors).fails)}`
      );

      if (ft.secondaryLabel) {
        const { context: c2, page: p2, bucket: b2 } = await newTestPage();
        try {
          await loadPage(p2, `${BASE}${pg.path}`);
          const u2 = p2.url();
          const submitsBefore = await p2.getByRole("button", { name: ft.submitLabel }).count();
          await p2.getByRole("button", { name: ft.secondaryLabel }).first().click({ timeout: 5000 });
          await p2.waitForTimeout(600);
          const submitsAfter = await p2.getByRole("button", { name: ft.submitLabel }).count();
          const ok = p2.url() === u2 && b2.pageErrors.length === 0;
          record(
            `form: secondary button "${ft.secondaryLabel}" is safe to tap`,
            ok ? "PASS" : "FAIL",
            `URL before: ${u2} — after: ${p2.url()}${b2.pageErrors.length ? `; pageerrors: ${b2.pageErrors.join(" | ")}` : "; no page errors"}`
          );
          if (ft.expectPost) {
            /* TPR-F2: "Not now" dismisses the form — the tapped form's
               submit button is gone from the page afterwards. */
            record(
              `form: secondary button "${ft.secondaryLabel}" dismisses the form (TPR-F2)`,
              submitsAfter === submitsBefore - 1 ? "PASS" : "FAIL",
              `"${ft.submitLabel}" buttons before: ${submitsBefore} — after "${ft.secondaryLabel}": ${submitsAfter}`
            );
          }
        } catch (e) {
          record(`form: secondary button "${ft.secondaryLabel}" is safe to tap`, "FAIL", `threw: ${String(e.message).split("\n")[0]}`);
        }
        await c2.close();
      }
    } catch (e) {
      record("form: exercise", "FAIL", `form exercise threw: ${String(e.message).split("\n")[0]}`);
    }
    await context.close();
  }

  results.push({ page: `${pg.path} — functional`, viewport: vp.name, checks });
  const failCount = checks.filter((c) => c.status === "FAIL").length;
  console.log(
    `[gate] functional ${pg.path} @ ${vp.name}: ${checks.length - failCount}/${checks.length} passed${failCount ? ` — ${failCount} FAIL` : ""}`
  );
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  const startedAt = new Date();
  const results = [];
  let server = null;
  let browser = null;
  let fatal = null;

  fs.mkdirSync(RESULTS_DIR, { recursive: true });

  try {
    /* 1 — production build (the gate tests what would actually ship). */
    if (process.env.VISUAL_SKIP_BUILD === "1") {
      console.log("[gate] VISUAL_SKIP_BUILD=1 — reusing existing .next build");
      if (!fs.existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
        throw new Error("VISUAL_SKIP_BUILD=1 but .next/BUILD_ID does not exist");
      }
    } else {
      console.log("[gate] building (next build)…");
      const build = spawnSync("npx", ["next", "build"], {
        cwd: ROOT,
        env: DUMMY_ENV,
        stdio: "inherit",
        shell: false,
      });
      if (build.status !== 0) {
        throw new Error(`next build failed with exit code ${build.status}`);
      }
    }

    /* 2 — boot the production server on a scratch port, dummy env only.
       Refuse to test a stranger: if the port already answers, a previous
       run's server leaked (an npx wrapper can outlive its kill signal) and
       a rebuilt .next under it serves mixed-state pages. Abort instead. */
    {
      let alreadyUp = false;
      try {
        const res = await fetch(`${BASE}/overhaul`, { redirect: "manual" });
        alreadyUp = res.status > 0;
      } catch {
        alreadyUp = false;
      }
      if (alreadyUp) {
        throw new Error(
          `port ${PORT} is already serving before the gate booted its server — a leaked next-server from an earlier run. Kill it (ss -tlnp | grep ${PORT}) and re-run; the gate will not test a server it did not boot.`
        );
      }
    }
    console.log(`[gate] starting server on ${BASE}…`);
    server = spawn(
      process.execPath,
      [
        path.join(ROOT, "node_modules", "next", "dist", "bin", "next"),
        "start",
        "-p",
        String(PORT),
        "-H",
        "127.0.0.1",
      ],
      {
        cwd: ROOT,
        env: DUMMY_ENV,
        stdio: ["ignore", "pipe", "pipe"],
        detached: true, // own process group, so the finally can kill the tree
      }
    );
    server.stdout.on("data", (d) => process.stdout.write(`[next] ${d}`));
    server.stderr.on("data", (d) => process.stdout.write(`[next:err] ${d}`));
    const up = await waitForServer(`${BASE}/overhaul`, 90000);
    if (!up) throw new Error(`server did not answer at ${BASE} within 90s`);
    /* Sanity: the served page must reference the build on disk. */
    {
      const buildId = fs
        .readFileSync(path.join(ROOT, ".next", "BUILD_ID"), "utf8")
        .trim();
      const html = await (await fetch(`${BASE}/overhaul`)).text();
      if (!html.includes(buildId)) {
        throw new Error(
          `served /overhaul does not reference the on-disk BUILD_ID ${buildId} — the answering server is not running this build`
        );
      }
      console.log(`[gate] server verified against BUILD_ID ${buildId}`);
    }

    /* 3 — launch Chromium. */
    const { chromium } = require("playwright");
    const cached = findCachedChromium();
    const launchOpts = { args: ["--no-sandbox", "--disable-dev-shm-usage"] };
    if (cached) {
      launchOpts.executablePath = cached;
      console.log(`[gate] chromium: ${cached}`);
    } else {
      console.log("[gate] chromium: playwright-managed browser");
    }
    browser = await chromium.launch(launchOpts);

    /* 4 — visual layer: every route at every viewport. */
    const allowedColours = loadAllowedColours();
    const palette = loadTokenColourMap();
    const pageRules = loadPageRules();
    console.log(
      `[gate] colour lock: ${allowedColours.length} approved token colours loaded from lib/overhaul/tokens.ts`
    );
    console.log(
      `[gate] page rules: contrast floor ${pageRules.minTextContrast}:1 · reading grade <= ${pageRules.maxReadingGrade} · ${pageRules.banned.length} banned words/phrases — all read from lib/overhaul/config.ts`
    );
    for (const pg of PAGES) {
      for (const vp of VIEWPORTS) {
        await runVisual(browser, pg, vp, results, allowedColours, pageRules, palette);
      }
    }

    /* 4b — (p) prices in config only: source scan, no browser needed. */
    const priceScan = scanPriceLiterals();
    results.push({
      page: "SOURCE SCAN — prices in config only",
      viewport: "—",
      checks: [
        {
          name: "no $ price literals outside lib/overhaul/config.ts",
          status: priceScan.hits.length === 0 ? "PASS" : "FAIL",
          detail:
            priceScan.hits.length === 0
              ? `scanned ${priceScan.files} overhaul page/component/seed source files; no $ price literal outside lib/overhaul/config.ts`
              : priceScan.hits.join(" | "),
        },
      ],
    });
    console.log(
      `[gate] price scan: ${priceScan.files} files, ${priceScan.hits.length} literal(s) outside config`
    );

    /* 4c — (q) load order (LB-23): the main act is in the first HTML. */
    for (const pg of PAGES) {
      await runLoadOrder(pg, results);
    }

    /* 5 — functional layer: every route at phone + desktop sizes. */
    for (const pg of PAGES) {
      for (const vp of FUNCTIONAL_VIEWPORTS) {
        await runFunctional(browser, pg, vp, results);
      }
    }
  } catch (e) {
    fatal = e;
    console.error(`[gate] FATAL: ${e.message}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) {
      // Kill the whole process group: the server was spawned detached, and
      // killing only the wrapper leaks a next-server that poisons the next
      // run (mixed build state — see the pre-boot check in main()).
      try {
        process.kill(-server.pid, "SIGTERM");
      } catch {
        try {
          server.kill("SIGTERM");
        } catch {
          /* already gone */
        }
      }
      await sleep(1500);
      try {
        process.kill(-server.pid, "SIGKILL");
      } catch {
        /* already gone */
      }
    }
  }

  /* 6 — the gate report. */
  let commit = "unknown";
  try {
    commit = spawnSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
    }).stdout.trim();
  } catch {
    /* leave unknown */
  }

  let pass = 0,
    fail = 0,
    warn = 0;
  for (const r of results)
    for (const c of r.checks) {
      if (c.status === "PASS") pass++;
      else if (c.status === "FAIL") fail++;
      else if (c.status === "WARN") warn++;
    }

  const lines = [];
  lines.push("# Visual + Functional Gate Report — FL Best Trainer overhaul preview");
  lines.push("");
  lines.push(`- Run: ${startedAt.toISOString()}`);
  lines.push(`- Build commit: ${commit} (branch grim/overhaul-preview)`);
  lines.push(
    "- Engine: Playwright + headless Chromium, production build (`next build` + `next start`), dummy env values only — no production database."
  );
  lines.push(
    `- Routes in manifest: ${PAGES.map((p) => p.path).join(", ")} · Visual viewports: ${VIEWPORTS.map((v) => v.name).join(", ")} · Functional viewports: ${FUNCTIONAL_VIEWPORTS.map((v) => v.name).join(", ")}`
  );
  lines.push(
    "- Console-error rule: same-origin page errors FAIL. Cross-origin analytics errors and Vercel platform scripts (`/_vercel/*` — served by Vercel when deployed, 404 under a local `next start`) are printed verbatim as WARN. Link destinations: HTTP 404 FAILs always; HTTP >= 500 or console errors FAIL on manifest routes and are WARN (verbatim) on legacy routes, which this gate reaches only one hop from an overhaul link and cannot prove under dummy env."
  );
  lines.push(
    "- Colour-lock rule (Gavin's fence, 2026-12-29): the overhaul uses ONLY the approved palette. Per route and viewport, rendered computed colours (backgrounds, text, borders with a visible width/style, box-shadows) are sampled from the live DOM; any colour outside the 12 token colours parsed from lib/overhaul/tokens.ts FAILs and is listed verbatim. Fully transparent values are ignored; box-shadows may be black-alpha only."
  );
  lines.push(
    "- Page-rules set (Gavin, 2026-12-29; thresholds and the banned list are read from lib/overhaul/config.ts pageRules — data, not code): colour roles (pastel never carries text; gold only on the ink-black band and only on counted numbers; door blue only on tappables, reserved colours never on tappables; stone is captions on white only); contrast floor (every rendered text element measured against its effective ground, opacity blended; below 4.5:1 FAILs); counter honesty (a gold number must share its band with its how-we-count line); banned-words scan (legacy class title, competitor names from Stan's studies, fenced claim forms from the proof-claim registry's X-rules — hits listed verbatim); reading grade (Flesch-Kincaid of the visible text must be <= 3; a sentence unit is a punctuated sentence or a text-block line, and the word/sentence counts print with the grade; the hardest words are listed verbatim either way, never silently exempted; scope — customer-facing routes only: routes under the prefixes in config pageRules.readingGradeExcludes (/internal) are excluded by Gavin's ruling, 2026-12-29, and on those routes the measured grade prints as WARN / out of scope with the ruling named, never silently exempted; no other check is scoped); prices in config only (overhaul page/component/seed sources scanned for $ literals — any price typed outside lib/overhaul/config.ts FAILs with file:line)."
  );
  lines.push(
    "- Tap floor + Look Bible checks (shell restyle, 2026-12-30): the mobile tap-target floor is 44px (the FL law, Look Bible LB-25 — it replaces the 40px floor the gate opened with, which was Plúr's measured stepper width, not FL's floor; inventory Q-03: the older-reader floor wins over the baseline, and both numbers are recorded in the Look Bible). LB-23 load order: per route, the raw server-rendered document is fetched with no script run, and the heading plus every manifest element's named text must be present in the first HTML. LB-24 reserved boxes: per route and viewport, every <img>/<video> must carry width+height attributes or a CSS aspect-ratio, so its space is reserved before it loads."
  );
  lines.push(
    `- Totals: ${pass} PASS · ${fail} FAIL · ${warn} WARN — **${
      fatal ? "GATE ERROR" : fail === 0 ? "GATE GREEN" : "GATE RED"
    }**`
  );
  if (fatal) lines.push(`- Fatal error (verbatim): ${fatal.message}`);
  lines.push("");
  for (const r of results) {
    lines.push(`## ${r.page} @ ${r.viewport}`);
    lines.push("");
    lines.push("| Check | Result | Detail |");
    lines.push("|---|---|---|");
    for (const c of r.checks) {
      lines.push(`| ${c.name} | ${c.status} | ${c.detail.replace(/\|/g, "\\|")} |`);
    }
    lines.push("");
  }
  fs.writeFileSync(path.join(RESULTS_DIR, "REPORT.md"), lines.join("\n"));
  console.log(
    `\n[gate] ${pass} PASS · ${fail} FAIL · ${warn} WARN — report: test-results/visual/REPORT.md`
  );
  if (fatal) process.exit(2);
  process.exit(fail > 0 ? 1 : 0);
}

main();
