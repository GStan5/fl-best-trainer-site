import { GUIDE_PROOF_HEADING, GUIDE_PROOF_LINES } from "./guideProofData";

// "What happens after you sign up" — guide-page proof block
// (website additions spec §6, preview only).
//
// DRAFT copy: every line lives in guideProofData.ts with its source trace
// to the real guide / real sequence. Final wording is Gavin's approval
// (spec DEFAULT-PENDING-GAVIN item E) — edit the data, not this component.
//
// Placement (spec §6 + 6.4): beside the signup form on wide screens; on
// phone the form renders first (see pages/start.tsx order classes) so the
// block never buries the ask.

export default function GuideProofBlock({ className = "" }: { className?: string }) {
  return (
    <section
      aria-label={GUIDE_PROOF_HEADING}
      className={`bg-white/[0.04] border border-white/10 rounded-2xl p-6 sm:p-8 shadow-xl shadow-black/40 text-left ${className}`}
    >
      <h2 className="font-heading text-2xl font-bold text-white mb-6">
        {GUIDE_PROOF_HEADING}
      </h2>
      <ol className="space-y-5">
        {GUIDE_PROOF_LINES.map((line) => (
          <li key={line.id} className="text-white/80 text-base leading-relaxed">
            <span className="block text-white font-semibold mb-1">{line.kicker}</span>
            {line.text}
          </li>
        ))}
      </ol>
    </section>
  );
}
