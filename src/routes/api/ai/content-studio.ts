import { createFileRoute } from "@tanstack/react-router";
import { auth, authConfigured } from "@/lib/auth/server";
import { DEV_USER_ID } from "@/lib/auth/verify.server";
import { getSql } from "@/lib/db";
import { checkAiRateLimit } from "@/lib/lifeos/ai-guard.server";
import { sarvamCreateDubbingJob, sarvamSpeak } from "@/lib/lifeos/sarvam.server";

/**
 * Content Studio Gateway (`POST /api/ai/content-studio`).
 * Programmatic audio generation using supported Sarvam APIs:
 * - `action: "narrate"` (JSON): spoken daily briefing / narrated notes / doc summaries via Bulbul v4 Flash.
 * - `action: "dub"` (multipart): multilingual video/audio dubbing job via `/dubbing/jobs`.
 */
export const Route = createFileRoute("/api/ai/content-studio")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const userId = authConfigured
          ? (await auth.api.getSession({ headers: request.headers }))?.user?.id
          : DEV_USER_ID;
        if (!userId) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
        const rate = checkAiRateLimit(userId);
        if (!rate.ok) return Response.json(rate, { status: 429 });

        const ct = request.headers.get("content-type") || "";
        const sql = await getSql();

        if (ct.includes("multipart/form-data")) {
          const form = await request.formData().catch(() => null);
          const file = form?.get("file");
          const targetLang = String(form?.get("target_language_code") ?? "hi-IN");
          const title = String(form?.get("title") ?? "Dubbing job").slice(0, 120);
          if (!(file instanceof File)) {
            return Response.json({ ok: false, error: "Media file is required." }, { status: 400 });
          }
          if (file.size > 20 * 1024 * 1024) {
            return Response.json({ ok: false, error: "Media file exceeds 20 MB." }, { status: 400 });
          }
          const bytes = new Uint8Array(await file.arrayBuffer());
          const res = await sarvamCreateDubbingJob(bytes, file.name, file.type, targetLang, userId);
          await sql`
            insert into content_audio_jobs (user_id, kind, title, source_ref, language_code, external_job_id, status)
            values (${userId}, 'dubbing', ${title}, ${file.name.slice(0, 120)}, ${targetLang}, ${res.ok ? res.jobId : ""}, ${res.ok ? "pending" : "error"})
          `;
          return Response.json(res, { status: res.ok ? 200 : 502 });
        }

        const body = (await request.json().catch(() => ({}))) as {
          title?: string;
          text?: string;
          kind?: string;
          languageCode?: string;
          speaker?: string;
        };
        const text = body.text?.trim() || "";
        if (!text) return Response.json({ ok: false, error: "Text is required to generate audio." }, { status: 400 });
        const lang = body.languageCode || "en-IN";
        const kind = body.kind === "note_narration" || body.kind === "doc_summary_audio" ? body.kind : "briefing_audio";
        const res = await sarvamSpeak(text, lang, body.speaker, userId);
        await sql`
          insert into content_audio_jobs (user_id, kind, title, source_ref, language_code, external_job_id, status)
          values (${userId}, ${kind}, ${(body.title || "Audio summary").slice(0, 120)}, '', ${lang}, '', ${res.ok ? "completed" : "error"})
        `;
        return Response.json(res, { status: res.ok ? 200 : 502 });
      },
    },
  },
});
