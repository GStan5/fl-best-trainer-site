// Workout Plan Skeleton — the render/selection/logging engine.
// Implements the design's named rules: §3.4 time model, §4.1–4.4 tier and
// premium rules, §5.3 unlock resolution, §6.2–6.4 logging semantics,
// §15.3 selection steps, §15.4 rotation. Preview only — in-memory state.

import { CONFIG } from "./config";
import { CATALOG, EXERCISE_BY_ID, TEMPLATES } from "./data";
import {
  buildRemovalCandidate, displacementSentence, isColdStart, isRegressionProtected,
  rankForRemoval, reevaluationDue, rotationReason, scoreExercise, trimReasonClause,
  type RemovalCandidate,
} from "./scoring";
import { seatKindOf, trimmedSwapDayLine } from "./variation";
import { profileIdForEquipment } from "./equipment-profiles";
import {
  DAY_LEVEL_PAIN_EXERCISE_ID,
  type DoseRange, type Exercise, type MemberState, type RenderedEntry, type RenderResult,
  type SessionSetState, type SetLog, type Template, type TemplateEntry, type UnlockChoice,
  type UnlockExerciseSpec, type DayKey,
} from "./types";

// ——— §3.4 time model ———

/** dose_amount reads the range MAXIMUM, in every consumer (§3.4 range rule). */
export function doseAmount(dose: DoseRange, mode: Exercise["weight_mode"]): number {
  if (mode === "timed") return dose.seconds_max ?? dose.seconds_min ?? 0;
  if (mode === "distance") return dose.steps_max ?? dose.steps_min ?? 0;
  return dose.reps_max ?? dose.reps_min ?? 0;
}

export function entryTimeSeconds(exercise: Exercise, dose: DoseRange, restSeconds: number): number {
  const sides = exercise.unilateral ? 2 : 1;
  if (exercise.weight_mode === "timed") {
    return dose.sets * doseAmount(dose, "timed") * sides + dose.sets * restSeconds;
  }
  return dose.sets * (doseAmount(dose, exercise.weight_mode) * exercise.seconds_per_unit_estimate * sides) + dose.sets * restSeconds;
}

/** One set's computed time — the §5.3 set-adjust per-set fit test reads this. */
export function setTimeSeconds(exercise: Exercise, dose: DoseRange): number {
  const sides = exercise.unilateral ? 2 : 1;
  if (exercise.weight_mode === "timed") return doseAmount(dose, "timed") * sides;
  return doseAmount(dose, exercise.weight_mode) * exercise.seconds_per_unit_estimate * sides;
}

// ——— Tier / premium gates (§4.1–4.3) ———

/** Premium layers render exactly when the subscription row says active top/founding. */
export function premiumLayersVisible(member: MemberState): boolean {
  return !!member.subscription && member.subscription.status === "active" &&
    (member.subscription.tier === "top" || member.subscription.tier === "founding");
}

/** The rendered program's own rest_preference (§3.2/§4.3): stored per program
 *  instance, never per member — a Flagship preference and a side-plan
 *  preference are independent because the rests they govern are. */
export function programRestPreference(member: MemberState, templateId: string): number {
  return member.programs[templateId]?.rest_preference ?? 1.0;
}

export function renderedRest(member: MemberState, exercise: Exercise, entryRest: number, restPreference: number): number {
  const multiplier = premiumLayersVisible(member) ? restPreference : 1.0;
  const raw = entryRest * multiplier;
  const [min, max] = exercise.rest_safe_range_seconds;
  return Math.min(max, Math.max(min, Math.round(raw)));
}

export function activeEntitlement(member: MemberState, planRef: string) {
  return member.entitlements.find((e) => e.plan_ref === planRef && e.status === "active") ?? null;
}

/** Settled host rule (§13 item 21): unlocks run on an OWNED Flagship host.
 *  The subscribed-host case is PROPOSED and is not built by default. */
export function unlockHostEligible(member: MemberState): boolean {
  const flagship = TEMPLATES["flagship-v1"];
  const ent = activeEntitlement(member, flagship.id);
  return !!ent && ent.owned_forever;
}

// ——— §15.3 step 2 eligibility filter (fail closed) ———

const SUPPORT_ORDER = { none: 0, within_reach: 1, hands_on: 2 } as const;

export function unclearedFlags(member: MemberState): string[] {
  return member.screening.flags.filter((f) => !member.screening.cleared_flags.includes(f));
}

export function suppressedToday(member: MemberState, exerciseId: string, dateISO: string): boolean {
  // The one suppression window (§15.3 step 2): a sharp/boundary pain event
  // suppresses for the rest of that calendar day, never into the next day.
  // A day-level event (S-A6c — unnamed sharp pain, dizziness, a failed
  // form check) suppresses every exercise that date: the day itself is
  // the flagged thing, not one movement.
  return member.pain_events.some((p) =>
    (p.exercise_id === exerciseId || p.exercise_id === DAY_LEVEL_PAIN_EXERCISE_ID)
    && p.kind === "sharp/boundary" && p.date === dateISO);
}

function dayMatches(exercise: Exercise, dayKey: DayKey): boolean {
  const fits = exercise.day_fit as string[];
  if (fits.includes("full_body")) return dayKey === "push" || dayKey === "pull" || dayKey === "legs";
  return fits.includes(dayKey);
}

