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

const GLOW_COLORS: Record<string, string> = { red: "#dc2626", yellow: "#d97706", green: "#16a34a", none: "rgba(255,255,255,0.30)" };
const groupLabel = (id: MuscleGroupId) => MUSCLE_GROUPS.find((g) => g.id === id)?.label ?? id;

/** The human figure — one anatomical silhouette (head, neck, torso,
 *  arms with hands, pelvis, legs with feet), drawn once and mirrored.
 *  Muscle regions are ellipses/paths ON the figure, clipped to the
 *  silhouette so they read as parts of a person, never floating shapes. */
function SilhouetteShapes() {
  return (
    <>
      <ellipse cx="100" cy="30" rx="18" ry="23" />{/* head */}
      <rect x="91" y="48" width="18" height="18" rx="5" />{/* neck */}
      <path d="M64,74 C60,112 66,152 74,198 L78,240 C79,250 85,255 94,255 L106,255 C115,255 121,250 122,240 L126,198 C134,152 140,112 136,74 C118,62 82,62 64,74 Z" />{/* torso */}
      <g>{/* left arm: upper arm, forearm, hand */}
        <rect x="45" y="76" width="18" height="66" rx="9" transform="rotate(5 54 76)" />
        <rect x="39" y="140" width="16" height="62" rx="8" transform="rotate(3 47 140)" />
        <ellipse cx="44" cy="214" rx="8" ry="12" />
      </g>
      <g transform="translate(200 0) scale(-1 1)">{/* right arm, mirrored */}
        <rect x="45" y="76" width="18" height="66" rx="9" transform="rotate(5 54 76)" />
        <rect x="39" y="140" width="16" height="62" rx="8" transform="rotate(3 47 140)" />
        <ellipse cx="44" cy="214" rx="8" ry="12" />
      </g>
      <ellipse cx="100" cy="250" rx="31" ry="17" />{/* pelvis */}
      <circle cx="62" cy="80" r="11" /><circle cx="138" cy="80" r="11" />{/* shoulder joints */}
      <circle cx="47" cy="143" r="8" /><circle cx="153" cy="143" r="8" />{/* elbow joints */}
      <circle cx="83" cy="360" r="10" /><circle cx="117" cy="360" r="10" />{/* knee joints */}
      <rect x="70" y="246" width="25" height="118" rx="12" />{/* left thigh */}
      <rect x="105" y="246" width="25" height="118" rx="12" />{/* right thigh */}
      <rect x="73" y="356" width="20" height="126" rx="10" />{/* left shin */}
      <rect x="107" y="356" width="20" height="126" rx="10" />{/* right shin */}
      <ellipse cx="82" cy="492" rx="13" ry="7" />{/* left foot */}
      <ellipse cx="118" cy="492" rx="13" ry="7" />{/* right foot */}
    </>
  );
}

type RegionShape =
  | { kind: "ellipse"; cx: number; cy: number; rx: number; ry: number; rot?: number }
  | { kind: "rect"; x: number; y: number; w: number; h: number; r: number }
  | { kind: "path"; d: string };

