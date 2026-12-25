/**
 * Centralized Sarvam AI Ecosystem Gateway (server-only).
 * Exclusive AI provider for LifeOS — routed strictly through `ai-config.server.ts`.
 *
 * Verified endpoints (https://docs.sarvam.ai):
 * - Chat Completions V2:   POST https://api.sarvam.ai/v2/chat/completions (`sarvam-105b-conversations`, `sarvam-105b`, `glm5.3-flash`, `deepseekv4.1-flash-1017`)
 * - Decisions API (Prism): POST https://api.sarvam.ai/v2/systemone (`sarvam-prism` — `noul`, `choice`, `score`)
 * - Embeddings V2:         POST https://api.sarvam.ai/v2/embeddings (`embeddinggemma-2`)
 * - Speech-to-Text:        POST https://api.sarvam.ai/speech-to-text (`saaras:v4`)
 * - Dictate API:           POST https://api.sarvam.ai/v2/dictate (polished intended text)
 * - Text-to-Speech:        POST https://api.sarvam.ai/text-to-speech (`bulbul:v4-flash`)
 * - Translation:           POST https://api.sarvam.ai/translate (`mayura:v1` / `sarvam-translate:v1`)
 * - Document AI (Vision):  POST https://api.sarvam.ai/doc-ai/v1/job/{parse|extract|classify|split}
 * - Dubbing (Studio API):  POST https://api.sarvam.ai/dubbing/jobs
 * - Voice Agents (Samvaad): POST https://apps.sarvam.ai/api/outbounds (`X-API-Key` header)
 *
 * SECURITY:
 * - Never expose model IDs, env variable names, stack traces, or raw provider errors to callers/UI.
 * - Fallback chains only use explicitly approved low-cost models.
 * - All requests carry explicit timeouts so upstream stalls cannot hang workers.
 */
import {
  estimateCostMicros,
  getAiConfig,
  getFallbackModels,
  isBlockedModel,
  PUBLIC_AI_MESSAGES,
  selectSarvamModel,
  type TranslateStyle,
} from "./ai-config.server";
import { checkCircuitBreaker, recordAiFailure, recordAiSuccess } from "./ai-guard.server";

export const SARVAM_BASE = "https://api.sarvam.ai";
export const SARVAM_VOICE_AGENTS_BASE = "https://apps.sarvam.ai/api";

export function sarvamKey(): string {
  return process.env.SARVAM_API_KEY?.trim() || "";
}

export function sarvamVoiceAgentsKey(): string {
  return process.env.SARVAM_VOICE_AGENTS_API_KEY?.trim() || "";
}

export function hasSarvamKey(): boolean {
  return Boolean(sarvamKey());
}

export function hasVoiceAgentsKey(): boolean {
  return Boolean(sarvamVoiceAgentsKey());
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

export type AiTelemetryEvent = {
  userId?: string;
  feature: string;
  modelId: string;
  inputTokens?: number;
  outputTokens?: number;
  audioSeconds?: number;
  charsGenerated?: number;
  docPages?: number;
  estimatedCostMicros?: number;
  status: "ok" | "error";
  durationMs: number;
};

type TelemetrySink = (ev: AiTelemetryEvent) => void;
const globalTel = globalThis as typeof globalThis & { __lifeosTelemetrySink__?: TelemetrySink };

export function setAiTelemetrySink(sink: TelemetrySink) {
  globalTel.__lifeosTelemetrySink__ = sink;
}

function emitTelemetry(ev: AiTelemetryEvent) {
  try {
    globalTel.__lifeosTelemetrySink__?.(ev);
  } catch {
    // Telemetry must never break AI requests.
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 25_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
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

export type PrismQuestion =
  | { type: "noul"; instructions: string }
  | { type: "choice"; instructions: string; options?: string[]; criteria?: Record<string, string> }
  | { type: "score"; instructions: string; options?: string[]; criteria?: string[] };

export type PrismAnswer = {
  type?: "noul" | "choice" | "score";
  value?: string | number | boolean;
  noul?: number;
  choice?: string;
  score?: number;
  legend?: Record<string, string>;
  probabilities?: Record<string, number>;
  confidence?: number;
};

/** Valid `bulbul:v4-flash` persona speakers mapped by language (legacy v3 names auto-upgrade). */
const BULBUL_V4_DEFAULT_BY_LANG: Record<string, string> = {
  "en-IN": "shubh_en_narration",
  "hi-IN": "sanchita_hi_assistant",
  "te-IN": "kavitha_te_conversation",
  "ta-IN": "nila_ta_customer",
  "kn-IN": "chaitra_kn_conversation",
  "mr-IN": "ishita_mr_conversational",
  "bn-IN": "roopa_bn_conversational",
  "gu-IN": "pooja_gu_conversational",
  "ml-IN": "anagha_ml_companion",
  "pa-IN": "anand_pa_conversation",
  "od-IN": "debasish_or_narration",
};

export function resolveBulbulV4Speaker(requested: string | undefined, languageCode = "en-IN"): string {
  const clean = (requested || "").trim();
  // bulbul:v4-flash persona IDs always include at least two underscore-separated qualifiers (e.g. shubh_en_narration).
  if (clean && clean.split("_").length >= 3) return clean;
  return BULBUL_V4_DEFAULT_BY_LANG[languageCode] || "shubh_en_narration";
}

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
    userId?: string;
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
  const started = Date.now();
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
        const candidate = await fetchWithTimeout(
          `${SARVAM_BASE}/v2/chat/completions`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "api-subscription-key": apiKey,
            },
            body: JSON.stringify(body),
          },
          45_000,
        );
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
          emitTelemetry({ userId: input.userId, feature: "chat", modelId: model, status: "error", durationMs: Date.now() - started });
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
    emitTelemetry({ userId: input.userId, feature: "chat", modelId: modelUsed, status: "error", durationMs: Date.now() - started });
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

  emitTelemetry({
    userId: input.userId,
    feature: "chat",
    modelId: modelUsed,
    inputTokens: usage.prompt,
    outputTokens: usage.completion,
    estimatedCostMicros: estimateCostMicros(modelUsed, usage.prompt, usage.completion),
    status: "ok",
    durationMs: Date.now() - started,
  });

  return { ok: true, text: fullText, toolCalls, usage, modelUsed };
}

