// The find-your-number test API (Gate 3 spec G-03; DF-1: a
// SEPARATE surface from the quiz, sequenced after it) — preview
// seam. The render decision is the lib's gate
// (lib/chain/find-your-number) fed by the record-derived state
// (lib/chain/fyn-state); this route adds no path around the gate:
// a result is recorded only when the gate renders the test for
// this record, this session, right now.

import type { NextApiRequest, NextApiResponse } from "next";
import { buildTriageState, triageSessionToken } from "../../lib/chain/fyn-state";
import { findYourNumberRender, recordTestResult } from "../../lib/chain/find-your-number";
import { onboardingStore } from "../../lib/member-account/server";
import { recordTriage } from "../../lib/onboarding/flow";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  const store = onboardingStore();
  const nowISO = new Date().toISOString();
  try {
    if (req.method === "GET") {
      const id = String(req.query.record_id ?? "");
      const session = String(req.query.session ?? "");
      const record = id ? store.get(id) : null;
      const render = findYourNumberRender(buildTriageState(record, nowISO), session, Date.now());
      return res.status(200).json({ render, has_record: !!record });
    }
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
    const body = (req.body ?? {}) as Record<string, unknown>;
    const id = String(body.record_id ?? "");
    const record = id ? store.get(id) : null;
    if (!record) return res.status(404).json({ error: "We couldn't find your check. Take the two-minute check first, then come back." });

    if (body.action === "reask_q6") {
      // Stale triage: Q6 is re-asked at render (G-03). The fresh
      // answer rewrites the triage flags on the same record; the
      // new session token makes this session the fresh one.
      const value = body.value === "yes";
      recordTriage(store, id, {
        replacement_or_surgery: record.triage?.replacement_or_surgery ?? record.quiz?.q5_replacement_or_surgery ?? false,
        exertion_symptoms: value,
        source: "find_your_number",
      }, nowISO);
      const updated = store.get(id)!;
      return res.status(200).json({ session_token: triageSessionToken(updated) });
    }

    if (body.action === "record_result") {
      const session = String(body.session ?? "");
      const render = findYourNumberRender(buildTriageState(record, nowISO), session, Date.now());
      if (render.kind !== "test") {
        return res.status(403).json({ error: "The test isn't open for this visit yet — follow the step shown on the page first." });
      }
      const values = (body.values ?? {}) as Record<string, unknown>;
      const clean: Record<string, number> = {};
      for (const [k, v] of Object.entries(values)) {
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: "Each number needs to be a number of 0 or more." });
        clean[k] = n;
      }
      if (Object.keys(clean).length === 0) return res.status(400).json({ error: "Enter at least one number first." });
      const saved = recordTestResult({ person_id: id, values: clean, now: Date.now() });
      return res.status(200).json({ saved });
    }
    return res.status(400).json({ error: "That action isn't available here." });
  } catch (e) {
    const msg = e instanceof Error ? e.message.replace(/^(quiz|onboarding):\s*/, "") : "Something went wrong. Please try again.";
    return res.status(400).json({ error: msg });
  }
}
