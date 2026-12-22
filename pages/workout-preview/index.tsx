// Workout Plan Skeleton — PREVIEW page (not linked from the live site; the
// online business launches all at once, later). Renders the design's session
// and logging screens from synthetic members — no database, no live data.
// Design: workout-plan-skeleton-design-DRAFT.md §4–§6, §15.
//
// The set state lives in a page-level session model (§6.3): every Done writes
// to it immediately, so logging survives day switches and the safety stop.
// In production the same model is the session_logs/set_logs write (the seam).

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import ProductChrome from "../../components/shared/ProductChrome";
import Head from "next/head";
import {
  bestSet, cantDoTodaySwap, classifySession, lastPerformance, premiumLayersVisible,
  programRestPreference, renderDay, resolveSetDone, resolveUnlock, sessionSatisfied, summarizeSession,
} from "../../lib/workout-skeleton/engine";
import { CONFIG } from "../../lib/workout-skeleton/config";
import {
  EQUIPMENT_PROFILES, applyEquipmentProfile, noEquipmentFallbackNote, profileIdForEquipment,
} from "../../lib/workout-skeleton/equipment-profiles";
import { buildRetestResult, normaliseTestValues, type TestDefinition } from "../../lib/workout-skeleton/retest-flow";
import { CATALOG, FLAGSHIP_TEMPLATE, GRIP_TEMPLATE, BALANCE_TEMPLATE, EXERCISE_BY_ID, TEMPLATES } from "../../lib/workout-skeleton/data";
import { MEMBERS, TODAY } from "../../lib/workout-skeleton/mock";
import type {
  Exercise, MemberState, PainEvent, RenderedEntry, SessionSetState, SetLog,
  UnlockChoice, UnlockExerciseSpec,
} from "../../lib/workout-skeleton/types";

const fmtMin = (s: number) => `about ${Math.max(1, Math.round(s / 60))} minutes`;
const doseTextFor = (ex: Exercise, d: { sets: number; reps_min?: number; reps_max?: number; seconds_min?: number; seconds_max?: number; steps_min?: number; steps_max?: number }) => {
  const amt = ex.weight_mode === "timed" ? `${d.seconds_max ?? d.seconds_min}s`
    : ex.weight_mode === "distance" ? `${d.steps_max ?? d.steps_min} steps`
    : `${d.reps_min}${d.reps_max && d.reps_max !== d.reps_min ? `–${d.reps_max}` : ""}`;
  return `${d.sets} × ${amt}`;
};
const doseText = (e: RenderedEntry) => doseTextFor(e.exercise, e.dose);
const amountLabel = (mode: string) => (mode === "timed" ? "Seconds" : mode === "distance" ? "Steps" : "Reps");
const variantDoseLabel = (ex: Exercise, dose: { reps?: number; seconds?: number; steps?: number }) =>
  ex.weight_mode === "timed" ? `${dose.seconds ?? ""} seconds`
  : ex.weight_mode === "distance" ? `${dose.steps ?? ""} steps`
  : `${dose.reps ?? ""} reps`;

// ——— Plain-words mapping (§15.3 step 8): no engine code reaches the member ———

function omissionWords(reason: string): string {
  if (reason === "not built yet" || reason === "no name yet") return "it isn't ready yet";
  if (reason === "not for this day") return "it belongs to a different day";
  return reason;
}

function inactiveWords(d: { exercise_id: string; reason: string }): string {
  const name = d.exercise_id !== "*" ? (EXERCISE_BY_ID[d.exercise_id]?.name ?? "A swap") : null;
  switch (d.reason) {
    case "pain_suppressed_today":
      return `${name} isn't swapped in today — you flagged pain on it earlier today, so the regular exercise is in its place.`;
    case "dose_fit_failed_today":
      return `${name} doesn't fit its seat today, so the regular exercise is in its place.`;
    case "duplicate_exercise_today":
      return `${name} is already in today's workout, so it shows once, marked as from both.`;
    case "target_displaced_today":
      return "One swap couldn't be added today — the exercise it adjusts was swapped out.";
    case "unlocks start at Flagship ownership":
      return "Swaps start when you own Flagship — they don't run on a trial or membership alone.";
    default:
      return d.reason.replace(/_/g, " ");
  }
}

function inactiveReasonWords(reason: string | null, dayName: string): string {
  switch (reason) {
    case "no_seat_free": return `there's no seat free on ${dayName} day right now`;
    case "no_seat_fit": return `it doesn't fit any seat on ${dayName} day without changing the length of your workout`;
    case "no_target": return `there's no exercise it can adjust on ${dayName} day`;
    case "target_too_few_sets": return `the exercise it would adjust doesn't have enough sets to share one`;
    case "rollover_unresolved": return `it needs a fresh look since your plan updated`;
    default: return "it can't be set up right now";
  }
}

const btn: CSSProperties = {
  minHeight: 48, padding: "10px 14px", borderRadius: 8, border: "1px solid #a8a29e",
  background: "#fff", color: "#1c1917", fontSize: 16, cursor: "pointer",
};
// S-U1 Tier 1 (fix item 1): the workout page's primary action is THE
// Primary button — royal, not the black it was. (Sizes were already
// brought to the 56/48px floors by the Krug fix pass, 341b102.)
const btnPrimary: CSSProperties = { ...btn, minHeight: 56, background: "#4169E1", color: "#fff", border: "1px solid #4169E1", borderRadius: 12, fontFamily: "var(--font-montserrat), Montserrat, sans-serif", fontSize: 18, fontWeight: 600 };

const blankSet = (): SessionSetState => ({
  weight: "", amount: "", accepted: false, done: false, doneWeight: null, doneAmount: null, skipped: false,
});

// ——— The exercise card (controlled: its set state lives in the page model) ———

interface CardProps {
  entry: RenderedEntry;
  exercise: Exercise;
  swappedFrom: string | null;
  sets: SessionSetState[];
  gray: { sets: SetLog[]; daysAgo: number } | null;
  grayHint: boolean;
  premium: boolean;
  disabled: boolean;
  boundaryWording: string;
  cantDo: { ok: true; name: string } | { ok: false } | null;
  noEquipmentNote: string | null;
  variantInfo: { planName: string; variantName: string; doseLabel: string; position: string; count: number } | null;
  onUpdate: (i: number, patch: Partial<SessionSetState>) => void;
  onDone: (i: number) => boolean;
  onUndo: (i: number) => void;
  onSkip: (i: number) => void;
  onFillAll: () => void;
  onCantDo: () => void;
  onUndoSwap: () => void;
  onPain: (kind: PainEvent["kind"]) => void;
}

