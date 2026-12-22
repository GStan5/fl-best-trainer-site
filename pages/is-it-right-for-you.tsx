// S-D03 (preview) — the public problem quiz, Gate 3 spec §3.
// Working path per spec §3.1. DF-7: the problem framing leads
// ("See if we have a solution to your problem"); the instrument's
// name is the sub-head. One question per screen, progress shown,
// the result on the page with no email or payment in front of it.
// The engine (lib/quiz) computes the outcome — including the
// not-yet outcome, which structurally offers no purchase path:
// this page renders no buy link, no account link, and no
// find-your-number invitation on that branch, at all.

import { useCallback, useEffect, useState } from "react";
import ProductChrome from "../components/shared/ProductChrome";
import Head from "next/head";
import Link from "next/link";
import { ErrorNote, PreviewBand, Progress, S } from "../components/gate3/ui";

interface QuizOption { value: string; label: string }
interface QuizQuestion { id: string; text: string; kind: "single" | "multi" | "time"; options: QuizOption[] }
interface Matched { plan_id: string; name_shown: string; why: string; state: "buyable" | "in_the_works" | "flagship_fallback" }
interface QuizResult {
  outcome: "fits" | "fits_with_changes" | "not_yet" | "not_for_you";
  preset_summary: string[];
  matched: Matched | null;
  named_changes: string[];
  purchase_path_offered: boolean;
  guide_offered: boolean;
}

type Phase = "loading" | "intro" | "question" | "result";

