# Project Progress (`docs/team/PROGRESS.md`)

> อัปเดตล่าสุดอิงจาก `git log` บน `main` ณ commit `0212635` (PR #14 merged) และ branch `feat/p1-6-app-wide-theme-transitions`

## 1. สถานะภาพรวมตาม Roadmap (`docs/ROADMAP.md`)

| Phase | เป้าหมาย | สถานะโค้ด | PR / Commit | หมายเหตุ |
|---|---|---|---|---|
| **Phase 0** | Foundation, Passwordless Invite-Only Auth, Design Tokens, iOS PWA Shell, CI/CD | **Merged** | PR #4 (`f366bdd`) | โค้ดครบ + CI/CodeQL/Gitleaks/Branch Ruleset เขียว; External Env & Production setup ตรวจสอบโดยผู้ใช้ทางฝั่งเว็บแล้ว |
| **Phase 1** | Core Ledger & Virtual Wallets (Tab 1 - Basic) | **Merged** | PR #5 (`c94264f`) | Domain math (`money.ts`, `billing-cycle.ts`, `ledger-optimistic.ts`), CRUD APIs + DB rate limits, Settings UI, Tab 1 Mini Summary + Bottom Sheet + Optimistic UI, 27 test files / 138 tests ผ่านครบ |
| **Team Governance** | Antigravity-Native Multi-Agent Setup & Pre-PR Governance | **Merged** | PR #6 (`2fd036a`) | ตั้งค่า `TEAM.md`, `.agents/`, contracts/reviews workflow และ `pre-pr-gate` เรียบร้อย |
| **Phase 1.5 (`P1_5`)** | Ambient Emerald Jade UI Polish & Dependabot Hygiene | **Merged** | PR #14 (`0212635`) | Merge เข้า `main` เรียบร้อย พร้อมปิด/supersede Dependabot PRs #7–#13 (`open-pull-requests-limit: 0`, CodeQL `v4.39.5`, `framer-motion`, `AnimatedGradientBackground` บน Sign-In & Ledger Hero Summary) |
| **Dual-Harness Setup** | Dual-Harness Claude Code + Antigravity Team Setup | **Open PR / CI Green** | PR #15 (`chore/dual-harness-team-setup`) | เปิด PR คู่ขนานและ CI ผ่านเขียวแล้ว (แยกไฟล์ไม่ชนกับ `P1_6` 100%) |
| **Phase 1.6 (`P1_6`)** | App-Wide Emerald Jade Ambient Theme, Animated Fat Cat Loader & Smooth Transitions | **Ready for PR / Pending `boss` Merge** | `feat/p1-6-app-wide-theme-transitions` (`a3f0521` / QA `6fc0830`) | Persistent `AnimatedGradientBackground` บน `AppShell`, `FatCatLoader` พร้อม `AnimatePresence` across loading boundaries & Ledger month switching, `PageTransition` + route overlay + nav active pill, hydration-safe `BottomSheet` body portal, และ strict CSS color allowlist |
| **Phase 2** | Smart Reminder & Recurring (Tab 2) | **Not Started** | — | รอบถัดไป (`P2_CONTRACT.md`): `recurring_rules` CRUD (`MONTHLY`/`YEARLY`, `AUTO_CHARGE`/`MANUAL_PAY`, non-retroactive price updates), `/api/cron/recurring`, iOS Web Push (`push_subscriptions`), `[Mark as Paid]` *(ต้องขออนุมัติ `boss` ก่อนติดตั้ง `web-push` หรือ package ใหม่)* |
| **Phase 3** | AI Quick Input & Statement Reconciliation | **Not Started** | — | Gemini Structured Output + RAM-only slip/PDF/CSV + Magic Bytes + `src/domain/reconciliation.ts` |
| **Phase 4** | Hardening, Passkey, E2E & Pen-Test | **Not Started** | — | Passkey (Face ID), Playwright iPhone Viewport E2E, DAST & Manual Pen-Test |

---

## 2. Verification Baseline ล่าสุด (`feat/p1-6-app-wide-theme-transitions` บนฐาน `main` `0212635`)
- `npm run typecheck`: PASS (0 errors)
- `npm run lint`: PASS (0 errors, 0 warnings)
- `npm run test`: PASS (31 test files, 172 tests)
- `npm run build`: PASS (Next.js 16 Turbopack clean build without runtime secrets)
- `npm audit`: PASS (0 vulnerabilities)
- `tech-lead` Review (`docs/reviews/P1_6-review.md`): `APPROVE WITH NOTES` (Round 1 `REQUEST CHANGES` ที่ `bfd7cb2` → Round 2 `APPROVE WITH NOTES` ที่ `a3f0521`, 0 CRITICAL/HIGH/MEDIUM)
- `qa-reviewer` Audit (`docs/reports/qa-P1_6.md`): `PASS` (0 CRITICAL/HIGH/MEDIUM)
- `security-auditor` Audit: `PASS` (0 CRITICAL / 0 HIGH / 0 MEDIUM / 0 LOW)
- GitHub Security: Branch Ruleset `Protect main` Active · Secret Scanning + Push Protection ON · CodeQL ON (`v4.39.5`) · Dependabot version PRs silenced (`open-pull-requests-limit: 0`, Security Updates ON)

---

## 3. สิ่งที่รอฝั่งผู้ใช้ (External / Production Notes)
- การตั้งค่า Neon PostgreSQL, Google OAuth, Email SMTP และ Vercel Environment สำหรับ Phase 0 ตรวจสอบโดยผู้ใช้ทางฝั่งเว็บเรียบร้อยแล้ว
- สำหรับ **Phase 2** ในรอบถัดไป อาจต้องเพิ่ม environment variables เช่น `CRON_SECRET` และ Web Push VAPID keys ตามที่ระบุใน `P2_CONTRACT.md`

---

## 4. Next Step
- **Current Open / Pending PRs:** Review & merge PR #15 (`chore/dual-harness-team-setup`) และเปิด/merge PR สำหรับ `P1_6` (`feat/p1-6-app-wide-theme-transitions`) โดย `boss`
- **Next Planned Feature Round (`Phase 2`):** ร่าง `docs/contracts/P2_CONTRACT.md` (Phase 2: Smart Reminder & Recurring) พร้อมขออนุมัติ npm package ที่จำเป็น และส่งให้ `boss` พิจารณา `Approve` ก่อนเริ่มเขียนโค้ด
