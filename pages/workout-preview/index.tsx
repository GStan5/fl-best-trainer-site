// Workout Plan Skeleton — PREVIEW page (not linked from the live site; the
// online business launches all at once, later). Renders the design's session
// and logging screens from synthetic members — no database, no live data.
// Design: workout-plan-skeleton-design-DRAFT.md §4–§6, §15.

import { useEffect, useMemo, useState } from "react";
import {
  classifySession, lastPerformance, premiumLayersVisible, renderDay, resolveSetDone, resolveUnlock,
} from "../../lib/workout-skeleton/engine";
import { CATALOG, FLAGSHIP_TEMPLATE, GRIP_TEMPLATE, BALANCE_TEMPLATE, EXERCISE_BY_ID } from "../../lib/workout-skeleton/data";
import { MEMBERS, TODAY } from "../../lib/workout-skeleton/mock";
import type { MemberState, RenderedEntry } from "../../lib/workout-skeleton/types";

const fmtMin = (s: number) => `about ${Math.max(1, Math.round(s / 60))} minutes`;
const doseText = (e: RenderedEntry) => {
  const d = e.dose;
  const amt = e.exercise.weight_mode === "timed" ? `${d.seconds_max ?? d.seconds_min}s`
    : e.exercise.weight_mode === "distance" ? `${d.steps_max ?? d.steps_min} steps`
    : `${d.reps_min}${d.reps_max && d.reps_max !== d.reps_min ? `–${d.reps_max}` : ""}`;
  return `${d.sets} × ${amt}`;
};
const amountLabel = (mode: string) => (mode === "timed" ? "Seconds" : mode === "distance" ? "Steps" : "Reps");

interface SetState { weight: string; amount: string; accepted: boolean; done: boolean; doneWeight: number | null; doneAmount: number | null }