export async function sarvamChat(input: {
  userId?: string;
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
  const started = Date.now();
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
        const res = await fetchWithTimeout(
          `${SARVAM_BASE}/v2/chat/completions`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "api-subscription-key": apiKey,
            },
            body: JSON.stringify(body),
          },
          35_000,
        );
        if (res.ok) {
          recordAiSuccess();
          const json = (await res.json()) as {
            choices?: { message?: { content?: string | null; reasoning_content?: string | null } }[];
            usage?: { prompt_tokens?: number; completion_tokens?: number };
          };
          const content = (json.choices?.[0]?.message?.content ?? "").trim();
          // If a reasoning model burned its token cap inside reasoning_content, try the approved low-cost chat fallback!
          if (!content && model !== cfg.models.chat) {
            logInternalFailure("chat", model, "empty content (reasoning truncated); falling back");
            continue;
          }
          const prompt = json.usage?.prompt_tokens ?? 0;
          const completion = json.usage?.completion_tokens ?? 0;
          emitTelemetry({
            userId: input.userId,
            feature: "chat",
            modelId: model,
            inputTokens: prompt,
            outputTokens: completion,
            estimatedCostMicros: estimateCostMicros(model, prompt, completion),
            status: "ok",
            durationMs: Date.now() - started,
          });
          return {
            ok: true,
            content,
            usage: { prompt, completion },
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
          emitTelemetry({ userId: input.userId, feature: "chat", modelId: model, status: "error", durationMs: Date.now() - started });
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

  emitTelemetry({ userId: input.userId, feature: "chat", modelId: primaryModel, status: "error", durationMs: Date.now() - started });
  return { ok: false, error: PUBLIC_AI_MESSAGES.unavailable };
}

/**
 * Sarvam Prism — System-1 Decisions API (`POST /v2/systemone`, model: `sarvam-prism`).
 * Returns calibrated probabilities for typed questions (`noul`, `choice`, `score`).
 * Verified pricing: ₹4 / 1M input tokens, ₹0 output tokens.
 */
export async function sarvamDecide(
  state: string,
  questions: Record<string, PrismQuestion>,
  userId?: string,
): Promise<{ ok: true; answers: Record<string, PrismAnswer>; modelUsed: string } | { ok: false; error: string }> {
  const started = Date.now();
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.decisionUnavailable };
  const route = selectSarvamModel("prism_decision");

  // Normalize caller questions into the exact verified /v2/systemone schema:
  // - choice uses `criteria` dictionary { option: description }
  // - score uses `criteria` ordered string[]
  // - noul uses only { type, instructions }
  const formattedQuestions: Record<string, Record<string, unknown>> = {};
  for (const [k, q] of Object.entries(questions)) {
    if (q.type === "noul") {
      formattedQuestions[k] = { type: "noul", instructions: q.instructions };
    } else if (q.type === "choice") {
      const criteria = q.criteria && Object.keys(q.criteria).length
        ? q.criteria
        : Object.fromEntries((q.options ?? []).map((opt) => [opt, opt]));
      formattedQuestions[k] = { type: "choice", instructions: q.instructions, criteria };
    } else if (q.type === "score") {
      const criteria = q.criteria && q.criteria.length ? q.criteria : (q.options ?? []);
      formattedQuestions[k] = { type: "score", instructions: q.instructions, criteria };
    }
  }

  try {
    const res = await fetchWithTimeout(
      `${SARVAM_BASE}/v2/systemone`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify({
          model: route.model,
          state: state.slice(0, 12_000),
          questions: formattedQuestions,
        }),
      },
      60_000,
    );
    if (!res.ok) {
      logInternalFailure("prism", route.model, `HTTP ${res.status}`);
      emitTelemetry({ userId, feature: "prism_decision", modelId: route.model, status: "error", durationMs: Date.now() - started });
      return { ok: false, error: PUBLIC_AI_MESSAGES.decisionUnavailable };
    }
    const json = (await res.json()) as {
      answers?: Record<string, PrismAnswer>;
      results?: Record<string, PrismAnswer>;
      usage?: { prompt_tokens?: number; input_tokens?: number };
    };
    const rawAnswers = json.answers ?? json.results ?? {};
    const answers: Record<string, PrismAnswer> = {};
    for (const [k, ans] of Object.entries(rawAnswers)) {
      const value =
        ans.choice !== undefined
          ? ans.choice
          : ans.noul !== undefined
            ? ans.noul >= 0.5
            : ans.score !== undefined
              ? ans.score
              : ans.value;
      answers[k] = { ...ans, value };
    }
    const inTokens = json.usage?.prompt_tokens ?? json.usage?.input_tokens ?? Math.ceil(state.length / 4);
    emitTelemetry({
      userId,
      feature: "prism_decision",
      modelId: route.model,
      inputTokens: inTokens,
      outputTokens: 0,
      estimatedCostMicros: estimateCostMicros(route.model, inTokens, 0),
      status: "ok",
      durationMs: Date.now() - started,
    });
    return { ok: true, answers, modelUsed: route.model };
  } catch (err) {
    logInternalFailure("prism", route.model, err instanceof Error ? err.message : "network error");
    emitTelemetry({ userId, feature: "prism_decision", modelId: route.model, status: "error", durationMs: Date.now() - started });
    return { ok: false, error: PUBLIC_AI_MESSAGES.decisionUnavailable };
  }
}

