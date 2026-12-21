// S-A12 (G1 plan Stage 2) — the doctor-facing summary sheet,
// generated from the plan's own data (medical-safety proposal §4):
// one page per plan that the member prints and takes to their
// doctor, so the doctor sees exactly what the program is. Generated
// at render from the skeleton template / shelf catalog row — never
// hand-made, so it cannot drift from what the program actually is.
//
// Legal status, stated plainly: the "what it does NOT do" block and
// the doctor's-note box are NEEDS-LAWYER text (proposal §5.1). They
// ship here as config SLOTS carrying the proposal's draft wording,
// flagged draft_needs_lawyer — Decision 7 (counsel) gates the final
// text, exactly like the S-D5a surfaces. The factual program
// description (exercises, frequency, intensity) is standard
// practice per §5.2 and needs no slot.

import { EXERCISE_BY_ID, TEMPLATES } from "../workout-skeleton/data";
import type { DoseRange, Template } from "../workout-skeleton/types";
import { PRODUCTION_CATALOG } from "../side-plan-shelf/production-catalog";
import type { ShelfPlanRow } from "../side-plan-shelf/types";

export const DOCTOR_SUMMARY_TEXT = {
  audience: "Adults over 50, any starting level, training at home.",
  intensity:
    "Light to moderate. The member can talk while doing it, stops when they need to, and the weight goes up only when the current level feels easy. No maximal effort, no timed high-intensity work.",
  progression:
    "The weight or the reps go up only when the member logs the current level as easy. The program never moves the member up on a schedule.",
  /** NEEDS LAWYER (proposal §5.1) — draft slot, Decision 7 gates final text. */
  not_medical_care:
    "This program does not diagnose, treat, or cure any condition. It is not rehabilitation and does not replace physical therapy or medical care. It prescribes nothing. The trainer is a NASM-certified personal trainer, not a doctor.",
  /** NEEDS LAWYER (proposal §5.1) — draft slot, Decision 7 gates final text. */
  doctor_ask:
    "Is this program safe for your patient? Are there any movements, weights, or limits you would set? Please write them here: __________ The member brings this sheet back and follows the limits you write — the program's rule is to skip or modify any exercise that does not fit them.",
  contact:
    "FL Best Trainer LLC. The trainer cannot answer medical questions — please direct medical questions to the patient's own care team.",
} as const;

export interface DoctorSummary {
  plan_name: string;
  kind: string;
  one_sentence: string;
  sessions: { label: string; lines: string[] }[];
  frequency: string;
  equipment: string[];
  intensity: string;
  progression: string;
  test: { variables: string[]; baseline: string; retest: string } | null;
  boundary_wording: string | null;
  not_medical_care: string;
  doctor_ask: string;
  contact: string;
  legal_status: "draft_needs_lawyer";
}

function doseWords(dose: DoseRange): string {
  const parts: string[] = [`${dose.sets} set${dose.sets === 1 ? "" : "s"}`];
  if (dose.reps_min !== undefined) parts.push(`of ${dose.reps_min}–${dose.reps_max ?? dose.reps_min} reps`);
  else if (dose.seconds_min !== undefined) parts.push(`of ${dose.seconds_min}–${dose.seconds_max ?? dose.seconds_min} seconds`);
  else if (dose.steps_min !== undefined) parts.push(`of ${dose.steps_min}–${dose.steps_max ?? dose.steps_min} steps`);
  return parts.join(" ");
}

const EQUIPMENT_WORDS: Record<string, string> = {
  dumbbell: "dumbbells", dumbbells: "dumbbells", band: "resistance bands", bands: "resistance bands",
  chair: "a sturdy chair", bench: "a bench", bodyweight: "bodyweight (no equipment)", none: "no equipment",
  step: "a low step", wall: "a wall", towel: "a towel",
};

