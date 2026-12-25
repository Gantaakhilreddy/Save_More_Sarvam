/**
 * Official Sarvam AI Backend Client (server-only).
 * Exclusive AI provider for LifeOS — routed strictly through `ai-config.server.ts`.
 *
 * Verified endpoints (https://docs.sarvam.ai):
 * - Chat Completions V2: POST https://api.sarvam.ai/v2/chat/completions
 * - Embeddings V2:       POST https://api.sarvam.ai/v2/embeddings (`embeddinggemma-2`)
 * - Speech-to-Text:      POST https://api.sarvam.ai/speech-to-text (`saaras:v4`)
 * - Text-to-Speech:      POST https://api.sarvam.ai/text-to-speech (`bulbul:v4-flash`)
 * - Translation:         POST https://api.sarvam.ai/translate (`mayura:v1` / `sarvam-translate:v1`)
 * - Document AI / Vision: POST https://api.sarvam.ai/doc-ai/v1/job/parse (+ /status, /results)
 *
 * SECURITY:
 * - Never expose model IDs, env variable names, or raw provider errors to callers/UI.
 * - Fallback chains only use explicitly approved low-cost models.
 */
import {
  getAiConfig,
  getFallbackModels,
  isBlockedModel,
  PUBLIC_AI_MESSAGES,
  selectSarvamModel,
  type TranslateStyle,
} from "./ai-config.server";
import { checkCircuitBreaker, recordAiFailure, recordAiSuccess } from "./ai-guard.server";

export const SARVAM_BASE = "https://api.sarvam.ai";

export function sarvamKey(): string {
  return process.env.SARVAM_API_KEY?.trim() || "";
}

export function hasSarvamKey(): boolean {
  return Boolean(sarvamKey());
}

export function sarvamChatModel(): string {
  return getAiConfig().models.chat;
}

export function sarvamSttModel(): string {
  return getAiConfig().models.stt;
}

export function sarvamTtsModel(): string {
  return getAiConfig().models.tts;
}

export function sarvamTtsSpeaker(): string {
  return getAiConfig().ttsSpeaker;
}

export type SarvamToolDef = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type SarvamToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type SarvamMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: SarvamToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type SarvamUsage = { prompt: number; completion: number };

function sanitizeModel(requested: string | undefined, fallback: string): string {
  if (!requested || isBlockedModel(requested)) return fallback;
  return requested.trim();
}

function shouldRetryOrFallback(status: number): boolean {
  return status === 404 || status === 408 || status === 429 || status >= 500;
}

function logInternalFailure(op: string, model: string, detail: string) {
  console.warn(`[ai] ${op} failed (model=${model}): ${detail}`);
}

export async function sarvamChatStream(
  input: {
    messages: SarvamMessage[];
    tools?: SarvamToolDef[];
    model?: string;
    reasoningEffort?: "low";
    temperature?: number;
    maxTokens?: number;
  },
  onToken: (chunk: string) => void,
): Promise<
  | { ok: true; text: string; toolCalls: SarvamToolCall[]; usage: SarvamUsage; modelUsed: string }
  | { ok: false; error: string }
