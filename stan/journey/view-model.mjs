// Journey preview view-model: plain-language stages from the wired
// simulation receipts. No prices/copy/content claims are rendered;
// gated items show as seams. Synthetic fixture, preview only.
export const SCREENS = Object.freeze([
  Object.freeze({ id: "journey", label: "Customer journey" }),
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
