# Cross-Harness Session Handoff (`docs/team/HANDOFF.md`)

> **Purpose:** Shared single handoff point between **Claude Code** (`CLAUDE.md` + `.claude/agents/`) and **Antigravity** (`AGENTS.md` + `.agents/agents/`). Read this file first when resuming work or switching harnesses due to usage limits.
> **Public Repo Rule:** Keep strictly factual. ZERO secrets, API keys, PII, local machine paths, personal emails, or unfixed security vulnerability details.

---

## 1. Current State Snapshot
- **Last Updated:** `2026-12-06`
- **Last Active Harness:** `Antigravity`
- **Main Branch HEAD:** `b7cc350` (PR #14, PR #15, PR #16, PR #17, and PR #18 all merged cleanly!)
- **Active Feature Branch:** `fix/p1-8-numeric-input-stability` (`eed3081` code, `1c3f0b6` QA — `P1_8` implemented and verified across all gates; Ready for PR, pending `boss` merge & physical iPhone PWA check)
- **Open PRs:** Ready for `P1_8` PR (`fix/p1-8-numeric-input-stability` → `main`); `0` open PRs prior to Main opening the `P1_8` PR (Dependabot version-update PRs silenced via `open-pull-requests-limit: 0`, Security Updates active)
- **External Env Note:** Vercel Function Region aligned to `sin1` (Singapore) in `vercel.json` to match Neon PostgreSQL (`ap-southeast-1`).

## 2. Recently Completed & Ready for PR
- **PR #4** (`f366bdd`) — Phase 0: Foundation, Passwordless Invite-Only Auth (Google + 6-digit Email OTP + Account Linking), Super Admin `404`, Multi-user isolation, CI/CodeQL/Gitleaks.
- **PR #5** (`c94264f`) — Phase 1: Core Ledger, Virtual Wallets, Categories & Billing Cycles (Tab 1).
- **PR #6** (`2fd036a`) — Initial Multi-Agent Team & Governance setup.
- **PR #14** (`0212635`) — Phase 1.5: Emerald Jade Ambient UI Polish (`AnimatedGradientBackground` with hydration-safe `usePrefersReducedMotion`) + Dependabot security-only policy + CodeQL `v4.39.5` SHA pin + `framer-motion`.
- **PR #15** (`19cad67`) — Dual-Harness Team Setup: Claude Code primary (`.claude/agents/*.md`, `CLAUDE.md`) + Antigravity thin wrappers (`.agents/agents/*.md`, `session-handoff` skill) + `docs/team/HANDOFF.md` + `README.md` + `CHANGELOG.md`.
- **PR #16** (`395cbf3`) — Phase 1.6: App-Wide Emerald Jade Ambient Theme (`AppShell`), animated `FatCatLoader` with `AnimatePresence`, `PageTransition`, hydration-safe `BottomSheet` body portal, and CSS color allowlist hardening.
- **PR #17** (`3656f4a`) — Hardened Fast CI Gates (~56s): `npm ci --ignore-scripts`, `npm audit --audit-level=high`, `npm run db:check`, `npm run build`, PR-only concurrency cancellation, preserving exact `Protect main` required check names.
- **PR #18** (`b7cc350`) — Phase 1.7 (`P1_7_CONTRACT.md`): Fast Tab Navigation & Neon HTTP Batch Optimization (`React.cache()` RSC session dedup, encrypted JWE `session.cookieCache`, live PostgreSQL checks on API/`/api/session`/Super Admin, `db.batch([...])` single-round-trip reads in `getLedgerOverview` & `getSettingsOverview`, `experimental.staleTimes.dynamic = 30`, `"regions": ["sin1"]`, post-mutation `router.refresh()`, sign-out cache clear, and full-document `/admin/invites` boundary).
- **Ready for PR (`fix/p1-8-numeric-input-stability` @ `eed3081`, QA `1c3f0b6`)** — Phase 1.8 (`P1_8_CONTRACT.md`): iOS PWA Numeric Input UI Stability Fix (`overflow-x: clip`, `overscroll-behavior-y: none`, and `100svh` in `src/app/globals.css` & `AppShell`; true iOS `position: fixed` body scroll-lock + DOM-ref `visualViewport` bounds sync via `computeBottomSheetViewportBounds` + `{ preventScroll: true }` + `overscroll-contain` + removal of idle `transition-transform` in `BottomSheet`; decoupled `fixed inset-0 -z-10` ambient layer + opacity-only `getSignInCardMotion` in `SignInAmbientShell`; `type="text" inputMode="numeric"` + `sanitizeDayDigitsInput` in `WalletsManager`; numeric input attribute verification across `TransactionSheet` and `SignInCardActions`; plus Vitest coverage expanding to 34 files / 200 tests).

## 3. Verified Baseline on `fix/p1-8-numeric-input-stability` (`eed3081` / `1c3f0b6`)
- `npm run typecheck`: PASS (`0 errors`)
- `npm run lint`: PASS (`0 errors, 0 warnings`)
- `npm run test`: PASS (`34 files, 200 tests`)
- `npm run db:check`: PASS (`drizzle-kit check`)
- `npm run build`: PASS (`Next.js 16.4.6 Turbopack, 9/9 static pages`)
- `npm audit --audit-level=high`: PASS (`0 high/critical vulnerabilities`)
- `tech-lead` Review: `APPROVE WITH NOTES` (`docs/reviews/P1_8-review.md` — 0 `CRITICAL`, 0 `HIGH`, 0 `MEDIUM`)
- `qa-reviewer` Audit: `PASS` (`docs/reports/qa-P1_8.md` — 0 `CRITICAL`, 0 `HIGH`, 0 `MEDIUM`)
- `security-auditor` Audit: `PASS` (`0 CRITICAL`, `0 HIGH`, `0 MEDIUM`, `0 LOW`)

## 4. Immediate Next Queue (`P1_8` PR → Phase 2)
1. **Immediate Action (`P1_8` — PR on `fix/p1-8-numeric-input-stability` → `main`):**
   - Main pushes `fix/p1-8-numeric-input-stability`, opens the `P1_8` PR, waits for GitHub Actions CI checks to turn green, and **STOPS** for `boss` manual review/merge and physical iPhone PWA check.
2. **Next Feature Phase (`Phase 2` — `P2_CONTRACT.md` — `feat/phase-2-recurring`):**
   - After the `P1_8` PR is merged by `boss` and physical iPhone PWA check passes, draft `docs/contracts/P2_CONTRACT.md` for Smart Reminder & Recurring (Tab 2): `recurring_rules` CRUD (`MONTHLY`/`YEARLY`, `AUTO_CHARGE`/`MANUAL_PAY`, non-retroactive price updates), `/api/cron/recurring`, iOS Web Push (`push_subscriptions` — requires explicit `boss` approval before installing `web-push`), and `[Mark as Paid]`.

## 5. Resume Protocol for Next Session (Claude Code or Antigravity)
1. Run `git status -sb`, `git log --oneline -n 5`, and `gh pr list --state open` to confirm state (`P1_8` PR status / `main` merge status).
2. Read `docs/team/HANDOFF.md` and `docs/team/PROGRESS.md` (and `docs/contracts/P2_CONTRACT.md` once drafted/approved).
3. Never commit or push directly to `main`; follow `1 Contract = 1 Branch = 1 PR` and the full `Dev → Tech Lead → QA ∥ Security → Secretary → Main Verify → PR → STOP` gate loop.
4. Update this file (`docs/team/HANDOFF.md`) before ending the session or switching harnesses.
