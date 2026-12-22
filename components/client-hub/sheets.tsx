// Client hub — the slide-up sheet family (one pattern, two uses — routine
// input §10.5): the BOOKING sheet (act) and the LEARN-MORE sheet (read).
// Mechanics per §10.4: ~80% height, a message at the top, an OBVIOUS
// minimize button, and per-mode saved scroll position for learn-more.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CLASS_FACTS, LOCATION_RECORD } from "../../lib/client-hub/config";
import type { Booking, ClassSession, Partner, Persona, TrainerNote } from "../../lib/client-hub/types";
import { S } from "./styles";

export function Sheet({ message, onMinimize, children, savedScrollTop, onSaveScrollTop }: {
  message: string;
  onMinimize: () => void;
  children: ReactNode;
  savedScrollTop?: number;
  onSaveScrollTop?: (top: number) => void;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (bodyRef.current && savedScrollTop) bodyRef.current.scrollTop = savedScrollTop;
    // restore once on open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const close = () => {
    if (bodyRef.current && onSaveScrollTop) onSaveScrollTop(bodyRef.current.scrollTop);
    onMinimize();
  };
  return (
    <>
      <div style={S.sheetBackdrop} onClick={close} />
      <div style={S.sheet} role="dialog" aria-modal="true" aria-label={message}>
        <div style={S.sheetHead}>
          <p style={S.sheetMsg}>{message}</p>
          <button style={S.minimizeBtn} onClick={close} aria-label="Minimize this panel">▼ Minimize — slide back down</button>
        </div>
        <div style={S.sheetBody} ref={bodyRef}>{children}</div>
      </div>
    </>
  );
}

