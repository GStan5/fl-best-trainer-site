// The public problem quiz API (Gate 3 spec §3; S-D03) — preview
// seam. Every call runs the lib/quiz engine against the ONE answer
// record in the shared preview store (the same store onboarding
// and the member account read), so a quiz record is the record
// onboarding later extends — never a copy. The result is computed
// by the engine; this route adds no routing of its own, and on
// the not-yet outcome it returns exactly what the engine returns
// (purchase_path_offered: false — there is nothing here to buy).

import type { NextApiRequest, NextApiResponse } from "next";
import { randomUUID } from "node:crypto";
import { triageSessionToken } from "../../lib/chain/fyn-state";
import { onboardingStore } from "../../lib/member-account/server";
import type { QuizAnswers } from "../../lib/onboarding/types";
import {
  QUIZ_QUESTIONS, analyticsPayload, answerQuestion, completeQuiz, currentQuestion, startQuiz, submitEmail, writtenResult,
} from "../../lib/quiz/quiz";
import { PRODUCTION_CATALOG } from "../../lib/side-plan-shelf/production-catalog";

const NOT_FOUND = "We couldn't find that check. You can start again — it takes about two minutes.";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  const store = onboardingStore();
  const at = new Date().toISOString();
  try {
    if (req.method === "GET") {
      const id = String(req.query.record_id ?? "");
      const r = store.get(id);
      if (!r || !r.quiz) return res.status(404).json({ error: NOT_FOUND });
      return res.status(200).json({
        record_id: r.record_id,
        questions: QUIZ_QUESTIONS,
        answers: r.quiz,
        question: currentQuestion(r),
        outcome: r.quiz_outcome,
        result: r.quiz_outcome ? writtenResult(r, PRODUCTION_CATALOG) : null,
        session_token: triageSessionToken(r),
        email_captured: !!r.email,
      });
    }
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
    const body = (req.body ?? {}) as Record<string, unknown>;

    if (body.action === "start") {
      const id = `quiz-${randomUUID()}`;
      const placement = typeof body.placement === "string" && body.placement ? body.placement : "direct";
      const r = startQuiz(store, id, {
        placement,
        source_post: typeof body.source_post === "string" && body.source_post ? body.source_post : undefined,
      }, at);
      return res.status(200).json({ record_id: id, questions: QUIZ_QUESTIONS, question: currentQuestion(r) });
    }

    const id = String(body.record_id ?? "");
    if (!store.get(id)) return res.status(404).json({ error: NOT_FOUND });

    if (body.action === "answer") {
      const r = answerQuestion(store, id, body.question_id as keyof QuizAnswers, body.value, at);
      return res.status(200).json({ answers: r.quiz ?? {}, question: currentQuestion(r) });
    }
    if (body.action === "complete") {
      const { result } = completeQuiz(store, id, at, PRODUCTION_CATALOG);
      const r = store.get(id)!;
      return res.status(200).json({
        result,
        session_token: triageSessionToken(r),
        analytics: analyticsPayload(r),
      });
    }
    if (body.action === "email") {
      const email = String(body.email ?? "").trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        return res.status(400).json({ error: "That email doesn't look complete — check it and try again." });
      }
      submitEmail(store, id, email, at);
      const r = store.get(id)!;
      // DF-3: the completer enters the decided sequence at the
      // guide-lead point. The capture is recorded on the record
      // (quiz_email_captured); the send itself is the email
      // family's, recorded by markResultEmailed when it runs.
      return res.status(200).json({
        written_result: writtenResult(r, PRODUCTION_CATALOG),
        sequence_entry: "guide_lead",
      });
    }
    return res.status(400).json({ error: "That action isn't available here." });
  } catch (e) {
    const msg = e instanceof Error ? e.message.replace(/^(quiz|onboarding):\s*/, "") : "Something went wrong. Please try again.";
    return res.status(400).json({ error: msg });
  }
}
