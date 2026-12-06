# Cross-Harness Session Handoff (`docs/team/HANDOFF.md`)

> **Purpose:** Shared single handoff point between **Claude Code** (`CLAUDE.md` + `.claude/agents/`) and **Antigravity** (`AGENTS.md` + `.agents/agents/`). Read this file first when resuming work or switching harnesses due to usage limits.
> **Public Repo Rule:** Keep strictly factual. ZERO secrets, API keys, PII, local machine paths, personal emails, or unfixed security vulnerability details.

---

## 1. Current State Snapshot
- **Last Updated:** `2026-12-06`
- **Last Active Harness:** `Antigravity`
- **Main Branch HEAD:** `f0b8838` (PR #21 merged — Zero Manual Handoff governance)
- **Active Feature Branch:** `feat/phase-3-ai-reconcile` @ `fefe392` (QA `a11dcfd`, Tech Lead `505f071`)
- **Open PRs:** Ready to open `feat/phase-3-ai-reconcile` → `main` after final Main verification (Dependabot version-update PRs silenced via `open-pull-requests-limit: 0`, Security Updates active)
- **External Env Note:** Vercel Function Region aligned to `sin1` (Singapore) in `vercel.json` to match Neon PostgreSQL (`ap-southeast-1`). `CRON_SECRET` is configured since Phase 0; iOS Web Push uses `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` (`mailto:...`); live Gemini AI Quick Input & PDF/Screenshot/AI-column fallback use `GEMINI_API_KEY` on Vercel (deterministic `.csv` reconciliation works without `GEMINI_API_KEY`).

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
- **PR #20** (`85e7f5f`) — Phase 2 (`P2_CONTRACT.md`): Smart Reminder & Recurring (`last_reminded_date` additive migration, pure `src/domain/recurring.ts` with day-31 recovery & leap-year handling, `/api/recurring/**` CRUD with non-retroactive price updates, atomic single-statement PostgreSQL CTE `[Mark as Paid]` & `/api/cron/recurring` with constant-time `CRON_SECRET`, `web-push` + `/api/push/**` with SSRF/key validation & `404`/`410` cleanup, `public/sw.js` with exact origin check & `no-cache` headers, Tab 2 `/bills` UI, Tab 1 upcoming manual-bill alert in `MiniSummaryWidget`, Settings `PushNotificationsCard`, and 100% TH/EN key parity).
- **PR #21** (`f0b8838`) — Zero Manual Handoff Governance: codified Zero Manual Handoff + automatic `npm run db:migrate` and CI closure before PR handoff across `TEAM.md`, `CLAUDE.md`, `AGENTS.md`, `.claude/agents/dev-backend.md`, and `.agents/skills/pre-pr-gate/SKILL.md`.
- **Ready for PR (`feat/phase-3-ai-reconcile` @ `fefe392`)** — Phase 3 (`P3_CONTRACT.md`): AI Quick Input & Statement Reconciliation (`unpdf@^2.2.3`, pure `file-validation.ts` / `statement-parser.ts` / `reconciliation.ts`, Gemini REST structured output + `<UNTRUSTED_DATA>` delimiter + `503 AI_NOT_CONFIGURED` fallback, `POST /api/ai/parse`, RAM-only `POST /api/reconcile/parse` & Neon HTTP `db.batch([...])` `/confirm`, client Canvas image compression, Tab 1 `QuickInputBar` + Optimistic Save `[Edit]`/`[Undo]`, `/reconcile` `max-w-4xl` desktop review, TH/EN 100% key parity).

## 3. Verified Baseline on `feat/phase-3-ai-reconcile` (`fefe392`)
- `npm run typecheck`: PASS (`0 errors`)
- `npm run lint`: PASS (`0 errors, 0 warnings`)
- `npm run test`: PASS (`53 files, 309 tests`)
- `npm run db:check`: PASS (`drizzle-kit check`)
- `npm run build`: PASS (`Next.js 16.4.6 Turbopack, 16/16 static pages, 28 routes`)
- `npm audit --audit-level=high`: PASS (`0 high/critical vulnerabilities`)
- `tech-lead` Review: `APPROVE` (`docs/reviews/P3-review.md` — 0 `CRITICAL`, 0 `HIGH`, 0 `MEDIUM`, 0 `LOW`)
- `qa-reviewer` Audit: `PASS` (`docs/reports/qa-P3.md` — 0 `CRITICAL`, 0 `HIGH`, 0 `MEDIUM`)
- `security-auditor` Audit: `PASS` (`0 CRITICAL`, `0 HIGH`, `0 MEDIUM`, `2` non-blocking defense-in-depth `LOW` notes)

## 4. Immediate Next Queue (`P3` PR → `Phase 4`)
1. **`P3` PR (`feat/phase-3-ai-reconcile` → `main`):**
   - Main runs final mechanical gate checks, pushes `feat/phase-3-ai-reconcile`, opens the PR, confirms green CI/CodeQL/Gitleaks checks, and stops for `boss` review/merge.
2. **Next Feature Phase (`Phase 4` — `P4_CONTRACT.md` — Hardening, Passkey, E2E & Pen-Test):**
   - After `P3` merges and `boss` requests Phase 4, draft `docs/contracts/P4_CONTRACT.md` covering Passkey (Face ID) login, Playwright iPhone Viewport E2E tests, GitHub Security checks, DAST scan, and Manual Pen-Test checklist.

## 5. Resume Protocol for Next Session (Claude Code or Antigravity)
1. Run `git status -sb`, `git log --oneline -n 5`, and `gh pr list --state open` to confirm state (`main` @ `f0b8838` + `feat/phase-3-ai-reconcile` PR status).
2. Read `docs/team/HANDOFF.md` and `docs/team/PROGRESS.md` (and `docs/contracts/P4_CONTRACT.md` once drafted/approved).
3. Never commit or push directly to `main`; follow `1 Contract = 1 Branch = 1 PR` and the full `Dev → Tech Lead → QA ∥ Security → Secretary → Main Verify → PR → STOP` gate loop.
4. Update this file (`docs/team/HANDOFF.md`) before ending the session or switching harnesses.