export function eligibility(member: MemberState, exercise: Exercise, dayKey: DayKey, dateISO: string): { ok: boolean; resolved: Exercise; reason: string } {
  const fail = (reason: string) => ({ ok: false, resolved: exercise, reason });
  if (exercise.status === "designed") return fail("not built yet");
  if (!exercise.name) return fail("no name yet");
  if (!dayMatches(exercise, dayKey)) return fail("not for this day");
  if (member.profile.level < exercise.level_min || member.profile.level > exercise.level_max) return fail("outside your level for now");
  if (SUPPORT_ORDER[member.profile.support_level] < SUPPORT_ORDER[exercise.support_required]) return fail("needs support you don't have where you train");
  const uncleared = unclearedFlags(member);
  if (exercise.contraindication_tags.some((t) => uncleared.includes(t))) return fail("blocked by your screening answers");
  if (suppressedToday(member, exercise.id, dateISO)) return fail("you flagged pain on this one today");
  const missing = exercise.equipment_required.filter((eq) => !member.profile.equipment.includes(eq));
  if (missing.length > 0) {
    // A fallback is not a shortcut: it must pass this entire filter itself.
    // Order (S-A4): the per-profile fallback for the member's own equipment
    // profile first — the substitute depends on what the member HAS — then
    // the legacy single no-equipment fallback.
    const profileId = profileIdForEquipment(member.profile.equipment);
    const perProfile = profileId ? exercise.fallback_by_profile[profileId] : undefined;
    for (const fbId of [perProfile, exercise.no_equipment_fallback_id]) {
      if (fbId && EXERCISE_BY_ID[fbId]) {
        const fb = eligibility(member, EXERCISE_BY_ID[fbId], dayKey, dateISO);
        if (fb.ok) return { ok: true, resolved: fb.resolved, reason: "no-equipment version" };
      }
    }
    return fail(`needs ${missing.join(", ")}`);
  }
  return { ok: true, resolved: exercise, reason: "in your program" };
}

// ——— §15.3 step 4 scoring + best-set total order ———

export function bestSet(sets: SetLog[], mode: Exercise["weight_mode"]): [number, number] | null {
  const live = sets.filter((s) => !s.skipped);
  if (live.length === 0) return null;
  if (mode === "weighted") {
    const w = Math.max(...live.map((s) => s.weight ?? 0));
    const r = Math.max(...live.filter((s) => (s.weight ?? 0) === w).map((s) => s.reps ?? 0));
    return [w, r];
  }
  if (mode === "distance") {
    const st = Math.max(...live.map((s) => s.steps ?? 0));
    const sec = Math.max(...live.filter((s) => (s.steps ?? 0) === st).map((s) => s.seconds ?? 0));
    return [st, sec];
  }
  if (mode === "timed") return [Math.max(...live.map((s) => s.seconds ?? 0)), 0];
  return [Math.max(...live.map((s) => s.reps ?? 0)), 0];
}

function lexGreater(a: [number, number], b: [number, number]): boolean {
  return a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
}

export function exposures(member: MemberState, exerciseId: string): number {
  return member.sessions.filter((s) => s.sets.some((x) => x.exercise_id === exerciseId && !x.skipped)).length;
}

export function isMidProgression(member: MemberState, exercise: Exercise, todayISO: string): boolean {
  const windowStart = new Date(new Date(todayISO).getTime() - CONFIG.progression_window_days * 86400000).toISOString().slice(0, 10);
  const recent = member.sessions
    .filter((s) => s.date >= windowStart && s.date <= todayISO && s.sets.some((x) => x.exercise_id === exercise.id && !x.skipped))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (recent.length < 2) return false;
  const last = bestSet(recent[recent.length - 1].sets.filter((x) => x.exercise_id === exercise.id), exercise.weight_mode);
  const prev = bestSet(recent[recent.length - 2].sets.filter((x) => x.exercise_id === exercise.id), exercise.weight_mode);
  return !!last && !!prev && lexGreater(last, prev);
}

/** The §5.1 score's total. The full algorithm lives in scoring.ts (the
 *  spec's one pure function); this wrapper keeps the skeleton's original
 *  call shape and returns the same total the stored breakdown carries. */
export function effectiveScore(member: MemberState, exercise: Exercise, todayISO: string): number {
  return scoreExercise(member, exercise, { todayISO }).total;
}

function lastPerformedDate(member: MemberState, exerciseId: string): string {
  const dates = member.sessions.filter((s) => s.sets.some((x) => x.exercise_id === exerciseId && !x.skipped)).map((s) => s.date).sort();
  return dates.length ? dates[dates.length - 1] : "";
}

/** §15.2 tie-break order: score, least recently performed, joint stress, fatigue, id.
 *  The score is the scoring spec's §5.1 total — the same function every
 *  consumer reads (spec §5.5: the incoming pick is the pool's highest). */
function rankCandidates(member: MemberState, candidates: Exercise[], todayISO: string): Exercise[] {
  const jointPenalty = (e: Exercise) => Object.entries(e.joint_stress).filter(([j, v]) => v === "high" && member.profile.flagged_joints.includes(j)).length;
  const fatigueRank = { low: 0, moderate: 1, high: 2 } as const;
  const totals = new Map(candidates.map((e) => [e.id, scoreExercise(member, e, { todayISO }).total]));
  return [...candidates].sort((a, b) =>
    (totals.get(b.id) ?? 0) - (totals.get(a.id) ?? 0) ||
    lastPerformedDate(member, a.id).localeCompare(lastPerformedDate(member, b.id)) ||
    jointPenalty(a) - jointPenalty(b) ||
    fatigueRank[a.fatigue_cost] - fatigueRank[b.fatigue_cost] ||
    a.id.localeCompare(b.id));
}

// ——— §5.3 dose-fit test (ceiling AND floor, §3.4) ———

