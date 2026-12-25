import { createFileRoute } from "@tanstack/react-router";
import { auth, authConfigured } from "@/lib/auth/server";
import { DEV_USER_ID } from "@/lib/auth/verify.server";
import { getCachedAiResult, setCachedAiResult, type TranslateStyle } from "@/lib/lifeos/ai-config.server";
import { checkAiRateLimit } from "@/lib/lifeos/ai-guard.server";
import { sarvamTranslate } from "@/lib/lifeos/sarvam.server";

export const Route = createFileRoute("/api/ai/translate")({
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
          text?: string;
          sourceLanguageCode?: string;
          targetLanguageCode?: string;
          style?: TranslateStyle;
        };
        const text = body.text?.trim() || "";
        if (!text) {
          return Response.json({ ok: false, error: "Text is required." }, { status: 400 });
        }
        const source = body.sourceLanguageCode || "auto";
        const target = body.targetLanguageCode || "hi-IN";
        const style: TranslateStyle = body.style === "formal" ? "formal" : "conversational";
        const cacheKey = `tr:${style}:${source}:${target}:${text.slice(0, 500)}`;
        const cached = getCachedAiResult(cacheKey);
        if (cached) {
          return Response.json({ ok: true, translatedText: cached });
        }
        const res = await sarvamTranslate(text, source, target, style);
        if (res.ok) setCachedAiResult(cacheKey, res.translatedText, 30 * 60_000);
        return Response.json(res, { status: res.ok ? 200 : 502 });
      },
    },
  },
});