export function templateDoctorSummary(template: Template, planName: string, oneSentence: string): DoctorSummary {
  const equipment = new Set<string>();
  const sessions = template.days.map((day) => ({
    label: day.day_key === "session" ? "The session" : `${day.day_key[0].toUpperCase()}${day.day_key.slice(1)} day`,
    lines: day.entries.map((e) => {
      if (e.entry_kind === "slot" || !e.exercise_id) {
        return `A ${e.movement_pattern?.replace(/_/g, " ") ?? "rotating"} exercise, chosen from the program's catalog for this seat — ${doseWords(e.dose)}`;
      }
      const ex = EXERCISE_BY_ID[e.exercise_id];
      for (const eq of ex?.equipment_required ?? []) equipment.add(EQUIPMENT_WORDS[eq] ?? eq);
      return `${ex?.name ?? e.exercise_id} — ${doseWords(e.dose)}`;
    }),
  }));
  const td = template.test_definition;
  return {
    plan_name: planName,
    kind: template.kind,
    one_sentence: oneSentence,
    sessions,
    frequency: `${template.days.length} session${template.days.length === 1 ? "" : "s"} a week, in ${template.block_weeks}-week blocks. Sessions run about 30 or 60 minutes — the member picks the length.`,
    equipment: [...equipment],
    intensity: DOCTOR_SUMMARY_TEXT.intensity,
    progression: DOCTOR_SUMMARY_TEXT.progression,
    test: td
      ? {
          variables: td.variables.map((v) => `${v.name} (${v.unit}; ${v.attempts}; ${v.rounding})`),
          baseline: td.baseline_timing,
          retest: td.retest_timing,
        }
      : null,
    boundary_wording: template.boundary_wording,
    not_medical_care: DOCTOR_SUMMARY_TEXT.not_medical_care,
    doctor_ask: DOCTOR_SUMMARY_TEXT.doctor_ask,
    contact: DOCTOR_SUMMARY_TEXT.contact,
    legal_status: "draft_needs_lawyer",
  };
}

export function sidePlanDoctorSummary(row: ShelfPlanRow): DoctorSummary {
  const days = row.shape.days_per_week;
  const minutes = row.shape.session_minutes
    ? `${row.shape.session_minutes[0]}–${row.shape.session_minutes[1]} minutes`
    : "5–15 minutes";
  return {
    plan_name: row.working_name,
    kind: "side_plan",
    one_sentence: `A short routine for one everyday problem: ${row.problem}.`,
    sessions: [{
      label: "The routine",
      lines: row.moves.map((m) => (m.role ? `${m.name} — ${m.role}` : m.name)),
    }],
    frequency: `${days.join("–")} day${days.length > 1 ? "s" : ""} a week, ${minutes} a session, for an ${row.shape.on_ramp_weeks}-week on-ramp; the routine then continues for as long as the member keeps it up.`,
    equipment: [],
    intensity: DOCTOR_SUMMARY_TEXT.intensity,
    progression: DOCTOR_SUMMARY_TEXT.progression,
    test: {
      variables: row.test.variables.map(
        (v) => `${v.variable_id.replace(/_/g, " ")}${v.cap !== null ? ` (capped at ${v.cap})` : ""}`,
      ),
      baseline: "Day 1, before the first session",
      retest: `End of the ${row.shape.on_ramp_weeks}-week on-ramp, then at each retest window`,
    },
    boundary_wording: row.boundary_wording,
    not_medical_care: DOCTOR_SUMMARY_TEXT.not_medical_care,
    doctor_ask: DOCTOR_SUMMARY_TEXT.doctor_ask,
    contact: DOCTOR_SUMMARY_TEXT.contact,
    legal_status: "draft_needs_lawyer",
  };
}

/** The Flagship sheet — the plan §4.3 row whose content exists today. */
export function flagshipDoctorSummary(): DoctorSummary {
  return templateDoctorSummary(
    TEMPLATES["flagship-v1"],
    "Independent for Life — the Flagship program",
    "A three-day-a-week strength program (push, pull, legs) built for adults over 50 training at home.",
  );
}

/** A side plan's sheet, by catalog id — only for plans whose content exists. */
export function sidePlanDoctorSummaryById(catalogId: string): DoctorSummary {
  const row = PRODUCTION_CATALOG.byId.get(catalogId);
  if (!row) throw new Error(`no side-plan catalog row ${catalogId}`);
  return sidePlanDoctorSummary(row);
}

/** Render the sheet as plain text — the printable one-pager. */
export function renderDoctorSummary(s: DoctorSummary): string {
  const lines: string[] = [
    s.plan_name,
    DOCTOR_SUMMARY_TEXT.audience,
    s.one_sentence,
    "",
    "What it contains:",
  ];
  for (const session of s.sessions) {
    lines.push(`  ${session.label}:`);
    for (const line of session.lines) lines.push(`  - ${line}`);
  }
  lines.push("", `How often: ${s.frequency}`);
  if (s.equipment.length > 0) lines.push(`Equipment: ${s.equipment.join(", ")} — the program adapts to what the member has.`);
  lines.push(`How hard: ${s.intensity}`);
  lines.push(`How it progresses: ${s.progression}`);
  if (s.test) {
    lines.push("", "What is measured:");
    for (const v of s.test.variables) lines.push(`  - ${v}`);
    lines.push(`  Baseline: ${s.test.baseline}. Retest: ${s.test.retest}.`);
  }
  if (s.boundary_wording) lines.push("", `The program's own stop rule: ${s.boundary_wording}`);
  lines.push("", `What it does not do: ${s.not_medical_care}`);
  lines.push("", `For the doctor: ${s.doctor_ask}`);
  lines.push("", s.contact);
  return lines.join("\n");
}
