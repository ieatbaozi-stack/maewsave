# Cross-Harness Session Handoff (`docs/team/HANDOFF.md`)

> **Purpose:** Shared single handoff point between **Claude Code** (`CLAUDE.md` + `.claude/agents/`) and **Antigravity** (`AGENTS.md` + `.agents/agents/`). Read this file first when resuming work or switching harnesses due to usage limits.
> **Public Repo Rule:** Keep strictly factual. ZERO secrets, API keys, PII, local machine paths, personal emails, or unfixed security vulnerability details.

---

## 1. Current State Snapshot
- **Last Updated:** `2026-12-02`
- **Last Active Harness:** `Antigravity`
- **Main Branch HEAD:** `3656f4a` (PR #14, PR #15, PR #16, and PR #17 all merged cleanly!)
- **Active Feature Branch:** `perf/p1-7-fast-navigation` (`fdc2b7e` — `P1_7` implemented and verified across all gates; ready for Main to open PR #18)
- **Open PRs:** Ready for PR #18 (`perf/p1-7-fast-navigation` → `main`); `0` open PRs prior to Main opening PR #18 (Dependabot version-update PRs silenced via `open-pull-requests-limit: 0`, Security Updates active)
- **External Env Note:** Vercel Function Region aligned to `sin1` (Singapore) in `vercel.json` to match Neon PostgreSQL (`ap-southeast-1`).

## 2. Recently Completed & Ready for PR
- **PR #4** (`f366bdd`) — Phase 0: Foundation, Passwordless Invite-Only Auth (Google + 6-digit Email OTP + Account Linking), Super Admin `404`, Multi-user isolation, CI/CodeQL/Gitleaks.
- **PR #5** (`c94264f`) — Phase 1: Core Ledger, Virtual Wallets, Categories & Billing Cycles (Tab 1).
- **PR #6** (`2fd036a`) — Initial Multi-Agent Team & Governance setup.
- **PR #14** (`0212635`) — Phase 1.5: Emerald Jade Ambient UI Polish (`AnimatedGradientBackground` with hydration-safe `usePrefersReducedMotion`) + Dependabot security-only policy + CodeQL `v4.39.5` SHA pin + `framer-motion`.
- **PR #15** (`19cad67`) — Dual-Harness Team Setup: Claude Code primary (`.claude/agents/*.md`, `CLAUDE.md`) + Antigravity thin wrappers (`.agents/agents/*.md`, `session-handoff` skill) + `docs/team/HANDOFF.md` + `README.md` + `CHANGELOG.md`.
- **PR #16** (`395cbf3`) — Phase 1.6: App-Wide Emerald Jade Ambient Theme (`AppShell`), animated `FatCatLoader` with `AnimatePresence`, `PageTransition`, hydration-safe `BottomSheet` body portal, and CSS color allowlist hardening.
- **PR #17** (`3656f4a`) — Hardened Fast CI Gates (~56s): `npm ci --ignore-scripts`, `npm audit --audit-level=high`, `npm run db:check`, `npm run build`, PR-only concurrency cancellation, preserving exact `Protect main` required check names.
- **Ready for PR #18 (`perf/p1-7-fast-navigation` @ `fdc2b7e`)** — Phase 1.7 (`P1_7_CONTRACT.md`): `React.cache()` RSC session deduplication, encrypted JWE `session.cookieCache` (`maxAge: 60`, `strategy: "jwe"`), live PostgreSQL checks preserved for all API routes (`requireAuthorizedSession`), `/api/session` (`disableCookieCache: true`), and Super Admin (`getSuperAdminSession` + `super_admins`), Neon HTTP `db.batch([...])` single-round-trip reads in `getLedgerOverview` and `getSettingsOverview`, `experimental.staleTimes.dynamic = 30`, `"regions": ["sin1"]`, post-mutation `router.refresh()` in `LedgerView` & `InvitesManager`, full-document sign-out cache clear (`window.location.replace("/sign-in")`), and full-document `<a href>` isolation across the `/admin/invites` Super Admin boundary.

## 3. Verified Baseline on `perf/p1-7-fast-navigation` (`fdc2b7e`)
- `npm run typecheck`: PASS (`0 errors`)
- `npm run lint`: PASS (`0 errors, 0 warnings`)
- `npm run test`: PASS (`32 files, 182 tests`)
- `npm run db:check`: PASS (`drizzle-kit check`)
- `npm run build`: PASS (`Next.js 16 Turbopack, 9/9 static pages`)
- `npm audit --audit-level=high`: PASS (`0 vulnerabilities`)
- `tech-lead` Review: `APPROVE WITH NOTES` (`docs/reviews/P1_7-review.md`)
- `qa-reviewer` Audit: `PASS` (`docs/reports/qa-P1_7.md`)
- `security-auditor` Re-audit: `PASS` (`0 CRITICAL`, `0 HIGH`, `0 MEDIUM` after `b9d71f7` and `fdc2b7e`)

## 4. Immediate Next Queue (PR #18 → Phase 2)
1. **Immediate Action (`P1_7` — PR #18 on `perf/p1-7-fast-navigation` @ `fdc2b7e`):**
   - Main pushes `perf/p1-7-fast-navigation`, opens **PR #18** (`perf/p1-7-fast-navigation` → `main`), waits for GitHub Actions CI checks to turn green, and **STOPS** for `boss` manual review and merge.
2. **Next Feature Phase (`Phase 2` — `P2_CONTRACT.md` — `feat/phase-2-recurring`):**
   - After PR #18 is merged by `boss`, draft `docs/contracts/P2_CONTRACT.md` for Smart Reminder & Recurring (Tab 2): `recurring_rules` CRUD (`MONTHLY`/`YEARLY`, `AUTO_CHARGE`/`MANUAL_PAY`, non-retroactive price updates), `/api/cron/recurring`, iOS Web Push (`push_subscriptions` — requires explicit `boss` approval before installing `web-push`), and `[Mark as Paid]`.

## 5. Resume Protocol for Next Session (Claude Code or Antigravity)
1. Run `git status -sb`, `git log --oneline -n 5`, and `gh pr list --state open` to confirm state (PR #18 status / `main` merge status).
2. Read `docs/team/HANDOFF.md` and `docs/team/PROGRESS.md` (and `docs/contracts/P2_CONTRACT.md` once drafted/approved).
3. Never commit or push directly to `main`; follow `1 Contract = 1 Branch = 1 PR` and the full `Dev → Tech Lead → QA ∥ Security → Secretary → Main Verify → PR → STOP` gate loop.
4. Update this file (`docs/team/HANDOFF.md`) before ending the session or switching harnesses.
