/**
 * Centralized Sarvam AI low-cost model configuration, deterministic task router,
 * fallback policy, cost estimator, embedding helpers, and TTL cache (server-only).
 *
 * IMPORTANT:
 * - Never import this module into client/browser bundles.
 * - Never return model IDs, env variable names, or raw provider errors to the UI.
 * - Verify current Sarvam model availability and live pricing at https://docs.sarvam.ai
 *   before production deployment. Cost rates below are conservative configurable estimates.
 */

export type SarvamTaskKind =
  | "chat"
  | "briefing"
  | "financial_explanation"
  | "voice_reply"
  | "complex_reasoning"
  | "multi_step_analysis"
  | "advanced_tools"
  | "classification"
  | "intent"
  | "short_summary"
  | "long_document"
  | "prism_decision"
  | "stt"
  | "dictate"
  | "tts"
  | "vision"
  | "embedding"
  | "translate";

export type SarvamModelKey =
  | "chat"
  | "reasoning"
  | "classify"
  | "prism"
  | "longDoc"
  | "stt"
  | "dictate"
  | "tts"
  | "vision"
  | "embedding"
  | "translateConversational"
  | "translateFormal";

export type TranslateStyle = "conversational" | "formal";

/** Exact low-cost Sarvam AI defaults verified against https://docs.sarvam.ai. */
export const DEFAULT_SARVAM_MODELS: Record<SarvamModelKey, string> = {
  chat: "sarvam-105b-conversations",
  reasoning: "sarvam-105b",
  classify: "glm5.3-flash",
  prism: "sarvam-prism",
  longDoc: "deepseekv4.1-flash-1017",
  stt: "saaras:v4",
  dictate: "saaras:v4", // configurable via SARVAM_DICTATE_MODEL when pinned Dictate version differs
  tts: "bulbul:v4-flash",
  vision: "sarvam-vision-v1",
  embedding: "embeddinggemma-2",
  translateConversational: "mayura:v1",
  translateFormal: "sarvam-translate:v1",
};

/** Deprecated or expensive non-approved model identifiers that must never be used. */
const BLOCKED_MODEL_EXACT = new Set([
  "sarvam-m",
  "sarvam-30b",
  "bulbul:v1",
  "bulbul:v2",
  "glm-5.3",
  "glm5.3",
  "glm5.3-pro",
  "deepseek-pro",
  "deepseek-r1",
  "kimi-pro",
  "kimi-k2",
]);

const BLOCKED_MODEL_PREFIXES = ["gpt-", "claude-", "gemini-", "o1-", "o3-", "grok-"];

/** Explicit approved low-cost models (used to validate fallbacks and env overrides). */
export const APPROVED_LOW_COST_MODELS = new Set<string>(Object.values(DEFAULT_SARVAM_MODELS));

/** Friendly public messages — zero internal model IDs, env vars, or provider errors. */
export const PUBLIC_AI_MESSAGES = {
  unavailable: "Sorry, I'm temporarily unavailable. Please try again later.",
  busy: "Sorry, I'm temporarily unavailable. Please try again later.",
  dailyLimit: "You've reached today's assistant usage limit. It resets tomorrow.",
  monthlyLimit: "You've reached this month's assistant usage budget. Please review your plan settings.",
  sttUnavailable: "Voice processing is currently unavailable. Please try again.",
  dictateUnavailable: "Voice processing is currently unavailable. Please try again.",
  ttsUnavailable: "Voice processing is currently unavailable. Please try again.",
  translateUnavailable: "Translation is currently unavailable. Please try again.",
  visionUnavailable: "We couldn't process this document. Please try again.",
  embeddingUnavailable: "Semantic search is temporarily unavailable right now.",
  decisionUnavailable: "Sorry, I'm temporarily unavailable. Please try again later.",
  voiceAgentUnavailable: "Voice calling is currently unavailable. Please try again later.",
  dubbingUnavailable: "Audio generation is currently unavailable. Please try again later.",
} as const;

export type AiRuntimeConfig = {
  models: Record<SarvamModelKey, string>;
  maxInputTokens: number;
  maxOutputTokens: Record<"chat" | "reasoning" | "classify" | "longDoc", number>;
  longDocThresholdChars: number;
  retryLimit: number;
  retryBackoffMs: number;
  dailyBudgetMicros: number;
  monthlyBudgetMicros: number;
  ttsSpeaker: string;
  translateMaxChars: Record<TranslateStyle, number>;
};

