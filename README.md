# LifeOS - Save More Money..

Your life. One intelligent system — powered exclusively by **Sarvam AI**.

LifeOS is a personal operating system for your day, tasks, projects, calendar, memory, documents, money, goals, habits, travel plans, contacts, email drafts, automations, and personal analytics.

## Key Modules
- **Home, My Day & Calendar**: Briefing, free-slot detection, auto-planning, drag/tap scheduling, Google Calendar & Outlook `.ics` sync/import/export.
- **Tasks & Projects**: List/Board/Calendar views, green completion animations, smooth FLIP glide-to-bottom, rich filters/sorting, project grouping.
- **Memory & Documents**: Folders, tags, archive/trash recovery, PDF/image preview, Sarvam Vision OCR, AI summaries.
- **Money & Financial Intelligence**: Deterministic cash flow, savings rate, safe-to-spend, purchase affordability checker, unusual expense detection, budgets, bills, CSV export.
- **Goals, Habits, Travel & Analytics**: Roadmaps, streaks, trip planning, proactive insights, time allocation.
- **Sarvam AI Assistant, Contacts & Email Drafts**: Live SSE streaming (`sarvam-105b`), multi-turn tool calling, Saaras STT, Bulbul TTS, Translate, Contact Book auto-resolution, Gmail/Outlook/Mail compose links with honest draft status tracking (`drafted` → `opened` → `user_confirmed_sent`).

## Local Setup
```bash
npm install
cp .env.example .env   # set SARVAM_API_KEY (and optional DATABASE_URL)
npm run dev
```

Open `http://localhost:8080`. Without `DATABASE_URL`, LifeOS uses an embedded in-memory PGLite database locally.

## Documentation
- [FEATURE_AUDIT.md](FEATURE_AUDIT.md)
- [PROJECT_STATUS.md](PROJECT_STATUS.md)
- [ARCHITECTURE.md](ARCHITECTURE.md)
- [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md)
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md)
- [SARVAM_INTEGRATION.md](SARVAM_INTEGRATION.md)
- [SECURITY.md](SECURITY.md)
- [DEPLOYMENT.md](DEPLOYMENT.md)
- [TESTING.md](TESTING.md)
- [ANDROID_MIGRATION_GUIDE.md](ANDROID_MIGRATION_GUIDE.md)
- [CHANGELOG.md](CHANGELOG.md)
