import { FaShieldAlt } from "react-icons/fa";
import { guaranteeCopyForPlan, type PlanId } from "@/lib/planBadges";

// The guarantee box for a plan page (plan §2.10, DECIDED 2026-11-30).
// Renders nothing where no guarantee copy belongs: the free guide
// (nothing paid to refund) and the 4-Week Membership (no decided
// guarantee shape — OWED; do not invent one).

export default function PlanGuarantee({ plan }: { plan: PlanId }) {
  const copy = guaranteeCopyForPlan(plan);
  if (!copy) return null;
  return (
    <div className="flex items-start text-left bg-white/[0.04] border border-white/10 rounded-xl p-5 mb-8 max-w-xl mx-auto">
      <FaShieldAlt className="text-royal text-2xl mr-4 mt-1 flex-shrink-0" />
      <p className="text-white/85 text-base md:text-lg leading-relaxed">
        <span className="font-semibold text-white">The guarantee:</span>{" "}
        {copy}
      </p>
    </div>
  );
}
