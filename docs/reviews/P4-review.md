# Tech Lead Review Report — `P4` (`feat/phase-4-hardening`)

- **Verdict:** `APPROVE WITH NOTES`
- **Contract Reviewed:** `docs/contracts/P4_CONTRACT.md`
- **Commit Reviewed:** `777b20c` (branch `feat/phase-4-hardening`, diff `d2fcf50..777b20c` across `ff1a74b`, `a73c13a`, `4cddda7`, `58237f4`, `777b20c`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW / NOTES

1. **Post-mutation skeleton flash in `PasskeyManagerCard` (`dev-frontend` — `src/components/settings/passkey-manager-card.tsx:289-301, 366, 395, 448-458`):**
   - **Risk:** `handleAddPasskey` (`:366`) and `handleDeletePasskey` (`:395`) apply optimistic state updates (`setPasskeys`, `setFeedbackKey`) and then await `loadPasskeys()`. Because `loadPasskeys()` unconditionally executes `setIsLoading(true)` (`:290`), the card briefly collapses the form and passkey list back into the loading skeleton (`:448-458`) after a successful mutation, and a transient refresh failure would overwrite the already-updated list with `loadErrorKey`.
   - **Expected Fix (Optional Polish):** Support a `{ silent?: boolean }` option on `loadPasskeys` (or keep `isLoading` exclusively for initial load / manual Retry) so background re-sync after add/delete refreshes server fields without unmounting the form/list.

2. **`freshSessionMiddleware` (`403 SESSION_NOT_FRESH`) UX mapping (`dev-frontend` — `src/components/settings/passkey-manager-card.tsx:112-141`):**
   - **Risk:** `@better-auth/passkey` guards `/passkey/generate-register-options` and `/passkey/verify-registration` with `[sensitiveSessionMiddleware, freshSessionMiddleware]` (default `freshAge = 86400s` / 24h in Better Auth). When a user with a valid 30-day session older than 24h tries to register a Passkey, the server safely rejects with `403 SESSION_NOT_FRESH`, which `classifyPasskeyFailure` currently maps to generic `passkeyRegisterError` rather than prompting them to re-sign-in for a fresh session.
   - **Expected Fix (Optional Polish):** Map `code === "SESSION_NOT_FRESH"` (or `status === 403`) to a dedicated localized message asking the user to sign out and sign back in before registering a new Passkey.

3. **Minor UI concurrency & DAST probe observations:**
   - `src/components/auth/sign-in-card-actions.tsx:302-306, 479-489`: `handlePasskeySignIn` and the Passkey CTA disable/guard against `isGooglePending || isPasskeyPending || isCheckingInvite`, omitting `isRequestingOtp || isVerifyingOtp`. Low risk since navigation (`window.location.assign("/")`) clears state on Passkey success.
   - `scripts/pentest-probe.ts:459`: `csrfProbes` includes `POST /api/wallets` without a session cookie, which hits `src/proxy.ts` and returns `401` before route-level Origin validation (`403`). The three unauthenticated auth probes (`:457, :458, :461`) genuinely exercise Origin CSRF (`403`), and `>= 400 && < 500` accurately enforces fail-closed rejection on `/api/wallets`.

---

## PASS (Verified Contract Criteria, Architecture & Independent Gates)

1. **Independent Quality Gates (All Executed & Passing on `777b20c`):**
   - `npm run typecheck` (`next typegen && tsc --noEmit`): **PASS** (0 errors; strict TypeScript with zero `any`, `@ts-ignore`, `@ts-expect-error` across `main..HEAD`).
   - `npm run lint` (`eslint .`): **PASS** (0 errors, 0 warnings).
   - `npm run test` (`vitest run`): **PASS** — **58 test files, 340 tests passed** (includes `webauthn.test.ts`, `rate-limit.test.ts`, `auth-passkey.test.ts`, `pentest-probe.test.ts`, `security-headers.test.ts`, `passkey-manager-card.test.tsx`, `sign-in-card-actions.test.tsx`, and `messages.test.ts`).
   - `npm run db:check` (`drizzle-kit check`): **PASS** (`Everything's fine`).
   - `npm audit --audit-level=high`: **PASS** (0 high/critical vulnerabilities; 1 low-severity transitive `minimatch` under `@typescript-eslint/typescript-estree`).
   - `npm run build` (`next build`): **PASS** (Next.js 16.4.6 Turbopack compiled cleanly, 16/16 static pages / all 28 routes built).
   - `npx playwright test --grep-invert "@requires-db"`: **PASS** — **7 passed** in `4.9s` (CI DB-free path verified).
   - `npm run test:e2e` (`playwright test`, iPhone 15 `390x844` Chromium): **PASS** — **11 passed** in `18.3s` (including all 4 `@requires-db` Passkey + Finance + Reconcile + Malicious Upload tests against live PostgreSQL, confirming `0004_passkey_table.sql` is applied).
   - `git status --short`: Clean working tree; strict role commit attribution and `@users.noreply.github.com` email verified across `4cddda7` (`ops-release`), `58237f4` (`dev-backend`), `777b20c` (`dev-frontend`).

2. **`AC-1` — Passkey Schema, Pure WebAuthn Domain, Better Auth Integration & Security Headers:**
   - `src/db/auth-schema.ts:78-96, 170` and `drizzle/0004_passkey_table.sql:1-17`: `passkey` table matches Better Auth v1.7 schema (`userId` FK `-> user.id ON DELETE CASCADE`, unique `credential_id`, `passkey_user_id_idx`) and Drizzle snapshot/journal (`drizzle/meta/0004_snapshot.json`, `_journal.json`).
   - `src/domain/webauthn.ts:1-48` + `src/domain/__tests__/webauthn.test.ts:1-100`: 100% pure TypeScript with zero upward imports and full branch coverage resolving `{ rpName: "maewsave", rpID, origin }` safely.
   - `src/domain/rate-limit.ts:25-51` + `src/lib/auth.ts:36-64, 158, 170-183, 311-320`: Mounts `passkey({ ...webAuthnConfig, registration: { requireSession: true } })` alongside `inviteOtpPlugin()` and `nextCookies()`, preserves `databaseHooks.user.create.before` Invite-Only enforcement and `DISABLED_AUTH_PATHS`, keeps in-memory rate limiting disabled (`rateLimit.enabled: false`) and `disableOriginCheck: false`, and enforces PostgreSQL `rate_limits` on `/passkey/*` (`PASSKEY_AUTH_IP`, `PASSKEY_REGISTER_IP`, `PASSKEY_MUTATION_IP` -> `429` + `X-Retry-After` + `Retry-After`). `src/lib/auth-client.ts:1-6` mounts `passkeyClient()`.
   - `src/lib/security-headers.ts:66-69`: Updates `Permissions-Policy` to permit same-origin WebAuthn (`publickey-credentials-create=(self), publickey-credentials-get=(self)`) while keeping `camera=(), microphone=(), geolocation=(), payment=(), usb=()` blocked and preserving nonce CSP, `DENY`, `nosniff`, `Referrer-Policy`, and HTTPS HSTS.

3. **`AC-2` — Settings `PasskeyManagerCard`, `/sign-in` Passkey CTA & Bilingual/Design Compliance:**
   - `src/components/settings/passkey-manager-card.tsx:399-632` + `src/app/(protected)/settings/page.tsx:36`: Uses solid opaque semantic tokens (`bg-surface`, `bg-elevated`, `border-border-subtle`, `bg-brand-accent`, `text-brand-accent-fg`, `text-status-*`), `#passkey-alias` at `text-base` (`>= 16px`), `min-h-11`/`min-h-12` (`>= 44px`) tap targets, `tabular-nums` Gregorian dates (`th-TH-u-ca-gregory` / `en-GB`), and all 4 UI states (Loading skeleton, Empty with `MaewsaveMark`, Error + Retry, Instant list update).
   - `src/components/auth/sign-in-card-actions.tsx:44-113, 302-324, 479-489`: Prominent `min-h-12` Passkey CTA handling unsupported WebAuthn, user cancellation, `429` retry-after, and generic failures without account enumeration.
   - `messages/en.json` & `messages/th.json`: 100% key parity verified by `src/i18n/__tests__/messages.test.ts`.

4. **`AC-3` / `AC-4` / `AC-5` — E2E Suite, DAST Probe, CI & Public Repo Hygiene:**
   - `playwright.config.ts:1-76` and `tests/e2e/{helpers/e2e-db.ts,security-guards.spec.ts,signin-passkey-mobile.spec.ts,finance-flows.spec.ts}` execute against real Next.js `next start` on iPhone 15 (`390x844`, `hasTouch: true`) with zero test backdoors in `src/` and clean `afterAll` user teardown.
   - `scripts/pentest-probe.ts:1-550` + `src/lib/__tests__/pentest-probe.test.ts:1-168` ready for local and live Vercel Preview URL verification (`npm run security:pentest`).
   - `package.json`, `package-lock.json`, `.gitignore`, `CHANGELOG.md`, `.github/workflows/ci.yml`: Install only `boss`-approved `@better-auth/passkey` (`^1.7.29`) and `@playwright/test` (`^1.65.2`), preserve existing CI job names (`Typecheck, Lint & Unit Tests`, `Gitleaks Secret Scanning`), and add `Playwright Mobile E2E` (`--grep-invert "@requires-db"`). Zero PII, secrets, high-entropy test literals, real bank names, or local paths in the diff.
