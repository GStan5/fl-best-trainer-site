// Hero-flow engine — pure state transitions for the merged hero flow.
// Every function takes (state, now) and returns a NEW state; illegal
// transitions throw, so a page can never render a state the flow forbids.
//
// SUBORDINATION (overlook fix, 2026-12-11): this engine is TIME-TRUSTING
// (every buy re-derives time-driven transitions from `now` before acting)
// and owns NO price rules and NO purchase records. Prices and reason
// sentences come from the one purchase-system resolver, and purchases
// are recorded by the purchase-system engine with their bridge grants,
// both reached through the adapter in purchase-bridge.ts — the engine
// is the single rulebook for window / lock / completer / promo / list
// composition, so this flow cannot diverge from it again.

import { FLOW_CONFIG as C } from "./config";
import type { FlowState, MockEmail, PriceLock } from "./types";
import {
  completerPriceForFlow, createFlowRegistry, personForFlow, recordJourneyPurchase, resolvedForJourney,
} from "./purchase-bridge";
import type { Person, ResolvedPrice } from "../purchase-system/types";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const iso = (t: number) => new Date(t).toISOString();
const ms = (s: string) => new Date(s).getTime();

export const initialState = (): FlowState => ({
  stage: "landing",
  account_id: null,
  account_email: null,
  registry: createFlowRegistry(),
  person_id: null,
  window_opens_at: null,
  window_closes_at: null,
  window_door: null,
  price_lock: null,
  trial_started_at: null,
  trial_completes_at: null,
  trial_completed_at: null,
  purchase: null,
  starter_via: null,
  starter_started_at: null,
  starter_completed_at: null,
  guide_captured: false,
  emails: [],
});

const email = (kind: MockEmail["kind"], to: string, subject: string): MockEmail => ({
  kind,
  to,
  subject,
  seam_note: "SEAM (preview): recorded, not sent. At launch this is a governed email mirror; the price is always claimable in-account too.",
});

function requireStage(state: FlowState, stages: FlowState["stage"][], what: string) {
  if (!stages.includes(state.stage)) {
    throw new Error(`${what} is not allowed from stage "${state.stage}"`);
  }
}

// ——— The adapter: FlowState → the resolver's Person ———
// The translation lives in purchase-bridge.ts, the one bridge between
// this flow and the purchase-system engine. It is total: window, lock,
// trial, starter, and any purchase all cross it, so the engine sees
// exactly what the purchase-system spine would see. Kept under its
// original name for existing callers.

export function toResolverPerson(state: FlowState): Person {
  return personForFlow(state);
}

/** The one resolver's answer for this flow state — price AND reason. */
export function resolvedFor(state: FlowState, product: "package" | "program_only", now: number): ResolvedPrice {
  return resolvedForJourney(state, product, now);
}

export function packagePriceFor(state: FlowState, now: number): number {
  return resolvedFor(state, "package", now).price;
}

export function packagePriceReason(state: FlowState, now: number): string {
  return resolvedFor(state, "package", now).reason;
}

export function programOnlyPriceFor(state: FlowState, now: number): number {
  return resolvedFor(state, "program_only", now).price;
}

// The one-sentence reason the program-only price carries — the resolver's
// own sentence, quoted verbatim (single source; no local paraphrase).
export function programOnlyPriceReason(state: FlowState, now: number): string {
  return resolvedFor(state, "program_only", now).reason;
}

// ——— Doors: the window opens ONLY here (G96) ———

function openWindow(state: FlowState, door: "guide_download" | "account_creation", now: number): FlowState {
  if (state.window_opens_at) return state; // once per person, never re-opened
  const lock: PriceLock = {
    account_id: state.account_id ?? "hero-flow-visitor",
    locked_package_price: C.window_package_price,
    claimed_at: iso(now),
    source_window: door === "guide_download" ? "guide_download" : C.lock_source_window,
    armed_at: null,
    return_window_opens_at: null,
    return_window_closes_at: null,
    status: "claimed_unarmed",
  };
  return {
    ...state,
    window_opens_at: iso(now),
    window_closes_at: iso(now + C.window_days * DAY),
    window_door: door,
    price_lock: lock,
  };
}

// ——— Step 2 of the merged flow: create account → the window is claimed ———
// If the guide door already opened the window, account creation claims
// THAT window — it never restarts the week (G96: once per person).

export function createAccount(state: FlowState, accountId: string, emailAddr: string, now: number): FlowState {
  requireStage(state, ["landing", "guide_captured"], "createAccount");
  const opened = openWindow(state, "account_creation", now);
  const lock: PriceLock = { ...opened.price_lock!, account_id: accountId };
  return {
    ...opened,
    stage: "window_open",
    account_id: accountId,
    account_email: emailAddr,
    price_lock: lock,
    // The purchase link is emailed (Gavin's design) AND lives in-account.
    emails: [...state.emails, email("purchase_link", emailAddr, `Your Flagship purchase link — $${C.window_package_price} held for ${C.window_days} days`)],
  };
}

