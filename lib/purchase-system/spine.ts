// Identity spine + person lifecycle — preview/mock state behind the real
// record shapes. The spine's one job: every price-relevant fact (window,
// lock, completer, purchases, credits, referral counters) hangs off the
// PERSON, so a second account for the same human finds the same record.

import { INSTANCE_CONFIG, PURCHASE_CONFIG as C } from "./config";
import type { Person, Registry, StarterVia, WindowDoor } from "./types";

const DAY = 24 * 3600_000;
const HOUR = 3600_000;
export const iso = (t: number) => new Date(t).toISOString();
export const ms = (s: string) => new Date(s).getTime();

export function createRegistry(): Registry {
  return {
    business_id: INSTANCE_CONFIG.business_id,
    persons: {},
    account_to_person: {},
    email_to_person: {},
    payment_to_person: {},
    referral_touches: [],
    founding_spots: [],
    wall_consents: {},
    seq: 0,
  };
}

const nextId = (r: Registry, prefix: string) => `${prefix}-${++r.seq}`;

function newPerson(r: Registry, email: string | null, now: number): Person {
  const id = nextId(r, "person");
  const p: Person = {
    person_id: id,
    business_id: r.business_id,
    account_ids: [],
    emails: email ? [email] : [],
    payment_identity_ids: [],
    window: null,
    lock: null,
    starter: null,
    trial: null,
    membership: null,
    purchases: [],
    credits: [],
    referral: {
      code: `ref-${id}`,
      referred_buyers: 0,
      pending_thank_you_keys: [],
      grants: [],
      owned_plan_ids: [],
    },
    referred_by_person_id: null,
    referred_via_code: null,
    grand_slam_founder: false,
    created_at: iso(now),
  };
  r.persons[id] = p;
  if (email) r.email_to_person[email] = id;
  return p;
}

/** Spine resolution: an email the spine already knows IS the same person. */
export function personByEmail(r: Registry, email: string): Person | null {
  const id = r.email_to_person[email];
  return id ? r.persons[id] : null;
}

export function getPerson(r: Registry, personId: string): Person {
  const p = r.persons[personId];
  if (!p) throw new Error(`unknown person ${personId}`);
  return p;
}

// ——— The window: opened ONLY at a pre-purchase door, once per person ———

/**
 * Open the first-week window at a door (guide download or landing-page
 * account creation). Whichever door comes first opens it; the second door
 * NEVER re-opens or extends it. Checkout never calls this — that is the
 * decided rule (fairness brief DECISION note, 2026-12-10; ledger G96).
 */
export function openWindowAtDoor(
  r: Registry, person: Person, door: WindowDoor, now: number,
): { opened: boolean; window: NonNullable<Person["window"]> } {
  if (person.window) return { opened: false, window: person.window };
  person.window = {
    opened_at: iso(now),
    closes_at: iso(now + C.window_days * DAY),
    door,
    consumed_at: null,
  };
  claimLockIfWindowOpen(person, now);
  return { opened: true, window: person.window };
}

/** The lock is CLAIMED while the window is open (account exists); it is
 *  ARMED only by an in-window trial start (merged flow, adopted). */
function claimLockIfWindowOpen(person: Person, now: number) {
  if (!person.window || person.lock) return;
  if (now >= ms(person.window.closes_at)) return;
  if (person.account_ids.length === 0) return; // a lock lives on an account
  person.lock = {
    locked_package_price: C.window_package_price,
    armed_at: null,
    return_opens_at: null,
    return_closes_at: null,
    status: "claimed_unarmed",
  };
}

// ——— Doors ———

/** Door 1: the free guide download (Dec 2 flow anchor). */
export function downloadGuide(r: Registry, email: string, now: number): Person {
  const p = personByEmail(r, email) ?? newPerson(r, email, now);
  openWindowAtDoor(r, p, "guide_download", now);
  return p;
}

/** Door 2: account creation on the landing page (merged-flow anchor). */
export function createAccount(r: Registry, accountId: string, email: string, now: number): Person {
  const p = personByEmail(r, email) ?? newPerson(r, email, now);
  if (!p.account_ids.includes(accountId)) {
    p.account_ids.push(accountId);
    r.account_to_person[accountId] = p.person_id;
  }
  if (!p.emails.includes(email)) {
    p.emails.push(email);
    r.email_to_person[email] = p.person_id;
  }
  openWindowAtDoor(r, p, "account_creation", now);
  claimLockIfWindowOpen(p, now);
  return p;
}

// ——— Trial + lock (merged flow geometry) ———

/** Starting the trial while the window is open ARMS the lock. A trial
 *  started after the window closed still runs — it just holds no lock. */
export function startTrial(r: Registry, person: Person, now: number): Person {
  if (person.trial && !person.trial.completed_at) throw new Error("trial already active");
  person.trial = {
    started_at: iso(now),
    completes_at: iso(now + C.trial_days * DAY),
    completed_at: null,
  };
  const inWindow = !!person.window && now < ms(person.window.closes_at);
  claimLockIfWindowOpen(person, now);
  if (person.lock) {
    if (inWindow && person.lock.status === "claimed_unarmed") {
      person.lock = { ...person.lock, armed_at: iso(now), status: "armed" };
    } else if (!inWindow && person.lock.status === "claimed_unarmed") {
      person.lock = { ...person.lock, status: "closed" };
    }
  }
  return person;
}

/** Trial completion: an armed lock opens its 48-hour return. */
export function completeTrial(r: Registry, person: Person, now: number): Person {
  if (!person.trial || person.trial.completed_at) throw new Error("no active trial to complete");
  person.trial = { ...person.trial, completed_at: iso(now) };
  if (person.lock?.status === "armed") {
    person.lock = {
      ...person.lock,
      status: "return_open",
      return_opens_at: iso(now),
      return_closes_at: iso(now + C.lock_return_hours * HOUR),
    };
  }
  return person;
}

// ——— Starter: the earned road back ———

/**
 * Start Starter, recording WHICH road the buyer took in (decided
 * record 2026-11-28): "standalone" (bought Starter for $149) or
 * "premium_first_month" (Starter free with the first premium month).
 * The road is written once, when the record is created — the first
 * road taken stands, like every other first-touch fact on the spine.
 */
export function startStarter(
  r: Registry, person: Person, now: number, via: StarterVia = "standalone",
): Person {
  if (!person.starter) person.starter = { started_at: iso(now), completed_at: null, via };
  return person;
}

/** Finishing Starter earns the completer price — no clock on it, ever. */
export function completeStarter(r: Registry, person: Person, now: number): Person {
  if (!person.starter) person.starter = { started_at: iso(now), completed_at: null, via: null };
  person.starter = { ...person.starter, completed_at: iso(now) };
  return person;
}

export { nextId };
