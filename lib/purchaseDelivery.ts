import fs from "fs";
import path from "path";
import { sendMail, mailerConfigured, receiptFrom } from "./mailer";
import { recordSend } from "./email-tracking/store";
import type { SqlTag } from "./newsletter";

// Independent for Life — purchase delivery emails (2026-10-08, Gavin
// sign-off day). Called by the NEW online webhook route only; the
// existing in-person flows never touch this. Sends from the site's
// Gmail transport (same pattern as pages/api/guide-signup.ts and
// pages/api/waiver.ts). Delivery by product:
//   starter-plan  → the 4-Week Starter PDF attached + public link
//   self-study    → the 6-Week Program PDF via the buyer's own
//                   session-verified download link (never a public URL)
//   monthly-*     → welcome email (Steady Letter + form-check links)

const SITE = "https://www.flbesttrainer.com";

export const ONLINE_PRODUCTS = [
  "starter-plan",
  "self-study",
  "monthly-97",
  "monthly-147",
  "monthly-197",
] as const;

export type OnlineProduct = (typeof ONLINE_PRODUCTS)[number];

export function isOnlineProduct(v: unknown): v is OnlineProduct {
  return (
    typeof v === "string" &&
    (ONLINE_PRODUCTS as readonly string[]).includes(v)
  );
}

const SIGN_OFF = `<p>Stay strong,<br/>Gavin Stanifer, NASM Certified Personal Trainer<br/>FL Best Trainer LLC — Longboat Key, Florida</p>`;

export async function sendPurchaseEmail(
  product: OnlineProduct,
  email: string,
  sessionId: string,
  // ET-2 (PLAN-021): delivery sends write their send row too.
  // Optional so existing callers keep working; the online webhook
  // passes its sql.
  sql?: SqlTag | null
): Promise<void> {
  // One send-row writer for every branch below (ET-2): the row is
  // written after the branch's send succeeds, with the branch's
  // subject.
  const logSent = async (subject: string) => {
    await recordSend(sql ?? null, {
      email,
      kind: "purchase-delivery",
      subject,
      status: "sent",
      pieceId: `purchase-delivery:${product}`,
    });
  };
  // Transactional delivery mail — shared mailer, no marketing footer.
  if (!mailerConfigured()) {
    throw new Error("No mail transport configured — cannot send purchase email");
  }
  const from = receiptFrom();

  if (product === "starter-plan") {
    const pdfPath = path.join(
      process.cwd(),
      "public/downloads/independent-for-life-starter-plan.pdf"
    );
    const attachments = fs.existsSync(pdfPath)
      ? [
          {
            filename: "Independent-for-Life-4-Week-Starter-Plan.pdf",
            path: pdfPath,
          },
        ]
      : [];
    await sendMail({
      from,
      to: email,
      subject: "Your 4-Week Starter Plan is here",
      html: `
        <p>Welcome in — your <strong>Independent for Life 4-Week Starter Plan</strong> is attached to this email as a PDF.</p>
        <p>You can also download it any time here:<br/>
        <a href="${SITE}/downloads/independent-for-life-starter-plan.pdf">${SITE}/downloads/independent-for-life-starter-plan.pdf</a></p>
        <p>Start with Session 1 and the baseline tests. Print the tracker on the last page — fridge, not a drawer.</p>
        ${SIGN_OFF}
      `,
      attachments,
    });
    await logSent("Your 4-Week Starter Plan is here");
    return;
  }

  if (product === "self-study") {
    const link = `${SITE}/api/download/self-study?session_id=${encodeURIComponent(sessionId)}`;
    await sendMail({
      from,
      to: email,
      subject: "Your Independent for Life — Self-Study program is here",
      html: `
        <p>Welcome in — your <strong>Independent for Life: 6-Week Strength Foundations</strong> program is ready.</p>
        <p>Download your program here (this link is yours — it verifies your purchase, so keep this email):<br/>
        <a href="${link}">${link}</a></p>
        <p>Begin with the Week 1 baseline tests, write your numbers down, and let the tracker on the last page run the show. The video library unlocks with your site account as the clips are published.</p>
        ${SIGN_OFF}
      `,
    });
    await logSent("Your Independent for Life — Self-Study program is here");
    return;
  }

  // monthly-97 / monthly-147 / monthly-197
  const tier =
    product === "monthly-197"
      ? "Monthly Best"
      : product === "monthly-147"
        ? "Monthly Plus"
        : "Monthly";
  await sendMail({
    from,
    to: email,
    subject: `You're in — Independent for Life ${tier}`,
    html: `
      <p>Welcome to <strong>Independent for Life ${tier}</strong>.</p>
      <p>Your training block arrives in the weekly Steady Letter, along with the week's form-check videos and coaching notes. Two links worth saving:</p>
      <p>· Submit a form check: <a href="${SITE}/form-check">${SITE}/form-check</a> (sign in with the account you just used)<br/>
      · Member library: <a href="${SITE}/library">${SITE}/library</a></p>
      <p>First letter lands this week. Train steady.</p>
      ${SIGN_OFF}
    `,
  });
  await logSent(`You're in — Independent for Life ${tier}`);
}
