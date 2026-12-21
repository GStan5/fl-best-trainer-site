import { FaCheckCircle, FaCalendarAlt, FaUser } from "react-icons/fa";

// The unmistakable post-purchase confirmation (2026-12-21).
//
// Written from the seat of a buyer whose first purchase "didn't go
// through" because the old flow dropped her back on the account
// dashboard with a small panel, no numbers, and no email — so she
// paid twice. This view is the whole page's one job: state, in plain
// words and real numbers, that the payment WAS received, what was
// bought, how many sessions are in the account now, what was paid,
// and the one next step. Nothing else competes with it on screen.

export interface PurchaseConfirmationDetails {
  packageName: string;
  sessionsIncluded: number;
  amountPaid: number;
  sessionsBalance: number;
  balanceLabel: string;
  paymentReference: string;
  purchaseDate: string; // ISO string
  buyerEmail: string;
}

function money(amount: number): string {
  return `$${Number(amount).toFixed(2)}`;
}

function sessionWord(n: number): string {
  return n === 1 ? "session" : "sessions";
}

function dateLine(iso: string): string {
  const d = new Date(iso);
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

export default function PurchaseConfirmationView({
  details,
}: {
  details: PurchaseConfirmationDetails;
}) {
  const rows: Array<[string, string]> = [
    ["What you bought", details.packageName],
    [
      "Sessions added",
      `${details.sessionsIncluded} ${sessionWord(details.sessionsIncluded)}`,
    ],
    [
      "Sessions now in your account",
      `${details.sessionsBalance} ${details.balanceLabel}`,
    ],
    ["Total paid", money(details.amountPaid)],
    ["Date", `${dateLine(details.purchaseDate)} (Eastern)`],
    ["Payment reference", details.paymentReference],
  ];

  return (
    <div className="max-w-2xl mx-auto text-center">
      <FaCheckCircle className="text-green-400 text-7xl mx-auto mb-6" />
      <h1 className="font-heading text-4xl md:text-5xl font-bold text-white mb-4 leading-tight">
        Payment received!
      </h1>
      <p className="text-white/90 text-xl md:text-2xl leading-relaxed mb-3">
        We got your order — your purchase went through.
      </p>
      <p className="text-white/70 text-base md:text-lg leading-relaxed mb-10">
        We&apos;ve also emailed your receipt to{" "}
        <span className="text-white font-semibold">{details.buyerEmail}</span>.
        If it&apos;s not in your inbox in a few minutes, check your spam
        folder.
      </p>

      <div className="bg-white/10 border border-white/20 rounded-2xl p-6 md:p-8 text-left mb-10">
        <dl>
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="flex flex-col sm:flex-row sm:justify-between sm:items-baseline gap-1 py-3 border-b border-white/10 last:border-b-0"
            >
              <dt className="text-white/60 text-sm uppercase tracking-wide">
                {label}
              </dt>
              <dd className="text-white text-lg font-semibold break-all sm:text-right">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <p className="text-white/85 text-lg mb-5">
        Your next step: pick your class and book it — your sessions are
        ready to use.
      </p>
      <div className="flex flex-col sm:flex-row gap-4 justify-center">
        <a
          href="/classes"
          className="inline-flex items-center justify-center bg-royal hover:bg-royal-dark text-white font-heading font-bold text-lg py-4 px-10 rounded-xl transition min-h-[56px]"
        >
          <FaCalendarAlt className="mr-3" />
          Book your class
        </a>
        <a
          href="/account"
          className="inline-flex items-center justify-center bg-white/10 hover:bg-white/20 text-white font-heading font-semibold text-lg py-4 px-8 rounded-xl border border-white/25 transition min-h-[56px]"
        >
          <FaUser className="mr-3" />
          View my account
        </a>
      </div>
    </div>
  );
}
