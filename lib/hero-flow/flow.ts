// Hero-flow engine — pure state transitions for the merged hero flow.
// Every function takes (state, now) and returns a NEW state; illegal
// transitions throw, so a page can never render a state the flow forbids.
//
// SUBORDINATION (overlook fix, 2026-12-11): this engine is TIME-TRUSTING
// (every buy re-derives time-driven transitions from `now` before acting)
// and owns NO price rules. Prices and reason sentences come from the one
// purchase-system resolver, reached through the adapter below — the
// resolver is the single rulebook for window / lock / completer / promo /
// list composition, so this flow cannot diverge from it again.

import { FLOW_CONFIG as C } from "./config";
import type { FlowState, MockEmail, PriceLock } from "./types";
import { resolvePrice } from "../purchase-system/resolver";
import type { Person, ResolvedPrice } from "../purchase-system/types";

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
// The flow's records ARE the spine records, in the page's smaller shapes;
// this translation is the only bridge, and it is total: window, lock,
// trial, starter, and any purchase all cross it, so resolvePrice sees
// exactly what the purchase-system spine would see.

export function toResolverPerson(state: FlowState): Person {
  return {
    person_id: state.account_id ?? "hero-flow-visitor",
    business_id: "fl-best-trainer",
    account_ids: state.account_id ? [state.account_id] : [],
    emails: state.account_email ? [state.account_email] : [],
    payment_identity_ids: [],
    window: state.window_opens_at && state.window_closes_at
      ? {
          opened_at: state.window_opens_at,
          closes_at: state.window_closes_at,
          door: state.window_door ?? "account_creation",
          consumed_at: state.purchase ? state.window_closes_at : null,
        }
      : null,
    lock: state.price_lock
      ? {
          locked_package_price: state.price_lock.locked_package_price,
          armed_at: state.price_lock.armed_at,
          return_opens_at: state.price_lock.return_window_opens_at,
          return_closes_at: state.price_lock.return_window_closes_at,
          status: state.price_lock.status,
        }
      : null,
    starter: state.starter_started_at
      ? {
          started_at: state.starter_started_at,
          completed_at: state.starter_completed_at,
          // The road into Starter crosses the adapter too (S2): the
          // resolver's completer price branches on it.
          via: state.starter_via,
        }
      : null,
    trial: state.trial_started_at
      ? {
          started_at: state.trial_started_at,
          completes_at: state.trial_completes_at ?? state.trial_started_at,
          completed_at: state.trial_completed_at,
        }
      : null,
    membership: null, // the hero flow models no membership; the bridge (S3) reads it as none
    purchases: state.purchase
      ? [{
          purchase_id: "hero-flow-purchase",
          business_id: "fl-best-trainer",
          account_id: state.account_id ?? "hero-flow-visitor",
          person_id: state.account_id ?? "hero-flow-visitor",
          provider_transaction_id: null,
          purchased_at: state.window_opens_at ?? iso(0),
          currency: "USD",
          amount_paid: state.purchase.price,
          list_price: state.purchase.price,
          product_kind: state.purchase.kind === "package" ? "flagship_package" : "flagship_program_only",
          // The spec door for the flow's finer `via` state (S1 mapping,
          // lib/purchase-system/types.ts): both lock moments record as
          // the one trial_lock door.
          door: state.purchase.via === "lock_return" || state.purchase.via === "trial_early"
            ? "trial_lock"
            : state.purchase.via,
          price_reason: "Hero-flow preview purchase — priced by the one resolver.",
          window_reference: null,
          payment_identity_id: "hero-flow-preview",
          entitlements: [],
          credit_basis: state.purchase.price,
          credit_window_opens_at: null,
          credit_window_closes_at: null,
          credit_state: "pending_retest",
          credit_redeemed_amount: 0, // consumption field — the hero flow spends no bridge credit
          payment_composition: null, // consumption field — the hero flow applies no credit
          guarantee_state: "in_block",
          guarantee_claim_id: null,
          failure_state: null, // S6 field — this adapter record stands in no failure state
          fulfilment_state: "fulfilled",
          chargeback: null, // S7 field — no dispute stands against this preview record

          events: [],
          refunded_at: null,
          ownership_ended_at: null,
        }]
      : [],
    credits: [],
    referral: {
      code: "ref-hero-flow", referred_buyers: 0,
      pending_thank_you_keys: [], grants: [], owned_plan_ids: [],
    },
    referred_by_person_id: null,
    referred_via_code: null,
    grand_slam_founder: false,
    created_at: state.window_opens_at ?? iso(0),
  };
}

/** The one resolver's answer for this flow state — price AND reason. */
export function resolvedFor(state: FlowState, product: "package" | "program_only", now: number): ResolvedPrice {
  return resolvePrice(toResolverPerson(state), product, now);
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
  const resolved = resolvedFor(s, "package", now);
  const lock: PriceLock | null =
    s.price_lock && (resolved.state === "window" || resolved.state === "lock_return" || resolved.state === "trial_early")
      ? { ...s.price_lock, status: "spent" }
      : s.price_lock;
  return {
    ...s,
    stage: "owned",
    purchase: { kind: "package", price: resolved.price, via: resolved.state },
    price_lock: lock,
  };
}

export function buyProgramOnly(state: FlowState, now: number): FlowState {
  const s = applyTime(state, now);
  requireStage(s, BUYABLE, "buyProgramOnly");
  const resolved = resolvedFor(s, "program_only", now);
  // A window-priced purchase consumes the window claim, whichever product
  // it buys (mirrors purchase-system checkout).
  const lock: PriceLock | null =
    s.price_lock && resolved.state === "window"
      ? { ...s.price_lock, status: "spent" }
      : s.price_lock;
  return {
    ...s,
    stage: "owned",
    purchase: { kind: "program_only", price: resolved.price, via: resolved.state },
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

// What finishing Starter earns (decided): the completer price, no 48h box.
export function starterCompletionPrice(kind: "package" | "program_only"): number {
  return kind === "package" ? C.completer_package_price : C.completer_program_only_price;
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
    // DP-1 (membership-flows spec §11): tier customer names are
    // unmapped to tiers until Gavin rules, so the board prints the
    // plain tier descriptors, never a customer name.
    `Membership — the core tier: $${C.membership_core_price} every 4 weeks`,
    `Membership — the top tier: $${C.membership_top_price} every 4 weeks`,
  ];
}

// Outstanding-lock count — the business can always answer "how many $763
// promises are outstanding right now" (review §2 obligation 3).
export function lockIsOutstanding(lock: PriceLock | null): boolean {
  return !!lock && (lock.status === "claimed_unarmed" || lock.status === "armed" || lock.status === "return_open");
}