export default function QuizPage() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [recordId, setRecordId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<QuizResult | null>(null);
  const [email, setEmail] = useState("");
  const [emailDone, setEmailDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Per-question working selections (reset per question).
  const [single, setSingle] = useState<string | null>(null);
  const [multi, setMulti] = useState<string[]>([]);
  const [days, setDays] = useState<number | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);

  const hydrateSelection = useCallback((q: QuizQuestion | undefined, ans: Record<string, unknown>) => {
    setSingle(null); setMulti([]); setDays(null); setMinutes(null);
    if (!q) return;
    const v = ans[q.id];
    if (q.kind === "single" && typeof v === "string") setSingle(v);
    if (q.kind === "single" && typeof v === "boolean") setSingle(v ? "yes" : "no");
    if (q.kind === "multi" && Array.isArray(v)) setMulti(v as string[]);
    if (q.kind === "time" && v && typeof v === "object") {
      const t = v as { days_per_week?: number; minutes_per_session?: number };
      setDays(t.days_per_week ?? null); setMinutes(t.minutes_per_session ?? null);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const r = params.get("r");
    if (!r) { setPhase("intro"); return; }
    fetch(`/api/quiz?record_id=${encodeURIComponent(r)}`)
      .then(async (res) => {
        if (!res.ok) { setPhase("intro"); return; }
        const data = await res.json();
        setRecordId(data.record_id);
        setQuestions(data.questions);
        setAnswers(data.answers ?? {});
        setEmailDone(!!data.email_captured);
        if (data.outcome && data.result) {
          setResult(data.result);
          if (data.session_token) sessionStorage.setItem("flbt_fyn_session", data.session_token);
          setPhase("result");
        } else if (data.question) {
          const idx = data.questions.findIndex((q: QuizQuestion) => q.id === data.question.question.id);
          setIndex(Math.max(0, idx));
          hydrateSelection(data.questions[Math.max(0, idx)], data.answers ?? {});
          setPhase("question");
        } else { setPhase("intro"); }
      })
      .catch(() => setPhase("intro"));
  }, [hydrateSelection]);

  async function start() {
    setBusy(true); setError(null);
    try {
      const params = new URLSearchParams(window.location.search);
      const res = await fetch("/api/quiz", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start", placement: params.get("placement") ?? undefined, source_post: params.get("post") ?? undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "The check couldn't start. Please try again.");
      setRecordId(data.record_id);
      setQuestions(data.questions);
      setAnswers({});
      setIndex(0);
      hydrateSelection(data.questions[0], {});
      window.history.replaceState(null, "", `/is-it-right-for-you?r=${data.record_id}`);
      localStorage.setItem("flbt_quiz_record", data.record_id);
      setPhase("question");
    } catch (e) { setError(e instanceof Error ? e.message : "The check couldn't start. Please try again."); }
    setBusy(false);
  }

  const q = questions[index];
  const canContinue = q
    ? q.kind === "single" ? single !== null
    : q.kind === "multi" ? multi.length > 0
    : days !== null && minutes !== null
    : false;

  async function continueNext() {
    if (!q || !recordId || !canContinue) return;
    const value = q.kind === "single" ? single : q.kind === "multi" ? multi : { days_per_week: days, minutes_per_session: minutes };
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/quiz", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "answer", record_id: recordId, question_id: q.id, value }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "That answer didn't save. Please try again.");
      const nextAnswers = { ...answers, [q.id]: value };
      setAnswers(nextAnswers);
      if (index + 1 < questions.length) {
        setIndex(index + 1);
        hydrateSelection(questions[index + 1], nextAnswers);
      } else {
        const cres = await fetch("/api/quiz", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "complete", record_id: recordId }),
        });
        const cdata = await cres.json();
        if (!cres.ok) throw new Error(cdata.error ?? "We couldn't finish your result. Please try again.");
        setResult(cdata.result);
        if (cdata.session_token) sessionStorage.setItem("flbt_fyn_session", cdata.session_token);
        setPhase("result");
      }
    } catch (e) { setError(e instanceof Error ? e.message : "That answer didn't save. Please try again."); }
    setBusy(false);
  }

  function goBack() {
    if (index === 0) return;
    setIndex(index - 1);
    hydrateSelection(questions[index - 1], answers);
    setError(null);
  }

  function toggleMulti(v: string) {
    setMulti((prev) => {
      if (v === "none") return prev.includes("none") ? [] : ["none"];
      const without = prev.filter((x) => x !== "none");
      return without.includes(v) ? without.filter((x) => x !== v) : [...without, v];
    });
  }

  async function submitEmail() {
    if (!recordId) return;
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/quiz", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "email", record_id: recordId, email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "That email didn't save. Please try again.");
      setEmailDone(true);
    } catch (e) { setError(e instanceof Error ? e.message : "That email didn't save. Please try again."); }
    setBusy(false);
  }

  const emailBlock = result && (
    <div style={S.card}>
      <h2 style={{ ...S.h2, marginTop: 0 }}>Get this result in writing</h2>
      {emailDone ? (
        <p style={S.p}>Done — your written result is on its way to {email || "your email"}, and the free 7-day guide comes with it. (Preview seam — nothing is actually sent.)</p>
      ) : (
        <>
          <p style={S.p}>Your outcome, your settings, and your matched plan — written down and emailed to you, free.</p>
          <label style={S.label} htmlFor="quiz-email">Email</label>
          <input id="quiz-email" type="email" autoComplete="email" placeholder="you@example.com" value={email}
            onChange={(e) => setEmail(e.target.value)} style={S.input} />
          <div>
            <button style={S.btn} onClick={submitEmail} disabled={busy || !email}>Email me my result</button>
          </div>
        </>
      )}
    </div>
  );

  return (
    <ProductChrome>
    <div style={S.page}>
      <Head>
        <title>See if we have a solution to your problem | FL Best Trainer (Preview)</title>
        <meta name="robots" content="noindex" />
      </Head>
      <PreviewBand>Quiz</PreviewBand>
      <div style={S.wrap}>
        {phase === "loading" && <p style={{ ...S.p, marginTop: 32 }}>Loading your check…</p>}

        {phase === "intro" && (
          <>
            <h1 style={S.h1}>See if we have a solution to your problem</h1>
            <p style={S.sub}>Is Independent for Life right for you?</p>
            <p style={S.p}>
              Nine short questions, about two minutes. Every answer changes something real — the program
              settings, the plan that matches your problem, or whether this is for you at all. Your result
              is on this page the moment you finish. No email needed to see it, and sometimes the honest
              answer is no.
            </p>
            <ErrorNote text={error} />
            <button style={S.btn} onClick={start} disabled={busy}>Start the check</button>
            <p style={S.note}>This check points you the right way. It is not a medical screening — that happens later, inside your account, before any training.</p>
          </>
        )}

        {phase === "question" && q && (
          <>
            <Progress index={index} total={questions.length} label={`Question ${index + 1} of ${questions.length}`} />
            <h1 style={{ ...S.h1, fontSize: 28 }}>{q.text}</h1>
            <ErrorNote text={error} />
            {q.kind === "single" && q.options.map((o) => (
              <button key={o.value} style={{ ...S.optBtn, ...(single === o.value ? S.optBtnOn : {}) }}
                onClick={() => setSingle(o.value)} aria-pressed={single === o.value}>
                {o.label}
              </button>
            ))}
            {q.kind === "multi" && q.options.map((o) => (
              <button key={o.value} style={{ ...S.optBtn, ...(multi.includes(o.value) ? S.optBtnOn : {}) }}
                onClick={() => toggleMulti(o.value)} aria-pressed={multi.includes(o.value)}>
                {multi.includes(o.value) ? "✓ " : ""}{o.label}
              </button>
            ))}
            {q.kind === "time" && (
              <>
                <p style={S.label} id="q7-days-label">Days a week</p>
                <div role="group" aria-labelledby="q7-days-label">
                  {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                    <button key={d} style={{ ...S.btnAlt, minWidth: 56, ...(days === d ? S.optBtnOn : {}) }}
                      onClick={() => setDays(d)} aria-pressed={days === d}>{d}</button>
                  ))}
                </div>
                <p style={S.label} id="q7-min-label">Minutes each time</p>
                <div role="group" aria-labelledby="q7-min-label">
                  {[30, 45, 60, 90].map((m) => (
                    <button key={m} style={{ ...S.btnAlt, minWidth: 72, ...(minutes === m ? S.optBtnOn : {}) }}
                      onClick={() => setMinutes(m)} aria-pressed={minutes === m}>{m}</button>
                  ))}
                </div>
              </>
            )}
            <div style={{ marginTop: 16 }}>
              {index > 0 && <button style={S.btnAlt} onClick={goBack} disabled={busy}>Back</button>}
              <button style={{ ...S.btn, ...(!canContinue || busy ? S.btnDisabled : {}) }} onClick={continueNext} disabled={!canContinue || busy}>
                {index + 1 === questions.length ? "See my result" : "Continue"}
              </button>
            </div>
          </>
        )}

        {phase === "result" && result && (
          <>
            {result.outcome === "not_yet" && (
              <>
                <h1 style={S.h1}>Not for you — yet</h1>
                <div style={S.danger}>
                  <p style={S.p}>
                    You told us you get chest pain, dizziness, or fainting when you exert yourself. That
                    means: <strong>stop here and see a doctor first</strong> — before this program, before
                    any exercise program. Ask whether you're cleared to start strength training, and what
                    to watch for.
                  </p>
                  <p style={S.p}>
                    If your doctor clears you, the door reopens — the full safety screen inside the
                    account is where that gets recorded. Nothing about this answer is a diagnosis; it's
                    a stop sign, and stop signs are how people stay safe.
                  </p>
                </div>
                <p style={S.p}>
                  Meanwhile, the free 7-day guide is yours — read what starting safely looks like while
                  you wait for that appointment.
                </p>
                <Link href="/guide" style={{ ...S.btn, textDecoration: "none" }}>Get the free guide</Link>
                {emailBlock}
              </>
            )}

            {result.outcome === "not_for_you" && (
              <>
                <h1 style={S.h1}>Not for you</h1>
                <p style={S.p}>
                  Straight answer: what you're after — serious muscle-building or training for a sport —
                  isn't what this program does. This program is built for strength for daily life after
                  50: carrying, balance, getting up, staying in your own home. A program aimed at your
                  actual goal will serve you better, and we'd rather tell you that than sell you the
                  wrong thing.
                </p>
                <p style={S.p}>If daily-life strength is ever the goal, the free 7-day guide is a good place to start.</p>
                <Link href="/guide" style={{ ...S.btn, textDecoration: "none" }}>Get the free guide</Link>
                {emailBlock}
              </>
            )}

            {(result.outcome === "fits" || result.outcome === "fits_with_changes") && (
              <>
                <h1 style={S.h1}>{result.outcome === "fits" ? "It fits you." : "It fits you — with changes."}</h1>
                {result.named_changes.length > 0 && (
                  <div style={S.card}>
                    <h2 style={{ ...S.h2, marginTop: 0 }}>What we changed for you</h2>
                    {result.named_changes.map((c, i) => (
                      <p key={i} style={S.p}>• {c[0].toUpperCase() + c.slice(1)}.</p>
                    ))}
                  </div>
                )}
                <div style={S.card}>
                  <h2 style={{ ...S.h2, marginTop: 0 }}>Your program, pre-set from your answers</h2>
                  {result.preset_summary.map((l, i) => <p key={i} style={S.p}>{l}</p>)}
                </div>
                {result.matched && (
                  <div style={S.card}>
                    <h2 style={{ ...S.h2, marginTop: 0 }}>{result.matched.name_shown}</h2>
                    <p style={S.p}>{result.matched.why[0].toUpperCase() + result.matched.why.slice(1)}.</p>
                    {result.matched.state === "in_the_works" && (
                      <p style={S.p}>That plan is still in the works — it isn't on sale yet. Flagship covers this problem in the meantime.</p>
                    )}
                  </div>
                )}
                <div style={S.ok}>
                  <h2 style={{ ...S.h2, marginTop: 0 }}>Your next step</h2>
                  <p style={S.p}>
                    Create your free account — your answers come with you, nothing is re-asked. The account
                    opens your 7-day first-week window, and the 4-week trial is there if you want to feel
                    it first.
                  </p>
                  <Link href="/flagship" style={{ ...S.btn, textDecoration: "none" }}>Create your free account</Link>
                  <p style={S.p}>
                    Want your starting numbers first?{" "}
                    <Link href={`/find-your-number?r=${recordId ?? ""}`}>Find your number</Link> — a short
                    at-home test that becomes your baseline.
                  </p>
                </div>
                {emailBlock}
              </>
            )}
          </>
        )}
      </div>
    </div>
    </ProductChrome>
  );
}
