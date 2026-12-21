// The public problem quiz (Gate 3 spec §3): "See if we have a solution
// to your problem." One question per screen, progress shown, ≤10
// questions, every question changes something or it is cut (§3.2). The
// quiz ROUTES; it never clears anyone — Q5/Q6 are triage flags only, and
// PAR-Q+ inside the account is the only screen of record (§1.2).
//
// All questions, options, outcome rules, and change-namings are config
// data in this module (AC-24): rewording or re-routing is a row edit.

import { canSell, shelfState } from "../side-plan-shelf/engine";
import type { ShelfCatalog } from "../side-plan-shelf/types";
import { ONBOARDING_CONFIG } from "../onboarding/config";
import { problemById } from "../onboarding/problems";
import type { OnboardingStore } from "../onboarding/store";
import { emptyRecord, type AnswerRecord, type QuizAnswers } from "../onboarding/types";
import { recordTriage } from "../onboarding/flow";

// ——— Question set (draft wording — the wording gate owns final copy) ———

export interface QuizOption {
  value: string;
  label: string;
}

export interface QuizQuestion {
  id: keyof QuizAnswers;
  text: string;
  kind: "single" | "multi" | "time";
  options: QuizOption[];
  /** What this question changes (spec §3.2's rule) — asserted by AC-12. */
  changes: string;
}

export const QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: "q1_problem", text: "What bothers you most, day to day?", kind: "single",
    options: ONBOARDING_CONFIG.problems.map((p) => ({ value: p.problem_id, label: p.quiz_option })),
    changes: "the match, the avatar tag seed, the problems_helped[] seed",
  },
  {
    id: "q2_equipment", text: "What do you have to train with?", kind: "single",
    options: [
      { value: "nothing", label: "Nothing yet" }, { value: "bands", label: "Bands" },
      { value: "dumbbells", label: "A few dumbbells" }, { value: "home_setup", label: "A home setup" },
      { value: "gym", label: "A gym" },
    ],
    changes: "the Flagship equipment setting (adaptation step 1)",
  },
  {
    id: "q3_experience", text: "Have you lifted weights before?", kind: "single",
    options: [
      { value: "never", label: "Never" }, { value: "long_ago", label: "I did, a long time ago" },
      { value: "train_now", label: "I train now" },
    ],
    changes: "the Flagship level setting (adaptation step 2)",
  },
  {
    id: "q4_pushback", text: "Where does your body push back?", kind: "multi",
    options: ["knees", "back", "shoulders", "hips", "balance", "none"].map((v) => ({ value: v, label: v === "none" ? "None of these" : v[0].toUpperCase() + v.slice(1) })),
    changes: "caution flags (adaptation step 3) and the named change on a fits-with-changes result",
  },
  {
    id: "q5_replacement_or_surgery", text: "Have you had a joint replacement or recent surgery?", kind: "single",
    options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }],
    changes: "routing: raises the doctor-clearance recommendation to the front of the result and flags onboarding's A2 (triage only)",
  },
  {
    id: "q6_exertion_symptoms", text: "Do you ever get chest pain, dizziness, or fainting when you exert yourself?", kind: "single",
    options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }],
    changes: "routing only: a yes lands the not-for-you-yet outcome (triage flag, not a screening result)",
  },
  {
    id: "q7_time", text: "How much time can you give it?", kind: "time",
    options: [],
    changes: "the duration/schedule settings, including the 30/60 default",
  },
  {
    id: "q8_place", text: "Where would you train?", kind: "single",
    options: [
      { value: "home", label: "Home" }, { value: "gym", label: "Gym" }, { value: "both", label: "Both" },
    ],
    changes: "the equipment-profile selection and the travel-mode relevance flag",
  },
  {
    id: "q9_working_looks_like", text: "What would “it's working” look like for you?", kind: "single",
    options: [
      { value: "groceries", label: "Carry my own groceries" },
      { value: "floor", label: "Get off the floor alone" },
      { value: "grandkids", label: "Keep up with the grandkids" },
      { value: "own_home", label: "Stay in my own home" },
      { value: "serious_muscle", label: "Build serious muscle" },
      { value: "sport", label: "Train for a sport" },
    ],
    changes: "the avatar tag and which proof the follow-up emails lead with; two options route to the honest not-for-you outcome",
  },
];

