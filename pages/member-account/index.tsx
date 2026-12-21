// S-C4 (preview) — the online member's account home: statement,
// resume banner, and my-week with the A-16 safety surface (boundary
// wording on every day, pain flags named, can't-do swaps offered).
// Preview surface: the email identifies the member (the account
// door's real sign-in is the launch wiring); noindex, like the
// other preview surfaces.

import { useCallback, useEffect, useState } from "react";
import Head from "next/head";

interface DayEntry { entry_ref: string; exercise_id: string; name: string; swap_offer: string | null; suppressed: boolean }
interface DayView { day_key: string; boundary_wording: string | null; blocked: string | null; pain_flags: { exercise_id: string; name: string }[]; entries: DayEntry[] }
interface AccountView {
  email: string; owns: string[]; credit_basis: number | null; bridge_covered_cycles: number;
  resume_step: string | null; onboarding_complete: boolean; safety_hold: boolean;
  banked_side_plan_choice: boolean; week: DayView[];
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
    <main style={{ maxWidth: 720, margin: "0 auto", padding: 24, fontFamily: "system-ui" }}>
      <Head><title>Your account — preview</title><meta name="robots" content="noindex" /></Head>
      <h1>Your account</h1>
      <p style={{ background: "#fff7cc", padding: 8 }}>PREVIEW — not the live site.</p>
      {!view && (
        <form onSubmit={(e) => { e.preventDefault(); window.localStorage.setItem("flbt-account-email", email); void load(email); }}>
          <label>Your email <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" required /></label>
          <button type="submit">Open my account</button>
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
    </main>
  );
}