/** Embeddings via Sarvam `embeddinggemma-2` for semantic document/memory retrieval. */
export async function sarvamEmbed(
  texts: string[],
  userId?: string,
): Promise<{ ok: true; embeddings: number[][]; modelUsed: string } | { ok: false; error: string }> {
  const started = Date.now();
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.embeddingUnavailable };
  const route = selectSarvamModel("embedding");
  const clean = texts.map((t) => t.trim().slice(0, 2000)).filter(Boolean);
  if (!clean.length) return { ok: true, embeddings: [], modelUsed: route.model };

  try {
    const res = await fetchWithTimeout(
      `${SARVAM_BASE}/v2/embeddings`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify({ model: route.model, input: clean }),
      },
      25_000,
    );
    if (!res.ok) {
      logInternalFailure("embeddings", route.model, `HTTP ${res.status}`);
      emitTelemetry({ userId, feature: "embedding", modelId: route.model, status: "error", durationMs: Date.now() - started });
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
    const inTokens = clean.reduce((s, t) => s + Math.ceil(t.length / 4), 0);
    emitTelemetry({
      userId,
      feature: "embedding",
      modelId: route.model,
      inputTokens: inTokens,
      estimatedCostMicros: estimateCostMicros(route.model, inTokens, 0),
      status: "ok",
      durationMs: Date.now() - started,
    });
    return { ok: true, embeddings: vectors, modelUsed: route.model };
  } catch (err) {
    logInternalFailure("embeddings", route.model, err instanceof Error ? err.message : "network error");
    emitTelemetry({ userId, feature: "embedding", modelId: route.model, status: "error", durationMs: Date.now() - started });
    return { ok: false, error: PUBLIC_AI_MESSAGES.embeddingUnavailable };
  }
}

