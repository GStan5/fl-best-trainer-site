// Journey preview view-model: plain-language stages from the wired
// simulation receipts. No prices/copy/content claims are rendered;
// gated items show as seams. Synthetic fixture, preview only.
export const SCREENS = Object.freeze([
  Object.freeze({ id: "journey", label: "Customer journey" }),
  Object.freeze({ id: "templates", label: "Program templates" }),
  Object.freeze({ id: "account", label: "Account (in-memory preview)" }),
  Object.freeze({ id: "branch", label: "Trial branch" }),
  Object.freeze({ id: "seams", label: "Still gated" }),
]);
export const PALETTE = Object.freeze({
  navy: "#0A1A3F", ink: "#0A1A3F", muted: "#33415C", bg: "#F5F7FA",
  card: "#FFFFFF", line: "#C9D4E6", seamBg: "#FFF4E0", seamInk: "#7A4A00",
});

const DETAIL = Object.freeze({
  discovery: "Arrived from a blog post; source and angle tagged.",
  guide: "Free guide sent in simulation; marketing mail stays gated.",
  offer: "Eager-buyer price resolved by the offer system, not typed in.",
  checkout: "Access granted only after the payment webhook; replay grants nothing twice.",
  onboarding: "Equipment, level, days, and 30/60 minutes fitted; content is a seam.",
  templates: "Access granted, but real content is still owed: not trainable, not sellable.",
  persistence: "Facts saved to an in-memory event log; snapshot restore proven, no database.",
  "fixture-templates": "Synthetic fixture only: proves training and logging wiring, not real content.",
  tracker: "Baseline, 12 complete weeks, flat retest — facts, not assertions.",
  money: "Tenure free weeks and guarantee credit both pay; credit, never cash.",
  "side-plan": "Problem matched to a plan (synthetic catalog fixture).",
  support: "Written Fix queued, built, and checked by a different person.",
  referral: "First-touch attribution kept; reward decision still gated.",
  measurement: "One lead, one buyer: counted as a single dot, not judged.",
});

export function journeyView(result) {
  return Object.freeze({
    screen: "journey", previewOnly: true, live: false, synthetic: true,
    stages: Object.freeze(result.timeline.map((s, i) => Object.freeze({
      step: i + 1, id: s.id, label: s.label, detail: DETAIL[s.id] ?? null }))),
  });
}
export function branchView(result) {
  const next = result.branch[0].receipt.nextStep;
  return Object.freeze({
    screen: "branch", previewOnly: true, live: false, synthetic: true,
    stages: Object.freeze([
      Object.freeze({ step: 1, id: "trial", label: "Free trial, then expiry",
        detail: "Baseline and proof carried; completer price decision still open." }),
      Object.freeze({ step: 2, id: "winback", label: "One next step, matched to the reason",
        detail: `Reason: ${next.segment}. No discount; copy still gated.` }),
    ]),
  });
}
export function seamsView(result) {
  return Object.freeze({
    screen: "seams", previewOnly: true, live: false, synthetic: true,
    seams: Object.freeze(result.seams.map((s) => Object.freeze({ ...s }))),
  });
}

const receiptOf = (result, id) => result.timeline.find((s) => s.id === id).receipt;
const blank = (v) => (v === null || v === undefined ? "blank (gated)" : String(v));
const rows = (list) => Object.freeze(list.map(([label, value]) =>
  Object.freeze({ label, value: String(value) })));