export function doseFits(unlockSeconds: number, seatSeconds: number): boolean {
  return unlockSeconds <= seatSeconds && unlockSeconds >= CONFIG.swap_min_fit_ratio * seatSeconds;
}

// ——— §5.3 enable-time resolution (the preview is a commitment) ———

export function resolveUnlock(
  member: MemberState, flagship: Template, spec: UnlockExerciseSpec, sidePlanId: string,
  dayKey: DayKey, todayISO: string,
): UnlockChoice {
  const base: UnlockChoice = {
    side_plan_id: sidePlanId, exercise_id: spec.exercise_id, target_day: dayKey, enabled: true,
    mode: spec.mode, target_entry_ref: null, displaced_exercise_id: null,
    resolution_status: "inactive", inactive_reason: null, enabled_at: todayISO,
  };
  const day = flagship.days.find((d) => d.day_key === dayKey);
  if (!day) return { ...base, inactive_reason: "no_seat_fit" };
  const unlockExercise = EXERCISE_BY_ID[spec.exercise_id];
  const claimed = new Set(
    member.unlock_choices.filter((c) => c.enabled && c.target_day === dayKey && c.target_entry_ref).map((c) => c.target_entry_ref),
  );
  // Render the day without this choice to see its seats as they stand.
  const rendered = renderDayInternal(member, flagship, dayKey, todayISO, false);
  const alreadyInDay = rendered.entries.find((e) => e.exercise.id === spec.exercise_id);
  if (alreadyInDay) return { ...base, resolution_status: "badge_only" };

  if (spec.mode === "replace" && spec.swap_fit) {
    // The candidate set is computed BEFORE any score is read (scoring spec
    // §5.3): accessory seats in the unlock's pool, unclaimed — and never an
    // anchor, a main, a test entry, or a regression-protected exercise.
    // Protection is not a score and cannot be out-scored.
    const seatCandidates: { seat: RenderedEntry; candidate: RemovalCandidate }[] = [];
    rendered.entries.forEach((e) => {
      const entry = day.entries.find((x) => x.ref === e.entry_ref)!;
      if (e.exercise.selection_class !== "accessory") return;
      if (claimed.has(e.entry_ref)) return;
      const poolGroup = entry.entry_kind === "slot" ? entry.rotation_group : e.exercise.rotation_group;
      const poolPattern = entry.entry_kind === "slot" ? entry.movement_pattern : e.exercise.movement_pattern;
      if (poolGroup !== spec.swap_fit!.rotation_group || poolPattern !== spec.swap_fit!.movement_pattern) return;
      if (isRegressionProtected(member, e.exercise.id, todayISO)) return;
      seatCandidates.push({
        seat: e,
        candidate: buildRemovalCandidate(member, e.exercise, {
          entry_ref: e.entry_ref,
          seated_week: member.slot_state[e.entry_ref]?.seated_week ?? 1,
          template_order: day.entries.indexOf(entry),
          dose: e.dose, restSeconds: e.rest_seconds,
          viaFallback: entry.entry_kind === "fixed" && entry.exercise_id !== e.exercise.id,
        }, todayISO),
      });
    });
    // Cold start (§5.7 rule 2): week-1 displacement never selects a
    // problem-fit or goal-fit candidate — the member's stated problems and
    // goals are the only personal signal the system holds that week.
    const cold = isColdStart(member);
    const eligible = cold
      ? seatCandidates.filter(({ candidate }) =>
          !candidate.problem_fit &&
          !(typeof candidate.components.goal_fit === "number" && candidate.components.goal_fit > 0))
      : seatCandidates;
    if (eligible.length === 0) return { ...base, inactive_reason: "no_seat_free" };
    // The one ranking (§5.3): lowest score first, then the spec's order.
    const ranked = rankForRemoval(eligible.map((s) => s.candidate), cold);
    const seatByRef = new Map(eligible.map((s) => [s.candidate.entry_ref, s.seat]));
    for (const candidate of ranked) {
      const seat = seatByRef.get(candidate.entry_ref)!;
      const rest = renderedRest(member, unlockExercise, seat.rest_seconds, programRestPreference(member, flagship.id));
      const unlockSeconds = entryTimeSeconds(unlockExercise, spec.dose_ref, rest);
      if (doseFits(unlockSeconds, seat.entry_seconds)) {
        // §5.6: store the component record for every candidate ranked, and
        // the printed one-sentence reason, at enable time.
        const planName = CATALOG[TEMPLATES[sidePlanId]?.catalog_ref ?? sidePlanId]?.name ?? sidePlanId;
        const retained = ranked.filter((c) => c !== candidate);
        return {
          ...base, resolution_status: "resolved_replace", target_entry_ref: seat.entry_ref,
          displaced_exercise_id: seat.exercise.id,
          candidate_records: ranked.map((c) => ({
            exercise_id: c.exercise.id, entry_ref: c.entry_ref, components: c.components,
            displaced: c === candidate,
          })),
          displacement_reason: displacementSentence(
            { exercise: candidate.exercise, components: candidate.components },
            retained, member, planName,
            { inWeek1: cold, coldStartClause: cold && candidate.never_performed },
          ),
        };
      }
    }
    return { ...base, inactive_reason: "no_seat_fit" };
  }

  // set_adjust: fixed, non-anchor, non-main entries only (§5.3), tags any-of,
  // under the same protections and the same §5.3 ranking as a replace.
  const targetCandidates = rendered.entries
    .filter((e) => {
      const entry = day.entries.find((x) => x.ref === e.entry_ref)!;
      if (entry.entry_kind !== "fixed") return false;
      if (e.exercise.selection_class === "anchor" || e.exercise.selection_class === "main") return false;
      if (claimed.has(e.entry_ref)) return false;
      if (isRegressionProtected(member, e.exercise.id, todayISO)) return false;
      return spec.target_exercise_tags.some((t) => e.exercise.tags.includes(t));
    })
    .map((e) => buildRemovalCandidate(member, e.exercise, {
      entry_ref: e.entry_ref,
      seated_week: member.slot_state[e.entry_ref]?.seated_week ?? 1,
      template_order: day.entries.findIndex((x) => x.ref === e.entry_ref),
      dose: e.dose, restSeconds: e.rest_seconds,
    }, todayISO));
  const seatByRef = new Map(rendered.entries.map((e) => [e.entry_ref, e]));
  const targets = rankForRemoval(targetCandidates, isColdStart(member))
    .map((c) => seatByRef.get(c.entry_ref)!);
  if (targets.length === 0) return { ...base, inactive_reason: "no_target" };
  let sawTooFewSets = false;
  for (const target of targets) {
    const entry = day.entries.find((x) => x.ref === target.entry_ref)!;
    if (entry.dose.sets < 2) { sawTooFewSets = true; continue; }
    const variantDose: DoseRange = { sets: 1, seconds_min: spec.variant_dose_per_set?.seconds, seconds_max: spec.variant_dose_per_set?.seconds, reps_min: spec.variant_dose_per_set?.reps, reps_max: spec.variant_dose_per_set?.reps, steps_min: spec.variant_dose_per_set?.steps, steps_max: spec.variant_dose_per_set?.steps };
    const variantSeconds = setTimeSeconds(unlockExercise, variantDose);
    const originalSeconds = setTimeSeconds(target.exercise, entry.dose);
    if (variantSeconds <= originalSeconds && variantSeconds >= CONFIG.swap_min_fit_ratio * originalSeconds) {
      return { ...base, resolution_status: "resolved_set_adjust", target_entry_ref: target.entry_ref };
    }
  }
  return { ...base, inactive_reason: sawTooFewSets ? "target_too_few_sets" : "no_seat_fit" };
}

