import { createFileRoute } from "@tanstack/react-router";
import { auth, authConfigured } from "@/lib/auth/server";
import { DEV_USER_ID } from "@/lib/auth/verify.server";
import { checkAiRateLimit } from "@/lib/lifeos/ai-guard.server";
import { sarvamSpeak } from "@/lib/lifeos/sarvam.server";

export const Route = createFileRoute("/api/ai/speak")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const userId = authConfigured
          ? (await auth.api.getSession({ headers: request.headers }))?.user?.id
          : DEV_USER_ID;
        if (!userId) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
        const rate = checkAiRateLimit(userId);
        if (!rate.ok) return Response.json(rate, { status: 429 });
        const body = (await request.json().catch(() => ({}))) as { text?: string; languageCode?: string; speaker?: string };
        if (!body.text?.trim()) {
          return Response.json({ ok: false, error: "Text is required." }, { status: 400 });
        }
        const res = await sarvamSpeak(body.text, body.languageCode, body.speaker);
        return Response.json(res, { status: res.ok ? 200 : 502 });
      },
    },
  },
});