/** Speech-to-Text via Sarvam `saaras:v4` (raw transcript). */
export async function sarvamTranscribe(
  audioBytes: Uint8Array,
  filename: string,
  mimeType: string,
  languageCode = "unknown",
  userId?: string,
): Promise<{ ok: true; transcript: string; languageCode?: string } | { ok: false; error: string }> {
  const started = Date.now();
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.sttUnavailable };
  const route = selectSarvamModel("stt");
  const form = new FormData();
  const blob = new Blob([audioBytes.slice().buffer], { type: mimeType || "audio/webm" });
  form.append("file", blob, filename || "recording.webm");
  form.append("model", route.model);
  if (languageCode && languageCode !== "unknown") form.append("language_code", languageCode);

  try {
    const res = await fetchWithTimeout(
      `${SARVAM_BASE}/speech-to-text`,
      {
        method: "POST",
        headers: { "api-subscription-key": apiKey },
        body: form,
      },
      30_000,
    );
    if (!res.ok) {
      logInternalFailure("stt", route.model, `HTTP ${res.status}`);
      emitTelemetry({ userId, feature: "stt", modelId: route.model, status: "error", durationMs: Date.now() - started });
      return { ok: false, error: PUBLIC_AI_MESSAGES.sttUnavailable };
    }
    const json = (await res.json()) as { transcript?: string; language_code?: string; duration?: number };
    emitTelemetry({
      userId,
      feature: "stt",
      modelId: route.model,
      audioSeconds: json.duration ?? 0,
      status: "ok",
      durationMs: Date.now() - started,
    });
    return { ok: true, transcript: json.transcript ?? "", languageCode: json.language_code };
  } catch (err) {
    logInternalFailure("stt", route.model, err instanceof Error ? err.message : "network error");
    emitTelemetry({ userId, feature: "stt", modelId: route.model, status: "error", durationMs: Date.now() - started });
    return { ok: false, error: PUBLIC_AI_MESSAGES.sttUnavailable };
  }
}

/**
 * Sarvam Dictate API (`POST /v2/dictate`).
 * Distinct from Saaras STT: produces polished text representing what the user intended to type,
 * conditioned on optional domain vocabulary (task titles, contact names, app terms).
 */
export async function sarvamDictate(
  audioBytes: Uint8Array,
  filename: string,
  mimeType: string,
  opts?: { languageCode?: string; contextTerms?: string[]; mode?: string; userId?: string },
): Promise<{ ok: true; text: string; rawTranscript?: string } | { ok: false; error: string }> {
  const started = Date.now();
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.dictateUnavailable };
  const route = selectSarvamModel("dictate");
  const form = new FormData();
  const blob = new Blob([audioBytes.slice().buffer], { type: mimeType || "audio/webm" });
  form.append("file", blob, filename || "dictation.webm");
  form.append("model", route.model);
  if (opts?.languageCode && opts.languageCode !== "unknown") form.append("language_code", opts.languageCode);
  if (opts?.contextTerms?.length) {
    form.append("context", opts.contextTerms.slice(0, 40).join(", "));
  }
  if (opts?.mode) form.append("mode", opts.mode);

  try {
    const res = await fetchWithTimeout(
      `${SARVAM_BASE}/v2/dictate`,
      {
        method: "POST",
        headers: { "api-subscription-key": apiKey },
        body: form,
      },
      30_000,
    );
    if (!res.ok) {
      logInternalFailure("dictate", route.model, `HTTP ${res.status}`);
      emitTelemetry({ userId: opts?.userId, feature: "dictate", modelId: route.model, status: "error", durationMs: Date.now() - started });
      return { ok: false, error: PUBLIC_AI_MESSAGES.dictateUnavailable };
    }
    const json = (await res.json()) as {
      text?: string;
      transcript?: string;
      raw_transcript?: string;
      duration?: number;
    };
    const polished = (json.text || json.transcript || "").trim();
    emitTelemetry({
      userId: opts?.userId,
      feature: "dictate",
      modelId: route.model,
      audioSeconds: json.duration ?? 0,
      status: "ok",
      durationMs: Date.now() - started,
    });
    return { ok: true, text: polished, rawTranscript: json.raw_transcript || json.transcript };
  } catch (err) {
    logInternalFailure("dictate", route.model, err instanceof Error ? err.message : "network error");
    emitTelemetry({ userId: opts?.userId, feature: "dictate", modelId: route.model, status: "error", durationMs: Date.now() - started });
    return { ok: false, error: PUBLIC_AI_MESSAGES.dictateUnavailable };
  }
}

