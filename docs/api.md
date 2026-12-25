# LifeOS API reference

## HTTP endpoints

| Method | Path | Response |
| --- | --- | --- |
| GET | /api/health | JSON object with status and service |
| POST | /api/assistant/stream | Streaming assistant response |

## Server functions

The application uses TanStack Start server functions for workspace operations.
Import these functions from `src/lib/lifeos/api.ts` and call them through the
generated client. Their TypeScript definitions are the current input and
response contracts. These are framework RPC calls, not stable REST paths.

| Function | Method |
| --- | --- |
| `listPlans` | GET |
| `loadWorkspace` | GET |
| `saveOnboarding` | POST |
| `updateProfile` | POST |
| `setWidgets` | POST |
| `setPlan` | POST |
| `createTask` | POST |
| `updateTask` | POST |
| `setTaskStatus` | POST |
| `scheduleTask` | POST |
| `deleteTask` | POST |
| `createSubtask` | POST |
| `toggleSubtask` | POST |
| `deleteSubtask` | POST |
| `createEvent` | POST |
| `updateEvent` | POST |
| `deleteEvent` | POST |
| `createReminder` | POST |
| `toggleReminder` | POST |
| `deleteReminder` | POST |
| `createMemory` | POST |
| `updateMemory` | POST |
| `deleteMemory` | POST |
| `createDocument` | POST |
| `getDocument` | POST |
| `deleteDocument` | POST |
| `createTransaction` | POST |
| `deleteTransaction` | POST |
| `upsertBudget` | POST |
| `createBill` | POST |
| `markBillPaid` | POST |
| `deleteBill` | POST |
| `createGoal` | POST |
| `updateGoal` | POST |
| `deleteGoal` | POST |
| `toggleMilestone` | POST |
| `deleteMilestone` | POST |
| `createHabit` | POST |
| `toggleHabit` | POST |
| `deleteHabit` | POST |
| `createTrip` | POST |
| `updateTrip` | POST |
| `deleteTrip` | POST |
| `createTripItem` | POST |
| `toggleTripItem` | POST |
| `deleteTripItem` | POST |
| `createAutomation` | POST |
| `toggleAutomation` | POST |
| `deleteAutomation` | POST |
| `runAutomations` | POST |
| `markNotificationsRead` | POST |
| `listMessages` | POST |
| `deleteConversation` | POST |
| `sendMessage` | POST |
| `applyProposal` | POST |
| `confirmDelete` | POST |
| `undoCreated` | POST |
| `rewriteBriefing` | POST |
| `summarizeDocument` | POST |
| `summarizeMemory` | POST |
| `draftRoadmap` | POST |
| `saveRoadmap` | POST |
| `seedSample` | POST |
| `clearSample` | POST |
| `exportData` | GET |
| `deleteAccount` | POST |
| `createHousehold` | POST |
| `joinHousehold` | POST |
| `leaveHousehold` | POST |
| `createSupport` | POST |
| `loadAdmin` | GET |
| `updatePlanLimits` | POST |
| `setSupportStatus` | POST |
| `saveCalendarConnection` | POST |
| `deleteCalendarConnection` | POST |
| `syncCalendarConnection` | POST |
| `importIcsEvents` | POST |
| `exportIcsCalendar` | GET |
| `draftEmailWithAi` | POST |
| `updateEmailDraft` | POST |
| `markEmailDraftSent` | POST |
| `deleteEmailDraft` | POST |
| `createContact` | POST |
| `updateContact` | POST |
| `deleteContact` | POST |

The catalog covers exported functions in the workspace API module.
A versioned public REST contract and generated request schemas remain future work.
