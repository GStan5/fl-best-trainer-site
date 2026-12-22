// Premium muscle tab (routine input §11) — body diagram with trained-most
// shading + recovery glow (§13), per-muscle detail (§11.2), stats view
// (§11.6), focus + goals coaching layer (§11.7), focus → side-plan offer
// (§12.1), retest surface (§12.3).
import { useMemo, useState } from "react";
import { GLOW_THRESHOLDS_LABEL, MUSCLE_GROUPS } from "../../lib/client-hub/config";
import {
  CUE_PLACEHOLDER_TEXT, RETEST_MEASURES, focusReminderForDay, glowWords,
  muscleHistory, muscleSummaries,
} from "../../lib/client-hub/engine";
import { MUSCLE_MAP_DRAFT_LABEL } from "../../lib/client-hub/muscle-map";
import { PRODUCTION_CATALOG } from "../../lib/side-plan-shelf/production-catalog";
import type { ExerciseLog, FocusGoal, MuscleGroupId, Persona } from "../../lib/client-hub/types";
import { S } from "./styles";

const GLOW_COLORS: Record<string, string> = { red: "#dc2626", yellow: "#d97706", green: "#16a34a", none: "#d6d3d1" };
const groupLabel = (id: MuscleGroupId) => MUSCLE_GROUPS.find((g) => g.id === id)?.label ?? id;

/** Region shapes per view. Front and back share the limb layout. */
const REGIONS: Record<"front" | "back", Partial<Record<MuscleGroupId, [number, number, number, number][]>>> = {
  front: {
    shoulders: [[58, 80, 17, 10], [142, 80, 17, 10]],
    chest: [[100, 94, 31, 14]],
    biceps: [[44, 122, 9, 22], [156, 122, 9, 22]],
    forearms: [[38, 170, 8, 20], [162, 170, 8, 20]],
    grip: [[36, 208, 9, 9], [164, 208, 9, 9]],
    abs: [[100, 138, 20, 22]],
    quads: [[82, 252, 14, 34], [118, 252, 14, 34]],
    calves: [[82, 332, 10, 24], [118, 332, 10, 24]],
  },
  back: {
    shoulders: [[58, 80, 17, 10], [142, 80, 17, 10]],
    triceps: [[44, 122, 9, 22], [156, 122, 9, 22]],
    forearms: [[38, 170, 8, 20], [162, 170, 8, 20]],
    grip: [[36, 208, 9, 9], [164, 208, 9, 9]],
    "upper-back": [[100, 90, 32, 12]],
    "middle-back": [[100, 118, 26, 14]],
    "lower-back": [[100, 148, 20, 12]],
    glutes: [[84, 208, 17, 12], [116, 208, 17, 12]],
    hamstrings: [[82, 256, 14, 32], [118, 256, 14, 32]],
    calves: [[82, 332, 10, 24], [118, 332, 10, 24]],
  },
};

function BodyDiagram({ view, summaries, selected, onSelect }: {
  view: "front" | "back";
  summaries: ReturnType<typeof muscleSummaries>;
  selected: MuscleGroupId | null;
  onSelect: (g: MuscleGroupId) => void;
}) {
  const byGroup = new Map(summaries.map((s) => [s.group, s]));
  const maxSets = Math.max(1, ...summaries.map((s) => s.totalSets));
  const regions = REGIONS[view];
  return (
    <svg viewBox="0 0 200 400" style={{ width: "100%", maxWidth: 300, display: "block", margin: "0 auto" }} role="img" aria-label={`Body diagram, ${view} view`}>
      {/* silhouette */}
      <g fill="#e7e5e4">
        <circle cx="100" cy="26" r="16" />
        <rect x="66" y="58" width="68" height="118" rx="26" />
        <rect x="30" y="66" width="16" height="140" rx="8" />
        <rect x="154" y="66" width="16" height="140" rx="8" />
        <rect x="70" y="176" width="24" height="180" rx="11" />
        <rect x="106" y="176" width="24" height="180" rx="11" />
      </g>
      {(Object.keys(regions) as MuscleGroupId[]).map((g) => {
        const sum = byGroup.get(g);
        const share = sum ? sum.totalSets / maxSets : 0;
        const glow = sum?.glow ?? "none";
        return (regions[g] ?? []).map(([cx, cy, rx, ry], i) => (
          <ellipse
            key={`${g}-${i}`} cx={cx} cy={cy} rx={rx} ry={ry}
            fill={`rgba(29,78,216,${0.12 + share * 0.55})`}
            stroke={GLOW_COLORS[glow]} strokeWidth={selected === g ? 4 : 3}
            style={{ cursor: "pointer", filter: glow !== "none" ? `drop-shadow(0 0 5px ${GLOW_COLORS[glow]})` : undefined }}
            onClick={() => onSelect(g)}
          >
            <title>{groupLabel(g)} — {sum ? glowWords(glow) : "Not trained yet"}</title>
          </ellipse>
        ));
      })}
    </svg>
  );
}