// ——— The render (§15.3 steps 1–8) ———

function renderDayInternal(member: MemberState, template: Template, dayKey: DayKey, todayISO: string, applyUnlocks: boolean): RenderResult {
  const result: RenderResult = {
    day_key: dayKey, entries: [], omissions: [], total_seconds: 0, total_seconds_without_unlocks: 0,
    blocked: null, spine_exceeds_setting: false, new_this_week: [], daily_inactive: [], screening_blocked: false,
    duration_form: null, trimmed_swaps: [],
  };
  const restPref = programRestPreference(member, template.id);
  // §6.5 screening gate — fail closed at the door.
  if (member.screening.status !== "passed" && member.screening.status !== "cleared") {
    result.screening_blocked = true;
    result.blocked = "Your health screening comes first — once it's done (or your clearance is recorded), your first workout opens up.";
    return result;
  }
  const day = template.days.find((d) => d.day_key === dayKey);
  if (!day) return result;
  const isFlagship = template.kind === "flagship";
  // The form this render uses (variation design §6 step 1). Flagship only:
  // a side-plan render never reads the duration setting (§8's rule), so
  // its form stays null.
  result.duration_form = isFlagship ? member.flagship_duration_setting : null;

  const placed = new Set<string>();
  const rendered: RenderedEntry[] = [];

  for (const entry of day.entries) {
    if (entry.entry_kind === "fixed") {
      const exercise = EXERCISE_BY_ID[entry.exercise_id!];
      // Form selection (variation design §6 step 1): an extended accessory
      // is not trimmed from the 30 form — it is not IN the 30 form. No
      // omission row: an exercise the form never contained is not an
      // omission, and the day view shows the form's own estimate only.
      if (isFlagship && result.duration_form === 30 && seatKindOf(entry, exercise) === "extended") continue;
      const elig = eligibility(member, exercise, dayKey, todayISO);
      if (!elig.ok) {
        if (exercise.selection_class === "anchor" || exercise.selection_class === "main") {
          // Blocked spine (§15.3 step 2): safe variant, else explanation + remedy.
          if (exercise.safe_variant_id && EXERCISE_BY_ID[exercise.safe_variant_id]) {
            const v = eligibility(member, EXERCISE_BY_ID[exercise.safe_variant_id], dayKey, todayISO);
            if (v.ok) { pushEntry(rendered, placed, member, entry, v.resolved, todayISO, "substituted variant, for your safety", restPref); continue; }
          }
          result.blocked = `${exercise.name} can't be done safely as written (${elig.reason}). Nothing is lost: you can take program credit or reverse this purchase — your plan and your logs stay yours either way.`;
          result.entries = [];
          return result;
        }
        // Ineligible fixed accessory: fill from its library pool, else omit with a note.
        const filled = fillFromPool(member, exercise.rotation_group, exercise.movement_pattern, dayKey, todayISO, placed);
        if (filled) { pushEntry(rendered, placed, member, entry, filled, todayISO, "filled in from the same group", restPref); continue; }
        result.omissions.push({ entry_ref: entry.ref, exercise_name: exercise.name ?? exercise.id, reason: elig.reason });
        continue;
      }
      pushEntry(rendered, placed, member, entry, elig.resolved, todayISO,
        elig.resolved.id !== exercise.id ? "no-equipment version" : "in your program", restPref);
    } else {
      // Form selection for a slot seat (§6 step 1): the seat's authored
      // kind rests on the entry's own data — occupants are accessories
      // by construction, so the role (or protection) decides.
      if (isFlagship && result.duration_form === 30 && seatKindOf(entry, null) === "extended") continue;
      // Slot — §15.4 rotation (Flagship only; side plans never rotate, DECIDED §13.18).
      const occupant = slotOccupant(member, template, entry, dayKey, todayISO, placed, result);
      if (!occupant) {
        result.omissions.push({ entry_ref: entry.ref, exercise_name: entry.rotation_group ?? "exercise", reason: "nothing in this group fits you today" });
        continue;
      }
      pushEntry(rendered, placed, member, entry, occupant.exercise, todayISO, occupant.reason, restPref);
      if (occupant.rotated) result.new_this_week.push({ exercise_name: occupant.exercise.name ?? occupant.exercise.id, reason: occupant.reason });
    }
  }

  // Step 6 — unlock swaps (stored resolutions only; the render never re-picks).
  if (applyUnlocks && isFlagship) applyUnlockSwaps(member, rendered, todayISO, result, dayKey);

  // Step 7 — duration trim (G78): whole accessories only, lowest score first;
  // the main lift and the anchors are never removed (§4.4). The trim then
  // RECONCILES what the page announced: a trimmed exercise is never still
  // announced as new this week, a trimmed swap is never still claimed as in,
  // and every trimmed entry gets its §15.3 step-8 omission note.
  if (isFlagship) {
    const target = member.flagship_duration_setting * 60;
    let total = rendered.reduce((s, e) => s + e.entry_seconds, 0);
    // The normal order (scoring spec §5.4) is §5.3's ranking — the same
    // function, the same stored components; a swap-occupied seat ranks by
    // the unlock exercise's own score. A regression-protected exercise is
    // removed only when every unprotected accessory has already gone.
    const cold = isColdStart(member);
    const toCandidate = (e: RenderedEntry): RemovalCandidate => {
      const seen = exposures(member, e.exercise.id);
      return {
        entry_ref: e.entry_ref, exercise: e.exercise, components: e.score_components,
        problem_fit: typeof e.score_components.challenge_fit === "number" && e.score_components.challenge_fit > 0,
        mid_progression: typeof e.score_components.progress_fit === "number" && e.score_components.progress_fit > 0,
        seated_week: member.slot_state[e.entry_ref]?.seated_week ?? 1,
        sessions_since_seating: seen,
        template_order: day.entries.findIndex((x) => x.ref === e.entry_ref),
        never_performed: seen === 0,
        priority_only: cold && seen === 0,
      };
    };
    // The candidate set is seat-kind aware (variation design §2.1/§6):
    // a spine seat — anchor or main class, the opener (warm-up) block, or
    // a variation_protected entry (the abs block) — is structurally
    // outside the set at ANY score, exactly as anchors and mains already
    // were. For an unlock-occupied seat the ENTRY's authored kind governs
    // (the seat, not the guest exercise's own classes).
    const entryByRefAll = new Map(day.entries.map((x) => [x.ref, x]));
    const trimmableEntries = rendered.filter((e) => {
      if (e.exercise.selection_class !== "accessory" && e.source !== "unlock") return false;
      const entry = entryByRefAll.get(e.entry_ref);
      if (entry && seatKindOf(entry, e.source === "unlock" ? null : e.exercise) === "spine") return false;
      return true;
    });
    const unprotected = rankForRemoval(
      trimmableEntries.filter((e) => !isRegressionProtected(member, e.exercise.id, todayISO)).map(toCandidate), cold);
    const protectedOnes = rankForRemoval(
      trimmableEntries.filter((e) => isRegressionProtected(member, e.exercise.id, todayISO)).map(toCandidate), cold);
    const entryByRef = new Map(rendered.map((e) => [e.entry_ref, e]));
    const trimmable = [...unprotected, ...protectedOnes].map((c) => entryByRef.get(c.entry_ref)!);
    const trimmed: RenderedEntry[] = [];
    for (const candidate of trimmable) {
      if (total <= target) break;
      const idx = rendered.indexOf(candidate);
      if (idx >= 0) { rendered.splice(idx, 1); total -= candidate.entry_seconds; trimmed.push(candidate); }
    }
    const retained = rendered
      .filter((e) => e.exercise.selection_class === "accessory" || e.source === "unlock")
      .map((e) => ({ components: e.score_components }));
    for (const t of trimmed) {
      const clause = trimReasonClause(
        { exercise: t.exercise, components: t.score_components }, retained, member, { inWeek1: cold });
      result.omissions.push({
        entry_ref: t.entry_ref,
        exercise_name: t.exercise.name ?? t.exercise.id,
        reason: t.source === "unlock"
          ? `your swap from your ${t.source_plan_name ?? "side plan"} plan — left out to fit your ${member.flagship_duration_setting}-minute setting; it shows on longer days — ${clause}`
          : `left out to fit your ${member.flagship_duration_setting}-minute setting — ${clause}`,
      });
      // A trimmed swap is also recorded as structured data with its
      // day-view companion line (variation design §9.3): the omission
      // note explains the trim; this record names the swap as a swap, so
      // the day view (and the enable preview) can tell a trimmed swap
      // apart from every other absence.
      if (t.source === "unlock") {
        result.trimmed_swaps.push({
          exercise_id: t.exercise.id,
          exercise_name: t.exercise.name ?? t.exercise.id,
          line: trimmedSwapDayLine(t.exercise.name ?? t.exercise.id, member.flagship_duration_setting),
        });
      }
    }
    if (trimmed.length > 0) {
      const gone = new Set(trimmed.map((t) => t.exercise.name ?? t.exercise.id));
      result.new_this_week = result.new_this_week.filter((n) => !gone.has(n.exercise_name));
    }
    // §4.4: if the spine alone exceeds the setting, the day renders with the
    // spine and the honest estimate — never a silently dropped anchor.
    result.spine_exceeds_setting = total > target;
    result.total_seconds = total;
  } else {
    result.total_seconds = rendered.reduce((s, e) => s + e.entry_seconds, 0);
  }

  result.entries = rendered;
  result.total_seconds_without_unlocks = applyUnlocks
    ? renderDayInternal(member, template, dayKey, todayISO, false).total_seconds
    : result.total_seconds;
  return result;
}

