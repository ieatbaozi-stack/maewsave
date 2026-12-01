# Tech Lead Review Report — `P1_7` (`perf/p1-7-fast-navigation`)

- **Verdict:** `APPROVE WITH NOTES`
- **Contract Reviewed:** `docs/contracts/P1_7_CONTRACT.md`
- **Commit Reviewed:** `f142da5` (branch `perf/p1-7-fast-navigation` vs `main` `3656f4a`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW / NOTES

1. **Global `experimental.staleTimes.dynamic = 30` side effects on `/admin/invites` (`next.config.ts:11-15`, `src/components/admin/invites-manager.tsx:64-178`, `src/app/admin/layout.tsx:11-15`):**
   - **Risk:** `staleTimes.dynamic = 30` applies across all App Router dynamic routes, not only `(protected)` routes:
     1. `InvitesManager` (`src/components/admin/invites-manager.tsx`) updates local state after create (`POST /api/admin/invites`) and revoke (`POST /api/admin/invites/[id]/revoke`) without calling `router.refresh()`. Navigating `/admin/invites` → `/settings` → `/admin/invites` within 30s will render the stale pre-mutation RSC payload from the client router cache until 30s expires.
     2. If a Super Admin visits `/admin/invites` and their `super_admins` grant (or session) is revoked in PostgreSQL within 30s, a soft client `<Link href="/admin/invites">` revisit from `/settings` (if `/settings` still has the link cached) could serve the cached `/admin/invites` RSC payload from browser memory for up to 30s before `AdminLayout`'s `requireSuperAdminPageOrNotFound()` re-executes on the server (API calls to `/api/admin/invites*` still immediately return `404` via live `getSuperAdminSession()`).
   - **Suggested follow-up (`dev-frontend`):** Out of `P1_7_CONTRACT.md` scope for this round, so non-blocking; in a follow-up (or alongside QA/Security review if desired), consider adding `router.refresh()` after create/revoke in `src/components/admin/invites-manager.tsx`, and consider whether links to/from `/admin/invites` should bypass soft router caching or trigger refresh on exit.

2. **`GET /api/session` uses cookie-cache-eligible `getAuthorizedSession(request.headers)` (`src/app/api/session/route.ts:10`):**
   - **Risk:** Unlike `authenticateApiRequest()` (`src/lib/api-helpers.ts:26`), which calls `requireAuthorizedSession(request.headers)` (`disableCookieCache: true`), `GET /api/session` calls `getAuthorizedSession(request.headers)` (`disableCookieCache: false`). If a session is revoked in PostgreSQL directly while the `better-auth.session_data` cookie is still within its 60s TTL, `/api/session` will report `authenticated: true` until the 60s cookie cache expires or `signOut()` clears cookies. Currently `/api/session` is read-only (`Cache-Control: no-store, private`) and has no UI callers.
   - **Suggested follow-up (`dev-backend`):** Non-blocking; if `/api/session` is ever used as an authoritative live session probe, pass `{ disableCookieCache: true }` and update `src/app/api/session/__tests__/route.test.ts:6`.

3. **Verification scope note:**
   - In this review session, `tech-lead` independently executed read-only checks (`npx tsc --noEmit`, `npm run lint`, `npm run test`) cleanly on `f142da5`. `npm run build` and `npm run db:check` were not re-run by `tech-lead` to keep the working tree untouched (verified as passing on `f142da5` by Main prior to review; `drizzle/` and `src/db/` schemas are unmodified).

---

## PASS (Verified Checklist & Evidence)

1. **Contract & Scope Fidelity (`docs/contracts/P1_7_CONTRACT.md`):**
   - **AC-1 (`src/lib/auth-guard.ts:54-129`, `src/lib/__tests__/auth-guard.test.ts:154-234`):**
     - `getRequestScopedSession` (`src/lib/auth-guard.ts:54-57`) wraps `lookupAuthorizedSession(await headers(), false)` in `React.cache()`, deduplicating `requireAuthorizedSessionOrRedirect()` across `src/app/(protected)/layout.tsx:12` and child pages (`src/app/(protected)/page.tsx:12`, `src/app/(protected)/bills/page.tsx:7`, `src/app/(protected)/settings/page.tsx:12`) to a single `getSession` call per RSC request.
     - Explicit `requestHeaders` or `{ disableCookieCache: true }` bypass `getRequestScopedSession()` (`src/lib/auth-guard.ts:64-68`).
     - `requireAuthorizedSession()` (`src/lib/auth-guard.ts:72-83`) defaults to `disableCookieCache: true`, keeping `authenticateApiRequest()` (`src/lib/api-helpers.ts:26`) live against PostgreSQL for all finance API routes (`/api/wallets/**`, `/api/categories/**`, `/api/transactions/**`).
     - `getSuperAdminSession()` (`src/lib/auth-guard.ts:103-119`) and `requireSuperAdminPageOrNotFound()` (`src/lib/auth-guard.ts:121-129`) bypass `React.cache()`, force `disableCookieCache: true`, and query `super_admins` live via `isSuperAdmin()`. All `/admin/*` and `/api/admin/*` entrypoints (`src/app/admin/layout.tsx:13`, `src/app/admin/invites/page.tsx:10`, `src/app/api/admin/invites/route.ts:34,47`, `src/app/api/admin/invites/[id]/revoke/route.ts:23`) remain strictly live-checked.
   - **AC-2 (`src/lib/auth.ts:105-126`):**
     - `session.cookieCache` enabled with `{ enabled: true, maxAge: 60, strategy: "compact" }`.
     - Verified against installed `better-auth@1.7.28`: `compact` HMAC-SHA256 verifies payload with `BETTER_AUTH_SECRET`, checks `session.session.token === sessionCookieToken` and expiry timestamps, inherits `httpOnly: true`, `secure: isProd`, `sameSite: "lax"` (`src/lib/auth.ts:116-125`), clears both `session_token` and `session_data` on `signOut`, and `nextCookies()` skips RSC session refresh writes safely (`try/catch` around `cookies().set()`).
     - Invite-only atomic `databaseHooks.user.create.before`, OAuth token stripping (`account.create/update`), email verification enforcement, and DB-backed `rate_limits` are preserved intact.
   - **AC-3 (`src/services/transactions.ts:115-225`, `src/services/settings.ts:14-29`, `src/services/wallets.ts:56-81`, `src/services/categories.ts:52-67`, `src/services/invitations.ts:30-44`, `src/app/(protected)/settings/page.tsx:11-21`, `src/services/__tests__/finance-services.test.ts:331-459`):**
     - Shared un-awaited query builders (`buildListWalletsQuery`, `buildListCategoriesQuery`, `buildListTransactionsQuery`, `buildSuperAdminLookupQuery`) avoid query duplication and compose cleanly into Neon HTTP `db.batch([...])` calls.
     - `getLedgerOverview` batches 6 independent queries in 1 HTTPS round-trip (`db.batch`) and conditionally executes the bounded credit-card billing-cycle query only when `activeCreditCards.length > 0`.
     - `getSettingsOverview` batches `super_admins`, `wallets`, and `categories` into 1 HTTPS round-trip while reading `super_admins` live from PostgreSQL.
     - `BIGINT` satang precision (`BigInt` aggregation + `Number.isSafeInteger` checks) and billing-cycle domain logic remain unchanged; `finance-services.test.ts` passes all 15 tests including near-`MAX_SAFE_INTEGER` and batch count assertions.
   - **AC-4 (`next.config.ts:11-15`, `vercel.json:2`, `src/components/ledger/ledger-view.tsx:324,327,334,340,352,480,499,585`, `src/components/settings/preferences-controls.tsx:26-58,74-107`, `src/components/settings/__tests__/preferences-controls.test.ts:1-72`):**
     - `next.config.ts` enables `experimental.staleTimes.dynamic = 30` while keeping `poweredByHeader: false` and `getSecurityHeaders`.
     - `vercel.json` pins `"regions": ["sin1"]` alongside existing `crons` config.
     - `LedgerView` invokes `router.refresh()` on every persisted create, deferred-undo/superseded reconcile, update, and delete path (and skips it when failed/aborted client-side without DB mutation). Verified in `next@16.4.6` (`refresh-reducer.js`) that `router.refresh()` synchronously invalidates segment cache entries and BFCache.
     - `PreferencesControls` (`runLocaleChange` & `runSignOut`) calls `router.refresh()` on successful locale update and performs `window.location.replace("/sign-in")` on successful `authClient.signOut()`, completely wiping Next.js client router cache and JS memory.
   - **Dependency & Scope Check:** `package.json` and `package-lock.json` are untouched (0 new packages); `CHANGELOG.md` updated cleanly under `[Unreleased]`.

2. **Architecture, Neon HTTP & Strict TypeScript:**
   - Clean layer separation preserved: `src/components/` contains zero DB/service imports; `src/domain/` untouched and pure; `src/services/` uses `db.batch([...])` with zero `db.transaction()`.
   - Zero `any`, `@ts-ignore`, or `@ts-expect-error` across `src/`.
   - Multi-tenant `eq(..., userId)` scoping verified on every wallet, category, and transaction query inside batched builders and overview aggregates.

3. **Independent Verification Results (Run by `tech-lead` on `f142da5`):**
   - `npx tsc --noEmit`: **PASS** (0 errors)
   - `npm run lint`: **PASS** (0 errors, 0 warnings)
   - `npm run test`: **PASS** (32 test files, 182 tests passed, 0 skipped)
   - `git status --short`: clean working tree (zero unintended/untracked artifacts)
   - Commit attribution verified (`ops-release`, `dev-backend`, `dev-frontend` with Conventional Commits and `@users.noreply.github.com`).
