# LifeOS — Testing Guide

## Commands
```bash
npm run typecheck
node --experimental-strip-types --test src/lib/lifeos/logic.test.ts src/lib/lifeos/read-batches.test.ts src/lib/lifeos/finance.test.ts src/lib/lifeos/analytics-planning.test.ts
npm run test
npm run build
```

## Coverage Areas
- **Core Logic** (`logic.test.ts`): briefing composition, currency conversion/INR formatting, habit streaks, recurrence.
- **Batch Reader** (`read-batches.test.ts`): ordered concurrency and error propagation.
- **Financial Intelligence** (`finance.test.ts`): deterministic cash flow, refunds, savings rate, safe-to-spend, affordability checks, RFC-safe CSV export.
- **Analytics & Planning** (`analytics-planning.test.ts`): free-slot detection around synced Google/Outlook events, priority-based auto-planning, overdue task analytics, proactive insights.
- **AI Security & ICS Sync**: prompt-injection guard, sanitization, attachment validation, rate limiting, circuit breaker, `.ics` parse/export, SSRF guard.
- **End-to-End Browser Verification**: verified live flows across Home, Assistant, Calendar, My Day, Tasks (green completion + FLIP reorder + filters), Projects, Analytics, Money, Goals, Travel, Automations/Contacts, Memory, Documents, and Settings.
