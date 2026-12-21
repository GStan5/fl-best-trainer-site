// S-B6 (G1 plan Stage 3) — the three guarantee claim surfaces on
// the member account, kept rigorously separate (the plan's rule):
//   (1) Flagship — CASH. claimGuarantee records the claim (DP-5
//       split applied by the engine: cash for the card portion,
//       credit restored as credit); executeGuaranteePayout runs
//       the one cash path through the Adapter.
//   (2) Membership — CREDIT ONLY, never cash (decided 2026-11-30):
//       one cycle as credit; an annual member's paid-through
//       extends by one cycle's value.
//   (3) Side plan — the shelf's own claim: the amount paid back as
//       side_plan_guarantee CREDIT inside the claim window, under
//       the engine's no-double-recovery rule against the premium
//       completion credit.
// The no-improvement screen's example copy is Gavin's material
// (owed, DP-7) — the surfaces render the engine's own lines and
// the member's own numbers, never invented examples.

import {
  claimGuarantee, evaluateGuarantee, guaranteeClaimPreview,
  type GuaranteeBook, type TrainingEvidence,
} from "../purchase-system/guarantee";
import { claimMembershipGuarantee } from "../purchase-system/membership-flows";
import type { MembershipGuaranteeBook } from "../purchase-system/types";
import type { PaymentsAdapter } from "../purchase-system/payments";
import { executeGuaranteePayout } from "../purchase-system/refunds";
import { getPerson } from "../purchase-system/spine";
import type { Registry } from "../purchase-system/types";
import { claimGuarantee as claimShelfGuarantee } from "../side-plan-shelf/engine";
import type { ShelfStore } from "../side-plan-shelf/store";
import type { ShelfCatalog } from "../side-plan-shelf/types";
import type { ShelfPayments } from "../side-plan-shelf/payments";

// ——— (1) Flagship ———

export function flagshipClaimSurface(
  r: Registry, book: GuaranteeBook, personId: string, purchaseId: string,
  ev: TrainingEvidence, now: number,
) {
  const person = getPerson(r, personId);
  const evaluation = evaluateGuarantee(book, person, purchaseId, ev, now);
  const preview = evaluation.status === "eligible"
    ? guaranteeClaimPreview(book, person, purchaseId, ev, now)
    : null;
  return { evaluation, preview };
}

export async function claimFlagship(
  r: Registry, book: GuaranteeBook, adapter: PaymentsAdapter,
  personId: string, purchaseId: string, ev: TrainingEvidence, now: number,
) {
  const claim = claimGuarantee(r, book, personId, purchaseId, ev, now);
  const payout = await executeGuaranteePayout(r, book, adapter, personId, purchaseId, now);
  return { claim, payout };
}

// ——— (2) Membership ———

export function claimMembership(
  r: Registry, book: MembershipGuaranteeBook, personId: string, windowId: string, now: number,
) {
  // The engine issues exactly one membership_guarantee credit and
  // creates no provider refund under any outcome — credit only.
  return claimMembershipGuarantee(r, book, personId, windowId, now);
}

// ——— (3) Side plan ———

export function claimSidePlan(
  store: ShelfStore, catalog: ShelfCatalog, instanceId: string,
  payments: ShelfPayments, input: { date: string; logs_progress: boolean },
) {
  return claimShelfGuarantee(store, catalog, instanceId, payments, input);
}