function pushEntry(out: RenderedEntry[], placed: Set<string>, member: MemberState, entry: TemplateEntry, exercise: Exercise, todayISO: string, reason: string, restPref: number) {
  if (placed.has(exercise.id)) return; // one row per exercise per day (§15.3 step 5)
  placed.add(exercise.id);
  const rest = renderedRest(member, exercise, entry.rest_seconds, restPref);
  // Components stored separately on the render log (design §3.4; scoring
  // spec §5.6), computed at the dose and rest this row renders with. A row
  // rendered through the entry exercise's no-equipment fallback scores its
  // settings_fit as a stand-in (§5.1.5).
  const authored = entry.entry_kind === "fixed" && entry.exercise_id ? EXERCISE_BY_ID[entry.exercise_id] : exercise;
  // Dose rule (S-A4, G1 plan §4.1): a substitution renders the SUBSTITUTE's
  // own dose_default, never the original's — a fallback with its own dose
  // (a timed hold, a bodyweight press) rendered at the original's sets/reps
  // is a wrong prescription. Same-exercise renders keep the entry's dose.
  const dose = authored.id !== exercise.id ? exercise.dose_default : entry.dose;
  const components = scoreExercise(member, exercise, {
    todayISO, dose, restSeconds: rest, viaFallback: authored.id !== exercise.id,
  });
  out.push({
    entry_ref: entry.ref, exercise, dose, rest_seconds: rest,
    entry_seconds: entryTimeSeconds(exercise, dose, rest),
    reason, source: "template", source_plan_name: null,
    effective_score: components.total, score_components: components,
    variant_sets: null, displaced_exercise_id: null,
  });
}