/** Q9 values that name something we don't sell → the plain "not for you"
 *  outcome (§3.3). Config, not code branches scattered in the flow. */
export const NOT_FOR_YOU_Q9 = ["serious_muscle", "sport"];

/** The named change for each Q4 joint (§3.3: the modification named is
 *  the proof the assessment was real). */
export const PUSHBACK_CHANGES: Record<string, string> = {
  knees: "your knees mean the program starts you on the supported variations",
  back: "your back mean the program starts you on the supported variations",
  shoulders: "your shoulders mean the program starts you on the supported variations",
  hips: "your hips mean the program starts you on the supported variations",
  balance: "your balance means the program starts you on the supported variations, support within reach",
};

/** Avatar tag seed per problem (measurement + follow-up proof choice). */
export const PROBLEM_AVATAR_TAGS: Record<string, string> = {
  grip_holding_carrying: "independence_problem",
  balance_uneven_ground: "independence_problem",
  walking_endurance: "independence_problem",
  floor_get_up: "independence_problem",
  sit_stand: "independence_problem",
  stairs: "independence_problem",
  pick_up_floor: "independence_problem",
  car_bed_transfers: "independence_problem",
  flexibility_reach_bend: "starting_point",
  calf_strength: "starting_point",
  overhead_reach: "starting_point",
  energy_mood: "starting_point",
  general_strength: "starting_point",
  something_else: "starting_point",
};

// ——— Session flow ———

export interface QuizResult {
  outcome: "fits" | "fits_with_changes" | "not_yet" | "not_for_you";
  preset_summary: string[];
  matched: { plan_id: string; name_shown: string; why: string; state: "buyable" | "in_the_works" | "flagship_fallback" } | null;
  named_changes: string[];
  purchase_path_offered: boolean;
  guide_offered: boolean;
}

function mustGet(store: OnboardingStore, recordId: string): AnswerRecord {
  const r = store.get(recordId);
  if (!r) throw new Error(`quiz: no record ${recordId}`);
  return r;
}

export function startQuiz(
  store: OnboardingStore, recordId: string,
  attribution: { placement: string; source_post?: string },
  at: string,
): AnswerRecord {
  const r = emptyRecord(recordId, at);
  r.quiz = {};
  r.events.push({ kind: "quiz_started", step: attribution.placement, at });
  if (attribution.source_post) r.events.push({ kind: "quiz_source_post", step: attribution.source_post, at });
  store.put(r);
  return r;
}

/** One question at a time, with progress (AC-11). */
export function currentQuestion(r: AnswerRecord): { question: QuizQuestion; index: number; total: number } | null {
  const answers = r.quiz ?? {};
  for (let i = 0; i < QUIZ_QUESTIONS.length; i++) {
    if (answers[QUIZ_QUESTIONS[i].id] === undefined) {
      return { question: QUIZ_QUESTIONS[i], index: i + 1, total: QUIZ_QUESTIONS.length };
    }
  }
  return null;
}

