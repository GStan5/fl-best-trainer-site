// The shelf engines (§5.1.4–§5.7): availability derivation, the
// test/retest engine, counted weeks and the finish rule, the pause, the
// claim flow, promo eligibility, grant redemption, and the plan-update
// hook. Every rule reads catalog rows and Profile config; no plan is
// named here, and no machinery value is hardcoded here.

import { SHELF_CONFIG, type ShelfConfig } from "./config";
import type { OwnershipSource, ShelfPayments } from "./payments";
import type { ShelfStore } from "./store";
import type {
  ComparisonEntry, PlanInstance, PlanUpdateEvent, ShelfCatalog, ShelfEvent,
  ShelfPlanRow, ShelfState, TestVariableDef,
} from "./types";

// ——— Date helpers (ISO dates; all shelf clocks run on calendar days) ———

const DAY_MS = 86400000;
export const ms = (iso: string): number => new Date(`${iso}T00:00:00Z`).getTime();
export const isoDate = (t: number): string => new Date(t).toISOString().slice(0, 10);
export const addDays = (iso: string, days: number): string => isoDate(ms(iso) + days * DAY_MS);
export const addMonths = (iso: string, months: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (from: string, to: string): number => Math.round((ms(to) - ms(from)) / DAY_MS);

// ——— §5.1.4: availability is derived once, read everywhere ———

export function shelfState(row: ShelfPlanRow): ShelfState {
  if (row.applicability === "blocked-by-rule") return "blocked";
  if (row.open_items.some((i) => i.blocks_sale)) return "parked";
  return "available";
}

/** Selling additionally requires maturity at/above the Profile threshold
 *  (§5.1.4) — the only step maturity gates. */
export function canSell(row: ShelfPlanRow, config: ShelfConfig = SHELF_CONFIG): boolean {
  if (shelfState(row) !== "available") return false;
  return config.maturity_order.indexOf(row.maturity) >= config.maturity_order.indexOf(config.sellable_maturity);
}

// The five surfaces bound by the derivation (§5.1.4). Each is a thin read
// of shelfState — one data state, five readers, zero exceptions.

export function shelfListing(catalog: ShelfCatalog): ShelfPlanRow[] {
  return catalog.rows.filter((r) => shelfState(r) === "available");
}

export function onboardingMatch(catalog: ShelfCatalog, problemTaxonomyId: string): ShelfPlanRow[] {
  return catalog.rows.filter(
    (r) => shelfState(r) === "available" && r.problem_taxonomy_ids.includes(problemTaxonomyId),
  );
}

export function quizResults(catalog: ShelfCatalog, problemTaxonomyId: string): ShelfPlanRow[] {
  return onboardingMatch(catalog, problemTaxonomyId);
}

export function redemptionChoices(catalog: ShelfCatalog, ownedPlanIds: string[]): ShelfPlanRow[] {
  return catalog.rows.filter((r) => shelfState(r) === "available" && !ownedPlanIds.includes(r.id));
}

/** §5.3.4: choosing a parked or blocked plan leaves the entitlement
 *  banked — no error, no drop, no forced substitute. A referral grant
 *  never offers an owned plan. */
export function chooseForGrant(
  catalog: ShelfCatalog, planId: string, ownedPlanIds: string[],
): { result: "redeemable" | "banked" | "not_offered" } {
  const row = catalog.byId.get(planId);
  if (!row) return { result: "banked" };
  if (ownedPlanIds.includes(planId)) return { result: "not_offered" };
  return shelfState(row) === "available" ? { result: "redeemable" } : { result: "banked" };
}

// ——— Instances (§5.2.2, §5.7) ———

export class ShelfRefusal extends Error {}

function getInstance(store: ShelfStore, instanceId: string): { data: ReturnType<ShelfStore["load"]>; inst: PlanInstance } {
  const data = store.load();
  const inst = data.instances.find((i) => i.instance_id === instanceId);
  if (!inst) throw new ShelfRefusal(`unknown instance ${instanceId}`);
  return { data, inst };
}

function rowOf(catalog: ShelfCatalog, inst: PlanInstance): ShelfPlanRow {
  const row = catalog.byId.get(inst.plan_id);
  if (!row) throw new ShelfRefusal(`instance ${inst.instance_id}: plan ${inst.plan_id} is not in the catalog`);
  return row;
}

/** Create the member's plan instance from a purchase/grant record. A
 *  blocked row refuses instantiation outright (§5.7: no baseline, no
 *  clock, no awards promised — the refusal reads the state; no code path
 *  names the plan). A parked row may be owned (its record must be able
 *  to show owned-but-not-startable, criterion 9) but cannot start. */
export function createInstance(
  store: ShelfStore, catalog: ShelfCatalog,
  input: { person_id: string; account_id: string; plan_id: string; source_purchase_ref: string; price_paid: number; purchased_at: string },
): PlanInstance {
  const row = catalog.byId.get(input.plan_id);
  if (!row) throw new ShelfRefusal(`plan ${input.plan_id} is not in the catalog`);
  if (shelfState(row) === "blocked") {
    throw new ShelfRefusal(`plan ${input.plan_id} is blocked — no instance can be created for it`);
  }
  const data = store.load();
  const inst: PlanInstance = {
    instance_id: store.nextId("instance"),
    business_id: store.business_id,
    person_id: input.person_id,
    account_id: input.account_id,
    plan_id: input.plan_id,
    row_version: row.content_version,
    source_purchase_ref: input.source_purchase_ref,
    price_paid: input.price_paid,
    purchased_at: input.purchased_at,
    state: "owned_not_started",
    frequency_per_week: null,
    day1: null,
    test: {
      state: "setup_pending", baseline_date: null, locked_conditions: {},
      baseline_values: null, retest_values: null, retest_date: null,
      comparison: null, comparison_state: null, verdict: null, rule_citation: null,
      postponements: [], extension_used: false, last_baseline_attempt_date: null,
      effective_caps: {},
    },
    pause: null,
    finish_date: null,
    finish_fired: false,
    claim: null,
    alternation_next_index: 0,
    created_at: input.purchased_at,
  };
  data.instances.push(inst);
  store.save(data);
  return inst;
}

// ——— The test engine (§5.2) ———

const quantize = (v: number, resolution: number): number =>
  Number((Math.round(v / resolution) * resolution).toFixed(6));

function atLeastBaseline(def: TestVariableDef, baseline: number, value: number): boolean {
  const b = quantize(baseline, def.resolution);
  const v = quantize(value, def.resolution);
  return def.direction === "higher_better" ? v >= b : v <= b;
}

function rawImproved(def: TestVariableDef, baseline: number, retest: number): boolean {
  const b = quantize(baseline, def.resolution);
  const r = quantize(retest, def.resolution);
  const delta = def.direction === "higher_better" ? r - b : b - r;
  if (delta <= 0) return false; // equal is not improvement (DECIDED 2026-11-30)
  if (def.minimum_delta !== null && delta < def.minimum_delta) return false;
  return true;
}

/** The verdict (§5.2.4): any one guarantee-carrying variable improved,
 *  with per-variable predicates evaluated as data. Tracking-only numbers
 *  are not variables in the row's test definition, so they can never
 *  enter here. The verdict names the rule it ran under. */
export function computeVerdict(
  row: ShelfPlanRow,
  baseline: Record<string, number>,
  retest: Record<string, number>,
  config: ShelfConfig = SHELF_CONFIG,
): { comparison: ComparisonEntry[]; any_improvement: boolean } {
  const carrying = row.test.variables.filter((v) => v.guarantee_carrying);
  const comparison: ComparisonEntry[] = carrying.map((def) => {
    const b = baseline[def.variable_id];
    const r = retest[def.variable_id];
    let improved = rawImproved(def, b, r);
    let note: string | null = null;
    const cond = def.improvement_condition;
    if (improved && cond?.kind === "partner_no_worse") {
      const partnerDef = row.test.variables.find((v) => v.variable_id === cond.partner);
      const partnerOk = partnerDef ? atLeastBaseline(partnerDef, baseline[cond.partner], retest[cond.partner]) : false;
      if (!partnerOk) {
        improved = false;
        note = `raw improvement does not count: ${cond.partner} is worse than baseline (improvement_condition, data)`;
      }
    }
    if (improved && cond?.kind === "all_others_at_least_baseline") {
      const othersOk = carrying
        .filter((o) => o.variable_id !== def.variable_id)
        .every((o) => atLeastBaseline(o, baseline[o.variable_id], retest[o.variable_id]));
      if (!othersOk) {
        improved = false;
        note = "raw improvement does not count: a stage variable is below baseline (composite_rule, data)";
      }
    }
    return { variable_id: def.variable_id, baseline: b, retest: r, direction: def.direction, improved, note };
  });
  return { comparison, any_improvement: comparison.some((c) => c.improved) };
}

export type BaselineOutcome =
  | { status: "baselined"; day1: string }
  | { status: "rebaseline_required"; reason: string }
  | { status: "ceiling_baseline"; day1: string }
  | { status: "not_right_plan" }
  | { status: "postponed" };

/** Record a baseline attempt (§5.2.1/§5.2.5). Outcomes are states, never
 *  zeros: a symptom day postpones; an all-at-cap baseline under the
 *  rebaseline shape is invalid and re-baselines the NEXT day; an
 *  all-at-ceiling baseline under the no-room shape is the ceiling-
 *  baseline state; a floor failure is not-right-plan. */
export function recordBaseline(
  store: ShelfStore, catalog: ShelfCatalog, instanceId: string,
  input: {
    date: string;
    values?: Record<string, number>;
    locked_conditions?: Record<string, string | number>;
    frequency_per_week: number;
    symptom_day?: boolean;
    floor_failed?: boolean;
  },
): BaselineOutcome {
  const { data, inst } = getInstance(store, instanceId);
  const row = rowOf(catalog, inst);
  if (shelfState(row) === "blocked") throw new ShelfRefusal("blocked plan: no baseline can be recorded");
  if (inst.test.state !== "setup_pending" && inst.test.state !== "rebaseline_required") {
    throw new ShelfRefusal(`instance ${instanceId}: baseline already recorded (state ${inst.test.state})`);
  }
  if (input.symptom_day) {
    inst.test.postponements.push({ date: input.date, kind: "symptom" });
    store.save(data);
    return { status: "postponed" };
  }
  if (inst.test.state === "rebaseline_required" && inst.test.last_baseline_attempt_date
    && daysBetween(inst.test.last_baseline_attempt_date, input.date) < 1) {
    throw new ShelfRefusal("ceiling re-baseline happens the next day, before training — not the same day");
  }
  if (input.floor_failed) {
    // §5.2.5: no baseline, no clock, no training, no awards, no
    // guarantee — and NO purchase consequence from the shelf (§11 TO-3).
    inst.state = "not_right_plan";
    inst.test.state = "not_right_plan";
    store.save(data);
    return { status: "not_right_plan" };
  }
  if (!input.values) throw new ShelfRefusal("a baseline needs values, a symptom day, or a floor failure");
  const values = input.values;
  for (const def of row.test.variables) {
    if (typeof values[def.variable_id] !== "number") {
      throw new ShelfRefusal(`baseline is missing variable ${def.variable_id}`);
    }
  }
  inst.test.last_baseline_attempt_date = input.date;
  const capped = row.test.variables.filter((v) => v.cap !== null);
  const allAtCap = capped.length > 0 && capped.every((v) => quantize(values[v.variable_id], v.resolution) >= (v.cap ?? Infinity));
  if (allAtCap && row.test.ceiling_handling === "rebaseline") {
    inst.test.state = "rebaseline_required";
    store.save(data);
    return { status: "rebaseline_required", reason: "all variables at cap — the load/cap is too light to measure improvement" };
  }
  // The valid baseline: pin the row version (§5.1.3), lock the frequency
  // (§4.1), start the clock.
  inst.row_version = row.content_version;
  inst.frequency_per_week = input.frequency_per_week;
  inst.day1 = input.date;
  inst.test.baseline_date = input.date;
  inst.test.baseline_values = { ...values };
  inst.test.locked_conditions = { ...(input.locked_conditions ?? {}) };
  // After a ceiling re-baseline, the raised cap is the cap recorded for
  // that member's retest (criterion 6); otherwise the protocol cap.
  const wasRebaseline = inst.test.state === "rebaseline_required";
  inst.test.effective_caps = Object.fromEntries(row.test.variables.map((v) => [
    v.variable_id,
    wasRebaseline && v.ceiling_cap !== null ? v.ceiling_cap : v.cap,
  ]));
  inst.state = "training";
  const thresholds = row.test.ceiling_thresholds;
  const allAtCeiling = row.test.ceiling_handling === "no_room_state" && row.test.variables.every((v) => {
    const t = thresholds?.[v.variable_id] ?? v.cap;
    return t !== null && t !== undefined && quantize(values[v.variable_id], v.resolution) >= t;
  });
  if (allAtCeiling) {
    inst.test.state = "ceiling_baseline";
    store.save(data);
    return { status: "ceiling_baseline", day1: input.date };
  }
  inst.test.state = "baselined";
  store.save(data);
  return { status: "baselined", day1: input.date };
}

/** The test-exempt start (§5.2.5): a member the plan's safety line
 *  excludes from the test starts without one. The record stores the
 *  state and NO condition detail — this function takes no reason, by
 *  design; there is nothing to write down. The clock starts at the
 *  first fully logged session (see logSession). */
export function startTestExempt(
  store: ShelfStore, catalog: ShelfCatalog, instanceId: string,
  input: { frequency_per_week: number },
): void {
  const { data, inst } = getInstance(store, instanceId);
  const row = rowOf(catalog, inst);
  if (!row.test.test_exempt_start && !row.test_exempt_start) {
    throw new ShelfRefusal(`plan ${row.id} offers no test-exempt start`);
  }
  inst.row_version = row.content_version;
  inst.frequency_per_week = input.frequency_per_week;
  inst.test.state = "exempt";
  inst.state = "training";
  store.save(data);
}

// ——— Sessions, counted weeks, the finish rule (§5.6.1/§5.6.2) ———

export interface Progress {
  counted_weeks: number;
  weeks_left: number;
  finish_date: string | null;
  deadline: string | null;
  expired: boolean;
}

export function finishDeadline(inst: PlanInstance, row: ShelfPlanRow, config: ShelfConfig = SHELF_CONFIG): string | null {
  if (!inst.day1) return null;
  const base = addDays(inst.day1, row.finish_rule.max_calendar_weeks * 7);
  const withPause = inst.pause ? addDays(base, inst.pause.days) : base;
  const absolute = addDays(inst.day1, config.absolute_max_weeks * 7);
  return ms(withPause) <= ms(absolute) ? withPause : absolute;
}

function sessionCounts(inst: PlanInstance, row: ShelfPlanRow, s: { date: string; via: string; fully_logged: boolean }): boolean {
  if (!s.fully_logged) return false;
  if (!inst.day1) return false;
  if (inst.test.state === "exempt") {
    // Day 1 IS the first session for an exempt start (§5.2.5).
    if (ms(s.date) < ms(inst.day1)) return false;
  } else if (ms(s.date) <= ms(inst.day1)) {
    return false; // the baseline is not a session (§5.6.1)
  }
  if (inst.pause && ms(s.date) >= ms(inst.pause.start) && ms(s.date) <= ms(inst.pause.end)) return false;
  if (s.via === "toggled" && row.toggle_session_counting !== "counts") return false; // fail closed on "never"/"unconfirmed"
  return true;
}

export function computeProgress(
  inst: PlanInstance, row: ShelfPlanRow,
  sessions: { date: string; via: string; fully_logged: boolean }[],
  config: ShelfConfig = SHELF_CONFIG,
  today: string = isoDate(Date.now()),
): Progress {
  const required = row.finish_rule.counted_weeks;
  if (!inst.day1 || !inst.frequency_per_week) {
    return { counted_weeks: 0, weeks_left: required, finish_date: null, deadline: null, expired: false };
  }
  const deadline = finishDeadline(inst, row, config)!;
  const countedSessions = sessions.filter((s) => sessionCounts(inst, row, s));
  let counted = 0;
  let finishDate: string | null = null;
  for (let block = 0; block < required + row.finish_rule.max_calendar_weeks; block++) {
    const blockStart = addDays(inst.day1, block * 7);
    if (ms(blockStart) >= ms(deadline)) break;
    const blockEnd = addDays(blockStart, 6);
    const days = new Set(
      countedSessions.filter((s) => ms(s.date) >= ms(blockStart) && ms(s.date) <= ms(blockEnd)).map((s) => s.date),
    );
    if (days.size >= inst.frequency_per_week) {
      counted += 1;
      if (counted === required) { finishDate = blockEnd; break; }
    }
  }
  const finishValid = finishDate !== null && ms(finishDate) <= ms(deadline);
  return {
    counted_weeks: counted,
    weeks_left: Math.max(0, required - counted),
    finish_date: finishValid ? finishDate : null,
    deadline,
    expired: finishDate === null && ms(today) > ms(deadline),
  };
}

/** The account's one line (§5.6.1): "counted weeks: X of 8, weeks left:
 *  Y" — derived from the same records the finish rule reads. */
export function countedWeeksLine(
  store: ShelfStore, catalog: ShelfCatalog, instanceId: string,
): string {
  const { inst } = getInstance(store, instanceId);
  const row = rowOf(catalog, inst);
  const data = store.load();
  const progress = computeProgress(inst, row, data.sessions.filter((s) => s.instance_id === instanceId));
  return `counted weeks: ${progress.counted_weeks} of ${row.finish_rule.counted_weeks}, weeks left: ${progress.weeks_left}`;
}

/** Log a session (§5.5.2/§5.6.1). A session counts only when fully
 *  logged — the fields that make a log full are the row's log_fields[]
 *  (or the Core default set). Alternation advances one variant per
 *  counted session, in the order sessions happen, wherever they happen
 *  (subject to the row's toggle_session_counting); an interrupted
 *  pattern logs its actual focus, still counts, and resumes with the
 *  other variant next time. */
export function logSession(
  store: ShelfStore, catalog: ShelfCatalog, instanceId: string,
  input: { date: string; via: "standalone" | "toggled"; fields_present: string[]; focus?: string },
): { counted: boolean; variant_id: string | null } {
  const { data, inst } = getInstance(store, instanceId);
  const row = rowOf(catalog, inst);
  if (shelfState(row) === "blocked") throw new ShelfRefusal("blocked plan: no sessions can be logged");
  if (inst.state === "not_right_plan") throw new ShelfRefusal("not-right-plan: no training can start");
  const logFields = row.log_fields.length > 0 ? row.log_fields : SHELF_CONFIG.default_log_fields;
  const fullyLogged = logFields.every((f) => input.fields_present.includes(f));
  // Test-exempt start: the clock starts at the first fully logged session.
  if (inst.test.state === "exempt" && inst.day1 === null && fullyLogged) {
    inst.day1 = input.date;
  }
  const counted = sessionCounts(inst, row, { date: input.date, via: input.via, fully_logged: fullyLogged });
  let variantId: string | null = null;
  if (counted && row.alternation_template) {
    const variants = row.alternation_template.variants;
    variantId = variants[inst.alternation_next_index % variants.length].variant_id;
    inst.alternation_next_index += 1;
  }
  data.sessions.push({
    instance_id: instanceId, date: input.date, via: input.via,
    fully_logged: fullyLogged, fields_present: [...input.fields_present],
    variant_id: variantId, focus: input.focus ?? null, counted,
  });
  store.save(data);
  return { counted, variant_id: variantId };
}

/** The pause (§5.6.2): once per on-ramp, self-declared, up to the row's
 *  pause_max_weeks; the deadline extends by the pause days and never
 *  past the absolute cap. A second pause is refused by the state
 *  machine. */
export function declarePause(
  store: ShelfStore, catalog: ShelfCatalog, instanceId: string,
  input: { start: string; end: string },
): void {
  const { data, inst } = getInstance(store, instanceId);
  const row = rowOf(catalog, inst);
  if (inst.pause) throw new ShelfRefusal("a second pause is refused — one pause per on-ramp (§5.6.2)");
  const days = daysBetween(input.start, input.end) + 1;
  if (days > row.finish_rule.pause_max_weeks * 7) {
    throw new ShelfRefusal(`pause of ${days} days exceeds the row's ${row.finish_rule.pause_max_weeks}-week maximum`);
  }
  if (days < 1) throw new ShelfRefusal("a pause needs a start and an end date");
  inst.pause = { start: input.start, end: input.end, days };
  store.save(data);
}

// ——— Finish (§5.6.1/§5.6.3) and the §5.3 events ———

function emit(
  data: ReturnType<ShelfStore["load"]>, store: ShelfStore,
  type: ShelfEvent["type"], inst: PlanInstance, at: string, evidence: Record<string, unknown>,
): ShelfEvent {
  const event: ShelfEvent = {
    event_id: store.nextId("event"),
    type,
    business_id: store.business_id,
    person_id: inst.person_id,
    account_id: inst.account_id,
    plan_id: inst.plan_id,
    instance_id: inst.instance_id,
    source_purchase_ref: inst.source_purchase_ref,
    amount_basis: inst.price_paid,
    at,
    evidence,
  };
  data.events.push(event);
  return event;
}

export interface FinishOutcome {
  finished: boolean;
  award_earned: boolean;
  completion: { issued: boolean; suppressed_reason: string | null };
  promo: { eligible: boolean; issued: boolean; suppressed_reason: string | null };
}

/** Recompute progress; on the finish, fire §5.6.3 exactly once: the
 *  Written Fix award (once per plan per member, EVER), the completion
 *  credit hook (§5.3.2), and the promo test (§5.6.4). Window expiry ends
 *  finish/award/guarantee eligibility and nothing else (§5.6.3). */
export function advanceInstance(
  store: ShelfStore, catalog: ShelfCatalog, instanceId: string,
  payments: ShelfPayments,
  ctx: { premium_at_finish: boolean; today: string },
  config: ShelfConfig = SHELF_CONFIG,
): FinishOutcome & { progress: Progress } {
  const { data, inst } = getInstance(store, instanceId);
  const row = rowOf(catalog, inst);
  const sessions = data.sessions.filter((s) => s.instance_id === instanceId);
  const progress = computeProgress(inst, row, sessions, config, ctx.today);
  const none: FinishOutcome = {
    finished: false, award_earned: false,
    completion: { issued: false, suppressed_reason: null },
    promo: { eligible: false, issued: false, suppressed_reason: null },
  };
  if (inst.finish_fired) return { ...none, finished: inst.state === "finished", progress };
  if (!progress.finish_date) {
    if (progress.expired && inst.state === "training") inst.state = "window_expired";
    store.save(data);
    return { ...none, progress };
  }
  inst.state = "finished";
  inst.finish_date = progress.finish_date;
  inst.finish_fired = true;
  if (inst.test.state === "baselined") inst.test.state = "retest_due";
  if (inst.test.state === "ceiling_baseline") {
    // The state moves on to retest_due; the cannot-run comparison is a
    // property of the baseline, so it is recorded now and read at retest.
    inst.test.state = "retest_due";
    inst.test.comparison_state = "cannot_run";
  }
  const event = emit(data, store, "plan_finished", inst, progress.finish_date, {
    counted_weeks: progress.counted_weeks, finish_date: progress.finish_date,
  });
  // The Written Fix: once per plan per member, ever (§5.6.3).
  let awardEarned = false;
  if (!data.awards.some((a) => a.person_id === inst.person_id && a.plan_id === inst.plan_id)) {
    data.awards.push({
      person_id: inst.person_id, plan_id: inst.plan_id,
      awarded_at: progress.finish_date,
      expires_at: addMonths(progress.finish_date, config.written_fix_expiry_months),
      state: "earned",
    });
    awardEarned = true;
  }
  const completionOutcome = payments.completionCredit(event, { premium_at_finish: ctx.premium_at_finish });
  // The completion promo (§5.6.4): purchase inside an open window AND
  // finish within the promo months of the purchase — config only.
  const inWindow = config.promo_windows.some((w) => inst.purchased_at >= w.opens && inst.purchased_at <= w.closes);
  const withinMonths = ms(progress.finish_date) <= ms(addMonths(inst.purchased_at, config.promo_completion_months));
  const promoEligible = inWindow && withinMonths;
  let promoOutcome = { eligible: promoEligible, issued: false, suppressed_reason: null as string | null };
  if (promoEligible) {
    const promoEvent = emit(data, store, "promo_completed", inst, progress.finish_date, {
      purchased_at: inst.purchased_at, finish_date: progress.finish_date,
    });
    const outcome = payments.promoCredit(promoEvent);
    promoOutcome = { eligible: true, issued: outcome.issued, suppressed_reason: outcome.suppressed_reason };
  }
  store.save(data);
  return {
    finished: true, award_earned: awardEarned,
    completion: { issued: completionOutcome.issued, suppressed_reason: completionOutcome.suppressed_reason },
    promo: promoOutcome, progress,
  };
}

// ——— Retest (§5.2.2/§5.2.3/§5.6.1) ———

export type RetestOutcome =
  | { status: "recorded"; verdict: "progress" | "no_improvement" | "cannot_run" }
  | { status: "postponed" }
  | { status: "void_recorded" }
  | { status: "refused"; reason: string };

/** Record a retest attempt. Gates, all from the row + config: at least
 *  48 hours after the last counted session; inside the retest deadline
 *  (plus the single symptom extension); identical locked conditions or
 *  the attempt is NOT the guarantee retest; a void earns a later-day
 *  redo and a same-day redo is refused; a symptom day postpones and is
 *  never a zero. */
export function recordRetest(
  store: ShelfStore, catalog: ShelfCatalog, instanceId: string,
  input: {
    at: string; // ISO datetime of the retest
    values?: Record<string, number>;
    conditions_match?: boolean;
    last_counted_session_at?: string; // ISO datetime
    symptom_day?: boolean;
    void?: boolean;
  },
  config: ShelfConfig = SHELF_CONFIG,
): RetestOutcome {
  const { data, inst } = getInstance(store, instanceId);
  const row = rowOf(catalog, inst);
  const date = input.at.slice(0, 10);
  // A window-expired instance may still retest for the member's own
  // tracking (§5.6.3): the comparison records, and no claim can open.
  if (inst.state === "window_expired" && inst.test.baseline_values && input.values && !input.symptom_day && !input.void) {
    const { comparison, any_improvement } = computeVerdict(row, inst.test.baseline_values, input.values, config);
    inst.test.retest_values = { ...input.values };
    inst.test.retest_date = date;
    inst.test.comparison = comparison;
    inst.test.comparison_state = "ran";
    inst.test.verdict = any_improvement ? "progress" : "no_improvement";
    inst.test.rule_citation = config.comparison_rule;
    inst.test.state = "verdict_recorded";
    store.save(data);
    return { status: "recorded", verdict: inst.test.verdict };
  }
  if (!inst.finish_date) return { status: "refused", reason: "no finish yet — the retest window has not opened" };
  const deadlineBase = addDays(inst.finish_date, row.finish_rule.retest_deadline_days);
  const deadline = inst.test.extension_used ? addDays(deadlineBase, config.retest_extension_days) : deadlineBase;
  if (input.symptom_day) {
    inst.test.postponements.push({ date, kind: "symptom" });
    if (ms(date) > ms(deadlineBase) && !inst.test.extension_used) inst.test.extension_used = true;
    store.save(data);
    return { status: "postponed" };
  }
  if (input.void) {
    inst.test.postponements.push({ date, kind: "void" });
    store.save(data);
    return { status: "void_recorded" };
  }
  if (inst.test.postponements.some((p) => p.kind === "void" && p.date === date)) {
    return { status: "refused", reason: "a void earns a later-day redo — no same-day redo (§5.2.1)" };
  }
  if (ms(date) < ms(inst.finish_date)) return { status: "refused", reason: "the retest opens on the finish date" };
  if (input.last_counted_session_at) {
    const hours = (Date.parse(input.at) - Date.parse(input.last_counted_session_at)) / 3600000;
    if (hours < 48) return { status: "refused", reason: "the retest opens at least 48 hours after the last counted session" };
  }
  if (ms(date) > ms(deadline)) return { status: "refused", reason: "the retest deadline has passed" };
  if (input.conditions_match === false) {
    return { status: "refused", reason: "a retest under different conditions is not the guarantee retest (§5.2.3) — retest correctly inside the window" };
  }
  if (!input.values) return { status: "refused", reason: "a retest needs values" };
  // A tracking retest after window expiry records for the member's own
  // tracking and opens no claim (§5.6.3).
  const trackingOnly = inst.state === "window_expired";
  inst.test.retest_values = { ...input.values };
  inst.test.retest_date = date;
  if (inst.test.state === "ceiling_baseline" || inst.test.state === "exempt" || inst.test.comparison_state === "cannot_run") {
    inst.test.comparison_state = "cannot_run";
    inst.test.state = "retested";
    store.save(data);
    return { status: "recorded", verdict: "cannot_run" };
  }
  if (!inst.test.baseline_values) return { status: "refused", reason: "no baseline to compare against" };
  const { comparison, any_improvement } = computeVerdict(row, inst.test.baseline_values, input.values, config);
  inst.test.comparison = comparison;
  inst.test.comparison_state = "ran";
  inst.test.verdict = any_improvement ? "progress" : "no_improvement";
  inst.test.rule_citation = config.comparison_rule;
  inst.test.state = "verdict_recorded";
  if (!any_improvement && !trackingOnly && row.guarantee_state === "active") {
    inst.claim = {
      opens_at: date,
      closes_at: addDays(date, row.finish_rule.claim_window_days),
      claimed_at: null,
    };
    emit(data, store, "guarantee_claimable", inst, date, { verdict: "no_improvement" });
  }
  store.save(data);
  return { status: "recorded", verdict: inst.test.verdict };
}

/** Postpone a retest day for symptoms, with the single extension when
 *  the postponement would pass the deadline (§5.2.2/§4.1). A second
 *  extension is refused. */
export function postponeRetest(
  store: ShelfStore, catalog: ShelfCatalog, instanceId: string, date: string,
): { status: "postponed"; extension_granted: boolean } {
  const { data, inst } = getInstance(store, instanceId);
  const row = rowOf(catalog, inst);
  if (!inst.finish_date) throw new ShelfRefusal("no finish yet — nothing to postpone");
  const deadlineBase = addDays(inst.finish_date, row.finish_rule.retest_deadline_days);
  let granted = false;
  if (ms(date) > ms(deadlineBase)) {
    if (inst.test.extension_used) throw new ShelfRefusal("the single 7-day extension is already used — a second extension is refused");
    inst.test.extension_used = true;
    granted = true;
  }
  inst.test.postponements.push({ date, kind: "symptom" });
  store.save(data);
  return { status: "postponed", extension_granted: granted };
}

// ——— The claim (§5.3.3, §13.11 ADOPTED) ———

/** One tap inside the claim window; the state machine refuses day 31,
 *  not an operator. Claiming changes no ownership state — an owned plan
 *  is owned forever, claim or no claim. The cross-check flag attaches
 *  to the claim event and never blocks it. */
export function claimGuarantee(
  store: ShelfStore, catalog: ShelfCatalog, instanceId: string,
  payments: ShelfPayments,
  input: { date: string; logs_progress: boolean },
): { entry_issued: boolean; suppressed_reason: string | null; cross_check_flag: boolean } {
  const { data, inst } = getInstance(store, instanceId);
  const row = rowOf(catalog, inst);
  if (row.guarantee_state !== "active") throw new ShelfRefusal("this plan's guarantee is parked — no claim can open (§5.2.6)");
  if (!inst.claim) throw new ShelfRefusal("no claim is open on this instance");
  if (inst.claim.claimed_at) throw new ShelfRefusal("this claim was already made — one tap, once");
  if (ms(input.date) > ms(inst.claim.closes_at)) {
    throw new ShelfRefusal("the claim window has closed — refused by the state machine (§5.3.3)");
  }
  inst.claim.claimed_at = input.date;
  const event = emit(data, store, "guarantee_claimed", inst, input.date, {
    cross_check_flag: input.logs_progress, // logs progressed while the retest was flat (§13.11)
    verdict: inst.test.verdict,
  });
  const outcome = payments.guaranteeCredit(event);
  store.save(data);
  return { entry_issued: outcome.issued, suppressed_reason: outcome.suppressed_reason, cross_check_flag: input.logs_progress };
}

// ——— Plan-update emails: the hook (§5.6.5) ———

/** A live content-version bump with update_notice set is the hook. The
 *  audience is computed at send time from ownership records: owners —
 *  buyers and free acquirers alike, lapsed members included — minus
 *  anyone whose entitlement was revoked (the ownership record's own
 *  behaviour, see payments.PurchaseOwnershipSource). Price changes
 *  never trigger it; a blocked plan emits nothing. */
export function publishPlanUpdate(
  store: ShelfStore, catalog: ShelfCatalog, ownership: OwnershipSource,
  input: { plan_id: string; new_content_version: number; update_notice: boolean; price_only?: boolean; at: string },
): { emitted: boolean; reason: string | null; event: PlanUpdateEvent | null } {
  const row = catalog.byId.get(input.plan_id);
  if (!row) return { emitted: false, reason: "unknown plan", event: null };
  if (input.price_only) return { emitted: false, reason: "price changes never trigger the update hook", event: null };
  if (!input.update_notice) return { emitted: false, reason: "no update_notice on this version bump", event: null };
  if (shelfState(row) === "blocked") return { emitted: false, reason: "a blocked plan emits nothing — it has no owners", event: null };
  const data = store.load();
  const event: PlanUpdateEvent = {
    event_id: store.nextId("update"),
    plan_id: input.plan_id,
    content_version: input.new_content_version,
    audience_person_ids: ownership.ownersOf(input.plan_id),
    at: input.at,
  };
  data.update_events.push(event);
  store.save(data);
  return { emitted: true, reason: null, event };
}
