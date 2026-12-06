# Contract: `P4` — Hardening, Passkey (Face ID), Playwright E2E & Pen-Test

- **Status:** `DRAFT` *(awaiting `boss` approval + dependency sign-off for `@better-auth/passkey` and `@playwright/test`)*
- **Roadmap Alignment:** `docs/ROADMAP.md` — Phase 4 (Hardening, Passkey, E2E & Pen-Test)
- **Branch:** `feat/phase-4-hardening` (branched from `main` @ `d2fcf50`)
- **Owner (Orchestrator):** Main
- **Assigned Roles:** *(per `.agents/MODEL_ROUTING.md` Full-Stack + Hardening Matrix)*
  - [ ] `architect` *(design decisions documented below; uses existing `WEBAUTHN_RP_ID`/`WEBAUTHN_ORIGIN` and adds Better Auth `passkey` table)*
  - [x] `ops-release` *(for `boss`-approved `@better-auth/passkey` + `@playwright/test` install, `ci.yml` E2E integration keeping Branch Ruleset job names intact, `CHANGELOG.md`)*
  - [x] `dev-backend` *(Passkey Drizzle schema + migration + live `npm run db:migrate`, `src/domain/webauthn.ts`, Better Auth Passkey plugin + DB rate limits, security/pen-test verification script)*
  - [x] `dev-frontend` *(Settings `PasskeyManagerCard`, `/sign-in` Passkey login CTA, TH/EN i18n parity, iPhone 15 viewport Playwright E2E suite in `tests/e2e/`)*
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer` *(E2E & ROADMAP DoD audit + Pen-Test/DAST checklist verification)*
  - [x] `security-auditor` *(Mandatory — WebAuthn origin/RP ID binding, Invite-Only preservation, Passkey rate limiting, CSP/Permissions-Policy, CI/Supply-Chain & Zero-Backdoor E2E verification)*
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Enable phishing-resistant Passwordless Passkey (Face ID / Touch ID on iOS PWA) authentication backed by Better Auth Official Passkey Plugin, deliver an automated iPhone-viewport Playwright E2E suite, and verify production readiness via GitHub Security, automated DAST/HTTP security probing, and the Phase 4 Manual Pen-Test Checklist.

### In Scope
1. **Better Auth Official Passkey Schema & Backend Hardening (`dev-backend` — `src/db/auth-schema.ts`, `drizzle/0004_*.sql`, `src/domain/webauthn.ts`, `src/domain/rate-limit.ts`, `src/lib/auth.ts`, `src/lib/auth-client.ts`, `src/lib/security-headers.ts`):**
   - **Passkey Table & Migration (`src/db/auth-schema.ts` + `drizzle/`):**
     - Add Better Auth v1.7 Drizzle `passkey` table (`id`, `name`, `publicKey`, `userId` FK `-> user.id ON DELETE CASCADE`, `credentialID` unique/indexed, `counter`, `deviceType`, `backedUp`, `transports`, `createdAt`, `aaguid`).
     - Generate Drizzle migration cleanly, pass `npm run db:check`, and apply `npm run db:migrate` to the configured DB before PR (Zero Manual Handoff).
   - **Pure WebAuthn Config Domain (`src/domain/webauthn.ts` + 100% Vitest unit tests):**
     - Resolve `{ rpName: "maewsave", rpID, origin }` deterministically from `WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGIN`, and `BETTER_AUTH_URL` without throwing or leaking secrets, supporting single production origins cleanly and safely.
   - **Better Auth Server & Client Integration (`src/lib/auth.ts`, `src/lib/auth-client.ts`):**
     - Mount official `passkey({ rpID, rpName, origin })` from `@better-auth/passkey` alongside `inviteOtpPlugin()` and `nextCookies()`, and `passkeyClient()` in `authClient`.
     - Preserve Invite-Only invariant: Passkey sign-in ONLY authenticates existing users who already passed `databaseHooks.user.create.before`; registering a Passkey requires a verified active session (`userId`-scoped).
     - Enforce PostgreSQL-backed rate limits in `src/lib/auth.ts` (`hooks.before`) on `/passkey/*` endpoints (`PASSKEY_CHALLENGE_IP`, `PASSKEY_AUTH_IP`, `PASSKEY_MUTATION_IP` returning `429` + `X-Retry-After`), keeping Better Auth's in-memory limiter disabled.
   - **Security Headers Parity (`src/lib/security-headers.ts`):**
     - Ensure `Permissions-Policy` permits same-origin WebAuthn (`publickey-credentials-create=(self), publickey-credentials-get=(self)`) while keeping `camera=(), microphone=(), geolocation=(), payment=(), usb=()` blocked, and preserve per-request nonce CSP + HSTS + `nosniff` + `DENY`.
2. **Passkey UI & iOS PWA Settings / Sign-In (`dev-frontend` — `src/components/settings/passkey-manager-card.tsx`, `src/app/(protected)/settings/page.tsx`, `src/components/auth/sign-in-card-actions.tsx`, `messages/{th,en}.json`):**
   - **Settings Passkey Card (`PasskeyManagerCard`):**
     - Integrated into `SettingsPage` (`#passkey-settings`) using `docs/DESIGN.md` solid opaque semantic surface tokens (`bg-surface`, `bg-elevated`), 4px/8px spacing, `tabular-nums` timestamps, `>= 16px` alias input, `>= 44px` tap targets, and all 4 UI states (Loading, Empty, Error + Retry, Instant list refresh).
     - Detects browser WebAuthn support gracefully (`typeof PublicKeyCredential !== "undefined"`), supports registering a new Face ID / Passkey with optional device alias (`authClient.passkey.addPasskey`) and deleting registered passkeys (`authClient.passkey.deletePasskey`) with user feedback.
   - **Sign-In Passkey CTA (`SignInCardActions`):**
     - Prominent thumb-friendly `"Sign in with Passkey / Face ID"` button (`min-h-12`) calling `authClient.signIn.passkey(...)`, handling WebAuthn cancellation/unsupported browsers/rate-limit `429` gracefully in TH/EN without account enumeration.
   - **Bilingual Parity:** 100% key parity across `messages/th.json` and `messages/en.json`; zero hardcoded UI strings.
3. **Playwright E2E Suite (iPhone Viewport) & Zero-Backdoor Security/Pen-Test Verification (`dev-frontend`, `dev-backend`, `ops-release`, `qa-reviewer`):**
   - **Playwright Config & Mobile Specs (`playwright.config.ts`, `tests/e2e/**`):**
     - Configure Playwright for **iPhone 15 Mobile Viewport** (`devices["iPhone 15"]` — `390x844`, `hasTouch: true`), running cleanly against a real production Next.js server (`npm run start`) with zero test backdoors in `src/`.
     - Implement E2E specs covering all `docs/ROADMAP.md` Phase 4 journeys:
       1. `security-guards.spec.ts`: Auth bypass protections (`/`, `/bills`, `/reconcile`, `/settings` redirect to `/sign-in`; `/admin/invites` & `/api/admin/*` return `404`; `/api/wallets`, `/api/transactions`, `/api/ai/parse`, `/api/reconcile/*`, `/api/recurring`, `/api/push/*`, `/api/cron/*` unauthenticated return `401`), plus HTTP security headers (`CSP`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, no `X-Powered-By`).
       2. `signin-passkey-mobile.spec.ts`: iPhone viewport ergonomics on `/sign-in` (zero horizontal overflow, `>= 16px` inputs, `>= 44px` buttons, `#invite=` hash fragment read + immediate URL strip, WebAuthn Passkey ceremony smoke test using Chromium CDP Virtual Authenticator).
       3. `ledger-reconcile-mobile.spec.ts`: iPhone viewport end-to-end financial journeys (**Auth -> Quick Input -> Credit Card Transfer without expense double-counting -> Statement Reconcile CSV upload -> `MATCHED`/`POSSIBLE_MATCH`/`NEW` -> Confirm -> Malicious `.svg`/fake `.pdf` upload -> `400`**), runnable against a real DB (`E2E_DATABASE_URL` / disposable user cleanup in `afterAll`) and cleanly gated/documented for DB-less CI vs full local/Preview runs.
   - **Automated Pen-Test & DAST Verification (`scripts/pentest-probe.ts`, `package.json`, CI):**
     - Add `npm run security:pentest` CLI probe targeting localhost or a live Vercel Preview URL (`--url https://...`) to assert unauthenticated `401`/`404` responses, security headers, CORS/Origin enforcement on state-changing auth/finance endpoints, and absence of sensitive stack/secret leaks in error payloads.
     - Audit GitHub Security features (`Branch Ruleset`, `CodeQL`, `Secret Scanning`, `Push Protection`, `Dependabot`), run DAST / Pen-Test verification against the live Vercel Preview URL once PR is deployed, and archive verified results in `docs/reports/qa-P4.md` & `docs/reports/2026-12-06.md` (strictly zero unfixed vulnerability details in tracked files).
4. **Ops & CI (`ops-release` + `secretary`):**
   - Install `boss`-approved `@better-auth/passkey` (`^1.7.29`, MIT) and `@playwright/test` (`^1.65.2`, Apache-2.0); verify `npm audit --audit-level=high`.
   - Add `test:e2e` and `security:pentest` scripts in `package.json`; integrate headless Playwright E2E checks cleanly into `.github/workflows/ci.yml` while keeping existing required Branch Ruleset check names unchanged.
   - Update `CHANGELOG.md`, `docs/ROADMAP.md`, `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, and daily report.

### Out of Scope (Explicit Non-Goals)
- Weakening Invite-Only signup, adding authentication test bypasses in `src/`, or skipping `session.userId` ownership checks for E2E convenience.
- Writing any unfixed security vulnerability details, PoC exploits, secrets, or real personal/bank data into tracked repository files.
- Unrelated Phase 1–3 UI redesigns outside Settings Passkey Card and `/sign-in` Passkey CTA.
- Merging the PR, creating release tags, or running production Vercel CLI deployments (user merges PR manually).

---

## 2. Dependency Approval Check
- **New npm packages required?** `Yes` — requires explicit `boss` approval before installation:
  1. `@better-auth/passkey` *(dependencies — MIT license, `^1.7.29`; official Better Auth WebAuthn / Face ID plugin matching installed `better-auth@1.7.29`)*
  2. `@playwright/test` *(devDependencies — Apache-2.0 license, `^1.65.2`; official iPhone viewport mobile E2E testing & WebAuthn virtual authenticator runner)*

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `ops-release` | `package.json`, `package-lock.json` *(after `boss` approval)*, `.github/workflows/ci.yml`, `CHANGELOG.md` | Install `@better-auth/passkey` & `@playwright/test`, add `test:e2e` & `security:pentest` scripts, verify `npm audit --audit-level=high`, run CI Playwright E2E cleanly while preserving Branch Ruleset job names, update `CHANGELOG.md` |
| `dev-backend` | `src/db/auth-schema.ts`, `drizzle/0004_*.sql`, `src/domain/webauthn.ts`, `src/domain/rate-limit.ts`, `src/domain/__tests__/webauthn.test.ts`, `src/lib/auth.ts`, `src/lib/auth-client.ts`, `src/lib/security-headers.ts`, `scripts/pentest-probe.ts`, API/lib tests | Add `passkey` Drizzle schema + migration (`db:check` & `db:migrate`), pure `webauthn.ts` domain + unit tests, mount Better Auth Passkey plugin + rate limiting + `Permissions-Policy`, write `pentest-probe.ts` & Vitest coverage |
| `dev-frontend` | `src/components/settings/passkey-manager-card.tsx`, `src/app/(protected)/settings/page.tsx`, `src/components/auth/sign-in-card-actions.tsx`, `messages/{th,en}.json`, `playwright.config.ts`, `tests/e2e/**`, UI/i18n unit tests | Build `PasskeyManagerCard` in Settings + `/sign-in` Passkey CTA + TH/EN parity + Vitest UI tests, configure `playwright.config.ts` (`iPhone 15`) and implement `tests/e2e/*.spec.ts` |
| `qa-reviewer` | `docs/reports/qa-P4.md` | Verify Contract AC-1–AC-5, Playwright iPhone E2E pass, Preview URL Pen-Test/DAST checklist, i18n parity, and `P1_8` ergonomics |
| `security-auditor` | *(read-only chat verdict)* | Audit Passkey WebAuthn config, Invite-Only integrity, rate limiting, E2E isolation, DAST/Pen-Test compliance, CI supply chain, Zero PII/Secrets |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/ROADMAP.md`, `docs/reports/2026-12-06.md` | Sync Phase 4 completion baseline and daily report |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `src/db/auth-schema.ts` defines Better Auth `passkey` table + `drizzle/` migration passes `npm run db:check` and is applied via `npm run db:migrate`; `src/domain/webauthn.ts` has 100% Vitest coverage; `passkey()` and `passkeyClient()` work cleanly without bypassing Invite-Only signup or session ownership and enforce PostgreSQL DB rate limits on `/passkey/*` | Vitest (`webauthn.test.ts`, auth tests) + `npm run db:check` + `npm run db:migrate` |
| AC-2 | Settings `PasskeyManagerCard` (list, register Face ID/Passkey with optional alias, delete, unsupported WebAuthn fallback, all 4 UI states) and `/sign-in` Passkey sign-in CTA strictly follow `docs/DESIGN.md`, `>= 16px` inputs, `>= 44px` tap targets, `tabular-nums`, and 100% `messages/{th,en}.json` parity | Vitest UI/i18n tests + `qa-reviewer` |
| AC-3 | Playwright E2E suite (`playwright.config.ts` iPhone 15 `390x844` viewport) executes cleanly with zero `src/` backdoors, verifying auth guards (`401`/`404`), security headers, `/sign-in` `#invite=` & CDP virtual authenticator WebAuthn flow, and mobile financial flows (Quick Input, Transfer non-double-counting, Reconcile CSV confirm, malicious upload `400`) | `npm run test:e2e` (Chromium Mobile iPhone 15) + CI E2E |
| AC-4 | GitHub Security posture (`CodeQL`, `Gitleaks`, Push Protection, Dependabot, `Protect main` ruleset), automated HTTP/DAST security probes (`npm run security:pentest` against local build + Vercel Preview URL), and the Manual Pen-Test Checklist pass with zero `CRITICAL`/`HIGH`/`MEDIUM` findings | `security-auditor` + `qa-reviewer` + `pentest-probe.ts` against local & Preview URL |
| AC-5 | Zero PII/secrets/unfixed findings/real bank names in tracked files; all mechanical gates (`typecheck`, `lint`, `test`, `db:check`, `build`, `npm audit --audit-level=high`, Playwright E2E) pass and GitHub CI + Vercel Preview are 100% green | Dev Handoff Certificates + `tech-lead` + `qa-reviewer` ∥ `security-auditor` + Main + GitHub CI |

---

## 5. Non-Negotiable Compliance Checklist
- [ ] Money stored & calculated strictly as `BIGINT` / integer satang (zero floats)
- [ ] `src/domain/` pure TypeScript with 100% unit test coverage
- [ ] Neon HTTP driver compatible (no interactive `db.transaction()`)
- [ ] Zero-Trust `session.userId` scoping, Origin CSRF, DB rate limiting, Zod validation, Invite-Only preserved
- [ ] Zero-File Storage (RAM `Buffer` + Magic Bytes + `< 4.5MB`) & zero test backdoors in `src/`
- [ ] `docs/DESIGN.md` semantic tokens only, 4px/8px grid, `tabular-nums`, `>= 16px` inputs, `>= 44px` tap targets, all 4 UI states
- [ ] TH/EN `messages/{th,en}.json` 100% key parity (zero hardcoded UI strings)
- [ ] Public Repo Hygiene: zero PII, secrets, local paths, unfixed vulnerabilities, or real bank/insurance brand names

---

## 6. Gate Plan & Sign-Off
1. `boss` approves `docs/contracts/P4_CONTRACT.md` **AND** approves installing `@better-auth/passkey` (`^1.7.29`, MIT) and `@playwright/test` (`^1.65.2`, Apache-2.0).
2. `ops-release` installs dependencies + updates `package.json`/`CHANGELOG.md`.
3. `dev-backend` & `dev-frontend` implement schema + migration (`db:migrate`), Passkey integration, Settings/Sign-In UI, Playwright E2E suite, and `pentest-probe.ts`, returning Handoff Certificates.
4. Main runs mechanical gates independently (`typecheck`, `lint`, `test`, `db:check`, `build`, `test:e2e`).
5. `tech-lead` reviews diff → `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P4-review.md`).
6. `qa-reviewer` ∥ `security-auditor` verify all AC + GitHub Security + Pen-Test/DAST checklist with 0 `CRITICAL`/`HIGH`/`MEDIUM`.
7. `secretary` syncs `PROGRESS.md`, `HANDOFF.md`, `ROADMAP.md`, and daily report.
8. Main pushes `feat/phase-4-hardening`, opens PR, verifies **green CI + live Vercel Preview Pen-Test/DAST probe**, then **STOP** for `boss` review & merge.
