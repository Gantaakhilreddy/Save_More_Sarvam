# LifeOS — Sarvam AI Integration & Low-Cost Model Routing

LifeOS uses **Sarvam AI exclusively** as its AI provider. Gemini and all other alternative LLM providers have been removed from application code. All model IDs, token caps, retry limits, fallback chains, and estimated cost budgets are centralized in `src/lib/lifeos/ai-config.server.ts`.

## Exact Low-Cost Model Configuration

| Capability | Default Model ID | Endpoint | Env Override |
|---|---|---|---|
| Personal AI chat, daily briefings, financial explanations, voice replies | `sarvam-105b-conversations` | `POST /v2/chat/completions` | `SARVAM_CHAT_MODEL` |
| Complex reasoning, multi-step analysis, advanced tool calling | `sarvam-105b` (`reasoning_effort: "low"`) | `POST /v2/chat/completions` | `SARVAM_REASONING_MODEL` |
| Lightweight classification, intent detection, short summaries | `glm5.3-flash` | `POST /v2/chat/completions` | `SARVAM_CLASSIFY_MODEL` |
| Long-document reasoning (only when length ≥ `AI_LONG_DOC_THRESHOLD_CHARS`) | `deepseekv4.1-flash-1017` | `POST /v2/chat/completions` | `SARVAM_LONG_DOC_MODEL` |
| Speech-to-text (STT) | `saaras:v4` | `POST /speech-to-text` | `SARVAM_STT_MODEL` |
| Text-to-speech (TTS) | `bulbul:v4-flash` | `POST /text-to-speech` | `SARVAM_TTS_MODEL` |
| Document parsing & extraction (Vision) | `sarvam-vision-v1` | `POST /doc-ai/v1/job/parse` | `SARVAM_VISION_MODEL` |
| Document embeddings / semantic search | `embeddinggemma-2` | `POST /v2/embeddings` | `SARVAM_EMBEDDING_MODEL` |
| Conversational & code-mixed translation (≤1,000 chars) | `mayura:v1` | `POST /translate` | `SARVAM_TRANSLATE_CONVERSATIONAL_MODEL` |
| Formal translation (≤2,000 chars) | `sarvam-translate:v1` | `POST /translate` | `SARVAM_TRANSLATE_FORMAL_MODEL` |

Authentication header: `api-subscription-key: <SARVAM_API_KEY>` (server-only, never exposed to browsers).

## Cost Controls & Fallback Policy
- **Deterministic routing**: `routeAssistantTask()` and `selectSarvamModel()` pick the lowest-cost capable model with zero extra AI calls.
- **Zero AI credits for math**: cash flow, affordability, budgets, dates, and scheduling run strictly in pure backend TypeScript (`finance.ts`, `planning.ts`, `logic.ts`).
- **Deprecated / expensive model blocklist**: `sarvam-m`, `sarvam-30b`, `glm-5.3`, `deepseek-pro`, `kimi-pro`, and non-Sarvam model prefixes are blocked.
- **Low-cost fallback only**: transient errors retry up to `AI_RETRY_LIMIT`, then try only an explicitly approved low-cost compatible fallback (never escalating upward to an expensive model).
- **Cost & usage tracking**: daily and monthly estimated costs (`estimated_cost_micros`) are persisted in `ai_usage` and `ai_audit_logs` (migration `0006_ai_cost_embeddings.sql`). Verify live Sarvam pricing and model availability before production billing calibration.
- **TTL caching**: identical repeated daily briefing rewrites and translation calls hit a bounded in-memory cache.
- **Semantic retrieval**: `/api/ai/embeddings` indexes document/memory chunks with `embeddinggemma-2` so chat retrieves only top matching chunks instead of resending full documents.
- **UI privacy**: no model IDs, env variable names (`SARVAM_API_KEY`), or raw provider errors are returned to or rendered in the UI.
