# Cross-Harness Session Handoff (`docs/team/HANDOFF.md`)

> **Purpose:** Shared single handoff point between **Claude Code** (`CLAUDE.md` + `.claude/agents/`) and **Antigravity** (`AGENTS.md` + `.agents/agents/`). Read this file first when resuming work or switching harnesses due to usage limits.
> **Public Repo Rule:** Keep strictly factual. ZERO secrets, API keys, PII, local machine paths, personal emails, or unfixed security vulnerability details.

---

## 1. Current State Snapshot
- **Last Updated:** `2026-12-06`
- **Last Active Harness:** `Antigravity`
- **Main Branch HEAD:** `ea257ef` (PR #14, PR #15, PR #16, PR #17, PR #18, and PR #19 all merged cleanly!)
- **Active Feature Branch:** `feat/phase-2-recurring` (`fce0a2c` latest code/SW fix, `6925a70` backend security hardening, `61a20d8` QA, `6ca25a5` Tech Lead — `P2` implemented and verified across all gates; Ready for PR, pending `boss` merge)
- **Open PRs:** Ready for `P2` PR (`feat/phase-2-recurring` → `main`); `0` open PRs prior to Main opening the `P2` PR (Dependabot version-update PRs silenced via `open-pull-requests-limit: 0`, Security Updates active)
- **External Env Note:** Vercel Function Region aligned to `sin1` (Singapore) in `vercel.json` to match Neon PostgreSQL (`ap-southeast-1`). Phase 2 live Cron & iOS Web Push require `CRON_SECRET`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` in Vercel Environment Variables.

## 2. Recently Completed & Ready for PR
- **PR #4** (`f366bdd`) — Phase 0: Foundation, Passwordless Invite-Only Auth (Google + 6-digit Email OTP + Account Linking), Super Admin `404`, Multi-user isolation, CI/CodeQL/Gitleaks.
- **PR #5** (`c94264f`) — Phase 1: Core Ledger, Virtual Wallets, Categories & Billing Cycles (Tab 1).
- **PR #6** (`2fd036a`) — Initial Multi-Agent Team & Governance setup.
- **PR #14** (`0212635`) — Phase 1.5: Emerald Jade Ambient UI Polish (`AnimatedGradientBackground` with hydration-safe `usePrefersReducedMotion`) + Dependabot security-only policy + CodeQL `v4.39.5` SHA pin + `framer-motion`.
- **PR #15** (`19cad67`) — Dual-Harness Team Setup: Claude Code primary (`.claude/agents/*.md`, `CLAUDE.md`) + Antigravity thin wrappers (`.agents/agents/*.md`, `session-handoff` skill) + `docs/team/HANDOFF.md` + `README.md` + `CHANGELOG.md`.
- **PR #16** (`395cbf3`) — Phase 1.6: App-Wide Emerald Jade Ambient Theme (`AppShell`), animated `FatCatLoader` with `AnimatePresence`, `PageTransition`, hydration-safe `BottomSheet` body portal, and CSS color allowlist hardening.
- **PR #17** (`3656f4a`) — Hardened Fast CI Gates (~56s): `npm ci --ignore-scripts`, `npm audit --audit-level=high`, `npm run db:check`, `npm run build`, PR-only concurrency cancellation, preserving exact `Protect main` required check names.
- **PR #18** (`b7cc350`) — Phase 1.7 (`P1_7_CONTRACT.md`): Fast Tab Navigation & Neon HTTP Batch Optimization (`React.cache()` RSC session dedup, encrypted JWE `session.cookieCache`, live PostgreSQL checks on API/`/api/session`/Super Admin, `db.batch([...])` single-round-trip reads in `getLedgerOverview` & `getSettingsOverview`, `experimental.staleTimes.dynamic = 30`, `"regions": ["sin1"]`, post-mutation `router.refresh()`, sign-out cache clear, and full-document `/admin/invites` boundary).
- **PR #19** (`ea257ef`) — Phase 1.8 (`P1_8_CONTRACT.md`): iOS PWA Numeric Input UI Stability Fix (`overflow-x: clip`, `overscroll-behavior-y: none`, `100svh`, true iOS `position: fixed` scroll-lock + `visualViewport` bounds sync in `BottomSheet`, opacity-only `SignInAmbientShell`, `type="text" inputMode="numeric"` in `WalletsManager`).
- **Ready for PR (`feat/phase-2-recurring` @ `fce0a2c`)** — Phase 2 (`P2_CONTRACT.md`): Smart Reminder & Recurring (`last_reminded_date` additive migration, pure `src/domain/recurring.ts` with day-31 recovery & leap-year handling, `/api/recurring/**` CRUD with non-retroactive price updates, atomic single-statement PostgreSQL CTE `[Mark as Paid]` & `/api/cron/recurring` with constant-time `CRON_SECRET`, `web-push` + `/api/push/**` with SSRF/key validation & `404`/`410` cleanup, `public/sw.js` with exact origin check & `no-cache` headers, Tab 2 `/bills` UI, Tab 1 upcoming manual-bill alert in `MiniSummaryWidget`, Settings `PushNotificationsCard`, and 100% TH/EN key parity).

## 3. Verified Baseline on `feat/phase-2-recurring` (`fce0a2c` / `6925a70`)
- `npm run typecheck`: PASS (`0 errors`)
- `npm run lint`: PASS (`0 errors, 0 warnings`)
- `npm run test`: PASS (`44 files, 257 tests`)
- `npm run db:check`: PASS (`drizzle-kit check`)
- `npm run build`: PASS (`Next.js 16.4.6 Turbopack, 13/13 static pages, 24 routes`)
- `npm audit --audit-level=high`: PASS (`0 high/critical vulnerabilities`)
- `tech-lead` Review: `APPROVE WITH NOTES` (`docs/reviews/P2-review.md` — 0 `CRITICAL`, 0 `HIGH`, 0 `MEDIUM`)
- `qa-reviewer` Audit: `PASS` (`docs/reports/qa-P2.md` — 0 `CRITICAL`, 0 `HIGH`, 0 `MEDIUM`)
- `security-auditor` Re-Audit: `PASS` (`0 CRITICAL`, `0 HIGH`, `0 MEDIUM`, `0 LOW` after `6925a70` & `fce0a2c`)

## 4. Immediate Next Queue (`P2` PR → Phase 3)
1. **Immediate Action (`P2` — PR on `feat/phase-2-recurring` → `main`):**
   - Main pushes `feat/phase-2-recurring`, opens the `P2` PR, waits for GitHub Actions CI checks to turn green, and **STOPS** for `boss` manual review/merge and Vercel env verification (`CRON_SECRET`, VAPID keys).
2. **Next Feature Phase (`Phase 3` — `P3_CONTRACT.md` — AI Quick Input & Statement Reconciliation):**
   - After the `P2` PR is merged by `boss`, draft `docs/contracts/P3_CONTRACT.md` for Gemini Structured Output quick-input parser (text + RAM-only slip compression + Magic Bytes) and `src/domain/reconciliation.ts` (`.csv` / `.pdf` / screenshot statement reconciliation).

## 5. Resume Protocol for Next Session (Claude Code or Antigravity)
1. Run `git status -sb`, `git log --oneline -n 5`, and `gh pr list --state open` to confirm state (`P2` PR status / `main` merge status).
2. Read `docs/team/HANDOFF.md` and `docs/team/PROGRESS.md` (and `docs/contracts/P3_CONTRACT.md` once drafted/approved).
3. Never commit or push directly to `main`; follow `1 Contract = 1 Branch = 1 PR` and the full `Dev → Tech Lead → QA ∥ Security → Secretary → Main Verify → PR → STOP` gate loop.
4. Update this file (`docs/team/HANDOFF.md`) before ending the session or switching harnesses.
