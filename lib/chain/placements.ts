// S-F4 (G1 plan Stage 4) — the quiz's five placements, from the
// Gate 3 spec §3.1, as config data (no placement exists in code
// alone; dropping a specced placement is a ruling, not an edit —
// Round-1 Stan B6 restored the class-page placement to this
// list). The /flagship placement rides DF-2's flag, default OFF.

export interface QuizPlacement {
  id: string;
  surface: string;
  detail: string;
  enabled: boolean;
  flag: string | null; // the config flag that gates it, when any
}

export const QUIZ_PLACEMENTS: QuizPlacement[] = [
  {
    id: "blog_cta",
    surface: "Blog posts",
    detail: "Blog CTAs in cluster order: safety_permission first, then starting_point, independence_problem, setting_trust (Thought Clusters order).",
    enabled: true,
    flag: null,
  },
  {
    id: "guide_sequence",
    surface: "Guide follow-up sequence",
    detail: "One step inside the guide follow-up email sequence (the guide's own next step after capture).",
    enabled: true,
    flag: null,
  },
  {
    id: "start_secondary",
    surface: "/start",
    detail: "A secondary line on /start, under the guide offer — never competing with the page's one job.",
    enabled: true,
    flag: null,
  },
  {
    id: "class_page",
    surface: "Classes page",
    detail: "The class-page link (restored by Round-1 Stan B6 — it was silently dropped in the plan's first draft).",
    enabled: true,
    flag: null,
  },
  {
    id: "flagship_link",
    surface: "/flagship",
    detail: "The /flagship link, behind DF-2's flag.",
    enabled: false,
    flag: "DF2_QUIZ_ON_FLAGSHIP",
  },
];

export function enabledPlacements(): QuizPlacement[] {
  return QUIZ_PLACEMENTS.filter((p) => p.enabled);
}
