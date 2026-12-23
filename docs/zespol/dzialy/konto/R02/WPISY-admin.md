# Wpisy do plików wspólnych: konto.admin v1

## CLAUDE.md, punkt „Admin panel and monitoring (S27)”, dopisać na końcu
Overview (`/admin`): three numbers (issues, paying subscriptions, optional settings X/9), a to-do list, subscriptions, traffic, server settings; pure code in `src/lib/admin/` (`issues.ts`, `billing-summary.ts`, `server-config.ts`: presence only, never a value). Failures older than `FAILED_ISSUE_DAYS` stay on `/admin/analyses` but stop counting as issues. The 30-day chart, parse times and queue counts are folded on `/admin/analyses`. Workers report life through `startHeartbeat()` (`src/lib/monitoring/heartbeat.ts`): one Redis key per worker, 60 s TTL, refreshed every 15 s from its own thread because demoparser2 blocks the main one.

## .env.example
- `R2_BUCKET_NAME` → `R2_BUCKET` (kod czyta `R2_BUCKET` w `src/lib/storage/r2.ts`; z obecną nazwą R2 po cichu się nie włącza).
- Brakuje: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `DISCORD_BOT_TOKEN`, `SENTRY_DSN`, `ANTHROPIC_API_KEY`, `APP_URL`.
