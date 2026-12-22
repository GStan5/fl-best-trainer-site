// Client hub — home panels: summary strip (§3.1), day panel (§11.1),
// personal stats (§11.2), dynamic CTA slot (§11.3), trainer-note line
// (§3.5 + §11.4 coupling).
import { useEffect, useState } from "react";
import { CLASS_FACTS, LOCATION_RECORD } from "../../lib/client-hub/config";
import { attendanceStreakWeeks, summaryStrip } from "../../lib/client-hub/engine";
import type { Booking, ClassSession, CtaVariant, Persona, TrainerNote } from "../../lib/client-hub/types";
import { S } from "./styles";

export function DemoBanner() {
  return <div style={S.demoBanner}>PREVIEW — DEMO DATA · Seeded demo clients only. Nothing here is a real record, and nothing touches the live site or the production database.</div>;
}

export function PersonaSwitcher({ personas, value, onChange }: {
  personas: Persona[]; value: string; onChange: (id: string) => void;
}) {
  return (
    <div style={{ marginBottom: 10, display: "flex", alignItems: "center", gap: 10 }}>
      <label style={{ ...S.small, flex: "0 0 auto" }} htmlFor="persona">Viewing as (demo client)</label>
      <select id="persona" style={{ ...S.select, flex: 1 }} value={value} onChange={(e) => onChange(e.target.value)}>
        {personas.map((p) => (
          <option key={p.id} value={p.id}>
            {p.fullName} — {p.kind === "class" ? "In-person class client" : p.kind === "pt" ? "Private training client" : "Online member"}{p.premium ? " · Premium" : ""}
          </option>
        ))}
      </select>
    </div>
  );
}

/** §3.1 summary strip — the only session number shown is the bookable one. */
export function SummaryStrip({ persona, bookings, sessions, onBuyMore }: {
  persona: Persona; bookings: Booking[]; sessions: Record<string, ClassSession>;
  onBuyMore: () => void;
}) {
  const strip = summaryStrip(persona, bookings, sessions, Date.now());
  return (
    <section style={{ ...S.card, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }} aria-label="Your classes at a glance">
      <div style={{ flex: "1 1 240px" }}>
        <p style={{ ...S.bigLine, fontSize: 20, margin: 0 }}>Next class: {strip.nextClassLabel}</p>
        <p style={{ ...S.line, margin: "2px 0 0" }}>
          {strip.bookable === 1 ? "You can book 1 more class" : `You can book ${strip.bookable} more classes`}
          {" · "}You have {strip.bookedCount} {strip.bookedCount === 1 ? "class" : "classes"} booked
        </p>
      </div>
      {strip.bookable > 0 ? (
        <button style={S.linkBtn} onClick={onBuyMore}>Buy more sessions</button>
      ) : (
        <button style={{ ...S.btnPrimary, width: "auto", flex: "0 0 auto" }} onClick={onBuyMore}>Buy more sessions</button>
      )}
    </section>
  );
}

interface WeatherState {
  tempNow: number; high: number; low: number; rainChance: number | null;
  sunrise: string; sunset: string; condition: string;
}

const WMO_WORDS: Record<number, string> = {
  0: "Clear sky", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Foggy", 48: "Foggy", 51: "Light drizzle", 53: "Drizzle", 55: "Drizzle",
  61: "Light rain", 63: "Rain", 65: "Heavy rain", 71: "Snow", 73: "Snow", 75: "Snow",
  80: "Rain showers", 81: "Rain showers", 82: "Heavy showers", 95: "Thunderstorm",
};

const fmtTime = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
};

/** §11.1 day panel — weather + sunrise/sunset for the location RECORD
 *  (config), fetched live from Open-Meteo (free, no key). On failure it
 *  says so plainly — it never invents numbers. Rendered `bare` inside
 *  the calendar card, under the selected day's detail: the heading names
 *  the selected day; the weather itself is today's (the only day a live
 *  forecast describes), and says so when another day is picked. */