function ExerciseCard({ member, entry, onPain }: { member: MemberState; entry: RenderedEntry; onPain: (kind: "sharp/boundary" | "sore/tired") => void }) {
  const ex = entry.exercise;
  const gray = useMemo(() => lastPerformance(member, ex.id, TODAY), [member, ex.id]);
  const premium = premiumLayersVisible(member);
  const [sets, setSets] = useState<SetState[]>(() =>
    Array.from({ length: entry.dose.sets }, () => ({ weight: "", amount: "", accepted: false, done: false, doneWeight: null, doneAmount: null })));
  const [restLeft, setRestLeft] = useState<number | null>(null);
  const [showHurt, setShowHurt] = useState(false);
  const [showInClass, setShowInClass] = useState(false);

  useEffect(() => {
    if (restLeft === null || restLeft <= 0) return;
    const t = setTimeout(() => setRestLeft(restLeft - 1), 1000);
    return () => clearTimeout(t);
  }, [restLeft]);

  const grayFor = (i: number) => {
    if (!gray || gray.sets.length === 0) return { w: null as number | null, a: null as number | null };
    const g = gray.sets[Math.min(i, gray.sets.length - 1)];
    return { w: g.weight, a: ex.weight_mode === "timed" ? (g.seconds ?? null) : ex.weight_mode === "distance" ? (g.steps ?? null) : (g.reps ?? null) };
  };

  const update = (i: number, patch: Partial<SetState>) => setSets((prev) => prev.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const tapDone = (i: number) => {
    const s = sets[i]; const g = grayFor(i);
    const resolved = resolveSetDone({
      mode: ex.weight_mode, typedWeight: s.weight, typedAmount: s.amount,
      amountAcceptedFromGray: s.accepted, grayWeight: g.w, grayAmount: g.a,
    });
    if (!resolved.ok) return;
    update(i, { done: true, doneWeight: resolved.weight, doneAmount: resolved.amount });
    setRestLeft(entry.rest_seconds);
  };
  const fillAll = () => {
    if (!gray) return;
    setSets((prev) => prev.map((s, i) => {
      const g = grayFor(i);
      return { ...s, weight: g.w !== null ? String(g.w) : s.weight, amount: g.a !== null ? String(g.a) : s.amount, accepted: true };
    }));
  };

  return (
    <div style={{ border: "1px solid #d6d3d1", borderRadius: 12, padding: 16, marginBottom: 16, background: "#fff" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
        <strong style={{ fontSize: 20 }}>{ex.name}</strong>
        <span style={{ fontSize: 18 }}>{doseText(entry)}</span>
      </div>
      {entry.source === "unlock" && (
        <div style={{ fontSize: 14, color: "#7c2d12" }}>From your {entry.source_plan_name} — swapped in, in place of {EXERCISE_BY_ID[entry.displaced_exercise_id ?? ""]?.name ?? "another exercise"}</div>
      )}
      {entry.variant_sets && (
        <div style={{ fontSize: 14, color: "#7c2d12" }}>
          From your {entry.source_plan_name}: the {entry.variant_sets.position} set becomes {EXERCISE_BY_ID["plate-pinch-hold"].name}, {entry.variant_sets.dose_per_set.seconds} seconds
        </div>
      )}
      <p style={{ margin: "6px 0", color: "#44403c" }}>{ex.simple_explanation}</p>
      <p style={{ margin: "2px 0", fontSize: 14, color: "#78716c" }}>{entry.reason}</p>
      <hr style={{ borderColor: "#e7e5e4" }} />
      <div style={{ display: "grid", gridTemplateColumns: ex.weight_mode === "weighted" ? "52px minmax(0,1fr) minmax(0,1fr) 76px" : "52px minmax(0,1fr) 76px", gap: 8, fontWeight: 600, fontSize: 14 }}>
        <span></span>{ex.weight_mode === "weighted" && <span>Weight</span>}<span>{amountLabel(ex.weight_mode)}</span><span>Done</span>
      </div>
      {sets.map((s, i) => {
        const g = grayFor(i);
        const canDone = s.amount.trim() !== "" || (s.accepted && g.a !== null);
        return (
          <div key={i} style={{ marginTop: 8 }}>
            <div style={{ display: "grid", gridTemplateColumns: ex.weight_mode === "weighted" ? "52px minmax(0,1fr) minmax(0,1fr) 76px" : "52px minmax(0,1fr) 76px", gap: 8, alignItems: "center" }}>
              <span>Set {i + 1}</span>
              {ex.weight_mode === "weighted" && (
                <input inputMode="decimal" value={s.done ? String(s.doneWeight ?? 0) : s.weight} disabled={s.done}
                  onChange={(e) => update(i, { weight: e.target.value })}
                  style={{ padding: 10, fontSize: 17, border: "1px solid #a8a29e", borderRadius: 8, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
              )}
              <input inputMode="numeric" value={s.done ? String(s.doneAmount ?? "") : s.amount} disabled={s.done}
                onChange={(e) => update(i, { amount: e.target.value, accepted: false })}
                style={{ padding: 10, fontSize: 17, border: "1px solid #a8a29e", borderRadius: 8, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
              <button onClick={() => tapDone(i)} disabled={!canDone || s.done}
                style={{ padding: "10px 0", fontSize: 17, borderRadius: 8, border: "none", background: s.done ? "#16a34a" : canDone ? "#1c1917" : "#d6d3d1", color: "#fff", cursor: canDone && !s.done ? "pointer" : "default" }}>
                {s.done ? "✓" : "Done"}
              </button>
            </div>
            {gray && (
              <div style={{ display: "grid", gridTemplateColumns: ex.weight_mode === "weighted" ? "52px minmax(0,1fr) minmax(0,1fr) 76px" : "52px minmax(0,1fr) 76px", gap: 8, fontSize: 14, color: "#a8a29e" }}>
                <span></span>
                {ex.weight_mode === "weighted" && (
                  <button onClick={() => update(i, { weight: g.w !== null ? String(g.w) : s.weight })}
                    style={{ background: "none", border: "none", textAlign: "left", color: "#a8a29e", textDecoration: "underline dashed", cursor: "pointer", padding: 0 }}>
                    {g.w ?? 0}
                  </button>
                )}
                <button onClick={() => update(i, { accepted: true, amount: g.a !== null ? String(g.a) : s.amount })}
                  style={{ background: "none", border: "none", textAlign: "left", color: "#a8a29e", textDecoration: "underline dashed", cursor: "pointer", padding: 0 }}>
                  {g.a ?? "—"}
                </button>
                <span style={{ fontSize: 12 }}>last time, {gray.daysAgo} days ago</span>
              </div>
            )}
            {!gray && <div style={{ fontSize: 13, color: "#a8a29e", marginTop: 2 }}>Aim: {doseText(entry)}</div>}
          </div>
        );
      })}
      <div style={{ marginTop: 12, fontSize: 16 }}>
        Rest: {restLeft !== null ? <strong>{restLeft} sec</strong> : `${entry.rest_seconds} sec`}
        {restLeft !== null && <>
          {" "}<button onClick={() => setRestLeft(restLeft + 15)} style={{ marginLeft: 6 }}>+15</button>
          <button onClick={() => setRestLeft(null)} style={{ marginLeft: 6 }}>Skip</button>
        </>}
      </div>
      {premium && (
        <div style={{ marginTop: 6, fontSize: 14, color: "#44403c" }}>
          Rests for this whole program:{" "}
          {(["Shorter", "As written", "Longer"] as const).map((label) => (
            <span key={label} style={{ marginRight: 8, fontWeight: (label === "As written" && member.rest_preference === 1) || (label === "Shorter" && member.rest_preference === 0.75) || (label === "Longer" && member.rest_preference === 1.5) ? 700 : 400 }}>{label}</span>
          ))}
        </div>
      )}
      <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
        {gray && <button onClick={fillAll} style={{ padding: "8px 12px", borderRadius: 8 }}>Same as last time — fill all sets</button>}
        <button onClick={() => setShowHurt(!showHurt)} style={{ padding: "8px 12px", borderRadius: 8 }}>This hurt</button>
      </div>
      {showHurt && (
        <div style={{ marginTop: 10, background: "#fef2f2", padding: 12, borderRadius: 8 }}>
          <strong>Sharp pain, or just hard work?</strong>
          <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
            <button onClick={() => onPain("sharp/boundary")} style={{ padding: "8px 12px", borderRadius: 8, background: "#b91c1c", color: "#fff", border: "none" }}>Sharp pain</button>
            <button onClick={() => { onPain("sore/tired"); setShowHurt(false); }} style={{ padding: "8px 12px", borderRadius: 8 }}>Just hard work</button>
          </div>
        </div>
      )}
      {premium && ex.in_class && (
        <div style={{ marginTop: 12, borderTop: "1px solid #e7e5e4", paddingTop: 10 }}>
          <button onClick={() => setShowInClass(!showInClass)} style={{ background: "none", border: "none", fontWeight: 700, cursor: "pointer", padding: 0 }}>IN CLASS {showInClass ? "▾" : "▸"}</button>
          {(showInClass || ex.in_class.cues) && (
            <div style={{ fontSize: 15, marginTop: 6 }}>
              {ex.in_class.explanation && <p><strong>Explanation:</strong> {ex.in_class.explanation}</p>}
              {ex.in_class.cues && <p><strong>Cues:</strong> {ex.in_class.cues}</p>}
              {ex.in_class.tips && <p><strong>Tips:</strong> {ex.in_class.tips}</p>}
              {ex.in_class.focuses && <p><strong>Focuses:</strong> {ex.in_class.focuses}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function WorkoutPreviewPage() {
  const [memberId, setMemberId] = useState(MEMBERS[0].id);
  const [member, setMember] = useState<MemberState>(() => JSON.parse(JSON.stringify(MEMBERS[0])));
  const [day, setDay] = useState<"push" | "pull" | "legs" | "grip" | "balance">("push");
  const [boundaryStop, setBoundaryStop] = useState(false);
  const [finished, setFinished] = useState(false);
  const [pendingUnlock, setPendingUnlock] = useState<string | null>(null);

  const pickMember = (id: string) => {
    const m = MEMBERS.find((x) => x.id === id)!;
    setMemberId(id);
    setMember(JSON.parse(JSON.stringify(m)));
    setBoundaryStop(false); setFinished(false); setPendingUnlock(null);
  };

  const template = day === "grip" ? GRIP_TEMPLATE : day === "balance" ? BALANCE_TEMPLATE : FLAGSHIP_TEMPLATE;
  const dayKey = day === "grip" || day === "balance" ? ("session" as const) : day;
  const render = useMemo(() => renderDay(member, template, dayKey, TODAY), [member, template, dayKey]);
  const premium = premiumLayersVisible(member);
  const gripSpecs = CATALOG["grip"].flagship_unlock?.exercises ?? [];

  const previewUnlock = (exerciseId: string) => {
    const spec = gripSpecs.find((s) => s.exercise_id === exerciseId)!;
    const choice = resolveUnlock(member, FLAGSHIP_TEMPLATE, spec, "grip-v1", spec.target_days[0], TODAY);
    return choice;
  };
  const enableUnlock = (exerciseId: string) => {
    const choice = previewUnlock(exerciseId);
    if (choice.resolution_status === "inactive") { setPendingUnlock(null); return; }
    setMember({ ...member, unlock_choices: [...member.unlock_choices.filter((c) => !(c.exercise_id === exerciseId && c.target_day === choice.target_day)), choice] });
    setPendingUnlock(null);
  };
  const disableUnlock = (exerciseId: string, targetDay: string) => {
    setMember({ ...member, unlock_choices: member.unlock_choices.map((c) => (c.exercise_id === exerciseId && c.target_day === targetDay ? { ...c, enabled: false } : c)) });
  };

  return (
    <main style={{ maxWidth: 860, margin: "0 auto", padding: 16, fontFamily: "system-ui, sans-serif", background: "#fafaf9", minHeight: "100vh" }}>
      <p style={{ fontSize: 13, color: "#b45309", fontWeight: 700 }}>PREVIEW — workout skeleton. Synthetic members only; nothing here is live or saved.</p>
      <h1 style={{ fontSize: 26 }}>Today&apos;s workout</h1>
      <label style={{ fontSize: 15, display: "block", maxWidth: "100%" }}>
        Member:{" "}
        <select value={memberId} onChange={(e) => pickMember(e.target.value)} style={{ padding: 8, fontSize: 15, maxWidth: "100%", width: "100%", boxSizing: "border-box" }}>
          {MEMBERS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </label>
      <div style={{ marginTop: 12, display: "flex", gap: 6, flexWrap: "wrap" }}>
        {(["push", "pull", "legs", "grip", "balance"] as const).map((d) => (
          <button key={d} onClick={() => { setDay(d); setFinished(false); setBoundaryStop(false); }}
            style={{ padding: "8px 14px", borderRadius: 999, border: "1px solid #a8a29e", background: day === d ? "#1c1917" : "#fff", color: day === d ? "#fff" : "#1c1917", cursor: "pointer", textTransform: "capitalize" }}>
            {d === "grip" ? "Grip plan" : d === "balance" ? "Balance plan" : `${d} day`}
          </button>
        ))}
        {(day === "push" || day === "pull" || day === "legs") && (
          <span style={{ marginLeft: "auto", fontSize: 15 }}>
            Length:{" "}
            <button onClick={() => setMember({ ...member, flagship_duration_setting: member.flagship_duration_setting === 60 ? 30 : 60 })}
              style={{ padding: "8px 14px", borderRadius: 999, border: "1px solid #a8a29e", background: "#fff", cursor: "pointer" }}>
              {member.flagship_duration_setting} min — tap to switch
            </button>
          </span>
        )}
      </div>

      {render.screening_blocked ? (
        <div style={{ marginTop: 20, background: "#fff7ed", border: "1px solid #fdba74", borderRadius: 12, padding: 16 }}>
          <strong>First, a quick health check.</strong>
          <p>{render.blocked}</p>
        </div>
      ) : render.blocked ? (
        <div style={{ marginTop: 20, background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 12, padding: 16 }}>
          <p>{render.blocked}</p>
        </div>
      ) : (
        <>
          <p style={{ fontSize: 17, marginTop: 16 }}>
            {day === "grip" || day === "balance" ? "Session" : `${day[0].toUpperCase() + day.slice(1)} day`} — {fmtMin(render.total_seconds)}
            {render.total_seconds !== render.total_seconds_without_unlocks && (
              <span style={{ color: "#78716c" }}> ({fmtMin(render.total_seconds_without_unlocks)} without your swaps — never longer)</span>
            )}
          </p>
          {render.new_this_week.map((n) => (
            <p key={n.exercise_name} style={{ color: "#166534" }}>New this week: {n.exercise_name} — {n.reason}.</p>
          ))}
          {render.omissions.map((o) => (
            <p key={o.entry_ref} style={{ color: "#78716c" }}>{o.exercise_name} isn&apos;t in today&apos;s workout — {o.reason}.</p>
          ))}
          {render.daily_inactive.map((d, i) => (
            <p key={i} style={{ color: "#78716c" }}>A swap didn&apos;t apply today ({d.reason.replace(/_/g, " ")}).</p>
          ))}

          {(day === "push" || day === "pull" || day === "legs") && member.entitlements.some((e) => e.plan_ref === "grip-v1" && e.status === "active") && (
            <div style={{ border: "1px dashed #a8a29e", borderRadius: 12, padding: 14, marginBottom: 16, background: "#fff" }}>
              <strong>From your Grip Strength plan</strong>
              <p style={{ fontSize: 14, margin: "4px 0" }}>Your side plan&apos;s exercises, inside your Flagship workouts — in place of exercises, never on top of them.</p>
              {gripSpecs.map((spec) => {
                const choice = member.unlock_choices.find((c) => c.exercise_id === spec.exercise_id && c.target_day === spec.target_days[0]);
                const exName = EXERCISE_BY_ID[spec.exercise_id].name;
                if (choice?.enabled) {
                  return (
                    <div key={spec.exercise_id} style={{ fontSize: 15, marginTop: 6 }}>
                      ✓ {exName} is swapped in on {spec.target_days[0]} day.{" "}
                      <button onClick={() => disableUnlock(spec.exercise_id, spec.target_days[0])}>Turn off</button>
                    </div>
                  );
                }
                if (pendingUnlock === spec.exercise_id) {
                  const preview = previewUnlock(spec.exercise_id);
                  return (
                    <div key={spec.exercise_id} style={{ fontSize: 15, marginTop: 6 }}>
                      {preview.resolution_status === "resolved_replace" && (
                        <span>{exName} replaces {EXERCISE_BY_ID[preview.displaced_exercise_id ?? ""]?.name} on {spec.target_days[0]} day — about the same length as your usual workout. </span>
                      )}
                      {preview.resolution_status === "resolved_set_adjust" && (
                        <span>The last set of your {spec.target_days[0]}-day hinge work becomes {exName}, {spec.variant_dose_per_set?.seconds} seconds. </span>
                      )}
                      {preview.resolution_status === "inactive" && <span>That swap can&apos;t fit a seat on that day right now ({preview.inactive_reason?.replace(/_/g, " ")}). </span>}
                      {preview.resolution_status !== "inactive" && <button onClick={() => enableUnlock(spec.exercise_id)}>Turn on</button>}{" "}
                      <button onClick={() => setPendingUnlock(null)}>Not now</button>
                    </div>
                  );
                }
                return (
                  <div key={spec.exercise_id} style={{ fontSize: 15, marginTop: 6 }}>
                    {exName} can swap into your {spec.target_days[0]} day.{" "}
                    <button onClick={() => setPendingUnlock(spec.exercise_id)}>Preview the swap</button>
                  </div>
                );
              })}
            </div>
          )}

          {boundaryStop ? (
            <div style={{ background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 12, padding: 16 }}>
              <strong>We&apos;re stopping here.</strong>
              <p>{day === "balance" ? CATALOG["balance"].boundary_wording : CATALOG["grip"].boundary_wording}</p>
              <p>What you logged is saved. A stop for symptoms never counts against you — not for your week, not for anything.</p>
            </div>
          ) : finished ? (
            <div style={{ background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 12, padding: 16 }}>
              <strong>Workout finished.</strong>
              <p>State: {classifySession(render.entries.reduce((s, e) => s + e.dose.sets, 0), render.entries.reduce((s, e) => s + e.dose.sets, 0), false)} — every prescribed set logged.</p>
              <p>Next session: your next training day, whenever you choose it — a missed day moves the plan, it never fails it.</p>
            </div>
          ) : (
            <>
              {render.entries.map((entry) => (
                <ExerciseCard key={entry.entry_ref + entry.exercise.id} member={member} entry={entry}
                  onPain={(kind) => { if (kind === "sharp/boundary") setBoundaryStop(true); }} />
              ))}
              <button onClick={() => setFinished(true)}
                style={{ padding: "14px 22px", fontSize: 18, borderRadius: 10, background: "#1c1917", color: "#fff", border: "none", cursor: "pointer", width: "100%" }}>
                Finish workout
              </button>
            </>
          )}
          {!premium && <p style={{ fontSize: 13, color: "#a8a29e", marginTop: 12 }}>Premium layers (In Class, rest preference, weight recommendation) follow active Top membership — they are simply absent here, never teased.</p>}
        </>
      )}
    </main>
  );
}