> {
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.unavailable };
  const breaker = checkCircuitBreaker();
  if (!breaker.ok) return { ok: false, error: PUBLIC_AI_MESSAGES.busy };

  const cfg = getAiConfig();
  const primaryModel = sanitizeModel(input.model, cfg.models.chat);
  const modelsToTry = [primaryModel, ...getFallbackModels(primaryModel, cfg)];

  let res: Response | null = null;
  let modelUsed = primaryModel;

  for (const model of modelsToTry) {
    modelUsed = model;
    const body: Record<string, unknown> = {
      model,
      messages: input.messages,
      temperature: input.temperature ?? 0.25,
      max_tokens: input.maxTokens ?? cfg.maxOutputTokens.chat,
      stream: true,
    };
    if (input.reasoningEffort && model === cfg.models.reasoning) {
      body.reasoning_effort = input.reasoningEffort;
    }
    if (input.tools?.length) {
      body.tools = input.tools;
      body.tool_choice = "auto";
    }

    const attempts = 1 + cfg.retryLimit;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        const candidate = await fetch(`${SARVAM_BASE}/v2/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "api-subscription-key": apiKey,
          },
          body: JSON.stringify(body),
        });
        if (candidate.ok && candidate.body) {
          res = candidate;
          break;
        }
        logInternalFailure("chatStream", model, `HTTP ${candidate.status}`);
        if (candidate.status >= 500) recordAiFailure();
        if (attempt + 1 < attempts && (candidate.status === 429 || candidate.status >= 500)) {
          await new Promise((r) => setTimeout(r, cfg.retryBackoffMs));
          continue;
        }
        if (!shouldRetryOrFallback(candidate.status)) {
          return { ok: false, error: PUBLIC_AI_MESSAGES.unavailable };
        }
        break;
      } catch (err) {
        logInternalFailure("chatStream", model, err instanceof Error ? err.message : "network error");
        recordAiFailure();
        if (attempt + 1 < attempts) {
          await new Promise((r) => setTimeout(r, cfg.retryBackoffMs));
          continue;
        }
        break;
      }
    }
    if (res) break;
  }

  if (!res || !res.body) {
    return { ok: false, error: PUBLIC_AI_MESSAGES.unavailable };
  }

  recordAiSuccess();

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";
  const usage: SarvamUsage = { prompt: 0, completion: 0 };
  const callMap = new Map<number, SarvamToolCall>();

  const handleLine = (raw: string) => {
    const line = raw.trim();
    if (!line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    let parsed: {
      choices?: {
        delta?: {
          content?: string | null;
          tool_calls?: {
            index?: number;
            id?: string;
            function?: { name?: string; arguments?: string };
          }[];
        };
      }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    try {
      parsed = JSON.parse(payload);
    } catch {
      return;
    }
    if (parsed.usage) {
      usage.prompt = Math.max(usage.prompt, parsed.usage.prompt_tokens ?? 0);
      usage.completion = Math.max(usage.completion, parsed.usage.completion_tokens ?? 0);
    }
    const delta = parsed.choices?.[0]?.delta;
    if (!delta) return;
    if (typeof delta.content === "string" && delta.content) {
      fullText += delta.content;
      onToken(delta.content);
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const idx = tc.index ?? 0;
        const cur = callMap.get(idx) ?? {
          id: tc.id || `call_${idx}_${Date.now()}`,
          type: "function" as const,
          function: { name: "", arguments: "" },
        };
        if (tc.id) cur.id = tc.id;
        if (tc.function?.name) cur.function.name += tc.function.name;
        if (tc.function?.arguments) cur.function.arguments += tc.function.arguments;
        callMap.set(idx, cur);
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) handleLine(line);
  }
  if (buffer.trim()) handleLine(buffer);

  const toolCalls = [...callMap.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, v]) => v)
    .filter((tc) => tc.function.name);

  return { ok: true, text: fullText, toolCalls, usage, modelUsed };
}

export async function sarvamChat(input: {
  messages: SarvamMessage[];
  model?: string;
  reasoningEffort?: "low";
  temperature?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}): Promise<
  | { ok: true; content: string; usage: SarvamUsage; modelUsed: string }
  | { ok: false; error: string }
> {
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.unavailable };
  const breaker = checkCircuitBreaker();
  if (!breaker.ok) return { ok: false, error: PUBLIC_AI_MESSAGES.busy };

  const cfg = getAiConfig();
  const primaryModel = sanitizeModel(input.model, cfg.models.chat);
  const modelsToTry = [primaryModel, ...getFallbackModels(primaryModel, cfg)];

  for (const model of modelsToTry) {
    const body: Record<string, unknown> = {
      model,
      messages: input.messages,
      temperature: input.temperature ?? 0.25,
      max_tokens: input.maxTokens ?? cfg.maxOutputTokens.chat,
    };
    if (input.reasoningEffort && model === cfg.models.reasoning) {
      body.reasoning_effort = input.reasoningEffort;
    }
    if (input.jsonMode) {
      body.response_format = { type: "json_object" };
    }

    const attempts = 1 + cfg.retryLimit;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        const res = await fetch(`${SARVAM_BASE}/v2/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "api-subscription-key": apiKey,
          },
          body: JSON.stringify(body),
        });
        if (res.ok) {
          recordAiSuccess();
          const json = (await res.json()) as {
            choices?: { message?: { content?: string | null } }[];
            usage?: { prompt_tokens?: number; completion_tokens?: number };
          };
          return {
            ok: true,
            content: (json.choices?.[0]?.message?.content ?? "").trim(),
            usage: {
              prompt: json.usage?.prompt_tokens ?? 0,
              completion: json.usage?.completion_tokens ?? 0,
            },
            modelUsed: model,
          };
        }
        logInternalFailure("chat", model, `HTTP ${res.status}`);
        if (res.status >= 500) recordAiFailure();
        if (attempt + 1 < attempts && (res.status === 429 || res.status >= 500)) {
          await new Promise((r) => setTimeout(r, cfg.retryBackoffMs));
          continue;
        }
        if (!shouldRetryOrFallback(res.status)) {
          return { ok: false, error: PUBLIC_AI_MESSAGES.unavailable };
        }
        break;
      } catch (err) {
        logInternalFailure("chat", model, err instanceof Error ? err.message : "network error");
        recordAiFailure();
        if (attempt + 1 < attempts) {
          await new Promise((r) => setTimeout(r, cfg.retryBackoffMs));
          continue;
        }
        break;
      }
    }
  }

  return { ok: false, error: PUBLIC_AI_MESSAGES.unavailable };
}