export function DayPanel({ bare = false, selected }: { bare?: boolean; selected?: string }) {
  const [wx, setWx] = useState<WeatherState | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const { latitude, longitude, timezone } = LOCATION_RECORD;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
      `&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset` +
      `&timezone=${encodeURIComponent(timezone)}&forecast_days=1`;
    fetch(url).then((r) => r.json()).then((j) => {
      setWx({
        tempNow: Math.round(j.current.temperature_2m),
        high: Math.round(j.daily.temperature_2m_max[0]),
        low: Math.round(j.daily.temperature_2m_min[0]),
        rainChance: j.daily.precipitation_probability_max?.[0] ?? null,
        sunrise: j.daily.sunrise[0],
        sunset: j.daily.sunset[0],
        condition: WMO_WORDS[j.current.weather_code] ?? "—",
      });
    }).catch(() => setFailed(true));
  }, []);
  const selLabel = selected
    ? new Date(`${selected}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
    : null;
  const nowD = new Date();
  const todayLocal = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, "0")}-${String(nowD.getDate()).padStart(2, "0")}`;
  const isToday = selected ? selected === todayLocal : true;
  const inner = (
    <>
      <p style={S.cardTitle}>{selLabel ? `${selLabel} at ${LOCATION_RECORD.placeName}` : `Today at ${LOCATION_RECORD.placeName}`} · {LOCATION_RECORD.town}</p>
      {wx ? (
        <p style={{ ...S.line, margin: 0 }}>
          {isToday ? "" : "Today's weather: "}{wx.condition}, {wx.tempNow}°F (high {wx.high}°, low {wx.low}°)
          {wx.rainChance !== null && wx.rainChance > 0 ? ` · Chance of rain ${wx.rainChance}%` : " · No rain expected"}
          {" "}· Sunrise {fmtTime(wx.sunrise)} · Sunset {fmtTime(wx.sunset)}
        </p>
      ) : (
        <p style={{ ...S.line, margin: 0 }}>{failed ? "Weather is unavailable right now — the panel will retry next visit." : "Loading today's weather…"}</p>
      )}
    </>
  );
  return bare ? <div aria-label="Day panel">{inner}</div> : <section style={S.card} aria-label="Today at your class location">{inner}</section>;
}

/** §11.2 personal stats — only stats the records hold, each from the
 *  client's own bookings/workouts. */
export function StatsPanel({ persona, attendedSessions, sessionsLeft }: {
  persona: Persona; attendedSessions: ClassSession[]; sessionsLeft: number;
}) {
  const streak = attendanceStreakWeeks(attendedSessions, Date.now());
  const encouragement =
    streak >= 3 ? `You've trained ${streak} weeks in a row — that's how results stack up. Keep the streak alive.`
    : persona.classesAttended >= 10 ? `${persona.classesAttended} classes in — you're well past the hardest part, which is starting.`
    : "Every class you finish is one your future self thanks you for.";
  return (
    <section style={S.card} aria-label="Your numbers">
      <p style={S.cardTitle}>Your numbers</p>
      <div>
        <span style={S.chip}>{persona.classesAttended} classes attended</span>
        {streak > 0 && <span style={S.chip}>{streak}-week streak</span>}
        {persona.kind === "class" && <span style={S.chip}>{sessionsLeft} sessions left</span>}
      </div>
      <p style={{ ...S.line, marginBottom: 0 }}>{encouragement}</p>
    </section>
  );
}

/** §11.3 dynamic CTA slot — the SLIM panel: one row, same position on
 *  every tab (under "Your numbers"). One action, rotating tracked
 *  variants; the label reads as a sentence, the button is the action. */
export function CtaSlot({ variant, onAction }: {
  variant: CtaVariant; onAction: (v: CtaVariant) => void;
}) {
  return (
    <section style={{ ...S.card, borderColor: "#4169E1", background: "rgba(65,105,225,0.16)", padding: "14px 20px" }} aria-label="For you">
      <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 260px" }}>
          <p style={{ ...S.line, margin: 0, fontWeight: 600 }}>{variant.label}</p>
          {variant.sub && <p style={{ ...S.small, margin: "2px 0 0" }}>{variant.sub}</p>}
        </div>
        <button style={{ ...S.btnPrimary, width: "auto", flex: "0 0 auto" }} onClick={() => onAction(variant)}>Go</button>
      </div>
      <p style={{ ...S.caption, margin: "8px 0 0" }}>Piece {variant.pieceId} · DEMO tracking (shown/clicked/completed counted per variant)</p>
    </section>
  );
}

/** §3.5 trainer-note signal line + §11.4 CTA coupling: a note carrying a
 *  CTA target points the client at the slot's action. */
export function NoteLine({ note, onOpen }: { note: TrainerNote; onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      style={{ ...S.card, width: "100%", textAlign: "left", cursor: "pointer", borderColor: "#f59e0b", background: "rgba(245,158,11,0.12)", padding: "12px 18px" }}
      aria-label="New note from your trainer"
    >
      <span style={{ fontSize: 17, fontWeight: 700 }}>New note from your trainer</span>
      <span style={{ ...S.small, display: "block" }}>{note.classDateLabel} — tap to read{note.ctaTarget ? " and see the action it points to" : ""}</span>
    </button>
  );
}

export { CLASS_FACTS };
