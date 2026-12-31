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
    // The 845's provenance, as data (F-06 / PR-20; hours-trained-stat-
    // design-2026-12-26.md §2): the number is NOT a typed-in constant
    // with no source — it is this counted record, and the hours logic
    // in lib/overhaul/counter.ts recomputes the floored total from it
    // (recordedMinutes / 60, floored). 845 attendances (bookings marked
    // completed, class date before the count date) across 306 classes,
    // each attendance contributing its class's recorded 60 minutes:
    // 50,700 recorded minutes in all. Canonical source: the scoreboard's
    // repeatable production-DB query (completed bookings joined to
    // classes), cross-checked 2026-12-26 against scoreboard pull run
    // 20261226114123-000028 — identical figures.
    hoursRecord: {
      attendances: 845,
      classesDelivered: 306,
      recordedMinutes: 50700,
      minutesPerAttendance: 60,
      countedThrough: "2026-12-26",
      source:
        "proof-claim-registry.md PR-20; hours-trained-stat-design-2026-12-26.md §2 (production booking records, read-only count 2026-12-26; scoreboard pull 20261226114123-000028)",
    },
    // F-04: the counter's first line — a live total of pounds lifted by
    // all members, always climbing, shown only while fresh. It is fed
    // ONLY by counted records: workouts actually logged through the
    // overhaul logger (lib/overhaul/counter.ts). The seeded sample
    // member on her page is labelled preview sample data and NEVER
    // feeds this total. Freshness (PR-20 update rule): a snapshot
    // renders only within the daily pull's cadence — stale drops.
    poundsMethod:
      "Pounds count only from workouts logged here, set by set: weight times reps, added up. A workout that was not logged counts for nothing.",
    // TPR-F3 (team page-review Plan A, step 6): the pounds line stays
    // OFF the proof band until the counted member total is a number
    // worth leading with. Below this threshold the band carries the
    // counted client-hours alone — an honest 0 never prints as proof.
    // When the total clears it, the line returns labelled "logged
    // here" on its face. The value is data: a ruling changes it here,
    // never in the band's code.
    poundsDisplayThreshold: 10000,
    // TPR-F3, same step: the how-we-count line on the band is ONE
    // sentence (this), with the full published method one tap deep
    // under the full-count label below it (PR-20: the method is
    // published beside the number — the sentence is the beside form,
    // the detail keeps every word of it on the same band).
    methodShort:
      "How we count: we count the minutes in the class books, split them by 60, and round down. Nothing is guessed.",
    fullCountLabel: "Read the full count",
    freshWithinDays: 1,
    // F-09: the PT lane of the hours stat enters at 0 until a PT session
    // log exists — no estimate, no back-fill, ever. The lane's counted
    // hours are computed from the PT session log records themselves
    // (lib/overhaul/counter.ts); this config entry names the rule and
    // the reason the lane reads 0 today.
    ptLane: {
      entersAtHours: 0,
      source:
        "hours-trained-stat-design-2026-12-26.md §2: no PT records exist in the production system (no PT table, no session log); PT hours accrue only from a PT session log's first day forward",
    },
    // F-10: online sessions count at their designed duration from
    // config per program; a started-but-never-logged session counts
    // nothing. A real logged duration, where a log carries one, takes
    // precedence over the designed duration (design §1). Keys are
    // program/session types; the Flagship's designed lengths are its
    // ruled 30/60 toggle. A program with no key here counts 0 — no
    // duration is ever invented for it.
    sessionDurationByProgramMinutes: {
      "flagship-30": 30,
      "flagship-60": 60,
    } as Record<string, number>,
    // F-07: the average-member-age line publishes only at 20+ members.
    // Below the line the counter carries no age line at all.
    ageMinMembers: 20,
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
    // L-05 (entries.reset = seasonal): free and member entries reset
    // each season; premium entries do not. The reset mode is data —
    // the rollover logic in lib/overhaul/entries.ts reads it, so a
    // future ruling changes this value, never the code.
    reset: "seasonal",
    // The current season, as named data (TPR-E4, The Look-Over pass
    // set #1 on /overhaul/entries): the reset above is a rule she
    // cannot act on until the season and its end are named, so the
    // season stands here — a label (the form entries.ts lots carry),
    // the name she reads, and the day it ends, in her words. A new
    // season is a data change here, never a code change.
    currentSeason: {
      label: "2026-winter",
      name: "Winter",
      ends: "February 28, 2027",
    },
    // L-04 (entries.premium_perks): premium perks INSIDE the same one
    // system (L-01 — never a second currency): entries never expire ·
    // entries can be gifted to a friend/teammate · workouts count
    // double in charity windows. The plans holding the perks are data
    // too: premium only. Earners ride at the premium RATE (L-03) —
    // the rate is not the perks, and no source gives earners the
    // perks, so they are not listed here.
    premiumPerks: {
      plans: ["premium"] as string[],
      neverExpire: true,
      canGift: true,
      charityWindowWorkoutMultiplier: 2,
    },
    // L-06 (entries.free_entry = always): giveaway entry is FREE for
    // everyone — always. A paid-only entry can be an illegal lottery
    // (prize + chance + pay-to-enter; online-business-vision-summary-
    // 2026-12-27.md, GIVEAWAY LAW). The cost of entering is data and
    // it is 0 for every plan; no balance is ever needed to enter.
    freeEntry: "always",
    giveawayEntryCost: 0,
    // The giveaway's standing state, as data (entries Plan A,
    // owner-verdict diagnosis 2026-12-31): the entries page states
    // its promise honestly in BOTH states — open: the prize named
    // here and the join tap on the page; closed: when the next one
    // opens, named here. Today NO giveaway is open and NO next date
    // is set in any record, so both stand null — the page says so
    // plainly and never invents a date or a prize. A giveaway opens
    // by changing this data, never the page's code.
    giveaway: {
      open: false,
      prize: null as string | null,
      nextOpens: null as string | null,
    },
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
