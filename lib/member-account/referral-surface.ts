// S-B7 (G1 plan Stage 3) — the referral surfaces: the member's
// link (inside the account) and the friend-facing landing the
// link lands on. The landing's rules, from the plan (Round-3
// MrBeast M3-2 + Round-4 Cialdini): before any account creation
// is asked, the friend sees WHO sent them and the $10 thank-you —
// with its two material conditions stated in the same view as the
// amount: (a) the pending thank-you is created when the friend
// creates their account through the link (no pending record
// exists before that moment, and the landing never presents one
// as existing), and (b) it becomes real credit for both sides
// only when the friend's first Flagship purchase completes —
// the engine's own reason, never deferred past the commitment.

import {
  attributeAccountCreation, recordReferralTouch, referrerByCode,
} from "../purchase-system/referral";
import { createAccount } from "../purchase-system/spine";
import type { Person, Registry } from "../purchase-system/types";

export const REFERRAL_THANK_YOU = 10;

export interface FriendLandingView {
  referrer_first_name: string;
  amount: number;
  conditions: string[];
  headline: string;
}

/** The friend landing's data for a referral code. An unknown code
 *  returns null — the landing fails closed rather than inventing
 *  a sender. The click itself is the recorded touch. */
export function friendLanding(
  r: Registry, code: string, visitorKey: string, now: number,
): FriendLandingView | null {
  const referrer = referrerByCode(r, code);
  if (!referrer) return null;
  recordReferralTouch(r, code, visitorKey, now);
  const first = referrerFirstName(referrer);
  return {
    referrer_first_name: first,
    amount: REFERRAL_THANK_YOU,
    conditions: [
      `The $${REFERRAL_THANK_YOU} thank-you is created when you make your account through ${first}'s link — it does not exist before that moment.`,
      `It becomes real credit for both of you only when your first Flagship purchase is complete. Until then it is a promise on your account, not money in it.`,
    ],
    headline: `${first} sent you something worth having.`,
  };
}

function referrerFirstName(referrer: Person): string {
  // The registry carries the account email; the display name the
  // member chose rides the account label where present. Fall
  // back to a plain "A friend" — never an invented name.
  const label = (referrer as unknown as { display_name?: string }).display_name;
  if (label) return label.split(" ")[0];
  return "A friend";
}

/** Account creation through the link: the account is created and
 *  attributed in the same act, so the pending $10 exists for both
 *  sides from that moment (condition (a), kept). */
export function createFriendAccount(
  r: Registry, code: string, accountId: string, email: string, now: number,
): Person {
  const person = createAccount(r, accountId, email, now);
  attributeAccountCreation(r, person, code, now);
  return person;
}

/** The member's own referral surface: their code, and the state
 *  of their thank-yous (pending vs vested), from the ledger. */
export function memberReferralSurface(r: Registry, person: Person): {
  code: string;
  referred_buyers: number;
  pending_thank_yous: number;
  vested_thank_yous: number;
} {
  void r;
  const vested = person.credits.filter(
    (c) => (c.type as string) === "referral" && c.vested_at !== null,
  ).length;
  return {
    code: person.referral.code,
    referred_buyers: person.referral.referred_buyers,
    pending_thank_yous: person.referral.pending_thank_you_keys.length,
    vested_thank_yous: vested,
  };
}
