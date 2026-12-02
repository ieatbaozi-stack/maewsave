# QA Verification Report — `P1_7`

- **Verdict:** `PASS`
- **Contract:** `docs/contracts/P1_7_CONTRACT.md`
- **Branch:** `perf/p1-7-fast-navigation`
- **Audited Commit:** `e699316` *(implementation commits `5b51402`..`f142da5` + archived Tech Lead review `docs/reviews/P1_7-review.md`)*
- **Auditor:** `qa-reviewer`

---

## `CRITICAL`
None.

## `HIGH`
None.

## `MEDIUM`
None.

---

## `PASS`

### 1. Contract Acceptance Criteria (`AC-1` – `AC-5`)
- **AC-1 (`React.cache()` RSC Session Dedup & Live Super Admin DB Check):**
  - `src/lib/auth-guard.ts:54-69`: `getRequestScopedSession` wraps `lookupAuthorizedSession(await headers(), false)` in React's `cache()`, so `requireAuthorizedSessionOrRedirect()` across `(protected)/layout.tsx:12` and child pages (`(protected)/page.tsx:12`, `(protected)/bills/page.tsx:7`, `(protected)/settings/page.tsx:12`) shares a single session lookup per RSC request. Explicit `requestHeaders` or `{ disableCookieCache: true }` bypasses the request cache.
  - `src/lib/auth-guard.ts:72-83`: `requireAuthorizedSession()` defaults `disableCookieCache` to `true`, keeping all mutating/protected API route guards live against PostgreSQL.
  - `src/lib/auth-guard.ts:103-129`: `getSuperAdminSession()` and `requireSuperAdminPageOrNotFound()` bypass `React.cache()`, force `disableCookieCache: true`, and query `super_admins` live via `isSuperAdmin(getDb(), authorized.userId)`, returning `404` (`notFound()`) for non-Super-Admins.
  - `src/lib/__tests__/auth-guard.test.ts:154-234`: 8 unit tests verify missing/unverified session rejection, single-call RSC request deduplication, explicit-header / `disableCookieCache` bypass, live API guard behavior on revoked sessions, and live Super Admin DB verification.
- **AC-2 (`session.cookieCache` & Auth Guardrails in `src/lib/auth.ts`):**
  - `src/lib/auth.ts:105-126`: Enables `session.cookieCache: { enabled: true, maxAge: 60, strategy: "compact" }` while keeping `defaultCookieAttributes` (`httpOnly: true`, `secure: isProd`, `sameSite: "lax"`), Google OAuth scope & prompt constraints (`openid`, `email`, `profile`, `prompt: "select_account"` at lines 77-85), OAuth token stripping (`account.create/update` at lines 244-270), atomic invite-only signup (`databaseHooks.user.create.before` at lines 179-209), and DB-backed `rate_limits` (`hooks.before` at lines 128-156) intact.
- **AC-3 (Neon HTTP `db.batch([...])` for Ledger & Settings):**
  - `src/services/wallets.ts:56-81`, `src/services/categories.ts:52-67`, `src/services/invitations.ts:30-44`, and `src/services/transactions.ts:115-161`: Extract shared un-awaited query builders (`buildListWalletsQuery`, `buildListCategoriesQuery`, `buildSuperAdminLookupQuery`, `buildListTransactionsQuery`) scoped to `userId`.
  - `src/services/transactions.ts:163-388`: `getLedgerOverview` batches 6 independent queries (wallets, categories, month transactions, monthly `GROUP BY` totals, wallet direct totals, incoming transfer totals) into a single Neon HTTP `db.batch([...])` round-trip, preserves `BigInt` satang math + `Number.isSafeInteger` bounds, and runs the bounded credit-card billing-cycle query conditionally only when active credit cards exist (zero interactive `db.transaction()`).
  - `src/services/settings.ts:14-29` & `src/app/(protected)/settings/page.tsx:11-20`: `getSettingsOverview` batches live `super_admins` lookup, `wallets`, and `categories` into one `db.batch([...])` round-trip.
  - `src/services/__tests__/finance-services.test.ts:265-459`: 15 tests pass, covering single-batch call counts (`6` queries for `getLedgerOverview`, `3` queries for `getSettingsOverview`), credit card cycle math, skipped card round-trip when no active credit cards exist, and `BIGINT` satang precision near `Number.MAX_SAFE_INTEGER`.