function ExerciseCard(p: CardProps) {
  const { entry, exercise: ex, sets } = p;
  const gray = p.gray;
  const [restLeft, setRestLeft] = useState<number | null>(null);
  const [restDone, setRestDone] = useState(false);
  const [showHurt, setShowHurt] = useState(false);
  const [showMoreInClass, setShowMoreInClass] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (restLeft === null) return;
    if (restLeft <= 0) { setRestDone(true); setRestLeft(null); return; }
    const t = setTimeout(() => setRestLeft(restLeft - 1), 1000);
    return () => clearTimeout(t);
  }, [restLeft]);

  const grayFor = (i: number) => {
    if (!gray || gray.sets.length === 0) return { w: null as number | null, a: null as number | null };
    const g = gray.sets[Math.min(i, gray.sets.length - 1)];
    return { w: g.weight, a: ex.weight_mode === "timed" ? (g.seconds ?? null) : ex.weight_mode === "distance" ? (g.steps ?? null) : (g.reps ?? null) };
  };

  const allSettled = sets.length > 0 && sets.every((s) => s.done || s.skipped);
  const cols = ex.weight_mode === "weighted" ? "44px minmax(0,1fr) minmax(0,1fr) 84px 60px" : "44px minmax(0,1fr) 84px 60px";

  if (allSettled && !expanded) {
    const doneCount = sets.filter((s) => s.done).length;
    const skippedCount = sets.length - doneCount;
    return (
      <div style={{ border: "1px solid #d6d3d1", borderRadius: 12, padding: "10px 16px", marginBottom: 16, background: "#f5f5f4", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 17 }}>✓ {ex.name}</strong>
        {p.noEquipmentNote && (
          <span style={{ fontSize: 16, fontWeight: 600, color: "#92400e", background: "#fef3c7", border: "1px solid #fcd34d", borderRadius: 999, padding: "2px 10px" }}>{p.noEquipmentNote}</span>
        )}
        <span style={{ fontSize: 16, color: "#44403c" }}>
          {doneCount} of {sets.length} sets logged{skippedCount > 0 ? `, ${skippedCount} skipped` : ""}
        </span>
        <button onClick={() => setExpanded(true)} style={{ ...btn, marginLeft: "auto" }}>Edit</button>
      </div>
    );
  }

  const tapDone = (i: number) => {
    if (p.onDone(i)) { setRestDone(false); setRestLeft(entry.rest_seconds); }
  };

  const inClass = p.premium ? ex.in_class : null;
  const otherFields = inClass && (inClass.explanation || inClass.tips || inClass.focuses);

  return (
    <div style={{ border: "1px solid #d6d3d1", borderRadius: 12, padding: 16, marginBottom: 16, background: "#fff" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
        <strong style={{ fontSize: 20 }}>{ex.name}</strong>
        <span style={{ fontSize: 18 }}>{doseTextFor(ex, entry.dose)}</span>
      </div>
      {p.noEquipmentNote && (
        <div style={{ fontSize: 16, fontWeight: 600, color: "#92400e", background: "#fef3c7", border: "1px solid #fcd34d", borderRadius: 8, padding: "6px 10px", marginTop: 6 }}>{p.noEquipmentNote}</div>
      )}
      {entry.source === "unlock" && (
        <div style={{ fontSize: 16, color: "#7c2d12" }}>From your {entry.source_plan_name} — swapped in, in place of {EXERCISE_BY_ID[entry.displaced_exercise_id ?? ""]?.name ?? "another exercise"}</div>
      )}
      {p.variantInfo && (
        <div style={{ fontSize: 16, color: "#7c2d12" }}>
          From your {p.variantInfo.planName}: the {p.variantInfo.position} set{p.variantInfo.count > 1 ? "s" : ""} of this exercise become{p.variantInfo.count > 1 ? "" : "s"} {p.variantInfo.variantName} — {p.variantInfo.doseLabel}
        </div>
      )}
      {p.swappedFrom && (
        <div style={{ fontSize: 16, color: "#7c2d12" }}>Swapped from {p.swappedFrom} for today — its sets count as {p.swappedFrom}&apos;s sets.</div>
      )}
      <p style={{ margin: "6px 0", color: "#44403c" }}>{ex.simple_explanation}</p>
      <p style={{ margin: "2px 0", fontSize: 16, color: "#78716c" }}>{entry.reason}</p>
      <hr style={{ borderColor: "#e7e5e4" }} />
      <div style={{ display: "grid", gridTemplateColumns: cols, gap: 8, fontWeight: 600, fontSize: 16 }}>
        <span></span>{ex.weight_mode === "weighted" && <span>Weight</span>}<span>{amountLabel(ex.weight_mode)}</span><span>Done</span><span>Skip</span>
      </div>
      {!gray && <div style={{ fontSize: 16, color: "#57534e", marginTop: 6 }}>Aim: {doseTextFor(ex, entry.dose)} — first time on this one, so no last time to copy.</div>}
      {gray && p.grayHint && (
        <div style={{ fontSize: 16, color: "#57534e", marginTop: 6 }}>The gray numbers under each set are last time&apos;s — tap one to use it.</div>
      )}
      {sets.map((s, i) => {
        const g = grayFor(i);
        const canDone = s.amount.trim() !== "" || (s.accepted && g.a !== null);
        return (
          <div key={i} style={{ marginTop: 8 }}>
            <div style={{ display: "grid", gridTemplateColumns: cols, gap: 8, alignItems: "center" }}>
              <span>Set {i + 1}</span>
              {ex.weight_mode === "weighted" && (
                <input inputMode="decimal" value={s.done ? String(s.doneWeight ?? 0) : s.weight} disabled={s.done || s.skipped || p.disabled}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => p.onUpdate(i, { weight: e.target.value })}
                  style={{ padding: 10, fontSize: 17, border: "1px solid #a8a29e", borderRadius: 8, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
              )}
              <input inputMode="numeric" value={s.done ? String(s.doneAmount ?? "") : s.amount} disabled={s.done || s.skipped || p.disabled}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => p.onUpdate(i, { amount: e.target.value, accepted: false })}
                style={{ padding: 10, fontSize: 17, border: "1px solid #a8a29e", borderRadius: 8, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
              {s.done ? (
                <span style={{ minHeight: 56, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 8, background: "#16a34a", color: "#fff", fontSize: 17 }}>✓</span>
              ) : s.skipped ? (
                <span style={{ minHeight: 56, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 8, background: "#e7e5e4", color: "#44403c", fontSize: 16 }}>Skipped</span>
              ) : (
                <button onClick={() => tapDone(i)} disabled={!canDone || p.disabled}
                  style={{ minHeight: 56, padding: "10px 0", fontSize: 17, borderRadius: 8, border: "none", background: canDone && !p.disabled ? "#1c1917" : "#d6d3d1", color: canDone && !p.disabled ? "#fff" : "#44403c", cursor: canDone && !p.disabled ? "pointer" : "default" }}>
                  Done
                </button>
              )}
              {s.done || s.skipped ? (
                <button onClick={() => p.onUndo(i)} disabled={p.disabled} style={{ ...btn, padding: "10px 0" }}>Undo</button>
              ) : (
                <button onClick={() => p.onSkip(i)} disabled={p.disabled} style={{ ...btn, padding: "10px 0" }}>Skip</button>
              )}
            </div>
            {gray && !s.done && !s.skipped && (
              <div style={{ display: "grid", gridTemplateColumns: cols, gap: 8, fontSize: 16, color: "#57534e", alignItems: "center" }}>
                <span></span>
                {ex.weight_mode === "weighted" && (
                  <button onClick={() => p.onUpdate(i, { weight: g.w !== null ? String(g.w) : s.weight })} disabled={p.disabled}
                    style={{ background: "none", border: "none", textAlign: "left", color: "#57534e", textDecoration: "underline dashed", cursor: "pointer", padding: 0, minHeight: 44, fontSize: 16 }}>
                    {g.w ?? 0}
                  </button>
                )}
                <button onClick={() => p.onUpdate(i, { accepted: true, amount: g.a !== null ? String(g.a) : s.amount })} disabled={p.disabled}
                  style={{ background: "none", border: "none", textAlign: "left", color: "#57534e", textDecoration: "underline dashed", cursor: "pointer", padding: 0, minHeight: 44, fontSize: 16 }}>
                  {g.a ?? "—"}
                </button>
                <span style={{ fontSize: 16, gridColumn: "span 2" }}>last time, {gray.daysAgo} days ago</span>
              </div>
            )}
          </div>
        );
      })}
      {allSettled && expanded && (
        <button onClick={() => setExpanded(false)} style={{ ...btn, marginTop: 8 }}>Collapse this exercise</button>
      )}
      <div style={{ marginTop: 12, fontSize: 16, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {restLeft !== null ? (
          <>
            <span>Rest: <strong style={{ fontSize: 34 }}>{restLeft}</strong> sec</span>
            <button onClick={() => setRestLeft(restLeft + CONFIG.rest_timer_increment_seconds)} style={btn}>+{CONFIG.rest_timer_increment_seconds}</button>
            <button onClick={() => { setRestLeft(null); }} style={btn}>Skip rest</button>
          </>
        ) : (
          <span>Rest: {entry.rest_seconds} sec{restDone ? " — rest done, start your next set when you're ready" : " (the timer starts when you tap Done)"}</span>
        )}
      </div>
      {/* The program-wide rest preference lives in ONE place only — the
          Program settings section above the workout (Krug QA §5.5: the
          per-card copy of this control was removed so the two can never
          disagree). */}
      <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
        {gray && <button onClick={p.onFillAll} disabled={p.disabled} style={btn}>Same as last time — fill all sets</button>}
        <button onClick={() => setShowHurt(!showHurt)} disabled={p.disabled}
          style={{ ...btn, border: "1px solid #b91c1c", color: "#b91c1c", fontWeight: 600 }}>This hurt</button>
      </div>
      {showHurt && (
        <div style={{ marginTop: 10, background: "#fef2f2", padding: 12, borderRadius: 8 }}>
          <strong>Sharp pain, or just hard work?</strong>
          {p.boundaryWording && <p style={{ margin: "8px 0" }}>{p.boundaryWording}</p>}
          <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={() => p.onPain("sharp/boundary")} style={{ ...btn, background: "#b91c1c", color: "#fff", border: "1px solid #b91c1c" }}>Sharp pain</button>
            <button onClick={() => { p.onPain("sore/tired"); setShowHurt(false); }} style={btn}>Just hard work</button>
          </div>
        </div>
      )}
      {p.swappedFrom ? (
        <div style={{ marginTop: 10 }}>
          <button onClick={p.onUndoSwap} disabled={p.disabled} style={btn}>Undo the swap — back to {p.swappedFrom}</button>
        </div>
      ) : p.cantDo ? (
        <div style={{ marginTop: 10 }}>
          {p.cantDo.ok ? (
            <>
              <button onClick={p.onCantDo} disabled={p.disabled} style={btn}>Can&apos;t do this one today</button>
              <div style={{ fontSize: 16, color: "#57534e", marginTop: 4 }}>
                Swaps to {p.cantDo.name}. This swap still counts toward your week — just log all its sets as usual.
              </div>
            </>
          ) : (
            <div style={{ fontSize: 16, color: "#57534e" }}>There&apos;s no easier version of this one that&apos;s safe for you today.</div>
          )}
        </div>
      ) : null}
      {inClass && (
        <div style={{ marginTop: 12, borderTop: "1px solid #e7e5e4", paddingTop: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 16 }}>IN CLASS</div>
          {inClass.cues && <p style={{ fontSize: 16, marginTop: 6 }}><strong>Cues:</strong> {inClass.cues}</p>}
          {otherFields && (
            <>
              <button onClick={() => setShowMoreInClass(!showMoreInClass)}
                style={{ background: "none", border: "none", fontWeight: 600, cursor: "pointer", padding: 0, minHeight: 44, fontSize: 16, color: "#1c1917" }}>
                Explanation · Tips · Focuses {showMoreInClass ? "▾" : "▸"}
              </button>
              {showMoreInClass && (
                <div style={{ fontSize: 16 }}>
                  {inClass.explanation && <p><strong>Explanation:</strong> {inClass.explanation}</p>}
                  {inClass.tips && <p><strong>Tips:</strong> {inClass.tips}</p>}
                  {inClass.focuses && <p><strong>Focuses:</strong> {inClass.focuses}</p>}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ——— The finish report (§6.4: what you did / how it compares / what's next) ———

interface ReportData {
  state: "complete" | "partial" | "abandoned";
  boundaryStop: boolean;
  satisfied: boolean; // the engine's own §6.4 verdict (sessionSatisfied) — the report never contradicts it
  skipped: number;
  lines: { name: string; did: string }[];
  comparisons: string[];
  next: string;
}

const bestText = (ex: Exercise, best: [number, number]): string =>
  ex.weight_mode === "weighted" ? `${best[0]} lb × ${best[1]}`
  : ex.weight_mode === "timed" ? `${best[0]} seconds`
  : ex.weight_mode === "distance" ? `${best[0]} steps`
  : `${best[0]} reps`;

// ——— Your test: the Flagship baseline / retest flow (preview seam) ———
// Everything shown comes from the template's test_definition — names, units,
// attempts, caps and timings are read from the data, never written into the
// JSX. Entries live in this section's own state only: nothing is saved,
// stored, sent, or processed. The verdict comes from the lib's retest flow,
// which reads the engine's retestVerdict — the rule is not re-stated here.

// Synthetic demo numbers for the "Fill sample numbers" button (page/mock
// layer only — never in data.ts). One variable improves, two stay the same.
const SAMPLE_BASELINE = [12, 20, 40];
const SAMPLE_RETEST = [15, 20, 40];

function RetestSection({ definition }: { definition: TestDefinition }) {
  const variables = definition.variables;
  const blank = () => variables.map(() => "");
  const [baselineInputs, setBaselineInputs] = useState<string[]>(blank);
  const [retestInputs, setRetestInputs] = useState<string[]>(blank);
  const [baseline, setBaseline] = useState<number[] | null>(null);
  const [baselineClamped, setBaselineClamped] = useState(false);
  const [retest, setRetest] = useState<number[] | null>(null);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [claimTapped, setClaimTapped] = useState(false);

  const filled = (inputs: string[]) => inputs.every((v) => v.trim() !== "" && Number.isFinite(Number(v)));
  const saveEntries = (inputs: string[], which: "baseline" | "retest") => {
    try {
      const n = normaliseTestValues(definition, inputs.map((v) => Number(v)));
      setEntryError(null);
      setClaimTapped(false);
      if (which === "baseline") {
        setBaseline(n.values);
        setBaselineClamped(n.clamped.some(Boolean));
        // The saved (rounded, capped) numbers are what the fields now show.
        setBaselineInputs(n.values.map(String));
      } else {
        setRetest(n.values);
        setRetestInputs(n.values.map(String));
      }
    } catch (e) {
      setEntryError(e instanceof Error ? e.message : "Those numbers don't work — check them and try again.");
    }
  };

  const fillSample = () => {
    if (SAMPLE_BASELINE.length !== variables.length || SAMPLE_RETEST.length !== variables.length) return;
    setEntryError(null); setClaimTapped(false);
    setBaselineInputs(SAMPLE_BASELINE.map(String));
    setRetestInputs(SAMPLE_RETEST.map(String));
    setBaseline(null); setRetest(null); setBaselineClamped(false);
  };

  const result = baseline && retest ? buildRetestResult(definition, baseline, retest) : null;

  const entryRows = (
    inputs: string[], onChange: (i: number, v: string) => void, disabled: boolean,
  ) => variables.map((v, i) => (
    <div key={v.name} style={{ marginTop: 10 }}>
      <label style={{ fontSize: 16, display: "block" }}>
        <strong>{v.name}</strong> ({v.unit}) — {v.attempts}, {v.rounding}
        {v.cap !== null ? `, up to ${v.cap} ${v.unit}` : ""}
        <input inputMode="numeric" value={inputs[i]} disabled={disabled}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => onChange(i, e.target.value)}
          style={{ display: "block", marginTop: 4, padding: 10, fontSize: 17, border: "1px solid #a8a29e", borderRadius: 8, width: "100%", maxWidth: 220, boxSizing: "border-box" }} />
      </label>
    </div>
  ));

  return (
    <div style={{ marginTop: 14, border: "1px solid #e7e5e4", borderRadius: 12, padding: 14, background: "#fff" }}>
      <strong style={{ fontSize: 18 }}>Your test</strong>
      <p style={{ fontSize: 16, margin: "4px 0 0", color: "#44403c" }}>
        Preview only: your numbers stay in this page — nothing is saved or sent.
      </p>
      <button onClick={fillSample} style={{ ...btn, marginTop: 10 }}>Fill sample numbers (synthetic)</button>

      <div style={{ marginTop: 14 }}>
        <strong>Step 1 — your starting numbers</strong>
        <p style={{ fontSize: 16, margin: "4px 0 0" }}>When: {definition.baseline_timing}.</p>
        {entryRows(baselineInputs, (i, v) => setBaselineInputs((prev) => prev.map((x, j) => (j === i ? v : x))), false)}
        <button onClick={() => saveEntries(baselineInputs, "baseline")} disabled={!filled(baselineInputs)}
          style={{ ...(filled(baselineInputs) ? btnPrimary : btn), marginTop: 10 }}>Save my starting numbers</button>
        {baseline && (
          <p style={{ fontSize: 16, color: "#166534", margin: "8px 0 0" }}>
            Starting numbers saved in this preview: {baseline.map((b, i) => `${b} ${variables[i].unit}`).join(" · ")}.
            {baselineClamped ? " One number was over its limit, so it was set to the limit." : ""}
          </p>
        )}
      </div>

      <div style={{ marginTop: 16 }}>
        <strong>Step 2 — your retest</strong>
        <p style={{ fontSize: 16, margin: "4px 0 0" }}>When: {definition.retest_timing}.</p>
        {!baseline ? (
          <p style={{ fontSize: 16, color: "#57534e", margin: "8px 0 0" }}>
            Save your starting numbers first — the retest only means something measured against them.
          </p>
        ) : (
          <>
            {entryRows(retestInputs, (i, v) => setRetestInputs((prev) => prev.map((x, j) => (j === i ? v : x))), false)}
            <button onClick={() => saveEntries(retestInputs, "retest")} disabled={!filled(retestInputs)}
              style={{ ...(filled(retestInputs) ? btnPrimary : btn), marginTop: 10 }}>Save my retest numbers</button>
          </>
        )}
      </div>

      {entryError && <p style={{ fontSize: 16, color: "#b91c1c", marginTop: 10 }}>{entryError}</p>}

      {result && (
        <div style={{ marginTop: 16, borderTop: "1px solid #e7e5e4", paddingTop: 12 }}>
          <strong>Your results</strong>
          <ul style={{ fontSize: 16, paddingLeft: 20, margin: "8px 0" }}>
            {result.rows.map((row) => (
              <li key={row.name}>
                {row.name}: {row.baseline} {row.unit} → {row.retest} {row.unit} — {row.outcome}
                {row.clamped ? " (set to the limit — that's the highest this one counts)" : ""}
              </li>
            ))}
          </ul>
          {result.anyImprovement ? (
            <p style={{ fontSize: 16, margin: "8px 0 0" }}>
              That&apos;s progress. Any one part of the test improving counts as progress — and at least one of yours did.
              Keep going with your program.
            </p>
          ) : result.guaranteePays ? (
            <div style={{ marginTop: 8 }}>
              <p style={{ fontSize: 16, margin: 0 }}>
                None of the three improved this time. That can happen — it doesn&apos;t erase the work you put in,
                and your program continues either way.
              </p>
              <p style={{ fontSize: 16, margin: "8px 0 0" }}>
                Because nothing improved, your guarantee applies: one tap applies your credit automatically.
              </p>
              {!claimTapped ? (
                <button onClick={() => setClaimTapped(true)} style={{ ...btnPrimary, marginTop: 10 }}>
                  Apply my guarantee credit — one tap
                </button>
              ) : (
                <p style={{ fontSize: 16, background: "#fafaf9", border: "1px solid #e7e5e4", borderRadius: 8, padding: 10, marginTop: 10 }}>
                  Preview only: in the real product, that one tap applies your credit automatically.
                  Here it processes nothing, stores nothing, and sends nothing.
                </p>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export default function WorkoutPreviewPage() {
  const [memberId, setMemberId] = useState(MEMBERS[0].id);
  const [member, setMember] = useState<MemberState>(() => JSON.parse(JSON.stringify(MEMBERS[0])));
  const [equipmentProfileId, setEquipmentProfileId] = useState<string>(
    () => profileIdForEquipment(MEMBERS[0].profile.equipment) ?? EQUIPMENT_PROFILES[0].id);
  const [day, setDay] = useState<"push" | "pull" | "legs" | "grip" | "balance">("push");
  const [boundaryStop, setBoundaryStop] = useState(false);
  const [report, setReport] = useState<ReportData | null>(null);
  const [pendingUnlock, setPendingUnlock] = useState<string | null>(null);
  // The session model (§6.3): set states keyed per program/day/entry, so they
  // survive day switches, member-day navigation, and the safety stop.
  const [setsByKey, setSetsByKey] = useState<Record<string, SessionSetState[]>>({});
  const [swapsByKey, setSwapsByKey] = useState<Record<string, string>>({});
  const [extraPain, setExtraPain] = useState<PainEvent[]>([]);
  // The render basis for pain (§15.3 step 2): a sharp/boundary event recorded
  // mid-session suppresses its exercise "from the NEXT render onward" — the
  // session in progress keeps the render it started with, so the §6.5 stop
  // leaves the member looking at their own logged sets, not a re-rendered day.
  // Events fold into the render basis when the member moves to another day.
  const [painSnapshot, setPainSnapshot] = useState<PainEvent[]>(() => MEMBERS[0].pain_events);

  const effectiveMember = useMemo<MemberState>(
    () => ({ ...member, pain_events: [...painSnapshot, ...extraPain] }),
    [member, painSnapshot, extraPain]);
  const renderMember = useMemo<MemberState>(
    () => ({ ...member, pain_events: painSnapshot }),
    [member, painSnapshot]);

  const pickMember = (id: string) => {
    const m = MEMBERS.find((x) => x.id === id)!;
    setMemberId(id);
    setMember(JSON.parse(JSON.stringify(m)));
    setEquipmentProfileId(profileIdForEquipment(m.profile.equipment) ?? EQUIPMENT_PROFILES[0].id);
    setBoundaryStop(false); setReport(null); setPendingUnlock(null);
    setSetsByKey({}); setSwapsByKey({}); setExtraPain([]);
    setPainSnapshot(m.pain_events);
  };
  const pickEquipmentProfile = (profileId: string) => {
    // Page state only (synthetic member): sets profile.equipment and the
    // existing engine re-renders the day. Logged sets are keyed per
    // program/day/entry in setsByKey and are deliberately NOT touched here,
    // so switching equipment mid-logging cannot corrupt any day's sets.
    setEquipmentProfileId(profileId);
    setMember((m) => applyEquipmentProfile(m, profileId));
    setReport(null); setPendingUnlock(null);
  };
  const pickDay = (d: typeof day) => {
    // Moving to another day is the next render: today's pain events now count.
    setPainSnapshot((prev) => [...prev, ...extraPain]);
    setExtraPain([]);
    setDay(d); setReport(null); setBoundaryStop(false); setPendingUnlock(null);
    // setsByKey is keyed per day — the other days' logging stays exactly as left.
  };

  const template = day === "grip" ? GRIP_TEMPLATE : day === "balance" ? BALANCE_TEMPLATE : FLAGSHIP_TEMPLATE;
  const dayKey = day === "grip" || day === "balance" ? ("session" as const) : day;
  const render = useMemo(() => renderDay(renderMember, template, dayKey, TODAY), [renderMember, template, dayKey]);
  const premium = premiumLayersVisible(effectiveMember);
  const gripSpecs = CATALOG["grip"].flagship_unlock?.exercises ?? [];
  const holdsGrip = effectiveMember.entitlements.some((e) => e.plan_ref === "grip-v1" && e.status === "active");
  const isFlagshipDay = day === "push" || day === "pull" || day === "legs";

  const keyFor = (entry: RenderedEntry) => `${template.id}|${dayKey}|${entry.entry_ref}`;
  const exerciseFor = (entry: RenderedEntry): Exercise => {
    const swappedId = swapsByKey[keyFor(entry)];
    return swappedId ? EXERCISE_BY_ID[swappedId] : entry.exercise;
  };
  const getSets = (entry: RenderedEntry): SessionSetState[] =>
    setsByKey[keyFor(entry)] ?? Array.from({ length: entry.dose.sets }, blankSet);
  const patchSets = (entry: RenderedEntry, next: SessionSetState[]) =>
    setSetsByKey((prev) => ({ ...prev, [keyFor(entry)]: next }));
  const updateSet = (entry: RenderedEntry, i: number, patch: Partial<SessionSetState>) =>
    patchSets(entry, getSets(entry).map((s, j) => (j === i ? { ...s, ...patch } : s)));

  const grayForEntry = (entry: RenderedEntry) => lastPerformance(effectiveMember, exerciseFor(entry).id, TODAY);
  const grayAmountFor = (entry: RenderedEntry, i: number) => {
    const gray = grayForEntry(entry);
    const ex = exerciseFor(entry);
    if (!gray || gray.sets.length === 0) return { w: null as number | null, a: null as number | null };
    const g = gray.sets[Math.min(i, gray.sets.length - 1)];
    return { w: g.weight, a: ex.weight_mode === "timed" ? (g.seconds ?? null) : ex.weight_mode === "distance" ? (g.steps ?? null) : (g.reps ?? null) };
  };

  const doneSet = (entry: RenderedEntry, i: number): boolean => {
    const ex = exerciseFor(entry);
    const s = getSets(entry)[i];
    const g = grayAmountFor(entry, i);
    const resolved = resolveSetDone({
      mode: ex.weight_mode, typedWeight: s.weight, typedAmount: s.amount,
      amountAcceptedFromGray: s.accepted, grayWeight: g.w, grayAmount: g.a,
    });
    if (!resolved.ok) return false;
    updateSet(entry, i, { done: true, skipped: false, doneWeight: resolved.weight, doneAmount: resolved.amount });
    return true;
  };
  const undoSet = (entry: RenderedEntry, i: number) => {
    const s = getSets(entry)[i];
    updateSet(entry, i, {
      done: false, skipped: false, accepted: false,
      weight: s.doneWeight !== null && s.doneWeight !== undefined ? String(s.doneWeight) : s.weight,
      amount: s.doneAmount !== null && s.doneAmount !== undefined ? String(s.doneAmount) : s.amount,
      doneWeight: null, doneAmount: null,
    });
  };
  const fillAll = (entry: RenderedEntry) => {
    const gray = grayForEntry(entry);
    if (!gray) return;
    patchSets(entry, getSets(entry).map((s, i) => {
      if (s.done || s.skipped) return s;
      const g = grayAmountFor(entry, i);
      return { ...s, weight: g.w !== null ? String(g.w) : s.weight, amount: g.a !== null ? String(g.a) : s.amount, accepted: true };
    }));
  };

  const onPain = (entry: RenderedEntry, kind: PainEvent["kind"]) => {
    const ex = exerciseFor(entry);
    setExtraPain((prev) => [...prev, { exercise_id: ex.id, date: TODAY, kind }]);
    if (kind === "sharp/boundary") setBoundaryStop(true);
  };

  const setRestPref = (templateId: string, v: number) =>
    setMember((m) => ({ ...m, programs: { ...m.programs, [templateId]: { rest_preference: v } } }));

  // ——— Unlock previews (§5.3: the preview is a commitment) ———

  const previewUnlock = (spec: UnlockExerciseSpec): UnlockChoice =>
    resolveUnlock(effectiveMember, FLAGSHIP_TEMPLATE, spec, "grip-v1", spec.target_days[0], TODAY);

  const previewFigures = (spec: UnlockExerciseSpec) => {
    const choice = previewUnlock(spec);
    const targetDay = spec.target_days[0];
    const withChoice: MemberState = {
      ...effectiveMember,
      unlock_choices: [...effectiveMember.unlock_choices.filter((c) => !(c.exercise_id === spec.exercise_id && c.target_day === targetDay)), choice],
    };
    const before = renderDay(effectiveMember, FLAGSHIP_TEMPLATE, targetDay, TODAY).total_seconds;
    const after = renderDay(withChoice, FLAGSHIP_TEMPLATE, targetDay, TODAY).total_seconds;
    const at30 = renderDay({ ...withChoice, flagship_duration_setting: 30 }, FLAGSHIP_TEMPLATE, targetDay, TODAY);
    const appliedAt30 = spec.mode === "replace"
      ? at30.entries.some((e) => e.source === "unlock" && e.exercise.id === spec.exercise_id)
      : at30.entries.some((e) => e.entry_ref === choice.target_entry_ref && e.variant_sets);
    return { choice, before, after, trimmedOnShortDay: !appliedAt30 };
  };

  const enableUnlock = (spec: UnlockExerciseSpec) => {
    const choice = previewUnlock(spec);
    if (choice.resolution_status === "inactive") { setPendingUnlock(null); return; }
    setMember((m) => ({
      ...m,
      unlock_choices: [...m.unlock_choices.filter((c) => !(c.exercise_id === spec.exercise_id && c.target_day === choice.target_day)), choice],
    }));
    setPendingUnlock(null);
  };
  const disableUnlock = (exerciseId: string, targetDay: string) => {
    setMember((m) => ({
      ...m,
      unlock_choices: m.unlock_choices.map((c) => (c.exercise_id === exerciseId && c.target_day === targetDay ? { ...c, enabled: false } : c)),
    }));
  };

  const targetEntryName = (choice: UnlockChoice): string => {
    const dayDef = FLAGSHIP_TEMPLATE.days.find((d) => d.day_key === choice.target_day);
    const entryDef = dayDef?.entries.find((e) => e.ref === choice.target_entry_ref);
    return entryDef?.exercise_id ? (EXERCISE_BY_ID[entryDef.exercise_id]?.name ?? "the exercise") : "the exercise";
  };

  const renderUnlockPreview = (spec: UnlockExerciseSpec) => {
    const ex = EXERCISE_BY_ID[spec.exercise_id];
    const dayName = spec.target_days[0];
    const { choice, before, after, trimmedOnShortDay } = previewFigures(spec);
    return (
      <div style={{ fontSize: 16, marginTop: 6, background: "#fafaf9", border: "1px solid #e7e5e4", borderRadius: 8, padding: 10 }}>
        {choice.resolution_status === "resolved_replace" && (
          <span>
            {ex.name} ({doseTextFor(ex, spec.dose_ref)}) replaces {EXERCISE_BY_ID[choice.displaced_exercise_id ?? ""]?.name ?? "another exercise"} on {dayName} day.
            Your {dayName} day runs {fmtMin(before)} now and {fmtMin(after)} with this swap — never longer.{" "}
          </span>
        )}
        {choice.resolution_status === "resolved_set_adjust" && (
          <span>
            The {spec.split_position} set of {targetEntryName(choice)} becomes {ex.name} — {variantDoseLabel(ex, spec.variant_dose_per_set ?? {})}.
            Your {dayName} day runs {fmtMin(before)} now and {fmtMin(after)} with this change.{" "}
          </span>
        )}
        {choice.resolution_status === "badge_only" && (
          <span>{ex.name} is already in your {dayName} day — turning this on marks it as also from your Grip Strength plan, at the same dose. </span>
        )}
        {choice.resolution_status === "inactive" && (
          <span>That swap can&apos;t be set up right now — {inactiveReasonWords(choice.inactive_reason, dayName)}. </span>
        )}
        {choice.resolution_status !== "inactive" && trimmedOnShortDay && (
          <span>On a 30-minute day this swap is trimmed — it shows on 60-minute days. </span>
        )}
        {choice.resolution_status !== "inactive" && <button onClick={() => enableUnlock(spec)} style={btnPrimary}>Turn on</button>}{" "}
        <button onClick={() => setPendingUnlock(null)} style={btn}>Not now</button>
      </div>
    );
  };

  const renderSpecRow = (spec: UnlockExerciseSpec, inPlanView: boolean) => {
    const ex = EXERCISE_BY_ID[spec.exercise_id];
    const choice = effectiveMember.unlock_choices.find((c) => c.exercise_id === spec.exercise_id && c.target_day === spec.target_days[0]);
    if (choice?.enabled) {
      return (
        <div key={spec.exercise_id} style={{ fontSize: 16, marginTop: 8 }}>
          ✓ {spec.mode === "replace"
            ? <>{ex.name} ({doseTextFor(ex, spec.dose_ref)}) replaces {EXERCISE_BY_ID[choice.displaced_exercise_id ?? ""]?.name ?? "another exercise"} on {spec.target_days[0]} day.</>
            : <>The {spec.split_position} set of {targetEntryName(choice)} becomes {ex.name} — {variantDoseLabel(ex, spec.variant_dose_per_set ?? {})}.</>}
          {" "}<button onClick={() => disableUnlock(spec.exercise_id, spec.target_days[0])} style={btn}>Turn off</button>
        </div>
      );
    }
    if (pendingUnlock === spec.exercise_id) {
      return <div key={spec.exercise_id}>{renderUnlockPreview(spec)}</div>;
    }
    return (
      <div key={spec.exercise_id} style={{ fontSize: 16, marginTop: 8 }}>
        {ex.name} can swap into your {spec.target_days[0]} day.{" "}
        <button onClick={() => setPendingUnlock(spec.exercise_id)} style={btn}>Preview the swap</button>
        {inPlanView ? null : null}
      </div>
    );
  };

  // ——— Finish: classify from the actual set states (§6.4) ———

  const finish = () => {
    const data = render.entries.map((entry) => {
      const exercise = exerciseFor(entry);
      return { entry, exercise, sets: getSets(entry) };
    });
    const summary = summarizeSession(data.map((d) => ({ entry_ref: d.entry.entry_ref, exercise_id: d.exercise.id, sets: d.sets })));
    const state = classifySession(summary.prescribed, summary.logged, boundaryStop);
    const lines = data.map((d) => {
      const doneSets = d.sets.filter((s) => s.done);
      const amounts = doneSets.map((s) => {
        const a = s.doneAmount ?? 0;
        return d.exercise.weight_mode === "weighted" ? `${s.doneWeight ?? 0} × ${a}`
          : d.exercise.weight_mode === "timed" ? `${a}s`
          : d.exercise.weight_mode === "distance" ? `${a} steps` : `${a}`;
      });
      const skippedHere = d.sets.length - doneSets.length;
      return {
        name: d.exercise.name ?? d.exercise.id,
        did: doneSets.length === 0
          ? `no sets logged${skippedHere > 0 ? ` — ${skippedHere} skipped` : ""}`
          : `${doneSets.length} of ${d.sets.length} sets: ${amounts.join(" · ")}${skippedHere > 0 ? ` — ${skippedHere} skipped` : ""}`,
      };
    });
    const comparisons: string[] = [];
    for (const d of data) {
      const last = lastPerformance(effectiveMember, d.exercise.id, TODAY);
      const doneLogs: SetLog[] = d.sets.filter((s) => s.done).map((s) => ({
        exercise_id: d.exercise.id, template_entry_ref: d.entry.entry_ref, weight: s.doneWeight,
        reps: d.exercise.weight_mode === "weighted" || d.exercise.weight_mode === "bodyweight" ? (s.doneAmount ?? undefined) : undefined,
        seconds: d.exercise.weight_mode === "timed" ? (s.doneAmount ?? undefined) : undefined,
        steps: d.exercise.weight_mode === "distance" ? (s.doneAmount ?? undefined) : undefined,
        skipped: false, source: d.entry.source,
      }));
      if (!last || doneLogs.length === 0) continue;
      const todayBest = bestSet(doneLogs, d.exercise.weight_mode);
      const lastBest = bestSet(last.sets, d.exercise.weight_mode);
      if (!todayBest || !lastBest) continue;
      const cmp = todayBest[0] !== lastBest[0] ? Math.sign(todayBest[0] - lastBest[0]) : Math.sign(todayBest[1] - lastBest[1]);
      comparisons.push(
        `${d.exercise.name}: best set ${bestText(d.exercise, todayBest)} — ${
          cmp > 0 ? `up from ${bestText(d.exercise, lastBest)} last time`
          : cmp < 0 ? `a little less than last time's ${bestText(d.exercise, lastBest)} — some days are like that`
          : `the same as last time (${bestText(d.exercise, lastBest)})`}`,
      );
    }
    const next = isFlagshipDay
      ? `Next session: your ${{ push: "pull", pull: "legs", legs: "push" }[day as "push" | "pull" | "legs"]} day — whenever you choose it. A missed day moves the plan; it never fails it.`
      : `Next session: your next ${template.id === "grip-v1" ? "Grip Strength" : "Balance"} session, on a day you choose — a missed day moves the plan; it never fails it.`;
    setReport({ state, boundaryStop, satisfied: sessionSatisfied(state, boundaryStop), skipped: summary.skipped, lines, comparisons, next });
  };

  const firstGrayKey = render.entries.find((e) => grayForEntry(e))?.entry_ref ?? null;
  const heldPrograms = effectiveMember.entitlements
    .filter((e) => e.status === "active" && TEMPLATES[e.plan_ref])
    .map((e) => TEMPLATES[e.plan_ref]);

  return (
    <ProductChrome>
    <div style={{ maxWidth: 880, margin: "0 auto", padding: "0 16px 64px" }}>
      <Head><title>Today&apos;s workout — preview</title><meta name="robots" content="noindex" /></Head>
      <p style={{ fontSize: 16, color: "#b45309", fontWeight: 700 }}>PREVIEW — workout skeleton. Synthetic members only; nothing here is live. What you log stays in this page — in the real product, every Done saves as you go.</p>
      <h1 style={{ fontSize: 26 }}>Today&apos;s workout</h1>
      <label style={{ fontSize: 16, display: "block", maxWidth: "100%" }}>
        Member:{" "}
        <select value={memberId} onChange={(e) => pickMember(e.target.value)} style={{ padding: 10, fontSize: 16, maxWidth: "100%", width: "100%", boxSizing: "border-box" }}>
          {/* Short name in the control itself — the full synthetic labels
              are long enough to clip inside a phone-width select (Krug QA
              §5.5); the full label prints in full, wrapped, right below. */}
          {MEMBERS.map((m) => <option key={m.id} value={m.id}>{m.label.split(" — ")[0]}</option>)}
        </select>
        <span style={{ display: "block", marginTop: 6, fontSize: 16, color: "#44403c" }}>
          {MEMBERS.find((m) => m.id === memberId)?.label}
        </span>
      </label>
      <div style={{ marginTop: 14, border: "1px solid #e7e5e4", borderRadius: 12, padding: 14, background: "#fff" }}>
        <strong id="equipment-profile-label">Equipment profile</strong>
        <p style={{ fontSize: 16, margin: "4px 0 0", color: "#44403c" }}>
          The plan updates to what you have. Pick where you are training — every item is optional, and you can change it any time.
          Preview only: this changes the synthetic member on this page only; nothing is saved.
        </p>
        <div role="group" aria-labelledby="equipment-profile-label" style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          {EQUIPMENT_PROFILES.map((profile) => (
            <button key={profile.id} onClick={() => pickEquipmentProfile(profile.id)}
              aria-pressed={equipmentProfileId === profile.id}
              style={equipmentProfileId === profile.id ? btnPrimary : btn}>{profile.label}</button>
          ))}
        </div>
      </div>
      <div style={{ marginTop: 12, display: "flex", gap: 6, flexWrap: "wrap" }}>
        {(["push", "pull", "legs", "grip", "balance"] as const).map((d) => (
          <button key={d} onClick={() => pickDay(d)}
            style={{ padding: "8px 14px", minHeight: 44, borderRadius: 999, border: "1px solid #a8a29e", background: day === d ? "#1c1917" : "#fff", color: day === d ? "#fff" : "#1c1917", cursor: "pointer", textTransform: "capitalize" }}>
            {d === "grip" ? "Grip plan" : d === "balance" ? "Balance plan" : `${d} day`}
          </button>
        ))}
        {isFlagshipDay && (
          <span style={{ fontSize: 16 }}>
            Retest week:{" "}
            <button onClick={() => setMember((m) => ({ ...m, retest_week: !m.retest_week }))}
              style={{ padding: "8px 14px", minHeight: 44, borderRadius: 999, border: "1px solid #a8a29e", background: member.retest_week ? "#1c1917" : "#fff", color: member.retest_week ? "#fff" : "#1c1917", cursor: "pointer" }}>
              {member.retest_week ? "On — rotation paused" : "Off"}
            </button>
          </span>
        )}
        {isFlagshipDay && (
          <span style={{ marginLeft: "auto", fontSize: 16 }}>
            Length:{" "}
            <button onClick={() => setMember((m) => ({ ...m, flagship_duration_setting: m.flagship_duration_setting === 60 ? 30 : 60 }))}
              style={{ padding: "8px 14px", minHeight: 44, borderRadius: 999, border: "1px solid #a8a29e", background: "#fff", cursor: "pointer" }}>
              {member.flagship_duration_setting} min — tap to switch
            </button>
          </span>
        )}
      </div>

      {isFlagshipDay && FLAGSHIP_TEMPLATE.test_definition && (
        <RetestSection key={memberId} definition={FLAGSHIP_TEMPLATE.test_definition} />
      )}

      {premium && heldPrograms.length > 0 && (
        <div style={{ marginTop: 14, border: "1px solid #e7e5e4", borderRadius: 12, padding: 14, background: "#fff" }}>
          <strong>Program settings</strong>
          {heldPrograms.map((prog) => {
            const pref = programRestPreference(effectiveMember, prog.id);
            const progName = prog.kind === "flagship" ? "Flagship" : (CATALOG[prog.catalog_ref ?? ""]?.name ?? prog.id);
            return (
              <div key={prog.id} style={{ marginTop: 10 }}>
                <div style={{ fontSize: 16 }}>{progName} — rests for this whole program:</div>
                <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                  {([["Shorter", CONFIG.rest_preference_shorter], ["As written", CONFIG.rest_preference_as_written], ["Longer", CONFIG.rest_preference_longer]] as const).map(([label, v]) => (
                    <button key={label} onClick={() => setRestPref(prog.id, v)} style={pref === v ? btnPrimary : btn}>{label}</button>
                  ))}
                  <button onClick={() => setRestPref(prog.id, CONFIG.rest_preference_as_written)} style={btn}>Reset to As written</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {render.screening_blocked ? (
        <div style={{ marginTop: 20, background: "#fff7ed", border: "1px solid #fdba74", borderRadius: 12, padding: 16 }}>
          <strong>First, a quick health check.</strong>
          <p>{render.blocked}</p>
        </div>
      ) : render.blocked ? (
        <div style={{ marginTop: 20, background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 12, padding: 16 }}>
          <p>{render.blocked}</p>
        </div>
      ) : report ? (
        <div style={{ marginTop: 20, background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 12, padding: 16 }}>
          <strong style={{ fontSize: 20 }}>Your workout report</strong>
          <p style={{ fontSize: 16 }}>
            {report.state === "complete" && "Complete — every set logged. This one counts."}
            {report.state === "partial" && !report.satisfied && `Partial — ${report.skipped} set${report.skipped === 1 ? "" : "s"} skipped. It's in your history, honestly marked partial — a partial day doesn't count as a finished workout.`}
            {report.state === "partial" && report.satisfied && `You stopped early for symptoms, with work already logged — so this session counts as a finished workout. It's in your history, honestly marked as stopped for symptoms.`}
            {report.state === "abandoned" && "Nothing was logged this time. The plan just moves to your next day — nothing is lost."}
          </p>
          {report.boundaryStop && <p style={{ fontSize: 16 }}>You stopped for symptoms. A safety stop is never a shortfall, and it never counts against you.</p>}
          <strong>What you did</strong>
          <ul style={{ fontSize: 16, paddingLeft: 20 }}>
            {report.lines.map((l) => <li key={l.name}>{l.name} — {l.did}</li>)}
          </ul>
          {report.comparisons.length > 0 && (
            <>
              <strong>How it compares</strong>
              <ul style={{ fontSize: 16, paddingLeft: 20 }}>
                {report.comparisons.map((c) => <li key={c}>{c}</li>)}
              </ul>
            </>
          )}
          <strong>What&apos;s next</strong>
          <p style={{ fontSize: 16 }}>{report.next}</p>
        </div>
      ) : (
        <>
          <p style={{ fontSize: 17, marginTop: 16 }}>
            {day === "grip" || day === "balance" ? "Session" : `${day[0].toUpperCase() + day.slice(1)} day`} — {fmtMin(render.total_seconds)}
            {render.total_seconds !== render.total_seconds_without_unlocks && (
              <span style={{ color: "#78716c" }}> ({fmtMin(render.total_seconds_without_unlocks)} without your swaps — never longer)</span>
            )}
          </p>
          {render.spine_exceeds_setting && (
            <p style={{ fontSize: 16, color: "#78716c" }}>About {Math.max(1, Math.round(render.total_seconds / 60))} minutes today — the core of this day doesn&apos;t fit {member.flagship_duration_setting}.</p>
          )}
          {render.new_this_week.map((n) => (
            <p key={n.exercise_name} style={{ color: "#166534" }}>New this week: {n.exercise_name} — {n.reason}.</p>
          ))}
          {render.omissions.map((o) => (
            <p key={o.entry_ref} style={{ color: "#78716c" }}>{o.exercise_name} isn&apos;t in today&apos;s workout — {omissionWords(o.reason)}.</p>
          ))}
          {render.daily_inactive.map((d, i) => (
            <p key={i} style={{ color: "#78716c" }}>{inactiveWords(d)}</p>
          ))}

          {day === "grip" && holdsGrip && (
            <div style={{ border: "1px solid #e7e5e4", borderRadius: 12, padding: 14, marginBottom: 16, background: "#fff" }}>
              <strong>Swap these exercises into my Flagship workouts</strong>
              <p style={{ fontSize: 16, margin: "4px 0" }}>Your side plan&apos;s exercises, inside your Flagship workouts — in place of exercises, never on top of them.</p>
              {gripSpecs.map((spec) => renderSpecRow(spec, true))}
            </div>
          )}

          {isFlagshipDay && holdsGrip && gripSpecs.filter((s) => s.target_days[0] === day).map((spec) => {
            const choice = effectiveMember.unlock_choices.find((c) => c.exercise_id === spec.exercise_id && c.target_day === day && c.enabled);
            if (pendingUnlock === spec.exercise_id) return <div key={spec.exercise_id}>{renderUnlockPreview(spec)}</div>;
            if (choice) {
              const appliedToday = spec.mode === "replace"
                ? render.entries.some((e) => e.source === "unlock" && e.exercise.id === spec.exercise_id)
                : render.entries.some((e) => e.entry_ref === choice.target_entry_ref && e.variant_sets);
              return (
                <p key={spec.exercise_id} style={{ fontSize: 16, color: "#78716c" }}>
                  From your Grip Strength plan — {EXERCISE_BY_ID[spec.exercise_id].name} swapped in ✓{appliedToday ? "" : " — but it isn't in today's workout (see the note above)"}.{" "}
                  <button onClick={() => disableUnlock(spec.exercise_id, day)} style={{ background: "none", border: "none", color: "#1c1917", textDecoration: "underline", cursor: "pointer", minHeight: 44, fontSize: 16 }}>Turn off</button>
                </p>
              );
            }
            return (
              <p key={spec.exercise_id} style={{ fontSize: 16, color: "#78716c" }}>
                From your Grip Strength plan —{" "}
                <button onClick={() => setPendingUnlock(spec.exercise_id)} style={{ background: "none", border: "none", color: "#1c1917", textDecoration: "underline", cursor: "pointer", minHeight: 44, fontSize: 16 }}>
                  swap in {EXERCISE_BY_ID[spec.exercise_id].name}
                </button>
              </p>
            );
          })}

          {boundaryStop && (
            <div style={{ background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 12, padding: 16, marginBottom: 16 }}>
              <strong>We&apos;re stopping here.</strong>
              <p>{template.boundary_wording}</p>
              <p>What you logged is saved — it&apos;s right below, exactly as you left it. A stop for symptoms never counts against you — not for your week, not for anything.</p>
              <button onClick={finish} style={btnPrimary}>See your report</button>
            </div>
          )}

          {render.entries.map((entry) => {
            const exercise = exerciseFor(entry);
            const swappedId = swapsByKey[keyFor(entry)];
            const choice = effectiveMember.unlock_choices.find((c) => c.mode === "set_adjust" && c.target_entry_ref === entry.entry_ref && c.enabled);
            const variantInfo = entry.variant_sets && choice
              ? {
                  planName: CATALOG.grip.name,
                  variantName: EXERCISE_BY_ID[choice.exercise_id]?.name ?? choice.exercise_id,
                  doseLabel: variantDoseLabel(EXERCISE_BY_ID[choice.exercise_id], entry.variant_sets.dose_per_set),
                  position: entry.variant_sets.position,
                  count: entry.variant_sets.count,
                }
              : null;
            return (
              <ExerciseCard key={entry.entry_ref + entry.exercise.id} entry={entry} exercise={exercise}
                swappedFrom={swappedId ? entry.exercise.name : null}
                sets={getSets(entry)}
                gray={grayForEntry(entry)}
                grayHint={firstGrayKey === entry.entry_ref}
                premium={premium}
                disabled={boundaryStop}
                boundaryWording={template.boundary_wording ?? ""}
                cantDo={swappedId ? null : (() => {
                  const r = cantDoTodaySwap(effectiveMember, entry.exercise, dayKey, TODAY);
                  return r.ok ? { ok: true as const, name: r.exercise.name ?? r.exercise.id } : { ok: false as const };
                })()}
                variantInfo={variantInfo}
                noEquipmentNote={noEquipmentFallbackNote(entry.reason)}
                onUpdate={(i, patch) => updateSet(entry, i, patch)}
                onDone={(i) => doneSet(entry, i)}
                onUndo={(i) => undoSet(entry, i)}
                onSkip={(i) => updateSet(entry, i, { skipped: true, done: false })}
                onFillAll={() => fillAll(entry)}
                onCantDo={() => {
                  const r = cantDoTodaySwap(effectiveMember, entry.exercise, dayKey, TODAY);
                  if (r.ok) setSwapsByKey((prev) => ({ ...prev, [keyFor(entry)]: r.exercise.id }));
                }}
                onUndoSwap={() => setSwapsByKey((prev) => { const next = { ...prev }; delete next[keyFor(entry)]; return next; })}
                onPain={(kind) => onPain(entry, kind)} />
            );
          })}
          {!boundaryStop && (
            <button onClick={finish}
              style={{ padding: "14px 22px", minHeight: 56, fontSize: 18, borderRadius: 12, background: "#4169E1", color: "#fff", border: "none", cursor: "pointer", width: "100%", fontFamily: "var(--font-montserrat), Montserrat, sans-serif", fontWeight: 600 }}>
              Finish workout
            </button>
          )}
        </>
      )}
    </div>
    </ProductChrome>
  );
}
