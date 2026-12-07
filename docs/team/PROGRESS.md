# Project Progress (`docs/team/PROGRESS.md`)

> อัปเดตล่าสุดอิงจาก `git log` บน `main` ณ commit `7ad1e49` (PR #27 `7ad1e49` merged) และ branch `feat/refund-and-starter-categories` (`P4_4` Ready for PR — contract `ed8f7ab`, backend `5c3123a`, frontend `43f538c`, Tech Lead `d466b3b`, QA `d91bedf`)

## 1. สถานะภาพรวมตาม Roadmap (`docs/ROADMAP.md`)

| Phase | เป้าหมาย | สถานะโค้ด | PR / Commit | หมายเหตุ |
|---|---|---|---|---|
| **Phase 0** | Foundation, Passwordless Invite-Only Auth, Design Tokens, iOS PWA Shell, CI/CD | **Merged** | PR #4 (`f366bdd`) | โค้ดครบ + CI/CodeQL/Gitleaks/Branch Ruleset เขียว; External Env & Production setup ตรวจสอบโดยผู้ใช้ทางฝั่งเว็บแล้ว |
| **Phase 1** | Core Ledger & Virtual Wallets (Tab 1 - Basic) | **Merged** | PR #5 (`c94264f`) | Domain math (`money.ts`, `billing-cycle.ts`, `ledger-optimistic.ts`), CRUD APIs + DB rate limits, Settings UI, Tab 1 Mini Summary + Bottom Sheet + Optimistic UI, 27 test files / 138 tests ผ่านครบ |
| **Team Governance** | Antigravity-Native Multi-Agent Setup & Pre-PR Governance | **Merged** | PR #6 (`2fd036a`) | ตั้งค่า `TEAM.md`, `.agents/`, contracts/reviews workflow และ `pre-pr-gate` เรียบร้อย |
| **Phase 1.5 (`P1_5`)** | Ambient Emerald Jade UI Polish & Dependabot Hygiene | **Merged** | PR #14 (`0212635`) | Merge เข้า `main` เรียบร้อย พร้อมปิด/supersede Dependabot PRs #7–#13 (`open-pull-requests-limit: 0`, CodeQL `v4.39.5`, `framer-motion`, `AnimatedGradientBackground` บน Sign-In & Ledger Hero Summary) |
| **Dual-Harness Setup** | Dual-Harness Claude Code + Antigravity Team Setup | **Merged** | PR #15 (`19cad67`) | Merge เข้า `main` เรียบร้อย (Claude Code `.claude/` + Antigravity `.agents/` + `HANDOFF.md`) |
| **Phase 1.6 (`P1_6`)** | App-Wide Emerald Jade Ambient Theme, Animated Fat Cat Loader & Smooth Transitions | **Merged** | PR #16 (`395cbf3`) | Merge เข้า `main` เรียบร้อย (Persistent `AnimatedGradientBackground`, `FatCatLoader` + `AnimatePresence`, `PageTransition`, `BottomSheet` body portal, strict CSS color allowlist) |
| **CI Hardening** | Hardened CI Gates (`ci.yml`, `codeql.yml`, `db:check`) | **Merged** | PR #17 (`3656f4a`) | Merge เข้า `main` เรียบร้อย (`npm ci --ignore-scripts`, `npm audit --audit-level=high`, `npm run db:check`, `npm run build`, PR-only concurrency cancellation, รักษาชื่อ Branch Ruleset jobs ครบ) |
| **Phase 1.7 (`P1_7`)** | Fast Tab Navigation & Neon HTTP Batch Optimization | **Merged** | PR #18 (`b7cc350`) | Merge เข้า `main` เรียบร้อย (`React.cache()` RSC session dedup, encrypted JWE `cookieCache`, live PostgreSQL checks สำหรับ API/`/api/session`/Super Admin, Neon HTTP `db.batch([...])`, `staleTimes.dynamic = 30`, `"regions": ["sin1"]`, post-mutation `router.refresh()`, sign-out cache clear, full-document `/admin/invites`) |
| **Phase 1.8 (`P1_8`)** | iOS PWA Numeric Input UI Stability Fix | **Merged** | PR #19 (`ea257ef`) | Merge เข้า `main` เรียบร้อย (`overflow-x: clip` + `overscroll-behavior-y: none` + `100svh`, `BottomSheet` iOS `position: fixed` scroll-lock + `visualViewport` bounds sync + `{ preventScroll: true }`, `SignInAmbientShell` opacity-only motion, `WalletsManager` `type="text" inputMode="numeric"`, 34 files / 200 tests) |
| **Phase 2 (`P2`)** | Smart Reminder & Recurring (Tab 2) | **Merged** | PR #20 (`85e7f5f`) | Merge เข้า `main` เรียบร้อย (`recurring_rules` CRUD, non-retroactive edits, `src/domain/recurring.ts`, atomic CTE `[Mark as Paid]` & `/api/cron/recurring`, `web-push`, `public/sw.js`, Tab 2 `/bills`, Tab 1 reminder, Settings Push card, 100% TH/EN parity, 44 files / 257 tests) |
| **Zero Manual Handoff** | Governance Rule Update (Zero Manual Handoff & Auto DB Migrate) | **Merged** | PR #21 (`f0b8838`) | Merge เข้า `main` เรียบร้อย (บังคับให้ทีมรัน `npm run db:migrate` และปิดงาน CI ให้เขียวครบก่อนส่ง PR) |
| **Phase 3 (`P3`)** | AI Quick Input & Statement Reconciliation | **Merged** | PR #22 (`d2fcf50`) | Merge เข้า `main` เรียบร้อย (`unpdf@^2.2.3`, pure `file-validation.ts`/`statement-parser.ts`/`reconciliation.ts`, `POST /api/ai/parse`, `POST /api/reconcile/parse` & `/confirm`, client Canvas image compression, Tab 1 Quick Input + Optimistic Save `[Edit]`/`[Undo]`, `/reconcile` `max-w-4xl` desktop review, TH/EN 100% parity, 53 files / 309 tests) |
| **Phase 4 (`P4`)** | Hardening, Passkey, E2E & Pen-Test | **Merged** | PR #23 (`727a26c`) | Merge เข้า `main` เรียบร้อย (`Passkey/Face ID` `@better-auth/passkey`, `drizzle/0004_passkey_table.sql`, `Playwright Mobile E2E` iPhone 15, `security:pentest`, 58 test files / 340 tests, Security Audit/Hardening) |
| **Phase 4.1 (`P4_1`)** | Neon DB Batch Latency & Passkey UX Optimization Polish | **Merged** | PR #24 (`40b70f0`) | Merge เข้า `main` เรียบร้อย (Batched ownership validation ใน `createTransaction` & `updateTransaction`, single-batch `getSettingsOverview` รวม `pushStatus` ตัด extra DB round-trip บน `/settings`, `PasskeyManagerCard` silent refresh + `403 SESSION_NOT_FRESH` localized error + Sign-In OTP concurrency guard, 58 files / 347 tests, 11/11 E2E) |
| **Phase 4.2 (`P4_2`)** | Initial iPhone E-Slip Upload Support & Gemini Quick-Parse Tuning | **Merged** | PR #25 (`9877f40`) | Merge เข้า `main` เรียบร้อย (`fix/iphone-slip-ai-parse`: WebP + HEIC/HEIF Magic Bytes validation & `.jfif` JPEG ext ใน `file-validation.ts`, `maxDuration = 60` บน `/api/ai/parse` & `/api/reconcile/parse`, `429` -> `RATE_LIMITED` mapping, passthrough JPEG filename normalization ใน `image-compression.ts`, `QuickInputBar` iPhone picker + `INVALID_FILE_TYPE`/`AI_PROVIDER_ERROR` alerts, 100% TH/EN parity) |
| **Phase 4.2 (`P4_2 (Amendment)`)** | Gemini 3.5 Flash-Lite Migration, Safe Diagnostics & iPhone Reconcile Picker | **Merged** | PR #26 (`fa88900`) | Merge เข้า `main` เรียบร้อย (`DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"`, optional `GEMINI_MODEL` env `/^[a-zA-Z0-9._-]{1,80}$/`, `thinkingConfig: { thinkingLevel: "MINIMAL" }`, Thai e-slip prompt rules, sanitized non-PII `UPSTREAM_*` `detail` diagnostics, `ReconcileView` WebP/HEIC/HEIF picker, 100% TH/EN parity, 59 files / 363 tests) |
| **Phase 4.3 (`P4_3`)** | Credit Card Bill Payment & Inbound Transfer Reconciliation | **Merged** | PR #27 (`7ad1e49`) | Merge เข้า `main` เรียบร้อย (`StatementCandidateRow.transferDirection`, `getCandidateDirection` `INFLOW`, `parseCsvStatementTransactions` + `STATEMENT_SYSTEM_INSTRUCTION` `walletType` context, XOR `fromWalletId`/`toWalletId` validation & atomic `{ walletId: fromWalletId, toWalletId }`, `ReconcileView` direction selector & pickers, 100% TH/EN parity, 59 files / 374 tests) |
| **Phase 4.4 (`P4_4`)** | Real-Life Starter Categories (13 Templates) & `REFUND` (Split-Bill / Expense Offset) | **Ready for PR / Pending `boss` Merge** | `feat/refund-and-starter-categories` (contract `ed8f7ab`, backend `5c3123a`, frontend `43f538c`, Tech Lead `d466b3b`, QA `d91bedf`) | `TRANSACTION_TYPES` + `"REFUND"` (no SQL migration), 13 bilingual `STARTER_CATEGORY_TEMPLATES` (`11 EXPENSE` + `2 INCOME`), pure `REFUND` math (`money.ts` net expense & category breakdown, `billing-cycle.ts`, `ledger-optimistic.ts`, `reconciliation.ts` `INFLOW`, `statement-parser.ts` `CREDIT_CARD` refund/reversal), strict `EXPENSE`-only category ownership validation + AI split-bill/refund prompts, `TransactionSheet` / `LedgerView` / `ReconcileView` `REFUND` UI, 100% TH/EN parity (`437` leaf keys), `61` test files / `391` tests, `drizzle-kit check` PASS, `7/7` DB-free Playwright E2E, Tech Lead `APPROVE WITH NOTES` (`d466b3b`), QA `PASS` (`d91bedf`), Security `PASS` (`0` CRIT/HIGH/MED) |

---

## 2. Verification Baseline ล่าสุด (`feat/refund-and-starter-categories` — `P4_4` @ `d91bedf`)
- `npm run typecheck`: PASS (`0 errors`)
- `npm run lint`: PASS (`0 errors, 0 warnings`)
- `npm run test`: PASS (`61 test files, 391 tests`)
- `npm run build`: PASS (Next.js 16.4.6 Turbopack clean build, 16/16 static pages, 28 routes without runtime secrets)
- `npx drizzle-kit check`: PASS (`Everything's fine`)
- `npx playwright test --grep-invert "@requires-db"`: PASS (`7/7` DB-free CI E2E tests in `5.0s` on iPhone 15 `390x844` Chromium)
- `tech-lead` Review: `APPROVE WITH NOTES` (`docs/reviews/P4_4-review.md` @ `d466b3b` — 0 `CRITICAL` / 0 `HIGH` / 0 `MEDIUM`; 2 non-blocking `LOW` notes)
- `qa-reviewer` Audit: `PASS` (`docs/reports/qa-P4_4.md` @ `d91bedf` — 0 `CRITICAL` / 0 `HIGH` / 0 `MEDIUM`; 2 non-blocking `LOW` notes)
- `security-auditor` Audit: `PASS` (`0 CRITICAL` / `0 HIGH` / `0 MEDIUM`)
- GitHub Security: Branch Ruleset `Protect main` Active (`Typecheck, Lint & Unit Tests`, `Gitleaks Secret Scanning`, `Analyze (javascript-typescript)`, plus CI `Playwright Mobile E2E`) · Secret Scanning + Push Protection ON · CodeQL ON (`v4.39.5`, 0 open alerts) · Dependabot Security Updates ON (`open-pull-requests-limit: 0`, 0 critical/high/medium open alerts)

---

## 3. สิ่งที่รอฝั่งผู้ใช้ (External / Production Notes)
- การตั้งค่า Neon PostgreSQL, Google OAuth, Email SMTP และ Vercel Environment สำหรับ Phase 0 ตรวจสอบโดยผู้ใช้ทางฝั่งเว็บเรียบร้อยแล้ว และ `vercel.json` ระบุ `"regions": ["sin1"]` ให้ตรงกับ Neon PostgreSQL (`ap-southeast-1`)
- สำหรับ **Phase 2 (`P2`)** ใน Production / Vercel Cron + iOS Web Push ต้องตั้งค่า environment variables: `CRON_SECRET`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` และ `VAPID_SUBJECT` (ตาม `docs/contracts/P2_CONTRACT.md`)
- สำหรับ **Phase 3 (`P3`) & `P4_2`** ใน Production / Vercel สามารถตั้งค่า `GEMINI_API_KEY` (optional) สำหรับฟีเจอร์ Gemini AI Quick Input และการสกัด Statement จากรูปภาพ/PDF/AI fallback และตั้ง `GEMINI_MODEL` (optional, default `"gemini-3.5-flash-lite"`, pattern `/^[a-zA-Z0-9._-]{1,80}$/`) ได้ตามต้องการ (ส่วนการ Reconcile ไฟล์ `.csv` แบบ deterministic ทำงานได้โดยไม่ต้องใช้ `GEMINI_API_KEY`)
- สำหรับ **Phase 4 (`P4`)** ใน Production / Vercel ค่า `WEBAUTHN_RP_ID` และ `WEBAUTHN_ORIGIN` เป็น optional หากใช้งาน custom domain โดยค่าเริ่มต้น `src/domain/webauthn.ts` จะ fallback จาก `BETTER_AUTH_URL` ให้อัตโนมัติ

---

## 4. Next Step
- **PR Ready (`feat/refund-and-starter-categories` → `main`):** Main push `feat/refund-and-starter-categories` และเปิด PR สำหรับ `P4_4` (`Real-Life Starter Categories (13 Templates) & REFUND`), ยืนยันว่า CI/CodeQL/Gitleaks/Playwright E2E ผ่านเขียวทุก check, จากนั้นหยุดรอ `boss` review / merge