function fillFromPool(member: MemberState, group: string | null, pattern: string | null, dayKey: DayKey, todayISO: string, placed: Set<string>): Exercise | null {
  if (!group) return null;
  const candidates = Object.values(EXERCISE_BY_ID).filter((e) =>
    e.rotation_group === group && (!pattern || e.movement_pattern === pattern) &&
    e.selection_class === "accessory" && !placed.has(e.id) &&
    eligibility(member, e, dayKey, todayISO).ok);
  const ranked = rankCandidates(member, candidates, todayISO);
  return ranked[0] ?? null;
}

function slotOccupant(
  member: MemberState, template: Template, entry: TemplateEntry, dayKey: DayKey, todayISO: string,
  placed: Set<string>, result: RenderResult,
): { exercise: Exercise; reason: string; rotated: boolean } | null {
  const state = member.slot_state[entry.ref];
  const pool = Object.values(EXERCISE_BY_ID).filter((e) =>
    e.rotation_group === entry.rotation_group && e.movement_pattern === entry.movement_pattern &&
    e.selection_class === "accessory");
  if (!state) {
    const pick = fillFromPool(member, entry.rotation_group, entry.movement_pattern, dayKey, todayISO, placed);
    return pick ? { exercise: pick, reason: "in your program", rotated: false } : null;
  }
  const occupant = EXERCISE_BY_ID[state.occupant_id];
  // Unlock-occupied slots never rotate (§15.4) — the choice is the member's.
  const unlockOccupied = member.unlock_choices.some((c) => c.enabled && c.target_entry_ref === entry.ref && c.resolution_status === "resolved_replace");
  // §15.4: rotation is suspended in retest weeks — the retest must
  // measure the same seated work, never a freshly rotated slot.
  // Scoring spec §5.5: picks change only at a re-evaluation — computed at
  // the member's week boundary when their own interval (the §13.16 toggle,
  // config-bounded) has elapsed since the last one; never mid-week, never
  // in week 1. §15.4's protections below still bind the picks.
  const canRotate = template.kind === "flagship" && !unlockOccupied && member.retest_week !== true &&
    reevaluationDue(member) &&
    member.week_index > state.seated_week && exposures(member, occupant.id) >= CONFIG.rotation_min_exposures;
  if (canRotate) {
    const inCooldown = (id: string) => {
      const outWeek = member.rotated_out[id];
      return outWeek !== undefined && member.week_index < outWeek + CONFIG.rotation_cooldown_weeks;
    };
    const candidates = pool.filter((e) => e.id !== occupant.id && !placed.has(e.id) && !inCooldown(e.id) &&
      eligibility(member, e, dayKey, todayISO).ok);
    const ranked = rankCandidates(member, candidates, todayISO);
    if (ranked.length > 0) {
      // The change is announced with its reason (§5.5/§5.6): the outgoing
      // exercise's driver, from its stored components.
      const outgoing = {
        exercise: occupant,
        components: scoreExercise(member, occupant, { todayISO, dose: entry.dose, restSeconds: entry.rest_seconds }),
      };
      const retained = candidates.map((e) => ({
        components: scoreExercise(member, e, { todayISO, dose: entry.dose, restSeconds: entry.rest_seconds }),
      }));
      return { exercise: ranked[0], reason: rotationReason(outgoing, retained, member), rotated: true };
    }
  }
  const elig = eligibility(member, occupant, dayKey, todayISO);
  if (!elig.ok || placed.has(occupant.id)) {
    const pick = fillFromPool(member, entry.rotation_group, entry.movement_pattern, dayKey, todayISO, placed);
    return pick ? { exercise: pick, reason: "filled in from the same group", rotated: false } : null;
  }
  return { exercise: occupant, reason: "in your program", rotated: false };
}

