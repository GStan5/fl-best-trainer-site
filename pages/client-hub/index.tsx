// Client Hub — PREVIEW (not linked from the live site; nothing here is
// live). Builds the classes client home (classes design Rev 14 §§3/11)
// and the routine hub (routine input §§1–13) on DEMO data only — no
// database, no production records. Branch: grim/client-hub-preview.

import { useEffect, useMemo, useState } from "react";
import Head from "next/head";
import { CTA_VARIANTS } from "../../lib/client-hub/config";
import {
  DEMO_BOOKINGS, DEMO_FOCUS, DEMO_GOALS, DEMO_NOTES, DEMO_PARTNERS,
  DEMO_PERSONAS, DEMO_RETEST_RESULTS, DEMO_ROUTINE_BLOCKS, DEMO_SESSIONS,
  DEMO_WORKOUTS, SESSION_BY_ID,
} from "../../lib/client-hub/demo-data";
import { goalsAllowed, pickVariant, recordCtaEvent } from "../../lib/client-hub/engine";
import type {
  Booking, ClassSession, CtaStats, CtaVariant, MuscleGroupId, Partner,
  RoutineBlock,
} from "../../lib/client-hub/types";
import { CtaSlot, DayPanel, DemoBanner, NoteLine, PersonaSwitcher, StatsPanel, SummaryStrip } from "../../components/client-hub/panels";
import {
  BookingSheetContent, BuyMoreContent, ClassesLearnMore, MuscleLearnMore,
  NotePanelContent, PartnerFlowContent, RoutineLearnMore, Sheet,
} from "../../components/client-hub/sheets";
import { MuscleTab } from "../../components/client-hub/muscle";
import { RoutineWeek } from "../../components/client-hub/routine";
import { StatCard } from "../../components/client-hub/statcard";
import { S } from "../../components/client-hub/styles";

type Mode = "classes" | "routine";
type View = "home" | "muscles";
type SheetKind = "booking" | "buymore" | "learnmore" | "note" | "partner" | null;

const REVIEW_URL = "https://g.page/r/CaACepEsFdx0EBM/review";

