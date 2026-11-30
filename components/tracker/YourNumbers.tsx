// "Your Numbers" — the member health tracker UI (Build 5c).
// Mounted in the account area (/account). Fetches
// /api/tracker/dashboard and renders by tier:
//   free  — nothing (the component renders null; the tracker is not
//           part of the free tier, and the upgrade page describes it
//           in words instead of showing a locked trend).
//   core  — the inputs (journal, weight, measurements, macros) +
//           the this-week view + the raw logs they wrote.
//   top   — everything above + the analytics views.
//
// The session view IS the log: the member opens today's session from
// their plan, each set shows last session's weight pre-filled, one
// tap confirms a set, "session done" is one tap at the end, the note
// is optional and last. A full session logs in under a minute with
// no typing. Training without tracking is always allowed — the
// session works as a plan even if nothing is logged.
"use client";

import { useCallback, useEffect, useState } from "react";

interface TemplateExercise {
  exercise_id: string;
  exercise: string;
  cues: string | null;
  prescribed_sets: Array<{
    set_no: number;
    prescribed_reps: number;
    prescribed_weight_lb: number | "last" | null;
  }>;
}

interface Template {
  id: number;
  program: string;
  block_id: string | null;
  session_label: string;
  exercises: TemplateExercise[];
}

interface Dashboard {
  tier: "free" | "core" | "top";
  scope: { canLog: boolean; canSeeThisWeek: boolean; canSeeAnalytics: boolean };
  privacy: string;
  thisWeek: { weekMonday: string; sessionsDone: number; target: number; currentStreakWeeks: number } | null;
  analytics: {
    weeklyVolume: Array<{ weekMonday: string; volumeLb: number; sets: number }>;
    personalRecords: Array<{ exercise_id: string; exercise: string; bestWeightLb: number; bestReps: number; date: string }>;
    weightTrend: Array<{ date: string; weight_lb: number; rollingAvgLb: number | null }>;
    retestHistory: Array<{ submitted_at: string; chair_stands: number | null; carry_seconds: number | null; single_leg_stand_seconds: number | null }>;
    statuses: Array<{ milestone: string; label: string; earnedDate: string }>;
    nextMilestone: string;
    totalFullSessions: number;
  } | null;
  recentSessions: Array<{
    id: number;
    logged_at: string;
    program: string;
    session_label: string | null;
    note: string | null;
    energy: number | null;
    rpe: number | null;
    full: boolean;
    sets: Array<{ exercise: string; set_no: number; reps: number | null; weight_lb: number | null }>;
  }>;
  recentWeights: Array<{ weighed_at: string; weight_lb: number; note: string | null }>;
  recentMeasurements: Array<{ measured_at: string; measurement: string; value: number; unit: string }>;
  recentMacros: Array<{ log_date: string; protein_g: number | null; carbs_g: number | null; fat_g: number | null; calories_kcal: number | null }>;
  lastWeights: Record<string, number>;
  templates: Template[];
  consistency: {
    consistentCycles: number;
    earnedSets: number;
    claimedSets: number;
    pendingClaim: { setNumber: number; closeDate: string; claimDeadline: string } | null;
    lapsedSets: number;
  } | null;
  milestonesFiredNow: Array<{ milestone: string; earnedDate: string; creditGrant: unknown | null }>;
}

interface SetDraft {
  key: string;
  exercise_id: string;
  exercise: string;
  reps: string;
  weight: string;
  prescribed_reps: number | null;
  prescribed_weight_lb: number | "last" | null;
  done: boolean;
}

let draftKey = 0;
function newSetDraft(exercise_id: string, exercise: string, reps: number | null, weight: number | "last" | null): SetDraft {
  return {
    key: `s${++draftKey}`,
    exercise_id,
    exercise,
    reps: reps === null ? "" : String(reps),
    weight: weight === null || weight === "last" ? "" : String(weight),
    prescribed_reps: reps,
    prescribed_weight_lb: weight,
    done: false,
  };
}

const PROGRAMS = [
  { value: "starter", label: "Starter" },
  { value: "flagship", label: "Flagship" },
  { value: "monthly", label: "4-Week Membership block" },
];

