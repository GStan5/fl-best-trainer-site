// S-F3 — the /start equipment write (preview seam): POST
// { email, option_id } records the visitor's equipment answer in
// the start-profile store the onboarding A5 step reads. File-backed
// under .preview-data on preview; the production store rides the
// launch persistence work (Decision 11), like the purchase store.

import type { NextApiRequest, NextApiResponse } from "next";
import { join } from "node:path";
import {
  FileStartProfileStore, writeStartEquipmentProfile,
} from "../../lib/hero-flow/start-profile";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "method_not_allowed" });
    return;
  }
  const email = String(req.body?.email ?? "");
  const optionId = String(req.body?.option_id ?? "");
  if (!email || !optionId) {
    res.status(400).json({ error: "email_and_option_required" });
    return;
  }
  try {
    const store = new FileStartProfileStore(join(process.cwd(), ".preview-data", "start-profiles.json"));
    const profile = writeStartEquipmentProfile(store, email, optionId, new Date().toISOString());
    res.status(200).json({ written: true, option_id: profile.option_id, equipment: profile.equipment });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
  }
}
