# LifeOS — Sarvam AI Ecosystem Integration

LifeOS routes **all** AI requests exclusively through the centralized backend gateway (`src/lib/lifeos/sarvam.server.ts`) and centralized config (`src/lib/lifeos/ai-config.server.ts`). No AI keys or provider internals are exposed to regular users.

## Verified Ecosystem Endpoints (`https://docs.sarvam.ai`)

| Capability | Endpoint | Default Model | Env Override | Status |
|---|---|---|---|---|
| Chat / Tool Calling / Streaming | `POST /v2/chat/completions` | `sarvam-105b-conversations` | `SARVAM_CHAT_MODEL` | Wired (awaiting `SARVAM_API_KEY`) |
| Complex Reasoning | `POST /v2/chat/completions` | `sarvam-105b` (`reasoning_effort: "low"`) | `SARVAM_REASONING_MODEL` | Wired (awaiting `SARVAM_API_KEY`) |
| Lightweight Tasks | `POST /v2/chat/completions` | `glm5.3-flash` | `SARVAM_CLASSIFY_MODEL` | Wired (awaiting `SARVAM_API_KEY`) |
| Long-Doc Reasoning | `POST /v2/chat/completions` | `deepseekv4.1-flash-1017` | `SARVAM_LONG_DOC_MODEL` | Wired (awaiting `SARVAM_API_KEY`) |
| **Prism Decisions API** | `POST /v2/systemone` | `sarvam-prism` (`noul`/`choice`/`score`) | `SARVAM_PRISM_MODEL` | Wired at `/api/ai/decide` (awaiting key) |
| **Saaras Speech-to-Text** | `POST /speech-to-text` | `saaras:v4` | `SARVAM_STT_MODEL` | Wired at `/api/ai/transcribe` (awaiting key) |
| **Dictate (Polished Input)** | `POST /v2/dictate` | `saaras:v4` (configurable) | `SARVAM_DICTATE_MODEL` | Wired at `/api/ai/dictate` (awaiting key) |
| **Bulbul Text-to-Speech** | `POST /text-to-speech` | `bulbul:v4-flash` | `SARVAM_TTS_MODEL` | Wired at `/api/ai/speak` & `/api/ai/content-studio` |
| **Mayura Translation** | `POST /translate` | `mayura:v1` (≤1,000 chars) | `SARVAM_TRANSLATE_CONVERSATIONAL_MODEL` | Wired at `/api/ai/translate` (`style: "conversational"`) |
| **Sarvam Translate** | `POST /translate` | `sarvam-translate:v1` (≤2,000 chars) | `SARVAM_TRANSLATE_FORMAL_MODEL` | Wired at `/api/ai/translate` (`style: "formal"`) |
| **Embeddings (Semantic Search)** | `POST /v2/embeddings` | `embeddinggemma-2` | `SARVAM_EMBEDDING_MODEL` | Wired at `/api/ai/embeddings` (awaiting key) |
| **Document AI (Vision)** | `POST /doc-ai/v1/job/{parse\|extract\|classify\|split}` | `sarvam-vision-v1` | `SARVAM_VISION_MODEL` | Wired at `/api/ai/document` & `/api/ai/vision` |
| **Voice Agents (Samvaad)** | `POST https://apps.sarvam.ai/api/outbounds` | `X-API-Key` | `SARVAM_VOICE_AGENTS_API_KEY` | Wired at `/api/ai/voice-agent` (explicit confirmation required) |
| **Content Studio (Dubbing API)** | `POST /dubbing/jobs` | API key | `SARVAM_API_KEY` | Wired at `/api/ai/content-studio` |
| **Cowork** | *Web workspace (`indus.sarvam.ai`)* | — | — | **No public embed API verified**; implemented LifeOS-native `ai_workflows` table + 105B tool-calling workflows instead |

## Telemetry & Developer Dashboard
- Every gateway request records zero-PII metrics (`feature`, `model_id`, tokens, audio seconds, characters, doc pages, estimated cost in micro-INR, status, latency) in `ai_telemetry` (`migrations/0009_sarvam_ecosystem.sql`).
- Accessible strictly inside `/admin` (server-side `is_admin` check).
