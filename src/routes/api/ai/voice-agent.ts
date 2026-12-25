import { createFileRoute } from "@tanstack/react-router";
import { auth, authConfigured } from "@/lib/auth/server";
import { DEV_USER_ID } from "@/lib/auth/verify.server";
import { runAssistant } from "@/lib/lifeos/ai.server";
import { checkAiRateLimit } from "@/lib/lifeos/ai-guard.server";
import { sarvamSpeak, sarvamStartVoiceAgentCall, sarvamTranscribe } from "@/lib/lifeos/sarvam.server";

/**
 * Voice Agents Gateway (`POST /api/ai/voice-agent`).
 *
 * - `mode: "turn"` (multipart audio): Controlled in-app voice conversation
 *   orchestrating Saaras v4 STT → 105B Conversations (with authorized LifeOS tools)
 *   → optional Bulbul v4 Flash TTS. Respects user audio preferences.
 * - `mode: "outbound_call"` (JSON): Places an outbound Samvaad voice agent phone call
 *   ONLY when `confirmed: true` and `SARVAM_VOICE_AGENTS_API_KEY` is configured.
 */
export const Route = createFileRoute("/api/ai/voice-agent")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const userId = authConfigured
          ? (await auth.api.getSession({ headers: request.headers }))?.user?.id
          : DEV_USER_ID;
        if (!userId) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
        const rate = checkAiRateLimit(userId);
        if (!rate.ok) return Response.json(rate, { status: 429 });

        const contentType = request.headers.get("content-type") || "";
        if (contentType.includes("multipart/form-data")) {
          const form = await request.formData().catch(() => null);
          const file = form?.get("file");
          if (!(file instanceof File)) {
            return Response.json({ ok: false, error: "Audio file is required." }, { status: 400 });
          }
          if (file.size > 8 * 1024 * 1024) {
            return Response.json({ ok: false, error: "Audio file exceeds 8 MB." }, { status: 400 });
          }
          const languageCode = String(form?.get("language_code") ?? "en-IN");
          const speaker = String(form?.get("speaker") ?? "shubh");
          const speakReply = String(form?.get("speak_reply") ?? "true") !== "false";
          const convRaw = Number(form?.get("conversation_id"));
          const conversationId = Number.isFinite(convRaw) && convRaw > 0 ? convRaw : null;

          const bytes = new Uint8Array(await file.arrayBuffer());
          const stt = await sarvamTranscribe(bytes, file.name, file.type, languageCode, userId);
          if (!stt.ok) return Response.json(stt, { status: 502 });
          if (!stt.transcript.trim()) {
            return Response.json({ ok: false, error: "No speech detected. Please try speaking again." }, { status: 400 });
          }

          const chat = await runAssistant(userId, stt.transcript, conversationId);
          if (!chat.ok) {
            return Response.json({ ok: false, transcript: stt.transcript, error: chat.error }, { status: 502 });
          }
          const lastAssistant = [...chat.messages].reverse().find((m) => m.role === "assistant")?.content || "";
          let audioBase64: string | null = null;
          if (speakReply && lastAssistant) {
            const tts = await sarvamSpeak(lastAssistant, languageCode, speaker, userId);
            if (tts.ok) audioBase64 = tts.audioBase64;
          }
          return Response.json({
            ok: true,
            transcript: stt.transcript,
            reply: lastAssistant,
            conversationId: chat.conversationId,
            audioBase64,
            mimeType: audioBase64 ? "audio/wav" : null,
          });
        }

        const body = (await request.json().catch(() => ({}))) as {
          mode?: string;
          appId?: string;
          phoneNumber?: string;
          confirmed?: boolean;
          variables?: Record<string, string>;
        };
        if (body.mode === "outbound_call") {
          if (!body.appId?.trim() || !body.phoneNumber?.trim()) {
            return Response.json({ ok: false, error: "Agent ID and phone number are required." }, { status: 400 });
          }
          const callRes = await sarvamStartVoiceAgentCall(
            {
              appId: body.appId.trim(),
              phoneNumber: body.phoneNumber.trim(),
              confirmed: Boolean(body.confirmed),
              variables: body.variables,
            },
            userId,
          );
          return Response.json(callRes, { status: callRes.ok ? 200 : 502 });
        }

        return Response.json({ ok: false, error: "Unsupported voice request." }, { status: 400 });
      },
    },
  },
});