// Template screen derived from the real-gate + fixture receipts. Real
// config shows gated seams; fixture rows are labelled synthetic and
// carry no content ids, prices, or proof.
export function templatesView(result) {
  const real = receiptOf(result, "templates");
  const fixture = receiptOf(result, "fixture-templates");
  const week = fixture.flagshipWeek;
  return Object.freeze({
    screen: "templates", previewOnly: true, live: false, synthetic: true,
    sections: Object.freeze([
      Object.freeze({ id: "real-templates", title: "Real templates — gated",
        rows: rows([
          ["Flagship trainable", real.flagship.completeness.trainable],
          ["Flagship sellable", real.flagship.completeness.sellable],
          ["Flagship content seams open", real.flagship.completeness.missingSeams.length],
          ["Flagship blockers", real.flagship.completeness.sellableBlockers.join(", ")],
          ["Access basis (from webhook)", blank(real.flagship.access.basis)],
          ["Template price", blank(real.flagship.completeness.price.priceMinor)],
          ["Starter trainable", real.starter.completeness.trainable],
          ["Starter sellable", real.starter.completeness.sellable],
          ["Starter placement shape", blank(real.starter.placement.shape)],
        ]) }),
      Object.freeze({ id: "fixture-templates",
        title: "Synthetic fixture wiring — not real content",
        rows: rows([
          ["Fixture sellable", fixture.completeness.flagship.sellable],
          ["Fixture week", week.sessions.map((s) => `${s.dateIso} ${s.kind}`).join("; ")],
          ["Day offsets (any 3 days)", week.dayOffsets.join(" / ")],
          ["30 minute fit", `${fixture.fit30.slots.length} slots, est. ${fixture.fit30.estimatedMinutes} min`],
          ["60 minute fit", `${fixture.fit60.slots.length} slots, est. ${fixture.fit60.estimatedMinutes} min`],
          ["Starter at 17 full + 1 partial",
            `completed: ${fixture.starterAtPartial.completion.completed} (partial never counts)`],
          ["Starter at 18 full",
            `completed: ${fixture.starterEvaluation.completion.completed} on ${blank(fixture.starterEvaluation.completion.completedOn)}`],
          ["Completer eligibility", blank(fixture.starterEvaluation.completion.completer.eligible)],
          ["Completer price", blank(fixture.starterEvaluation.completion.completer.priceMinor)],
          ["Last time (proposed)", fixture.lastTime.hasHistory
            ? `${fixture.lastTime.daysAgo} days ago, status ${fixture.lastTime.status}`
            : "blank (seam)"],
        ]) }),
    ]),
  });
}

// Account screen derived from the persistence receipt + account
// view-model: owned forever vs membership access, credit, and the
// restore / offline-conflict proof. The store is in-memory only, so
// the upstream account screen's device/sync wording is relabelled
// here at the journey layer: no device storage or sync is claimed.
export function accountView(result) {
  const p = receiptOf(result, "persistence");
  const fixture = receiptOf(result, "fixture-templates");
  const overview = p.account.screens.find((s) => s.id === "overview");
  const sync = p.account.screens.find((s) => s.id === "sync");
  const pending = Object.fromEntries(sync.rows)["Waiting to sync"];
  return Object.freeze({
    screen: "account", previewOnly: true, live: false, synthetic: true,
    sections: Object.freeze([
      Object.freeze({ id: "account-overview", title: overview.title,
        rows: rows(overview.rows) }),
      Object.freeze({ id: "account-progress",
        title: "Progress facts (in-memory preview)",
        rows: rows(p.state.progress.map((x) => [x.label, x.value])) }),
      Object.freeze({ id: "account-sync",
        title: "Storage (in-memory preview only)",
        rows: rows([
          ["Storage", "In-memory only — no device storage, no sync"],
          ["Held in offline queue (preview)", pending],
          ["Offline flush", `${p.offline.flush.receipts.length} appended in memory, ${p.offline.flush.deadLettered} dead-lettered`],
          ["Offline conflict", p.offline.conflict
            ? `${p.offline.conflict.code}; ${p.offline.pendingCount} event(s) retained, none dropped`
            : "none"],
          ["Snapshot restore", p.restore.stateMatches ? "state matches after restore" : "mismatch"],
          ["Cross-profile restore", `${p.restore.crossProfile.status} (${blank(p.restore.crossProfile.code)})`],
          ["Fixture session facts (in-memory)", fixture.fixtureState.progress.length],
          ["Database", blank(p.database)],
        ]) }),
    ]),
  });
}
