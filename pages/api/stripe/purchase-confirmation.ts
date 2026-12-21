import { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";
import sql from "../../../lib/database";

// Read-only facts for the post-purchase confirmation page
// (pages/purchase-confirmed.tsx). The page first calls the existing
// /api/stripe/process-success (which records the purchase and credits
// the sessions, exactly as before), then reads the confirmed facts
// here — what was bought, what was paid, and the buyer's session
// balance AFTER the credit — so the confirmation states real numbers
// from the database, not claims.
//
// Statuses:
//   confirmed  — payment is paid and the purchase is recorded
//   processing — payment is paid but not recorded yet (page retries)
//   unpaid     — Stripe does not show this session as paid

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: "2025-08-27.basil",
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const session = await getServerSession(req, res, authOptions);
    if (!session?.user?.email) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const sessionId = req.query.session_id as string;
    if (!sessionId) {
      return res.status(400).json({ error: "Missing session_id" });
    }

    const checkoutSession = await stripe.checkout.sessions.retrieve(sessionId);

    const ownerEmail = checkoutSession.metadata?.userId;
    if (ownerEmail !== session.user.email) {
      return res
        .status(403)
        .json({ error: "Session belongs to different user" });
    }

    if (checkoutSession.payment_status !== "paid") {
      return res.status(200).json({ status: "unpaid" });
    }

    const paymentIntentId = checkoutSession.payment_intent as string;
    const purchases = await sql`
      SELECT id, package_type, sessions_included, amount_paid,
             stripe_payment_intent_id, payment_completed_at, purchase_date
      FROM purchases
      WHERE stripe_payment_intent_id = ${paymentIntentId}
      LIMIT 1
    `;

    if (purchases.length === 0) {
      return res.status(200).json({ status: "processing" });
    }

    const purchase = purchases[0];

    const users = await sql`
      SELECT weightlifting_classes_remaining, private_sessions_remaining
      FROM users
      WHERE email = ${session.user.email}
      LIMIT 1
    `;

    const isPrivate =
      (purchase.package_type as string).toLowerCase().includes("private") ||
      checkoutSession.metadata?.packageType === "private";

    const sessionsBalance = isPrivate
      ? Number(users[0]?.private_sessions_remaining ?? purchase.sessions_included)
      : Number(
          users[0]?.weightlifting_classes_remaining ??
            purchase.sessions_included
        );

    return res.status(200).json({
      status: "confirmed",
      details: {
        packageName: purchase.package_type,
        sessionsIncluded: Number(purchase.sessions_included),
        amountPaid: Number(purchase.amount_paid),
        sessionsBalance,
        balanceLabel: isPrivate ? "private sessions" : "class sessions",
        paymentReference: purchase.stripe_payment_intent_id,
        purchaseDate: new Date(
          purchase.payment_completed_at || purchase.purchase_date
        ).toISOString(),
        buyerEmail: session.user.email,
      },
    });
  } catch (error) {
    console.error("Error loading purchase confirmation:", error);
    res.status(500).json({
      error: error instanceof Error ? error.message : "Internal server error",
    });
  }
}