function applyUnlockSwaps(member: MemberState, rendered: RenderedEntry[], todayISO: string, result: RenderResult, dayKey: DayKey) {
  if (!unlockHostEligible(member)) {
    const anyEnabled = member.unlock_choices.some((c) => c.enabled && c.target_day === dayKey);
    if (anyEnabled) result.daily_inactive.push({ exercise_id: "*", reason: "unlocks start at Flagship ownership" });
    return;
  }
  // Choices are per target day (§3.2) — a legs-day choice has no state on push day.
  const choices = member.unlock_choices.filter((c) => c.enabled && c.target_day === dayKey);
  // Replace first, in stored order; then set_adjust (§15.3 step 6).
  const catalogOf = (templateId: string) => TEMPLATES[templateId]?.catalog_ref ?? templateId;
  for (const choice of choices.filter((c) => c.mode === "replace")) {
    const ent = activeEntitlement(member, choice.side_plan_id);
    if (!ent) continue;
    if (suppressedToday(member, choice.exercise_id, todayISO)) {
      result.daily_inactive.push({ exercise_id: choice.exercise_id, reason: "pain_suppressed_today" });
      continue;
    }
    if (choice.resolution_status === "badge_only") {
      const row = rendered.find((e) => e.exercise.id === choice.exercise_id);
      if (row) { row.source = "unlock"; row.source_plan_name = CATALOG[catalogOf(choice.side_plan_id)]?.name ?? choice.side_plan_id; }
      continue;
    }
    if (choice.resolution_status !== "resolved_replace" || !choice.target_entry_ref) continue;
    const seatIdx = rendered.findIndex((e) => e.entry_ref === choice.target_entry_ref);
    if (seatIdx < 0) continue;
    if (rendered.some((e) => e.exercise.id === choice.exercise_id)) {
      result.daily_inactive.push({ exercise_id: choice.exercise_id, reason: "duplicate_exercise_today" });
      continue;
    }
    const seat = rendered[seatIdx];
    const unlockExercise = EXERCISE_BY_ID[choice.exercise_id];
    const spec = CATALOG[catalogOf(choice.side_plan_id)]?.flagship_unlock?.exercises.find((x) => x.exercise_id === choice.exercise_id);
    if (!spec) continue;
    const rest = renderedRest(member, unlockExercise, seat.rest_seconds, programRestPreference(member, TEMPLATES["flagship-v1"].id));
    const unlockSeconds = entryTimeSeconds(unlockExercise, spec.dose_ref, rest);
    if (!doseFits(unlockSeconds, seat.entry_seconds)) { // render-time revalidation, fail closed
      result.daily_inactive.push({ exercise_id: choice.exercise_id, reason: "dose_fit_failed_today" });
      continue;
    }
    // The swap-occupied seat carries the UNLOCK exercise's own score and
    // components (scoring spec §5.4) — the trim ranks it by its number,
    // neither first as a guest nor last as a favourite.
    const unlockComponents = scoreExercise(member, unlockExercise, { todayISO, dose: spec.dose_ref, restSeconds: rest });
    rendered[seatIdx] = {
      ...seat, exercise: unlockExercise, dose: spec.dose_ref, rest_seconds: rest,
      entry_seconds: unlockSeconds, source: "unlock",
      source_plan_name: CATALOG[catalogOf(choice.side_plan_id)]?.name ?? choice.side_plan_id,
      reason: `from your ${CATALOG[catalogOf(choice.side_plan_id)]?.name ?? "side plan"} — in place of ${seat.exercise.name}`,
      displaced_exercise_id: seat.exercise.id,
      effective_score: unlockComponents.total, score_components: unlockComponents,
    };
  }
  for (const choice of choices.filter((c) => c.mode === "set_adjust")) {
    if (!activeEntitlement(member, choice.side_plan_id)) continue;
    if (choice.resolution_status !== "resolved_set_adjust" || !choice.target_entry_ref) continue;
    const target = rendered.find((e) => e.entry_ref === choice.target_entry_ref);
    if (!target || target.source === "unlock") {
      result.daily_inactive.push({ exercise_id: choice.exercise_id, reason: "target_displaced_today" });
      continue;
    }
    const spec = CATALOG[catalogOf(choice.side_plan_id)]?.flagship_unlock?.exercises.find((x) => x.exercise_id === choice.exercise_id);
    if (!spec) continue;
    const count = Math.min(spec.split_variant_sets, target.dose.sets - 1); // ≥1 original set always remains
    if (count < 1) continue;
    target.variant_sets = { position: spec.split_position, count, dose_per_set: spec.variant_dose_per_set ?? {} };
    target.source_plan_name = CATALOG[catalogOf(choice.side_plan_id)]?.name ?? choice.side_plan_id;
  }
}

export function renderDay(member: MemberState, template: Template, dayKey: DayKey, todayISO: string): RenderResult {
  return renderDayInternal(member, template, dayKey, todayISO, true);
}

// ——— §6.2 logging semantics ———

