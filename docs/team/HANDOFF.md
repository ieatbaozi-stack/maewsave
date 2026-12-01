# Cross-Harness Session Handoff (`docs/team/HANDOFF.md`)

> **Purpose:** Shared single handoff point between **Claude Code** (`CLAUDE.md` + `.claude/agents/`) and **Antigravity** (`AGENTS.md` + `.agents/agents/`). Read this file first when resuming work or switching harnesses due to usage limits.
> **Public Repo Rule:** Keep strictly factual. ZERO secrets, API keys, PII, local machine paths, personal emails, or unfixed security vulnerability details.

---

## 1. Current State Snapshot
- **Last Updated:** `2026-12-02`
- **Last Active Harness:** `Antigravity`
- **Main Branch HEAD:** `3656f4a` (PR #14, PR #15, PR #16, and PR #17 all merged cleanly!)
- **Active Feature Branch:** `perf/p1-7-fast-navigation` (branched from `main` `3656f4a`; working tree clean; not pushed yet)
- **Open PRs:** None (`0` open PRs; Dependabot version-update PRs silenced via `open-pull-requests-limit: 0`, Security Updates active)
- **External Env Note:** Vercel Function Region already aligned to `sin1` (Singapore) to match Neon PostgreSQL (`ap-southeast-1`).

## 2. Recently Completed & Merged
- **PR #4** (`f366bdd`) — Phase 0: Foundation, Passwordless Invite-Only Auth (Google + 6-digit Email OTP + Account Linking), Super Admin `404`, Multi-user isolation, CI/CodeQL/Gitleaks.
- **PR #5** (`c94264f`) — Phase 1: Core Ledger, Virtual Wallets, Categories & Billing Cycles (Tab 1).
- **PR #6** (`2fd036a`) — Initial Multi-Agent Team & Governance setup.
- **PR #14** (`0212635`) — Phase 1.5: Emerald Jade Ambient UI Polish (`AnimatedGradientBackground` with hydration-safe `usePrefersReducedMotion`) + Dependabot security-only policy + CodeQL `v4.39.5` SHA pin + `framer-motion`.
- **PR #15** (`19cad67`) — Dual-Harness Team Setup: Claude Code primary (`.claude/agents/*.md`, `CLAUDE.md`) + Antigravity thin wrappers (`.agents/agents/*.md`, `session-handoff` skill) + `docs/team/HANDOFF.md` + `README.md` + `CHANGELOG.md`.
- **PR #16** (`395cbf3`) — Phase 1.6: App-Wide Emerald Jade Ambient Theme (`AppShell`), animated `FatCatLoader` with `AnimatePresence`, `PageTransition`, hydration-safe `BottomSheet` body portal, and CSS color allowlist hardening.
- **PR #17** (`3656f4a`) — Hardened Fast CI Gates (~56s): `npm ci --ignore-scripts`, `npm audit --audit-level=high`, `npm run db:check`, `npm run build`, PR-only concurrency cancellation, preserving exact `Protect main` required check names.

## 3. Verified Baseline on `main` (`3656f4a`)
- `npm run typecheck`: PASS (`0 errors`)
- `npm run lint`: PASS (`0 errors, 0 warnings`)
- `npm run test`: PASS (`31 files, 172 tests`)
- `npm run db:check`: PASS (`drizzle-kit check`)
- `npm run build`: PASS (`Next.js 16.4.6 Turbopack, 9/9 pages`)
- `npm audit --audit-level=high`: PASS (`0 vulnerabilities`)
- GitHub Actions CI (`Protect main`): `Typecheck, Lint & Unit Tests` (~56s), `Analyze (javascript-typescript)` (~51s), `Gitleaks Secret Scanning` (~8s) — ALL GREEN.

## 4. Immediate Next Queue (Pre-Phase 2 Perf → Phase 2)
1. **Immediate Next Round (`P1_7` — `perf/p1-7-fast-navigation`, Draft Contract ready at `docs/contracts/P1_7_CONTRACT.md`):**
   - Eliminate tab-switching sluggishness (confirmed remaining bottlenecks after `sin1` region alignment):
     - Deduplicate per-request session lookup with `React.cache()` in `src/lib/auth-guard.ts`.
     - Enable short-lived HMAC-signed `session.cookieCache` (`maxAge: 60`) in `src/lib/auth.ts` for read navigations while keeping Super Admin (`super_admins`) and sensitive API mutations 100% live DB checked.
     - Batch Neon HTTP queries via `db.batch([...])` in `src/services/transactions.ts` (`getLedgerOverview`) and `src/app/(protected)/settings/page.tsx`.
     - Enable `experimental.staleTimes: { dynamic: 30 }` in `next.config.ts`, ensure `router.refresh()` after mutations in `src/components/ledger/ledger-view.tsx`, verify sign-out clears client router cache (`preferences-controls.tsx`), and pin `"regions": ["sin1"]` in `vercel.json`.
   - **Action on Resume:** Confirm `boss` approval of `docs/contracts/P1_7_CONTRACT.md`, then execute full loop (`dev-backend` ∥ `dev-frontend` + `ops-release` → Main verify → `tech-lead` → `qa-reviewer` ∥ `security-auditor` → `secretary` → Main re-verify → open PR #18 → wait CI green → STOP).
2. **Next Feature Phase (`Phase 2` — `P2_CONTRACT.md` — `feat/phase-2-recurring`):**
   - Smart Reminder & Recurring (Tab 2): `recurring_rules` CRUD (`MONTHLY`/`YEARLY`, `AUTO_CHARGE`/`MANUAL_PAY`, non-retroactive price updates), `/api/cron/recurring`, iOS Web Push (`push_subscriptions` — requires explicit `boss` approval before installing `web-push`), and `[Mark as Paid]`.

## 5. Resume Protocol for Next Session (Claude Code or Antigravity)
1. Run `git status -sb`, `git log --oneline -n 5`, and `gh pr list --state open` to confirm state.
2. Read `docs/contracts/P1_7_CONTRACT.md` and `docs/team/PROGRESS.md`.
3. Never commit or push directly to `main`; follow `1 Contract = 1 Branch = 1 PR` and the full `Dev → Tech Lead → QA ∥ Security → Secretary → Main Verify → PR → STOP` gate loop.
4. Update this file (`docs/team/HANDOFF.md`) before ending the session or switching harnesses.
