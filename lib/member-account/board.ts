// S-C9b — the Shared Board (community, C-09's design of record).
// One board inside the member account where members post wins and
// progress and read each other's. The bounds are the design's:
//
// - Member-to-member only. The business never posts, never replies,
//   never messages — the board says so at the top, in plain words.
// - The rules are enforced by the system, not a moderator's day:
//   no medical advice, no contact details, no links, no before/
//   after weight claims. A post that trips a rule is HELD — never
//   shown to anyone but its author, who sees the rule it tripped.
// - Support-shaped posts are not posts: the poster gets the
//   standing line and the help link instead (zero-contact: pages
//   answer everything a conversation would).
// - A member can hide any post from their own view; reporting is
//   one tap, and three reports hide a post for everyone pending
//   the weekly review queue (a Grim-side batch, never Gavin's).
// - The safety hold applies by name: a member whose screen is
//   incomplete-by-safety can READ the board but cannot post until
//   clearance is recorded (the C-10 hold, applied here).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export type PostState = "visible" | "held" | "hidden_by_reports";

export interface BoardPost {
  post_id: string;
  author_email: string;
  /** The first name the member signs with — never an email. */
  display_name: string;
  text: string;
  at: string;
  state: PostState;
  /** The rule a held post tripped (named to its author only). */
  held_rule: string | null;
  /** Distinct reporter emails. Three hide the post for everyone. */
  reports: string[];
}

export interface BoardData {
  posts: BoardPost[];
  /** Per-member "not for me" hides: email → post ids. */
  hidden: Record<string, string[]>;
}

export interface BoardStore {
  read(): BoardData;
  write(data: BoardData): void;
}

export class InMemoryBoardStore implements BoardStore {
  private data: BoardData = { posts: [], hidden: {} };
  read(): BoardData { return JSON.parse(JSON.stringify(this.data)) as BoardData; }
  write(data: BoardData): void { this.data = JSON.parse(JSON.stringify(data)) as BoardData; }
}

export class FileBoardStore implements BoardStore {
  constructor(private readonly path: string) {}
  read(): BoardData {
    if (!existsSync(this.path)) return { posts: [], hidden: {} };
    return JSON.parse(readFileSync(this.path, "utf8")) as BoardData;
  }
  write(data: BoardData): void {
    mkdirSync(dirname(this.path), { recursive: true });
    writeFileSync(this.path, JSON.stringify(data, null, 2));
  }
}

// ---------------------------------------------------------------------------
// The rules screen — a first-pass system screen; the weekly review
// queue is its backstop, exactly as the design frames it.
// ---------------------------------------------------------------------------

export type ScreenOutcome =
  | { kind: "ok" }
  | { kind: "held"; rule: string }
  | { kind: "support" };