const card =
  "bg-white/5 backdrop-blur-lg rounded-2xl p-4 sm:p-6 border border-white/10 shadow-xl mb-4 sm:mb-6";
const inputCls =
  "w-full bg-black/40 border border-white/20 rounded-lg px-3 py-2 text-white placeholder-white/40 focus:outline-none focus:border-royal-light";
const btnPrimary =
  "bg-royal-light hover:bg-royal-dark text-white font-semibold px-4 py-2 rounded-lg transition-colors disabled:opacity-50";
const btnGhost =
  "border border-white/30 text-white/90 px-3 py-1.5 rounded-lg text-sm hover:bg-white/10 transition-colors";

export default function YourNumbers() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [notReady, setNotReady] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Session-log form state
  const [program, setProgram] = useState("starter");
  const [sessionLabel, setSessionLabel] = useState("");
  const [setDrafts, setSetDrafts] = useState<SetDraft[]>([]);
  const [note, setNote] = useState("");
  const [energy, setEnergy] = useState("");
  const [rpe, setRpe] = useState("");
  const [saving, setSaving] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  // Quick-log forms
  const [weight, setWeight] = useState("");
  const [measureKind, setMeasureKind] = useState("waist");
  const [measureValue, setMeasureValue] = useState("");
  const [measureUnit, setMeasureUnit] = useState("in");
  const [macroP, setMacroP] = useState("");
  const [macroC, setMacroC] = useState("");
  const [macroF, setMacroF] = useState("");
  const [claiming, setClaiming] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNotReady(null);
    try {
      const res = await fetch("/api/tracker/dashboard");
      const json = await res.json();
      if (res.status === 503 && json.error === "TRACKER_NOT_READY") {
        setNotReady(json.message as string);
        return;
      }
      if (!res.ok) {
        setError(json.error || "Could not load Your Numbers.");
        return;
      }
      setData(json as Dashboard);
    } catch {
      setError("Could not load Your Numbers. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // When the program or session label changes, pre-fill from the
  // matching template (prescribed sets + last session's weight).
  const applyTemplate = useCallback(
    (prog: string, label: string) => {
      if (!data) return;
      const tpl = data.templates.find(
        (t) => t.program === prog && t.session_label === label
      );
      if (!tpl) {
        setSetDrafts([]);
        return;
      }
      const drafts: SetDraft[] = [];
      for (const ex of tpl.exercises) {
        for (const ps of ex.prescribed_sets) {
          const last = data.lastWeights[ex.exercise_id];
          const weight =
            ps.prescribed_weight_lb === "last"
              ? last ?? null
              : ps.prescribed_weight_lb;
          drafts.push(newSetDraft(ex.exercise_id, ex.exercise, ps.prescribed_reps, weight));
        }
      }
      setSetDrafts(drafts);
    },
    [data]
  );

  const onProgramChange = (prog: string) => {
    setProgram(prog);
    setSessionLabel("");
    setSetDrafts([]);
  };

  const onLabelChange = (label: string) => {
    setSessionLabel(label);
    applyTemplate(program, label);
  };

  const addExerciseRow = () => {
    setSetDrafts((d) => [...d, newSetDraft(`custom-${Date.now()}`, "", null, null)]);
  };

  const addSetRow = (exercise_id: string, exercise: string) => {
    setSetDrafts((d) => [...d, newSetDraft(exercise_id, exercise, null, null)]);
  };

  const updateDraft = (key: string, patch: Partial<SetDraft>) => {
    setSetDrafts((d) => d.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  };

  const submitSession = async () => {
    const sets = setDrafts
      .filter((s) => s.exercise.trim() !== "")
      .map((s, i) => ({
        exercise_id: s.exercise_id || `custom-${s.exercise.trim().toLowerCase().replace(/\s+/g, "-")}`,
        exercise: s.exercise.trim(),
        set_no: i + 1,
        reps: s.reps === "" ? null : Number(s.reps),
        weight_lb: s.weight === "" ? null : Number(s.weight),
        prescribed_reps: s.prescribed_reps,
        prescribed_weight_lb:
          s.prescribed_weight_lb === "last" ? null : s.prescribed_weight_lb,
      }));
    if (sets.length === 0) {
      setFlash("Add at least one set first.");
      return;
    }
    setSaving(true);
    setFlash(null);
    try {
      const res = await fetch("/api/tracker/log-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          program,
          session_label: sessionLabel || null,
          note: note || null,
          energy: energy === "" ? null : Number(energy),
          rpe: rpe === "" ? null : Number(rpe),
          sets,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFlash(json.message || json.error || "Could not save the session.");
        return;
      }
      const fired = (json.milestonesFired as Array<{ milestone: string }>) ?? [];
      setFlash(
        json.full
          ? fired.length > 0
            ? `Session logged. Milestone: ${fired.map((f) => f.milestone).join(", ")}.`
            : "Session logged — nice work."
          : "Session logged. For milestones, every set needs reps and weight."
      );
      setSetDrafts([]);
      setSessionLabel("");
      setNote("");
      setEnergy("");
      setRpe("");
      await load();
      window.dispatchEvent(new Event("flbt:tracker-updated"));
    } catch {
      setFlash("Could not save the session. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const submitWeight = async () => {
    if (weight === "" || Number(weight) <= 0) return;
    await fetch("/api/tracker/log-weight", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weight_lb: Number(weight) }),
    });
    setWeight("");
    await load();
    window.dispatchEvent(new Event("flbt:tracker-updated"));
  };

  const submitMeasurement = async () => {
    if (measureValue === "" || Number(measureValue) <= 0) return;
    await fetch("/api/tracker/log-measurement", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        measurement: measureKind,
        value: Number(measureValue),
        unit: measureUnit,
      }),
    });
    setMeasureValue("");
    await load();
    window.dispatchEvent(new Event("flbt:tracker-updated"));
  };

  const submitMacros = async () => {
    await fetch("/api/tracker/log-macros", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        protein_g: macroP === "" ? null : Number(macroP),
        carbs_g: macroC === "" ? null : Number(macroC),
        fat_g: macroF === "" ? null : Number(macroF),
      }),
    });
    setMacroP("");
    setMacroC("");
    setMacroF("");
    await load();
    window.dispatchEvent(new Event("flbt:tracker-updated"));
  };

  const claimConsistency = async () => {
    setClaiming(true);
    try {
      const res = await fetch("/api/tracker/claim-consistency", { method: "POST" });
      const json = await res.json();
      setFlash(
        res.ok
          ? "Claimed — your free Written Fix is in your account."
          : json.message || json.error || "Nothing to claim right now."
      );
      await load();
      window.dispatchEvent(new Event("flbt:tracker-updated"));
    } finally {
      setClaiming(false);
    }
  };

  if (loading) {
    return (
      <div className={card}>
        <p className="text-white/70">Loading Your Numbers…</p>
      </div>
    );
  }
  if (notReady) {
    return (
      <div className={card}>
        <h2 className="text-xl font-bold text-white mb-2">Your Numbers</h2>
        <p className="text-white/70 text-sm">{notReady}</p>
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className={card}>
        <h2 className="text-xl font-bold text-white mb-2">Your Numbers</h2>
        <p className="text-white/70 text-sm">{error ?? "Could not load Your Numbers."}</p>
        <button className={btnGhost} onClick={load} type="button">
          Try again
        </button>
      </div>
    );
  }
  // Free tier: the tracker is not part of it — render nothing.
  if (data.tier === "free") return null;

  const tplForProgram = data.templates.filter((t) => t.program === program);
  const weightPoints = data.analytics?.weightTrend ?? [];
  const maxVol = Math.max(0, ...(data.analytics?.weeklyVolume.map((v) => v.volumeLb) ?? [0]));

  return (
    <div>
      <div className={card}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-white">Your Numbers</h2>
            <p className="text-white/60 text-sm">{data.privacy}</p>
          </div>
          <a className={btnGhost} href="/api/tracker/export">
            Export my data (CSV)
          </a>
        </div>
        {flash && (
          <p className="mt-3 text-sm text-royal-light bg-royal-light/10 border border-royal-light/30 rounded-lg px-3 py-2">
            {flash}
          </p>
        )}
      </div>

      {data.consistency?.pendingClaim && (
        <div className={card}>
          <h3 className="text-lg font-bold text-white mb-1">A free Written Fix is waiting</h3>
          <p className="text-white/70 text-sm mb-3">
            You trained 3 times every week for 4 cycles — claim your free Written Fix.
            Claim by {data.consistency.pendingClaim.claimDeadline}, or it lapses.
          </p>
          <button className={btnPrimary} onClick={claimConsistency} disabled={claiming} type="button">
            {claiming ? "Claiming…" : "Claim my free Written Fix"}
          </button>
        </div>
      )}

      {data.thisWeek && (
        <div className={card}>
          <h3 className="text-lg font-bold text-white mb-1">This week</h3>
          <p className="text-white/80 text-base">
            {data.thisWeek.sessionsDone} of {data.thisWeek.target} sessions done
            {data.thisWeek.currentStreakWeeks > 0 &&
              ` · ${data.thisWeek.currentStreakWeeks}-week streak at target`}
          </p>
          {data.analytics && (
            <p className="text-white/60 text-sm mt-1">{data.analytics.nextMilestone}</p>
          )}
        </div>
      )}

      <div className={card}>
        <h3 className="text-lg font-bold text-white mb-3">Log a session</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <label className="block">
            <span className="text-white/60 text-sm">Program</span>
            <select
              className={inputCls}
              value={program}
              onChange={(e) => onProgramChange(e.target.value)}
            >
              {PROGRAMS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-white/60 text-sm">Session (e.g. Day 1)</span>
            {tplForProgram.length > 0 ? (
              <select
                className={inputCls}
                value={sessionLabel}
                onChange={(e) => onLabelChange(e.target.value)}
              >
                <option value="">Pick a session…</option>
                {tplForProgram.map((t) => (
                  <option key={t.id} value={t.session_label}>
                    {t.session_label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                className={inputCls}
                value={sessionLabel}
                onChange={(e) => setSessionLabel(e.target.value)}
                placeholder="Day 1"
              />
            )}
          </label>
        </div>
        {setDrafts.length === 0 && (
          <p className="text-white/60 text-sm mb-3">
            {tplForProgram.length > 0
              ? "Pick a session above and its exercises arrive with last session's weight pre-filled."
              : "No plan is set for this program yet — log what you did, exercise by exercise."}
          </p>
        )}
        {setDrafts.map((s) => (
          <div key={s.key} className="flex flex-wrap items-center gap-2 mb-2">
            <input
              className="flex-1 min-w-[120px] bg-black/40 border border-white/20 rounded-lg px-3 py-2 text-white placeholder-white/40"
              value={s.exercise}
              onChange={(e) => updateDraft(s.key, { exercise: e.target.value })}
              placeholder="Exercise"
            />
            <input
              className="w-20 bg-black/40 border border-white/20 rounded-lg px-2 py-2 text-white placeholder-white/40"
              value={s.reps}
              onChange={(e) => updateDraft(s.key, { reps: e.target.value })}
              placeholder="Reps"
              inputMode="numeric"
            />
            <input
              className="w-20 bg-black/40 border border-white/20 rounded-lg px-2 py-2 text-white placeholder-white/40"
              value={s.weight}
              onChange={(e) => updateDraft(s.key, { weight: e.target.value })}
              placeholder="lb"
              inputMode="decimal"
            />
            <button
              className={s.done ? "bg-green-600 text-white px-3 py-2 rounded-lg text-sm" : btnGhost}
              onClick={() => updateDraft(s.key, { done: !s.done })}
              type="button"
            >
              {s.done ? "Done ✓" : "Confirm"}
            </button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2 mt-3">
          <button className={btnGhost} onClick={addExerciseRow} type="button">
            + Exercise
          </button>
          {setDrafts.length > 0 && (
            <button
              className={btnGhost}
              onClick={() => {
                const last = setDrafts[setDrafts.length - 1];
                addSetRow(last.exercise_id, last.exercise);
              }}
              type="button"
            >
              + Set
            </button>
          )}
          <button className={btnPrimary} onClick={submitSession} disabled={saving} type="button">
            {saving ? "Saving…" : "Session done"}
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
          <label className="block">
            <span className="text-white/60 text-sm">Note (optional)</span>
            <input
              className={inputCls}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="How did it go?"
            />
          </label>
          <label className="block">
            <span className="text-white/60 text-sm">How I felt, 1–5 (optional)</span>
            <input
              className={inputCls}
              value={energy}
              onChange={(e) => setEnergy(e.target.value)}
              placeholder="1–5"
              inputMode="numeric"
            />
          </label>
          <label className="block">
            <span className="text-white/60 text-sm">Effort, 1–10 (optional)</span>
            <input
              className={inputCls}
              value={rpe}
              onChange={(e) => setRpe(e.target.value)}
              placeholder="1–10"
              inputMode="numeric"
            />
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className={card}>
          <h3 className="text-lg font-bold text-white mb-3">Weight</h3>
          <div className="flex gap-2 mb-3">
            <input
              className={inputCls}
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              placeholder="Weight (lb)"
              inputMode="decimal"
            />
            <button className={btnPrimary} onClick={submitWeight} type="button">
              Log weigh-in
            </button>
          </div>
          {data.recentWeights.length === 0 ? (
            <p className="text-white/60 text-sm">No weigh-ins yet.</p>
          ) : (
            <ul className="text-white/80 text-sm space-y-1">
              {data.recentWeights.slice(0, 5).map((w, i) => (
                <li key={i}>
                  {w.weighed_at.slice(0, 10)} — {w.weight_lb} lb
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={card}>
          <h3 className="text-lg font-bold text-white mb-3">Measurements (optional)</h3>
          <div className="flex flex-wrap gap-2 mb-3">
            <select className={inputCls} value={measureKind} onChange={(e) => setMeasureKind(e.target.value)}>
              {["waist", "hips", "chest", "upper arm", "thigh"].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <input
              className={inputCls}
              value={measureValue}
              onChange={(e) => setMeasureValue(e.target.value)}
              placeholder="Value"
              inputMode="decimal"
            />
            <select className={inputCls} value={measureUnit} onChange={(e) => setMeasureUnit(e.target.value)}>
              <option value="in">in</option>
              <option value="cm">cm</option>
            </select>
            <button className={btnPrimary} onClick={submitMeasurement} type="button">
              Log it
            </button>
          </div>
          {data.recentMeasurements.length === 0 ? (
            <p className="text-white/60 text-sm">No measurements yet — all optional.</p>
          ) : (
            <ul className="text-white/80 text-sm space-y-1">
              {data.recentMeasurements.slice(0, 5).map((m, i) => (
                <li key={i}>
                  {m.measured_at.slice(0, 10)} — {m.measurement}: {m.value} {m.unit}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className={card}>
        <h3 className="text-lg font-bold text-white mb-3">Macros — today (optional)</h3>
        <p className="text-white/60 text-sm mb-3">
          Tracking only — no targets, and the system never says what to eat.
        </p>
        <div className="flex flex-wrap gap-2 mb-3">
          <input className={inputCls} value={macroP} onChange={(e) => setMacroP(e.target.value)} placeholder="Protein (g)" inputMode="numeric" />
          <input className={inputCls} value={macroC} onChange={(e) => setMacroC(e.target.value)} placeholder="Carbs (g)" inputMode="numeric" />
          <input className={inputCls} value={macroF} onChange={(e) => setMacroF(e.target.value)} placeholder="Fat (g)" inputMode="numeric" />
          <button className={btnPrimary} onClick={submitMacros} type="button">
            Save today
          </button>
        </div>
        {data.recentMacros.length > 0 && (
          <ul className="text-white/80 text-sm space-y-1">
            {data.recentMacros.slice(0, 5).map((m, i) => (
              <li key={i}>
                {m.log_date} — P {m.protein_g ?? "–"}g · C {m.carbs_g ?? "–"}g · F {m.fat_g ?? "–"}g
                {m.calories_kcal !== null && ` · ${m.calories_kcal} kcal`}
              </li>
            ))}
          </ul>
        )}
      </div>

      {data.analytics ? (
        <div>
          <div className={card}>
            <h3 className="text-lg font-bold text-white mb-3">Getting stronger</h3>
            {data.analytics.weeklyVolume.length === 0 ? (
              <p className="text-white/60 text-sm">Log sessions and your weekly volume shows here.</p>
            ) : (
              <div className="space-y-2">
                {data.analytics.weeklyVolume.slice(-8).map((v) => (
                  <div key={v.weekMonday} className="flex items-center gap-2">
                    <span className="text-white/60 text-xs w-24">{v.weekMonday}</span>
                    <div
                      className="h-4 bg-royal-light rounded"
                      style={{ width: `${maxVol > 0 ? Math.max(2, (v.volumeLb / maxVol) * 100) : 0}%` }}
                    />
                    <span className="text-white/80 text-xs">{v.volumeLb.toLocaleString()} lb · {v.sets} sets</span>
                  </div>
                ))}
              </div>
            )}
            {data.analytics.personalRecords.length > 0 && (
              <div className="mt-4">
                <h4 className="text-white font-semibold mb-2">Your best sets</h4>
                <ul className="text-white/80 text-sm space-y-1">
                  {data.analytics.personalRecords.map((pr) => (
                    <li key={pr.exercise_id}>
                      {pr.exercise}: {pr.bestWeightLb} lb × {pr.bestReps} ({pr.date})
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className={card}>
            <h3 className="text-lg font-bold text-white mb-1">Weight trend</h3>
            <p className="text-white/60 text-sm mb-3">
              The line is your weigh-ins; the average smooths daily noise. The average shows
              only with 3 or more entries in the last 4 weeks.
            </p>
            {weightPoints.length === 0 ? (
              <p className="text-white/60 text-sm">No weigh-ins yet.</p>
            ) : (
              <ul className="text-white/80 text-sm space-y-1">
                {weightPoints.slice(-8).map((w) => (
                  <li key={w.date}>
                    {w.date} — {w.weight_lb} lb
                    {w.rollingAvgLb !== null && ` · 4-week average ${w.rollingAvgLb} lb`}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {data.analytics.statuses.length > 0 && (
            <div className={card}>
              <h3 className="text-lg font-bold text-white mb-3">Statuses you earned</h3>
              <ul className="text-white/80 text-sm space-y-1">
                {data.analytics.statuses.map((s) => (
                  <li key={s.milestone}>
                    {s.label} — {s.earnedDate}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.analytics.retestHistory.length > 0 && (
            <div className={card}>
              <h3 className="text-lg font-bold text-white mb-3">Retest history</h3>
              <ul className="text-white/80 text-sm space-y-1">
                {data.analytics.retestHistory.map((r, i) => (
                  <li key={i}>
                    {r.submitted_at.slice(0, 10)} — chair stands {r.chair_stands ?? "–"}
                    {r.carry_seconds !== null && ` · carry ${r.carry_seconds}s`}
                    {r.single_leg_stand_seconds !== null && ` · single-leg stand ${r.single_leg_stand_seconds}s`}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className={card}>
          <h3 className="text-lg font-bold text-white mb-1">Your progress, computed</h3>
          <p className="text-white/70 text-sm">
            Trends, personal records, streaks, and retest history are part of the top tier.
            Everything you log is yours to see and export either way.
          </p>
        </div>
      )}

      {data.recentSessions.length > 0 && (
        <div className={card}>
          <h3 className="text-lg font-bold text-white mb-3">Recent sessions</h3>
          <ul className="text-white/80 text-sm space-y-2">
            {data.recentSessions.slice(0, 5).map((s) => (
              <li key={s.id}>
                {s.logged_at.slice(0, 10)} — {s.program}
                {s.session_label ? ` · ${s.session_label}` : ""} · {s.sets.length} sets
                {s.full ? " · complete" : " · partial"}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
