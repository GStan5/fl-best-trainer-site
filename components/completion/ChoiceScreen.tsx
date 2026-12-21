// The Starter-completer choice screen (Build 10b, plan §2.10 /
// grid doc §2.3 state 4b).
//
// Shown on the account page ONLY to a Starter completer (18 full
// session logs) — the choice set (package, program-only, first
// block, Independent for Life) with the prices they earned, as
// links, with ONE deadline. Anyone else sees nothing: no pitch
// before the 18th full log. Owned options are omitted server-side
// (never pitch what they own). Gated rows ($147-plan, $249 plans)
// are never rendered as buyable — they do not exist yet.
//
// Reads GET /api/completion/choice-set. On 503 TRACKER_NOT_READY
// it renders nothing — Your Numbers already shows the "being set
// up" state, and this screen does not duplicate it. No 1-to-1,
// no promise of future updates; the guarantee is the decided
// guarantee (Q62), stated once.
"use client";

import { useCallback, useEffect, useState } from "react";

interface ChoiceOption {
  key: "package" | "program-only" | "block" | "membership";
  name: string;
  detail: string;
  priceCents: number | null;
  priceLabel: string;
  url: string;
  isObviousChoice: boolean;
  afterWindowPriceCents: number | null;
}

interface ChoiceSet {
  completed: boolean;
  completionDate: string | null;
  lockEndsDay: string | null;
  deadlineLine: string | null;
  options: ChoiceOption[];
  gated: Array<{ key: string; name: string; reason: string }>;
  guaranteeLine: string;
}

export default function ChoiceScreen() {
  const [data, setData] = useState<ChoiceSet | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/completion/choice-set");
      if (!res.ok) return;
      const json = (await res.json()) as ChoiceSet;
      setData(json);
    } catch {
      // Silent: the tracker section carries the error state, and
      // this screen is an extra — it never blocks the account page.
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Not a completer (or the tracker is not ready): nothing. The
  // screen never pitches before the 18th full log.
  if (!data || !data.completed || data.options.length === 0) return null;

  return (
    <div className="bg-gradient-to-r from-royal-dark/60 to-blue-900/60 backdrop-blur-lg rounded-2xl p-4 sm:p-6 md:p-8 border border-white/10 shadow-xl mb-4 sm:mb-6 md:mb-8">
      <h2 className="text-xl sm:text-2xl md:text-3xl font-bold text-white mb-1 sm:mb-2">
        You finished Starter.
      </h2>
      <p className="text-white/70 text-sm sm:text-base md:text-lg mb-4 sm:mb-6">
        18 sessions. That is the whole plan, done. Here is what you
        earned.
      </p>

      <div className="flex flex-col gap-3 sm:gap-4">
        {data.options.map((o) => (
          <a
            key={o.key}
            href={o.url}
            className="block bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl p-4 sm:p-5 transition-colors"
          >
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
              <span className="text-white font-bold text-base sm:text-lg">
                {o.name}
                {o.isObviousChoice ? (
                  <span className="ml-2 text-xs font-bold uppercase tracking-wide text-yellow-300">
                    The obvious choice
                  </span>
                ) : null}
              </span>
              <span className="text-white font-bold text-base sm:text-lg whitespace-nowrap">
                {o.priceLabel}
              </span>
            </div>
            <p className="text-white/70 text-sm mt-1">{o.detail}</p>
          </a>
        ))}
      </div>

      {data.deadlineLine ? (
        <p className="text-white/80 text-sm sm:text-base mt-4 sm:mt-6">
          {data.deadlineLine}
        </p>
      ) : null}
      <p className="text-white/60 text-sm mt-2">{data.guaranteeLine}</p>
    </div>
  );
}
