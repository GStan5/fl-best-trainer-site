// Hero-flow state shapes — the merged flow (brief §6 + lock-in review §3).
// Mock/preview only: state lives in memory on the page; the shapes mirror
// what the real account/window/trial tables will hold. No database.
//
// PRICING SUBORDINATION (overlook fix, 2026-12-11): this module owns the
// page's STAGE machine only. Every price and every reason sentence comes
// from the one purchase-system resolver (lib/purchase-system/resolver.ts),
// and every purchase is a real purchase-system record with its bridge
// grant, reached through the adapter in purchase-bridge.ts — hero-flow
// carries no price rules and no purchase records of its own, so the two
// engines cannot diverge.

import type { Registry } from "../purchase-system/types";

export type FlowStage =
  | "landing" // no account yet
  | "window_open" // account created; 7-day window open at the window price
  | "window_closed" // window lapsed with no buy and no trial start
  | "trial_active" // 4-week trial running (lock armed only if started in-window)
  | "return_window" // trial complete; 48h locked-price return open
  | "choice_list" // at the list-price choice screen (post-lapse or no-lock trial end)
  | "owned" // bought Flagship (see purchase.via)
  | "starter_active" // took the Starter downsell
  | "starter_completed" // finished Starter — the completer price is live, no clock on it
  | "guide_captured"; // last-resort guide capture (from landing) — the guide door opened the window

export type LockStatus =
  | "claimed_unarmed" // window open; price claimed, lock NOT yet armed
  | "armed" // trial started in-window; price locked for the return window
  | "return_open" // trial complete; 48h return running
  | "spent" // bought at the locked price
  | "closed"; // return window lapsed unspent (or never armed and window closed)

// The price_lock record (review §2 — one shape, countable, honored across
// later price changes because the price is stored ON the record).
export interface PriceLock {
  account_id: string;
  locked_package_price: number;
  claimed_at: string; // ISO — when the window opened at its door
  source_window: string; // FLOW_CONFIG.lock_source_window, or "guide_download"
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
  // The resolver's price state, verbatim — one vocabulary across engines.
  via: "window" | "trial_early" | "lock_return" | "completer" | "promo" | "list";
}

export interface FlowState {
  stage: FlowStage;
  account_id: string | null;
  account_email: string | null;
  // The purchase-system engine's registry, carried as plain
  // serialisable in-page state: the journey's purchases, bridge
  // grants, membership cycles and credit basis live here as real
  // engine records (see purchase-bridge.ts). Null only on states
  // written before the registry rode along; the bridge rebuilds it.
  registry: Registry | null;
  person_id: string | null; // the engine Person this journey is, once known
  window_opens_at: string | null;
  window_closes_at: string | null;
  window_door: "guide_download" | "account_creation" | null; // which door opened it (G96: doors only)
  price_lock: PriceLock | null;
  trial_started_at: string | null;
  trial_completes_at: string | null;
  trial_completed_at: string | null;
  purchase: Purchase | null;
  starter_via: "premium_first_month" | "standalone" | null;
  starter_started_at: string | null;
  starter_completed_at: string | null; // completer price is live from here, no clock
  guide_captured: boolean;
  emails: MockEmail[];
}
