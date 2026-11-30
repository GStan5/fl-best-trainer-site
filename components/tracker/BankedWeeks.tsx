// "Train 12, Get 4 Free" — the banked-weeks counter (implementation
// plan Part 1 rows 4–7, 12, 14; evaluation U2–U5, C4).
// Mounted FIRST on the account home, before YourNumbers, so the
// counter is the first line the member sees. Visible to ANY tier:
// branch A banks from day one, whatever the tier, and the counter
// shows to anyone banking (evaluation U2) — the payout gate is in
// the same line, never hidden.
//
// Fetches /api/tracker/banked-weeks, which returns 503
// TRACKER_NOT_READY until the tracker tables exist (Gavin's
// approval) — this component renders nothing in that state (and
// nothing while loading or on error); YourNumbers carries the
// not-ready message. It re-fetches when YourNumbers dispatches
// "flbt:tracker-updated" after a log, so the counter moves the
// moment the member logs.
"use client";

import { useCallback, useEffect, useState } from "react";

interface BankedWeeksData {
  tier: "free" | "core" | "top";
  canCollect: boolean;
  streak: number | null;
  labels: string[];
  lines: {
    counter: string;
    nextRung: string | null;
    nextUp: string;
    annualHorizon: string | null;
    streak: string | null;
    purchaseMoment: string | null;
    firstMonthValue: string | null;
    reveal: string[] | null;
    share: string | null;
    cycle: string;
    land: string;
    plainRules: string[];
  };
}

const card =
  "bg-white/5 backdrop-blur-lg rounded-2xl p-4 sm:p-6 border border-white/10 shadow-xl mb-4 sm:mb-6";

export default function BankedWeeks() {
  const [data, setData] = useState<BankedWeeksData | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/tracker/banked-weeks");
      if (!res.ok) return; // 503 (tables not ready), 401, or error: render nothing.
      setData((await res.json()) as BankedWeeksData);
    } catch {
      // Offline or unreachable: render nothing, never a broken counter.
    }
  }, []);

  useEffect(() => {
    load();
    const onLogged = () => load();
    window.addEventListener("flbt:tracker-updated", onLogged);
    return () => window.removeEventListener("flbt:tracker-updated", onLogged);
  }, [load]);

  if (!data) return null;
  const { lines } = data;

  return (
    <div className={card}>
      <h2 className="text-xl sm:text-2xl font-bold text-white">{lines.counter}</h2>
      <p className="text-white/80 text-base mt-1">{lines.nextUp}</p>
      {lines.nextRung && <p className="text-white/60 text-sm mt-1">{lines.nextRung}</p>}
      {lines.annualHorizon && (
        <p className="text-white/60 text-sm mt-1">{lines.annualHorizon}</p>
      )}
      {lines.streak && <p className="text-white/80 text-sm mt-1">{lines.streak}</p>}
      {data.labels.length > 0 && (
        <p className="text-white/60 text-sm mt-1">{data.labels.join(" · ")}</p>
      )}
      {lines.purchaseMoment && (
        <p className="text-white/80 text-sm mt-2">{lines.purchaseMoment}</p>
      )}
      {lines.firstMonthValue && (
        <p className="text-white/80 text-sm mt-1">{lines.firstMonthValue}</p>
      )}
      {lines.reveal && (
        <div className="mt-3 border-t border-white/10 pt-3">
          <h3 className="text-lg font-bold text-white mb-1">Your progress</h3>
          <ul className="text-white/80 text-sm space-y-1">
            {lines.reveal.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      )}
      {lines.share && <p className="text-white/80 text-sm mt-3">{lines.share}</p>}
      <div className="mt-3 border-t border-white/10 pt-3">
        <p className="text-white/60 text-sm">{lines.cycle}</p>
        <p className="text-white/60 text-sm mt-1">{lines.land}</p>
        <details className="mt-2">
          <summary className="text-white/60 text-sm cursor-pointer">
            How it works, in plain words
          </summary>
          <ul className="text-white/60 text-sm space-y-1 mt-2 list-disc list-inside">
            {lines.plainRules.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </details>
      </div>
    </div>
  );
}