const LINK_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co)\b)/i;
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PHONE_RE = /(\+?1[\s.-]?)?(\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/;
const WEIGHT_CLAIM_RE = /\b(lost|down|dropped|shed)\s+\d+\s*(lb|lbs|pounds|kg|kilos)\b|\bweigh\w*\s+(now\s+)?\d/i;
const MEDICAL_ADVICE_RES: { re: RegExp; label: string }[] = [
  { re: /\byou should (take|try|stop taking|ask for)\b/i, label: "medical advice" },
  { re: /\b(ask|tell) your doctor (for|to prescribe)\b/i, label: "medical advice" },
  { re: /\b(dosage|dose of|mg of|prescription|diagnos\w+|cures?|treats? (my|your))\b/i, label: "medical advice" },
  { re: /\b(ibuprofen|acetaminophen|meloxicam|tramadol|metformin)\b/i, label: "medical advice" },
];
const SUPPORT_RE = /\b(how do i|how can i|i need to) (cancel|change|update|reset|refund)|refund|customer (service|support)|can'?t (log|sign) in|password reset|billing question/i;

export function screenPostText(text: string): ScreenOutcome {
  if (SUPPORT_RE.test(text)) return { kind: "support" };
  // Contact details first: an email address contains a domain the
  // link pattern would otherwise claim, and the member deserves
  // the true rule named.
  if (EMAIL_RE.test(text) || PHONE_RE.test(text)) {
    return { kind: "held", rule: "no contact details — the board carries no email addresses or phone numbers" };
  }
  if (LINK_RE.test(text)) return { kind: "held", rule: "no links — the board carries no links" };
  if (WEIGHT_CLAIM_RE.test(text)) {
    return { kind: "held", rule: "no before/after weight claims — post the win, not the number on the scale" };
  }
  for (const { re, label } of MEDICAL_ADVICE_RES) {
    if (re.test(text)) return { kind: "held", rule: `no ${label} — what worked for one body is not advice for another` };
  }
  return { kind: "ok" };
}

/** A display name is a first name: letters and spaces, no digits,
 *  nothing contact-shaped. */
export function validDisplayName(name: string): boolean {
  const n = name.trim();
  return n.length >= 2 && n.length <= 30 && /^[A-Za-z][A-Za-z' -]*$/.test(n);
}

// ---------------------------------------------------------------------------
// The board operations.
// ---------------------------------------------------------------------------

export type PostOutcome =
  | { kind: "posted"; post: BoardPost }
  | { kind: "held"; rule: string }
  | { kind: "support" }
  | { kind: "refused_safety_hold" }
  | { kind: "refused_name" }
  | { kind: "refused_empty" };

let seq = 0;

export function postToBoard(
  store: BoardStore,
  input: { email: string; display_name: string; text: string; safety_hold: boolean; at: string },
): PostOutcome {
  if (input.safety_hold) return { kind: "refused_safety_hold" };
  const text = input.text.trim();
  if (!text) return { kind: "refused_empty" };
  if (!validDisplayName(input.display_name)) return { kind: "refused_name" };
  const screen = screenPostText(text);
  if (screen.kind === "support") return { kind: "support" };
  const data = store.read();
  const post: BoardPost = {
    post_id: `post-${input.at.slice(0, 10)}-${++seq}-${data.posts.length + 1}`,
    author_email: input.email.toLowerCase(),
    display_name: input.display_name.trim(),
    text,
    at: input.at,
    state: screen.kind === "held" ? "held" : "visible",
    held_rule: screen.kind === "held" ? screen.rule : null,
    reports: [],
  };
  data.posts.push(post);
  store.write(data);
  return screen.kind === "held" ? { kind: "held", rule: screen.rule } : { kind: "posted", post };
}

export interface BoardFeedPost {
  post_id: string;
  display_name: string;
  text: string;
  at: string;
  mine: boolean;
  /** Set only on the author's own held posts. */
  held_rule: string | null;
}

/** What one member sees: everyone's visible posts, their own held
 *  posts (with the rule named), minus anything they hid. Reported-
 *  hidden and others' held posts never appear. */
export function boardFeed(store: BoardStore, email: string): BoardFeedPost[] {
  const data = store.read();
  const me = email.toLowerCase();
  const hidden = new Set(data.hidden[me] ?? []);
  return data.posts
    .filter((p) => !hidden.has(p.post_id))
    .filter((p) => p.state === "visible" || (p.state === "held" && p.author_email === me))
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .map((p) => ({
      post_id: p.post_id, display_name: p.display_name, text: p.text, at: p.at,
      mine: p.author_email === me, held_rule: p.state === "held" ? p.held_rule : null,
    }));
}

export function hidePost(store: BoardStore, email: string, postId: string): void {
  const data = store.read();
  const me = email.toLowerCase();
  const set = new Set(data.hidden[me] ?? []);
  set.add(postId);
  data.hidden[me] = [...set];
  store.write(data);
}

/** One tap, once per member per post; the third distinct report
 *  hides the post for everyone, pending the review queue. */
export function reportPost(store: BoardStore, email: string, postId: string): BoardPost | null {
  const data = store.read();
  const post = data.posts.find((p) => p.post_id === postId);
  if (!post) return null;
  const me = email.toLowerCase();
  if (post.author_email === me) return post; // your own post: use hide/delete-by-hide instead
  if (!post.reports.includes(me)) post.reports.push(me);
  if (post.reports.length >= 3 && post.state === "visible") post.state = "hidden_by_reports";
  store.write(data);
  return post;
}

/** The weekly review queue (Grim-side batch): held posts and
 *  report-hidden posts, oldest first. */
export function reviewQueue(store: BoardStore): BoardPost[] {
  return store.read().posts
    .filter((p) => p.state !== "visible")
    .sort((a, b) => (a.at < b.at ? -1 : 1));
}
