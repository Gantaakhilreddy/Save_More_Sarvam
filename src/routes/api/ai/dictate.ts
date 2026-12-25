import { createFileRoute } from "@tanstack/react-router";
import { auth, authConfigured } from "@/lib/auth/server";
import { DEV_USER_ID } from "@/lib/auth/verify.server";
import { checkAiRateLimit } from "@/lib/lifeos/ai-guard.server";
import { sarvamDictate } from "@/lib/lifeos/sarvam.server";

/**
 * Sarvam Dictate API gateway (`POST /api/ai/dictate`).
 * Distinct from Saaras STT: turns spoken input into polished intended text using
 * optional domain vocabulary (contacts, tasks, categories) for user confirmation.
 */
export const Route = createFileRoute("/api/ai/dictate")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const userId = authConfigured
          ? (await auth.api.getSession({ headers: request.headers }))?.user?.id
          : DEV_USER_ID;
        if (!userId) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
        const rate = checkAiRateLimit(userId);
        if (!rate.ok) return Response.json(rate, { status: 429 });

        const form = await request.formData().catch(() => null);
        const file = form?.get("file");
        if (!(file instanceof File)) {
          return Response.json({ ok: false, error: "Audio file is required." }, { status: 400 });
        }
        if (file.size > 8 * 1024 * 1024) {
          return Response.json({ ok: false, error: "Audio file exceeds 8 MB." }, { status: 400 });
        }
        const languageCode = String(form?.get("language_code") ?? "en-IN");
        const mode = String(form?.get("mode") ?? "");
        const ctxRaw = String(form?.get("context_terms") ?? "");
        const contextTerms = ctxRaw
          ? ctxRaw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 40)
          : [];

        const bytes = new Uint8Array(await file.arrayBuffer());
        const res = await sarvamDictate(bytes, file.name, file.type, {
          languageCode,
          contextTerms,
          mode: mode || undefined,
          userId,
        });
        return Response.json(res, { status: res.ok ? 200 : 502 });
      },
    },
  },
});
