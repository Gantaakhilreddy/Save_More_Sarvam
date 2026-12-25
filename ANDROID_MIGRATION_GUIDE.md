# LifeOS — Android Migration Guide (Kotlin + Jetpack Compose)

LifeOS keeps business logic, AI orchestration, financial math, authorization, and persistence on the server so a native Android app can share the exact same backend.

## Recommended Android Stack
- **Language / UI**: Kotlin + Jetpack Compose + Material 3
- **Networking**: Ktor Client or Retrofit + Kotlinx Serialization
- **Auth**: Better Auth cookie/bearer session tokens stored in `EncryptedSharedPreferences` / Android Keystore
- **Streaming AI**: OkHttp SSE / Ktor SSE against `POST /api/assistant/stream`
- **Voice**: `MediaRecorder` / `AudioRecord` → `POST /api/ai/transcribe` (Sarvam Saaras v4) and `MediaPlayer` / `ExoPlayer` for audio returned by `POST /api/ai/speak` (Sarvam Bulbul)
- **Offline Cache**: Room DB mirroring tasks, events, notes, and drafts with WorkManager background sync

## Backend Reuse Checklist
- Reuse `/api/health`, `/api/auth/$`, `/api/assistant/stream`, `/api/ai/transcribe`, `/api/ai/speak`, `/api/ai/translate`, `/api/ai/vision`, and expose REST wrappers around `src/lib/lifeos/data.server.ts`, `finance.ts`, `analytics.ts`, and `planning.ts` under `/api/v1/*` when starting Android development.
- Never embed `SARVAM_API_KEY` or database credentials inside the APK.