const REGIONS: Record<"front" | "back", Partial<Record<MuscleGroupId, RegionShape[]>>> = {
  front: {
    shoulders: [{ kind: "ellipse", cx: 62, cy: 82, rx: 14, ry: 12 }, { kind: "ellipse", cx: 138, cy: 82, rx: 14, ry: 12 }],
    chest: [{ kind: "ellipse", cx: 85, cy: 117, rx: 13, ry: 10 }, { kind: "ellipse", cx: 115, cy: 117, rx: 13, ry: 10 }],
    biceps: [{ kind: "ellipse", cx: 51, cy: 112, rx: 8, ry: 22, rot: 7 }, { kind: "ellipse", cx: 149, cy: 112, rx: 8, ry: 22, rot: -7 }],
    forearms: [{ kind: "ellipse", cx: 44, cy: 170, rx: 7, ry: 22, rot: 4 }, { kind: "ellipse", cx: 156, cy: 170, rx: 7, ry: 22, rot: -4 }],
    grip: [{ kind: "ellipse", cx: 44, cy: 214, rx: 8, ry: 11 }, { kind: "ellipse", cx: 156, cy: 214, rx: 8, ry: 11 }],
    abs: [{ kind: "rect", x: 89, y: 128, w: 22, h: 60, r: 8 }],
    quads: [{ kind: "ellipse", cx: 83, cy: 308, rx: 13, ry: 46 }, { kind: "ellipse", cx: 117, cy: 308, rx: 13, ry: 46 }],
    calves: [{ kind: "ellipse", cx: 83, cy: 422, rx: 9, ry: 36 }, { kind: "ellipse", cx: 117, cy: 422, rx: 9, ry: 36 }],
  },
  back: {
    shoulders: [{ kind: "ellipse", cx: 62, cy: 82, rx: 14, ry: 12 }, { kind: "ellipse", cx: 138, cy: 82, rx: 14, ry: 12 }],
    triceps: [{ kind: "ellipse", cx: 51, cy: 112, rx: 8, ry: 22, rot: 7 }, { kind: "ellipse", cx: 149, cy: 112, rx: 8, ry: 22, rot: -7 }],
    forearms: [{ kind: "ellipse", cx: 44, cy: 170, rx: 7, ry: 22, rot: 4 }, { kind: "ellipse", cx: 156, cy: 170, rx: 7, ry: 22, rot: -4 }],
    grip: [{ kind: "ellipse", cx: 44, cy: 214, rx: 8, ry: 11 }, { kind: "ellipse", cx: 156, cy: 214, rx: 8, ry: 11 }],
    "upper-back": [{ kind: "path", d: "M74,86 L126,86 L119,118 L81,118 Z" }],
    "middle-back": [{ kind: "path", d: "M78,122 L122,122 L113,160 L87,160 Z" }],
    "lower-back": [{ kind: "rect", x: 88, y: 164, w: 24, h: 32, r: 6 }],
    glutes: [{ kind: "ellipse", cx: 85, cy: 246, rx: 14, ry: 13 }, { kind: "ellipse", cx: 115, cy: 246, rx: 14, ry: 13 }],
    hamstrings: [{ kind: "ellipse", cx: 83, cy: 310, rx: 13, ry: 44 }, { kind: "ellipse", cx: 117, cy: 310, rx: 13, ry: 44 }],
    calves: [{ kind: "ellipse", cx: 83, cy: 424, rx: 10, ry: 38 }, { kind: "ellipse", cx: 117, cy: 424, rx: 10, ry: 38 }],
  },
};

function BodyFigure({ view, summaries, selected, onSelect }: {
  view: "front" | "back";
  summaries: ReturnType<typeof muscleSummaries>;
  selected: MuscleGroupId | null;
  onSelect: (g: MuscleGroupId) => void;
}) {
  const byGroup = new Map(summaries.map((s) => [s.group, s]));
  const maxSets = Math.max(1, ...summaries.map((s) => s.totalSets));
  const regions = REGIONS[view];
  const clipId = `silhouette-${view}`;
  return (
    <figure style={{ margin: 0, flex: "1 1 200px", maxWidth: 300 }}>
      <figcaption style={{ textAlign: "center", fontSize: 16, fontWeight: 700, color: "#FFFFFF", marginBottom: 4, fontFamily: "var(--font-montserrat), sans-serif", textTransform: "uppercase", letterSpacing: 0.5 }}>
        {view === "front" ? "Front" : "Back"}
      </figcaption>
      <svg viewBox="0 0 200 510" style={{ width: "100%", display: "block", margin: "0 auto" }} role="img" aria-label={`Human body diagram, ${view} view — tap a muscle to see its exercises`}>
        <defs>
          <clipPath id={clipId}><SilhouetteShapes /></clipPath>
        </defs>
        <g fill="#454545"><SilhouetteShapes /></g>
        <g clipPath={`url(#${clipId})`}>
          {(Object.keys(regions) as MuscleGroupId[]).map((g) => {
            const sum = byGroup.get(g);
            const share = sum ? sum.totalSets / maxSets : 0;
            const glow = sum?.glow ?? "none";
            return (regions[g] ?? []).map((shape, i) => {
              const common = {
                fill: `rgba(65,105,225,${0.14 + share * 0.55})`,
                stroke: GLOW_COLORS[glow], strokeWidth: selected === g ? 4 : 3,
                style: { cursor: "pointer", filter: glow !== "none" ? `drop-shadow(0 0 5px ${GLOW_COLORS[glow]})` : undefined } as const,
                onClick: () => onSelect(g),
              };
              const title = <title>{groupLabel(g)} — {sum ? glowWords(glow) : "Not trained yet"}</title>;
              if (shape.kind === "ellipse") return <ellipse key={`${g}-${i}`} cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} transform={shape.rot ? `rotate(${shape.rot} ${shape.cx} ${shape.cy})` : undefined} {...common}>{title}</ellipse>;
              if (shape.kind === "rect") return <rect key={`${g}-${i}`} x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.r} {...common}>{title}</rect>;
              return <path key={`${g}-${i}`} d={shape.d} {...common}>{title}</path>;
            });
          })}
        </g>
        <g fill="none" stroke="rgba(255,255,255,0.20)" strokeWidth="1.5"><SilhouetteShapes /></g>
      </svg>
    </figure>
  );
}

