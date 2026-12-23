import { sendMail, mailerConfigured } from "./mailer";
import { recordSend } from "./email-tracking/store";
import type { SqlTag } from "./newsletter";

// Order-confirmation email for IN-PERSON class purchases (single
// session, 10-class package, private packages) bought online through
// StripeCheckoutButton → /api/stripe/create-checkout-session.
//
// Why this exists (2026-12-21): a new client bought a $55 session,
// the account page never visibly confirmed it, so she bought again
// and paid twice. The account page's success panel even promised
// "you'll receive an email confirmation shortly" — but no email was
// ever sent for class purchases. The online-program delivery emails
// (lib/purchaseDelivery.ts) explicitly never covered in-person flows.
//
// Sent by /api/stripe/process-success at the moment it records the
// purchase (the fresh-insert branch only, so a re-visited return URL
// never re-sends). Transactional receipt mail — shared Gmail mailer,
// brand from-name, no marketing footer, same convention as
// lib/purchaseDelivery.ts.

const SITE = "https://www.flbesttrainer.com";

export interface ClassPurchaseConfirmation {
  packageName: string;
  sessionsIncluded: number;
  amountPaid: number;
  paymentReference: string;
  purchaseDate: Date;
  sessionsBalance: number;
  balanceLabel: string; // e.g. "class sessions" / "private sessions"
}

function money(amount: number): string {
  return `$${Number(amount).toFixed(2)}`;
}

function sessionWord(n: number): string {
  return n === 1 ? "session" : "sessions";
}

function dateLine(d: Date): string {
  return d.toLocaleString("en-US", {
    timeZone: "America/New_York",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function buildClassPurchaseConfirmationEmail(c: ClassPurchaseConfirmation): {
  subject: string;
  html: string;
  text: string;
} {
  const subject = `Order confirmed — ${c.packageName} | FL Best Trainer`;
  const sessionsLine = `${c.sessionsIncluded} ${sessionWord(c.sessionsIncluded)} added to your account`;
  const balanceLine = `You now have ${c.sessionsBalance} ${c.balanceLabel} in your account.`;

  const text = [
    `We received your order — thank you!`,
    ``,
    `Here's what you bought:`,
    `  Item: ${c.packageName}`,
    `  ${sessionsLine}`,
    `  ${balanceLine}`,
    `  Total paid: ${money(c.amountPaid)}`,
    `  Date: ${dateLine(c.purchaseDate)} (Eastern)`,
    `  Payment reference: ${c.paymentReference}`,
    ``,
    `Next step — book your class:`,
    `${SITE}/classes`,
    ``,
    `Sign in with this email address to see your sessions and book.`,
    `Your card statement will show this payment to FL Best Trainer.`,
    ``,
    `Stay strong,`,
    `Gavin Stanifer, NASM Certified Personal Trainer`,
    `FL Best Trainer LLC — Longboat Key, Florida`,
  ].join("\n");

  const html = `
    <p><strong>We received your order — thank you!</strong></p>
    <p>Here's what you bought:</p>
    <table cellpadding="6" cellspacing="0" style="border-collapse:collapse;">
      <tr><td><strong>Item</strong></td><td>${c.packageName}</td></tr>
      <tr><td><strong>Sessions added</strong></td><td>${c.sessionsIncluded} ${sessionWord(c.sessionsIncluded)}</td></tr>
      <tr><td><strong>Your balance now</strong></td><td>${c.sessionsBalance} ${c.balanceLabel}</td></tr>
      <tr><td><strong>Total paid</strong></td><td>${money(c.amountPaid)}</td></tr>
      <tr><td><strong>Date</strong></td><td>${dateLine(c.purchaseDate)} (Eastern)</td></tr>
      <tr><td><strong>Payment reference</strong></td><td>${c.paymentReference}</td></tr>
    </table>
    <p><strong>Next step — book your class:</strong><br/>
    <a href="${SITE}/classes">${SITE}/classes</a></p>
    <p>Sign in with this email address to see your sessions and book. Your card statement will show this payment to FL Best Trainer.</p>
    <p>Stay strong,<br/>Gavin Stanifer, NASM Certified Personal Trainer<br/>FL Best Trainer LLC — Longboat Key, Florida</p>
  `;

  return { subject, html, text };
}

export async function sendClassPurchaseConfirmationEmail(
  to: string,
  confirmation: ClassPurchaseConfirmation,
  // ET-2 (PLAN-021): transactional sends write their send row too.
  // Optional so every existing caller keeps working; the Stripe
  // process-success route passes its sql.
  sql?: SqlTag | null
): Promise<void> {
  if (!mailerConfigured()) {
    throw new Error("Gmail env not set — cannot send purchase confirmation email");
  }
  const { subject, html, text } = buildClassPurchaseConfirmationEmail(confirmation);
  await sendMail({
    from: `"FL Best Trainer" <${process.env.GMAIL_USER}>`,
    to,
    subject,
    html,
    text,
  });
  await recordSend(sql ?? null, {
    email: to,
    kind: "class-purchase-confirmation",
    subject,
    status: "sent",
    pieceId: "class-purchase-confirmation",
  });
}