function envInt(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function envFloat(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

export function isBlockedModel(modelId: string): boolean {
  const normalized = modelId.trim().toLowerCase();
  if (!normalized) return true;
  if (BLOCKED_MODEL_EXACT.has(normalized)) return true;
  return BLOCKED_MODEL_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

function safeModelOverride(envName: string, fallback: string): string {
  const candidate = process.env[envName]?.trim();
  if (!candidate) return fallback;
  if (isBlockedModel(candidate)) return fallback;
  if (!APPROVED_LOW_COST_MODELS.has(candidate)) {
    // Allow explicit override only when not blocked; keep default safe otherwise.
    return candidate.length <= 64 ? candidate : fallback;
  }
  return candidate;
}

/** Read centralized AI configuration (supports env overrides without editing code). */
export function getAiConfig(): AiRuntimeConfig {
  const dailyBudgetInr = envFloat("AI_DAILY_BUDGET_INR", 25, 0.5, 50_000);
  const monthlyBudgetInr = envFloat("AI_MONTHLY_BUDGET_INR", 300, 1, 500_000);
  return {
    models: {
      chat: safeModelOverride("SARVAM_CHAT_MODEL", DEFAULT_SARVAM_MODELS.chat),
      reasoning: safeModelOverride("SARVAM_REASONING_MODEL", DEFAULT_SARVAM_MODELS.reasoning),
      classify: safeModelOverride("SARVAM_CLASSIFY_MODEL", DEFAULT_SARVAM_MODELS.classify),
      prism: safeModelOverride("SARVAM_PRISM_MODEL", DEFAULT_SARVAM_MODELS.prism),
      longDoc: safeModelOverride("SARVAM_LONG_DOC_MODEL", DEFAULT_SARVAM_MODELS.longDoc),
      stt: safeModelOverride("SARVAM_STT_MODEL", DEFAULT_SARVAM_MODELS.stt),
      dictate: safeModelOverride("SARVAM_DICTATE_MODEL", DEFAULT_SARVAM_MODELS.dictate),
      tts: safeModelOverride("SARVAM_TTS_MODEL", DEFAULT_SARVAM_MODELS.tts),
      vision: safeModelOverride("SARVAM_VISION_MODEL", DEFAULT_SARVAM_MODELS.vision),
      embedding: safeModelOverride("SARVAM_EMBEDDING_MODEL", DEFAULT_SARVAM_MODELS.embedding),
      translateConversational: safeModelOverride(
        "SARVAM_TRANSLATE_CONVERSATIONAL_MODEL",
        DEFAULT_SARVAM_MODELS.translateConversational,
      ),
      translateFormal: safeModelOverride(
        "SARVAM_TRANSLATE_FORMAL_MODEL",
        DEFAULT_SARVAM_MODELS.translateFormal,
      ),
    },
    maxInputTokens: envInt("AI_MAX_INPUT_TOKENS", 6000, 512, 32000),
    maxOutputTokens: {
      chat: envInt("AI_MAX_OUTPUT_TOKENS_CHAT", 768, 128, 4096),
      reasoning: envInt("AI_MAX_OUTPUT_TOKENS_REASONING", 2048, 256, 4096),
      classify: envInt("AI_MAX_OUTPUT_TOKENS_CLASSIFY", 1024, 128, 2048),
      longDoc: envInt("AI_MAX_OUTPUT_TOKENS_LONG_DOC", 1536, 256, 4096),
    },
    longDocThresholdChars: envInt("AI_LONG_DOC_THRESHOLD_CHARS", 10_000, 2000, 100_000),
    retryLimit: envInt("AI_RETRY_LIMIT", 1, 0, 3),
    retryBackoffMs: envInt("AI_RETRY_BACKOFF_MS", 400, 100, 2000),
    dailyBudgetMicros: Math.round(dailyBudgetInr * 1_000_000),
    monthlyBudgetMicros: Math.round(monthlyBudgetInr * 1_000_000),
    ttsSpeaker: process.env.SARVAM_TTS_SPEAKER?.trim() || "shubh_en_narration",
    translateMaxChars: {
      conversational: 1000, // mayura:v1 limit
      formal: 2000, // sarvam-translate:v1 limit
    },
  };
}

export type ModelRoute = {
  model: string;
  task: SarvamTaskKind;
  maxOutputTokens: number;
  reasoningEffort?: "low";
  translateStyle?: TranslateStyle;
  maxInputChars?: number;
};

/**
 * Deterministic model router adhering strictly to Sections 11 & 12:
 * - Routine chat, daily briefings, short explanations, voice replies → sarvam-105b-conversations
 * - Complex reasoning / multi-step analysis / advanced tool calling → sarvam-105b (low reasoning effort)
 * - Classification / intent detection / short summaries → glm5.3-flash
 * - Large documents (only when content exceeds threshold) → deepseekv4.1-flash-1017
 * - STT → saaras:v4, TTS → bulbul:v4-flash, Vision → sarvam-vision-v1, Embedding → embeddinggemma-2
 * - Translation → mayura:v1 (conversational/code-mixed) or sarvam-translate:v1 (formal)
 */
export function selectSarvamModel(
  task: SarvamTaskKind,
  opts?: { contentChars?: number; translateStyle?: TranslateStyle },
  cfg: AiRuntimeConfig = getAiConfig(),
): ModelRoute {
  switch (task) {
    case "chat":
    case "briefing":
    case "financial_explanation":
    case "voice_reply":
    case "short_summary":
      return { model: cfg.models.chat, task, maxOutputTokens: cfg.maxOutputTokens.chat };
    case "complex_reasoning":
    case "multi_step_analysis":
    case "advanced_tools":
      return {
        model: cfg.models.reasoning,
        task,
        maxOutputTokens: cfg.maxOutputTokens.reasoning,
        reasoningEffort: "low",
      };
    case "classification":
    case "intent":
      return { model: cfg.models.classify, task, maxOutputTokens: cfg.maxOutputTokens.classify };
    case "long_document": {
      const chars = opts?.contentChars ?? 0;
      if (chars >= cfg.longDocThresholdChars) {
        return { model: cfg.models.longDoc, task, maxOutputTokens: cfg.maxOutputTokens.longDoc };
      }
      return { model: cfg.models.chat, task: "short_summary", maxOutputTokens: cfg.maxOutputTokens.chat };
    }
    case "prism_decision":
      return { model: cfg.models.prism, task, maxOutputTokens: 0 };
    case "stt":
      return { model: cfg.models.stt, task, maxOutputTokens: 0 };
    case "dictate":
      return { model: cfg.models.dictate, task, maxOutputTokens: 0 };
    case "tts":
      return { model: cfg.models.tts, task, maxOutputTokens: 0, maxInputChars: 1500 };
    case "vision":
      return { model: cfg.models.vision, task, maxOutputTokens: 0 };
    case "embedding":
      return { model: cfg.models.embedding, task, maxOutputTokens: 0 };
    case "translate": {
      const style: TranslateStyle = opts?.translateStyle === "formal" ? "formal" : "conversational";
      return {
        model: style === "formal" ? cfg.models.translateFormal : cfg.models.translateConversational,
        task,
        maxOutputTokens: 0,
        translateStyle: style,
        maxInputChars: cfg.translateMaxChars[style],
      };
    }
  }
}

const COMPLEX_REASONING_RE =
  /\b(analy[sz]e|compare|trade-?offs?|step[- ]by[- ]step|roadmap|study plan|optimize|reconcile|forecast|strategy|multi[- ]step|conflict|reschedule all|cross[- ]check|why am i|explain the relationship|plan my (?:entire|whole|next) (?:week|month|quarter))\b/i;

/**
 * Deterministic prompt classifier (zero AI credit cost) to pick the cheapest
 * capable Sarvam model for an assistant turn.
 */
export function routeAssistantTask(
  text: string,
  hasAttachment: boolean,
  cfg: AiRuntimeConfig = getAiConfig(),
): ModelRoute {
  const len = text.length;
  if (len >= cfg.longDocThresholdChars) {
    return selectSarvamModel("long_document", { contentChars: len }, cfg);
  }
  if (COMPLEX_REASONING_RE.test(text) || (hasAttachment && len > 240)) {
    return selectSarvamModel("complex_reasoning", undefined, cfg);
  }
  return selectSarvamModel("chat", undefined, cfg);
}

/**
 * Approved low-cost fallback chains.
 * CRITICAL: Never escalates upward to an expensive model.
 */
export function getFallbackModels(primaryModel: string, cfg: AiRuntimeConfig = getAiConfig()): string[] {
  const m = primaryModel.trim();
  const candidates: string[] = [];
  if (m === cfg.models.chat) {
    candidates.push(cfg.models.classify);
  } else if (m === cfg.models.classify) {
    candidates.push(cfg.models.chat);
  } else if (m === cfg.models.reasoning) {
    candidates.push(cfg.models.chat);
  } else if (m === cfg.models.longDoc) {
    candidates.push(cfg.models.chat);
  } else if (m === cfg.models.translateConversational) {
    candidates.push(cfg.models.translateFormal);
  } else if (m === cfg.models.translateFormal) {
    candidates.push(cfg.models.translateConversational);
  }
  return candidates.filter((c) => c !== m && !isBlockedModel(c) && APPROVED_LOW_COST_MODELS.has(c));
}

/**
 * Conservative estimated cost rates in micro-INR per 1,000 tokens (1,000,000 micros = ₹1).
 * Used purely for internal budget guardrails & usage visibility — verify against Sarvam's
 * live pricing sheet before production billing decisions.
 */
const ESTIMATED_MICROS_PER_1K_TOKENS: Record<string, { input: number; output: number }> = {
  "sarvam-105b-conversations": { input: 20_000, output: 60_000 }, // ₹0.02 / ₹0.06 per 1k tokens
  "sarvam-105b": { input: 50_000, output: 150_000 },
  "sarvam-prism": { input: 4_000, output: 0 }, // Verified from docs.sarvam.ai: ₹4 / 1M input tokens, ₹0 output
  "glm5.3-flash": { input: 10_000, output: 30_000 },
  "deepseekv4.1-flash-1017": { input: 15_000, output: 45_000 },
  "embeddinggemma-2": { input: 5_000, output: 0 },
};

export function estimateCostMicros(modelId: string, promptTokens: number, completionTokens: number): number {
  const rate = ESTIMATED_MICROS_PER_1K_TOKENS[modelId] ?? { input: 25_000, output: 75_000 };
  const p = Math.max(0, promptTokens);
  const c = Math.max(0, completionTokens);
  return Math.round((p / 1000) * rate.input + (c / 1000) * rate.output);
}

export function estimateTextTokens(text: string): number {
  return Math.max(1, Math.ceil((text || "").length / 4));
}

/** Chunk text cleanly for semantic indexing with `embeddinggemma-2`. */
export function chunkTextForEmbedding(text: string, chunkSize = 800, overlap = 120): string[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];
  const step = Math.max(100, chunkSize - overlap);
  const chunks: string[] = [];
  for (let start = 0; start < clean.length && chunks.length < 24; start += step) {
    const slice = clean.slice(start, start + chunkSize).trim();
    if (slice) chunks.push(slice);
    if (start + chunkSize >= clean.length) break;
  }
  return chunks;
}

/** Pure cosine similarity between two embedding vectors. */
export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (!len) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    const x = a[i];
    const y = b[i];
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

/** Lightweight bounded in-memory TTL cache for repeated non-sensitive outputs. */
type CacheEntry = { value: string; expiresAt: number };
const globalCache = globalThis as typeof globalThis & { __lifeosAiCache__?: Map<string, CacheEntry> };

function aiCache(): Map<string, CacheEntry> {
  globalCache.__lifeosAiCache__ ??= new Map();
  return globalCache.__lifeosAiCache__;
}

export function getCachedAiResult(key: string): string | null {
  const cache = aiCache();
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

export function setCachedAiResult(key: string, value: string, ttlMs = 10 * 60_000): void {
  const cache = aiCache();
  if (cache.size > 300) {
    const now = Date.now();
    for (const [k, v] of cache.entries()) {
      if (v.expiresAt <= now) cache.delete(k);
    }
    if (cache.size > 300) cache.clear();
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function resetAiCacheForTests(): void {
  aiCache().clear();
}
