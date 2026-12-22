// S-G3 (preview) — the find-your-number test surface. DF-1: a
// SEPARATE instrument from the quiz, sequenced after it (the
// quiz result invites here). The render is the door (G-03): the
// lib's gate decides what this page may show — the test, a Q6
// re-ask on stale triage, the doctor-first path, or the
// re-screen path — and this page renders only that decision.
// A Q6-positive visitor never sees the test or its invitation.

import { useCallback, useEffect, useState } from "react";
import ProductChrome from "../components/shared/ProductChrome";
import Head from "next/head";
import Link from "next/link";
import { ErrorNote, PreviewBand, S } from "../components/gate3/ui";

type Render =
  | { kind: "test"; variables: { name: string; unit: string; conditions: string }[]; carry_load: string; doctor_recommendation: string | null }
  | { kind: "triage"; reason: "untriaged" | "stale_triage" }
  | { kind: "doctor_first"; reason: "q6_positive" }
  | { kind: "rescreen_first"; reason: "screen_expired" };

export default function FindYourNumberPage() {
  const [recordId, setRecordId] = useState<string>("");
  const [render, setRender] = useState<Render | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (rid: string) => {
    const session = sessionStorage.getItem("flbt_fyn_session") ?? "";
    const res = await fetch(`/api/find-your-number?record_id=${encodeURIComponent(rid)}&session=${encodeURIComponent(session)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "This page couldn't load. Please try again.");
    setRender(data.render);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rid = params.get("r") ?? localStorage.getItem("flbt_quiz_record") ?? "";
    setRecordId(rid);
    load(rid).catch((e) => setError(e instanceof Error ? e.message : "This page couldn't load. Please try again."));
  }, [load]);

  async function reask(value: "yes" | "no") {
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/find-your-number", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reask_q6", record_id: recordId, value }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "That answer didn't save. Please try again.");
      if (data.session_token) sessionStorage.setItem("flbt_fyn_session", data.session_token);
      await load(recordId);
    } catch (e) { setError(e instanceof Error ? e.message : "That answer didn't save. Please try again."); }
    setBusy(false);
  }

  async function saveResults() {
    if (!render || render.kind !== "test") return;
    const clean: Record<string, number> = {};
    for (const v of render.variables) {
      const raw = values[v.name];
      if (raw !== undefined && raw !== "") clean[v.name] = Number(raw);
    }
    setBusy(true); setError(null);
    try {
      const session = sessionStorage.getItem("flbt_fyn_session") ?? "";
      const res = await fetch("/api/find-your-number", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "record_result", record_id: recordId, session, values: clean }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Your numbers didn't save. Please try again.");
      setSaved(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Your numbers didn't save. Please try again."); }
    setBusy(false);
  }

  return (
    <ProductChrome>
    <div style={S.page}>
      <Head>
        <title>Find your number | FL Best Trainer (Preview)</title>
        <meta name="robots" content="noindex" />
      </Head>
      <PreviewBand>Find your number</PreviewBand>
      <div style={S.wrap}>
        <h1 style={S.h1}>Find your number</h1>
        <p style={S.sub}>Three short at-home tests. Your numbers become your starting line — and later, your proof.</p>
        <ErrorNote text={error} />
        {!render && <p style={{ ...S.p, marginTop: 24 }}>Loading…</p>}

        {render?.kind === "triage" && render.reason === "untriaged" && (
          <div style={S.card}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>One step first</h2>
            <p style={S.p}>
              This test involves real exertion, so it starts only after the two-minute safety check.
              Take the check first — it ends by bringing you back here.
            </p>
            <Link href="/is-it-right-for-you" style={{ ...S.btn, textDecoration: "none" }}>Take the two-minute check</Link>
          </div>
        )}

        {render?.kind === "triage" && render.reason === "stale_triage" && (
          <div style={S.card}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>One safety question, asked fresh</h2>
            <p style={S.p}>Your earlier check was from a previous visit, so we ask this one again before any exertion:</p>
            <p style={{ ...S.p, fontWeight: 600 }}>Do you ever get chest pain, dizziness, or fainting when you exert yourself?</p>
            <button style={S.btn} onClick={() => reask("no")} disabled={busy}>No</button>
            <button style={S.btnAlt} onClick={() => reask("yes")} disabled={busy}>Yes</button>
          </div>
        )}

        {render?.kind === "doctor_first" && (
          <div style={S.danger}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>See a doctor first</h2>
            <p style={S.p}>
              You told us you get chest pain, dizziness, or fainting when you exert yourself. No test
              today — see a doctor first and ask whether you're cleared to start strength training.
              If they clear you, this test will be here, and the full safety screen inside the account
              is where the clearance gets recorded.
            </p>
            <p style={S.p}>Meanwhile, the free 7-day guide shows what starting safely looks like.</p>
            <Link href="/guide" style={{ ...S.btn, textDecoration: "none" }}>Get the free guide</Link>
          </div>
        )}

        {render?.kind === "rescreen_first" && (
          <div style={S.banner}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>Your safety screen needs renewing</h2>
            <p style={S.p}>
              Your recorded safety screen has expired, so the test waits until it's renewed — it takes
              a few minutes inside your setup, and then you come back here.
            </p>
            <Link href={`/get-started?next=${encodeURIComponent("/find-your-number")}`} style={{ ...S.btn, textDecoration: "none" }}>
              Renew my safety screen
            </Link>
          </div>
        )}

        {render?.kind === "test" && !saved && (
          <>
            {render.doctor_recommendation && (
              <div style={S.banner}><p style={S.p}>{render.doctor_recommendation}</p></div>
            )}
            <div style={S.card}>
              <h2 style={{ ...S.h2, marginTop: 0 }}>Before you start</h2>
              <p style={S.p}>{render.carry_load}</p>
              <p style={S.p}>Warm up with a short walk around your home. If anything hurts sharply at any point, stop — a stopped test still tells you something.</p>
            </div>
            {render.variables.map((v) => (
              <div key={v.name} style={S.card}>
                <h2 style={{ ...S.h2, marginTop: 0 }}>{v.name}</h2>
                {v.conditions && <p style={S.p}>{v.conditions}</p>}
                <label style={S.label} htmlFor={`fyn-${v.name}`}>Your result ({v.unit})</label>
                <input id={`fyn-${v.name}`} type="number" min={0} inputMode="numeric" style={{ ...S.input, maxWidth: 200 }}
                  value={values[v.name] ?? ""} onChange={(e) => setValues({ ...values, [v.name]: e.target.value })} />
              </div>
            ))}
            <button style={S.btn} onClick={saveResults} disabled={busy}>Save my numbers</button>
            <p style={S.note}>Enter the ones you did — you can leave a test blank and come back to it.</p>
          </>
        )}

        {render?.kind === "test" && saved && (
          <div style={S.ok}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>Saved — that's your starting line</h2>
            <p style={S.p}>
              Your numbers are on your record. When you start, they pre-fill your baseline — you never
              measure from zero twice — and your retest later is measured against these same numbers.
            </p>
            <Link href="/get-started" style={{ ...S.btn, textDecoration: "none" }}>Start your setup</Link>
          </div>
        )}
      </div>
    </div>
    </ProductChrome>
  );
}