const agoWords = (hours: number | null) =>
  hours === null ? "not trained yet" : hours < 1 ? "under an hour ago" : hours < 24 ? `${Math.round(hours)} hours ago` : `${Math.round(hours / 24)} day${Math.round(hours / 24) === 1 ? "" : "s"} ago`;

const setText = (s: ExerciseLog["sets"][number]) =>
  s.weightLb !== null && s.weightLb !== undefined
    ? `${s.weightLb} lb × ${s.reps ?? s.seconds ?? s.steps ?? ""}${s.seconds ? " sec" : s.steps ? " steps" : " reps"}`
    : s.seconds ? `${s.seconds} sec` : s.steps ? `${s.steps} steps` : `${s.reps} reps`;

export function MuscleTab({ persona, logs, focus, onToggleFocus, goals, canHaveGoals, onSidePlanOffer, retestResults }: {
  persona: Persona;
  logs: ExerciseLog[];
  focus: MuscleGroupId[];
  onToggleFocus: (g: MuscleGroupId) => void;
  goals: FocusGoal[];
  canHaveGoals: boolean;
  onSidePlanOffer: () => void;
  retestResults: Record<string, { last: string; before: string }> | undefined;
}) {
  const [view, setView] = useState<"front" | "back">("front");
  const [rep, setRep] = useState<"visual" | "stats">("visual");
  const [selected, setSelected] = useState<MuscleGroupId | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [savedNotes, setSavedNotes] = useState<Record<string, string>>({});
  const now = Date.now();
  const summaries = useMemo(() => muscleSummaries(logs, now), [logs, now]);
  const byGroup = new Map(summaries.map((s) => [s.group, s]));
  const maxSets = Math.max(1, ...summaries.map((s) => s.totalSets));

  const todaysGroups = useMemo(() => {
    const recent = logs.filter((l) => now - new Date(l.at).getTime() < 24 * 3600_000);
    const gs = new Set<MuscleGroupId>();
    for (const s of muscleSummaries(recent, now)) gs.add(s.group);
    return [...gs];
  }, [logs, now]);
  const reminderGroup = focusReminderForDay(focus, todaysGroups);
  const gripPlan = PRODUCTION_CATALOG.byId.get("side-plan-grip");
  const history = selected ? muscleHistory(logs, selected, expanded ? null : 3) : [];
  const historyTotal = selected ? muscleHistory(logs, selected, null).length : 0;

  return (
    <div>
      <div style={S.toggleWrap} role="tablist" aria-label="Muscle tab view">
        <button style={rep === "visual" ? S.toggleBtnOn : S.toggleBtn} onClick={() => setRep("visual")}>Visual view</button>
        <button style={rep === "stats" ? S.toggleBtnOn : S.toggleBtn} onClick={() => setRep("stats")}>Stats view</button>
      </div>

      {reminderGroup && (
        <section style={{ ...S.card, background: "#fffbeb", borderColor: "#f59e0b" }} aria-label="Focus reminder">
          <p style={S.cardTitle}>Today trains your focus: {groupLabel(reminderGroup)}</p>
          <p style={{ ...S.line, margin: 0 }}>{CUE_PLACEHOLDER_TEXT}</p>
        </section>
      )}

      {rep === "visual" ? (
        <>
          <div style={S.toggleWrap}>
            <button style={view === "front" ? S.toggleBtnOn : S.toggleBtn} onClick={() => setView("front")}>Front</button>
            <button style={view === "back" ? S.toggleBtnOn : S.toggleBtn} onClick={() => setView("back")}>Back</button>
          </div>
          <BodyDiagram view={view} summaries={summaries} selected={selected} onSelect={setSelected} />
          <p style={{ ...S.small, textAlign: "center" }}>
            Darker = trained more. The glow fades red → yellow → green → gone as a muscle rests — <strong>no glow means ready to train again</strong>. {GLOW_THRESHOLDS_LABEL}
          </p>
        </>
      ) : (
        <section style={S.card} aria-label="Stats by muscle group">
          <p style={S.cardTitle}>Progress by muscle group</p>
          <p style={S.line}>{logs.length} workouts logged · {summaries.reduce((a, s) => a + s.totalSets, 0)} sets across {summaries.length} muscle groups</p>
          {summaries.map((s) => (
            <div key={s.group} style={{ marginBottom: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16 }}>
                <span style={{ fontWeight: 600 }}>{groupLabel(s.group)}</span>
                <span>{s.totalSets} sets · {glowWords(s.glow).toLowerCase()}</span>
              </div>
              <div style={{ height: 10, background: "#f5f5f4", borderRadius: 6 }}>
                <div style={{ height: 10, width: `${(s.totalSets / maxSets) * 100}%`, background: "#1d4ed8", borderRadius: 6 }} />
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Every group, in words — the glow's backup channel (§13.4). */}
      <section style={S.card} aria-label="Muscle groups in words">
        <p style={S.cardTitle}>All muscle groups</p>
        {MUSCLE_GROUPS.map((g) => {
          const s = byGroup.get(g.id);
          return (
            <div key={g.id} style={S.rowItem}>
              <div>
                <span style={{ fontSize: 16, fontWeight: 600 }}>{g.label}</span>
                <span style={S.small}> — {s ? `${glowWords(s.glow)} · last trained ${agoWords(s.hoursSince)} · ${s.totalSets} sets` : "Not trained yet — ready when you are"}</span>
                {focus.includes(g.id) && <span style={{ ...S.chip, marginLeft: 6, background: "#fef3c7" }}>Your focus</span>}
              </div>
              <button style={S.btn} onClick={() => setSelected(g.id)}>See exercises</button>
            </div>
          );
        })}
      </section>

      {selected && (
        <section style={S.card} aria-label={`${groupLabel(selected)} detail`}>
          <p style={S.cardTitle}>{groupLabel(selected)} — your exercises</p>
          {history.length === 0 && <p style={S.line}>No exercises logged for this group yet.</p>}
          {history.map((h, i) => (
            <div key={i} style={S.rowItem}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{h.log.exerciseName}</div>
                <div style={S.small}>
                  {new Date(h.log.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })},{" "}
                  {new Date(h.log.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} ·{" "}
                  {h.log.sets.map(setText).join(" · ")}
                </div>
              </div>
              <span style={S.chip}>{h.relation === "primary" ? "Mainly targets this muscle" : "Part of it"}</span>
            </div>
          ))}
          {historyTotal > 3 && (
            <button style={S.linkBtn} onClick={() => setExpanded(!expanded)}>
              {expanded ? "Show just the last 3" : `Show all ${historyTotal} exercises for this muscle`}
            </button>
          )}
          <p style={{ ...S.small, marginTop: 6 }}>{MUSCLE_MAP_DRAFT_LABEL}</p>
          <label style={{ ...S.small, display: "block", margin: "10px 0 4px" }} htmlFor="focus-note">Your focus note for {groupLabel(selected).toLowerCase()}</label>
          <textarea id="focus-note" style={S.textarea} value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="What do you want to focus on here?" />
          {savedNotes[selected] && <p style={S.small}>Saved note: “{savedNotes[selected]}”</p>}
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <button style={S.btn} onClick={() => { if (noteDraft.trim()) { setSavedNotes({ ...savedNotes, [selected]: noteDraft.trim() }); setNoteDraft(""); } }}>Save note</button>
            <button style={S.btn} onClick={() => onToggleFocus(selected)}>
              {focus.includes(selected) ? "Remove as a focus area" : "Mark as a focus area"}
            </button>
          </div>
        </section>
      )}

      {/* Focus → side-plan offer (§12.1): the grip worked example. */}
      {focus.includes("grip") && gripPlan && (
        <section style={{ ...S.card, borderColor: "#1d4ed8", background: "#eff6ff" }} aria-label="A plan for your focus">
          <p style={S.cardTitle}>For your grip focus</p>
          <p style={{ ...S.bigLine, fontSize: 19 }}>{gripPlan.name ?? gripPlan.working_name}</p>
          <p style={S.line}>{gripPlan.problem}</p>
          <p style={S.small}>Side plan: $249, or $149 with premium. Buying it adds grip exercises — and focus modifications to exercises you already do — to your program. (Cue modifications are Gavin's own in-class cues; those slots are marked placeholders until his cue library lands.)</p>
          <button style={S.btnPrimary} onClick={onSidePlanOffer}>Add the grip plan — DEMO purchase</button>
          <p style={{ ...S.small, marginBottom: 0 }}>Tracked piece HUB-SP-GRIP · shown/clicked/bought counted (§12.1).</p>
        </section>
      )}

      {/* Goals (§11.7) — PT + online only; the matrix is enforced by the page. */}
      <section style={S.card} aria-label="Your goals">
        <p style={S.cardTitle}>Focus goals</p>
        {canHaveGoals ? (
          goals.length ? goals.map((g) => (
            <div key={g.group} style={{ marginBottom: 10 }}>
              <p style={{ ...S.line, margin: "0 0 2px" }}><strong>{groupLabel(g.group)}:</strong> {g.goalText}</p>
              <div style={{ height: 12, background: "#f5f5f4", borderRadius: 6 }}>
                <div style={{ height: 12, width: `${Math.round(g.progress * 100)}%`, background: "#15803d", borderRadius: 6 }} />
              </div>
              <p style={{ ...S.small, margin: "4px 0 0" }}>{Math.round(g.progress * 100)}% there · Next step: {g.nextStep}</p>
            </div>
          )) : <p style={S.line}>No goals yet — mark a focus area above and set the goal you want to chase.</p>
        ) : (
          <p style={S.line}>Goals and the coaching layer come with private training and the online program. The diagram above is yours either way — class clients train every group on it in class.</p>
        )}
      </section>

      {/* Retest surface (§12.3): real measures + owed placeholders. */}
      <section style={S.card} aria-label="Retest — measure your progress">
        <p style={S.cardTitle}>Retest — the numbers the diagram can't show</p>
        {RETEST_MEASURES.map((m) => {
          const r = retestResults?.[m.id];
          return (
            <div key={m.id} style={S.rowItem}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{m.name}</div>
                {m.status === "real"
                  ? <div style={S.small}>{r ? `Last: ${r.last} · Before: ${r.before} — improving` : "No result logged yet — your next retest sets the baseline."}</div>
                  : <div style={S.small}>{m.note}</div>}
              </div>
              <span style={S.chip}>{m.status === "real" ? "Measured" : "Definition owed"}</span>
            </div>
          );
        })}
        <p style={{ ...S.small, marginBottom: 0 }}>In-person clients can run these at home to check their results between classes (§12.3).</p>
      </section>
    </div>
  );
}
