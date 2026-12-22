// S-D02 (preview) — Gate 3 onboarding, spec §2. Route: /get-started
// (pages/onboarding.tsx is the legacy in-person intake and is NOT
// touched). One record, per-record steps: the page renders the
// step the engine says is next (lib/onboarding/view), a step with
// a stored answer is never re-asked, and resume works from any
// device because the record is server-side. DF-8: the trial door
// runs the same full PAR-Q+ + baseline as every purchase door —
// there is no lighter screen anywhere in this page. DF-5: the
// baseline is a day picked within 3 days or Day 1, never a block.

import { useCallback, useEffect, useState } from "react";
import ProductChrome from "../components/shared/ProductChrome";
import Head from "next/head";
import Link from "next/link";
import { ErrorNote, PreviewBand, Progress, S } from "../components/gate3/ui";

interface ParqQuestion { id: string; text: string }
interface A4Choice { plan_id: string; name_shown: string; state: "pickable" | "in_the_works"; is_match: boolean }
interface View {
  record_id: string; email: string | null; variant: string | null;
  steps: string[]; steps_completed: Record<string, string>; steps_skipped: string[];
  status: string; resume_step: string | null; screen_status: string; clearance: string | null;
  doctor_recommendation_raised: boolean; triage_replacement_or_surgery: boolean;
  follow_up: { state: "open" | "disposed"; disposition: string | null; restrictions: string[] } | null;
  baseline: { date: string | null; deferred_to_day1: boolean; test_id: string } | null;
  stated_problems: string[]; quiz_problem: string | null; a4_choices: A4Choice[];
  side_plan_choice: { plan_id: string; granted_at: string } | null; free_plan_banked: boolean;
  equipment_shown_back: string | null;
  quiz_prefill: { equipment_option: string | null; place: string | null };
  first_week: { duration_minutes: number; days: { day_key: string; entries: number; blocked: string | null }[]; side_plan_schedule: string | null } | null;
}
interface Config {
  parq_questions: ParqQuestion[];
  equipment_options: { id: string; label: string; shown_back: string }[];
  training_places: string[];
  problems: { problem_id: string; quiz_option: string }[];
  doors: { trigger: string; door: string; variant: string }[];
  sellable_plans: { id: string; name: string; schedules: string[] }[];
}

const DOOR_LABELS: Record<string, string> = {
  package_list: "Flagship package — $1,200",
  program_only_list: "Flagship program only — $900",
  package_window: "Flagship package — first-week window, $763",
  program_only_window: "Flagship program only — first-week window, $463",
  trial_finisher_window_package: "I finished the trial and bought the package",
  package_completer: "Starter completer — package, $651",
  program_only_completer: "Starter completer — program only, $351",
  package_promo: "Flagship package — quarterly promo, $999",
  side_plan_purchase: "A side plan — $249",
  membership_start: "Membership only",
  trial_start: "The free 4-week trial",
  starter_purchase: "Starter — $149",
};
const STEP_NAMES: Record<string, string> = {
  A1: "Confirm your account", A2: "Safety screen", A3: "Pick your baseline day", A3_side: "Pick your baseline day",
  A4: "Your free side plan", A5: "Your equipment", A6: "Your first week", A6_side: "Your plan's first week",
};
const PLACE_LABELS: Record<string, string> = { home: "Home", hotel: "Hotel / travelling", outside: "Outside", gym: "Gym" };

/** S-A12: the restriction set a doctor's limits are recorded in —
 *  the screening-flag vocabulary in plain words. The member ticks
 *  what their doctor named; the record keeps the flags, and the
 *  program honours them (S-D07 ii). */
const LIMIT_OPTIONS: { flag: string; label: string }[] = [
  { flag: "heart_condition", label: "Heart condition or high blood pressure" },
  { flag: "chest_pain", label: "Chest pain" },
  { flag: "dizziness_balance", label: "Dizziness or balance problems" },
  { flag: "chronic_condition", label: "Another chronic condition" },
  { flag: "medication", label: "A medication I take" },
  { flag: "bone_joint", label: "A bone, joint, or soft-tissue problem" },
  { flag: "supervised_only", label: "Medically supervised activity only" },
];

