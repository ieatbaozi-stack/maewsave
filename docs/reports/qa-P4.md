# QA Verification Report — `P4` (`feat/phase-4-hardening`)

- **Verdict:** `PASS`
- **Role:** `qa-reviewer`
- **Branch / Commit Audited:** `feat/phase-4-hardening` @ `bc2a545` (code at `777b20c`, Tech Lead review archived at `docs/reviews/P4-review.md`)
- **Contract:** `docs/contracts/P4_CONTRACT.md` (`AC-1` through `AC-5`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW / NOTES
1. **Post-mutation loading skeleton flash (`src/components/settings/passkey-manager-card.tsx:289-301, 366, 395`):** `handleAddPasskey` and `handleDeletePasskey` await `loadPasskeys()` after optimistic updates, which sets `isLoading(true)` briefly. Non-blocking UX polish note.
2. **Stale session registration feedback (`src/components/settings/passkey-manager-card.tsx:112-141`):** Better Auth's `freshSessionMiddleware` returns `403 SESSION_NOT_FRESH` when registering a passkey on a session older than 24h; currently mapped to generic `passkeyRegisterError`. Non-blocking UX polish note.
3. **Sign-in CTA concurrency & OTP pending (`src/components/auth/sign-in-card-actions.tsx:302-306, 479-489`):** Passkey CTA disables on `isGooglePending || isPasskeyPending || isCheckingInvite`, omitting `isRequestingOtp || isVerifyingOtp`. Non-blocking UX polish note.
4. **Pending Live Preview DAST Run (`docs/contracts/P4_CONTRACT.md` §6 step 8):** Local production-build `next start` DAST (`36/36`) and mobile Playwright E2E (`11/11`) passed; live Vercel Preview URL probe (`npm run security:pentest -- --url https://...`) remains to be executed once the PR deploys a Vercel Preview.

---

## PASS

### 1. Contract Acceptance Criteria (`AC-1` – `AC-5`)
- **`AC-1` Passkey Schema, Pure WebAuthn Domain, Better Auth Plugin & Security Headers:**
  - `src/db/auth-schema.ts:78-96, 170` & `drizzle/0004_passkey_table.sql:1-17` (+ `drizzle/meta/0004_snapshot.json`, `drizzle/meta/_journal.json`): Defines Better Auth v1.7 `passkey` table (`userId` FK `-> user.id ON DELETE CASCADE`, unique `credential_id`, `passkey_user_id_idx`); `npm run db:check` passes (`Everything's fine`) and live PostgreSQL passkey E2E operations succeed.
  - `src/domain/webauthn.ts:1-48` & `src/domain/__tests__/webauthn.test.ts:1-100`: Pure TypeScript config resolver (`{ rpName: "maewsave", rpID, origin }`) with zero upward imports and full branch coverage (5 tests).
  - `src/domain/rate-limit.ts:25-51` & `src/lib/auth.ts:36-64, 158, 170-183, 311-320`: Mounts `passkey({ ...webAuthnConfig, registration: { requireSession: true } })`, `inviteOtpPlugin()`, and `nextCookies()`, preserves `databaseHooks.user.create.before` Invite-Only enforcement and `DISABLED_AUTH_PATHS`, keeps in-memory rate limiting disabled (`rateLimit.enabled: false`), and enforces PostgreSQL `rate_limits` on `/passkey/*` (`PASSKEY_AUTH_IP`, `PASSKEY_REGISTER_IP`, `PASSKEY_MUTATION_IP` -> `429` + `X-Retry-After` + `Retry-After`). `src/lib/auth-client.ts:1-6` mounts `passkeyClient()`. Covered by `src/lib/__tests__/auth-passkey.test.ts` (6 tests) and `src/domain/__tests__/rate-limit.test.ts` (4 tests).
  - `src/lib/security-headers.ts:66-69`: Updates `Permissions-Policy` to permit same-origin WebAuthn (`publickey-credentials-create=(self), publickey-credentials-get=(self)`) while keeping `camera=(), microphone=(), geolocation=(), payment=(), usb=()` blocked and preserving nonce CSP, `DENY`, `nosniff`, `Referrer-Policy`, and HTTPS HSTS (`src/lib/__tests__/security-headers.test.ts`, 4 tests).

- **`AC-2` Settings `PasskeyManagerCard`, `/sign-in` Passkey CTA, Ergonomics & TH/EN Parity:**
  - `src/components/settings/passkey-manager-card.tsx:399-632` & `src/app/(protected)/settings/page.tsx:36`: Uses solid opaque semantic tokens (`bg-surface`, `bg-elevated`, `border-border-subtle`, `bg-brand-accent`, `text-brand-accent-fg`, `text-status-*`), zero `backdrop-blur`, `#passkey-alias` at `text-base` (`>= 16px`), `min-h-11`/`min-h-12` (`>= 44px`) tap targets, `tabular-nums` Gregorian dates (`th-TH-u-ca-gregory` / `en-GB`), graceful WebAuthn unsupported fallback (`!webAuthnSupported`), and all 4 UI states (Loading skeleton, Empty with `MaewsaveMark`, Error + Retry, Instant list updates). Covered by `src/components/settings/__tests__/passkey-manager-card.test.tsx` (9 tests).
  - `src/components/auth/sign-in-card-actions.tsx:44-113, 302-324, 479-489`: `min-h-12` Passkey / Face ID CTA handling unsupported browsers, WebAuthn cancellation, `429` retry-after, and generic failures without account enumeration (`src/components/auth/__tests__/sign-in-card-actions.test.tsx`, 5 tests).
  - `messages/th.json` & `messages/en.json`: 100% key parity and non-empty string checks pass (`src/i18n/__tests__/messages.test.ts`, 2 tests); zero hardcoded UI strings.

- **`AC-3` Playwright Mobile E2E Suite (iPhone 15 `390x844`):**
  - `playwright.config.ts:1-76` & `tests/e2e/{helpers/e2e-db.ts,security-guards.spec.ts,signin-passkey-mobile.spec.ts,finance-flows.spec.ts}` run against real `next start` with zero test backdoors in `src/` and `afterAll` user cleanup.
  - `npx playwright test --grep-invert "@requires-db"`: **7 passed** (`25.8s`).
  - `npm run test:e2e`: **11 passed** (`37.3s`), verifying protected route redirects, admin `404` concealment, API/cron/passkey `401`/fail-closed guards, security headers, `/sign-in` `#invite=` hash strip + zero horizontal overflow + `>= 16px` inputs + `>= 44px` buttons + CDP virtual authenticator ceremony, Settings Passkey register/sign-in/delete, Quick Input + Transfer non-double-counting, CSV Statement Reconcile (`MATCHED`, `POSSIBLE_MATCH`, `NEW`) + Confirm, and malicious `.svg`/fake `.pdf` upload `400` rejection.
  - Post-E2E PostgreSQL verification confirmed `0` remaining `e2e-*` rows across `user`, `passkey`, and `wallets`.

- **`AC-4` GitHub Security Posture & Local Production Pen-Test / DAST Verification:**
  - GitHub Security (`gh api` read-only on `ieatbaozi-stack/maewsave`):
    - `CodeQL SAST` (`.github/workflows/codeql.yml`, pinned `github/codeql-action/*@v4.39.5`): `0` open alerts, latest runs `success`.
    - `Secret Scanning` & `Push Protection`: `enabled`, `0` open alerts; `Gitleaks Secret Scanning` active in `.github/workflows/ci.yml`.
    - `Dependabot Security Updates`: `enabled` (`.github/dependabot.yml` with `open-pull-requests-limit: 0` for version PR noise); `0` critical/high/medium open alerts (1 fixed medium `esbuild` alert; 1 open low-severity dev-only transitive `minimatch` alert).
    - `Protect main` Ruleset (`id: 28025568`): `active`, requires PRs and status checks (`Typecheck, Lint & Unit Tests`, `Gitleaks Secret Scanning`, `Analyze (javascript-typescript)`), all preserved in `.github/workflows/ci.yml` alongside `Playwright Mobile E2E`.
  - Local DAST / Manual Pen-Test Checks (`npm run security:pentest -- --url http://127.0.0.1:3099` against built `next start` with local test runtime config): **36/36 checks passed (0 failed)** — security headers, protected page redirects (`307 -> /sign-in`), unauthenticated API/Cron `401`, admin `404`, Passkey unauthenticated guards, untrusted Origin CSRF rejections (`403`/`401`), zero stack/secret/DB/path leakage, and zero secret exposure in `/sign-in` HTML. Temporary server terminated cleanly (`0` open listeners on port `3099`).

- **`AC-5` Mechanical Quality Gates & Public Repo Hygiene:**
  - `npm run typecheck` (`next typegen && tsc --noEmit`): **PASS** (0 errors; zero `any`, `@ts-ignore`, `@ts-expect-error` in `main..HEAD` diff).
  - `npm run lint` (`eslint .`): **PASS** (0 errors, 0 warnings).
  - `npm run test` (`vitest run`): **PASS** (`58` test files, `340` tests passed).
  - `npm run db:check` (`drizzle-kit check`): **PASS** (`Everything's fine`).
  - `npm audit --audit-level=high`: **PASS** (`0` high/critical vulnerabilities; 1 low dev-only transitive `minimatch`).
  - `npm run build` (`next build`): **PASS** (Next.js 16.4.6 Turbopack, `16/16` static pages, `28` routes).
  - Public Repo Hygiene: zero PII, zero secrets, zero unfixed vulnerability details, zero local paths, and zero real bank names in tracked files or `main..HEAD` diff.