export function answerQuestion(
  store: OnboardingStore, recordId: string, questionId: keyof QuizAnswers, value: unknown, at: string,
): AnswerRecord {
  const r = mustGet(store, recordId);
  const q = QUIZ_QUESTIONS.find((x) => x.id === questionId);
  if (!q) throw new Error(`quiz: unknown question ${questionId}`);
  r.quiz = r.quiz ?? {};
  if (q.kind === "single") {
    if (questionId === "q5_replacement_or_surgery" || questionId === "q6_exertion_symptoms") {
      if (value !== "yes" && value !== "no") throw new Error(`quiz: ${questionId} takes yes/no`);
      (r.quiz as Record<string, unknown>)[questionId] = value === "yes";
    } else {
      if (typeof value !== "string" || !q.options.some((o) => o.value === value)) {
        throw new Error(`quiz: ${questionId} answer is not one of its options`);
      }
      (r.quiz as Record<string, unknown>)[questionId] = value;
    }
  } else if (q.kind === "multi") {
    if (!Array.isArray(value) || !value.every((v) => q.options.some((o) => o.value === v))) {
      throw new Error(`quiz: ${questionId} answers must come from its options`);
    }
    (r.quiz as Record<string, unknown>)[questionId] = value;
  } else {
    const t = value as { days_per_week?: unknown; minutes_per_session?: unknown };
    if (typeof t?.days_per_week !== "number" || typeof t?.minutes_per_session !== "number") {
      throw new Error("quiz: q7_time takes days per week and minutes per session");
    }
    (r.quiz as Record<string, unknown>)[questionId] = { days_per_week: t.days_per_week, minutes_per_session: t.minutes_per_session };
  }
  // Measurement events carry the question id only — never the answer,
  // and never a health value (AC-18/AC-19).
  r.events.push({ kind: "quiz_question_answered", step: questionId, at });
  r.updated_at = at;
  store.put(r);
  return r;
}

// ——— The three-way honest answer (§3.3), computed from config rules ———

export function computeResult(r: AnswerRecord, catalog: ShelfCatalog): QuizResult {
  const a = r.quiz ?? {};
  const namedChanges: string[] = [];
  // Routing first: the safety outcome outranks everything.
  if (a.q6_exertion_symptoms === true) {
    return {
      outcome: "not_yet",
      preset_summary: [],
      matched: null,
      named_changes: [],
      purchase_path_offered: false, // no purchase path on this result, ever (AC-13)
      guide_offered: true,
    };
  }
  if (a.q9_working_looks_like && NOT_FOR_YOU_Q9.includes(a.q9_working_looks_like)) {
    return {
      outcome: "not_for_you",
      preset_summary: [],
      matched: null,
      named_changes: [],
      purchase_path_offered: false,
      guide_offered: true,
    };
  }
  // The match, from the §5 config rows only (AC-14).
  const problem = a.q1_problem ? problemById(ONBOARDING_CONFIG.problems, a.q1_problem) : null;
  let matched: QuizResult["matched"] = null;
  if (problem && !problem.blocked_by_rule && problem.matched_plan_id) {
    const row = catalog.byId.get(problem.matched_plan_id);
    if (row && canSell(row)) {
      matched = { plan_id: row.id, name_shown: problem.plan_name_shown ?? row.name ?? row.working_name, why: `it matches the problem you named: ${problem.statement.toLowerCase()}`, state: "buyable" };
    } else if (row && shelfState(row) === "parked") {
      matched = { plan_id: row.id, name_shown: problem.plan_name_shown ?? row.name ?? row.working_name, why: `it matches the problem you named: ${problem.statement.toLowerCase()}`, state: "in_the_works" };
    }
  }
  if (!matched && problem && !problem.blocked_by_rule) {
    // Fallback per §3.3: Flagship is named as the fix for that problem.
    matched = { plan_id: "flagship", name_shown: "Flagship", why: `Flagship is the fix we offer for the problem you named: ${problem.statement.toLowerCase()}`, state: "flagship_fallback" };
  }
  if (problem?.blocked_by_rule) matched = null; // AC-15: no match offer while blocked
  // Named changes (§3.3): joint pushback, replacement/surgery history,
  // starting with no equipment.
  for (const joint of a.q4_pushback ?? []) {
    if (PUSHBACK_CHANGES[joint]) namedChanges.push(PUSHBACK_CHANGES[joint]);
  }
  if (a.q5_replacement_or_surgery === true) {
    namedChanges.push("your replacement/surgery history means the doctor-clearance recommendation comes first, before your first workout");
  }
  if (a.q2_equipment === "nothing") {
    namedChanges.push("starting with no equipment means your program starts with bodyweight and a chair — nothing to buy");
  }
  // The pre-set summary in plain words — the settings the system will
  // actually write (AC-22/§5.25: shown content must be the real state).
  const equipLabel = { nothing: "bodyweight and a chair", bands: "bands", dumbbells: "a few dumbbells", home_setup: "a home setup", gym: "gym equipment" }[a.q2_equipment ?? "nothing"];
  const levelLabel = { never: "starting from the beginning", long_ago: "returning after time away", train_now: "building on current training" }[a.q3_experience ?? "never"];
  const preset: string[] = [
    `Equipment: ${equipLabel}`,
    `Level: ${levelLabel}`,
    a.q7_time ? `Schedule: ${a.q7_time.days_per_week} days a week, ${a.q7_time.minutes_per_session} minutes a session` : "Schedule: 3 days a week, 60 minutes a session",
    `Where: ${a.q8_place === "gym" ? "the gym" : a.q8_place === "both" ? "home and the gym" : "at home"}`,
  ];
  return {
    outcome: namedChanges.length > 0 ? "fits_with_changes" : "fits",
    preset_summary: preset,
    matched,
    named_changes: namedChanges,
    purchase_path_offered: true,
    guide_offered: true,
  };
}

