// The §13.17 problem list AS DATA (Gate 3 spec §5) — one list, three
// readers (quiz match, onboarding A4, the member record's
// problems_helped[]), no copies to drift. Adding a problem or rewording
// one is a row edit here, never a code change (AC-24).
//
// Plan names: two are DECIDED 2026-12-18 (Grip, Balance); the rest are
// the catalog's working names, carried in config per Decision 8 until
// Gavin's naming sitting. A row's SELLABLE state never lives here — the
// shelf wiring (side-plan-shelf) decides what can be offered (§5 rule 3).

export interface ProblemRow {
  problem_id: string;
  /** The quiz option / stated-problem wording, in customer words (draft —
   *  final wording passes the wording gate). */
  quiz_option: string;
  /** The catalog's problem statement (seed). */
  statement: string;
  /** The matched side plan's catalog id, or null when the match is
   *  Flagship itself. */
  matched_plan_id: string | null;
  /** The plan name shown to the customer (decided name or working name). */
  plan_name_shown: string | null;
  /** What the result falls back to when the matched plan is not sellable. */
  fallback: "flagship" | "flagship+guide";
  /** Blocked rows are never offered as a match (energy/mood, by rule). */
  blocked_by_rule: boolean;
}

export const PROBLEM_LIST: ProblemRow[] = [
  { problem_id: "grip_holding_carrying", quiz_option: "My grip gives out — jars, bottles, carrying the groceries in.", statement: "Grip strength for holding and carrying everyday things", matched_plan_id: "side-plan-grip", plan_name_shown: "Stronger Grip for Everyday Things", fallback: "flagship", blocked_by_rule: false },
  { problem_id: "balance_uneven_ground", quiz_option: "I feel unsteady on grass, gravel, and uneven ground.", statement: "Balance for walking on uneven ground such as grass and gravel", matched_plan_id: "side-plan-balance", plan_name_shown: "Steadier on Your Feet", fallback: "flagship", blocked_by_rule: false },
  { problem_id: "walking_endurance", quiz_option: "I get tired walking — I can't go as far as I used to.", statement: "Walking farther without getting tired", matched_plan_id: "side-plan-walking", plan_name_shown: "Walking", fallback: "flagship", blocked_by_rule: false },
  { problem_id: "flexibility_reach_bend", quiz_option: "I'm stiff — reaching and bending for everyday things is hard.", statement: "Flexibility for reaching and bending in everyday tasks", matched_plan_id: "side-plan-flexibility", plan_name_shown: "Flexibility", fallback: "flagship", blocked_by_rule: false },
  { problem_id: "calf_strength", quiz_option: "My calves are weak — pushing off and walking feel flat.", statement: "Calf strength for walking and pushing off", matched_plan_id: "side-plan-calves", plan_name_shown: "Calves", fallback: "flagship", blocked_by_rule: false },
  { problem_id: "floor_get_up", quiz_option: "If I got down on the floor, I'm not sure I could get back up.", statement: "Getting down to the floor and back up on purpose with sturdy furniture support", matched_plan_id: "side-plan-floor-get-up", plan_name_shown: "Floor Get-Up", fallback: "flagship", blocked_by_rule: false },
  { problem_id: "sit_stand", quiz_option: "Getting out of a chair takes my hands, a rock, sometimes two tries.", statement: "Getting up and down from a seat without grabbing for help", matched_plan_id: "side-plan-sit-stand", plan_name_shown: "Sit-Stand", fallback: "flagship", blocked_by_rule: false },
  { problem_id: "stairs", quiz_option: "Stairs mean both hands on the rail and one step at a time.", statement: "Stairs without holding the rail with both hands", matched_plan_id: "side-plan-stairs", plan_name_shown: "Stairs", fallback: "flagship", blocked_by_rule: false },
  { problem_id: "overhead_reach", quiz_option: "High shelves and getting dressed — reaching up is a problem.", statement: "Reaching overhead for a high shelf and for dressing", matched_plan_id: "side-plan-overhead-reach", plan_name_shown: "Overhead Reach", fallback: "flagship", blocked_by_rule: false },
  { problem_id: "pick_up_floor", quiz_option: "Picking things up off the floor is an event, not a moment.", statement: "Picking light things up from low surfaces and the floor", matched_plan_id: "side-plan-pick-up-floor", plan_name_shown: "Pick Up off the Floor", fallback: "flagship", blocked_by_rule: false },
  { problem_id: "car_bed_transfers", quiz_option: "Getting out of the car — and out of bed — is the hardest part of the day.", statement: "Getting in and out of the car and out of bed", matched_plan_id: "side-plan-car-bed", plan_name_shown: "Car and Bed Transfers", fallback: "flagship", blocked_by_rule: false },
  { problem_id: "energy_mood", quiz_option: "I have no energy. Moving feels like the last thing that would help.", statement: "Short movement routine for energy and mood", matched_plan_id: "side-plan-energy-mood", plan_name_shown: null, fallback: "flagship+guide", blocked_by_rule: true },
  { problem_id: "general_strength", quiz_option: "I just want to get stronger overall.", statement: "General strength (quiz-only row; no side plan)", matched_plan_id: null, plan_name_shown: "Flagship", fallback: "flagship", blocked_by_rule: false },
  { problem_id: "something_else", quiz_option: "Something else is bothering me.", statement: "Something else (quiz-only row)", matched_plan_id: null, plan_name_shown: null, fallback: "flagship+guide", blocked_by_rule: false },
];

export function problemById(list: ProblemRow[], problemId: string): ProblemRow | null {
  return list.find((p) => p.problem_id === problemId) ?? null;
}
