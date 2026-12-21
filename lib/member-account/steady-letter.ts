// S-C10 (G1 plan Stage 3) — the Steady Letter, member edition:
// the weekly membership delivery as a segment of the newsletter
// system (members only, cycle-aware). Production rides the live
// newsletter machinery; this module is the member edition's
// segment + render. THE SAFETY HOLD APPLIES BY NAME (Round-2
// Bell N-2): an incomplete-by-safety member receives NO training
// content in the Letter until clearance is recorded — their
// edition carries the letter's non-training parts only. Sends
// stay Gavin/Grim-only until launch (the plan's gate); the test
// edition renders to those addresses only.

export interface LetterMember {
  person_id: string;
  email: string;
  membership_state: "active" | "lapsed" | "none";
  onboarding_state: string;
  cycle_index: number; // the member's current 4-week cycle (cycle-aware content keys off it)
}

export interface LetterEdition {
  to: string;
  subject: string;
  body: string;
  cta_link: string;
  training_content_included: boolean;
}

const TEST_RECIPIENTS = ["gavin@flbesttrainer.com", "grim@flbesttrainer.com"];
const ACCOUNT_LINK = "https://flbesttrainer.com/member-account";

/** The member segment: current members only (not lapsed, not
 *  non-members), whatever their safety state — the hold shapes
 *  the EDITION, never the membership of the segment. */
export function letterSegment(members: LetterMember[]): LetterMember[] {
  return members.filter((m) => m.membership_state === "active");
}

export function renderEdition(member: LetterMember, input: {
  week_label: string;
  letter_body: string; // the week's letter, in Gavin's voice
  training_block: string | null; // this week's training content, when the edition carries any
}): LetterEdition {
  const held = member.onboarding_state === "incomplete-by-safety";
  const includeTraining = !held && input.training_block !== null;
  return {
    to: member.email,
    subject: `The Steady Letter — ${input.week_label}`,
    body: includeTraining
      ? `${input.letter_body}\n\n${input.training_block}\n\nYour account: ${ACCOUNT_LINK}`
      : `${input.letter_body}\n\nYour account: ${ACCOUNT_LINK}`,
    cta_link: ACCOUNT_LINK,
    training_content_included: includeTraining,
  };
}

/** The pre-launch test edition: rendered ONLY to the Gavin/Grim
 *  test addresses, from the member segment — the plan's gate,
 *  enforced here rather than by convention. */
export function testEdition(members: LetterMember[], input: {
  week_label: string; letter_body: string; training_block: string | null;
}): LetterEdition[] {
  const segment = letterSegment(members);
  const first = segment[0];
  if (!first) return [];
  return TEST_RECIPIENTS.map((to) => ({ ...renderEdition(first, input), to }));
}
