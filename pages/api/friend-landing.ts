// S-B7 — the friend-facing referral landing's data (preview):
// GET ?code= records the touch and returns the landing view
// (referrer context + the $10 with its two conditions). An
// unknown code 404s — no sender is ever invented.

import type { NextApiRequest, NextApiResponse } from "next";
import { join } from "node:path";
import { FilePurchaseStore } from "../../lib/purchase-system/store";
import { friendLanding } from "../../lib/member-account/referral-surface";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.status(405).json({ error: "method_not_allowed" });
    return;
  }
  const code = String(req.query.code ?? "");
  const store = new FilePurchaseStore(join(process.cwd(), ".preview-data", "purchase-store"));
  const registry = store.loadRegistry();
  const view = friendLanding(registry, code, String(req.query.v ?? "anon"), Date.now());
  if (!view) {
    res.status(404).json({ error: "unknown_code" });
    return;
  }
  store.saveRegistry(registry);
  res.status(200).json(view);
}
