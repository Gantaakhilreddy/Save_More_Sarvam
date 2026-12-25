# LifeOS — Deployment Guide

## Prerequisites
- Node.js 22+
- Hosted PostgreSQL database (e.g. Neon, Supabase, or Railway)
- Sarvam AI API subscription key (`SARVAM_API_KEY`)

## Environment Variables
Copy `.env.example` and configure these in your hosting dashboard:
- **Required**: `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `SARVAM_API_KEY`
- **Optional**: `SARVAM_CHAT_MODEL`, `SARVAM_STT_MODEL`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_SPEAKER`, `CRON_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `SMTP_*`

## Build & Start
```bash
npm install
npm run typecheck
npm run test
npm run build
npm run db:migrate   # applies migrations/*.sql to DATABASE_URL
```

## Scheduled Automations
Configure your host scheduler (Vercel Cron, GitHub Actions, etc.) to call:
```http
POST https://your-domain.com/api/cron/automations
Authorization: Bearer <CRON_SECRET>
```

## Backups & Recovery
- Use managed PostgreSQL automated daily snapshots / PITR.
- Users can export their full JSON workspace and CSV transaction ledger anytime from **Settings** and **Money**.
