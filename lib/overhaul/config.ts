// Decided values for the FL overhaul, as config — never hardcoded in code.
// Each key names the Decision Inventory row it comes from
// (~/workspace/stan/overhaul-decision-inventory-2026-12-29.md). A ruling
// changes the value here, not the code (Two-Lane Build System, Part 2:
// DECISION = CONFIG).

export const overhaulConfig = {
  counter: {
    // F-06 (PR-20): client-hours is the counter's second line — 845
    // client-hours counted through 2026-12-26. The figure is recorded
    // minutes / 60, floored, never rounded up. F-05: 100% counted,
    // 0% estimated, the counting method published beside the number.
    clientHours: 845,
    clientHoursSource: "PR-20 counted 2026-12-26",
    clientHoursMethod: "Minutes counted from real class records, divided by 60, rounded down. Nothing is estimated.",
    // F-12 (STUB): a finished workout is "one in the books" — the working
    // completion phrase; the name candidates Strong Days / Marks stay parked.
    completionPhrase: "One in the books.",
  },
  flagship: {
    // A-12: no Flagship start date or cap is set; both live here, never code.
    startDate: null as string | null,
    cap: null as number | null,
  },
  deliveryCost: {
    // A-16 (DEP-001, owner-set, closed 2026-12-24).
    onlinePerCustomer: 1, // dollars
    classPerPersonSession: 20, // dollars
    writtenFixPerFix: 25, // dollars
  },
  membership: {
    // D-01: tier names in config. "Keep Building" is retired.
    tierNames: {
      core: "Keep Showing Up",
      top: "Never Miss a Block",
      founding: "Founding Member",
    },
  },
  site: {
    // The shell's furniture (Look Bible LB-11/LB-12/LB-13): the header's
    // one action rides in Door, the only colour that means "touch me";
    // the phone menu and the footer carry the practical lines — where
    // the classes meet and when. Class facts as recorded in Stan's
    // memory (two sets, six sessions a week, Bayfront Park).
    headerAction: { label: "Get the free guide", href: "/guide" },
    whereLines: ["Bayfront Park", "Longboat Key, Florida"],
    hoursLines: ["Tue and Thu — 6:30 and 7:30 AM", "Sat — 7:00 and 8:00 AM"],
    legalLine: "© FL Best Trainer. All rights reserved.",
  },
  gallery: {
    // Showcase-first hybrid (DDA 2026-12-30, Q1–Q3 ruled by Gavin):
    // the Flow Proof stage — flows prove on their real pages with
    // seeded accounts, never on the gallery. Named here as data so the
    // launch list reads them from one place.
    flowProofs: [
      "guide to signup",
      "book a class",
      "checkout in test mode",
      "log a first workout",
      "retest",
    ],
    // Colour surface-table review (queued with Gavin's 2026-12-30
    // verdict; Schoger): the table stands, with ONE change of use —
    // Pastel now SHOWS on brand surfaces as a fill shape or wash with
    // no words on it (its lawful job), so the brand colour is seen on
    // the home page and the gallery hero, not withheld to the point
    // the page reads bland. Every other row of the table is unchanged:
    // Pastel still never carries words, prices, or buttons.
    pastelShowsAs: "fill shape or wash, no words on it",
  },
  platform: {
    // V-07 (SETTLED, Wave 0): the platform is mobile web + an installable
    // PWA. No download before first value: the install offer may show only
    // after first value on this device (the free guide in hand, or a first
    // workout logged — the same first-value record the legacy PWA gate in
    // lib/pwa/installPrompt.ts keeps), and a dismissal silences it for the
    // re-ask window. A native app is built ONLY when ALL THREE thresholds
    // below are met at once — the row's stated thresholds, as data.
    form: "mobile-web-pwa",
    manifest: {
      name: "FL Best Trainer",
      shortName: "FL Trainer",
      // The installed app opens on the pilot home — a first-value surface
      // (her page, her numbers, the free guide door), never a sign-in or
      // account wall. Value first, account later.
      startUrl: "/overhaul/home",
      display: "standalone",
      // Token names from lib/overhaul/tokens.ts — the manifest builder in
      // lib/overhaul/platform.ts resolves them to hexes, so no colour is
      // ever typed twice (Principle 25 / V-05).
      themeColorToken: "inkBlack",
      backgroundColorToken: "bone",
    },
    install: {
      // Device-local storage keys (shared with lib/pwa — one first-value
      // record per device, whichever surface earned it).
      firstValueStorageKey: "flbt.pwa.firstValueAt",
      dismissalStorageKey: "flbt.pwa.installDismissedAt",
      // After a dismissal the offer stays away this long (the standing
      // default from lib/pwa/config.ts, carried here as the overhaul's
      // one config home).
      reaskDays: 30,
    },
    nativeThresholds: {
      // ALL three must hold at once before native is even quoted.
      minPayingMembers: 500,
      requiresMeasuredWebLimitationCostingRetention: true,
      requiresNativeCostBelowRevenueAtRisk: true,
    },
  },
  tracker: {
    // F-03: logging a finished workout is the central action of the whole
    // business; the build target is 3 taps or fewer.
    logMaxTaps: 3,
    // The tap-only logger (Strength for Life Method spec, 2026-12-29):
    // weight moves in taps of this many pounds; nobody types a number.
    weightStepLb: 5,
    // The feedback system (method spec, corrected 2026-12-29): the exercise
    // rating is perceived effort at that weight — one tap, these three words.
    effortOptions: ["Easy", "Medium", "Hard"],
  },
  method: {
    // The Strength for Life Method rep loop (dictated by Gavin, 2026-12-29;
    // ~/workspace/stan/strength-for-life-method-2026-12-29.md). The recap
    // strip shows these on screen at all times during a workout. Wording
    // standard: as specific as possible, as simple as possible.
    steps: [
      { name: "Stretch", cue: "Get a good stretch in the muscle." },
      {
        name: "Initiate",
        cue: "Fix your posture. Focus on the muscle named on the card.",
      },
      {
        name: "Squeeze",
        cue: "Squeeze the muscle. Hold at the end of the movement.",
      },
      {
        name: "Stretch back out",
        cue: "Slow. Stay in control. Pause at the stretch.",
      },
    ],
    // The principle under the loop: control the whole time.
    controlLine: "You are in control of the weight the whole time.",
  },
  progression: {
    // Method spec (2026-12-29): the intake quiz sets her lane. The form
    // lane NEVER gets a "go heavier" cue; 3 sets of 8 is the heavier lane,
    // only past form-learning.
    formLane: { sets: 3, repsMin: 10, repsMax: 12 },
    heavierLane: { sets: 3, reps: 8 },
  },
  entries: {
    // L-01: ONE entry system only — never a second currency.
    // L-02: entries per finished workout — free 1 (max 3/week) · member 3 ·
    // premium 5. L-03: earners (Show Your Work) ride at the premium rate.
    rates: { free: 1, member: 3, premium: 5 },
    freeWeeklyCap: 3,
    earnerRate: "premium",
    // L-06: giveaway entry is FREE for everyone.
    giveawayEntryFree: true,
  },
  loyalty: {
    // F-08: her loyalty view is one line — her tier + distance to the next
    // tier on her best track only, never three bars.
    // L-09 lines (STUB): books / reps / pounds, tier 1..5. L-13/L-14 tier
    // names (STUB — team lean, parked for the naming pass).
    lines: {
      books: [25, 75, 150, 300, 500],
      reps: [7500, 22500, 45000, 90000, 150000],
      pounds: [100000, 350000, 675000, 1350000, 2250000],
    },
    tierNames: [
      "First Light",
      "Daybreak",
      "Sunrise",
      "Full Morning",
      "Longboat Light",
    ],
  },
  /**
   * PAGE RULES — the surface laws the visual gate enforces (Gavin,
   * 2026-12-29). The gate reads these values out of this file — data, not
   * code (Principle 25) — and fails the build when a page breaks one.
   * Sources: the approved Colour Usage Standard (its published ratios set
   * the contrast floor: every body-text pair it lists is at or above
   * 4.5:1), the Q-08 plain-words law (nothing above a 3rd-grade reading
   * level), and the claim fences in Stan's proof-claim-registry.md §7
   * (the X-rules) + U-08 (no competitor names) for the banned list.
   */
  pageRules: {
    /** Body text below this contrast ratio against its ground fails. */
    minTextContrast: 4.5,
    /** Flesch-Kincaid grade ceiling for visible page copy (Q-08). */
    maxReadingGrade: 3,
    /**
     * Route prefixes the reading-grade check does not score. The check
     * scopes to CUSTOMER-FACING routes only — Gavin's ruling, 2026-12-29
     * (TEAM pick). /internal/* pages are our own working surfaces: the
     * stub-map mirrors the decision register's own wording, and
     * rewriting it to grade 3 would falsify the record it exists to
     * mirror. The exclusion is data here, named in the open; the gate
     * still measures and prints the grade on excluded routes, marked
     * out of scope — never a silent exemption. No other check is
     * scoped: colour lock, colour roles, contrast, counter honesty and
     * banned words bind internal pages exactly as they bind customer
     * pages.
     */
    readingGradeExcludes: ["/internal"],
    /**
     * Self-referential copy (showcase-first DDA F2, hybrid ruling
     * 2026-12-30): words that talk about the site itself, not to her.
     * The gate scans the pilot home page's rendered text for these and
     * FAILs on a hit; the gallery's element zone carries the same list
     * as a unit test. System-zone text may use these words — it talks
     * about the frames, and it never counts as proof.
     */
    selfRefWords: [
      "preview shell",
      "this page proves",
      "design system",
      "sample form",
      "the frames",
      "placeholder",
    ],
    bannedWords: {
      /** The class title retired by the 2026-12-29 rename to Strength for Life. */
      legacyTitles: ["Intro Weight Lifting"],
      /**
       * Competitor names named in Stan's own studies: SilverSneakers is
       * the competitor in external study EXT-002 / SOL-020. The fence
       * docs (U-08) state the no-competitor-names rule without naming
       * other brands, so no other names are listed; this list grows only
       * from the docs, never from memory.
       */
      competitors: ["SilverSneakers"],
      /**
       * Fenced claim forms, from proof-claim-registry.md §7: X-2
       * "prevents injuries", X-3 "prevents falls", X-6 "best program",
       * X-7 "no getting hurt", X-8 weight-loss / fat-burning forms,
       * X-9 "expert-designed" / "trust the expert", the PR-20 fences
       * "unlike other trainers" and "100% true", and the registry's
       * banned "certified by" / "endorsed by" wording.
       */
      fencedClaims: [
        "prevents injuries",
        "prevents falls",
        "best program",
        "no getting hurt",
        "weight loss",
        "lose weight",
        "fat-burning",
        "burn fat",
        "expert-designed",
        "trust the expert",
        "certified by",
        "endorsed by",
        "unlike other trainers",
        "100% true",
      ],
    },
  },
} as const;
