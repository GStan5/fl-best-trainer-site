import { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: "2025-08-27.basil",
});

const ONLINE_PROCESSING_FEE_DOLLARS = 20;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    // Get user session
    const session = await getServerSession(req, res, authOptions);
    if (!session?.user?.email) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const {
      packageId,
      packageName,
      packageDescription,
      price,
      sessions,
      packageType,
    } = req.body;

    // Validate required fields
    if (!packageId || !packageName || !price || !sessions || !packageType) {
      return res.status(400).json({
        error:
          "Missing required fields: packageId, packageName, price, sessions, packageType",
      });
    }

    // Payment-safety (2026-10-08): if this package lives in the database,
    // the database row is the only price source — the posted name, price,
    // and sessions are ignored, so no stale or tampered client can change
    // the charge. Non-database packages (private training configs) keep
    // their posted values. A failed lookup falls back to posted values so
    // checkout never breaks on a database hiccup.
    let chargeName = packageName;
    let chargeDescription = packageDescription;
    let chargeSessions = sessions;
    let chargePrice = Number(price);
    let processingFee = 0;
    try {
      if (process.env.DATABASE_URL) {
        const { default: sql } = await import("../../../lib/database");
        const rows = await sql`
          SELECT name, description, sessions_included, price
          FROM packages
          WHERE id = ${packageId} AND is_active = true
        `;
        if (rows.length > 0) {
          chargeName = rows[0].name;
          chargeDescription = rows[0].description || packageDescription;
          chargeSessions = rows[0].sessions_included;
          chargePrice = Number(rows[0].price);

          // The 10-class package is priced separately from the fee charged
          // for paying online by card: $400 package + $20 processing fee.
          // Confirm both from the database row so posted values cannot add
          // the fee to another package or change its amount. The fee applies
          // only at the exact $400 base price: while the database still
          // holds the old all-in $430, no fee is added and the total stays
          // $430, so this can deploy before the admin price change and the
          // change alone activates the $400 + $20 composition.
          if (
            Number(chargeSessions) === 10 &&
            chargeName.toLowerCase().includes("weightlifting") &&
            chargePrice === 400
          ) {
            processingFee = ONLINE_PROCESSING_FEE_DOLLARS;
          }
        }
      }
    } catch (dbError) {
      console.error(
        "[create-checkout-session] DB price lookup failed; using posted values:",
        dbError
      );
    }

    // Convert prices to cents for Stripe
    const priceInCents = Math.round(chargePrice * 100);
    const processingFeeInCents = Math.round(processingFee * 100);
    const totalChargePrice = chargePrice + processingFee;

    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
      {
        price_data: {
          currency: "usd",
          product_data: {
            name: chargeName,
            description: chargeDescription,
            metadata: {
              packageId,
              packageType,
              sessions: chargeSessions.toString(),
            },
          },
          unit_amount: priceInCents,
        },
        quantity: 1,
      },
    ];

    if (processingFee > 0) {
      lineItems.push({
        price_data: {
          currency: "usd",
          product_data: {
            name: "Online processing fee",
            description: "Applied to online card payments",
          },
          unit_amount: processingFeeInCents,
        },
        quantity: 1,
      });
    }

    // Create Stripe checkout session
    const checkoutSession = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: lineItems,
      mode: "payment",
      // Post-purchase confirmation (2026-12-21): buyers land on the
      // dedicated /purchase-confirmed page, which records the purchase
      // via /api/stripe/process-success and then states the confirmed
      // facts (item, sessions, balance, total) full-page. The old
      // return to /account showed only a small panel with no numbers
      // inside the Purchase Packages card — a buyer missed it and paid
      // twice. /account keeps its legacy ?success= handling for any
      // in-flight links.
      success_url: `${
        process.env.NEXT_PUBLIC_DOMAIN || "http://localhost:3001"
      }/purchase-confirmed?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${
        process.env.NEXT_PUBLIC_DOMAIN || "http://localhost:3001"
      }/account?canceled=true`,
      metadata: {
        userId: session.user.email,
        packageId,
        packageName: chargeName,
        packageType,
        sessions: chargeSessions.toString(),
        price: totalChargePrice.toString(),
        processingFee: processingFee.toString(),
      },
      customer_email: session.user.email,
      billing_address_collection: "required",
    });

    res.status(200).json({ sessionId: checkoutSession.id });
  } catch (error) {
    console.error("Stripe checkout session creation error:", error);
    res.status(500).json({
      error: error instanceof Error ? error.message : "Internal server error",
    });
  }
}
