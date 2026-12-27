# CLAUDE.md

Roommates apartment-management app (final-year project). Hebrew RTL UI. Three roles: tenant, landlord and seeker (no apartment, search only). Apartment search (`/search`, table `listings`) is also a feature inside tenant and landlord accounts.

The clickable prototype (`index.html` in the root, demo data, Neon Auth login) is separate from the app and is where features were first tried out; all of them now exist in the app.

## Commands
Two folders, each with its own `package.json`:
- `frontend/`: `npm run dev` (Vite :5173, needs `VITE_API_URL`), `npm test` (unit), `npm run build` (`tsc --noEmit` + Vite)
- `backend/`: `npm run dev` (Express :3000), `npm run build` (tsc), `npm test` (Vitest + supertest against the Neon `e2e` branch; needs that branch's env), `npm run migrate` / `migrate:dev`
- Backend env: `DATABASE_URL` (role `app_rw`, pooled), `DATABASE_URL_UNPOOLED`, `MIGRATION_DATABASE_URL` (owner), `JWT_SECRET`, `FRONTEND_ORIGIN`, optional `ANTHROPIC_API_KEY`, `PAYMENTS_MODE`, `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`, `METRICS_TOKEN`, `RESEND_API_KEY` / `MAIL_FROM`. This machine's network blocks port 5432 → set `PG_OVER_WEBSOCKET=1` locally (Neon WebSocket driver). Never commit env files.
- Infra: Neon project `roomates` (`weathered-term-34140764`) with branches `production`, `dev`, `e2e`. Railway project with environments `production` (← `main`) and `dev` (← `dev`), services `frontend` and `backend` (root dirs `/frontend`, `/backend`, build/start/health settings and the backend pre-deploy `npm run migrate` are set on the services themselves (Railway API `serviceInstanceUpdate`), not in files).

## Feature workflow (must follow, in this order)
Branches: `main` = stable, `dev` = development. Remote: GitHub `shovalcohen4-wq/roommates-app`.
1. **New branch:** every new feature starts on its own branch off `dev` (`feature/<short-name>`). Never build a feature directly on `dev` or `main`.
2. **Tests + E2E regression:** after the feature is built, run `npm test` and `npm run build`, then end-to-end regression tests of the main flows (sign-up/role, apartment create/join, expenses + settlement, tasks, issues, chat, landlord screens), not only the new feature. Add tests for the new feature. All must pass.
3. **Security review:** run the built-in `/security-review` skill on the branch and fix what it finds (pay special attention to RLS and the landlord/tenant data isolation).
4. **Pull request:** only after steps 1–3 pass, push the branch and open a GitHub PR into `dev`. The PR description lists the test results and the security-review outcome. `dev` → `main` is a separate PR when releasing. GitHub Actions (`.github/workflows/tests.yml`) runs both test suites, both builds and all migrations against a temporary Postgres on every PR; merge only when green. It uses no secrets and has no browser tests, so step 2 is still needed.

## Architecture
- Frontend (`frontend/src`): React 18 + TS + Vite + Tailwind. No state library — two contexts:
  - `src/auth/AuthProvider.tsx` — session + `profiles` row (`useAuth`)
  - `src/apartment/ApartmentProvider.tsx` — current apartment, members, landlord, `nameOf()` (`useApartment`)
- Routing in `src/App.tsx`: same paths for tenant and landlord (seekers have their own small route set); components switch on `profile.role`. Landlord-only: `/rent`. Tenant-only: `/expenses`, `/tasks`, `/calendar`, `/premium`.
- Backend (`backend/src`, Express 5): business logic still lives in SQL (`backend/migrations/`): triggers + `security definer` functions. The frontend client `frontend/src/lib/api.ts` (`db.from(...).select().eq()`, `db.rpc()`) posts to a generic `/api/db/query` endpoint (`backend/src/data.ts`) limited to known tables, plus RPCs `create_apartment`, `join_apartment`, `close_period`, `close_deal`, `leave_apartment`, `former_debts`, `create_calendar_link`.
- **How RLS works without Supabase:** `withUser()` in `backend/src/db.ts` runs every request in a transaction with `set local role authenticated` and `app.user_id`; `auth.uid()` (migration 000) reads that setting, so all policies apply. The login role `app_rw` is not a table owner. Never query user data through `sys()`/`pool` directly.
- Auth: own `auth.users` table, bcrypt + JWT (`backend/src/auth.ts`); a trigger creates `profiles`.
- Live updates: triggers `pg_notify('changes', {t, a, c})` → `backend/src/live.ts` SSE (`/api/live`), which sends internal tables only to members → `frontend/src/lib/live.ts` `subscribe(table, apartmentId, reload)`.
- Scheduled jobs (monthly close, task reminders): `node-cron` in `backend/src/index.ts` (Asia/Jerusalem).
- Virtual tour: table `tour_rooms` (JPEG only, re-encoded in the browser by `frontend/src/lib/tour.ts`), routes in `backend/src/tours.ts`. Map, doorways and room order: `frontend/src/lib/tourMap.ts` (derived from upload order, not stored); sample tours: `demoTour.ts`. Listing agent: rule-based, `frontend/src/lib/listingAgent.ts`, answers only from the listing; other questions go to `listing_questions` (migration 007), where the asker stays anonymous to the publisher (`asker_id` is not selectable, so always name columns). Closing a deal: RPC `close_deal`; a closed listing is visible only to its publisher. Search preferences live in `search_preferences`, not `profiles`, because roommates and the landlord can read profiles.
- Members change (migration 008): `leave_apartment` and `join_apartment` close the open period first (kinds `leave` / `join`), so the split always covers exactly the people who lived there. Membership is never deleted directly. Leavers go to `former_members`, the invite code rotates, and they keep access only to their own `settlements` (`former_debts`).
- Premium: per apartment, `apartments.premium_until` / `is_premium()`, enforced in SQL and in `receipts.ts`; the UI check (`lib/premium.ts`) is only cosmetic. Payments: `backend/src/payments.ts`; `PAYMENTS_MODE=demo` moves no money, unset = off. `record_premium` and `record_settlement_payment` are for the server only; a real provider must call them from a signed webhook.
- Receipt scan: `backend/src/receipts.ts` returns a proposal only. Calendar: `calendar_events` + public ICS feed `/api/calendar/<token>.ics` (`calendar.ts`; only the token hash is stored, removed when the member leaves). Reminders: `send_premium_reminders()`, daily 09:00.
- Seeker role (migration 009): a profile without an apartment; routes in `App.tsx`, cannot publish listings, `/join` switches the role to tenant. Match alerts: trigger on `listings` insert → `listing_match()`, which mirrors `passesHard` + `matchScore` in `frontend/src/lib/match.ts` (keep in sync; the same case is tested on both sides), threshold 70.
- Listing boost: `listings.is_premium`, set only by `record_listing_boost` (server only, `/api/payments/boost`). Boosted listings sort first and are always labelled as paid; they still have to pass the seeker's must-haves.
- Listing AI: `backend/src/listingAi.ts` (`/api/agent/listing/question`, `/preferences`). Only published fields go to the model, never contact details. No key → 503 and the rule-based agent alone.
- Web Push: `backend/src/push.ts`, called from `live.ts` for every notification; `claim_push()` makes each one go out once. Off without `VAPID_*` keys. Endpoints are limited to browser push hosts (SSRF). Client: `frontend/public/sw.js`, `lib/push.ts`; unsubscribed on sign-out.
- Password reset (migration 010): `/api/auth/forgot` + `/reset`, mail through `backend/src/mail.ts` (Resend over HTTP; off without `RESEND_API_KEY` + `MAIL_FROM`). Same answer whether or not the account exists; only the token hash is stored; `sessions_from` revokes older JWTs (`auth.session_ok()`, checked in `userFromToken()` on every request).
- Editing listings: publisher only and only while open, enforced by RLS plus column-level `grant update`. An update that matches no row returns an empty list, so the client must check it. A new editable column needs a grant in a new migration.
- Mediator: `backend/src/mediator.ts` (`/api/agent/mediate`, tenants only, screen `/mediator`). Numbers, verdict and proposed task changes come from pure functions (`judgeTasks`, `judgeExpenses`, weighted by days in the apartment); the model only words the compromise, and without a key the rule-based text is used. A task counts for `assigned_to`. The client applies changes only on a click and then posts what changed to the internal chat. Texts about violence are never mediated.
- Metrics: `/api/metrics` (`app_metrics()`, totals only) with `METRICS_TOKEN`; screen `/stats`.
- Guests and quiet mode (migration 011): `guest_visits`, `quiet_times`, tenants only; `host_id` / `user_id` are set by the DB, own rows can be added and deleted but not edited. Triggers notify the other roommates (`guests`, `quiet`). A guest during someone's quiet time is a warning, not a block; `visit_range()` in SQL and `visitRange()` in `frontend/src/lib/house.ts` must match. The banner for active quiet time is in `Layout.tsx`, and its height feeds the `--quiet` variable used by the chat screen.
- Apartment meter: computed client-side from done tasks (`frontend/src/lib/meter.ts`). Accessibility menu: `src/components/A11yMenu.tsx` toggles `a11y-*` classes on `<html>`; styles in `index.css`.
- AI agent: `backend/src/agent.ts` (`/api/agent`). Returns an expense *proposal*; the client shows `ExpenseForm` in confirm mode and only then inserts. Without `ANTHROPIC_API_KEY` it returns 503 and `frontend/src/lib/expenseIntent.ts` is the local fallback.

## Rules that must hold
- **Data isolation (spec §2):** landlord must never read `expenses`, `billing_periods`, `settlements`, `tasks`, or `messages` with `channel='internal'`. Internal tables use `is_member()`; shared tables use `can_view_apartment()`. Any new table needs RLS (in a new migration) and must be added to `TABLES` in `backend/src/data.ts` only if the client may query it.
- Files: table `files` (bytea, ≤5MB, images/PDF), path `{apartment_id}/{kind}/{uuid}.ext`; `kind=expenses` is tenants-only (RLS). Use `uploadFile` / `openFile` from `frontend/src/lib/api.ts`.
- Settlement algorithm exists twice and must stay in sync: `src/lib/settlement.ts` (snapshot, tested) and `close_period()` in SQL (actual close). Amounts in agorot in TS.
- Expenses always attach to the open period via trigger; closed periods are immutable.
- Notifications go through SQL `notify()`, which respects `profiles.notification_prefs`.

## Conventions
- All UI text in Hebrew; layout is RTL (`dir="rtl"` on `<html>`). Use Tailwind component classes from `src/index.css` (`card`, `btn-primary`, `btn-ghost`, `input`, `label`, `chip`, `h1`, `h2`).
- Modals via `src/components/Modal.tsx`. Formatting helpers in `src/lib/format.ts` (`ils`, `date`, `monthKey`, `ISSUE_STATUS`).
- Schema changes: add a new numbered file under `backend/migrations/` (applied in order by `migrate.ts`, tracked in `schema_migrations`); don't edit applied ones.
