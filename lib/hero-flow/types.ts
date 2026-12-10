// Hero-flow state shapes — the merged flow (brief §6 + lock-in review §3).
// Mock/preview only: state lives in memory on the page; the shapes mirror
// what the real account/window/trial tables will hold. No database.

export type FlowStage =
  | "landing" // no account yet
  | "window_open" // account created; 7-day $763 window open
  | "window_closed" // window lapsed with no buy and no trial start
  | "trial_active" // 4-week trial running (lock armed only if started in-window)
  | "return_window" // trial complete; 48h locked-price return open
  | "choice_list" // at the list-price choice screen (post-lapse or no-lock trial end)
  | "owned" // bought Flagship (see purchase.via)
  | "starter_active" // took the Starter downsell
  | "guide_captured"; // last-resort guide capture (from landing)

export type LockStatus =
  | "claimed_unarmed" // account created; price claimed, lock NOT yet armed
  | "armed" // trial started in-window; price locked for the return window
  | "return_open" // trial complete; 48h return running
  | "spent" // bought at the locked price
  | "closed"; // return window lapsed unspent (or never armed and window closed)

// The price_lock record (review §2 — one shape, countable, honored across
// later price changes because the price is stored ON the record).
export interface PriceLock {
  account_id: string;
  locked_package_price: number;
  claimed_at: string; // ISO — account creation
  source_window: string; // FLOW_CONFIG.lock_source_window
  armed_at: string | null; // set when the trial starts in-window
  return_window_opens_at: string | null; // set at trial completion
  return_window_closes_at: string | null; // opens_at + 48h
  status: LockStatus;
}

export interface MockEmail {
  kind: "purchase_link" | "lock_return_open" | "lock_return_closing";
  to: string;
  subject: string;
  // SEAM: in production these are sent by the governed email system; in the
  // preview they are recorded here and shown, never sent.
  seam_note: string;
}

export interface Purchase {
  kind: "package" | "program_only";
  price: number;
  via: "window" | "trial_early" | "lock_return" | "list";
}

export interface FlowState {
  stage: FlowStage;
  account_id: string | null;
  account_email: string | null;
  window_opens_at: string | null;
  window_closes_at: string | null;
  price_lock: PriceLock | null;
  trial_started_at: string | null;
  trial_completes_at: string | null;
  purchase: Purchase | null;
  starter_via: "premium_first_month" | "standalone" | null;
  guide_captured: boolean;
  emails: MockEmail[];
}