- **AC-4 (`staleTimes.dynamic = 30`, `sin1` Region, Post-Mutation `router.refresh()`, Safe Sign-Out & Locale Toggle):**
  - `next.config.ts:10-23`: Sets `experimental: { staleTimes: { dynamic: 30 } }` while keeping `poweredByHeader: false` and `getSecurityHeaders`.
  - `vercel.json:1-9`: Pins `"regions": ["sin1"]` alongside the existing `/api/cron/cleanup-auth` cron schedule.
  - `CHANGELOG.md:13-15`: Documents Phase 1.7 performance changes cleanly under `[Unreleased]`.
  - `src/components/ledger/ledger-view.tsx:324,327,334,340,352,480,499,585`: Calls `router.refresh()` after persisted create, deferred-undo/superseded reconcile, update, and delete mutations (matching `wallets-manager.tsx` and `categories-manager.tsx`), and skips it on aborted/failed mutations that did not modify DB state.
  - `src/components/settings/preferences-controls.tsx:26-58,74-107` & `src/components/settings/__tests__/preferences-controls.test.ts:4-72`: `runLocaleChange` refreshes the router cache via `router.refresh()` after `setLocaleAction` succeeds; `runSignOut` guards double-taps and performs `window.location.replace("/sign-in")` after `authClient.signOut()` succeeds so dynamic router cache and client JS memory are completely cleared (4 unit tests pass).
- **AC-5 (Independent Mechanical Quality Gates):**
  - `npm run typecheck`: **PASS** (`next typegen && tsc --noEmit`, 0 errors)
  - `npm run lint`: **PASS** (`eslint .`, 0 errors, 0 warnings)
  - `npm run test`: **PASS** (32 test files, 182 tests passed, 0 skipped)
  - `npm run db:check`: **PASS** (`drizzle-kit check` — `Everything's fine`)
  - `npm run build`: **PASS** (Next.js 16.4.6 Turbopack production build succeeded cleanly)
  - `npm audit --audit-level=high`: **PASS** (`found 0 vulnerabilities`)

### 2. i18n, `docs/DESIGN.md`, iOS PWA & Public Repo Hygiene
- **i18n Parity:** `messages/th.json` and `messages/en.json` contain **219** keys each (**0** missing keys in either locale), and changed UI files (`settings/page.tsx`, `ledger-view.tsx`, `preferences-controls.tsx`) contain zero hardcoded user-facing UI strings.
- **Design Tokens & iOS PWA Ergonomics:**
  - Zero raw Tailwind palette color classes (`bg-/text-/border-<palette>-*`) in changed UI files; semantic tokens (`bg-surface`, `bg-elevated`, `border-border-subtle`, `text-text-primary`, `text-text-secondary`, `bg-brand-accent`, `text-brand-accent-fg`, `text-status-expense`, `text-status-income`, `text-status-transfer`) are used consistently.
  - `tabular-nums` is applied on dates, daily expense totals, and monetary amounts (`ledger-view.tsx:859,863,938`).
  - Interactive touch targets meet `>= 44px` (`min-h-11` / `min-h-12` / `min-h-[60px]`), and `<select>` in `ledger-view.tsx:763` uses `text-base` (`16px`) to prevent iOS Safari auto-zoom.
- **Public Repo Hygiene:** Zero TypeScript escape hatches (`any`, `@ts-ignore`, `@ts-expect-error`), zero PII, zero local machine paths, and zero unapproved npm packages (`package.json` / `package-lock.json` untouched).

### 3. Non-Blocking Observation (`LOW`)
- **Admin Invites Cache Staleness (`src/components/admin/invites-manager.tsx`):** As noted in `docs/reviews/P1_7-review.md`, `InvitesManager` does not call `router.refresh()` after invite creation/revocation; under global `staleTimes.dynamic = 30`, navigating `/admin/invites` → `/settings` → `/admin/invites` within 30s can display the cached pre-mutation invite list until 30s expires (API state remains live). Out of `P1_7` scope; track as a small follow-up.
