// S-E4 (G1 completion plan §1 E-04, built inside S-B5) — the purchase
// confirmation email for the ONLINE doors (flagship package /
// program-only, Starter, membership cycle + annual).
//
// Why this exists (fresh audit, 2026-12-21): the wired checkout path
// settled purchases and showed the buyer a statement on the page, but
// NO confirmation email was ever generated or sent for the online
// doors — the build's commits labelled "S-B5"/"S-E4" did different
// work. The class-door receipt email (lib/purchaseConfirmationEmail.ts,
// landed with the purchase-confirmation page) is the pattern this
// module follows: same subject convention, same facts-table shape,
// same sign-off — one confirmation voice across both businesses'
// doors, not a second invented shape.
//
// Content rule (plan §1 E-04): the email is generated FROM THE
// SETTLEMENT RECORD — item, price + the resolver's reason verbatim,
// bridge state, onboarding link. Nothing in it is written from the
// checkout page's hopes; every line traces to the settled record or
// the post-settlement statement.
//
// Sending rule: exactly one email per fresh settlement, fired by the
// wired driver (wired-checkout.ts) after the settlement is saved; a
// webhook replay produces none (the driver guards on the provider
// transaction id). A failed send never fails the purchase — the
// driver logs and moves on, same convention as the class door.

export interface OnlineConfirmationFacts {
  to: string;
  item_label: string;
  amount_paid: number;
  /** The resolver's one-sentence price reason, verbatim from the record. */
  price_reason: string;
  /** Bridge / membership standing lines, in the statement's own words. */
  bridge_lines: string[];
  purchase_id: string;
  purchased_at: string; // ISO (UTC)
  /** Where the buyer goes next — the Gate 3 onboarding surface. */
  next_step_url: string;
}

function money(amount: number): string {
  return `$${Number(amount).toFixed(2)}`;
}

function dateLine(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/New_York",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function buildOnlineConfirmationEmail(f: OnlineConfirmationFacts): {
  subject: string;
  html: string;
  text: string;
} {
  const subject = `Order confirmed — ${f.item_label} | FL Best Trainer`;
  const bridgeText = f.bridge_lines.map((l) => `  ${l}`).join("\n");
  const bridgeHtml = f.bridge_lines.map((l) => `<p>${l}</p>`).join("\n      ");

  const text = [
    `We received your order — thank you!`,
    ``,
    `Here's what you bought:`,
    `  Item: ${f.item_label}`,
    `  Total paid: ${money(f.amount_paid)}`,
    `  Why this price: ${f.price_reason}`,
    `  Date: ${dateLine(f.purchased_at)} (Eastern)`,
    `  Order reference: ${f.purchase_id}`,
    ...(f.bridge_lines.length ? [``, `Your bridge and membership standing:`, bridgeText] : []),
    ``,
    `Next step — set up your account:`,
    f.next_step_url,
    ``,
    `Sign in with this email address to see your purchase and your statement.`,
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
      <tr><td><strong>Item</strong></td><td>${f.item_label}</td></tr>
      <tr><td><strong>Total paid</strong></td><td>${money(f.amount_paid)}</td></tr>
      <tr><td><strong>Why this price</strong></td><td>${f.price_reason}</td></tr>
      <tr><td><strong>Date</strong></td><td>${dateLine(f.purchased_at)} (Eastern)</td></tr>
      <tr><td><strong>Order reference</strong></td><td>${f.purchase_id}</td></tr>
    </table>
    ${f.bridge_lines.length ? `<p><strong>Your bridge and membership standing:</strong></p>\n      ${bridgeHtml}` : ""}
    <p><strong>Next step — set up your account:</strong><br/>
    <a href="${f.next_step_url}">${f.next_step_url}</a></p>
    <p>Sign in with this email address to see your purchase and your statement. Your card statement will show this payment to FL Best Trainer.</p>
    <p>Stay strong,<br/>Gavin Stanifer, NASM Certified Personal Trainer<br/>FL Best Trainer LLC — Longboat Key, Florida</p>
  `;

  return { subject, html, text };
}
