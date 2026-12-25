# LifeOS — API Documentation

## HTTP Routes (`src/routes/api/`)
- `GET /api/health` — Service health probe (`{ status: "ok", service: "lifeos" }`).
- `GET|POST /api/auth/$` — Better Auth handler (sessions, sign-in, sign-up, OAuth).
- `POST /api/assistant/stream` — Authenticated SSE endpoint streaming low-cost routed Sarvam AI (`sarvam-105b-conversations` default, `sarvam-105b` low reasoning for complex queries, `deepseekv4.1-flash-1017` only for oversized inputs), tool execution statuses, and final persisted messages.
- `POST /api/ai/transcribe` — Authenticated multipart audio upload → Sarvam **Saaras v4** (`saaras:v4`) STT.
- `POST /api/ai/speak` — Authenticated JSON `{ text, languageCode, speaker }` → Sarvam **Bulbul v4 Flash** (`bulbul:v4-flash`) TTS.
- `POST /api/ai/translate` — Authenticated JSON `{ text, sourceLanguageCode, targetLanguageCode, style?: "conversational" | "formal" }` → `mayura:v1` (conversational/code-mixed) or `sarvam-translate:v1` (formal), with TTL caching.
- `POST /api/ai/vision` — Authenticated multipart PDF/image upload → Sarvam **Vision** (`sarvam-vision-v1`) Document AI parse job.
- `POST /api/ai/embeddings` — Authenticated JSON `{ action: "index" | "search", sourceType: "document" | "memory", sourceId?, text?, query?, topK? }` → `embeddinggemma-2` semantic indexing & retrieval.
- `POST /api/cron/automations` — Scheduled job trigger authenticated by `Authorization: Bearer <CRON_SECRET>`.

## Server Functions (`src/lib/lifeos/api.ts`)
Every server function runs behind `authMiddleware` and scopes queries by `context.userId`:
- Workspace: `loadWorkspace`, `updateProfile`, `setWidgets`, `setPlan`, `saveNotificationPrefs`
- Projects: `createProject`, `updateProject`, `deleteProject`
- Tasks: `createTask`, `updateTask`, `setTaskStatus`, `scheduleTask`, `duplicateTask`, `bulkCompleteTasks`, `deleteTask`, `updateTaskExtras`, subtasks CRUD
- Calendar: `createEvent`, `updateEvent`, `deleteEvent`, `saveCalendarConnection`, `deleteCalendarConnection`, `syncCalendarConnection`, `importIcsEvents`, `exportIcsCalendar`
- Memory: `createMemory`, `updateMemory`, `deleteMemory`, `setMemoryArchive`, `trashMemory`, `restoreMemory`, `summarizeMemory`
- Documents: `createDocument`, `getDocument`, `deleteDocument`, `summarizeDocument`, `saveDocumentOcrText`
- Money: `createTransaction`, `deleteTransaction`, `upsertBudget`, `createBill`, `markBillPaid`, `deleteBill`
- Goals & Habits: `createGoal`, `updateGoal`, `deleteGoal`, `draftRoadmap`, `saveRoadmap`, `toggleMilestone`, `createHabit`, `toggleHabit`, `deleteHabit`
- Travel: `createTrip`, `updateTrip`, `updateTripMeta`, `deleteTrip`, `createTripItem`, `toggleTripItem`, `createTripExpense`, `deleteTripExpense`
- Contacts & Email: `createContact`, `updateContact`, `updateContactExtras`, `deleteContact`, `draftEmailWithAi`, `updateEmailDraft`, `markEmailDraftOpened`, `markEmailDraftSent`, `deleteEmailDraft`
- Automations & Notifications: `createAutomation`, `toggleAutomation`, `deleteAutomation`, `runAutomations`, `markNotificationsRead`
- Household, Data & Admin: `createHousehold`, `joinHousehold`, `leaveHousehold`, `seedSample`, `clearSample`, `exportData`, `deleteAccount`, `createSupport`, `loadAdmin`, `updatePlanLimits`, `setSupportStatus`