// ——— Buying: time-trusting, resolver-priced ———

const BUYABLE: FlowState["stage"][] = [
  "window_open", "trial_active", "return_window", "choice_list", "window_closed", "starter_completed",
];

export function buyPackage(state: FlowState, now: number): FlowState {
  const s = applyTime(state, now); // the clock is checked HERE, not trusted from the stage
  requireStage(s, BUYABLE, "buyPackage");
  // The purchase is the engine's: checkout() resolves, enforces
  // one-window-per-person at payment, and records the settled
  // purchase; the bridge grant lands on that record (purchase-bridge).
  const journey = recordJourneyPurchase(s, "package", now);
  const resolved = journey.resolved;
  const lock: PriceLock | null =
    s.price_lock && (resolved.state === "window" || resolved.state === "lock_return" || resolved.state === "trial_early")
      ? { ...s.price_lock, status: "spent" }
      : s.price_lock;
  return {
    ...s,
    stage: "owned",
    registry: journey.registry,
    person_id: journey.purchase.person_id,
    purchase: { kind: "package", price: journey.purchase.amount_paid, via: resolved.state },
    price_lock: lock,
  };
}

export function buyProgramOnly(state: FlowState, now: number): FlowState {
  const s = applyTime(state, now);
  requireStage(s, BUYABLE, "buyProgramOnly");
  const journey = recordJourneyPurchase(s, "program_only", now);
  const resolved = journey.resolved;
  // A window-priced purchase consumes the window claim, whichever product
  // it buys (the engine's checkout consumes it on the record too).
  const lock: PriceLock | null =
    s.price_lock && resolved.state === "window"
      ? { ...s.price_lock, status: "spent" }
      : s.price_lock;
  return {
    ...s,
    stage: "owned",
    registry: journey.registry,
    person_id: journey.purchase.person_id,
    purchase: { kind: "program_only", price: journey.purchase.amount_paid, via: resolved.state },
    price_lock: lock,
  };
}

// ——— Step 4: start the trial. In-window start ARMS the lock (review change 2).
// A trial started after the window closed still runs — it just holds no lock.

export function startTrial(state: FlowState, now: number): FlowState {
  const s = applyTime(state, now);
  requireStage(s, ["window_open", "window_closed"], "startTrial");
  const inWindow = s.stage === "window_open";
  const lock: PriceLock | null = s.price_lock
    ? inWindow
      ? { ...s.price_lock, armed_at: iso(now), status: "armed" }
      : { ...s.price_lock, status: "closed" } // claimed but never armed; window gone
    : null;
  return {
    ...s,
    stage: "trial_active",
    trial_started_at: iso(now),
    trial_completes_at: iso(now + C.trial_days * DAY),
    price_lock: lock,
  };
}

// ——— Step 5: trial completes (Day 28). Armed lock → 48h return opens.

export function completeTrial(state: FlowState, now: number): FlowState {
  requireStage(state, ["trial_active"], "completeTrial");
  const base: FlowState = { ...state, trial_completed_at: iso(now) };
  if (state.price_lock?.status === "armed") {
    const lock: PriceLock = {
      ...state.price_lock,
      status: "return_open",
      return_window_opens_at: iso(now),
      return_window_closes_at: iso(now + C.lock_return_hours * HOUR),
    };
    return {
      ...base,
      stage: "return_window",
      price_lock: lock,
      emails: [
        ...state.emails,
        email("lock_return_open", state.account_email ?? "", `Your locked price — $${lock.locked_package_price} — is held for ${C.lock_return_hours} hours`),
      ],
    };
  }
  // No lock armed: straight to the list-price choice screen.
  return { ...base, stage: "choice_list" };
}

// ——— Time: window close + 48h lapse are the only clock-driven transitions ———

export function applyTime(state: FlowState, now: number): FlowState {
  if (state.stage === "window_open" && state.window_closes_at && now >= ms(state.window_closes_at)) {
    const lock: PriceLock | null = state.price_lock
      ? { ...state.price_lock, status: "closed" }
      : null;
    return { ...state, stage: "window_closed", price_lock: lock };
  }
  if (state.stage === "return_window" && state.price_lock?.return_window_closes_at && now >= ms(state.price_lock.return_window_closes_at)) {
    const lock: PriceLock = { ...state.price_lock, status: "closed" };
    return {
      ...state,
      stage: "choice_list",
      price_lock: lock,
      emails: [
        ...state.emails,
        email("lock_return_closing", state.account_email ?? "", "Your locked price has closed — Starter is the road back"),
      ],
    };
  }
  return state;
}

