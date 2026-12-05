# Contract: `P2` — Smart Reminder & Recurring (Tab 2 & iOS Web Push)

- **Status:** `APPROVED` *(approved by `boss` on 2026-12-06, including `web-push` + `@types/web-push`)*
- **Roadmap Alignment:** `docs/ROADMAP.md` — Phase 2 (Smart Reminder & Recurring)
- **Branch:** `feat/phase-2-recurring` (branched from `main` @ `ea257ef`)
- **Owner (Orchestrator):** Main
- **Assigned Roles:** *(per `.agents/MODEL_ROUTING.md` Full-Stack Feature Matrix)*
  - [ ] `architect` *(schema already specified in `docs/ARCHITECTURE.md`; additive `last_reminded_date` column only)*
  - [x] `dev-backend`
  - [x] `dev-frontend`
  - [x] `ops-release`
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor` *(Mandatory — Cron auth, Web Push VAPID/SSRF endpoint validation, multi-user isolation)*
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Deliver Tab 2 (`Bills / เตือนบิล`) for managing monthly and yearly recurring bills (`AUTO_CHARGE` vs `MANUAL_PAY`) with non-retroactive price updates, daily idempotent Vercel Cron execution (`/api/cron/recurring`), 1-tap `[Mark as Paid]`, Tab 1 upcoming manual-bill reminders, and iOS Standalone PWA Web Push notifications.

### In Scope
1. **Schema & Additive Migration (`dev-backend` — `src/db/finance-schema.ts`, `drizzle/`):**
   - Keep existing `recurring_rules`, `transactions.recurring_rule_id`, and `push_subscriptions` tables/constraints intact.
   - Add nullable `last_reminded_date DATE` (`lastRemindedDate`) on `recurring_rules` with Drizzle migration (`npm run db:generate` + `npx drizzle-kit check`) so daily `MANUAL_PAY` push reminders never fire twice for the same rule on the same Bangkok calendar day if Cron retries.
2. **Pure Recurring Scheduling Domain (`dev-backend` — `src/domain/recurring.ts`, `src/domain/ledger-types.ts`, `src/domain/__tests__/recurring.test.ts`):**
   - `computeInitialNextRunDate`: compute the next `YYYY-MM-DD` run date from `frequency` (`MONTHLY` | `YEARLY`), `billingDay` (`1..31`), optional `billingMonth` (`1..12`), and Bangkok reference date (`clampDayOfMonth` for short/leap months).
   - `advanceRecurringRunDate`: compute the subsequent run date strictly from `billingDay` / `billingMonth` (not from a previously clamped day, so day `31` recovers to `31` after Feb/Apr).
   - `classifyManualBillStatus` & `shouldSendManualReminder`: classify active `MANUAL_PAY` bills (`OVERDUE`, `DUE_TODAY`, `UPCOMING`, `SCHEDULED`) and trigger Web Push reminders deterministically at `3` days before, `1` day before, and on due day (`0` days).
   - `summarizeUpcomingManualBills`: compute due-soon / overdue manual bill items for Tab 1 `MiniSummaryWidget` and Tab 2 summary.
   - 100% Vitest unit test coverage including Feb 28/29 leap years, 30/31-day month clamping, year rollovers, and boundary dates.
3. **Validation, Services & APIs (`dev-backend` — `src/lib/validation/finance.ts`, `src/domain/rate-limit.ts`, `src/services/recurring.ts`, `src/services/push.ts`, `src/services/transactions.ts`, `src/app/api/**`):**
   - **Zod Validation (`src/lib/validation/finance.ts`):**
     - `createRecurringRuleSchema` / `updateRecurringRuleSchema` / `markRecurringPaidSchema` (`amountSatang` integer `1..MAX_SAFE_SATANG`, `billingDay` `1..31`, `billingMonth` required `1..12` when `YEARLY` and `null` when `MONTHLY`, `frequency`, `actionType`, active wallet/EXPENSE category checks).
     - `pushSubscriptionSchema`: validate `endpoint` as an `https:` URL (reject non-HTTPS, localhost, loopback, private IP literals, and userinfo URLs to prevent SSRF), plus bounded non-empty `keys.p256dh` and `keys.auth`.
   - **Recurring Rules Service & Routes (`/api/recurring`, `/api/recurring/[id]`, `/api/recurring/[id]/mark-paid`):**
     - Live `authenticateApiRequest` (`disableCookieCache: true`), `enforceSameOrigin` on mutations, DB rate limiting (`FINANCE_MUTATION_USER_1M` / `FINANCE_OVERVIEW_USER_1M`), and strict `userId` scoping.
     - **Non-Retroactive Price Update:** `PATCH /api/recurring/[id]` updates only `recurring_rules` (and recomputes `next_run_date` only when schedule fields change or explicit override is validated), never altering historical `transactions`.
     - **Atomic `[Mark as Paid]`:** Single-statement PostgreSQL CTE (`WITH claimed AS (UPDATE recurring_rules SET next_run_date = $advanced, updated_at = NOW() WHERE id = $id AND user_id = $userId AND is_active = true AND next_run_date = $expectedNextRunDate RETURNING ...) INSERT INTO transactions (...) SELECT ... FROM claimed`) compatible with `drizzle-orm/neon-http` (zero interactive `db.transaction()`), returning `409 Conflict` if already claimed.
   - **Web Push Service & Routes (`src/services/push.ts`, `/api/push/subscribe`):**
     - `POST /api/push/subscribe` (upsert subscription scoped to `session.userId`, enforce `PUSH_SUBSCRIPTION_USER_1M` rate limit) and `DELETE /api/push/subscribe` (scoped to `userId` + `endpoint`).
     - `POST /api/push/test` (rate-limited test notification to current user's active subscriptions so `boss` can verify iPhone delivery).
     - Automatic cleanup of expired `404` / `410` push subscriptions from `push_subscriptions`.
     - Graceful handling when `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` are unconfigured (never crash app or leak keys).
   - **Daily Cron Endpoint (`/api/cron/recurring`):**
     - Constant-time `Bearer ${CRON_SECRET}` verification (`401` + `Cache-Control: no-store, private`).
     - Process due `AUTO_CHARGE` rules (`next_run_date <= todayBangkokIso`) on active wallets via single-statement atomic CTE (`UPDATE recurring_rules` advancing `next_run_date` + `INSERT INTO transactions` with `source = 'RECURRING'`, `recurringRuleId`). Catch up safely one occurrence per daily run or loop boundedly while keeping idempotency.
     - Process `MANUAL_PAY` rules due today or in `1` / `3` days via atomic `last_reminded_date` claim and deliver Web Push notifications via `web-push` with concise, privacy-safe notification payloads (no account numbers/PII).
   - **Tab 1 Overview Integration (`src/services/transactions.ts`):**
     - Include `upcomingManualBills` in `getLedgerOverview` (`db.batch([...])` single Neon HTTP round-trip) so Tab 1 surfaces due-soon / overdue manual bills.
4. **UI, Service Worker & Bilingual i18n (`dev-frontend` — `public/sw.js`, `src/app/(protected)/bills/page.tsx`, `src/components/bills/**`, `src/components/ledger/mini-summary-widget.tsx`, `src/components/settings/push-notifications-card.tsx`, `src/app/(protected)/settings/page.tsx`, `messages/{th,en}.json`):**
   - **`public/sw.js`:** Minimal same-origin Service Worker handling `push` events (`showNotification` with safe fallback title/body and `/icon-192.png`) and `notificationclick` (focus/open `/bills`).
   - **Tab 2 (`/bills`):**
     - Full Recurring Bills screen (`BillsView` + `RecurringRuleSheet` inside stabilized `BottomSheet`) with `MANUAL_PAY` (Overdue / Due Today / Upcoming status badges + 1-tap `[Mark as Paid]`) and `AUTO_CHARGE` sections, active/paused toggle, non-retroactive price edit notice, Loading/Empty (Fat Cat mark + CTA)/Error (Retry)/Optimistic states, semantic CSS tokens, `tabular-nums`, `type="text" inputMode="decimal"` / `inputMode="numeric"`, `>= 16px` inputs, `>= 44px` tap targets.
   - **Tab 1 (`MiniSummaryWidget`):**
     - Compact alert card/row when `upcomingManualBills` is non-empty, linking cleanly to `/bills`.
   - **Settings (`PushNotificationsCard`):**
     - Subscribe/unsubscribe iOS PWA Web Push notifications + `[Send test notification]` button + clear iOS Add-to-Home-Screen guidance when opened in regular Safari tab instead of standalone PWA.
   - **i18n (`messages/th.json`, `messages/en.json`):** 100% TH/EN key parity, zero hardcoded UI strings.
5. **Infra & Docs (`ops-release` + `secretary`):**
   - `vercel.json`: add `/api/cron/recurring` schedule (`"0 0 * * *"` UTC = `07:00 ICT`).
   - `next.config.ts`: add `/sw.js` response headers (`Cache-Control: no-cache, no-store, must-revalidate`, `Content-Type: application/javascript; charset=utf-8` via Next headers or static rules) + verify CSP `worker-src 'self'` in `src/lib/security-headers.ts` (`dev-backend`).
   - `CHANGELOG.md` (`[Unreleased]`), `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/ROADMAP.md`, and daily report.

### Out of Scope (Explicit Non-Goals)
- Phase 3 features (AI Quick Input text/slip parser, Statement Reconciliation `.csv`/`.pdf`/screenshots).
- Phase 4 features (Passkey/Face ID WebAuthn login, Playwright E2E suite, DAST scan).
- Storing any real bank/card numbers or PII in Web Push payloads.

---

## 2. Dependency Approval Check
- **New npm packages required?** `Yes` — requires explicit `boss` approval before installation:
  1. `web-push` *(dependencies — MIT license; standard Node.js RFC 8291/8292 VAPID Web Push client required to encrypt & send push notifications to Apple/iOS PWA push endpoints)*
  2. `@types/web-push` *(devDependencies — MIT license; TypeScript declarations for `web-push` under `strict: true`)*

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `dev-backend` | `src/db/finance-schema.ts`, `drizzle/*`, `src/domain/recurring.ts`, `src/domain/ledger-types.ts`, `src/domain/rate-limit.ts`, `src/domain/__tests__/recurring.test.ts`, `src/lib/validation/finance.ts`, `src/lib/security-headers.ts`, `src/services/recurring.ts`, `src/services/push.ts`, `src/services/transactions.ts`, `src/app/api/recurring/**`, `src/app/api/push/**`, `src/app/api/cron/recurring/route.ts`, API/service/validation tests | Additive `last_reminded_date` migration, pure recurring schedule/reminder domain + 100% tests, Zod schemas, atomic CTE recurring/cron/push services & API routes, `getLedgerOverview` upcoming manual bills batch, `worker-src 'self'` CSP |
| `dev-frontend` | `public/sw.js`, `src/app/(protected)/bills/page.tsx`, `src/app/(protected)/settings/page.tsx`, `src/components/bills/**`, `src/components/ledger/mini-summary-widget.tsx`, `src/components/settings/push-notifications-card.tsx`, `messages/{th,en}.json`, UI/i18n tests | Service worker `/sw.js`, Tab 2 `/bills` CRUD + `[Mark as Paid]`, Tab 1 upcoming manual bill alert, Settings iOS Web Push card, TH/EN i18n parity, and unit tests |
| `ops-release` | `package.json`, `package-lock.json` *(after `boss` approves `web-push`)*, `vercel.json`, `next.config.ts`, `CHANGELOG.md` | Install approved `web-push` + `@types/web-push`, add `/api/cron/recurring` schedule in `vercel.json`, `/sw.js` no-cache headers in `next.config.ts`, update `CHANGELOG.md` |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/ROADMAP.md`, `docs/reports/YYYY-MM-DD.md` | Sync Phase 2 completion, verification baseline, and daily report |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `src/domain/recurring.ts` computes `MONTHLY`/`YEARLY` initial and advanced run dates accurately (including day-31 clamping & Feb 28/29 leap years) and classifies `MANUAL_PAY` reminders (`OVERDUE`, `DUE_TODAY`, `UPCOMING`, `SCHEDULED`) with 100% Vitest coverage | `src/domain/__tests__/recurring.test.ts` |
| AC-2 | Recurring CRUD (`/api/recurring`, `/api/recurring/[id]`) enforces live auth, Same-Origin CSRF, DB rate limiting, `userId` scoping, integer-satang validation, and non-retroactive amount edits (past `transactions` unchanged) | API & service Vitest tests + `tech-lead` |
| AC-3 | `[Mark as Paid]` (`/api/recurring/[id]/mark-paid`) and `/api/cron/recurring` execute `AUTO_CHARGE` + `next_run_date` advance atomically in Neon HTTP single-statement SQL (zero double-execution on duplicate/concurrent triggers, zero `db.transaction()`), and `/api/cron/recurring` requires constant-time `CRON_SECRET` Bearer auth (`401` otherwise) | `src/app/api/cron/recurring/__tests__/route.test.ts` + service tests + `security-auditor` |
| AC-4 | `/api/push/subscribe` & `/api/push/test` enforce live auth, Same-Origin CSRF, rate limits, HTTPS non-private-IP endpoint validation, `userId` scoping, and `404`/`410` stale subscription cleanup via `web-push` without exposing `VAPID_PRIVATE_KEY` | Push API/service tests + `security-auditor` |
| AC-5 | Tab 2 (`/bills`), Tab 1 upcoming `MANUAL_PAY` alert (`MiniSummaryWidget`), Settings iOS Web Push card, and `public/sw.js` comply with `docs/DESIGN.md`, `P1_8` numeric input stability (`type="text" inputMode="decimal"/"numeric"`, `>= 16px`, `BottomSheet`), 4 UI states, and 100% `messages/{th,en}.json` parity | `qa-reviewer` + i18n parity tests + `npm run build` |
| AC-6 | All mechanical gates (`typecheck`, `lint`, `test`, `db:check`, `build`, `npm audit --audit-level=high`) pass with 0 errors and 0 warnings | Dev Handoff Certificates + Main + GitHub CI |

---

## 5. Non-Negotiable Compliance Checklist
- [x] Money stored & calculated strictly as `BIGINT` / integer satang (zero floats)
- [x] `src/domain/` pure TypeScript with 100% unit test coverage
- [x] Neon HTTP driver compatible (no interactive `db.transaction()`)
- [x] Zero-Trust `session.userId` scoping, Origin CSRF, DB rate limiting, Zod validation
- [x] `docs/DESIGN.md` semantic tokens only, 4px/8px grid, `tabular-nums`, `>= 16px` inputs, `>= 44px` tap targets, Bottom Sheets on mobile, all 4 UI states
- [x] TH/EN `messages/{th,en}.json` 100% key parity (zero hardcoded UI strings)
- [x] Public Repo Hygiene: zero PII, secrets, local paths, real names, or real bank/insurance brand names

---

## 6. Gate Plan & Sign-Off
1. `boss` approves `docs/contracts/P2_CONTRACT.md` **AND** explicitly approves installing `web-push` + `@types/web-push`.
2. `ops-release` installs `web-push` + `@types/web-push` and configures `vercel.json` / `next.config.ts`.
3. `dev-backend` and `dev-frontend` implement + test + return Handoff Certificates.
4. Main runs all mechanical gates independently (`typecheck`, `lint`, `test`, `db:check`, `build`).
5. `tech-lead` reviews diff → `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P2-review.md`).
6. `qa-reviewer` ∥ `security-auditor` pass with 0 `CRITICAL`/`HIGH`/`MEDIUM`.
7. `secretary` updates `PROGRESS.md`, `HANDOFF.md`, `ROADMAP.md`, and daily report.
8. Main re-verifies gates, pushes `feat/phase-2-recurring`, opens PR, waits for green CI → **STOP** for `boss` review & merge.
