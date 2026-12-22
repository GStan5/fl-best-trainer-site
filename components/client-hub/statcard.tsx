// Shareable stat card (§11.6) — the client's own numbers, postable.
// Instructor + class-type read from the DEMO model (production records
// don't hold those fields yet — §11.7 owed items). Gavin's star-rating
// question is NOT designed in (§11.6 — carried as his open question).
import { useState } from "react";
import { LOCATION_RECORD } from "../../lib/client-hub/config";
import { classTypeRatio, favouriteTime, instructorMajority } from "../../lib/client-hub/engine";
import type { ClassSession, Persona } from "../../lib/client-hub/types";
import { S } from "./styles";

export function StatCard({ persona, attendedSessions }: {
  persona: Persona; attendedSessions: ClassSession[];
}) {
  const [shared, setShared] = useState(false);
  const instructor = instructorMajority(attendedSessions);
  const ratio = classTypeRatio(attendedSessions);
  const fav = favouriteTime(attendedSessions);
  const shareText = `I've taken ${persona.classesAttended} classes with FL Best Trainer at ${LOCATION_RECORD.town}. Most of my classes were taught by ${instructor ?? "Gavin Stanifer"}, my favourite time is ${fav ?? "6:30 AM"}, and my training mix is ${ratio.map((r) => `${r.type} ×${r.count}`).join(", ")}.`;
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: "My FL Best Trainer numbers", text: shareText });
      else await navigator.clipboard.writeText(shareText);
      setShared(true);
    } catch { /* user closed the share sheet */ }
  };
  return (
    <section style={{ ...S.card, background: "#0A1A3F", color: "#FFFFFF", borderColor: "#0A1A3F" }} aria-label="Your shareable stat card">
      <p style={{ ...S.cardTitle, color: "#D5DDE9" }}>My FL Best Trainer numbers</p>
      <p style={{ fontSize: 34, fontWeight: 800, margin: "0 0 2px" }}>{persona.classesAttended} classes taken</p>
      <p style={{ fontSize: 16, margin: "2px 0" }}>Most of my classes taught by <strong>{instructor ?? "—"}</strong></p>
      <div style={{ margin: "10px 0" }}>
        {ratio.map((r) => (
          <div key={r.type} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <span style={{ width: 86, fontSize: 15 }}>{r.type}</span>
            <div style={{ flex: 1, height: 10, background: "#44403c", borderRadius: 5 }}>
              <div style={{ height: 10, width: `${(r.count / Math.max(1, persona.classesAttended)) * 100}%`, background: "#ffb52e", borderRadius: 5 }} />
            </div>
            <span style={{ fontSize: 15 }}>×{r.count}</span>
          </div>
        ))}
      </div>
      <p style={{ fontSize: 16, margin: "2px 0" }}>Favourite class time: <strong>{fav ?? "—"}</strong> · {LOCATION_RECORD.placeName}, {LOCATION_RECORD.town}</p>
      <button style={{ ...S.btn, marginTop: 10, background: "#ffb52e", borderColor: "#ffb52e", color: "#1c1917" }} onClick={share}>
        {shared ? "Shared — nice one!" : "Share my card"}
      </button>
      <p style={{ fontSize: 14, color: "#D5DDE9", margin: "8px 0 0" }}>DEMO card from demo data. (A star-rating element is not on this card — that idea is the owner's open question, §11.6.)</p>
    </section>
  );
}