export default function ClientHubPage() {
  const [personaId, setPersonaId] = useState("marilyn");
  const [mode, setMode] = useState<Mode>("classes");
  const [view, setView] = useState<View>("home");
  // QA deep-links: ?persona=david&mode=routine&view=muscles presets the
  // hub's state after mount (used by the render checks; harmless in the
  // product).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("persona")) setPersonaId(q.get("persona") as string);
    if (q.get("mode") === "routine") setMode("routine");
    if (q.get("view") === "muscles") setView("muscles");
    // mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [bookings, setBookings] = useState<Booking[]>(DEMO_BOOKINGS);
  const [seatDelta, setSeatDelta] = useState<Record<string, number>>({});
  const [balanceDelta, setBalanceDelta] = useState<Record<string, number>>({});
  const [partners, setPartners] = useState(DEMO_PARTNERS);
  const [focusByPersona, setFocusByPersona] = useState<Record<string, MuscleGroupId[]>>(
    Object.fromEntries(Object.entries(DEMO_FOCUS).map(([k, v]) => [k, v as MuscleGroupId[]])),
  );
  const [blocks, setBlocks] = useState<RoutineBlock[]>(DEMO_ROUTINE_BLOCKS);
  const [ctaStats, setCtaStats] = useState<Record<string, CtaStats>>({});
  const [variantIdx, setVariantIdx] = useState(0);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [partnerSession, setPartnerSession] = useState<ClassSession | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [gripBought, setGripBought] = useState(false);
  const [learnScroll, setLearnScroll] = useState<Record<string, number>>({});

  const persona = DEMO_PERSONAS.find((p) => p.id === personaId) ?? DEMO_PERSONAS[0];
  const personaLive = { ...persona, sessionsRemaining: persona.sessionsRemaining + (balanceDelta[persona.id] ?? 0) };
  const sessionsWithSeats = useMemo(() => {
    const map: Record<string, ClassSession> = {};
    for (const s of DEMO_SESSIONS) map[s.id] = { ...s, seatsTaken: s.seatsTaken + (seatDelta[s.id] ?? 0) };
    return map;
  }, [seatDelta]);
  const myBookings = bookings.filter((b) => b.personaId === persona.id);
  const attendedSessions = myBookings.filter((b) => b.status === "attended").map((b) => sessionsWithSeats[b.sessionId]).filter(Boolean);
  const upcomingBookings = myBookings
    .filter((b) => b.status === "booked")
    .sort((a, b) => {
      const sa = sessionsWithSeats[a.sessionId], sb = sessionsWithSeats[b.sessionId];
      return `${sa?.date}${sa?.startHour}`.localeCompare(`${sb?.date}${sb?.startHour}`);
    });
  const note = DEMO_NOTES.find((n) => n.personaId === persona.id);
  const focus = focusByPersona[persona.id] ?? [];
  const variant: CtaVariant = CTA_VARIANTS[variantIdx % CTA_VARIANTS.length];

  const say = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 6000); };

  const rotateVariant = (stats: Record<string, CtaStats>) => {
    const next = pickVariant(CTA_VARIANTS, stats, Math.random());
    setVariantIdx(CTA_VARIANTS.findIndex((v) => v.pieceId === next.pieceId));
  };

  const onCtaAction = (v: CtaVariant) => {
    const s1 = recordCtaEvent(ctaStats, v.pieceId, "clicked");
    setCtaStats(s1);
    if (v.action === "review") {
      window.open(REVIEW_URL, "_blank");
      const s2 = recordCtaEvent(s1, v.pieceId, "completed");
      setCtaStats(s2); rotateVariant(s2);
      say("Thanks! The review page opened in a new tab. (DEMO — no review was posted.)");
    } else if (v.action === "share-progress") {
      document.getElementById("stat-card")?.scrollIntoView({ behavior: "smooth" });
      say("Your stat card is below — share it from there.");
    } else if (v.action === "refer") {
      const next = upcomingBookings.find((b) => b.kind === "self");
      if (next) { setPartnerSession(sessionsWithSeats[next.sessionId]); setSheet("partner"); }
      else { setSheet("booking"); say("Book a class first — then you can save a partner a seat in it."); }
    } else if (v.action === "seasonal") {
      setSheet("booking");
    }
  };

  const onBook = (s: ClassSession) => {
    setBookings([...bookings, { id: `bk-${Date.now()}`, personaId: persona.id, sessionId: s.id, status: "booked", kind: "self" }]);
    setSeatDelta({ ...seatDelta, [s.id]: (seatDelta[s.id] ?? 0) + 1 });
    say(`Saved your spot — ${s.timeLabel}, ${s.setLabel}. Want to add a partner? Use “Add a partner” on the class, here or on your home list — it's the same flow everywhere.`);
  };

  const onCancel = (b: Booking) => {
    const s = sessionsWithSeats[b.sessionId];
    setBookings(bookings.filter((x) => x.id !== b.id));
    if (s) setSeatDelta({ ...seatDelta, [s.id]: (seatDelta[s.id] ?? 0) - 1 });
    say("Class cancelled. It was more than 12 hours ahead, so this session goes back to your balance.");
  };

  const onSaveSeat = (partner: Partner, payForPartner: boolean) => {
    if (!partnerSession) return;
    setBookings([...bookings, { id: `bk-${Date.now()}`, personaId: persona.id, sessionId: partnerSession.id, status: "booked", kind: "guest", guestName: partner.name }]);
    setSeatDelta({ ...seatDelta, [partnerSession.id]: (seatDelta[partnerSession.id] ?? 0) + 1 });
    setSheet(null);
    say(`Seat saved for ${partner.name}. Their waiver + health form link was emailed to them (DEMO — no email sent).${payForPartner ? " You chose to pay for their class (DEMO — no charge)." : ""} You and ${partner.name.split(" ")[0]} are on each other's partner lists.`);
  };

  const onBuy = (kind: "single" | "tenpack") => {
    const add = kind === "single" ? 1 : 10;
    setBalanceDelta({ ...balanceDelta, [persona.id]: (balanceDelta[persona.id] ?? 0) + add });
    setSheet(null);
    say(kind === "single" ? "1 session added to your balance. (DEMO purchase.)" : "10 sessions added to your balance. (DEMO purchase — the live build lands on the purchase-confirmation page.)");
  };

  const onToggleFocus = (g: MuscleGroupId) => {
    const cur = focusByPersona[persona.id] ?? [];
    setFocusByPersona({ ...focusByPersona, [persona.id]: cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g] });
  };

  const learnKey = view === "muscles" ? "muscles" : mode;
  const learnMessage = view === "muscles" ? "Get the most out of your muscle map" : mode === "classes" ? "Everything about your classes, in one place" : "Build a routine that holds together";

  return (
    <main style={S.page}>
      <Head><title>Client Hub — Preview (Demo)</title></Head>
      <DemoBanner />
      <h1 style={S.h1}>Your classes &amp; routine</h1>
      <p style={S.sub}>One home for your classes, your routine, and your progress.</p>
      <PersonaSwitcher personas={DEMO_PERSONAS} value={personaId} onChange={(id) => { setPersonaId(id); setView("home"); }} />

      <div style={S.toggleWrap} role="tablist" aria-label="Mode">
        <button style={mode === "classes" ? S.toggleBtnOn : S.toggleBtn} onClick={() => setMode("classes")}>Sign up for classes</button>
        <button style={mode === "routine" ? S.toggleBtnOn : S.toggleBtn} onClick={() => setMode("routine")}>Build a routine</button>
      </div>
      <div style={S.toggleWrap} role="tablist" aria-label="View">
        <button style={view === "home" ? S.toggleBtnOn : S.toggleBtn} onClick={() => setView("home")}>{mode === "classes" ? "Classes home" : "Routine home"}</button>
        <button style={view === "muscles" ? S.toggleBtnOn : S.toggleBtn} onClick={() => setView("muscles")}>Muscle tab{persona.premium ? "" : " (Premium)"}</button>
      </div>

      {toast && <div style={{ ...S.card, background: "#f0fdf4", borderColor: "#86efac", fontSize: 16 }} role="status">{toast}</div>}

      {view === "muscles" ? (
        persona.premium ? (
          <MuscleTab
            persona={personaLive}
            logs={DEMO_WORKOUTS[persona.id] ?? []}
            focus={focus}
            onToggleFocus={onToggleFocus}
            goals={DEMO_GOALS[persona.id] ?? []}
            canHaveGoals={goalsAllowed(persona)}
            onSidePlanOffer={() => { setGripBought(true); say(gripBought ? "The grip plan is already in your program (DEMO)." : "Grip plan added to your program — new grip exercises and focus modifications ride along from here. (DEMO purchase.)"); }}
            retestResults={DEMO_RETEST_RESULTS[persona.id]}
          />
        ) : (
          <section style={S.card} aria-label="Muscle tab is premium">
            <p style={S.cardTitle}>Premium feature</p>
            <p style={S.line}>The muscle tab — your body diagram, what you've been training, and what's ready to train again — comes with premium. (Name candidate, not adopted: “Muscle Memory.”)</p>
            <p style={S.small}>Switch to a premium demo client above (Carol, David, or Susan) to test the full tab.</p>
          </section>
        )
      ) : mode === "classes" ? (
        <>
          {note && <NoteLine note={note} onOpen={() => setSheet("note")} />}
          <SummaryStrip persona={personaLive} bookings={bookings} sessions={sessionsWithSeats} onBuyMore={() => setSheet("buymore")} />
          <DayPanel />
          <StatsPanel persona={personaLive} attendedSessions={attendedSessions} sessionsLeft={personaLive.sessionsRemaining} />
          <CtaSlot variant={variant} onAction={onCtaAction} />
          <section style={S.card} aria-label="Coming up">
            <p style={S.cardTitle}>Coming up</p>
            {upcomingBookings.length === 0 && <p style={S.line}>No class booked yet — tap “Save my spot” below to pick one.</p>}
            {upcomingBookings.slice(0, 3).map((b) => {
              const s = sessionsWithSeats[b.sessionId];
              if (!s) return null;
              const d = new Date(`${s.date}T12:00:00`);
              return (
                <div key={b.id} style={S.rowItem}>
                  <div>
                    <div style={{ fontSize: 17, fontWeight: 600 }}>
                      {d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · {s.timeLabel} — {b.kind === "guest" ? `Guest seat for ${b.guestName}` : `${s.setLabel} · ${s.classType}`}
                    </div>
                    <div style={S.small}>Booked · {SESSION_BY_ID[s.id] ? "" : ""}Bayfront Park Recreation Center</div>
                  </div>
                  {b.kind === "self" ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <button style={S.btn} onClick={() => { setPartnerSession(s); setSheet("partner"); }}>Add a partner</button>
                      <button style={S.btn} onClick={() => onCancel(b)}>Cancel</button>
                    </div>
                  ) : (
                    <button style={S.btn} onClick={() => onCancel(b)}>Cancel guest seat</button>
                  )}
                </div>
              );
            })}
            <button style={{ ...S.btnPrimary, marginTop: 10 }} onClick={() => setSheet("booking")}>Save my spot</button>
          </section>
          <div id="stat-card">
            <StatCard persona={personaLive} attendedSessions={attendedSessions} />
          </div>
        </>
      ) : (
        <>
          <StatsPanel persona={personaLive} attendedSessions={attendedSessions} sessionsLeft={personaLive.sessionsRemaining} />
          <CtaSlot variant={variant} onAction={onCtaAction} />
          <RoutineWeek persona={personaLive} blocks={blocks} bookings={bookings} sessions={sessionsWithSeats}
            onAddBlock={(b) => { setBlocks([...blocks, b]); say("Added to your routine calendar."); }} />
        </>
      )}

      <div style={S.upArrowBar}>
        <button style={S.upArrowBtn} onClick={() => setSheet("learnmore")}>▲ Learn more</button>
      </div>

      {sheet === "booking" && (
        <Sheet message="Pick your class" onMinimize={() => setSheet(null)}>
          <BookingSheetContent sessions={DEMO_SESSIONS.map((s) => sessionsWithSeats[s.id])} bookings={bookings} personaId={persona.id}
            onBook={onBook} onCancel={onCancel}
            onAddPartner={(s) => { setPartnerSession(s); setSheet("partner"); }} />
        </Sheet>
      )}
      {sheet === "buymore" && (
        <Sheet message="Buy more sessions" onMinimize={() => setSheet(null)}>
          <BuyMoreContent onBuy={onBuy} />
        </Sheet>
      )}
      {sheet === "note" && note && (
        <Sheet message="A note from your trainer" onMinimize={() => setSheet(null)}>
          <NotePanelContent note={note} persona={personaLive} onBuyTen={() => onBuy("tenpack")} />
        </Sheet>
      )}
      {sheet === "partner" && partnerSession && (
        <Sheet message="Add a workout partner" onMinimize={() => setSheet(null)}>
          <PartnerFlowContent partners={partners[persona.id] ?? []} session={partnerSession}
            onSaveSeat={onSaveSeat}
            onShareLink={() => { setSheet(null); say("Referral link copied (DEMO). When a friend joins through it, you join each other's partner lists automatically."); }} />
        </Sheet>
      )}
      {sheet === "learnmore" && (
        <Sheet message={learnMessage} onMinimize={() => setSheet(null)}
          savedScrollTop={learnScroll[learnKey] ?? 0}
          onSaveScrollTop={(top) => setLearnScroll({ ...learnScroll, [learnKey]: top })}>
          {view === "muscles" ? <MuscleLearnMore /> : mode === "classes" ? <ClassesLearnMore /> : (
            <>
              <RoutineLearnMore />
              {persona.premium ? (
                <div style={{ marginTop: 16 }}>
                  <p style={{ fontSize: 17, fontWeight: 700, margin: "0 0 4px" }}>Advanced routine stats &amp; tips (Premium)</p>
                  <p style={S.line}>Your training load is balanced across push, pull, and legs this fortnight; your sleep blocks are your most-kept block kind (5 of 6). Tip: your rest days cluster mid-week — spreading one to the weekend would even out the week. (DEMO stats from demo blocks.)</p>
                </div>
              ) : (
                <p style={{ ...S.small, marginTop: 16 }}>The advanced routine stats and tips in this sheet are a premium feature (§10.3).</p>
              )}
            </>
          )}
        </Sheet>
      )}
    </main>
  );
}