// ——— Step 7: Starter downsell — the road back to the completer price ———

export function takeStarter(state: FlowState, via: "premium_first_month" | "standalone", now: number): FlowState {
  requireStage(state, ["choice_list", "window_closed", "return_window"], "takeStarter");
  return { ...state, stage: "starter_active", starter_via: via, starter_started_at: iso(now) };
}

/** Finishing Starter earns the completer price — no 48-hour box, no clock.
 *  From here the buy transitions actually CHARGE the completer price the
 *  page promises: the resolver sees starter.completed_at through the
 *  adapter and resolves the completer candidate. */
export function completeStarter(state: FlowState, now: number): FlowState {
  requireStage(state, ["starter_active"], "completeStarter");
  return { ...state, stage: "starter_completed", starter_completed_at: iso(now) };
}

// What finishing Starter earns (decided): the completer price for the
// road THIS state took into Starter, no 48h box. Road-aware by
// construction: the price delegates to the engine's completerPriceFor
// (via the bridge, on the synced Person), so the promise here is the
// price the buy transitions below actually charge. Standalone Starter
// counts what was paid for it toward the completer price; Starter free
// with the first premium month earns the finisher price, never expires.
export function starterCompletionPrice(state: FlowState, kind: "package" | "program_only"): number {
  return completerPriceForFlow(state, kind);
}

// ——— Step 8: guide capture (last resort) — a DOOR (G96) ———
// The guide download opens the first-week window exactly like account
// creation does; whichever door comes first opens it, and creating the
// account afterwards claims the SAME window (never a fresh one).

export function captureGuide(state: FlowState, now: number): FlowState {
  if (state.stage === "landing") {
    const opened = openWindow(state, "guide_download", now);
    return { ...opened, stage: "guide_captured", guide_captured: true };
  }
  return { ...state, guide_captured: true };
}

// ——— Price display rules (tested; the $37 rule is load-bearing) ———

// Starter's honest price lines. $37 appears ONLY as the first month of
// premium with the plan free — never as Starter's own price.
// Road-aware: with a state whose road is determined, the completer
// line names THAT road's price (the engine's, via the bridge); with
// no state — or no road yet — the lines name BOTH roads plainly, so
// no finisher is ever promised the other road's price.
export function starterOfferLines(state?: FlowState): string[] {
  const head = [
    `Starter on its own: $${C.starter_standalone_price}.`,
    `Or get the Starter plan free with premium membership: $${C.premium_first_month_price} for the first month, then $${C.membership_top_price} every 4 weeks.`,
  ];
  if (state?.starter_via === "standalone") {
    return [
      ...head,
      `Finish Starter and the completer price is yours — Flagship package $${starterCompletionPrice(state, "package")}, program only $${starterCompletionPrice(state, "program_only")} — with no 48-hour box on it. The $${C.starter_standalone_price} you paid for Starter counts toward it.`,
    ];
  }
  if (state?.starter_via === "premium_first_month") {
    return [
      ...head,
      `Finish Starter and the finisher price is yours — Flagship package $${starterCompletionPrice(state, "package")}, program only $${starterCompletionPrice(state, "program_only")} — and it never expires.`,
    ];
  }
  const standalone: FlowState = {
    ...initialState(), starter_via: "standalone", starter_started_at: iso(0),
  };
  const premium: FlowState = {
    ...initialState(), starter_via: "premium_first_month", starter_started_at: iso(0),
  };
  return [
    ...head,
    `Finish Starter on its own and the completer price is yours — Flagship package $${starterCompletionPrice(standalone, "package")}, program only $${starterCompletionPrice(standalone, "program_only")} — the $${C.starter_standalone_price} you paid for Starter counts toward it, with no 48-hour box on it.`,
    `Finish Starter on the premium road, where the plan is free with the first premium month, and the finisher price is yours — Flagship package $${starterCompletionPrice(premium, "package")}, program only $${starterCompletionPrice(premium, "program_only")} — and it never expires.`,
  ];
}

export function priceBoardLines(): string[] {
  return [
    `Flagship package: $${C.package_list_price}`,
    `Flagship program only: $${C.program_only_list_price}`,
    // DP-1 RULED (Decision 5, 2026-12-21) + the display rule:
    // the public board prints the two public tiers under their
    // customer names; founding never appears on public pricing.
    `Membership — ${C.membership_core_name}: $${C.membership_core_price} every 4 weeks`,
    `Membership — ${C.membership_top_name}: $${C.membership_top_price} every 4 weeks`,
  ];
}

// Outstanding-lock count — the business can always answer "how many
// locked-price promises are outstanding right now" (review §2 obligation 3).
export function lockIsOutstanding(lock: PriceLock | null): boolean {
  return !!lock && (lock.status === "claimed_unarmed" || lock.status === "armed" || lock.status === "return_open");
}