export default function GetStartedPage() {
  const [view, setView] = useState<View | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // Entry + per-step working state.
  const [email, setEmail] = useState("");
  const [door, setDoor] = useState("package_window");
  const [referral, setReferral] = useState("");
  const [parqAnswers, setParqAnswers] = useState<Record<string, boolean>>({});
  const [waiver, setWaiver] = useState(false);
  const [baselineDate, setBaselineDate] = useState("");
  const [a4Problem, setA4Problem] = useState<string | null>(null);
  const [a4Preview, setA4Preview] = useState<A4Choice[] | null>(null);
  const [a5Option, setA5Option] = useState<string | null>(null);
  const [a5Place, setA5Place] = useState<string>("home");
  const [sidePlan, setSidePlan] = useState<string | null>(null);
  const [sideSchedule, setSideSchedule] = useState<string | null>(null);
  const [limits, setLimits] = useState<string[]>([]);

  const toggleLimit = (flag: string) =>
    setLimits((cur) => (cur.includes(flag) ? cur.filter((f) => f !== flag) : [...cur, flag]));

  const limitsPicker = (
    <fieldset style={{ border: "1px solid #d6d3d1", borderRadius: 10, padding: 12, margin: "10px 0" }}>
      <legend style={{ fontSize: 16, fontWeight: 600, padding: "0 6px" }}>
        Did your doctor set any limits? Tick what they named — the program follows them.
      </legend>
      {LIMIT_OPTIONS.map((o) => (
        <label key={o.flag} style={{ display: "block", fontSize: 16, margin: "6px 0" }}>
          <input type="checkbox" checked={limits.includes(o.flag)} onChange={() => toggleLimit(o.flag)} /> {o.label}
        </label>
      ))}
    </fieldset>
  );

  const load = useCallback(async (qs: string) => {
    const res = await fetch(`/api/get-started?${qs}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Your setup couldn't load. Please try again.");
    setConfig(data.config);
    if (data.view) {
      setView(data.view);
      if (data.view.email) setEmail(data.view.email);
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setNext(params.get("next"));
    const r = params.get("r") ?? params.get("record") ?? localStorage.getItem("flbt_quiz_record") ?? "";
    const em = params.get("email") ?? "";
    const qs = r ? `record_id=${encodeURIComponent(r)}` : em ? `email=${encodeURIComponent(em)}` : "";
    load(qs).catch((e) => { setError(e instanceof Error ? e.message : "Your setup couldn't load."); setLoaded(true); });
  }, [load]);

  // Prefill step state when the view's resume step changes.
  useEffect(() => {
    if (!view) return;
    if (view.resume_step === "A5") {
      setA5Option((cur) => cur ?? view.quiz_prefill.equipment_option);
      const p = view.quiz_prefill.place;
      if (p && ["home", "hotel", "outside", "gym"].includes(p)) setA5Place(p);
    }
    if (view.resume_step === "A4") {
      setA4Problem((cur) => cur ?? view.stated_problems[0] ?? view.quiz_problem);
    }
  }, [view]);

  /** S-A12: fetch this record's doctor summary and save it as the
   *  sheet the member prints for their doctor. */
  async function downloadSummary() {
    if (!view) return;
    const d = await post({ action: "doctor_summary", record_id: view.record_id });
    const summary = d.summary as { plan_name: string; text: string } | undefined;
    if (!summary) return;
    const blob = new Blob([summary.text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "doctor-summary.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function post(body: Record<string, unknown>): Promise<Record<string, unknown>> {
    const res = await fetch("/api/get-started", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "That step didn't save. Please try again.");
    return data;
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "That step didn't save. Please try again."); }
    setBusy(false);
  }

  async function start() {
    await run(async () => {
      const data = await post({ action: "start", email, door, record_id: view?.record_id ?? localStorage.getItem("flbt_quiz_record") ?? undefined });
      setView(data.view as View);
    });
  }

  const planName = (id: string) => config?.sellable_plans.find((p) => p.id === id)?.name ?? id;
  const a4Choices = a4Preview ?? view?.a4_choices ?? [];
  const chosenSidePlan = config?.sellable_plans.find((p) => p.id === sidePlan);
  const doneCount = view ? Object.keys(view.steps_completed).length : 0;

  return (
    <ProductChrome>
    <div style={S.page}>
      <Head>
        <title>Get started | FL Best Trainer (Preview)</title>
        <meta name="robots" content="noindex" />
      </Head>
      <PreviewBand>Onboarding</PreviewBand>
      <div style={S.wrap}>
        <h1 style={S.h1}>Let's set up your program</h1>
        {!loaded && <p style={{ ...S.p, marginTop: 24 }}>Loading your setup…</p>}
        <ErrorNote text={error} />
        {note && <div style={S.banner}><p style={S.p}>{note}</p></div>}

        {loaded && config && (!view || !view.variant) && (
          <div style={S.card}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>First, find your purchase</h2>
            <p style={S.p}>Your email is how your account finds you — the same email you bought or started the trial with.</p>
            <label style={S.label} htmlFor="gs-email">Email</label>
            <input id="gs-email" type="email" autoComplete="email" placeholder="you@example.com" value={email}
              onChange={(e) => setEmail(e.target.value)} style={S.input} />
            <label style={S.label} htmlFor="gs-door">What did you buy or start?</label>
            <select id="gs-door" value={door} onChange={(e) => setDoor(e.target.value)}
              style={{ ...S.input, minHeight: 56 }}>
              {config.doors.map((d) => (
                <option key={d.door} value={d.door}>{DOOR_LABELS[d.door] ?? d.door}</option>
              ))}
            </select>
            <div>
              <button style={{ ...S.btn, ...(busy || !email ? S.btnDisabled : {}) }} onClick={start} disabled={busy || !email}>
                Start my setup
              </button>
            </div>
            {view?.record_id && <p style={S.note}>We found your check answers — they'll carry into your setup, so nothing is asked twice.</p>}
            <p style={S.note}>Preview seam: on the live site, signing in does this step for you.</p>
          </div>
        )}

        {view?.variant && view.status !== "complete" && (
          <Progress index={doneCount} total={view.steps.length}
            label={view.status === "incomplete_by_safety"
              ? "Paused at the safety screen — see below"
              : `Step ${Math.min(doneCount + 1, view.steps.length)} of ${view.steps.length}: ${STEP_NAMES[view.resume_step ?? ""] ?? ""}`} />
        )}

        {view?.variant && view.status === "incomplete_by_safety" && (
          <div style={S.danger}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>See a doctor first — your plan is held for you</h2>
            <p style={S.p}>
              One of your safety answers says a doctor needs to weigh in before you train. Ask them:
              am I cleared to start strength training, and is there anything I should avoid?
            </p>
            <p style={S.p}>
              Your purchase is <strong>not</strong> cancelled and nothing about it changes while you
              wait — your plan is held ready, and setup picks up right here when you're cleared.
            </p>
            <p style={S.p}>
              Take this one-page summary to your doctor — it shows exactly what the program is,
              and has a place for them to write any limits.
            </p>
            <button style={S.btn} disabled={busy} onClick={() => run(downloadSummary)}>
              Download the summary for my doctor
            </button>
            {limitsPicker}
            <button style={S.btn} disabled={busy}
              onClick={() => run(async () => { const d = await post({ action: "clearance", record_id: view.record_id, restrictions: limits }); setView(d.view as View); })}>
              My doctor has cleared me — continue
            </button>
          </div>
        )}

        {view?.variant && view.doctor_recommendation_raised && view.follow_up?.state === "open" && view.status !== "incomplete_by_safety" && (
          <div style={S.card}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>A doctor's go-ahead is recommended</h2>
            <p style={S.p}>
              Your safety screen raised a follow-up — not a stop. You can keep setting up and
              training, and this stays here until it's settled: take the summary to your doctor,
              then record what they said. If they set limits, the program follows them.
            </p>
            <button style={S.btn} disabled={busy} onClick={() => run(downloadSummary)}>
              Download the summary for my doctor
            </button>
            {limitsPicker}
            <div>
              <button style={S.btn} disabled={busy}
                onClick={() => run(async () => { const d = await post({ action: "follow_up_disposition", record_id: view.record_id, disposition: "cleared_with_limits", restrictions: limits }); setView(d.view as View); })}>
                My doctor cleared me with the limits ticked above
              </button>
              <button style={S.btnAlt} disabled={busy}
                onClick={() => run(async () => { const d = await post({ action: "follow_up_disposition", record_id: view.record_id, disposition: "member_confirmed_discussion" }); setView(d.view as View); })}>
                I talked with my doctor — no limits
              </button>
            </div>
          </div>
        )}

        {view?.variant && view.follow_up?.state === "disposed" && (
          <div style={S.card}>
            <p style={S.p}>
              <strong>Doctor follow-up settled.</strong>{" "}
              {view.follow_up.disposition === "cleared_with_limits"
                ? `Your doctor's limits are on your record (${view.follow_up.restrictions.length} recorded) and your program follows them.`
                : "You confirmed the conversation with your doctor — no limits recorded."}
            </p>
          </div>
        )}

        {view?.variant && view.status === "in_progress" && view.resume_step === "A1" && (
          <div style={S.card}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>Your account is ready</h2>
            <p style={S.p}>You're signed in as <strong>{view.email}</strong>, and your purchase is in your account. Everything from here is setup — nothing more to buy.</p>
            <label style={S.label} htmlFor="gs-referral">Did someone send you? Their name or code (optional)</label>
            <input id="gs-referral" type="text" value={referral} onChange={(e) => setReferral(e.target.value)} style={S.input} />
            <div>
              <button style={S.btn} disabled={busy}
                onClick={() => run(async () => { const d = await post({ action: "a1", record_id: view.record_id, referral }); setView(d.view as View); })}>
                Confirm and continue
              </button>
            </div>
          </div>
        )}

        {view?.variant && view.status === "in_progress" && view.resume_step === "A2" && config && (
          <div style={S.card}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>The safety screen</h2>
            <p style={S.p}>Seven questions — the real screen, the same for everyone, before any training is scheduled. Answer honestly; a "yes" never cancels anything.</p>
            {view.triage_replacement_or_surgery && (
              <div style={S.banner}>
                <p style={S.p}><strong>From your check:</strong> you told us about a joint replacement or recent surgery. We recommend a doctor's go-ahead before you start — that recommendation stays at the front, here and in your account.</p>
              </div>
            )}
            {config.parq_questions.map((q) => (
              <div key={q.id} style={{ margin: "18px 0" }}>
                <p style={{ ...S.p, fontWeight: 600 }}>{q.text}</p>
                <button style={{ ...S.btnAlt, minWidth: 96, ...(parqAnswers[q.id] === true ? S.optBtnOn : {}) }}
                  onClick={() => setParqAnswers((prev) => ({ ...prev, [q.id]: true }))} aria-pressed={parqAnswers[q.id] === true}>Yes</button>
                <button style={{ ...S.btnAlt, minWidth: 96, ...(parqAnswers[q.id] === false ? S.optBtnOn : {}) }}
                  onClick={() => setParqAnswers((prev) => ({ ...prev, [q.id]: false }))} aria-pressed={parqAnswers[q.id] === false}>No</button>
              </div>
            ))}
            <button style={{ ...S.optBtn, ...(waiver ? S.optBtnOn : {}) }} onClick={() => setWaiver(!waiver)} aria-pressed={waiver}>
              {waiver ? "✓ " : ""}I have read and accept the waiver
            </button>
            <p style={S.note}><Link href="/waiver">Read the waiver</Link> — it opens in this same site.</p>
            <button style={{ ...S.btn, ...(busy || !waiver || Object.keys(parqAnswers).length < config.parq_questions.length ? S.btnDisabled : {}) }}
              disabled={busy || !waiver || Object.keys(parqAnswers).length < config.parq_questions.length}
              onClick={() => run(async () => {
                const d = await post({ action: "a2", record_id: view.record_id, answers: parqAnswers, waiver_accepted: waiver });
                setView(d.view as View);
                const outcome = d.outcome as { doctor_recommendation_raised?: boolean } | undefined;
                if (outcome?.doctor_recommendation_raised) {
                  setNote("Your screen is recorded. A doctor's go-ahead is recommended before you start — a summary for your doctor lives in your account. You can continue setting up now.");
                }
              })}>
              Record my screen
            </button>
          </div>
        )}

        {view?.variant && view.status === "in_progress" && (view.resume_step === "A3" || view.resume_step === "A3_side") && (
          <div style={S.card}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>Pick your baseline day</h2>
            <p style={S.p}>
              The baseline is your starting number — three short tests, done once, so your progress
              later is measured against you, not against anyone else. Pick a day in the next 3 days,
              or let it be Day 1 of your first week. It never blocks your plan.
            </p>
            <label style={S.label} htmlFor="gs-baseline">Baseline day</label>
            <input id="gs-baseline" type="date" value={baselineDate} onChange={(e) => setBaselineDate(e.target.value)} style={{ ...S.input, maxWidth: 260 }} />
            <div>
              <button style={{ ...S.btn, ...(busy || !baselineDate ? S.btnDisabled : {}) }} disabled={busy || !baselineDate}
                onClick={() => run(async () => { const d = await post({ action: "a3", record_id: view.record_id, date: baselineDate }); setView(d.view as View); })}>
                Book this day
              </button>
              <button style={S.btnAlt} disabled={busy}
                onClick={() => run(async () => { const d = await post({ action: "a3", record_id: view.record_id, defer: true }); setView(d.view as View); })}>
                Do it on Day 1 instead
              </button>
            </div>
          </div>
        )}

        {view?.variant && view.status === "in_progress" && view.resume_step === "A4" && config && (
          <div style={S.card}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>Your free side plan</h2>
            <p style={S.p}>Your package includes one free side plan — a short plan for one specific problem, alongside Flagship. Pick the problem it should work on.</p>
            {!a4Problem && (
              <>
                {config.problems.map((p) => (
                  <button key={p.problem_id} style={S.optBtn}
                    onClick={() => run(async () => {
                      setA4Problem(p.problem_id);
                      const d = await post({ action: "a4_preview", record_id: view.record_id, problem_id: p.problem_id });
                      setA4Preview(d.choices as A4Choice[]);
                    })}>
                    {p.quiz_option}
                  </button>
                ))}
              </>
            )}
            {a4Problem && a4Choices.map((c) => (
              c.state === "pickable" ? (
                <button key={c.plan_id} style={S.optBtn}
                  onClick={() => run(async () => { const d = await post({ action: "a4", record_id: view.record_id, plan_id: c.plan_id, problem_id: a4Problem }); setView(d.view as View); })}>
                  {c.is_match ? "Matches the problem you named: " : ""}<strong>{c.name_shown}</strong> — choose this plan
                </button>
              ) : (
                <div key={c.plan_id} style={{ ...S.card, background: "#f5f5f4" }}>
                  <p style={S.p}><strong>{c.name_shown}</strong> — in the works. It isn't ready to pick yet; Flagship covers this problem in the meantime.</p>
                </div>
              )
            ))}
            {a4Problem && (
              <button style={S.btnAlt} disabled={busy}
                onClick={() => run(async () => { const d = await post({ action: "a4", record_id: view.record_id, skip: true, problem_id: a4Problem }); setView(d.view as View); })}>
                Save my choice for later
              </button>
            )}
            <p style={S.note}>Saving it for later banks the choice on your account — pickable any time, never expiring.</p>
          </div>
        )}

        {view?.variant && view.status === "in_progress" && view.resume_step === "A5" && config && (
          <div style={S.card}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>What do you have to train with?</h2>
            {view.quiz_problem && view.quiz_prefill.equipment_option && (
              <p style={S.p}>From your check — change it if it's wrong; otherwise just confirm.</p>
            )}
            {config.equipment_options.map((o) => (
              <button key={o.id} style={{ ...S.optBtn, ...(a5Option === o.id ? S.optBtnOn : {}) }}
                onClick={() => setA5Option(o.id)} aria-pressed={a5Option === o.id}>
                {o.label}
              </button>
            ))}
            {a5Option && <p style={S.p}>{config.equipment_options.find((o) => o.id === a5Option)?.shown_back}</p>}
            <p style={S.label} id="gs-place-label">Where will you train?</p>
            <div role="group" aria-labelledby="gs-place-label">
              {config.training_places.map((p) => (
                <button key={p} style={{ ...S.btnAlt, ...(a5Place === p ? S.optBtnOn : {}) }}
                  onClick={() => setA5Place(p)} aria-pressed={a5Place === p}>{PLACE_LABELS[p] ?? p}</button>
              ))}
            </div>
            <div>
              <button style={{ ...S.btn, ...(busy || !a5Option ? S.btnDisabled : {}) }} disabled={busy || !a5Option}
                onClick={() => run(async () => { const d = await post({ action: "a5", record_id: view.record_id, option_id: a5Option, place: a5Place }); setView(d.view as View); })}>
                Save my equipment
              </button>
            </div>
          </div>
        )}

        {view?.variant && view.status === "in_progress" && view.resume_step === "A6" && (
          <div style={S.card}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>Your first week</h2>
            <p style={S.p}>Everything's in place. One tap builds your first week — three days, built around your equipment{view.baseline?.deferred_to_day1 ? ", with your baseline as Day 1's first session" : ""}.</p>
            <button style={S.btn} disabled={busy}
              onClick={() => run(async () => { const d = await post({ action: "a6", record_id: view.record_id }); setView(d.view as View); })}>
              Build my first week
            </button>
          </div>
        )}

        {view?.variant && view.status === "in_progress" && view.resume_step === "A6_side" && config && (
          <div style={S.card}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>Put your plan on its schedule</h2>
            <p style={S.label} id="gs-side-plan-label">Your plan</p>
            <div role="group" aria-labelledby="gs-side-plan-label">
              {config.sellable_plans.map((p) => (
                <button key={p.id} style={{ ...S.optBtn, ...(sidePlan === p.id ? S.optBtnOn : {}) }}
                  onClick={() => { setSidePlan(p.id); setSideSchedule(null); }} aria-pressed={sidePlan === p.id}>
                  {p.name}
                </button>
              ))}
            </div>
            {chosenSidePlan && (
              <>
                <p style={S.label} id="gs-side-sched-label">Which days?</p>
                <div role="group" aria-labelledby="gs-side-sched-label">
                  {chosenSidePlan.schedules.map((sc) => (
                    <button key={sc} style={{ ...S.btnAlt, ...(sideSchedule === sc ? S.optBtnOn : {}) }}
                      onClick={() => setSideSchedule(sc)} aria-pressed={sideSchedule === sc}>{sc}</button>
                  ))}
                </div>
              </>
            )}
            <div>
              <button style={{ ...S.btn, ...(busy || !sidePlan || !sideSchedule ? S.btnDisabled : {}) }} disabled={busy || !sidePlan || !sideSchedule}
                onClick={() => run(async () => { const d = await post({ action: "a6_side", record_id: view.record_id, plan_id: sidePlan, schedule: sideSchedule }); setView(d.view as View); })}>
                Build my first week
              </button>
            </div>
          </div>
        )}

        {view?.variant && view.status === "complete" && (
          <div style={S.ok}>
            <h2 style={{ ...S.h2, marginTop: 0 }}>You're all set</h2>
            <p style={S.p}>
              Baseline: {view.baseline?.deferred_to_day1 ? "Day 1 of your first week" : view.baseline?.date ? `booked for ${view.baseline.date}` : "recorded"}.
            </p>
            {view.equipment_shown_back && <p style={S.p}>{view.equipment_shown_back}</p>}
            {view.side_plan_choice && <p style={S.p}>Your free side plan: <strong>{planName(view.side_plan_choice.plan_id)}</strong>.</p>}
            {!view.side_plan_choice && view.free_plan_banked && <p style={S.p}>Your free side plan is waiting — pick it any time from your account. It never expires.</p>}
            {view.first_week && (
              <p style={S.p}>
                First week built: {view.first_week.days.map((d) => `${d.day_key[0].toUpperCase() + d.day_key.slice(1)} (${d.entries} exercises${d.blocked ? ` — ${d.blocked}` : ""})`).join(" · ")}
                {view.first_week.duration_minutes > 0 ? ` — ${view.first_week.duration_minutes} minutes a day.` : "."}
              </p>
            )}
            <p style={S.p}>Your retest comes at the end of your first block — same tests, your numbers against your numbers.</p>
            <Link href={`/member-account?email=${encodeURIComponent(view.email ?? email)}`} style={{ ...S.btn, textDecoration: "none" }}>Go to your account</Link>
            {next && <Link href={next} style={{ ...S.btnAlt, textDecoration: "none" }}>Continue to your number test</Link>}
          </div>
        )}
      </div>
    </div>
    </ProductChrome>
  );
}
