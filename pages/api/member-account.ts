// S-C4 — the member account API (preview): GET returns the
// AccountView for an email; POST records an A-16 action
// (pain flag / can't-do swap) in the overlay store.

import type { NextApiRequest, NextApiResponse } from "next";
import { accountViewFor, onboardingStore, overlayStore, retestStore, selfCheckStore } from "../../lib/member-account/server";
import { flagPain, memberStateForRecord, takeSwap } from "../../lib/member-account/account";
import { recordBaseline, recordRetest, retestView } from "../../lib/member-account/retest";
import { completeSelfCheck, selfCheckFeed } from "../../lib/member-account/selfcheck";
import type { DayKey } from "../../lib/workout-skeleton/types";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  const email = String(req.method === "GET" ? req.query.email ?? "" : req.body?.email ?? "");
  if (!email) {
    res.status(400).json({ error: "email_required" });
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  if (req.method === "GET") {
    res.status(200).json({
      ...accountViewFor(email, today),
      retest: retestView(retestStore(), email, today),
      self_check: selfCheckFeed(selfCheckStore(), email, 1),
    });
    return;
  }
  if (req.method === "POST") {
    const store = overlayStore();
    try {
      if (req.body?.action === "pain") {
        flagPain(store, email, {
          exercise_id: String(req.body.exercise_id),
          date: today,
          kind: req.body.kind === "sore" ? "sore/tired" : "sharp/boundary",
        });
      } else if (req.body?.action === "self_check") {
        completeSelfCheck(selfCheckStore(), store, email, {
          week_index: Number(req.body.week_index ?? 1),
          sessions: req.body.sessions,
          body: req.body.body,
          daily_life: req.body.daily_life ?? null,
          pain_exercise_id: req.body.pain_exercise_id,
          dateISO: today, atISO: new Date().toISOString(),
        });
      } else if (req.body?.action === "baseline") {
        const values = String(req.body.values ?? "").split(",").map(Number);
        recordBaseline(retestStore(), email, values, today, new Date().toISOString());
      } else if (req.body?.action === "retest") {
        const values = String(req.body.values ?? "").split(",").map(Number);
        recordRetest(retestStore(), email, values, new Date().toISOString());
      } else if (req.body?.action === "swap") {
        const record = onboardingStore().getByEmail(email);
        if (!record) throw new Error("no onboarding record for this email");
        const member = memberStateForRecord(record, store.read(email));
        takeSwap(store, email, member, {
          day_key: String(req.body.day_key) as DayKey,
          exercise_id: String(req.body.exercise_id),
          date: today,
        });
      } else {
        res.status(400).json({ error: "unknown_action" });
        return;
      }
      res.status(200).json({
        ...accountViewFor(email, today),
        retest: retestView(retestStore(), email, today),
        self_check: selfCheckFeed(selfCheckStore(), email, 1),
      });
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : String(e) });
    }
    return;
  }
  res.status(405).json({ error: "method_not_allowed" });
}