/** Embeddings via Sarvam `embeddinggemma-2` for semantic document/memory retrieval. */
export async function sarvamEmbed(
  texts: string[],
): Promise<{ ok: true; embeddings: number[][]; modelUsed: string } | { ok: false; error: string }> {
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.embeddingUnavailable };
  const route = selectSarvamModel("embedding");
  const clean = texts.map((t) => t.trim().slice(0, 2000)).filter(Boolean);
  if (!clean.length) return { ok: true, embeddings: [], modelUsed: route.model };

  try {
    const res = await fetch(`${SARVAM_BASE}/v2/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({ model: route.model, input: clean }),
    });
    if (!res.ok) {
      logInternalFailure("embeddings", route.model, `HTTP ${res.status}`);
      return { ok: false, error: PUBLIC_AI_MESSAGES.embeddingUnavailable };
    }
    const json = (await res.json()) as {
      data?: { embedding?: number[]; index?: number }[];
    };
    const vectors = (json.data ?? [])
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map((item) => item.embedding ?? []);
    if (!vectors.length || !vectors[0]?.length) {
      return { ok: false, error: PUBLIC_AI_MESSAGES.embeddingUnavailable };
    }
    return { ok: true, embeddings: vectors, modelUsed: route.model };
  } catch (err) {
    logInternalFailure("embeddings", route.model, err instanceof Error ? err.message : "network error");
    return { ok: false, error: PUBLIC_AI_MESSAGES.embeddingUnavailable };
  }
}

/** Speech-to-Text via Sarvam `saaras:v4`. */
export async function sarvamTranscribe(
  audioBytes: Uint8Array,
  filename: string,
  mimeType: string,
  languageCode = "unknown",
): Promise<{ ok: true; transcript: string; languageCode?: string } | { ok: false; error: string }> {
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.sttUnavailable };
  const route = selectSarvamModel("stt");
  const form = new FormData();
  const blob = new Blob([audioBytes.slice().buffer], { type: mimeType || "audio/webm" });
  form.append("file", blob, filename || "recording.webm");
  form.append("model", route.model);
  if (languageCode && languageCode !== "unknown") form.append("language_code", languageCode);

  try {
    const res = await fetch(`${SARVAM_BASE}/speech-to-text`, {
      method: "POST",
      headers: { "api-subscription-key": apiKey },
      body: form,
    });
    if (!res.ok) {
      logInternalFailure("stt", route.model, `HTTP ${res.status}`);
      return { ok: false, error: PUBLIC_AI_MESSAGES.sttUnavailable };
    }
    const json = (await res.json()) as { transcript?: string; language_code?: string };
    return { ok: true, transcript: json.transcript ?? "", languageCode: json.language_code };
  } catch (err) {
    logInternalFailure("stt", route.model, err instanceof Error ? err.message : "network error");
    return { ok: false, error: PUBLIC_AI_MESSAGES.sttUnavailable };
  }
}

/** Text-to-Speech via Sarvam `bulbul:v4-flash`. */
export async function sarvamSpeak(
  text: string,
  targetLanguageCode = "en-IN",
  speaker = sarvamTtsSpeaker(),
): Promise<{ ok: true; audioBase64: string; mimeType: string } | { ok: false; error: string }> {
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.ttsUnavailable };
  const route = selectSarvamModel("tts");

  try {
    const res = await fetch(`${SARVAM_BASE}/text-to-speech`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        text: text.slice(0, route.maxInputChars ?? 1500),
        target_language_code: targetLanguageCode || "en-IN",
        speaker,
        model: route.model,
      }),
    });
    if (!res.ok) {
      logInternalFailure("tts", route.model, `HTTP ${res.status}`);
      return { ok: false, error: PUBLIC_AI_MESSAGES.ttsUnavailable };
    }
    const json = (await res.json()) as { audios?: string[] };
    const audioBase64 = json.audios?.[0];
    if (!audioBase64) return { ok: false, error: PUBLIC_AI_MESSAGES.ttsUnavailable };
    return { ok: true, audioBase64, mimeType: "audio/wav" };
  } catch (err) {
    logInternalFailure("tts", route.model, err instanceof Error ? err.message : "network error");
    return { ok: false, error: PUBLIC_AI_MESSAGES.ttsUnavailable };
  }
}

/** Translation via Sarvam `mayura:v1` (conversational/code-mixed) or `sarvam-translate:v1` (formal). */
export async function sarvamTranslate(
  input: string,
  sourceLanguageCode: string,
  targetLanguageCode: string,
  style: TranslateStyle = "conversational",
): Promise<{ ok: true; translatedText: string } | { ok: false; error: string }> {
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.translateUnavailable };
  const cfg = getAiConfig();
  const route = selectSarvamModel("translate", { translateStyle: style }, cfg);
  const modelsToTry = [route.model, ...getFallbackModels(route.model, cfg)];

  for (const model of modelsToTry) {
    const maxLen = model === cfg.models.translateFormal ? cfg.translateMaxChars.formal : cfg.translateMaxChars.conversational;
    const payload: Record<string, unknown> = {
      input: input.slice(0, maxLen),
      source_language_code: sourceLanguageCode || "auto",
      target_language_code: targetLanguageCode || "hi-IN",
      model,
    };
    if (model === cfg.models.translateConversational) {
      payload.mode = "modern-colloquial";
    }
    try {
      const res = await fetch(`${SARVAM_BASE}/translate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const json = (await res.json()) as { translated_text?: string };
        return { ok: true, translatedText: json.translated_text ?? "" };
      }
      logInternalFailure("translate", model, `HTTP ${res.status}`);
      if (!shouldRetryOrFallback(res.status)) break;
    } catch (err) {
      logInternalFailure("translate", model, err instanceof Error ? err.message : "network error");
    }
  }
  return { ok: false, error: PUBLIC_AI_MESSAGES.translateUnavailable };
}

