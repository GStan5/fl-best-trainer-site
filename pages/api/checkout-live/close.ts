// S-B5 — the reconciliation + monthly close job (preview only,
// env-gated). POST { period_start, period_end, settlements } runs
// one scheduled close pass over the wired books and returns the
// exception counts plus the rendered close. The settlements are the
// provider's statement rows, supplied by the operator — the pass
// compares them against the purchase records and names every gap
// as an exception; it never silently repairs one.

import type { NextApiRequest, NextApiResponse } from "next";
import { runWiredClosePass, type ProviderSettlement } from "../../../lib/purchase-system/wired-close";
import { wiredContext, wiredCheckoutEnabled } from "../../../lib/purchase-system/wired-server";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!wiredCheckoutEnabled()) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  if (req.method !== "POST") {
    res.status(405).json({ error: "method_not_allowed" });
    return;
  }
  const settlements = (Array.isArray(req.body?.settlements) ? req.body.settlements : []) as ProviderSettlement[];
  const result = await runWiredClosePass(
    wiredContext(),
    {
      period_start: String(req.body?.period_start ?? ""),
      period_end: String(req.body?.period_end ?? ""),
      settlements,
    },
    Date.now(),
  );
  res.status(200).json({
    exceptions: result.reconciliation.exceptions,
    unexplained_gaps: result.reconciliation.unexplained_gaps,
    rail_executed: result.rail.executed,
    rendered_close: result.rendered,
  });
}
