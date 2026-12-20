# Changelog

All notable changes to **maewsave** are documented in this file.
This project follows [Semantic Versioning](https://semver.org/) starting from `v0.1.0`.

## [Unreleased]

### Added
- **Month-over-Month Spending Insights & Safe Bilingual CSV Export (`P5_1`):** Added pure `BigInt` satang month-over-month net spending comparisons (`compareMonthlySpending`) fetched inside the existing single-batch Ledger overview query and surfaced as a semantic MoM Delta Pill in `MiniSummaryWidget`, plus a 100% client-side RAM-only bilingual CSV export (`buildLedgerCsv`, UTF-8 BOM + RFC-4180 + formula-injection neutralization) with iOS Safari-safe deferred object URL cleanup.
- **Bills Monthly Recurring Burn Summary & Elevated Rule Sheet (`P4_8`):** Added pure `BigInt` satang monthly recurring burn proration (`prorateYearlyToMonthlySatang`, `summarizeRecurringMonthlyBurn`), a Monthly Recurring Burn Summary card on `/bills` comparing Manual Pay vs. Auto-Charge commitments with active/paused counts, and an elevated `RecurringRuleSheet` with a Hero Amount input, segmented type/cadence trays, 1-tap WAI-ARIA radio-group Wallet/Category pickers, and a shared keyboard navigation helper (`radio-group-keyboard.ts`).
- **Ledger Search, Category Filter & Uncategorized Triage (`P4_7`):** Added live Ledger search (`#ledger-search`), paired Wallet and Category filtering, and a flicker-free `Save & Next` uncategorized triage flow inside a continuous `BottomSheet` alongside `QuickInputBar` polish.
- **Uncategorized Highlighting & Elevated Transaction Sheet (`P4_6`):** Added prominent warning highlighting and a 1-tap uncategorized filter banner on `/`, reusable iOS `SelectField` and `DateField` controls, and an elevated `TransactionSheet` with a Hero Amount input and 1-tap Wallet/Category radio pickers.
- **Bilingual Starter Categories & Expense Refunds (`P4_4`):** Added 13 bilingual (TH/EN) starter category templates and end-to-end `REFUND` (split-bill / expense offset) tracking across domain math, AI quick-parse and statement prompts, Ledger, Transaction Sheet, and Reconciliation.
- **Credit Card Payment & Inbound Transfer Reconciliation (`P4_3`):** Added `INBOUND`/`OUTBOUND` transfer direction classification and counterparty wallet pickers on `/reconcile` with atomic `fromWalletId`/`toWalletId` validation.
- **Phase 4 Hardening, Passkey (Face ID) & Mobile E2E:** Added `@better-auth/passkey` (`^1.7.29`) for WebAuthn / Face ID authentication and `@playwright/test` (`^1.65.2`) for iPhone-viewport mobile E2E testing (`test:e2e`), alongside automated HTTP/DAST security probing (`security:pentest`) and a dedicated `Playwright Mobile E2E` CI job.
- **Phase 3 AI Quick Input & Statement Reconciliation:** Added `unpdf` (`^2.2.3`) for serverless RAM-only PDF text extraction and password-protected statement unlocking, enabling Gemini Structured Output quick entry (text and client-compressed slip images with Optimistic Save) alongside unified `.csv`, `.pdf`, and multi-screenshot statement reconciliation (`/reconcile`) with 1-to-1 ±3-day matching.
- **Phase 2 Smart Reminder & Recurring Infrastructure:** Added `web-push` (with `@types/web-push`) for iOS Standalone PWA Web Push notifications, scheduled daily `/api/cron/recurring` (`0 0 * * *` UTC) in `vercel.json`, and configured `/sw.js` response headers (`Cache-Control: no-cache, no-store, must-revalidate`, `Content-Type: application/javascript; charset=utf-8`) in `next.config.ts` to support recurring bills (`/bills`), 1-tap `[Mark as Paid]`, and Web Push delivery.
- **Phase 1.5 Ambient Theme Backdrop:** Added ambient Deep Emerald Jade radial gradient backdrop (`AnimatedGradientBackground`) with hydration-safe `prefers-reduced-motion` handling on `/sign-in` and the Ledger Hero Summary Card.

### Changed
- **AI Model & Environment Parity (`P4_2` Amendment / `P4_9`):** Migrated the default Gemini model to `gemini-3.5-flash-lite` (configurable via optional `GEMINI_MODEL` in `.env.example`) with minimal thinking budget tuning, Thai e-slip extraction rules, and sanitized non-PII `UPSTREAM_*` diagnostics.
- **Neon DB Batching & Passkey UX Polish (`P4_1`):** Batched transaction ownership checks and consolidated `getSettingsOverview` (including push status) into single Neon HTTP round-trips; added silent Passkey list refresh, localized `SESSION_NOT_FRESH` feedback, and Sign-In OTP concurrency guards.
- **Phase 1.7 Navigation & Query Performance:** Added per-request session deduplication and a 60-second signed session cookie cache while preserving live PostgreSQL checks for Super Admin access and sensitive mutations, batched Ledger overview and Settings queries via `db.batch([...])`, enabled a 30-second client router cache (`experimental.staleTimes.dynamic`) with post-mutation refreshes, and pinned Vercel serverless deployment region to Singapore (`sin1`).
- **CI & Dependency Hygiene:** Hardened `.github/workflows/ci.yml` and `.github/workflows/codeql.yml` with `npm ci --ignore-scripts`, `npm audit --audit-level=high`, `npm run db:check` (`drizzle-kit check`), `npm run build`, PR concurrency cancellation, pinned `github/codeql-action` to `v4.39.5`, and configured `.github/dependabot.yml` (`open-pull-requests-limit: 0`) for security-only updates.

### Fixed
- **iPhone E-Slip & Statement Upload Compatibility (`P4_2`):** Added WebP and HEIC/HEIF Magic Bytes validation, `.jfif` JPEG extension support, `maxDuration = 60` on `/api/ai/parse` and `/api/reconcile/parse`, `429` rate-limit mapping, passthrough JPEG filename normalization, and iPhone file picker support in `QuickInputBar` and `ReconcileView`.
- **iOS PWA Sheet Scroll Lock & Responsive UI Containment (`P4_5`):** Fixed horizontal drag bleed in `BottomSheet`, global WebKit `input[type="date"]` width containment, solid opaque surface contrast, and responsive control wrapping (`>= 44px` tap targets) across Ledger, Bills, Wallets, Settings, Reconcile, and Invites.

### Security
- **Transitive `minimatch` Security Patch (`P4_9`):** Updated transitive devDependency `minimatch` under `@typescript-eslint/typescript-estree` from `11.0.9` to `11.0.19` (`>= 11.0.10`, resolving Dependabot Alert #2 / `GHSA-3924-r96c-gp9w`) with `npm audit` reporting `0` vulnerabilities.
- **Client Defense-in-Depth Hygiene (`P4_9`):** Applied uniform `encodeURIComponent(...)` encoding to dynamic client API route path segments across Ledger, Bills, Wallets, and Categories, enforced `maxLength={120}` on `#ledger-search`, and added an integer guard on `billingMonth` validation in `RecurringRuleSheet`.

## [0.1.0] - 2026-11-25

### Added
- **Phase 0 Foundation & Security:** Next.js 16 App Router, strict TypeScript, Drizzle ORM + Neon Serverless HTTP schema & migrations, Better Auth passwordless invite-only authentication (Google OAuth + 6-digit Email OTP + bidirectional account linking + SQL-managed Super Admin `404` isolation + DB-backed rate limits), strict per-request nonce CSP & security headers, iOS Standalone PWA shell, TH/EN i18n, Light/Dark themes, and CI/CodeQL/Gitleaks workflows.
- **Phase 1 Core Ledger & Virtual Wallets:** Pure satang monetary math (`src/domain/money.ts`), credit card billing-cycle engine (`src/domain/billing-cycle.ts`), multi-tenant CRUD APIs for wallets, categories, and transactions, Settings management UI, and Tab 1 Ledger with Mini Summary Widget, mobile Bottom Sheet entry, and Optimistic UI.