/** Document Intelligence / Vision Parse Job (`sarvam-vision-v1`). */
export async function sarvamParseDocument(
  fileBytes: Uint8Array,
  filename: string,
  mimeType: string,
): Promise<{ ok: true; text: string; jobId?: string } | { ok: false; error: string }> {
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
  const route = selectSarvamModel("vision");

  const form = new FormData();
  const blob = new Blob([fileBytes.slice().buffer], { type: mimeType || "application/pdf" });
  form.append("file", blob, filename || "document.pdf");
  form.append("model", route.model);

  try {
    const startRes = await fetch(`${SARVAM_BASE}/doc-ai/v1/job/parse`, {
      method: "POST",
      headers: { "api-subscription-key": apiKey },
      body: form,
    });
    if (!startRes.ok) {
      logInternalFailure("vision.start", route.model, `HTTP ${startRes.status}`);
      return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
    }
    const started = (await startRes.json()) as { job_id?: string; text?: string };
    if (started.text) return { ok: true, text: started.text, jobId: started.job_id };
    const jobId = started.job_id;
    if (!jobId) {
      logInternalFailure("vision.start", route.model, "missing job_id");
      return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
    }

    for (let i = 0; i < 8; i += 1) {
      await new Promise((r) => setTimeout(r, 2000));
      const statusRes = await fetch(`${SARVAM_BASE}/doc-ai/v1/job/${encodeURIComponent(jobId)}/status`, {
        headers: { "api-subscription-key": apiKey },
      });
      if (!statusRes.ok) continue;
      const status = (await statusRes.json()) as { state?: string; status?: string };
      const st = (status.state || status.status || "").toLowerCase();
      if (st === "completed" || st === "succeeded" || st === "done") {
        const resultRes = await fetch(`${SARVAM_BASE}/doc-ai/v1/job/${encodeURIComponent(jobId)}/results`, {
          headers: { "api-subscription-key": apiKey },
        });
        if (!resultRes.ok) {
          logInternalFailure("vision.results", route.model, `HTTP ${resultRes.status}`);
          return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
        }
        const body = await resultRes.text();
        return { ok: true, text: body.slice(0, 40_000), jobId };
      }
      if (st === "failed" || st === "error") {
        logInternalFailure("vision.poll", route.model, `job ${jobId} failed`);
        return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
      }
    }
    return { ok: false, error: "Your document is still being processed. Please check back in a moment." };
  } catch (err) {
    logInternalFailure("vision", route.model, err instanceof Error ? err.message : "network error");
    return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
  }
}
