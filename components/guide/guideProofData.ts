// Guide-page proof block — DRAFT copy (website additions spec §6).
//
// DEFAULT-PENDING-GAVIN (spec item E): the final wording of this block is
// Gavin's approval. Everything below is DRAFT, prepared only from the real
// guide and the real email sequence as built. Do not treat any line here
// as approved site copy.
//
// Honesty trace (spec §6, requirements 2 + 6.1/6.2): every row carries its
// source — the guide section or sequence email the line was checked
// against. A line that cannot be traced to one of these sources does not
// belong in this file. No line promises a result, a timeline of physical
// change, or a medical benefit, and no number appears here that does not
// appear in the guide or the sequence.
//
// Customer thought this block answers (spec §6): "If I sign up, what
// actually happens next — am I going to get spammed, sold to, called?"
// It sits beside the signup form, at the moment of the ask.

export interface GuideProofLine {
  id: string;
  /** Short bold lead-in, in Gavin's plain site voice. */
  kicker: string;
  /** The line itself (DRAFT). */
  text: string;
  /** Build-note trace: where this line comes from. Not rendered. */
  sourceFile: string;
  sourcePassage: string;
}

export const GUIDE_PROOF_HEADING = "What happens after you sign up";

export const GUIDE_PROOF_LINES: GuideProofLine[] = [
  {
    id: "first-email",
    kicker: "First, the guide.",
    text: "Your first email has the guide attached as a PDF. You can also download it from that email any time.",
    sourceFile:
      "files/guide-email-0-restructured.md (guide email 0, new version 2026-11-24)",
    sourcePassage:
      "Thanks for requesting the Independent for Life 7-Day Starter Guide, it's attached to this email as a PDF. You can also download it any time here: https://www.flbesttrainer.com/downloads/independent-for-life-guide.pdf",
  },
  {
    id: "day-1-baseline",
    kicker: "Day 1 is a baseline test.",
    text: "It takes 5 minutes: how long you can stand on one leg, and how many times you can sit down in a chair and stand back up in 30 seconds. You write your numbers down.",
    sourceFile:
      "public/downloads/independent-for-life-guide.pdf (the real guide), 'Your baseline test (Day 1, 5 minutes)'",
    sourcePassage:
      "Do these before anything else. Write down your numbers — you'll retest on Day 7. 1. Single-leg stand... 2. Sit-to-stand: Sit in your sturdy chair, arms crossed over your chest. How many times can you stand fully and sit back down in 30 seconds?",
  },
  {
    id: "the-7-days",
    kicker: "Then 7 days, 10 to 15 minutes a day.",
    text: "Legs on Day 1, balance on Day 2, upper body on Day 3, balance and core on Day 4, lower body on Day 5, one easy full circuit on Day 6, and the retest on Day 7.",
    sourceFile:
      "public/downloads/independent-for-life-guide.pdf, 'The 7-day plan (10–15 minutes a day)' and the 7-day tracker page",
    sourcePassage:
      "Tracker rows: 1 Baseline test + legs / 2 Balance basics / 3 Upper body / 4 Balance + core / 5 Lower body / 6 Full circuit (easy) / 7 Retest — compare your numbers.",
  },
  {
    id: "what-you-need",
    kicker: "All you need is at home already.",
    text: "A sturdy chair, a clear wall, and two water bottles. Dumbbells work too if you already own them.",
    sourceFile:
      "public/downloads/independent-for-life-guide.pdf, 'The promise (read this first)'",
    sourcePassage:
      "What you need: a sturdy chair (no wheels), a clear wall, and two water bottles — dumbbells work too if you already own them. That's it to start.",
  },
  {
    id: "day-7-retest",
    kicker: "Day 7, you test again.",
    text: "Same test, same wall, same chair. You compare your two sets of numbers. That comparison is the proof, and it is yours.",
    sourceFile:
      "public/downloads/independent-for-life-guide.pdf, 'Day 7 — Retest'",
    sourcePassage:
      "Repeat the baseline test exactly as on Day 1. Same wall, same chair, same effort. Write down the new numbers.",
  },
  {
    id: "doctor-checklist",
    kicker: "There is a checklist for your doctor.",
    text: "The guide ends with a one-page doctor discussion checklist. Take it to your next appointment if you want your doctor's eyes on this first.",
    sourceFile:
      "public/downloads/independent-for-life-guide.pdf, 'Doctor discussion checklist (tear off / screenshot this)' + Safety first item 1",
    sourcePassage:
      "Check with your doctor first if you have a heart condition, uncontrolled blood pressure, dizziness, joint replacements, osteoporosis, or anything that makes you unsure. Bring them the checklist on the last page — it takes 60 seconds.",
  },
  {
    id: "follow-up-emails",
    kicker: "Four short emails follow. That is all of them.",
    text: "Day 2: slow down and control every rep. Day 4: farmer carries, and carrying the groceries in as the real test. Day 7: the optional 4-week Starter plan, for anyone who wants the next step. Day 14: a plain check-in, no pitch. After that, one short email a week with one useful idea.",
    sourceFile:
      "lib/sequenceEmails.ts (the sequence as built) + files/guide-email-0-restructured.md + files/sequence-email-3.md",
    sourcePassage:
      "sequenceEmails.ts header: 'Four emails after the free guide: Day 2, Day 4, Day 7 (the Starter pitch), Day 14 (a check-in, no pitch).' Subjects: 'Slow down. It works better.' / 'Carry the groceries in. That is the test.' / 'The guide was 7 days. This is the full 4 weeks.' Guide email 0: 'Over the next week I'll send you three short tips. After that, one useful idea a week.'",
  },
  {
    id: "no-contact",
    kicker: "What does not happen.",
    text: "No phone calls. No sales calls. No 1-to-1 messages. Every next step in every email is a link. Open it or ignore it, it is your call.",
    sourceFile:
      "Spec §6 requirement 1 + §6.3 (the zero-contact rule stated as a customer benefit); every link in the real sequence resolves to a page (blog start-here hub, blog posts, /starter) per lib/sequenceEmails.ts and files/guide-email-0-restructured.md",
    sourcePassage:
      "Guide email 0 (2026-11-24 zero-contact copy round): reply prompts removed from every email; the email ends with a link to the next self-serve step. Sequence email 3's next step is a link to /starter, 'not a booking' (sequenceEmails.ts comment).",
  },
];