export interface SetInput {
  mode: Exercise["weight_mode"];
  typedWeight: string; // "" = untouched
  typedAmount: string; // "" = untouched
  amountAcceptedFromGray: boolean; // the member tapped the grayed value (rule 2b)
  grayWeight: number | null;
  grayAmount: number | null;
}

export interface ResolvedSet { ok: boolean; weight: number | null; amount: number | null }

/** Done is inactive until the amount holds a real value (rule 4). Weight resolves:
 *  typed wins (incl. typed 0) → Done confirms the grayed weight (rule 2c, DECIDED)
 *  → blank = 0/bodyweight, stored null. Grayed amounts are NEVER confirmed by Done. */
export function resolveSetDone(input: SetInput): ResolvedSet {
  let amount: number | null = null;
  if (input.typedAmount.trim() !== "") amount = Number(input.typedAmount);
  else if (input.amountAcceptedFromGray && input.grayAmount !== null) amount = input.grayAmount;
  if (amount === null || Number.isNaN(amount)) return { ok: false, weight: null, amount: null };
  let weight: number | null = null;
  if (input.mode === "weighted") {
    if (input.typedWeight.trim() !== "") weight = Number(input.typedWeight);
    else if (input.grayWeight !== null) weight = input.grayWeight;
    else weight = null; // blank = 0 / bodyweight, stored null (Gavin's rule)
  }
  return { ok: true, weight, amount };
}

/** Grayed last-time values for one exercise (§6.2: per set, with days ago). */
export function lastPerformance(member: MemberState, exerciseId: string, todayISO: string): { sets: SetLog[]; daysAgo: number } | null {
  const past = member.sessions
    .filter((s) => s.date < todayISO && s.sets.some((x) => x.exercise_id === exerciseId))
    .sort((a, b) => b.date.localeCompare(a.date));
  if (past.length === 0) return null;
  const daysAgo = Math.round((new Date(todayISO).getTime() - new Date(past[0].date).getTime()) / 86400000);
  return { sets: past[0].sets.filter((x) => x.exercise_id === exerciseId), daysAgo };
}

// ——— §6.1 / §9 gap 16: "Can't do this one today" ———

/** One tap swaps to the exercise's easier variant, or its no-equipment
 *  fallback where that is the one that passes — the target must pass the
 *  §15.3 step-2 filter on its own merits, exactly like a render candidate.
 *  If neither passes, no swap is offered (the card says so instead). */
export function cantDoTodaySwap(
  member: MemberState, exercise: Exercise, dayKey: DayKey, dateISO: string,
): { ok: true; exercise: Exercise } | { ok: false } {
  for (const id of [exercise.easier_variant_id, exercise.no_equipment_fallback_id]) {
    if (!id || id === exercise.id) continue;
    const target = EXERCISE_BY_ID[id];
    if (!target) continue;
    const elig = eligibility(member, target, dayKey, dateISO);
    if (elig.ok && elig.resolved.id !== exercise.id) return { ok: true, exercise: elig.resolved };
  }
  return { ok: false };
}

// ——— §6.4 completion classification ———

/** The finish screen's numbers, from the member's ACTUAL set states — never
 *  from the prescription. A set neither done nor explicitly skipped when
 *  Finish is tapped is converted to skipped by the Finish action itself
 *  (§6.4), so `skipped` here counts explicit skips + untouched sets, and the
 *  summary says so. */
export function summarizeSession(
  entries: { entry_ref: string; exercise_id: string; sets: Pick<SessionSetState, "done" | "skipped">[] }[],
): {
  prescribed: number; logged: number; skipped: number;
  perEntry: { entry_ref: string; exercise_id: string; prescribed: number; done: number; skipped: number }[];
} {
  let prescribed = 0, logged = 0, skipped = 0;
  const perEntry = entries.map((e) => {
    const done = e.sets.filter((s) => s.done).length;
    const skippedCount = e.sets.length - done;
    prescribed += e.sets.length; logged += done; skipped += skippedCount;
    return { entry_ref: e.entry_ref, exercise_id: e.exercise_id, prescribed: e.sets.length, done, skipped: skippedCount };
  });
  return { prescribed, logged, skipped, perEntry };
}

export function classifySession(prescribedSets: number, loggedSets: number, boundaryStop: boolean): "complete" | "partial" | "abandoned" {
  if (loggedSets === 0) return "abandoned";
  if (loggedSets >= prescribedSets) return "complete";
  return "partial";
}

/** A boundary-stopped session counts as satisfied unless nothing was ever logged (§6.4). */
export function sessionSatisfied(state: "complete" | "partial" | "abandoned", boundaryStop: boolean): boolean {
  if (state === "complete") return true;
  return boundaryStop && state === "partial";
}

// ——— Retest verdict (§3.1 framework rule) ———

/** Any one variable improves = progress; the guarantee pays only when nothing improves. */
export function retestVerdict(
  variables: { direction: "higher_better" | "lower_better" | "guarded_lower"; floor: number | null }[],
  baseline: number[], retest: number[],
): { anyImprovement: boolean; guaranteePays: boolean } {
  let any = false;
  variables.forEach((v, i) => {
    const b = baseline[i], r = retest[i];
    if (v.direction === "higher_better" && r > b) any = true;
    if (v.direction === "lower_better" && r < b) any = true;
    if (v.direction === "guarded_lower" && v.floor !== null) {
      const counted = Math.max(r, v.floor); // improvement counts only down to the floor
      if (counted < b) any = true;
    }
  });
  return { anyImprovement: any, guaranteePays: !any };
}
