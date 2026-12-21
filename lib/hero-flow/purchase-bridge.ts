// Purchase bridge — the adapter between the hero flow's page state and
// the ONE purchase-system engine (lib/purchase-system).
//
// The flow owns the STAGE machine (which screen, which clock-driven
// transitions). It owns no prices, no purchase records, and no bridge
// effects: prices come from resolver.resolvePrice, purchases are
// recorded by resolver.checkout → recordSettledPurchase, and the
// bridge (3 premium months free + the amount-paid credit basis toward
// the first annual premium, on EVERY door) is granted by
// bridge.grantBridgeEntitlements — the engine's own grant step, which
// checkout() deliberately does NOT run itself (the wired flow runs it
// as a settlement effect in checkout-flow.ts; this adapter runs it
// directly after checkout, the synchronous preview seam).
//
// FlowState carries the engine's Registry as plain serialisable data.
// Every read syncs a CLONE, and every purchase clones before it
// writes, so the flow's pure (state, now) → state transitions stay
// pure: an old state never gains a purchase it did not make.

import { grantBridgeEntitlements, type BridgeGrantResult } from "../purchase-system/bridge";
import { checkout, completerPriceFor, resolvePrice } from "../purchase-system/resolver";
import { createRegistry } from "../purchase-system/spine";
import type {
  FlagshipProduct, Person, PurchaseRecord, Registry, ResolvedPrice,
} from "../purchase-system/types";
import type { FlowState } from "./types";

/** The preview's payment identity — one seam identity for every
 *  journey purchase, so the engine's one-window-per-person payment
 *  check sees repeat window use by this buyer exactly as it would a
 *  returning card. No real payment method exists in the preview. */
export const JOURNEY_PAYMENT_IDENTITY_ID = "hero-flow-preview";

export function createFlowRegistry(): Registry {
  return createRegistry();
}

const cloneRegistry = (r: Registry): Registry =>
  JSON.parse(JSON.stringify(r)) as Registry;

const VISITOR_ID = "hero-flow-visitor";

function blankPerson(state: FlowState): Person {
  const id = state.person_id ?? `hero-person-${state.account_id ?? VISITOR_ID}`;
  return {
    person_id: id,
    business_id: "fl-best-trainer",
    account_ids: state.account_id ? [state.account_id] : [],
    emails: state.account_email ? [state.account_email] : [],
    payment_identity_ids: [],
    window: null,
    lock: null,
    starter: null,
    trial: null,
    membership: null,
    purchases: [],
    credits: [],
    referral: {
      code: `ref-${id}`, referred_buyers: 0,
      pending_thank_you_keys: [], grants: [], owned_plan_ids: [],
    },
    referred_by_person_id: null,
    referred_via_code: null,
    grand_slam_founder: false,
    created_at: state.window_opens_at ?? new Date(0).toISOString(),
  };
}

/**
 * Map a FlowState onto the engine Person inside `registry` (mutating
 * that registry — callers pass a clone when purity matters). The
 * flow's window / lock / trial / starter facts overwrite the person's
 * matching records; the engine's own facts — purchases, membership,
 * credits — are NEVER overwritten, they are the engine's to write.
 * A window the engine already consumed stays consumed.
 */
export function syncPersonFromFlow(registry: Registry, state: FlowState): Person {
  let person: Person | undefined =
    (state.person_id ? registry.persons[state.person_id] : undefined)
    ?? (state.account_id ? registry.persons[registry.account_to_person[state.account_id] ?? ""] : undefined)
    ?? Object.values(registry.persons)[0];
  if (!person) {
    person = blankPerson(state);
    registry.persons[person.person_id] = person;
  }
  if (state.account_id) {
    if (!person.account_ids.includes(state.account_id)) person.account_ids.push(state.account_id);
    registry.account_to_person[state.account_id] = person.person_id;
  }
  if (state.account_email) {
    if (!person.emails.includes(state.account_email)) person.emails.push(state.account_email);
    registry.email_to_person[state.account_email] = person.person_id;
  }
  person.window = state.window_opens_at && state.window_closes_at
    ? {
        opened_at: state.window_opens_at,
        closes_at: state.window_closes_at,
        door: state.window_door ?? "account_creation",
        consumed_at: person.window?.consumed_at
          ?? (state.purchase ? state.window_closes_at : null),
      }
    : person.window;
  person.lock = state.price_lock
    ? {
        locked_package_price: state.price_lock.locked_package_price,
        armed_at: state.price_lock.armed_at,
        return_opens_at: state.price_lock.return_window_opens_at,
        return_closes_at: state.price_lock.return_window_closes_at,
        status: state.price_lock.status,
      }
    : person.lock;
  person.starter = state.starter_started_at
    ? {
        started_at: state.starter_started_at,
        completed_at: state.starter_completed_at,
        via: state.starter_via,
      }
    : person.starter;
  person.trial = state.trial_started_at
    ? {
        started_at: state.trial_started_at,
        completes_at: state.trial_completes_at ?? state.trial_started_at,
        completed_at: state.trial_completed_at,
      }
    : person.trial;
  return person;
}

/** The engine Person a FlowState prices against — a pure read: the
 *  sync runs on a clone, so asking for a price changes nothing. */
export function personForFlow(state: FlowState): Person {
  const registry = cloneRegistry(state.registry ?? createFlowRegistry());
  return syncPersonFromFlow(registry, state);
}

/** The engine's completer price for the road THIS flow state took
 *  into Starter — completerPriceFor on the synced Person, so the
 *  page's promise is the engine's charge by construction. A state
 *  with no Starter road yet prices as the engine prices a record
 *  with no via: the standalone road. */
export function completerPriceForFlow(
  state: FlowState, product: FlagshipProduct,
): number {
  return completerPriceFor(personForFlow(state), product);
}

/** The one resolver's answer for this flow state — price AND reason. */
export function resolvedForJourney(
  state: FlowState, product: FlagshipProduct, now: number,
): ResolvedPrice {
  return resolvePrice(personForFlow(state), product, now);
}

export interface JourneyPurchase {
  registry: Registry;
  purchase: PurchaseRecord;
  resolved: ResolvedPrice;
  bridge: BridgeGrantResult;
  window_voided_reason: string | null;
}

/**
 * Record a journey purchase IN the engine: checkout() resolves the
 * best entitled price, enforces one-window-per-person at payment,
 * and records the settled purchase (recordSettledPurchase); the
 * bridge grant step then lands its effects on that record. Runs on
 * a clone of the state's registry and returns the clone, so the
 * caller's previous state is untouched.
 */
export function recordJourneyPurchase(
  state: FlowState, product: FlagshipProduct, now: number,
): JourneyPurchase {
  const registry = cloneRegistry(state.registry ?? createFlowRegistry());
  const person = syncPersonFromFlow(registry, state);
  const result = checkout(registry, person.person_id, product, JOURNEY_PAYMENT_IDENTITY_ID, now);
  const bridge = grantBridgeEntitlements(registry, person.person_id, result.purchase.purchase_id, now);
  return {
    registry,
    purchase: result.purchase,
    resolved: result.resolved,
    bridge,
    window_voided_reason: result.window_voided_reason,
  };
}

/** The latest engine purchase record carried by a flow state, if any
 *  — the mapping back from the engine's shapes to the page's world. */
export function latestPurchaseRecord(state: FlowState): PurchaseRecord | null {
  const registry = state.registry;
  if (!registry) return null;
  const person = state.person_id
    ? registry.persons[state.person_id]
    : Object.values(registry.persons)[0];
  return person?.purchases[person.purchases.length - 1] ?? null;
}
