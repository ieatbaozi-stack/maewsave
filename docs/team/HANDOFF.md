# Cross-Harness Session Handoff (`docs/team/HANDOFF.md`)

> **Purpose:** Shared single handoff point between **Claude Code** (`CLAUDE.md` + `.claude/agents/`) and **Antigravity** (`AGENTS.md` + `.agents/agents/`). Read this file first when resuming work or switching harnesses due to usage limits.
> **Public Repo Rule:** Keep strictly factual. ZERO secrets, API keys, PII, local machine paths, personal emails, or unfixed security vulnerability details.

---

## 1. Current State Snapshot
- **Last Updated:** `2026-12-07`
- **Last Active Harness:** `Antigravity`
- **Main Branch HEAD:** `9877f40` (PR #25 merged — `P4_2`: Initial iPhone E-Slip Upload Support & Gemini Quick-Parse Tuning)
- **Active Feature Branch:** `fix/gemini-3-5-flash-lite` (Ready for PR / Pending `boss` Merge — branched from `main` @ `9877f40`: contract `400ce4b`, backend `912af27`, frontend `b686d2b`, Tech Lead `098da7d`, QA `a317911`, doc-sync `e5cdf2f` + final `PROGRESS.md`/`HANDOFF.md` sync)
- **Open PRs:** None currently open (`PR #25` merged as `9877f40`); `fix/gemini-3-5-flash-lite` is Ready for PR to `main` (Dependabot version-update PRs silenced via `open-pull-requests-limit: 0`, Security Updates active)
- **External Env Note:** Vercel Function Region aligned to `sin1` (Singapore) in `vercel.json` to match Neon PostgreSQL (`ap-southeast-1`). `CRON_SECRET` is configured since Phase 0; iOS Web Push uses `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (`mailto:...`); `GEMINI_API_KEY` on Vercel is optional for live Gemini AI Quick Input & PDF/Screenshot/AI-column fallback from Phase 3 (deterministic `.csv` reconciliation works without `GEMINI_API_KEY`), and `GEMINI_MODEL` is optional (defaults to `"gemini-3.5-flash-lite"` when unset, validated against `/^[a-zA-Z0-9._-]{1,80}$/`); `WEBAUTHN_RP_ID` and `WEBAUTHN_ORIGIN` are optional on Vercel if using a custom domain (by default `src/domain/webauthn.ts` falls back cleanly from `BETTER_AUTH_URL`).

## 2. Completed Phases (0–4.2) & Ready for PR (`P4_2 (Amendment)`)
- **PR #4** (`f366bdd`) — Phase 0: Foundation, Passwordless Invite-Only Auth (Google + 6-digit Email OTP + Account Linking), Super Admin `404`, Multi-user isolation, CI/CodeQL/Gitleaks.
- **PR #5** (`c94264f`) — Phase 1: Core Ledger, Virtual Wallets, Categories & Billing Cycles (Tab 1).
- **PR #6** (`2fd036a`) — Initial Multi-Agent Team & Governance setup.
- **PR #14** (`0212635`) — Phase 1.5: Emerald Jade Ambient UI Polish (`AnimatedGradientBackground` with hydration-safe `usePrefersReducedMotion`) + Dependabot security-only policy + CodeQL `v4.39.5` SHA pin + `framer-motion`.
- **PR #15** (`19cad67`) — Dual-Harness Team Setup: Claude Code primary (`.claude/agents/*.md`, `CLAUDE.md`) + Antigravity thin wrappers (`.agents/agents/*.md`, `session-handoff` skill) + `docs/team/HANDOFF.md` + `README.md` + `CHANGELOG.md`.
- **PR #16** (`395cbf3`) — Phase 1.6: App-Wide Emerald Jade Ambient Theme (`AppShell`), animated `FatCatLoader` with `AnimatePresence`, `PageTransition`, hydration-safe `BottomSheet` body portal, and CSS color allowlist hardening.
- **PR #17** (`3656f4a`) — Hardened Fast CI Gates (~56s): `npm ci --ignore-scripts`, `npm audit --audit-level=high`, `npm run db:check`, `npm run build`, PR-only concurrency cancellation, preserving exact `Protect main` required check names.
- **PR #18** (`b7cc350`) — Phase 1.7 (`P1_7_CONTRACT.md`): Fast Tab Navigation & Neon HTTP Batch Optimization (`React.cache()` RSC session dedup, encrypted JWE `session.cookieCache`, live PostgreSQL checks on API/`/api/session`/Super Admin, `db.batch([...])` single-round-trip reads in `getLedgerOverview` & `getSettingsOverview`, `experimental.staleTimes.dynamic = 30`, `"regions": ["sin1"]`, post-mutation `router.refresh()`, sign-out cache clear, and full-document `/admin/invites` boundary).
- **PR #19** (`ea257ef`) — Phase 1.8 (`P1_8_CONTRACT.md`): iOS PWA Numeric Input UI Stability Fix (`overflow-x: clip`, `overscroll-behavior-y: none`, `100svh`, true iOS `position: fixed` scroll-lock + `visualViewport` bounds sync in `BottomSheet`, opacity-only `SignInAmbientShell`, `type="text" inputMode="numeric"` in `WalletsManager`).
- **PR #20** (`85e7f5f`) — Phase 2 (`P2_CONTRACT.md`): Smart Reminder & Recurring (`last_reminded_date` additive migration, pure `src/domain/recurring.ts` with day-31 recovery & leap-year handling, `/api/recurring/**` CRUD with non-retroactive price updates, atomic single-statement PostgreSQL CTE `[Mark as Paid]` & `/api/cron/recurring` with constant-time `CRON_SECRET`, `web-push` + `/api/push/**` with SSRF/key validation & `404`/`410` cleanup, `public/sw.js` with exact origin check & `no-cache` headers, Tab 2 `/bills` UI, Tab 1 upcoming manual-bill alert in `MiniSummaryWidget`, Settings `PushNotificationsCard`, and 100% TH/EN key parity).
- **PR #21** (`f0b8838`) — Zero Manual Handoff Governance: codified Zero Manual Handoff + automatic `npm run db:migrate` and CI closure before PR handoff across `TEAM.md`, `CLAUDE.md`, `AGENTS.md`, `.claude/agents/dev-backend.md`, and `.agents/skills/pre-pr-gate/SKILL.md`.
- **PR #22** (`d2fcf50`) — Phase 3 (`P3_CONTRACT.md`): AI Quick Input & Statement Reconciliation (`unpdf@^2.2.3`, pure `file-validation.ts` / `statement-parser.ts` / `reconciliation.ts`, Gemini REST structured output + `<UNTRUSTED_DATA>` delimiter + `503 AI_NOT_CONFIGURED` fallback, `POST /api/ai/parse`, RAM-only `POST /api/reconcile/parse` & Neon HTTP `db.batch([...])` `/confirm`, client Canvas image compression, Tab 1 `QuickInputBar` + Optimistic Save `[Edit]`/`[Undo]`, `/reconcile` `max-w-4xl` desktop review, TH/EN 100% key parity, 53 files / 309 tests).
- **PR #23** (`727a26c`) — Phase 4 (`P4_CONTRACT.md`): Hardening, Passkey (Face ID), Playwright Mobile E2E & Pen-Test (`@better-auth/passkey@^1.7.29`, `@playwright/test@^1.65.2`, `drizzle/0004_passkey_table.sql` migrated, pure `src/domain/webauthn.ts`, Better Auth `passkey()` + PostgreSQL `rate_limits` on `/passkey/*` + same-origin WebAuthn `Permissions-Policy`, Settings `PasskeyManagerCard` + `/sign-in` Passkey CTA with TH/EN 100% parity, `playwright.config.ts` + `tests/e2e/*.spec.ts` iPhone 15 `390x844` E2E suite, `scripts/pentest-probe.ts`, and `.github/workflows/ci.yml` `Playwright Mobile E2E` job).
- **PR #24** (`40b70f0`) — `P4_1` (`P4_1_CONTRACT.md`): Neon DB Batch Latency & Passkey UX Optimization Polish (batched ownership validation in `createTransaction` & `updateTransaction` via single `db.batch([...])` round-trip, `buildPushSubscriptionCountQuery` + `buildPushStatusFromCount` folded into `getSettingsOverview` single `db.batch([...])` call removing `/settings` extra DB round-trip, `PasskeyManagerCard` `{ silent: true }` refresh eliminating post-mutation skeleton flash + `403 SESSION_NOT_FRESH` localized error `passkeySessionNotFreshError`, `SignInCardActions` Passkey CTA OTP concurrency guard `isRequestingOtp || isVerifyingOtp`, and 100% TH/EN key parity).
- **PR #25** (`9877f40`) — `P4_2` (`P4_2_CONTRACT.md`, merged from `fix/iphone-slip-ai-parse`): Initial iPhone E-Slip Upload Support & Gemini Quick-Parse Tuning (WebP `RIFF....WEBP` + HEIC/HEIF ISO BMFF `ftyp` Magic Bytes validation and `.jfif` JPEG mapping in `src/domain/file-validation.ts`, `maxDuration = 60` on `/api/ai/parse` & `/api/reconcile/parse`, `429` -> `RATE_LIMITED` mapping, passthrough JPEG filename normalization in `image-compression.ts`, expanded `QuickInputBar` iPhone image picker, dedicated `INVALID_FILE_TYPE`/`AI_PROVIDER_ERROR` TH/EN alerts, and 100% TH/EN key parity).
- **Ready for PR / Pending `boss` Merge (`fix/gemini-3-5-flash-lite`)** — `P4_2 (Amendment)` (`P4_2_CONTRACT.md` amended): Gemini 3.5 Flash-Lite Migration, Safe Diagnostics & iPhone Reconcile Picker (`DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"` + optional `GEMINI_MODEL` env validated against `/^[a-zA-Z0-9._-]{1,80}$/`, `thinkingConfig: { thinkingLevel: "MINIMAL" }` without deprecated `temperature`/`thinkingBudget`, Thai e-slip prompt rules for payee/memo & 2/4-digit BE-to-CE dates, sanitized non-PII `UPSTREAM_*` diagnostic codes (`detail`) via `FinanceServiceError`/`mapFinanceErrorToResponse`, expanded `ReconcileView` WebP/HEIC/HEIF picker, `QuickInputBar` sanitized `detail` diagnostic tags, and 100% TH/EN key parity; `59` test files / `363` tests).

## 3. Verified Baseline on `fix/gemini-3-5-flash-lite` (code `912af27` + `b686d2b`, Tech Lead `098da7d`, QA `a317911`)
- `npm run typecheck`: PASS (`0 errors`)
- `npm run lint`: PASS (`0 errors, 0 warnings`)
- `npm run test`: PASS (`59` test files, `363` tests)
- `npm run build`: PASS (`Next.js 16.4.6 Turbopack, 16/16 static pages, 28 routes`)
- `npx playwright test --grep-invert "@requires-db"`: PASS (`7/7` DB-free CI E2E tests in `5.5s` on iPhone 15 `390x844` Chromium)
- `tech-lead` Review: `APPROVE WITH NOTES` (`docs/reviews/P4_2-review.md` @ `098da7d` — 0 `CRITICAL`, 0 `HIGH`, 0 `MEDIUM`; 3 non-blocking `LOW` notes)
- `qa-reviewer` Audit: `PASS` (`docs/reports/qa-P4_2.md` @ `a317911` — 0 `CRITICAL`, 0 `HIGH`, 0 `MEDIUM`; 1 non-blocking `LOW` note group)
- `security-auditor` Audit: `PASS` (`0 CRITICAL`, `0 HIGH`, `0 MEDIUM`)

## 4. Immediate Next Queue (`P4_2 (Amendment)` → PR & Merge Readiness)
1. **Follow-up PR (`fix/gemini-3-5-flash-lite` → `main`):**
   - Main pushes `fix/gemini-3-5-flash-lite`, opens the follow-up PR (`P4_2 (Amendment)`), confirms green CI/CodeQL/Gitleaks/Playwright E2E checks, and stops for `boss` review/merge.
2. **Post-Merge:**
   - All Roadmap phases (0 through 4) plus `P4_1` optimization polish, `P4_2` (PR #25 merged), and `P4_2 (Amendment)` Gemini 3.5 Flash-Lite migration + safe diagnostics fix are complete once `boss` reviews and merges the `fix/gemini-3-5-flash-lite` PR.

## 5. Resume Protocol for Next Session (Claude Code or Antigravity)
1. Run `git status -sb`, `git log --oneline -n 5`, and `gh pr list --state open` to confirm state (`main` @ `9877f40` + `fix/gemini-3-5-flash-lite` PR status).
2. Read `docs/team/HANDOFF.md` and `docs/team/PROGRESS.md` (plus `docs/contracts/P4_2_CONTRACT.md`, `docs/reviews/P4_2-review.md`, and `docs/reports/qa-P4_2.md` as needed).
3. Never commit or push directly to `main`; follow `1 Contract = 1 Branch = 1 PR` and the full `Dev → Tech Lead → QA ∥ Security → Secretary → Main Verify → PR → STOP` gate loop.
4. Update this file (`docs/team/HANDOFF.md`) before ending the session or switching harnesses.
