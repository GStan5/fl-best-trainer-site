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
  // S-A12: the doctor summary + follow-up state (API-carried).
  doctor_summary?: { plan_name: string; text: string; legal_status: string; path: "gate" | "follow_up" } | null;
  follow_up?: { state: "open" | "disposed"; disposition: string | null; restrictions: string[] } | null;
  clearance_recorded?: string | null;
  // S-C9b: the Shared Board feed + posting right + last outcome.
  board?: { post_id: string; display_name: string; text: string; at: string; mine: boolean; held_rule: string | null }[];
  board_can_post?: boolean;
  board_outcome?: string;
  board_rule?: string;
  // S-C8: the founding wall's consent (founding members only).
  wall?: { is_founding: boolean; consent: { consent: string; display_name: string | null } | null };
}

/** S-C8 — the founding wall consent: a founder's name is listed
 *  only with consent, and the member can change it at any time. */
function WallSection({ view, act }: { view: AccountView; act: (body: Record<string, string | string[]>) => Promise<AccountView | null> }) {
  const [name, setName] = useState(view.wall?.consent?.display_name ?? "");
  if (!view.wall?.is_founding) return null;
  const consent = view.wall.consent;
  return (
    <section style={{ border: "1px solid #999", padding: 12 }}>
      <h2 style={{ marginTop: 0 }}>The founding wall</h2>
      <p>
        Founding members may be listed by name on the founding wall — names only, never results
        or numbers. Only with your permission, and you can change your mind here at any time.
      </p>
      {consent?.consent === "granted" ? (
        <>
          <p>You are listed as <strong>{consent.display_name ?? "(no name recorded)"}</strong>.</p>
          <button type="button" onClick={() => act({ action: "wall_consent", consent: "revoked" })}
            style={{ minHeight: 48, padding: "0 22px", fontSize: 16 }}>
            Take my name off the wall
          </button>
        </>
      ) : (
        <>
          <p>{consent ? "You are not listed on the wall." : "You haven't answered yet — the default is not listed."}</p>
          <label>
            Name as it should appear{" "}
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} style={{ fontSize: 16, padding: 6 }} />
          </label>{" "}
          <button type="button" onClick={() => act({ action: "wall_consent", consent: "granted", display_name: name })}
            style={{ minHeight: 48, padding: "0 22px", fontSize: 16 }}>
            List my name on the wall
          </button>{" "}
          <button type="button" onClick={() => act({ action: "wall_consent", consent: "refused" })}
            style={{ minHeight: 48, padding: "0 22px", fontSize: 16 }}>
            No — keep my name off
          </button>
        </>
      )}
    </section>
  );
}

/** S-C9b — the Shared Board: members talking to members. The
 *  standing line at the top is the design's promise, kept in the
 *  open: the business never posts and never replies here. */
function BoardSection({ view, act }: {
  view: AccountView;
  act: (body: Record<string, string | string[]>) => Promise<AccountView | null>;
}) {
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const feed = view.board ?? [];
  const submit = async () => {
    const next = await act({ action: "board_post", display_name: name, text });
    if (!next) return;
    if (next.board_outcome === "posted") { setText(""); setNote("Posted — thank you for sharing it."); }
    else if (next.board_outcome === "held") setNote(`Not posted — the board's rules: ${next.board_rule ?? "that trips a board rule"}.`);
    else if (next.board_outcome === "support") setNote("That one isn't for the board — questions about your account are answered by the pages of this site, starting with your account summary above. Nothing here is answered by the business.");
    else if (next.board_outcome === "refused_safety_hold") setNote("Your safety step comes first — once your clearance is recorded, you can post. Reading is open now.");
    else if (next.board_outcome === "refused_name") setNote("Sign with a plain first name (letters only) — no emails, numbers, or handles.");
    else if (next.board_outcome === "refused_empty") setNote("Write something first.");
  };
  return (
    <section style={{ border: "1px solid #999", padding: 12 }}>
      <h2 style={{ marginTop: 0 }}>The Shared Board</h2>
      <p>
        <strong>This board is members talking to members.</strong> FL Best Trainer does not post
        here and does not reply — nothing posted here is answered by the business. Share a win,
        a milestone, a hard week gotten through. The board's rules are kept by the system: no
        medical advice, no contact details, no links, no weight numbers.
      </p>
      {view.board_can_post ? (
        <div>
          <label>
            Your first name{" "}
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} style={{ fontSize: 16, padding: 6 }} />
          </label>
          <br />
          <label>
            Your post{" "}
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} style={{ width: "100%", fontSize: 16, padding: 6 }} />
          </label>
          <br />
          <button type="button" onClick={submit} style={{ minHeight: 48, padding: "0 22px", fontSize: 16 }}>
            Post to the board
          </button>
        </div>
      ) : (
        <p><strong>Reading is open.</strong> Posting opens once your safety clearance is recorded — your doctor step comes first.</p>
      )}
      {note && <p role="status">{note}</p>}
      {feed.length === 0 && <p>No posts yet — the first win could be yours.</p>}
      {feed.map((p) => (
        <article key={p.post_id} style={{ borderTop: "1px solid #ccc", padding: "8px 0" }}>
          <p style={{ margin: "2px 0" }}><strong>{p.display_name}</strong> · {p.at.slice(0, 10)}</p>
          <p style={{ margin: "2px 0", fontSize: 17 }}>{p.text}</p>
          {p.held_rule && <p style={{ margin: "2px 0" }}><em>Held by the board's rules ({p.held_rule}) — only you can see this.</em></p>}
          {!p.mine && (
            <span>
              <button type="button" onClick={() => act({ action: "board_hide", post_id: p.post_id })} style={{ minHeight: 40, marginRight: 8 }}>
                Hide from my view
              </button>
              <button type="button" onClick={() => act({ action: "board_report", post_id: p.post_id })} style={{ minHeight: 40 }}>
                Report
              </button>
            </span>
          )}
        </article>
      ))}
    </section>
  );
}

