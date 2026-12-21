// S-B2a preview API — begin a checkout at a door: the engine prices
// the buyer, the adapter opens the provider session for exactly that
// amount, and the page sends the buyer to the session URL.
import type { NextApiRequest, NextApiResponse } from "next";
import {
  beginWiredCheckout, ensurePerson, type WiredDoorId,
} from "../../../lib/purchase-system/wired-checkout";
import { wiredCheckoutEnabled, wiredContext } from "../../../lib/purchase-system/wired-server";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!wiredCheckoutEnabled()) return res.status(404).json({ error: "not found" });
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const { email, door } = (req.body ?? {}) as { email?: string; door?: WiredDoorId };
  if (!email || !door) return res.status(400).json({ error: "email and door are required" });
  const ctx = wiredContext();
  if (!ctx.base_url) {
    const proto = (req.headers["x-forwarded-proto"] as string) ?? "https";
    ctx.base_url = `${proto}://${req.headers.host}`;
  }
  const person = ensurePerson(ctx, email, Date.now());
  try {
    const begun = await beginWiredCheckout(ctx, person.person_id, door, Date.now());
    return res.status(200).json(begun);
  } catch (e) {
    return res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
}
