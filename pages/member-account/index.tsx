// S-C4 (preview) — the online member's account home: statement,
// resume banner, and my-week with the A-16 safety surface (boundary
// wording on every day, pain flags named, can't-do swaps offered).
// Preview surface: the email identifies the member (the account
// door's real sign-in is the launch wiring); noindex, like the
// other preview surfaces.

import { useCallback, useEffect, useState } from "react";
import Head from "next/head";
import ProductChrome from "../../components/shared/ProductChrome";
import { T, primaryBtn, fieldInput, fieldLabel } from "../../components/shared/design";

interface DayEntry { entry_ref: string; exercise_id: string; name: string; swap_offer: string | null; suppressed: boolean }
interface DayView { day_key: string; boundary_wording: string | null; blocked: string | null; pain_flags: { exercise_id: string; name: string }[]; entries: DayEntry[] }
interface RetestVariable { name: string; unit: string; conditions: string; attempts: string }
interface RetestRow { name: string; baseline: number; retest: number; outcome: string }
interface RetestView {
  variables: RetestVariable[]; baseline: number[] | null; due_date: string | null; due: boolean;
  last_result: { rows: RetestRow[]; anyImprovement: boolean; guaranteePays: boolean } | null;
  retest_timing: string;
}
interface AccountView {
  email: string; owns: string[]; credit_basis: number | null; bridge_covered_cycles: number;
  resume_step: string | null; onboarding_complete: boolean; safety_hold: boolean;
  banked_side_plan_choice: boolean; week: DayView[]; retest?: RetestView;
  self_check?: { completed_weeks: number[]; missed_weeks: number[]; daily_life: { week_index: number; item: string; change: string }[] };
}

function SelfCheckForm({ onSubmit }: { onSubmit: (body: Record<string, string>) => void }) {
  const [sessions, setSessions] = useState("most");
  const [body, setBody] = useState("fine");
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit({ week_index: "1", sessions, body }); }}>
      <label>How many of your sessions did you do this week?{" "}
        <select value={sessions} onChange={(e) => setSessions(e.target.value)}>
          <option value="all">All of them</option><option value="most">Most</option>
          <option value="some">Some</option><option value="none">None</option>
        </select></label>
      <br />
      <label>How did your body feel?{" "}
        <select value={body} onChange={(e) => setBody(e.target.value)}>
          <option value="fine">Fine</option>
          <option value="soreness_settled">Sore, but it settled</option>
          <option value="sharp_pain">Sharp pain, dizziness, or numbness</option>
        </select></label>
      <br />
      <button type="submit">Save my check</button>
      {body === "sharp_pain" && <p><strong>Stop and get checked</strong> if you have sharp pain, numbness or tingling, or pain that does not settle. Your summary for your doctor is on your account.</p>}
    </form>
  );
}

function RetestForm({ label, onSubmit, count }: { label: string; onSubmit: (values: number[]) => void; count: number }) {
  const [values, setValues] = useState<string[]>(Array(count).fill(""));
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(values.map(Number)); }}>
      {values.map((v, i) => (
        <input key={i} value={v} onChange={(e) => setValues(values.map((x, j) => (j === i ? e.target.value : x)))} inputMode="numeric" required style={{ width: 70, marginRight: 6 }} />
      ))}
      <button type="submit">{label}</button>
    </form>
  );
}

