# Project Progress (`docs/team/PROGRESS.md`)

> อัปเดตล่าสุดอิงจาก `git log` บน `main` ณ commit `f0b8838` (PR #21 merged) และ branch `feat/phase-3-ai-reconcile` ณ `fefe392` (QA `a11dcfd`, Tech Lead `505f071`)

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
| **Phase 3 (`P3`)** | AI Quick Input & Statement Reconciliation | **Ready for PR / Pending `boss` Merge** | `feat/phase-3-ai-reconcile` (`fefe392`) | `unpdf@^2.2.3`, pure `file-validation.ts`/`statement-parser.ts`/`reconciliation.ts`, `POST /api/ai/parse`, `POST /api/reconcile/parse` & `/confirm`, client Canvas image compression, Tab 1 Quick Input + Optimistic Save `[Edit]`/`[Undo]`, `/reconcile` `max-w-4xl` desktop review, TH/EN 100% parity, 53 files / 309 tests |
| **Phase 4** | Hardening, Passkey, E2E & Pen-Test | **Not Started** | — | Passkey (Face ID), Playwright iPhone Viewport E2E, DAST & Manual Pen-Test |

---

## 2. Verification Baseline ล่าสุด (`feat/phase-3-ai-reconcile` @ `fefe392`, QA `a11dcfd`, Tech Lead `505f071`)
- `npm run typecheck`: PASS (0 errors)
- `npm run lint`: PASS (0 errors, 0 warnings)
- `npm run test`: PASS (53 test files, 309 tests)
- `npm run db:check`: PASS (`drizzle-kit check`)
- `npm run build`: PASS (Next.js 16.4.6 Turbopack clean build, 16/16 static pages, 28 routes without runtime secrets)
- `npm audit --audit-level=high`: PASS (0 high/critical vulnerabilities)
- `tech-lead` Review: `APPROVE` (`docs/reviews/P3-review.md` — 0 `CRITICAL` / 0 `HIGH` / 0 `MEDIUM` / 0 `LOW`)
- `qa-reviewer` Audit: `PASS` (`docs/reports/qa-P3.md` — 0 `CRITICAL` / 0 `HIGH` / 0 `MEDIUM`)
- `security-auditor` Audit: `PASS` (0 `CRITICAL` / 0 `HIGH` / 0 `MEDIUM`, 2 non-blocking defense-in-depth `LOW` notes)
- GitHub Security: Branch Ruleset `Protect main` Active · Secret Scanning + Push Protection ON · CodeQL ON (`v4.39.5`) · Dependabot version PRs silenced (`open-pull-requests-limit: 0`, Security Updates ON)

---

## 3. สิ่งที่รอฝั่งผู้ใช้ (External / Production Notes)
- การตั้งค่า Neon PostgreSQL, Google OAuth, Email SMTP และ Vercel Environment สำหรับ Phase 0 ตรวจสอบโดยผู้ใช้ทางฝั่งเว็บเรียบร้อยแล้ว และ `vercel.json` ระบุ `"regions": ["sin1"]` ให้ตรงกับ Neon PostgreSQL (`ap-southeast-1`)
- สำหรับ **Phase 2 (`P2`)** ใน Production / Vercel Cron + iOS Web Push ต้องตั้งค่า environment variables: `CRON_SECRET`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` และ `VAPID_SUBJECT` (ตาม `docs/contracts/P2_CONTRACT.md`)
- สำหรับ **Phase 3 (`P3`)** ใน Production / Vercel ต้องตั้งค่า `GEMINI_API_KEY` สำหรับฟีเจอร์ Gemini AI Quick Input และการสกัด Statement จากรูปภาพ/PDF/AI fallback (ส่วนการ Reconcile ไฟล์ `.csv` แบบ deterministic ทำงานได้โดยไม่ต้องใช้ `GEMINI_API_KEY`)

---

## 4. Next Step
- **Current Ready Branch (`feat/phase-3-ai-reconcile`):** Main เปิด PR (`feat/phase-3-ai-reconcile` → `main`), รอ CI ผ่านเขียวทุก check, และหยุดรอ `boss` review / merge พร้อมตรวจสอบ `GEMINI_API_KEY` บน Vercel สำหรับฟีเจอร์ Gemini AI
- **Next Planned Feature Round (`Phase 4`):** หลัง `P3` PR merge เรียบร้อยแล้ว ร่าง `docs/contracts/P4_CONTRACT.md` (Phase 4: Hardening, Passkey Face ID, Playwright iPhone Viewport E2E & DAST/Pen-Test) และส่งให้ `boss` พิจารณา `Approve` ก่อนเริ่มเขียนโค้ด
