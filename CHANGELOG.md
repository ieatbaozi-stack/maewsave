# Changelog

All notable changes to **maewsave** are documented in this file.
This project follows [Semantic Versioning](https://semver.org/) starting from `v0.1.0`.

## [Unreleased]

### Added
- **Phase 4 Hardening, Passkey (Face ID) & Mobile E2E:** Added `@better-auth/passkey` (`^1.7.29`) for WebAuthn / Face ID authentication and `@playwright/test` (`^1.65.2`) for iPhone-viewport mobile E2E testing (`test:e2e`), alongside automated HTTP/DAST security probing (`security:pentest`) and a dedicated `Playwright Mobile E2E` CI job.
- **Phase 3 AI Quick Input & Statement Reconciliation:** Added `unpdf` (`^2.2.3`) for serverless RAM-only PDF text extraction and password-protected statement unlocking, enabling Gemini Structured Output quick entry (text and client-compressed slip images with Optimistic Save) alongside unified `.csv`, `.pdf`, and multi-screenshot statement reconciliation (`/reconcile`) with 1-to-1 ±3-day matching.
- **Phase 2 Smart Reminder & Recurring Infrastructure:** Added `web-push` (with `@types/web-push`) for iOS Standalone PWA Web Push notifications, scheduled daily `/api/cron/recurring` (`0 0 * * *` UTC) in `vercel.json`, and configured `/sw.js` response headers (`Cache-Control: no-cache, no-store, must-revalidate`, `Content-Type: application/javascript; charset=utf-8`) in `next.config.ts` to support recurring bills (`/bills`), 1-tap `[Mark as Paid]`, and Web Push delivery.
- Phase 1.5 ambient Deep Emerald Jade radial gradient backdrop (`AnimatedGradientBackground`) with hydration-safe `prefers-reduced-motion` handling on `/sign-in` and the Ledger Hero Summary Card.
- Cross-harness dual-agent governance (`CLAUDE.md`, `.claude/agents/`, Antigravity thin wrappers, and `docs/team/HANDOFF.md`).

### Changed
- **Phase 1.7 Navigation & Query Performance:** Added per-request session deduplication and a 60-second signed session cookie cache while preserving live PostgreSQL checks for Super Admin access and sensitive mutations.
- Batched Ledger overview and Settings queries into single Neon HTTP round-trips via `db.batch([...])`.
- Enabled a 30-second Next.js client router cache (`experimental.staleTimes.dynamic`) for dynamic routes with post-mutation router refreshes, and pinned Vercel serverless deployment region to Singapore (`sin1`).
- Hardened CI quality gates in `.github/workflows/ci.yml` and `.github/workflows/codeql.yml` with `npm ci --ignore-scripts`, `npm audit --audit-level=high`, `npm run db:check` (`drizzle-kit check`), `npm run build`, and PR concurrency cancellation.
- Configured `.github/dependabot.yml` with `open-pull-requests-limit: 0` to silence routine version-update PRs while keeping Dependabot Security Updates enabled.
- Pinned `github/codeql-action/init` and `analyze` together to `v4.39.5` and updated core dependencies with zero audit vulnerabilities.

## [0.1.0] - 2026-11-25

### Added
- **Phase 0 Foundation & Security:** Next.js 16 App Router, strict TypeScript, Drizzle ORM + Neon Serverless HTTP schema & migrations, Better Auth passwordless invite-only authentication (Google OAuth + 6-digit Email OTP + bidirectional account linking + SQL-managed Super Admin `404` isolation + DB-backed rate limits), strict per-request nonce CSP & security headers, iOS Standalone PWA shell, TH/EN i18n, Light/Dark themes, and CI/CodeQL/Gitleaks workflows.
- **Phase 1 Core Ledger & Virtual Wallets:** Pure satang monetary math (`src/domain/money.ts`), credit card billing-cycle engine (`src/domain/billing-cycle.ts`), multi-tenant CRUD APIs for wallets, categories, and transactions, Settings management UI, and Tab 1 Ledger with Mini Summary Widget, mobile Bottom Sheet entry, and Optimistic UI.