const seatsWords = (s: ClassSession) => {
  const left = Math.max(0, s.cap - s.seatsTaken);
  return left === 0 ? "Class full" : left === 1 ? "1 seat left" : `${left} seats left`;
};
const dayLabel = (dateStr: string) =>
  new Date(`${dateStr}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

/** Booking sheet content (§3.3): the six weekly sessions with seats-left
 *  words; one tap books; booked rows offer cancel + add-a-partner (§11.9 —
 *  the same partner flow as everywhere). Primary action name per D1's
 *  ruling: "Save my spot". */
export function BookingSheetContent({ sessions, bookings, personaId, onBook, onCancel, onAddPartner }: {
  sessions: ClassSession[]; bookings: Booking[]; personaId: string;
  onBook: (s: ClassSession) => void; onCancel: (b: Booking) => void;
  onAddPartner: (s: ClassSession) => void;
}) {
  const mine = bookings.filter((b) => b.personaId === personaId);
  const upcoming = sessions.filter((s) => new Date(`${s.date}T12:00:00`).getTime() >= Date.now() - 12 * 3600_000);
  const byDay = new Map<string, ClassSession[]>();
  for (const s of upcoming.slice(0, 14)) {
    byDay.set(s.date, [...(byDay.get(s.date) ?? []), s]);
  }
  return (
    <div>
      <p style={S.line}>Pick your class — one tap saves your spot.</p>
      {[...byDay.entries()].map(([date, daySessions]) => (
        <div key={date}>
          <p style={{ ...S.cardTitle, marginTop: 14 }}>{dayLabel(date)}</p>
          {daySessions.map((s) => {
            const selfBooking = mine.find((b) => b.sessionId === s.id && b.kind === "self" && b.status === "booked");
            const full = s.seatsTaken >= s.cap;
            return (
              <div key={s.id} style={S.rowItem}>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 600 }}>{s.timeLabel} — {s.setLabel} · {s.classType}</div>
                  <div style={S.small}>{seatsWords(s)} · {LOCATION_RECORD.placeName}</div>
                  {selfBooking && <div style={{ fontSize: 16, fontWeight: 700, color: "#34D399" }}>Booked — you're in</div>}
                </div>
                {selfBooking ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <button style={S.btn} onClick={() => onAddPartner(s)}>Add a partner</button>
                    <button style={S.btn} onClick={() => onCancel(selfBooking)}>Cancel this class</button>
                  </div>
                ) : (
                  <button style={{ ...S.btn, minHeight: 52 }} disabled={full} onClick={() => onBook(s)}>
                    {full ? "Class full — join waitlist" : "Save my spot"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Buy-more sheet (§3.4): class packages only, figures computed from the
 *  package price + the online fee rule — one state's figures only. */
export function BuyMoreContent({ onBuy }: { onBuy: (kind: "single" | "tenpack") => void }) {
  const f = CLASS_FACTS;
  const onlineTotal = f.tenPackPrice + f.tenPackOnlineFee;
  const perSession = onlineTotal / 10;
  const save = f.singlePrice * 10 - onlineTotal;
  return (
    <div>
      <p style={S.line}>Class packages — the same prices as the classes page.</p>
      <div style={S.rowItem}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>Single class — ${f.singlePrice}</div>
          <div style={S.small}>One session, whenever you come.</div>
        </div>
        <button style={S.btn} onClick={() => onBuy("single")}>Buy — ${f.singlePrice}</button>
      </div>
      <div style={S.rowItem}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>10-class package — ${f.tenPackPrice}</div>
          <div style={S.small}>
            ${perSession.toFixed(2)} a session online including the ${f.tenPackOnlineFee} processing fee — save ${save} vs ten single sessions.
            Online total ${onlineTotal}.
          </div>
        </div>
        <button style={S.btn} onClick={() => onBuy("tenpack")}>Buy — ${onlineTotal}</button>
      </div>
      <p style={S.small}>DEMO checkout — in the live build this is the existing Stripe checkout, landing on the purchase-confirmation page.</p>
    </div>
  );
}

/** §11.4 personalized panel: the note, the time-of-day greeting with the
 *  client's name, their sessions-left number (system-resolved), and the
 *  purchase action the note points at. */
export function NotePanelContent({ note, persona, onBuyTen }: {
  note: TrainerNote; persona: Persona; onBuyTen: () => void;
}) {
  const hour = new Date().getHours();
  const daypart = hour < 12 ? "this morning" : hour < 17 ? "today" : "today";
  return (
    <div>
      <p style={S.cardTitle}>Note from your trainer</p>
      <p style={S.line}>{note.body}</p>
      {note.ctaTarget === "buy-more" && (
        <div style={{ ...S.card, background: "rgba(16,185,129,0.15)", borderColor: "#10B981" }}>
          <p style={{ ...S.bigLine, fontSize: 19 }}>Hi {persona.firstName} — hope you enjoyed the class {daypart}.</p>
          <p style={S.line}>You have {note.sessionsLeftAtSend ?? persona.sessionsRemaining} sessions left.</p>
          <button style={S.btnPrimary} onClick={onBuyTen}>Add 10 more sessions — ${CLASS_FACTS.tenPackPrice + CLASS_FACTS.tenPackOnlineFee} online</button>
          <p style={{ ...S.small, marginBottom: 0 }}>DEMO purchase — the live build runs the existing checkout and lands on the purchase-confirmation page.</p>
        </div>
      )}
    </div>
  );
}

/** THE partner flow (§11.5 + §11.9) — ONE component used from every entry
 *  point: an already-booked class, right after booking, and the booking
 *  sheet. List empty → referral-link share options instead. */
export function PartnerFlowContent({ partners, session, onSaveSeat, onShareLink }: {
  partners: Partner[]; session: ClassSession;
  onSaveSeat: (partner: Partner, payForPartner: boolean) => void;
  onShareLink: () => void;
}) {
  const [selected, setSelected] = useState("");
  const [pay, setPay] = useState(false);
  if (partners.length === 0) {
    return (
      <div>
        <p style={S.line}>Your workout-partner list is empty.</p>
        <p style={S.line}>Share your referral link — when a friend joins through it, you are added to each other's partner lists automatically.</p>
        <button style={S.btnPrimary} onClick={onShareLink}>Share my referral link</button>
        <p style={{ ...S.small, marginTop: 8 }}>DEMO link: https://flbesttrainer.com/r/demo-{session.id} (share sheet options appear on a real device)</p>
      </div>
    );
  }
  const partner = partners.find((p) => p.id === selected) ?? partners[0];
  return (
    <div>
      <p style={S.line}>Save a seat in the {session.timeLabel} class ({dayLabel(session.date)}) for:</p>
      <label style={{ ...S.small, display: "block", marginBottom: 4 }} htmlFor="partner-pick">Workout partner</label>
      <select id="partner-pick" style={S.select} value={partner.id} onChange={(e) => setSelected(e.target.value)}>
        {partners.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.relation})</option>)}
      </select>
      <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 16, margin: "14px 0" }}>
        <input type="checkbox" checked={pay} onChange={(e) => setPay(e.target.checked)} style={{ width: 22, height: 22 }} />
        Pay for {partner.name.split(" ")[0]}'s class myself (single session, ${CLASS_FACTS.singlePrice})
      </label>
      <p style={S.small}>
        Under the standing rule your guest seat uses one of your sessions when your partner attends
        (the parked D2 decision governs the final payment rule). Your partner completes their own
        waiver and health form before class — the system emails it to them.
      </p>
      <button style={S.btnPrimary} onClick={() => onSaveSeat(partner, pay)}>Save {partner.name.split(" ")[0]} a seat</button>
    </div>
  );
}

/** Learn-more: classes mode (§10.2) — everything about the classes. */
export function ClassesLearnMore() {
  const f = CLASS_FACTS;
  const items: [string, string][] = [
    ["What are the classes?", "Intro Weight Lifting — small-group training for older adults: balance, core strength, and bone density, taught with correct form. Never more than 5 people in a class."],
    ["When are they?", `${f.scheduleText} — two sets (cohorts), six sessions a week.`],
    ["Where?", `${LOCATION_RECORD.placeName}, ${LOCATION_RECORD.town}.`],
    ["What does it cost?", `Single class $${f.singlePrice}. 10-class package $${f.tenPackPrice} ($${f.tenPackPrice + f.tenPackOnlineFee} online including the $${f.tenPackOnlineFee} processing fee). Sessions are used when you attend — booking holds your seat.`],
    ["What if I need to cancel?", `Cancel more than ${f.cancelHours} hours ahead and the session goes back to your balance. Inside ${f.cancelHours} hours, the session is used.`],
    ["Can I bring a friend?", "Yes — save them a seat from your partner list. They complete their own waiver and health form before class, and guests must be 18 or older."],
    ["Who can come?", "Adults 18 and over. A waiver and a one-time health form (PAR-Q+) come before your first class."],
    ["What should I bring?", "Water and comfortable shoes. Everything else is here."],
  ];
  return (
    <div>
      {items.map(([q, a]) => (
        <div key={q} style={{ marginBottom: 14 }}>
          <p style={{ fontSize: 18, fontWeight: 700, margin: "0 0 2px" }}>{q}</p>
          <p style={{ ...S.line, margin: 0 }}>{a}</p>
        </div>
      ))}
    </div>
  );
}

/** Learn-more: routine mode (§10.3) — routine-building help. The advanced
 *  stats/tips half is premium-only (rendered by the page for premium). */
export function RoutineLearnMore() {
  return (
    <div>
      <p style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>How a routine holds together</p>
      <p style={S.line}>A routine is more than workouts. It rests on four legs: your training, your sleep schedule, your rest days, and planning the week before it starts. Put all four on the calendar — a routine you can see is a routine you can keep.</p>
      <p style={{ fontSize: 18, fontWeight: 700, margin: "14px 0 4px" }}>Start smaller than you think</p>
      <p style={S.line}>Two or three training blocks a week, at the same times, beat a heroic week you can't repeat. Anchor each block to something that already happens — after breakfast, before the evening news.</p>
      <p style={{ fontSize: 18, fontWeight: 700, margin: "14px 0 4px" }}>Rest is part of the plan</p>
      <p style={S.line}>Muscles get stronger between sessions, not during them. Schedule rest days on purpose — the muscle tab shows which groups are still resting and which are ready again.</p>
    </div>
  );
}

/** Learn-more: muscle tab (§11.5) — how to get the most out of the tool. */
export function MuscleLearnMore() {
  return (
    <div>
      <p style={S.line}>The body diagram colours each muscle group by how long ago you trained it. A group with <strong>no glow</strong> is ready to train again — green still means resting, not go.</p>
      <p style={S.line}>Tap any muscle to see the exercises you've done for it, the weights and reps, and whether each exercise mainly targets that muscle or only involves it. Mark the areas you want to focus on, and the tab will track them.</p>
      <p style={S.line}>Your focus notes are yours — jot down what you want to work on, right on the muscle it belongs to.</p>
    </div>
  );
}

export type { TrainerNote };
