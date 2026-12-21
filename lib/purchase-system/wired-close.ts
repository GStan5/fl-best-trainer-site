// S-B5 (G1 plan Stage 2) — reconciliation + the monthly close,
// wired as a runnable job on the same context as the checkout:
// one pass = failure sweep → refund rail → reconciliation → close,
// over the store's registry + guarantee book and the context's
// CheckoutBook, saving both books back. The provider's settlement
// statement is an INPUT (the Adapter has no statement-listing seam;
// in production the statement arrives from the provider's reporting,
// at launch wiring — the pass itself is provider-agnostic and
// idempotent, safe to invoke at any cadence, per close.ts).

import {
  runScheduledClosePass, type MonthlyCloseInput, type ProviderSettlement,
  type ScheduledClosePassResult,
} from "./close";
import type { WiredContext } from "./wired-checkout";

export type { ProviderSettlement, ScheduledClosePassResult };

export async function runWiredClosePass(
  ctx: WiredContext,
  input: { period_start: string; period_end: string; settlements: ProviderSettlement[] },
  now: number,
): Promise<ScheduledClosePassResult> {
  const registry = ctx.store.loadRegistry();
  const guaranteeBook = ctx.store.loadGuaranteeBook();
  const result = await runScheduledClosePass(
    ctx.book, registry, guaranteeBook, ctx.adapter,
    { period_start: input.period_start, period_end: input.period_end, settlements: input.settlements },
    now,
  );
  ctx.store.saveRegistry(registry);
  ctx.store.saveGuaranteeBook(guaranteeBook);
  return result;
}