export default function MemberAccountPage() {
  const [email, setEmail] = useState("");
  const [view, setView] = useState<AccountView | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async (addr: string) => {
    const res = await fetch(`/api/member-account?email=${encodeURIComponent(addr)}`);
    if (!res.ok) { setError("That account could not be loaded."); return; }
    setView(await res.json());
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem("flbt-account-email");
    if (saved) { setEmail(saved); void load(saved); }
  }, [load]);

  const act = async (body: Record<string, string>) => {
    const res = await fetch("/api/member-account", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, ...body }),
    });
    if (res.ok) setView(await res.json());
  };

  return (
    <ProductChrome>
    <div style={{ maxWidth: 880, margin: "0 auto", padding: "0 16px 64px", fontFamily: T.fontBody, color: T.ink, fontSize: 18, lineHeight: 1.55 }}>
      <Head><title>Your account — preview</title><meta name="robots" content="noindex" /></Head>
      <h1>Your account</h1>
      <p style={{ background: "#fff7cc", padding: 8 }}>PREVIEW — not the live site.</p>
      {!view && (
        <form onSubmit={(e) => { e.preventDefault(); window.localStorage.setItem("flbt-account-email", email); void load(email); }}>
          <label>Your email <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" required style={{ ...fieldInput, maxWidth: 360 }} /></label>
          <button type="submit" style={primaryBtn}>Open my account</button>
          {error && <p>{error}</p>}
        </form>
      )}
      {view && (
        <>
          {view.resume_step && !view.onboarding_complete && (
            <section style={{ border: "1px solid #999", padding: 12 }}>
              <strong>Finish setting up.</strong> You stopped at step {view.resume_step} — pick up right there, nothing is lost.
            </section>
          )}
          {view.safety_hold && (
            <section style={{ border: "1px solid #999", padding: 12 }}>
              <strong>Your program is paused for a safety step.</strong> Once your clearance is recorded, your week appears here.
            </section>
          )}
          <h2>What you own</h2>
          {view.owns.length === 0 && <p>Nothing yet.</p>}
          {view.owns.map((line) => <p key={line}>{line}</p>)}
          {view.credit_basis !== null && (
            <p>Your bridge: ${view.credit_basis} paid stands as credit toward your first annual premium, and {view.bridge_covered_cycles} premium cycles are covered free.</p>
          )}
          {view.banked_side_plan_choice && <p>You have a free side plan banked — pick it any time; it never expires.</p>}
          {view.retest && (
            <>
              <h2>Your test</h2>
              <p>Measured at the start, measured again the same way — {view.retest.retest_timing.toLowerCase()}.</p>
              {view.retest.variables.map((v, i) => (
                <p key={v.name}>
                  <strong>{v.name}</strong> ({v.unit}) — {v.attempts}. Conditions: {v.conditions}
                  {view.retest!.baseline && <> Baseline: {view.retest!.baseline[i]}.</>}
                </p>
              ))}
              {!view.retest.baseline && (
                <RetestForm label="Record my baseline" onSubmit={(values) => void act({ action: "baseline", values: values.join(",") })} count={view.retest.variables.length} />
              )}
              {view.retest.baseline && view.retest.due && !view.retest.last_result && (
                <RetestForm label="Record my retest" onSubmit={(values) => void act({ action: "retest", values: values.join(",") })} count={view.retest.variables.length} />
              )}
              {view.retest.baseline && !view.retest.due && (
                <p>Your retest is due {view.retest.due_date} — the same test, the same conditions.</p>
              )}
              {view.retest.last_result && (
                <>
                  {view.retest.last_result.rows.map((r) => (
                    <p key={r.name}>{r.name}: {r.baseline} → {r.retest} ({r.outcome === "better" ? "better" : r.outcome === "same" ? "the same" : "lower"})</p>
                  ))}
                  <p>{view.retest.last_result.anyImprovement
                    ? "Something improved — that is progress, and it is yours."
                    : "Nothing improved this time. Your guarantee is on your account — the claim is one tap when you are ready."}</p>
                </>
              )}
            </>
          )}
          {view.self_check && (
            <>
              <h2>Your weekly check</h2>
              {view.self_check.completed_weeks.length > 0
                ? <p>Checked in for week {view.self_check.completed_weeks.join(", ")}.</p>
                : <p>One short check a week — how the week went, how your body felt, one everyday thing. It takes under a minute.</p>}
              <SelfCheckForm onSubmit={(body) => void act({ action: "self_check", ...body })} />
            </>
          )}
          <h2>Your week</h2>
          {view.week.map((day) => (
            <section key={day.day_key} style={{ borderTop: "1px solid #ddd", padding: "12px 0" }}>
              <h3 style={{ textTransform: "capitalize" }}>{day.day_key} day</h3>
              {day.boundary_wording && <p><em>{day.boundary_wording}</em></p>}
              {day.blocked && <p>{day.blocked}</p>}
              {day.pain_flags.map((p) => (
                <p key={p.exercise_id}>You flagged pain on {p.name} today — it has been swapped out for today.</p>
              ))}
              {day.entries.map((e) => (
                <p key={e.entry_ref}>
                  {e.name}
                  {e.suppressed && " — set aside today"}
                  {" "}
                  <button onClick={() => void act({ action: "pain", exercise_id: e.exercise_id })}>This hurts</button>
                  {e.swap_offer && (
                    <button onClick={() => void act({ action: "swap", day_key: day.day_key, exercise_id: e.exercise_id })}>
                      Can&rsquo;t do this today — swap for {e.swap_offer}
                    </button>
                  )}
                </p>
              ))}
            </section>
          ))}
        </>
      )}
    </div>
    </ProductChrome>
  );
}