/** Text-to-Speech via Sarvam `bulbul:v4-flash`. */
export async function sarvamSpeak(
  text: string,
  targetLanguageCode = "en-IN",
  speaker = sarvamTtsSpeaker(),
  userId?: string,
): Promise<{ ok: true; audioBase64: string; mimeType: string } | { ok: false; error: string }> {
  const started = Date.now();
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.ttsUnavailable };
  const route = selectSarvamModel("tts");
  const clipped = text.slice(0, route.maxInputChars ?? 1500);
  const lang = targetLanguageCode || "en-IN";
  const resolvedSpeaker = route.model === "bulbul:v4-flash"
    ? resolveBulbulV4Speaker(speaker, lang)
    : (speaker || "shubh");

  try {
    const res = await fetchWithTimeout(
      `${SARVAM_BASE}/text-to-speech`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify({
          text: clipped,
          target_language_code: lang,
          speaker: resolvedSpeaker,
          model: route.model,
        }),
      },
      25_000,
    );
    if (!res.ok) {
      logInternalFailure("tts", route.model, `HTTP ${res.status}`);
      emitTelemetry({ userId, feature: "tts", modelId: route.model, status: "error", durationMs: Date.now() - started });
      return { ok: false, error: PUBLIC_AI_MESSAGES.ttsUnavailable };
    }
    const json = (await res.json()) as { audios?: string[] };
    const audioBase64 = json.audios?.[0];
    if (!audioBase64) return { ok: false, error: PUBLIC_AI_MESSAGES.ttsUnavailable };
    emitTelemetry({
      userId,
      feature: "tts",
      modelId: route.model,
      charsGenerated: clipped.length,
      status: "ok",
      durationMs: Date.now() - started,
    });
    return { ok: true, audioBase64, mimeType: "audio/wav" };
  } catch (err) {
    logInternalFailure("tts", route.model, err instanceof Error ? err.message : "network error");
    emitTelemetry({ userId, feature: "tts", modelId: route.model, status: "error", durationMs: Date.now() - started });
    return { ok: false, error: PUBLIC_AI_MESSAGES.ttsUnavailable };
  }
}

/** Translation via Sarvam `mayura:v1` (conversational/code-mixed) or `sarvam-translate:v1` (formal). */
export async function sarvamTranslate(
  input: string,
  sourceLanguageCode: string,
  targetLanguageCode: string,
  style: TranslateStyle = "conversational",
  userId?: string,
): Promise<{ ok: true; translatedText: string } | { ok: false; error: string }> {
  const started = Date.now();
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.translateUnavailable };
  const cfg = getAiConfig();
  const route = selectSarvamModel("translate", { translateStyle: style }, cfg);
  const modelsToTry = [route.model, ...getFallbackModels(route.model, cfg)];

  for (const model of modelsToTry) {
    const maxLen = model === cfg.models.translateFormal ? cfg.translateMaxChars.formal : cfg.translateMaxChars.conversational;
    const clipped = input.slice(0, maxLen);
    const payload: Record<string, unknown> = {
      input: clipped,
      source_language_code: sourceLanguageCode || "auto",
      target_language_code: targetLanguageCode || "hi-IN",
      model,
    };
    if (model === cfg.models.translateConversational) {
      payload.mode = "modern-colloquial";
    }
    try {
      const res = await fetchWithTimeout(
        `${SARVAM_BASE}/translate`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "api-subscription-key": apiKey,
          },
          body: JSON.stringify(payload),
        },
        20_000,
      );
      if (res.ok) {
        const json = (await res.json()) as { translated_text?: string };
        emitTelemetry({
          userId,
          feature: "translate",
          modelId: model,
          charsGenerated: clipped.length,
          status: "ok",
          durationMs: Date.now() - started,
        });
        return { ok: true, translatedText: json.translated_text ?? "" };
      }
      logInternalFailure("translate", model, `HTTP ${res.status}`);
      if (!shouldRetryOrFallback(res.status)) break;
    } catch (err) {
      logInternalFailure("translate", model, err instanceof Error ? err.message : "network error");
    }
  }
  emitTelemetry({ userId, feature: "translate", modelId: route.model, status: "error", durationMs: Date.now() - started });
  return { ok: false, error: PUBLIC_AI_MESSAGES.translateUnavailable };
}

