// S-B2a preview API — the provider webhook: raw body, signature
// verified by the adapter inside the wired driver; settlement happens
// only on a verified delivery. A rejected delivery answers 400 so the
// failure is visible in the provider's dashboard, never silent.
import type { NextApiRequest, NextApiResponse } from "next";
import { receiveWiredWebhook } from "../../../lib/purchase-system/wired-checkout";
import { wiredCheckoutEnabled, wiredContext } from "../../../lib/purchase-system/wired-server";

export const config = { api: { bodyParser: false } };

function readRawBody(req: NextApiRequest): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!wiredCheckoutEnabled()) return res.status(404).json({ error: "not found" });
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const rawBody = await readRawBody(req);
  const signature = (req.headers["stripe-signature"] as string | undefined) ?? null;
  const out = await receiveWiredWebhook(wiredContext(), rawBody, signature, Date.now());
  return res.status(out.outcome === "rejected_unverified" ? 400 : 200).json({ outcome: out.outcome, detail: out.detail });
}
