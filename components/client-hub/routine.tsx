// Routine mode (routine input §§2/9) — the same calendar panel carrying
// the client's own routine blocks: training, sleep, rest, planning (the
// routine model's pillars as block kinds — the model itself is owed
// design, §2; the block kinds are its recorded parts).
import { useState } from "react";
import type { Booking, ClassSession, Persona, RoutineBlock, RoutineBlockKind } from "../../lib/client-hub/types";
import { S } from "./styles";

const KIND_STYLE: Record<RoutineBlockKind, { bg: string; label: string }> = {
  training: { bg: "#dbeafe", label: "Training" },
  sleep: { bg: "#e0e7ff", label: "Sleep" },
  rest: { bg: "#dcfce7", label: "Rest" },
  planning: { bg: "#fef3c7", label: "Planning" },
};
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function RoutineWeek({ persona, blocks, bookings, sessions, onAddBlock }: {
  persona: Persona;
  blocks: RoutineBlock[];
  bookings: Booking[];
  sessions: Record<string, ClassSession>;
  onAddBlock: (b: RoutineBlock) => void;
}) {
  const [kind, setKind] = useState<RoutineBlockKind>("training");
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(1);
  const [time, setTime] = useState("7:00 AM");
  // Class bookings also land on this calendar (§9.1 — one surface): map a
  // booked session's weekday to a day offset.
  const classByDay = new Map<number, ClassSession[]>();
  for (const b of bookings) {
    if (b.personaId !== persona.id || b.status !== "booked") continue;
    const s = sessions[b.sessionId];
    if (!s) continue;
    const dow = new Date(`${s.date}T12:00:00`).getDay();
    const off = (dow + 6) % 7;
    classByDay.set(off, [...(classByDay.get(off) ?? []), s]);
  }
  const add = () => {
    if (!title.trim()) return;
    onAddBlock({ id: `rb-${Date.now()}`, personaId: persona.id, kind, title: title.trim(), dayOffset: day, timeLabel: time });
    setTitle("");
  };
  return (
    <div>
      {DAYS.map((d, off) => {
        const dayBlocks = blocks.filter((b) => b.personaId === persona.id && b.dayOffset === off);
        const dayClasses = classByDay.get(off) ?? [];
        if (!dayBlocks.length && !dayClasses.length) return null;
        return (
          <section key={d} style={S.card} aria-label={`${d} routine`}>
            <p style={S.cardTitle}>{d}</p>
            {dayClasses.map((s) => (
              <p key={s.id} style={{ ...S.line, margin: "4px 0" }}>
                <span style={{ ...S.chip, background: "#fee2e2" }}>Class</span>
                {s.timeLabel} — {s.setLabel} class ({s.classType})
              </p>
            ))}
            {dayBlocks.map((b) => (
              <p key={b.id} style={{ ...S.line, margin: "4px 0" }}>
                <span style={{ ...S.chip, background: KIND_STYLE[b.kind].bg }}>{KIND_STYLE[b.kind].label}</span>
                {b.timeLabel} — {b.title}
              </p>
            ))}
          </section>
        );
      })}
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
    </div>
  );
}