async function runDocAiJob(
  endpoint: "parse" | "extract" | "classify" | "split",
  fileBytes: Uint8Array,
  filename: string,
  mimeType: string,
  extraFields?: Record<string, string>,
  userId?: string,
): Promise<{ ok: true; data: string; jobId?: string } | { ok: false; error: string }> {
  const started = Date.now();
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
  const route = selectSarvamModel("vision");
  const feature = `doc_${endpoint}`;

  const form = new FormData();
  const blob = new Blob([fileBytes.slice().buffer], { type: mimeType || "application/pdf" });
  form.append("file", blob, filename || "document.pdf");
  form.append("model", route.model);
  if (extraFields) {
    for (const [k, v] of Object.entries(extraFields)) form.append(k, v);
  }

  try {
    const startRes = await fetchWithTimeout(
      `${SARVAM_BASE}/doc-ai/v1/job/${endpoint}`,
      {
        method: "POST",
        headers: { "api-subscription-key": apiKey },
        body: form,
      },
      30_000,
    );
    if (!startRes.ok) {
      const errDetail = (await startRes.text().catch(() => "")).slice(0, 220).replace(/\s+/g, " ");
      logInternalFailure(feature, route.model, `HTTP ${startRes.status} ${errDetail}`);
      emitTelemetry({ userId, feature, modelId: route.model, status: "error", durationMs: Date.now() - started });
      return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
    }
    const raw = (await startRes.json()) as { job_id?: string; text?: string; result?: unknown; results?: unknown };
    if (raw.text) {
      emitTelemetry({ userId, feature, modelId: route.model, docPages: 1, status: "ok", durationMs: Date.now() - started });
      return { ok: true, data: raw.text, jobId: raw.job_id };
    }
    if (raw.result || raw.results) {
      emitTelemetry({ userId, feature, modelId: route.model, docPages: 1, status: "ok", durationMs: Date.now() - started });
      return { ok: true, data: JSON.stringify(raw.result ?? raw.results).slice(0, 40_000), jobId: raw.job_id };
    }
    const jobId = raw.job_id;
    if (!jobId) {
      emitTelemetry({ userId, feature, modelId: route.model, status: "error", durationMs: Date.now() - started });
      return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
    }

    for (let i = 0; i < 8; i += 1) {
      await new Promise((r) => setTimeout(r, 2000));
      const statusRes = await fetchWithTimeout(
        `${SARVAM_BASE}/doc-ai/v1/job/${encodeURIComponent(jobId)}/status`,
        { headers: { "api-subscription-key": apiKey } },
        15_000,
      );
      if (!statusRes.ok) continue;
      const status = (await statusRes.json()) as { state?: string; status?: string };
      const st = (status.state || status.status || "").toLowerCase();
      if (st === "completed" || st === "succeeded" || st === "done") {
        const resultRes = await fetchWithTimeout(
          `${SARVAM_BASE}/doc-ai/v1/job/${encodeURIComponent(jobId)}/results`,
          { headers: { "api-subscription-key": apiKey } },
          20_000,
        );
        if (!resultRes.ok) {
          emitTelemetry({ userId, feature, modelId: route.model, status: "error", durationMs: Date.now() - started });
          return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
        }
        const body = await resultRes.text();
        emitTelemetry({ userId, feature, modelId: route.model, docPages: 1, status: "ok", durationMs: Date.now() - started });
        return { ok: true, data: body.slice(0, 40_000), jobId };
      }
      if (st === "failed" || st === "error") {
        emitTelemetry({ userId, feature, modelId: route.model, status: "error", durationMs: Date.now() - started });
        return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
      }
    }
    return { ok: false, error: "Your document is still being processed. Please check back in a moment." };
  } catch (err) {
    logInternalFailure(feature, route.model, err instanceof Error ? err.message : "network error");
    emitTelemetry({ userId, feature, modelId: route.model, status: "error", durationMs: Date.now() - started });
    return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
  }
}

export async function sarvamParseDocument(
  fileBytes: Uint8Array,
  filename: string,
  mimeType: string,
  userId?: string,
): Promise<{ ok: true; text: string; jobId?: string } | { ok: false; error: string }> {
  const res = await runDocAiJob("parse", fileBytes, filename, mimeType, undefined, userId);
  if (!res.ok) return res;
  return { ok: true, text: res.data, jobId: res.jobId };
}

export async function sarvamExtractDocument(
  fileBytes: Uint8Array,
  filename: string,
  mimeType: string,
  schemaJson: string,
  userId?: string,
): Promise<{ ok: true; extracted: string; jobId?: string } | { ok: false; error: string }> {
  const res = await runDocAiJob("extract", fileBytes, filename, mimeType, { schema: schemaJson }, userId);
  if (!res.ok) return res;
  return { ok: true, extracted: res.data, jobId: res.jobId };
}

export async function sarvamClassifyDocument(
  fileBytes: Uint8Array,
  filename: string,
  mimeType: string,
  categories: string[] = ["invoice", "receipt", "bill", "bank_statement", "contract", "id_proof", "other"],
  userId?: string,
): Promise<{ ok: true; classification: string; jobId?: string } | { ok: false; error: string }> {
  const res = await runDocAiJob("classify", fileBytes, filename, mimeType, { categories: JSON.stringify(categories) }, userId);
  if (!res.ok) return res;
  return { ok: true, classification: res.data, jobId: res.jobId };
}

