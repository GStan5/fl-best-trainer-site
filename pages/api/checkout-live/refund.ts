// S-B2b — the wired refund rail (preview only, env-gated like the
// rest of /api/checkout-live). GET lists the buyer's recorded refund
// remedies and failure-case views; POST executes one remedy through
// the provider rail. Execution is the engine's: idempotent per
// remedy, already-executed refused, provider refusal recorded on
// the remedy as a visible debt with a reason.

import type { NextApiRequest, NextApiResponse } from "next";
import {
  executeWiredRefund, wiredFailureViews, wiredRefundRemedies,
} from "../../../lib/purchase-system/wired-checkout";
import { personByEmail } from "../../../lib/purchase-system/spine";
import { wiredContext, wiredCheckoutEnabled } from "../../../lib/purchase-system/wired-server";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!wiredCheckoutEnabled()) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  const email = String(req.method === "GET" ? req.query.email ?? "" : req.body?.email ?? "");
  const ctx = wiredContext();
  const registry = ctx.store.loadRegistry();
  const person = personByEmail(registry, email);
  if (!person) {
    res.status(404).json({ error: "no_account_for_email" });
    return;
  }
  if (req.method === "GET") {
    res.status(200).json({
      remedies: wiredRefundRemedies(ctx, person.person_id),
      failures: wiredFailureViews(ctx, person.person_id),
    });
    return;
  }
  if (req.method === "POST") {
    const remedyId = String(req.body?.remedy_id ?? "");
    try {
      const result = await executeWiredRefund(ctx, person.person_id, remedyId, Date.now());
      res.status(200).json({ outcome: result.outcome, detail: result.detail, remedy: result.remedy });
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }
  res.status(405).json({ error: "method_not_allowed" });
}
