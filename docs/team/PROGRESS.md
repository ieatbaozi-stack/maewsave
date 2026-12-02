# Project Progress (`docs/team/PROGRESS.md`)

> อัปเดตล่าสุดอิงจาก `git log` บน `main` ณ commit `b7cc350` (PR #18 Fast Navigation merged) และบันทึก feedback เร่งด่วนสำหรับ `P1_8`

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
| **Phase 1.7 (`P1_7`)** | Fast Tab Navigation & Neon HTTP Batch Optimization | **Merged** | PR #18 (`b7cc350`) | Merge เข้า `main` เรียบร้อย (`React.cache()` RSC dedup, JWE `cookieCache`, live API/Super Admin checks, Neon HTTP `db.batch()`, `staleTimes.dynamic = 30`, `"regions": ["sin1"]`, post-mutation refresh, full-document `/admin/invites` & sign-out cache clear) |
| **Phase 1.8 (`P1_8`)** | iOS PWA Numeric Input Layout Stability Fix *(Urgent UX Feedback)* | **Queued (Next)** | — | `boss` รายงานบั๊ก: เมื่อแตะช่องกรอกตัวเลขทุกจุดในแอป ตัว UI / sheet เด้งโยกไปมา/glitch — ต้องล็อกตำแหน่ง UI ให้นิ่งอยู่กับที่และแสดงแป้นตัวเลขขึ้นมาเฉยๆ ในทุกจุดก่อนเริ่ม Phase 2 |
| **Phase 2** | Smart Reminder & Recurring (Tab 2) | **Not Started** | — | ต่อจาก `P1_8` (`P2_CONTRACT.md`): `recurring_rules` CRUD (`MONTHLY`/`YEARLY`, `AUTO_CHARGE`/`MANUAL_PAY`, non-retroactive price updates), `/api/cron/recurring`, iOS Web Push (`push_subscriptions`), `[Mark as Paid]` *(ต้องขออนุมัติ `boss` ก่อนติดตั้ง `web-push` หรือ package ใหม่)* |
| **Phase 3** | AI Quick Input & Statement Reconciliation | **Not Started** | — | Gemini Structured Output + RAM-only slip/PDF/CSV + Magic Bytes + `src/domain/reconciliation.ts` |
| **Phase 4** | Hardening, Passkey, E2E & Pen-Test | **Not Started** | — | Passkey (Face ID), Playwright iPhone Viewport E2E, DAST & Manual Pen-Test |

---

## 2. Verification Baseline ล่าสุด (`main` @ `b7cc350`)
- `npm run typecheck`: PASS (0 errors)
- `npm run lint`: PASS (0 errors, 0 warnings)
- `npm run test`: PASS (32 test files, 182 tests)
- `npm run db:check`: PASS
- `npm run build`: PASS (Next.js 16 Turbopack clean build, 9/9 static pages without runtime secrets)
- `npm audit --audit-level=high`: PASS (0 vulnerabilities)
- `tech-lead` Review: `APPROVE WITH NOTES` (`docs/reviews/P1_7-review.md`)
- `qa-reviewer` Audit: `PASS` (`docs/reports/qa-P1_7.md`)
- `security-auditor` Re-audit: `PASS` (0 `CRITICAL` / 0 `HIGH` / 0 `MEDIUM` after `b9d71f7` & `fdc2b7e`)
- GitHub Security: Branch Ruleset `Protect main` Active · Secret Scanning + Push Protection ON · CodeQL ON (`v4.39.5`) · Dependabot version PRs silenced (`open-pull-requests-limit: 0`, Security Updates ON)

---

## 3. สิ่งที่รอฝั่งผู้ใช้ (External / Production Notes)
- การตั้งค่า Neon PostgreSQL, Google OAuth, Email SMTP และ Vercel Environment สำหรับ Phase 0 ตรวจสอบโดยผู้ใช้ทางฝั่งเว็บเรียบร้อยแล้ว และ `vercel.json` ระบุ `"regions": ["sin1"]` ให้ตรงกับ Neon PostgreSQL (`ap-southeast-1`)
- สำหรับ **Phase 2** ในรอบถัดไป อาจต้องเพิ่ม environment variables เช่น `CRON_SECRET` และ Web Push VAPID keys ตามที่ระบุใน `P2_CONTRACT.md`

---

## 4. Next Step
- **Urgent Next Round (`P1_8` — Numeric Input UI Stability Fix):** ตรวจสอบสาเหตุที่ช่องกรอกตัวเลขทุกจุดในแอปขยับ/เด้ง/glitch บน iOS PWA เมื่อแตะโฟกัส (เช่น `BottomSheet`, `TransactionSheet`, `WalletsManager`, `SignInCardActions` OTP ฯลฯ) แล้วร่าง `docs/contracts/P1_8_CONTRACT.md` ให้ `boss` อนุมัติก่อนแก้ไขให้ UI ล็อกตำแหน่งนิ่งอยู่กับที่
- **Next Planned Feature Round (`Phase 2`):** หลัง `P1_8` merge แล้ว ร่าง `docs/contracts/P2_CONTRACT.md` (Phase 2: Smart Reminder & Recurring) พร้อมขออนุมัติ npm package (`web-push` หากใช้) และส่งให้ `boss` พิจารณา `Approve` ก่อนเริ่มเขียนโค้ด