export async function sarvamSplitDocument(
  fileBytes: Uint8Array,
  filename: string,
  mimeType: string,
  userId?: string,
): Promise<{ ok: true; split: string; jobId?: string } | { ok: false; error: string }> {
  const res = await runDocAiJob("split", fileBytes, filename, mimeType, undefined, userId);
  if (!res.ok) return res;
  return { ok: true, split: res.data, jobId: res.jobId };
}

/**
 * Direct multimodal bill/receipt extraction using verified `glm5.3-flash` vision
 * (`POST /v2/chat/completions` with OpenAI-compatible `image_url`).
 * Fast (~1–3s), synchronous, handles photos, screenshots, and handwritten bills.
 */
export async function sarvamVisionExtractBill(
  imageBase64: string,
  mimeType: string,
  userId?: string,
): Promise<{ ok: true; extracted: string; modelUsed: string } | { ok: false; error: string }> {
  const started = Date.now();
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
  const cleanMime = mimeType?.startsWith("image/") ? mimeType : "image/png";
  const dataUrl = `data:${cleanMime};base64,${imageBase64}`;
  const model = "glm5.3-flash";

  const prompt = `Extract financial bill/receipt details from this image. The receipt may be written in English, Hindi, Telugu, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, or Punjabi (or mixed scripts). Return ONLY valid JSON (no markdown, no explanation):
{
  "detected_language": "en | hi | te | ta | kn | ml | bn | mr | gu | pa",
  "merchant": "business or provider name",
  "bill_title": "short bill title",
  "invoice_number": "",
  "subtotal": null,
  "tax": null,
  "discount": null,
  "grand_total": null,
  "amount_due": null,
  "amount_paid": null,
  "total_amount": null,
  "currency": "INR",
  "invoice_date": "YYYY-MM-DD or null",
  "due_date": "YYYY-MM-DD or null",
  "payment_date": "YYYY-MM-DD or null",
  "payment_method": "",
  "payment_status": "paid | unpaid | unknown",
  "suggested_category": "Food | Groceries | Shopping | Utilities | Electricity | Water | Internet | Mobile | Rent | Transportation | Fuel | Healthcare | Education | Entertainment | Insurance | Subscriptions | Travel | Other",
  "description": "brief description",
  "line_items": [{"description": "item", "quantity": 1, "amount": 0}]
}
CRITICAL RULES:
- Convert ALL regional Indian numerals to standard ASCII numbers (e.g. ₹౭౦౦ -> 700, ५०० -> 500, ৫০০ -> 500, ௫௦௦ -> 500, ೫೦೦ -> 500, ૫૦૦ -> 500, ੫੦੦ -> 500).
- For grand_total / total_amount, use the FINAL payable amount (Grand Total / Total Amount / Net Payable / Amount Paid), NOT subtotal, NOT GST/tax alone, NOT discount, NOT previous balance.
- Never invent missing numbers or dates. Use null if unreadable or absent.`;

  try {
    const res = await fetchWithTimeout(
      `${SARVAM_BASE}/v2/chat/completions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 1800,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: prompt },
                { type: "image_url", image_url: { url: dataUrl } },
              ],
            },
          ],
        }),
      },
      35_000,
    );
    if (!res.ok) {
      const errTxt = (await res.text().catch(() => "")).slice(0, 200).replace(/\s+/g, " ");
      logInternalFailure("vision_bill", model, `HTTP ${res.status} ${errTxt}`);
      emitTelemetry({ userId, feature: "doc_extract", modelId: model, status: "error", durationMs: Date.now() - started });
      return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: string | null; reasoning_content?: string | null } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const rawContent = (json.choices?.[0]?.message?.content ?? "").trim();
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      logInternalFailure("vision_bill", model, "no JSON object in vision reply");
      emitTelemetry({ userId, feature: "doc_extract", modelId: model, status: "error", durationMs: Date.now() - started });
      return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
    }
    const pTok = json.usage?.prompt_tokens ?? 0;
    const cTok = json.usage?.completion_tokens ?? 0;
    emitTelemetry({
      userId,
      feature: "doc_extract",
      modelId: model,
      inputTokens: pTok,
      outputTokens: cTok,
      docPages: 1,
      estimatedCostMicros: estimateCostMicros(model, pTok, cTok),
      status: "ok",
      durationMs: Date.now() - started,
    });
    return { ok: true, extracted: jsonMatch[0], modelUsed: model };
  } catch (err) {
    logInternalFailure("vision_bill", model, err instanceof Error ? err.message : "network error");
    emitTelemetry({ userId, feature: "doc_extract", modelId: model, status: "error", durationMs: Date.now() - started });
    return { ok: false, error: PUBLIC_AI_MESSAGES.visionUnavailable };
  }
}

/** Content Studio — Dubbing job API (`POST /dubbing/jobs`). */
export async function sarvamCreateDubbingJob(
  fileBytes: Uint8Array,
  filename: string,
  mimeType: string,
  targetLanguageCode: string,
  userId?: string,
): Promise<{ ok: true; jobId: string } | { ok: false; error: string }> {
  const started = Date.now();
  const apiKey = sarvamKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.dubbingUnavailable };
  const form = new FormData();
  const blob = new Blob([fileBytes.slice().buffer], { type: mimeType || "video/mp4" });
  form.append("file", blob, filename || "media.mp4");
  form.append("target_language_code", targetLanguageCode || "hi-IN");

  try {
    const res = await fetchWithTimeout(
      `${SARVAM_BASE}/dubbing/jobs`,
      {
        method: "POST",
        headers: { "api-subscription-key": apiKey },
        body: form,
      },
      45_000,
    );
    if (!res.ok) {
      logInternalFailure("dubbing", "content-studio", `HTTP ${res.status}`);
      emitTelemetry({ userId, feature: "dubbing", modelId: "content-studio-dubbing", status: "error", durationMs: Date.now() - started });
      return { ok: false, error: PUBLIC_AI_MESSAGES.dubbingUnavailable };
    }
    const json = (await res.json()) as { job_id?: string; id?: string };
    const jobId = json.job_id || json.id || "";
    if (!jobId) return { ok: false, error: PUBLIC_AI_MESSAGES.dubbingUnavailable };
    emitTelemetry({ userId, feature: "dubbing", modelId: "content-studio-dubbing", status: "ok", durationMs: Date.now() - started });
    return { ok: true, jobId };
  } catch (err) {
    logInternalFailure("dubbing", "content-studio", err instanceof Error ? err.message : "network error");
    emitTelemetry({ userId, feature: "dubbing", modelId: "content-studio-dubbing", status: "error", durationMs: Date.now() - started });
    return { ok: false, error: PUBLIC_AI_MESSAGES.dubbingUnavailable };
  }
}

/**
 * Samvaad Voice Agents — Instant outbound call (`POST https://apps.sarvam.ai/api/outbounds`).
 * Requires separate `SARVAM_VOICE_AGENTS_API_KEY` (`X-API-Key` header) and explicit user confirmation.
 */
export async function sarvamStartVoiceAgentCall(
  input: { appId: string; phoneNumber: string; confirmed: boolean; variables?: Record<string, string> },
  userId?: string,
): Promise<{ ok: true; callId: string } | { ok: false; error: string }> {
  if (!input.confirmed) {
    return { ok: false, error: "Explicit confirmation is required before placing an external phone call." };
  }
  const apiKey = sarvamVoiceAgentsKey();
  if (!apiKey) return { ok: false, error: PUBLIC_AI_MESSAGES.voiceAgentUnavailable };
  const started = Date.now();
  try {
    const res = await fetchWithTimeout(
      `${SARVAM_VOICE_AGENTS_BASE}/outbounds`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": apiKey,
        },
        body: JSON.stringify({
          app_id: input.appId,
          phone_number: input.phoneNumber,
          variables: input.variables ?? {},
        }),
      },
      25_000,
    );
    if (!res.ok) {
      logInternalFailure("voice_agent", "samvaad", `HTTP ${res.status}`);
      emitTelemetry({ userId, feature: "voice_agent", modelId: "samvaad-voice-agent", status: "error", durationMs: Date.now() - started });
      return { ok: false, error: PUBLIC_AI_MESSAGES.voiceAgentUnavailable };
    }
    const json = (await res.json()) as { id?: string; call_id?: string };
    emitTelemetry({ userId, feature: "voice_agent", modelId: "samvaad-voice-agent", status: "ok", durationMs: Date.now() - started });
    return { ok: true, callId: json.call_id || json.id || "scheduled" };
  } catch (err) {
    logInternalFailure("voice_agent", "samvaad", err instanceof Error ? err.message : "network error");
    emitTelemetry({ userId, feature: "voice_agent", modelId: "samvaad-voice-agent", status: "error", durationMs: Date.now() - started });
    return { ok: false, error: PUBLIC_AI_MESSAGES.voiceAgentUnavailable };
  }
}
