import { createFileRoute } from "@tanstack/react-router";
import { auth, authConfigured } from "@/lib/auth/server";
import { DEV_USER_ID } from "@/lib/auth/verify.server";
import { checkAiRateLimit } from "@/lib/lifeos/ai-guard.server";
import { sarvamDecide, type PrismQuestion } from "@/lib/lifeos/sarvam.server";

/**
 * Sarvam Prism Decisions API gateway (`POST /api/ai/decide`).
 * Typed classification (`noul`, `choice`, `score`) for intent routing, task/expense
 * categorization, reminder prioritization, urgency detection, and purchase necessity.
 * Never performs DB mutations or overrides deterministic financial calculations.
 */
export const Route = createFileRoute("/api/ai/decide")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const userId = authConfigured
          ? (await auth.api.getSession({ headers: request.headers }))?.user?.id
          : DEV_USER_ID;
        if (!userId) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
        const rate = checkAiRateLimit(userId);
        if (!rate.ok) return Response.json(rate, { status: 429 });

        const body = (await request.json().catch(() => ({}))) as {
          state?: string;
          questions?: Record<string, PrismQuestion>;
        };
        if (!body.state?.trim() || !body.questions || typeof body.questions !== "object") {
          return Response.json({ ok: false, error: "State text and questions are required." }, { status: 400 });
        }
        const entries = Object.entries(body.questions).slice(0, 12);
        const cleanQuestions: Record<string, PrismQuestion> = {};
        for (const [k, q] of entries) {
          if (!q || !q.instructions || (q.type !== "noul" && q.type !== "choice" && q.type !== "score")) continue;
          cleanQuestions[k.slice(0, 40)] = q;
        }
        if (!Object.keys(cleanQuestions).length) {
          return Response.json({ ok: false, error: "Provide at least one valid typed question." }, { status: 400 });
        }

        const res = await sarvamDecide(body.state.trim(), cleanQuestions, userId);
        if (!res.ok) return Response.json(res, { status: 502 });
        return Response.json({ ok: true, answers: res.answers });
      },
    },
  },
});