const LIMIT_OPTIONS: { flag: string; label: string }[] = [
  { flag: "heart_condition", label: "Heart condition or high blood pressure" },
  { flag: "chest_pain", label: "Chest pain" },
  { flag: "dizziness_balance", label: "Dizziness or balance problems" },
  { flag: "chronic_condition", label: "Another chronic condition" },
  { flag: "medication", label: "A medication I take" },
  { flag: "bone_joint", label: "A bone, joint, or soft-tissue problem" },
  { flag: "supervised_only", label: "Medically supervised activity only" },
];

/** S-A12 — the doctor section: the generated summary as a download,
 *  and the limits-return for whichever A2 path the member is on. */
function DoctorSection({ view, act }: { view: AccountView; act: (body: Record<string, string | string[]>) => void }) {
  const [limits, setLimits] = useState<string[]>([]);
  const summary = view.doctor_summary;
  if (!summary) return null;
  const toggle = (flag: string) =>
    setLimits((cur) => (cur.includes(flag) ? cur.filter((f) => f !== flag) : [...cur, flag]));
  const download = () => {
    const blob = new Blob([summary.text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "doctor-summary.txt";
    a.click();
    URL.revokeObjectURL(url);
  };
  const picker = (
    <fieldset style={{ border: "1px solid #999", padding: 12, margin: "10px 0" }}>
      <legend style={{ fontSize: 16, fontWeight: 600, padding: "0 6px" }}>
        Did your doctor set any limits? Tick what they named — the program follows them.
      </legend>
      {LIMIT_OPTIONS.map((o) => (
        <label key={o.flag} style={{ display: "block", fontSize: 16, margin: "6px 0" }}>
          <input type="checkbox" checked={limits.includes(o.flag)} onChange={() => toggle(o.flag)} /> {o.label}
        </label>
      ))}
    </fieldset>
  );
  return (
    <section style={{ border: "1px solid #999", padding: 12 }}>
      <h2 style={{ marginTop: 0 }}>For your doctor</h2>
      <p>
        This one-page summary shows your doctor exactly what your program ({summary.plan_name}) is,
        with a place for them to write any limits.
      </p>
      <button type="button" onClick={download} style={{ minHeight: 48, padding: "0 22px", fontSize: 16 }}>
        Download the summary for my doctor
      </button>
      {summary.path === "gate" && !view.clearance_recorded && (
        <>
          {picker}
          <button type="button" onClick={() => act({ action: "doctor_clearance", restrictions: limits })}
            style={{ minHeight: 48, padding: "0 22px", fontSize: 16 }}>
            My doctor has cleared me — record it
          </button>
        </>
      )}
      {summary.path === "gate" && view.clearance_recorded && (
        <p>Your clearance is recorded{view.follow_up ? "" : ""} — your week is below.</p>
      )}
      {summary.path === "follow_up" && view.follow_up?.state === "open" && (
        <>
          {picker}
          <button type="button" onClick={() => act({ action: "follow_up_disposition", disposition: "cleared_with_limits", restrictions: limits })}
            style={{ minHeight: 48, padding: "0 22px", fontSize: 16, marginRight: 8 }}>
            My doctor cleared me with the limits ticked above
          </button>
          <button type="button" onClick={() => act({ action: "follow_up_disposition", disposition: "member_confirmed_discussion" })}
            style={{ minHeight: 48, padding: "0 22px", fontSize: 16 }}>
            I talked with my doctor — no limits
          </button>
        </>
      )}
      {summary.path === "follow_up" && view.follow_up?.state === "disposed" && (
        <p>
          Settled with your doctor
          {view.follow_up.disposition === "cleared_with_limits"
            ? ` — ${view.follow_up.restrictions.length} limit(s) on your record, and your program follows them.`
            : " — no limits recorded."}
        </p>
      )}
    </section>
  );
}

function SelfCheckForm({ onSubmit }: { onSubmit: (body: Record<string, string>) => void }) {
  const [sessions, setSessions] = useState("most");
  const [body, setBody] = useState("fine");
  const [dizziness, setDizziness] = useState(false);
  const [formFailed, setFormFailed] = useState(false);
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      onSubmit({
        week_index: "1", sessions, body,
        dizziness: dizziness ? "yes" : "no", form_check_failed: formFailed ? "yes" : "no",
      });
    }}>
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
      {/* S-A6c surface: the two triggers the lib wires to the same
          boundary path as sharp pain. */}
      <label>
        <input type="checkbox" checked={dizziness} onChange={(e) => setDizziness(e.target.checked)} />{" "}
        I felt dizzy, or lost my balance, this week
      </label>
      <br />
      <label>
        <input type="checkbox" checked={formFailed} onChange={(e) => setFormFailed(e.target.checked)} />{" "}
        I couldn't keep good form on an exercise this week
      </label>
      <br />
      <button type="submit">Save my check</button>
      {(body === "sharp_pain" || dizziness || formFailed) && <p><strong>Stop and get checked</strong> if you have sharp pain, numbness or tingling, or pain that does not settle. Your summary for your doctor is below, on this page.</p>}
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

  const act = async (body: Record<string, string | string[]>): Promise<AccountView | null> => {
    const res = await fetch("/api/member-account", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, ...body }),
    });
    if (!res.ok) return null;
    const next = (await res.json()) as AccountView;
    setView(next);
    return next;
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
          <DoctorSection view={view} act={act} />
          <BoardSection view={view} act={act} />
          <WallSection view={view} act={act} />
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
