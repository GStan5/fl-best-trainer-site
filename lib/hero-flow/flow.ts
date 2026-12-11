// Hero-flow engine — pure state transitions for the merged hero flow.
// Every function takes (state, now) and returns a NEW state; illegal
// transitions throw, so a page can never render a state the flow forbids.
// Time-driven changes (window close, 48h lapse) happen only via applyTime.

import { FLOW_CONFIG as C } from "./config";
import type { FlowState, MockEmail, PriceLock } from "./types";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const iso = (t: number) => new Date(t).toISOString();
const ms = (s: string) => new Date(s).getTime();

export const initialState = (): FlowState => ({
  stage: "landing",
  account_id: null,
  account_email: null,
  window_opens_at: null,
  window_closes_at: null,
  price_lock: null,
  trial_started_at: null,
  trial_completes_at: null,
  purchase: null,
  starter_via: null,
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

// ——— Step 2 of the merged flow: create account → window opens, price claimed ———

export function createAccount(state: FlowState, accountId: string, emailAddr: string, now: number): FlowState {
  requireStage(state, ["landing"], "createAccount");
  const lock: PriceLock = {
    account_id: accountId,
    locked_package_price: C.window_package_price,
    claimed_at: iso(now),
    source_window: C.lock_source_window,
    armed_at: null,
    return_window_opens_at: null,
    return_window_closes_at: null,
    status: "claimed_unarmed",
  };
  return {
    ...state,
    stage: "window_open",
    account_id: accountId,
    account_email: emailAddr,
    window_opens_at: iso(now),
    window_closes_at: iso(now + C.window_days * DAY),
    price_lock: lock,
    // The purchase link is emailed (Gavin's design) AND lives in-account.
    emails: [...state.emails, email("purchase_link", emailAddr, `Your Flagship purchase link — $${C.window_package_price} held for ${C.window_days} days`)],
  };
}

// ——— Pricing: what the package costs THIS account right now ———

export function packagePriceFor(state: FlowState): number {
  if (state.stage === "window_open") return C.window_package_price;
  if (state.stage === "return_window") return state.price_lock?.locked_package_price ?? C.package_list_price;
  if (state.stage === "trial_active" && state.price_lock?.status === "armed") {
    return state.price_lock.locked_package_price;
  }
  return C.package_list_price;
}

export function priceVia(state: FlowState): "window" | "trial_early" | "lock_return" | "list" {
  if (state.stage === "window_open") return "window";
  if (state.stage === "return_window") return "lock_return";
  if (state.stage === "trial_active" && state.price_lock?.status === "armed") return "trial_early";
  return "list";
}

// ——— Buying ———

export function buyPackage(state: FlowState, now: number): FlowState {
  requireStage(state, ["window_open", "trial_active", "return_window", "choice_list", "window_closed"], "buyPackage");
  const via = priceVia(state);
  const lock: PriceLock | null =
    state.price_lock && via !== "list"
      ? { ...state.price_lock, status: "spent" }
      : state.price_lock;
  void now;
  return {
    ...state,
    stage: "owned",
    purchase: { kind: "package", price: packagePriceFor(state), via },
    price_lock: lock,
  };
}

// ——— Pricing: what program-only costs THIS account right now ———
// DECIDED 2026-12-11 (Gavin): inside the first-week window, program-only
// carries the same first-week deal as the package — $463. The lock states
// (trial early-buy, 48h return) are package-price promises only, so
// everywhere else program-only is list; its other road to $463 is the
// Starter completer price, which never expires. Mirrors the
// purchase-system resolver (state "window", program_only_window_price).

export function programOnlyPriceFor(state: FlowState): number {
  if (state.stage === "window_open") return C.window_program_only_price;
  return C.program_only_list_price;
}

export function programOnlyVia(state: FlowState): "window" | "list" {
  return state.stage === "window_open" ? "window" : "list";
}

// The one-sentence reason the program-only price carries (mirrors the
// purchase-system resolver's window reason for program-only).
export function programOnlyPriceReason(state: FlowState): string {
  if (state.stage === "window_open") {
    return `Your first 7 days are $${C.window_program_only_price} for the program alone — the same first-week deal as the package. After the week, $${C.window_program_only_price} is earned by finishing Starter, and the finisher's price never expires.`;
  }
  return `Program only is the list price — $${C.program_only_list_price}.`;
}

export function buyProgramOnly(state: FlowState): FlowState {
  requireStage(state, ["window_open", "trial_active", "return_window", "choice_list", "window_closed"], "buyProgramOnly");
  const via = programOnlyVia(state);
  // A window-priced purchase consumes the window claim, whichever product
  // it buys (mirrors purchase-system checkout + buyPackage above).
  const lock: PriceLock | null =
    state.price_lock && via !== "list"
      ? { ...state.price_lock, status: "spent" }
      : state.price_lock;
  return {
    ...state,
    stage: "owned",
    purchase: { kind: "program_only", price: programOnlyPriceFor(state), via },
    price_lock: lock,
  };
}

// ——— Step 4: start the trial. In-window start ARMS the lock (review change 2).
// A trial started after the window closed still runs — it just holds no lock.

export function startTrial(state: FlowState, now: number): FlowState {
  requireStage(state, ["window_open", "window_closed"], "startTrial");
  const inWindow = state.stage === "window_open";
  const lock: PriceLock | null = state.price_lock
    ? inWindow
      ? { ...state.price_lock, armed_at: iso(now), status: "armed" }
      : { ...state.price_lock, status: "closed" } // claimed but never armed; window gone
    : null;
  return {
    ...state,
    stage: "trial_active",
    trial_started_at: iso(now),
    trial_completes_at: iso(now + C.trial_days * DAY),
    price_lock: lock,
  };
}

// ——— Step 5: trial completes (Day 28). Armed lock → 48h return opens.

export function completeTrial(state: FlowState, now: number): FlowState {
  requireStage(state, ["trial_active"], "completeTrial");
  if (state.price_lock?.status === "armed") {
    const lock: PriceLock = {
      ...state.price_lock,
      status: "return_open",
      return_window_opens_at: iso(now),
      return_window_closes_at: iso(now + C.lock_return_hours * HOUR),
    };
    return {
      ...state,
      stage: "return_window",
      price_lock: lock,
      emails: [
        ...state.emails,
        email("lock_return_open", state.account_email ?? "", `Your locked price — $${lock.locked_package_price} — is held for ${C.lock_return_hours} hours`),
      ],
    };
  }
  // No lock armed: straight to the list-price choice screen.
  return { ...state, stage: "choice_list" };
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

export function takeStarter(state: FlowState, via: "premium_first_month" | "standalone"): FlowState {
  requireStage(state, ["choice_list", "window_closed", "return_window"], "takeStarter");
  return { ...state, stage: "starter_active", starter_via: via };
}

// What finishing Starter earns (decided): the completer price, no 48h box.
export function starterCompletionPrice(kind: "package" | "program_only"): number {
  return kind === "package" ? C.completer_package_price : C.completer_program_only_price;
}

// ——— Step 8: guide capture (last resort) ———

export function captureGuide(state: FlowState): FlowState {
  if (state.stage === "landing") return { ...state, stage: "guide_captured", guide_captured: true };
  return { ...state, guide_captured: true };
}

// ——— Price display rules (tested; the $37 rule is load-bearing) ———

// Starter's honest price lines. $37 appears ONLY as the first month of
// premium with the plan free — never as Starter's own price.
export function starterOfferLines(): string[] {
  return [
    `Starter on its own: $${C.starter_standalone_price}.`,
    `Or get the Starter plan free with premium membership: $${C.premium_first_month_price} for the first month, then $${C.membership_top_price} every 4 weeks.`,
    `Finish Starter and the completer price is yours — Flagship package $${C.completer_package_price}, program only $${C.completer_program_only_price} — with no 48-hour box on it.`,
  ];
}

export function priceBoardLines(): string[] {
  return [
    `Flagship package: $${C.package_list_price}`,
    `Flagship program only: $${C.program_only_list_price}`,
    `Membership — Keep Building: $${C.membership_core_price} every 4 weeks`,
    `Membership — Never Miss a Block: $${C.membership_top_price} every 4 weeks`,
  ];
}

// Outstanding-lock count — the business can always answer "how many $763
// promises are outstanding right now" (review §2 obligation 3).
export function lockIsOutstanding(lock: PriceLock | null): boolean {
  return !!lock && (lock.status === "claimed_unarmed" || lock.status === "armed" || lock.status === "return_open");
}