export function completeQuiz(store: OnboardingStore, recordId: string, at: string, catalog: ShelfCatalog): { record: AnswerRecord; result: QuizResult } {
  const r = mustGet(store, recordId);
  if (currentQuestion(r) !== null) throw new Error("quiz: all questions must be answered before the result");
  const result = computeResult(r, catalog);
  r.quiz_outcome = result.outcome;
  r.updated_at = at;
  store.put(r);
  // Q5/Q6 become the record's triage flags (D-02's A2 reads them; PAR-Q+
  // still governs — §1.2).
  recordTriage(store, recordId, {
    replacement_or_surgery: r.quiz?.q5_replacement_or_surgery === true,
    exertion_symptoms: r.quiz?.q6_exertion_symptoms === true,
    source: "quiz",
  }, at);
  const after = mustGet(store, recordId);
  after.events.push({ kind: "quiz_completed", step: result.outcome, at });
  const tag = after.quiz?.q1_problem ? PROBLEM_AVATAR_TAGS[after.quiz.q1_problem] : null;
  if (tag) after.events.push({ kind: "quiz_avatar_tag", step: tag, at });
  after.updated_at = at;
  store.put(after);
  return { record: after, result };
}

/** Q10 — email on the result screen only (§3.4): the result is already
 *  shown; the email buys the written copy. Returns the written result
 *  (AC-16); the send itself is the email family's, recorded as an event
 *  by markResultEmailed. */
export function submitEmail(store: OnboardingStore, recordId: string, email: string, at: string): AnswerRecord {
  const r = mustGet(store, recordId);
  if (!r.quiz_outcome) throw new Error("quiz: the result comes before the email ask (§3.4)");
  r.email = email;
  if (r.quiz) r.quiz.email = email;
  r.events.push({ kind: "quiz_email_captured", step: null, at });
  r.updated_at = at;
  store.put(r);
  return r;
}

export function writtenResult(r: AnswerRecord, catalog: ShelfCatalog): QuizResult {
  return computeResult(r, catalog);
}

export function markResultEmailed(store: OnboardingStore, recordId: string, at: string): AnswerRecord {
  const r = mustGet(store, recordId);
  r.events.push({ kind: "quiz_result_emailed", step: null, at });
  r.updated_at = at;
  store.put(r);
  return r;
}

/** What a surface may hand to analytics (§1.2, AC-19): funnel counts and
 *  the avatar tag ONLY. Health answers (Q5, Q6, PAR-Q+) are excluded by
 *  construction — this is the only payload builder the surfaces use. */
export function analyticsPayload(r: AnswerRecord): Record<string, unknown> {
  return {
    outcome: r.quiz_outcome,
    avatar_tag: r.quiz?.q1_problem ? PROBLEM_AVATAR_TAGS[r.quiz.q1_problem] ?? null : null,
    questions_answered: QUIZ_QUESTIONS.filter((q) => r.quiz?.[q.id] !== undefined).length,
    completed: r.quiz_outcome !== null,
  };
}
