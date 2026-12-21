import type { NextApiRequest, NextApiResponse } from "next";
import { buildClassPurchaseConfirmationEmail } from "../../../lib/purchaseConfirmationEmail";
import {
  demoEmailInputFor,
  DemoPackageId,
} from "../../../lib/purchaseConfirmationDemo";

// PREVIEW DEMO — DO NOT MERGE TO LIVE IN THIS FORM.
//
// Returns the receipt email for a SAMPLE purchase, built by the real
// builder (lib/purchaseConfirmationEmail.ts) from the fixed demo
// data, so the demo confirmation page can show the exact email a
// buyer receives. Sample data only — no database, no Stripe, and
// nothing is ever sent from here.

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const pkg: DemoPackageId = req.query.pkg === "single" ? "single" : "package";
  const email = buildClassPurchaseConfirmationEmail(demoEmailInputFor(pkg));
  return res.status(200).json(email);
}
