import { FaCheckCircle, FaShieldAlt, FaUndoAlt } from "react-icons/fa";
import { badgesForPlan, type BadgeKind, type PlanId } from "@/lib/planBadges";

// Plan-page badges (plan §2.11, DECIDED 2026-11-30). The set is computed
// from the decided rules in lib/planBadges.ts — a badge never appears
// where its rule does not apply. Rendered at a glance, above the fold.

const BADGE_STYLE: Record<BadgeKind, { icon: React.ReactNode; classes: string }> = {
  test: {
    icon: <FaCheckCircle className="mr-2 flex-shrink-0" />,
    classes: "border-royal/50 bg-royal/10 text-white",
  },
  "earn-back": {
    icon: <FaUndoAlt className="mr-2 flex-shrink-0" />,
    classes: "border-emerald-500/50 bg-emerald-500/10 text-white",
  },
  guarantee: {
    icon: <FaShieldAlt className="mr-2 flex-shrink-0" />,
    classes: "border-amber-400/50 bg-amber-400/10 text-white",
  },
};

export default function PlanBadges({ plan }: { plan: PlanId }) {
  const badges = badgesForPlan(plan);
  if (badges.length === 0) return null;
  return (
    <div
      className="flex flex-wrap justify-center gap-3 mb-8"
      aria-label="What this plan includes"
    >
      {badges.map((b) => (
        <span
          key={b.kind}
          title={b.detail}
          className={`inline-flex items-center rounded-full border px-4 py-2 text-sm md:text-base font-semibold ${BADGE_STYLE[b.kind].classes}`}
        >
          {BADGE_STYLE[b.kind].icon}
          {b.label}
        </span>
      ))}
    </div>
  );
}