const agoWords = (hours: number | null) =>
  hours === null ? "not trained yet" : hours < 1 ? "under an hour ago" : hours < 24 ? `${Math.round(hours)} hours ago` : `${Math.round(hours / 24)} day${Math.round(hours / 24) === 1 ? "" : "s"} ago`;

const setText = (s: ExerciseLog["sets"][number]) =>
  s.weightLb !== null && s.weightLb !== undefined
    ? `${s.weightLb} lb × ${s.reps ?? s.seconds ?? s.steps ?? ""}${s.seconds ? " sec" : s.steps ? " steps" : " reps"}`
    : s.seconds ? `${s.seconds} sec` : s.steps ? `${s.steps} steps` : `${s.reps} reps`;

/** Slot C (main panel) of the muscle tab, in the shared shell: focus
 *  reminder, the full human figure (front + back), the words list, and
 *  the selected muscle's detail. */
export function MuscleMain({ persona, logs, focus, onToggleFocus }: {
  persona: Persona;
  logs: ExerciseLog[];
  focus: MuscleGroupId[];
  onToggleFocus: (g: MuscleGroupId) => void;
}) {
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
  const history = selected ? muscleHistory(logs, selected, expanded ? null : 3) : [];
  const historyTotal = selected ? muscleHistory(logs, selected, null).length : 0;

  return (
    <div>
      <div style={S.toggleWrap} role="tablist" aria-label="Muscle tab view">
        <button style={rep === "visual" ? S.toggleBtnOn : S.toggleBtn} onClick={() => setRep("visual")}>Visual view</button>
        <button style={rep === "stats" ? S.toggleBtnOn : S.toggleBtn} onClick={() => setRep("stats")}>Stats view</button>
      </div>

      {reminderGroup && (
        <section style={{ ...S.card, background: "rgba(245,158,11,0.12)", borderColor: "#F59E0B" }} aria-label="Focus reminder">
          <p style={S.cardTitle}>Today trains your focus: {groupLabel(reminderGroup)}</p>
          <p style={{ ...S.line, margin: 0 }}>{CUE_PLACEHOLDER_TEXT}</p>
        </section>
      )}

      {rep === "visual" ? (
        <section style={S.card} aria-label="Your body diagram">
          <p style={S.cardTitle}>Your body — what you&rsquo;ve trained</p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <BodyFigure view="front" summaries={summaries} selected={selected} onSelect={setSelected} />
            <BodyFigure view="back" summaries={summaries} selected={selected} onSelect={setSelected} />
          </div>
          {selected && (
            <p style={{ ...S.line, textAlign: "center", margin: "8px 0 0" }}>
              <strong>{groupLabel(selected)}</strong> — {byGroup.get(selected) ? `${glowWords(byGroup.get(selected)!.glow)} · last trained ${agoWords(byGroup.get(selected)!.hoursSince)}` : "Not trained yet — ready when you are"}
            </p>
          )}
          <p style={{ ...S.small, textAlign: "center", marginBottom: 0 }}>
            Darker = trained more. The glow fades red → yellow → green → gone as a muscle rests — <strong>no glow means ready to train again</strong>. Tap a muscle on the body for its exercises. {GLOW_THRESHOLDS_LABEL}
          </p>
        </section>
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
              <div style={{ height: 10, background: "rgba(255,255,255,0.10)", borderRadius: 6 }}>
                <div style={{ height: 10, width: `${(s.totalSets / maxSets) * 100}%`, background: "#4169E1", borderRadius: 6 }} />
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
                {focus.includes(g.id) && <span style={{ ...S.chip, marginLeft: 6, background: "rgba(245,158,11,0.25)" }}>Your focus</span>}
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

    </div>
  );
}

/** Slot F (extras) of the muscle tab, below the shared stats + CTA
 *  panels: focus → side-plan offer (§12.1), goals (§11.7), retest
 *  surface (§12.3). */
export function MuscleExtras({ focus, goals, canHaveGoals, onSidePlanOffer, retestResults }: {
  focus: MuscleGroupId[];
  goals: FocusGoal[];
  canHaveGoals: boolean;
  onSidePlanOffer: () => void;
  retestResults: Record<string, { last: string; before: string }> | undefined;
}) {
  const gripPlan = PRODUCTION_CATALOG.byId.get("side-plan-grip");
  return (
    <div>
      {/* Focus → side-plan offer (§12.1): the grip worked example. */}
      {focus.includes("grip") && gripPlan && (
        <section style={{ ...S.card, borderColor: "#4169E1", background: "rgba(65,105,225,0.16)" }} aria-label="A plan for your focus">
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
              <div style={{ height: 12, background: "rgba(255,255,255,0.10)", borderRadius: 6 }}>
                <div style={{ height: 12, width: `${Math.round(g.progress * 100)}%`, background: "#10B981", borderRadius: 6 }} />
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
