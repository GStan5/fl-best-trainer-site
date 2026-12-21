// S-B2a preview API — what the buyer now owns, read from the engine's
// statement over the durable store.
import type { NextApiRequest, NextApiResponse } from "next";
import { ensurePerson, wiredStatement } from "../../../lib/purchase-system/wired-checkout";
import { wiredCheckoutEnabled, wiredContext } from "../../../lib/purchase-system/wired-server";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!wiredCheckoutEnabled()) return res.status(404).json({ error: "not found" });
  const email = typeof req.query.email === "string" ? req.query.email : "";
  if (!email) return res.status(400).json({ error: "email is required" });
  const ctx = wiredContext();
  const person = ensurePerson(ctx, email, Date.now());
  return res.status(200).json(wiredStatement(ctx, person.person_id, Date.now()));
}
