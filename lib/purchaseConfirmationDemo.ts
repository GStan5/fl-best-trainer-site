// PREVIEW DEMO — DO NOT MERGE TO LIVE IN THIS FORM.
//
// Sample-purchase data for the preview-only demo flow:
//   /demo-purchase  →  /purchase-confirmed?demo=1&pkg=single|package
//   /api/demo/purchase-confirmation-email?pkg=single|package
//
// Why this exists (2026-12-21): preview deployments cannot sign
// anyone in — auth is registered to the production domain only — so
// the real purchase → confirmation → receipt-email walk is
// unreachable on a preview. This fixed sample data makes that walk
// clickable end to end with no sign-in, no Stripe, no database, and
// nothing sent. Display values only, mirroring the two class
// packages exactly as the live classes page presents them:
//   • Single Session Drop-In — $55.00, no online processing fee.
//   • 10-Class Package — $400.00 + the $20 online processing fee
//     the live site discloses on the card = $420.00 online total.
// The sample buyer is the same one the ?demo=1 verification used:
// sample.buyer@example.com, already holding 2 class sessions.

import type { PurchaseConfirmationDetails } from "../components/shared/PurchaseConfirmationView";

export type DemoPackageId = "single" | "package";

// Structural match for ClassPurchaseConfirmation in
// lib/purchaseConfirmationEmail.ts. Declared here (rather than
// imported) so client components can use this module without
// pulling the mailer chain into the browser bundle; the demo API
// route passes this straight to the email builder.
export interface DemoEmailInput {
  packageName: string;
  sessionsIncluded: number;
  amountPaid: number;
  paymentReference: string;
  purchaseDate: Date;
  sessionsBalance: number;
  balanceLabel: string;
}

interface DemoPurchaseRecord {
  packageName: string;
  sessionsIncluded: number;
  amountPaid: number;
  sessionsBalance: number;
  paymentReference: string;
  purchaseDateIso: string;
}

const BUYER_EMAIL = "sample.buyer@example.com";
const BALANCE_LABEL = "class sessions";

const RECORDS: Record<DemoPackageId, DemoPurchaseRecord> = {
  package: {
    packageName: "10 Class Package",
    sessionsIncluded: 10,
    amountPaid: 420,
    sessionsBalance: 12,
    paymentReference: "pi_3UpBjq7hPN02XNqV1Bf4B1Td",
    purchaseDateIso: "2026-12-21T18:55:19.000Z",
  },
  single: {
    packageName: "Single Session Drop-In",
    sessionsIncluded: 1,
    amountPaid: 55,
    sessionsBalance: 3,
    paymentReference: "pi_3UpBgz7hPN02XNqV1ac0vPQ4",
    purchaseDateIso: "2026-12-21T18:52:23.000Z",
  },
};

export interface DemoPackageCard {
  id: DemoPackageId;
  title: string;
  tagline: string;
  priceDisplay: string;
  priceNote: string;
  processingFee: number; // 0 when the live site charges none
  checkoutTotal: number;
  buttonLabel: string;
}

// The two package cards, worded and priced the way the live classes
// page shows them (pages/classes.tsx, purchase card column).
export const DEMO_PACKAGE_CARDS: DemoPackageCard[] = [
  {
    id: "package",
    title: "10-Class Package",
    tagline: "Best value • Most popular",
    priceDisplay: "$400",
    priceNote: "$40/session",
    processingFee: 20,
    checkoutTotal: 420,
    buttonLabel: "Buy 10-Class Package - $420",
  },
  {
    id: "single",
    title: "Single Session Drop-In",
    tagline: "Perfect for trying it out",
    priceDisplay: "$55",
    priceNote: "1 session",
    processingFee: 0,
    checkoutTotal: 55,
    buttonLabel: "Buy Single Session - $55",
  },
];

export function demoDetailsFor(id: DemoPackageId): PurchaseConfirmationDetails {
  const r = RECORDS[id];
  return {
    packageName: r.packageName,
    sessionsIncluded: r.sessionsIncluded,
    amountPaid: r.amountPaid,
    sessionsBalance: r.sessionsBalance,
    balanceLabel: BALANCE_LABEL,
    paymentReference: r.paymentReference,
    purchaseDate: r.purchaseDateIso,
    buyerEmail: BUYER_EMAIL,
  };
}

export function demoEmailInputFor(id: DemoPackageId): DemoEmailInput {
  const r = RECORDS[id];
  return {
    packageName: r.packageName,
    sessionsIncluded: r.sessionsIncluded,
    amountPaid: r.amountPaid,
    paymentReference: r.paymentReference,
    purchaseDate: new Date(r.purchaseDateIso),
    sessionsBalance: r.sessionsBalance,
    balanceLabel: BALANCE_LABEL,
  };
}
