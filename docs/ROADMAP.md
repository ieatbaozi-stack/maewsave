# Development Roadmap (Full-Loop Phased Execution)
**Project:** maewsave (แมวอ้วนเฮง)

แบ่งการพัฒนาเป็น 5 เฟส (Phase 0 - 4) เพื่อคุมคุณภาพโค้ดและลดความเสี่ยง ห้ามข้ามเฟสจนกว่า Definition of Done (DoD) ของเฟสก่อนหน้าจะผ่านครบ

---

## Phase 0: Foundation, Security, Design Tokens & CI/CD
**Goal:** วางโครงสร้าง Repo, ระบบ Better Auth ที่ล็อกคนเดียว, Design System (Dark/Light + TH/EN), iOS PWA Shell และ CI/CD Pipeline
- [x] Init Next.js (App Router, Strict TS, Tailwind) + Drizzle ORM + Neon PostgreSQL (ไม่เขียนทับ `docs/`, `AGENTS.md`, `.github/`, `public/`)
- [x] สร้าง Database Schema ทั้งหมดตาม `docs/ARCHITECTURE.md` + ตาราง Better Auth และรัน Initial Migration
- [x] ตั้งค่า **Better Auth (`better-auth`)** + `drizzleAdapter` + Google OAuth (`select_account`, ไม่เก็บ token) + Email OTP 6 หลัก (Decoupled SMTP/Log Transport) + Invite-only Atomic Gate + Super Admin (`/admin/invites`) + DB Rate Limiting + Middleware Protection
- [x] ตั้งค่า Design Tokens (`docs/DESIGN.md`), ฟอนต์ `Inter` + `Anuphan`, `next-themes` (Dark/Light/System) และ `next-intl` (`messages/th.json`, `messages/en.json`)
- [x] ตั้งค่า Security Headers (`CSP`, `HSTS`, `X-Frame-Options`, `nosniff`) ใน `next.config.ts`
- [x] ตั้งค่า iOS PWA (`manifest.json`, Export `public/icon.svg` เป็น `apple-touch-icon.png` 180x180 & `icon-512.png`, `viewport-fit=cover`, Safe Area CSS, Dynamic `theme-color`)
- [x] ติดตั้ง Vitest, ESLint และตรวจสอบ `.github/workflows/ci.yml` ให้รันผ่านเขียว
- **DoD (Merged: PR #4 `f366bdd`):** โค้ดครบ + CI ผ่านเขียวทั้งหมด; External Env / Production setup และ Add to Home Screen / Auth บนเว็บตรวจสอบโดยผู้ใช้เรียบร้อยแล้ว

## Phase 1: Core Ledger & Virtual Wallets (Tab 1 - Basic)
**Goal:** ใช้งานจดรายรับ-รายจ่ายแบบ Manual และจัดการกระเป๋า/บัตรได้จริงโดยไม่นับยอดซ้ำ
- [x] หน้า Settings: CRUD Virtual Wallets (`BANK_CASH`, `CREDIT_CARD` พร้อมวันสรุปยอด/วันครบกำหนด, `EWALLET`), Categories, สลับธีม และสลับภาษา TH/EN
- [x] `src/domain/money.ts` & `src/domain/billing-cycle.ts` + Unit Tests 100%
- [x] หน้า Tab 1: Mini Summary Widget (ยอดใช้เดือนนี้ + ยอดค้างบัตรแต่ละใบตามรอบบิล)
- [x] ระบบบันทึกรายการ (`INCOME`, `EXPENSE`, `TRANSFER`) ผ่าน Mobile Bottom Sheet พร้อม Optimistic UI
- [x] รายการ Transaction Ledger ย้อนหลัง (ครบทั้ง Loading Skeleton, Empty State แมวอ้วนเฮง, Error State)
- **DoD (Merged: PR #5 `c94264f`):** บันทึกรูดบัตร A และโอนเงินจาก Bank A จ่ายบัตร A แล้ว ยอดรายจ่ายรวมไม่นับซ้ำ

## Phase 1.5: Ambient Brand UI Polish & Dependabot Hygiene
**Goal:** ยกระดับความสวยงามด้วย Ambient Emerald Jade Gradient บนหน้า Sign-In และ Ledger Hero Summary Card (รองรับทั้ง Light/Dark และ `prefers-reduced-motion`) พร้อมปิดการเปิด version PR อัตโนมัติจาก Dependabot และรวมอัปเดตแพ็กเกจค้าง (อ้างอิง `docs/contracts/P1_5_CONTRACT.md`)
- [x] ปรับ `.github/dependabot.yml` (`open-pull-requests-limit: 0` สำหรับ `npm` และ `github-actions`) เพื่อหยุด version PR spam โดยยังเปิด Dependabot Security Updates ไว้
- [x] Pin `github/codeql-action/init` และ `analyze` ที่ `v4.39.5` พร้อมกันใน `.github/workflows/codeql.yml` รวมอัปเดต npm จาก Dependabot PR #9–#13 (`better-auth`, `lucide-react`, `vitest`, `@types/react`, `@types/node`) และติดตั้ง `framer-motion` (อนุมัติโดย `boss`, `npm audit` = 0 vulnerabilities)
- [x] บันทึก Ambient Brand Gradient policy ใน `docs/DESIGN.md`, เพิ่ม semantic tokens ใน `src/app/globals.css` (Light/Dark), และสร้าง `AnimatedGradientBackground` พร้อม guard `prefers-reduced-motion` และ Vitest unit tests
- [x] อัปเกรดหน้า `/sign-in` (`SignInAmbientShell`) และ Ledger Hero Summary Card (`MiniSummaryWidget`) ด้วย Ambient Emerald Jade Gradient โดยคง Strict CSP, `tabular-nums`, solid opaque cards และ iOS PWA ergonomics
- **DoD (Merged: PR #14 `0212635`):** Merge เข้า `main` เรียบร้อย (Dependabot PRs #7–#13 ถูกปิด/supersede ตามนโยบายใหม่); Mechanical gates (`typecheck`, `lint`, `test` 28 files / 158 tests, `build`, `npm audit` = 0) และ `tech-lead`, `qa-reviewer`, `security-auditor` ผ่านครบ

## Phase 1.6: App-Wide Ambient Theme, Animated Fat Cat Loader & Smooth Transitions
**Goal:** ขยายบรรยากาศ Deep Emerald Jade Ambient Theme ให้สอดคล้องกันทั้งแอป พร้อม Animated Fat Cat Loader ที่มี fade-in/fade-out และ Page/Data Transitions ที่ลื่นไหล (อ้างอิง `docs/contracts/P1_6_CONTRACT.md`)
- [x] **App-Wide Emerald Jade Ambient Canvas:** ติดตั้ง persistent fixed `<AnimatedGradientBackground>` ใน `AppShell` (`relative isolate`, `-z-10`) สำหรับทุก route ภายใต้ session (`/`, `/bills`, `/settings`, `/admin/invites`) ทั้ง Light/Dark mode โดยไม่กระพริบ/รีเซ็ตตอนสลับแท็บ พร้อมคงความทึบแสง (`bg-surface`) บน header, bottom nav, cards และ Bottom Sheet และอัปเดต `docs/DESIGN.md` + `src/app/globals.css`
- [x] **Playful Animated `FatCatLoader`:** สร้าง `src/components/ui/fat-cat-loader.tsx` (`MaewsaveMark` + bounce/wiggle + indeterminate Emerald Jade progress bar + localized `common.loading` + `AnimatePresence` fade-in/fade-out + `usePrefersReducedMotion()`) และเชื่อมต่อใน `(protected)/loading.tsx`, `sign-in/loading.tsx`, `admin/invites/loading.tsx` และ `LedgerView` month switching
- [x] **Smooth Page & Interaction Transitions:** สร้าง `PageTransition` (keyed by `usePathname()`), delayed non-flickering route navigation overlay ใน `AppShell`, `layoutId` active indicator pill บน Bottom Nav, smooth `AnimatePresence` ใน `MiniSummaryWidget` และ hydration-safe `BottomSheet` body portal
- [x] **Defense-in-Depth & Unit Tests:** เพิ่ม strict CSS color allowlist validation (`isAllowedGradientColor` / `validateGradientConfig`) และ Vitest unit tests สำหรับ `AnimatedGradientBackground`, `FatCatLoader`, `PageTransition` และ `BottomSheet`
- **DoD (Merged: PR #16 `395cbf3`):** Merge เข้า `main` เรียบร้อย; Mechanical gates ผ่านครบ (`typecheck`, `lint`, `test` 31 files / 172 tests, `build`, `npm audit` = 0) และผ่าน `tech-lead` (`APPROVE WITH NOTES`), `qa-reviewer` (`PASS`), `security-auditor` (`PASS` — 0 findings)

## Phase 1.7: Fast Tab Navigation & Neon HTTP Batch Optimization
**Goal:** ลดความหน่วงในการสลับแท็บระหว่าง Ledger (`/`), Bills (`/bills`), Settings (`/settings`) ด้วยการลด auth round-trip ซ้ำซ้อน, batch query ผ่าน Neon HTTP, และเปิด client router cache โดยคง Zero-Trust FinTech Security ครบถ้วน (อ้างอิง `docs/contracts/P1_7_CONTRACT.md`)
- [x] **Per-Request Session Dedup & Encrypted Cookie Cache:** ใช้ `React.cache()` บน `getAuthorizedSession()` ใน `src/lib/auth-guard.ts` และเปิด Better Auth encrypted JWE `session.cookieCache` (`maxAge: 60`, `strategy: "jwe"`) ใน `src/lib/auth.ts` โดยคง live PostgreSQL checks สำหรับทุก API route (`requireAuthorizedSession`), `/api/session` (`disableCookieCache: true`) และ Super Admin (`getSuperAdminSession` + `super_admins`)
- [x] **Neon HTTP Single-Round-Trip Batching:** รวมการอ่านข้อมูลใน `getLedgerOverview` (`src/services/transactions.ts`) และ `getSettingsOverview` (`src/services/settings.ts` + `src/app/(protected)/settings/page.tsx`) ผ่าน `db.batch([...])` ในรอบเดียว โดยรักษาความแม่นยำของ `BIGINT` satang และ billing cycle
- [x] **Client Router Cache & Mutation Freshness:** ตั้งค่า `experimental.staleTimes.dynamic = 30` (`next.config.ts`), pin `"regions": ["sin1"]` (`vercel.json`), เรียก `router.refresh()` หลัง mutation ใน `LedgerView` และ `InvitesManager`, ล้าง client cache แบบเต็มหน้าด้วย `window.location.replace("/sign-in")` เมื่อ sign out (`PreferencesControls`), และแยกขอบเขต `/admin/invites` ด้วย `<a href>` แบบ full-document
- [x] **Tests & Security/QA Verification:** เพิ่ม unit tests ใน `auth-guard.test.ts`, `finance-services.test.ts`, `preferences-controls.test.ts`, และ `api/session/__tests__/route.test.ts`
- **DoD (Merged: PR #18 `b7cc350`):** Merge เข้า `main` เรียบร้อย; Mechanical gates ผ่านครบ (`typecheck`, `lint`, `test` 32 files / 182 tests, `db:check`, `build` 9/9 static pages, `npm audit --audit-level=high` = 0) และผ่าน `tech-lead` (`APPROVE WITH NOTES` — `docs/reviews/P1_7-review.md`), `qa-reviewer` (`PASS` — `docs/reports/qa-P1_7.md`), `security-auditor` Re-audit (`PASS` — 0 `CRITICAL` / 0 `HIGH` / 0 `MEDIUM`)

## Phase 1.8: iOS PWA Numeric Input UI Stability Fix
**Goal:** แก้ปัญหาหน้าจอ/แผ่น Bottom Sheet เด้ง กระตุก หรือเลื่อนผิดตำแหน่งเมื่อแตะและพิมพ์ในช่องตัวเลขทุกจุดบน iOS Safari และ iOS Standalone PWA โดยคงการวางองค์ประกอบและคีย์บอร์ดตัวเลขให้นิ่งสนิท (อ้างอิง `docs/contracts/P1_8_CONTRACT.md`)
- [x] **Root CSS & Shell Viewport Stability:** ใช้ `overflow-x: clip`, `overscroll-behavior-y: none` และ `min-height: 100svh` ใน `src/app/globals.css` พร้อมปรับ `AppShell` (`src/components/layout/app-shell.tsx`) เป็น `min-h-svh` เพื่อตัด implicit scroll container และอาการคำนวณ `dvh` ใหม่ขณะคีย์บอร์ดเปิด-ปิด
- [x] **iOS Scroll Lock & `visualViewport` Sync (`BottomSheet`):** เพิ่ม true iOS scroll lock (`position: fixed; top: -scrollY` บน `body` + `html` overflow lock) และคืนตำแหน่ง `window.scrollTo` ทันทีเมื่อปิด, ส่ง `{ preventScroll: true }` ตอน focus/restore, sync `overlayRef` กับ `window.visualViewport` ผ่าน `computeBottomSheetViewportBounds`, แทนที่ `max-h-[90dvh]`, เพิ่ม `overscroll-contain` และตัด `transition-transform` ขณะไม่ถูกลาก
- [x] **Sign-In Card & Numeric Input Standardization:** ปรับ `SignInAmbientShell` เป็น `min-h-svh` + fixed ambient layer + opacity-only motion (`getSignInCardMotion`) ไร้ `y` transform ancestor รอบช่องกรอก, เปลี่ยน `#wallet-statement-day` และ `#wallet-due-day` ใน `WalletsManager` เป็น `type="text" inputMode="numeric" pattern="[0-9]*" maxLength={2}` พร้อม `sanitizeDayDigitsInput`, และตรวจทาน `#tx-amount`, `#wallet-initial-balance`, `#signin-otp` (`>= 16px`, `tabular-nums`)
- [x] **Unit Tests & Review/QA/Security Verification:** เพิ่ม Vitest coverage ใน `bottom-sheet.test.tsx`, `sign-in-ambient-shell.test.tsx` และ `numeric-inputs-stability.test.ts` (รวม 34 files / 200 tests)
- **DoD (Merged: PR #19 `ea257ef`):** Merge เข้า `main` เรียบร้อย; Mechanical gates ผ่านครบ (`typecheck`, `lint`, `test` 34 files / 200 tests, `db:check`, `build` Next.js 16.4.6 Turbopack 9/9 static pages, `npm audit --audit-level=high` = 0) และผ่าน `tech-lead` (`APPROVE WITH NOTES` — `docs/reviews/P1_8-review.md`), `qa-reviewer` (`PASS` — `docs/reports/qa-P1_8.md`), `security-auditor` (`PASS` — 0 `CRITICAL` / 0 `HIGH` / 0 `MEDIUM` / 0 `LOW`)

## Phase 2: Smart Reminder & Recurring (Tab 2)
**Goal:** จัดการบิลรายเดือน/รายปี แยก Auto-Charge กับ Manual Pay พร้อมแจ้งเตือนบน iPhone
- [x] หน้า Tab 2: CRUD `recurring_rules` (`MONTHLY`/`YEARLY`, `AUTO_CHARGE`/`MANUAL_PAY`) พร้อม Pure Domain (`src/domain/recurring.ts`) และการแจ้งเตือนบิลที่ใกล้ถึงบน Tab 1 (`MiniSummaryWidget`)
- [x] รองรับการแก้ไขราคาค่าบริการ (Non-retroactive: ไม่กระทบ Transaction เก่า)
- [x] สร้าง Vercel Cron API (`/api/cron/recurring` — `0 0 * * *` UTC) พร้อมตรวจ `CRON_SECRET` แบบ constant-time และ `last_reminded_date` migration:
  - `AUTO_CHARGE`: สร้าง Transaction เข้าบัตร/กระเป๋าที่ผูกไว้อัตโนมัติเมื่อถึง `next_run_date` ผ่าน atomic single-statement PostgreSQL CTE
  - `MANUAL_PAY`: ส่ง Web Push Notification เตือนล่วงหน้า (`3`, `1`, `0` วัน) และวันครบกำหนดแบบ idempotent
- [x] ระบบตั้งค่า iOS Web Push Notification (`push_subscriptions`, `web-push`, `public/sw.js`, `/api/push/**`, Settings `PushNotificationsCard`) + ปุ่ม 1-tap `[Mark as Paid]` แบบ atomic CTE
- **DoD (Merged: PR #20 `85e7f5f`):** Merge เข้า `main` เรียบร้อย; Mechanical gates ผ่านครบ (`typecheck`, `lint`, `test` 44 files / 257 tests, `db:check`, `build` Next.js 16.4.6 Turbopack 13/13 static pages / 24 routes, `npm audit --audit-level=high` = 0) และผ่าน `tech-lead` (`APPROVE WITH NOTES` — `docs/reviews/P2-review.md`), `qa-reviewer` (`PASS` — `docs/reports/qa-P2.md`), `security-auditor` Re-Audit (`PASS` — 0 `CRITICAL` / 0 `HIGH` / 0 `MEDIUM` / 0 `LOW` หลัง `6925a70` & `fce0a2c`)

## Phase 3: AI Quick Input & Statement Reconciliation
**Goal:** ลด Friction การจดให้เหลือไม่ถึง 5 วินาที และเก็บตกยอดที่ลืมจดผ่าน Statement
- [x] `src/services/ai-parser.ts`: เชื่อม Gemini API (Structured Output + Zod + Prompt Injection Defense)
- [x] Quick Input แบบพิมพ์สั้นๆ (Text) และแนบรูปสลิป (Client-side Compression + Magic Bytes Check + RAM-only) พร้อม Toast `[Edit]` / `[Undo]`
- [x] `src/domain/reconciliation.ts`: Algorithm ชนยอด (±3 วัน, 1-to-1 Matching, Intra-batch Dedup) + Unit Tests 100%
- [x] หน้า Statement Reconciliation: Unified Upload (`.csv`, `.pdf` ใส่รหัสผ่านใน RAM, `.jpg/.png` หลายรูป) -> หน้า Review (`MATCHED` / `POSSIBLE_MATCH` / `NEW`) -> Edit & Confirm
- **DoD (Merged: PR #22 `d2fcf50`):** Merge เข้า `main` เรียบร้อย; อัปโหลดสลิป/Statement ใน RAM เท่านั้น (zero disk/S3/Blob writes), ชนยอดที่ลืมจดและเพิ่มเข้าระบบได้แม่นยำ; Mechanical gates ผ่านครบ (`typecheck`, `lint`, `test` 53 files / 309 tests, `db:check`, `build` Next.js 16.4.6 Turbopack 16/16 static pages / 28 routes, `npm audit --audit-level=high` = 0) และผ่าน `tech-lead` (`APPROVE` — `docs/reviews/P3-review.md`), `qa-reviewer` (`PASS` — `docs/reports/qa-P3.md`), `security-auditor` (`PASS` — 0 `CRITICAL` / 0 `HIGH` / 0 `MEDIUM`, 2 non-blocking defense-in-depth `LOW` notes)

## Phase 4: Hardening, Passkey, E2E & Pen-Test
**Goal:** ตรวจสอบความปลอดภัยระดับ Production ก่อนใช้งานจริงระยะยาว
- [x] เปิดใช้งาน Better Auth Official Passkey Plugin (Face ID login บน iPhone PWA)
- [x] เขียน Playwright E2E Tests (จำลอง iPhone Viewport: Auth, Quick Input, Transfer, Reconcile)
- [x] ตรวจสอบ GitHub Security (Push Protection, Dependabot, CodeQL)
- [x] ทำ DAST Scan (OWASP ZAP / Nuclei) บน Vercel Preview URL *(Local Pen-Test/DAST probe `36/36` ผ่านแล้วผ่าน `scripts/pentest-probe.ts`; รอยืนยัน live Vercel Preview URL หลังเปิด PR)*
- [x] ทำ Manual Pen-Test Checklist (Auth Bypass `curl` -> 401, Malicious File Upload `.svg`/fake `.pdf` -> 400, DevTools Secret Check) *(ผ่านครบทั้ง Playwright E2E `11/11` และ Local Pen-Test `36/36`; รอยืนยัน live Vercel Preview URL หลังเปิด PR)*
- **DoD (Branch `feat/phase-4-hardening` @ `34d96ea`, code @ `777b20c` — Ready for PR / Pending `boss` Merge):** ปิดช่องโหว่ระดับ Medium/High ทั้งหมด; `drizzle/0004_passkey_table.sql` migrated via `npm run db:migrate`, Mechanical gates ผ่านครบ (`typecheck`, `lint`, `test` 58 files / 340 tests, `db:check`, `build` 16/16 static pages / 28 routes, `npm audit --audit-level=high` = 0), Playwright iPhone 15 E2E (`11/11`, DB-free CI `7/7`), Local Pen-Test/DAST (`36/36`, pending live Preview URL confirmation), และผ่าน `tech-lead` (`APPROVE WITH NOTES` — `docs/reviews/P4-review.md`), `qa-reviewer` (`PASS` — `docs/reports/qa-P4.md`), `security-auditor` (`PASS` — 0 `CRITICAL` / 0 `HIGH` / 0 `MEDIUM`)
