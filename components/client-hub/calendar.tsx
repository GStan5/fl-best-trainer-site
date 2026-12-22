// Client hub — THE CALENDAR PANEL (classes design §11 + routine input
// §§3/9). A real month grid: day cells, class days marked, booked days
// filled, today ringed, selected day filled royal. It is the centrepiece
// of the classes and routine tabs — the first thing on the page after
// the summary strip — and the day panel (selected-day detail + today's
// weather/sunrise/sunset) hangs off it inside the same card.
import type { ReactNode } from "react";
import type { Booking, ClassSession, Persona, RoutineBlock } from "../../lib/client-hub/types";
import { S } from "./styles";
import { DayPanel } from "./panels";

/** Selected-day detail for classes mode: every session on the picked
 *  day, with the same actions as everywhere else (Save my spot / Cancel
 *  / Add a partner — one flow, §11.9). Seats are stated in words. */
export function ClassesDayDetail({ selected, sessions, bookings, personaId, onBook, onCancel, onAddPartner, onOpenBookingSheet }: {
  selected: string;
  sessions: ClassSession[];
  bookings: Booking[];
  personaId: string;
  onBook: (s: ClassSession) => void;
  onCancel: (b: Booking) => void;
  onAddPartner: (s: ClassSession) => void;
  onOpenBookingSheet: () => void;
}) {
  const d = new Date(`${selected}T12:00:00`);
  const daySessions = sessions.filter((s) => s.date === selected).sort((a, b) => a.startHour - b.startHour);
  return (
    <div style={{ borderTop: "1px solid rgba(255,255,255,0.12)", marginTop: 14, paddingTop: 12 }}>
      <p style={S.cardTitle}>{d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</p>
      {daySessions.length === 0 && (
        <p style={{ ...S.line, margin: 0 }}>No classes this day — classes run Tuesday, Thursday, and Saturday.</p>
      )}
      {daySessions.map((s) => {
        const selfBooking = bookings.find((b) => b.personaId === personaId && b.sessionId === s.id && b.status === "booked" && b.kind === "self");
        const guestBooking = bookings.find((b) => b.personaId === personaId && b.sessionId === s.id && b.status === "booked" && b.kind === "guest");
        const seatsLeft = s.cap - s.seatsTaken;
        return (
          <div key={s.id} style={{ padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
            <div style={{ fontSize: 18, fontWeight: 600 }}>
              {s.timeLabel} — {s.setLabel} · {s.classType} · with {s.instructor}
            </div>
            <div style={S.small}>
              {selfBooking ? "Booked — you're in" : seatsLeft > 0 ? `${seatsLeft} of ${s.cap} seats left` : "Class full — join the waitlist in the booking sheet"}
              {guestBooking ? ` · Guest seat held for ${guestBooking.guestName}` : ""}
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
              {selfBooking ? (
                <>
                  <button style={S.btn} onClick={() => onAddPartner(s)}>Add a partner</button>
                  <button style={S.btn} onClick={() => onCancel(selfBooking)}>Cancel</button>
                </>
              ) : (
                <button style={{ ...S.btnPrimary, width: "auto" }} onClick={() => (seatsLeft > 0 ? onBook(s) : onOpenBookingSheet())}>
                  {seatsLeft > 0 ? "Save my spot" : "Join waitlist"}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export const dateStrOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const todayStr = () => dateStrOf(new Date());

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const BLOCK_DOT: Record<string, string> = { training: "#4169E1", sleep: "#6366F1", rest: "#047857", planning: "#B45309" };

export function CalendarPanel({ cursor, onCursor, selected, onSelect, sessions, bookings, persona, blocks, mode, children }: {
  /** Month on show, as {y, m} with m 0-based. */
  cursor: { y: number; m: number };
  onCursor: (c: { y: number; m: number }) => void;
  selected: string;
  onSelect: (dateStr: string) => void;
  sessions: ClassSession[];
  bookings: Booking[];
  persona: Persona;
  blocks: RoutineBlock[];
  mode: "classes" | "routine";
  /** Selected-day detail (the day panel's content for the chosen day). */
  children?: ReactNode;
}) {
  const first = new Date(cursor.y, cursor.m, 1);
  const leadBlanks = (first.getDay() + 6) % 7; // Monday-start grid
  const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const monthLabel = first.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const today = todayStr();

  const sessionDates = new Set(sessions.map((s) => s.date));
  const bookedDates = new Set(
    bookings.filter((b) => b.personaId === persona.id && b.status === "booked").map((b) => sessions.find((s) => s.id === b.sessionId)?.date).filter(Boolean) as string[],
  );
  const blockKindsByDow = new Map<number, Set<string>>();
  if (mode === "routine") {
    for (const b of blocks) {
      if (b.personaId !== persona.id) continue;
      const set = blockKindsByDow.get(b.dayOffset) ?? new Set<string>();
      set.add(b.kind); blockKindsByDow.set(b.dayOffset, set);
    }
  }

  const cells: (string | null)[] = [
    ...Array.from({ length: leadBlanks }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => dateStrOf(new Date(cursor.y, cursor.m, i + 1))),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const stepMonth = (delta: number) => {
    const d = new Date(cursor.y, cursor.m + delta, 1);
    onCursor({ y: d.getFullYear(), m: d.getMonth() });
  };

  return (
    <section style={S.card} aria-label="Calendar">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
        <button style={{ ...S.btn, minWidth: 52, padding: "8px 0" }} onClick={() => stepMonth(-1)} aria-label="Previous month">‹</button>
        <h2 style={{ fontSize: 22, margin: 0, fontFamily: "var(--font-montserrat), sans-serif", color: "#FFFFFF", textAlign: "center" }}>{monthLabel}</h2>
        <button style={{ ...S.btn, minWidth: 52, padding: "8px 0" }} onClick={() => stepMonth(1)} aria-label="Next month">›</button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, marginBottom: 4 }} aria-hidden="true">
        {WEEKDAYS.map((d) => (
          <div key={d} style={{ textAlign: "center", fontSize: 14, fontWeight: 700, color: "rgba(255,255,255,0.6)", padding: "2px 0" }}>{d}</div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }} role="grid" aria-label={`Calendar for ${monthLabel}`}>
        {cells.map((ds, i) => {
          if (!ds) return <div key={`blank-${i}`} />;
          const dayNum = Number(ds.slice(8));
          const isToday = ds === today;
          const isSelected = ds === selected;
          const hasClass = sessionDates.has(ds);
          const isBooked = bookedDates.has(ds);
          const dow = (new Date(`${ds}T12:00:00`).getDay() + 6) % 7;
          const blockKinds = mode === "routine" ? [...(blockKindsByDow.get(dow) ?? [])] : [];
          return (
            <button
              key={ds}
              role="gridcell"
              aria-label={`${new Date(`${ds}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}${isToday ? ", today" : ""}${hasClass ? ", class day" : ""}${isBooked ? ", you are booked" : ""}`}
              aria-pressed={isSelected}
              onClick={() => onSelect(ds)}
              style={{
                minHeight: 54, borderRadius: 8, cursor: "pointer", padding: "4px 2px 5px",
                display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-start", gap: 3,
                background: isSelected ? "#4169E1" : isBooked ? "rgba(65,105,225,0.35)" : "rgba(255,255,255,0.05)",
                border: isToday && !isSelected ? "2px solid #6B8EF2" : "1px solid rgba(255,255,255,0.14)",
                color: "#FFFFFF",
              }}
            >
              <span style={{ fontSize: 17, fontWeight: isToday || isSelected ? 800 : 600, lineHeight: 1.1 }}>{dayNum}</span>
              <span style={{ display: "flex", gap: 3, minHeight: 8, alignItems: "center" }}>
                {hasClass && <span style={{ width: 8, height: 8, borderRadius: 999, background: isSelected ? "#fff" : "#6B8EF2" }} />}
                {isBooked && <span style={{ fontSize: 11, fontWeight: 800, color: isSelected ? "#fff" : "#34D399", lineHeight: 1 }}>✓</span>}
                {blockKinds.slice(0, 3).map((k) => (
                  <span key={k} style={{ width: 8, height: 8, borderRadius: 999, background: isSelected ? "#fff" : BLOCK_DOT[k] }} />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <p style={{ ...S.caption, margin: "10px 0 0" }}>
        <span style={{ color: "#6B8EF2", fontWeight: 800 }}>●</span> class day{"  "}
        <span style={{ color: "#34D399", fontWeight: 800 }}>✓</span> you&rsquo;re booked{"  "}
        {mode === "routine" && <><span style={{ color: "#818CF8", fontWeight: 800 }}>●</span> your routine blocks{"  "}</>}
        <span style={{ fontWeight: 700 }}>Ring</span> = today · <span style={{ fontWeight: 700 }}>Blue day</span> = the day picked below
      </p>

      {children}

      <div style={{ borderTop: "1px solid rgba(255,255,255,0.12)", marginTop: 14, paddingTop: 12 }}>
        <DayPanel bare selected={selected} />
      </div>
    </section>
  );
}
