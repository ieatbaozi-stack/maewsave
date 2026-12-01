# Contract: `P1_7` — Fast Tab Navigation & Neon HTTP Batch Optimization

- **Status:** `DRAFT` *(prepared for `boss` approval in the next resumed session before any code edits)*
- **Roadmap Alignment:** `docs/ROADMAP.md` — Phase 1.7 (Navigation Latency Polish prior to Phase 2)
- **Branch:** `perf/p1-7-fast-navigation`
- **Owner (Orchestrator):** Main
- **Assigned Roles:**
  - [ ] `architect`
  - [x] `dev-backend`
  - [x] `dev-frontend`
  - [x] `ops-release`
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor` *(Mandatory — touches `src/lib/auth.ts` & `src/lib/auth-guard.ts`)*
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Eliminate perceived sluggishness when navigating between Ledger (`/`), Bills (`/bills`), and Settings (`/settings`) by removing redundant per-request auth round-trips, batching Neon HTTP queries into a single HTTP request, and enabling Next.js client router caching (`staleTimes.dynamic = 30`) with strict post-mutation refresh — while preserving 100% Zero-Trust FinTech security for Super Admin and mutations.

### In Scope
1. **Per-Request Session Deduplication & Short Signed Cookie Cache (`dev-backend`):**
   - Wrap default `getAuthorizedSession()` (no custom `requestHeaders` arg) in React's `cache()` (`src/lib/auth-guard.ts`) so `(protected)/layout.tsx` and child `page.tsx` execute at most ONE session lookup per request.
   - Enable Better Auth's HMAC-signed HttpOnly `session.cookieCache: { enabled: true, maxAge: 60 }` in `src/lib/auth.ts` so read-only tab switches avoid an extra Neon round-trip, while:
     - Keeping `getSuperAdminSession` / `requireSuperAdminPageOrNotFound` (`super_admins` table) **100% live PostgreSQL checked** (bypassing cookieCache via `disableCookieCache: true` on `getSession` + live DB `isSuperAdmin` query).
     - Keeping sensitive auth/API write guards (`requireAuthorizedSession` on mutating API routes or explicit `disableCookieCache: true` option) safe against revoked sessions.
   - Add/update unit tests in `src/lib/__tests__/auth-guard.test.ts` verifying per-request deduplication and Super Admin live DB bypass.
2. **Neon HTTP Single-Round-Trip Batching (`dev-backend`):**
   - Refactor `getLedgerOverview` (`src/services/transactions.ts`) to use Neon HTTP `db.batch([...])` so wallets, categories, month transactions, and aggregates execute in ONE single HTTP round-trip instead of 6 separate HTTPS fetches (while preserving exact `BIGINT` satang precision, billing-cycle math, and zero interactive `db.transaction()`).
   - Refactor `SettingsPage` data fetch (`src/services/` helper + `src/app/(protected)/settings/page.tsx`) to batch `isSuperAdmin`, `wallets`, and `categories` via `db.batch([...])` into ONE HTTP round-trip.
   - Preserve 100% passing `src/services/__tests__/finance-services.test.ts` and add batching coverage.
3. **Instant Client Router Navigation & Mutation Freshness (`ops-release` + `dev-frontend`):**
   - Configure `experimental: { staleTimes: { dynamic: 30 } }` in `next.config.ts` (`ops-release`) so navigating back and forth between `/` ↔ `/bills` ↔ `/settings` renders cached dynamic segments instantly (`0ms` server wait) within 30s.
   - Add `"regions": ["sin1"]` to `vercel.json` (`ops-release`) to lock Singapore function region alongside Neon (`ap-southeast-1`).
   - Ensure `src/components/ledger/ledger-view.tsx` (`dev-frontend`) calls `router.refresh()` after transaction create/update/delete succeeds (matching `wallets-manager.tsx` & `categories-manager.tsx`) so stale router cache never displays outdated balances.
   - Verify `src/components/settings/preferences-controls.tsx` (`dev-frontend`) performs a full router/cache clear on sign-out and locale toggle so zero cached user data survives sign-out.
4. **Docs Sync (`secretary`):**
   - Sync `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/ROADMAP.md`, and daily report.

### Out of Scope (Explicit Non-Goals)
- Installing any new npm packages.
- Phase 2 features (`recurring_rules`, `/api/cron/recurring`, Web Push).
- Database schema or Drizzle migration changes.
- Weakening Super Admin `404` isolation, multi-user `session.userId` scoping, Origin CSRF, or Strict CSP.

---

## 2. Dependency Approval Check
- **New npm packages required?** `No`

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `dev-backend` | `src/lib/auth.ts`, `src/lib/auth-guard.ts`, `src/lib/__tests__/auth-guard.test.ts`, `src/services/transactions.ts`, `src/services/__tests__/finance-services.test.ts` (and optional `src/services/settings.ts` batch helper) | `React.cache()` per-request session dedup, 60s HMAC-signed `cookieCache` with live DB bypass for Super Admin / sensitive paths, `db.batch([...])` for ledger & settings queries + tests |
| `dev-frontend` | `src/app/(protected)/settings/page.tsx`, `src/components/ledger/ledger-view.tsx`, `src/components/settings/preferences-controls.tsx` | Consume batched settings fetch, add `router.refresh()` after transaction mutations, verify full cache clearing on sign-out |
| `ops-release` | `next.config.ts`, `vercel.json`, `CHANGELOG.md` | Add `experimental.staleTimes: { dynamic: 30 }`, pin `"regions": ["sin1"]`, update `[Unreleased]` changelog |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/ROADMAP.md`, `docs/reports/YYYY-MM-DD.md` | Sync progress, handoff, and daily report |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `getAuthorizedSession()` deduplicates calls within a single RSC request via `React.cache()`, while `getSuperAdminSession()` always checks live DB (`disableCookieCache: true` + `super_admins` query) | Unit tests in `src/lib/__tests__/auth-guard.test.ts` + `security-auditor` |
| AC-2 | `src/lib/auth.ts` enables `session.cookieCache` (`maxAge: 60`) without weakening `HttpOnly`, `Secure`, `SameSite=Lax`, invite-only gate, OAuth token stripping, or DB rate limits | Code review + `security-auditor` |
| AC-3 | `getLedgerOverview` and `SettingsPage` execute parallel reads via Neon HTTP `db.batch([...])` with zero regression in satang math, wallet balances, or credit card billing cycles | Vitest (`finance-services.test.ts`) + `tech-lead` |
| AC-4 | `next.config.ts` sets `experimental.staleTimes.dynamic = 30`, `vercel.json` pins `"regions": ["sin1"]`, and mutations in `LedgerView` call `router.refresh()` while sign-out clears client router cache cleanly | Code review + `qa-reviewer` + `npm run build` |
| AC-5 | All mechanical gates (`typecheck`, `lint`, `test`, `db:check`, `build`, `npm audit --audit-level=high`) pass with 0 errors and 0 warnings | Dev Handoff Certificates + Main + GitHub CI |

---

## 5. Gate Plan & Sign-Off
1. `boss` approves `P1_7_CONTRACT.md` in the resumed session.
2. `dev-backend`, `dev-frontend`, `ops-release` implement + return Handoff Certificates.
3. Main runs mechanical verification independently.
4. `tech-lead` reviews diff → `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P1_7-review.md`).
5. `qa-reviewer` ∥ `security-auditor` pass with 0 `CRITICAL`/`HIGH`/`MEDIUM`.
6. `secretary` updates `PROGRESS.md`, `HANDOFF.md`, `ROADMAP.md`, and daily report.
7. Main re-verifies gates, pushes `perf/p1-7-fast-navigation`, opens PR #18, waits for green CI → **STOP** for `boss` merge.
