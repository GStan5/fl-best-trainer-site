// Routine mode (routine input §§2/9) — the SAME calendar panel as the
// classes tab, carrying the client's own routine blocks (training,
// sleep, rest, planning — the routine model's pillars as block kinds;
// the model itself is owed design, §2) plus their class bookings. The
// picked day's detail sits under the grid, inside the calendar card.
import { useState } from "react";
import type { Booking, ClassSession, Persona, RoutineBlock, RoutineBlockKind } from "../../lib/client-hub/types";
import { S } from "./styles";

const KIND_STYLE: Record<RoutineBlockKind, { bg: string; label: string }> = {
  training: { bg: "rgba(65,105,225,0.35)", label: "Training" },
  sleep: { bg: "rgba(99,102,241,0.35)", label: "Sleep" },
  rest: { bg: "rgba(16,185,129,0.30)", label: "Rest" },
  planning: { bg: "rgba(245,158,11,0.30)", label: "Planning" },
};
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Selected-day detail for routine mode: the day's routine blocks
 *  (blocks recur weekly by weekday) + any class booked on that date. */
export function RoutineDayDetail({ persona, blocks, bookings, sessions, selected }: {
  persona: Persona;
  blocks: RoutineBlock[];
  bookings: Booking[];
  sessions: Record<string, ClassSession>;
  selected: string;
}) {
  const d = new Date(`${selected}T12:00:00`);
  const dow = (d.getDay() + 6) % 7;
  const dayBlocks = blocks.filter((b) => b.personaId === persona.id && b.dayOffset === dow);
  const dayClasses = bookings
    .filter((b) => b.personaId === persona.id && b.status === "booked")
    .map((b) => sessions[b.sessionId])
    .filter((s) => s && s.date === selected);
  return (
    <div style={{ borderTop: "1px solid rgba(255,255,255,0.12)", marginTop: 14, paddingTop: 12 }}>
      <p style={S.cardTitle}>{d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })} — your routine</p>
      {dayClasses.map((s) => (
        <p key={s.id} style={{ ...S.line, margin: "4px 0" }}>
          <span style={{ ...S.chip, background: "rgba(239,68,68,0.30)" }}>Class</span>
          {s.timeLabel} — {s.setLabel} class ({s.classType})
        </p>
      ))}
      {dayBlocks.map((b) => (
        <p key={b.id} style={{ ...S.line, margin: "4px 0" }}>
          <span style={{ ...S.chip, background: KIND_STYLE[b.kind].bg }}>{KIND_STYLE[b.kind].label}</span>
          {b.timeLabel} — {b.title}
        </p>
      ))}
      {!dayBlocks.length && !dayClasses.length && (
        <p style={{ ...S.line, margin: 0 }}>Nothing on this day yet — add a block below and it lands here every week.</p>
      )}
    </div>
  );
}

/** Slot F extra for routine mode: the add-a-block form. */
export function RoutineAddForm({ persona, onAddBlock }: {
  persona: Persona;
  onAddBlock: (b: RoutineBlock) => void;
}) {
  const [kind, setKind] = useState<RoutineBlockKind>("training");
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(1);
  const [time, setTime] = useState("7:00 AM");
  const add = () => {
    if (!title.trim()) return;
    onAddBlock({ id: `rb-${Date.now()}`, personaId: persona.id, kind, title: title.trim(), dayOffset: day, timeLabel: time });
    setTitle("");
  };
  return (
    <section style={S.card} aria-label="Add to your routine">
      <p style={S.cardTitle}>Add to your routine</p>
      <div style={{ display: "grid", gap: 8 }}>
        <select style={S.select} value={kind} onChange={(e) => setKind(e.target.value as RoutineBlockKind)} aria-label="Block kind">
          <option value="training">Training</option>
          <option value="sleep">Sleep</option>
          <option value="rest">Rest</option>
          <option value="planning">Planning</option>
        </select>
        <input style={S.input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What goes on the calendar?" aria-label="Block title" />
        <div style={{ display: "flex", gap: 8 }}>
          <select style={S.select} value={day} onChange={(e) => setDay(Number(e.target.value))} aria-label="Day">
            {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
          <input style={S.input} value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" />
        </div>
        <button style={S.btnDark} onClick={add}>Add block</button>
      </div>
      <p style={{ ...S.small, marginBottom: 0, marginTop: 8 }}>
        A routine rests on schedule, sleep, rest, and planning — not just workouts (§2). The full routine model is still being designed; these are its four parts, on your calendar today.
      </p>
    </section>
  );
}
