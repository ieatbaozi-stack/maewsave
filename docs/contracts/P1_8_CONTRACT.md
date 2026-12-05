# Contract: `P1_8` — Urgent iOS PWA Numeric Input UI Stability Fix

- **Status:** `APPROVED` *(approved by `boss` on 2026-12-06)*
- **Roadmap Alignment:** `docs/ROADMAP.md` — Phase 1.8 (Urgent Pre-Phase 2 iOS PWA UX Stability Fix)
- **Branch:** `fix/p1-8-numeric-input-stability` (branched from `main` @ `b7cc350`)
- **Owner (Orchestrator):** Main
- **Assigned Roles:**
  - [ ] `architect`
  - [ ] `dev-backend`
  - [x] `dev-frontend`
  - [ ] `ops-release`
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor` *(Verification against `/sign-in` auth UI surface & DOM/style safety)*
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Eliminate UI/sheet bouncing, viewport jumping, and layout glitches when tapping or typing into any numeric input field on mobile / iOS Safari / iOS Standalone PWA (`TransactionSheet`, `WalletsManager`, `SignInCardActions` OTP), locking all sheets and surrounding layouts firmly in position while bringing up the numeric keypad cleanly.

### Root Cause Summary (Verified Against Codebase)
1. **Dynamic Viewport (`dvh`) & Nested `overflow-x: hidden` Scroll Container (`src/app/globals.css`, `src/components/layout/app-shell.tsx`, `src/components/auth/sign-in-ambient-shell.tsx`, `src/components/ui/bottom-sheet.tsx`):**
   - `body` sets `min-height: 100dvh; overflow-x: hidden;` — per CSS Overflow spec, `overflow-x: hidden` forces `overflow-y: auto`, turning `body` into a second scroll container alongside `<html>` on iOS WebKit, breaking `position: sticky` and causing focus-scroll oscillation.
   - `AppShell` (`min-h-dvh`), `SignInAmbientShell` (`min-h-dvh flex-col justify-center overflow-hidden`), and `BottomSheet` (`max-h-[90dvh]`) recalculate height on `dvh` shifts during virtual keyboard open/close, causing the centered Sign-In card and Bottom Sheet to jump vertically.
2. **Incomplete Scroll Lock & Layout-vs-Visual Viewport Fighting in `BottomSheet` (`src/components/ui/bottom-sheet.tsx`):**
   - `document.body.style.overflow = "hidden"` does not prevent iOS Safari / Standalone PWA from scrolling `window` / `<html>` when a child `<input>` inside a `position: fixed` sheet receives focus.
   - `BottomSheet` uses `fixed inset-0 flex items-end` (pinned to the full layout viewport behind the soft keyboard) plus `transition-transform duration-150` always active when not dragging, plus `focus()` without `{ preventScroll: true }`, and lacks `overscroll-contain`. Focusing inputs inside `TransactionSheet` (`#tx-amount`) or `WalletsManager` (`#wallet-statement-day`, `#wallet-due-day`, `#wallet-initial-balance`) triggers iOS native focus-scroll and `visualViewport.offsetTop` panning, shifting/bouncing the sheet, backdrop, and underlying `AppShell` chrome.
3. **`<input type="number">` WebKit Shadow-DOM & Validation Quirks (`src/components/settings/wallets-manager.tsx`):**
   - `#wallet-statement-day` and `#wallet-due-day` use `type="number" inputMode="numeric"` instead of `type="text" inputMode="numeric" pattern="[0-9]*"`, exposing iOS WebKit's native number-input stepper/selection quirks.
4. **Transform Ancestor Around Sign-In Form Inputs (`src/components/auth/sign-in-ambient-shell.tsx`):**
   - `<motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>` wraps `SignInCardActions` (`#signin-otp`, `#signin-email`), and `<AnimatedGradientBackground>` sits `absolute inset-0` inside a `min-h-dvh overflow-hidden` `<main>` instead of a decoupled `fixed inset-0 -z-10` layer.

### In Scope
1. **Root CSS & Shell Viewport Stability (`dev-frontend` — `src/app/globals.css`, `src/components/layout/app-shell.tsx`):**
   - In `src/app/globals.css`, apply `overflow-x: clip` (eliminating the implicit `overflow-y: auto` scroll container on `body`) and `overscroll-behavior-y: none` on `html, body`; switch `body` `min-height` from `100dvh` to `100svh`.
   - In `src/components/layout/app-shell.tsx`, switch root container from `min-h-dvh` to `min-h-svh`.
2. **Rock-Solid iOS Scroll Lock & Visual-Viewport-Locked `BottomSheet` (`dev-frontend` — `src/components/ui/bottom-sheet.tsx`, `src/components/ui/__tests__/bottom-sheet.test.tsx`):**
   - Implement true iOS scroll lock on open (`position: fixed; top: -scrollY; left: 0; right: 0; width: 100%; overflow: hidden` on `body` + `overflow: hidden; overscroll-behavior: none` on `html`) and restore inline styles + `window.scrollTo(0, scrollY)` synchronously on close/unmount.
   - Pass `{ preventScroll: true }` to both `sheetRef.current?.focus(...)` on open and `opener.focus(...)` on close.
   - Sync the portal overlay container directly via DOM ref (`overlayRef`) to `window.visualViewport` (`height` and `offsetTop`) with zero CSS transitions and zero React state churn on `resize`/`scroll` (using a pure exported helper `computeBottomSheetViewportBounds` covered by Vitest unit tests), move backdrop to `absolute inset-0` inside that single overlay container, replace `max-h-[90dvh]` with `max-h-[min(90svh,calc(100%-env(safe-area-inset-top,0px)-0.75rem))]`, and remove idle `transition-transform duration-150` when `dragOffsetPx === 0`.
   - Add `overscroll-contain` to the sheet's inner scroll body (`overflow-y-auto overscroll-contain`) and ensure focused controls inside the sheet are scrolled cleanly inside the sheet's own `scrollTop` (without invoking `window`-scrolling behavior).
3. **Sign-In Card & OTP Numeric Input Stability (`dev-frontend` — `src/components/auth/sign-in-ambient-shell.tsx`, `src/components/auth/sign-in-card-actions.tsx` if needed, + unit test):**
   - In `SignInAmbientShell`, switch `<main>` from `min-h-dvh flex-col justify-center overflow-hidden` to `min-h-svh flex-col` with `my-auto` on the inner card stack (no `overflow-hidden` clipping `<main>`), move `<AnimatedGradientBackground>` into a `fixed inset-0 -z-10 overflow-hidden` wrapper matching `AppShell`, and switch the card `<motion.section>` + `<motion.div>` animations to opacity-only (zero `y` transform ancestors around `#signin-otp` / `#signin-email` / `#signin-invite-code`).
   - Audit `SignInCardActions` (`#signin-otp`, `#signin-email`, `#signin-invite-code`) to verify `>= 16px` font size, `inputMode="numeric"`, and stable layout without re-render shift.
4. **Numeric Input Standardization in `WalletsManager` & Audit of `TransactionSheet` (`dev-frontend` — `src/components/settings/wallets-manager.tsx`, `src/components/ledger/transaction-sheet.tsx`):**
   - Replace `type="number"` on `#wallet-statement-day` and `#wallet-due-day` in `WalletsManager` with `type="text" inputMode="numeric" pattern="[0-9]*" maxLength={2}` and digit-only input sanitization (`replace(/\D/g, "").slice(0, 2)`), preserving `parseOptionalDay` (1–31) validation and `tabular-nums`.
   - Verify `#tx-amount` (`TransactionSheet`) and `#wallet-initial-balance` (`WalletsManager`) retain `type="text" inputMode="decimal"`, `>= 16px` font size, and `tabular-nums` inside the stabilized `BottomSheet`.
5. **Unit Tests & Verification (`dev-frontend`):**
   - Expand `src/components/ui/__tests__/bottom-sheet.test.tsx` to cover `computeBottomSheetViewportBounds`, scroll-lock style restoration logic, and `BottomSheet` SSR/attribute invariants.
   - Add Vitest coverage for `SignInAmbientShell` / numeric input attributes (`WalletsManager` / `TransactionSheet` / `SignInCardActions` where testable via `renderToString` or pure helpers).
6. **Docs Sync (`secretary`):**
   - Sync `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/ROADMAP.md`, and `docs/reports/YYYY-MM-DD.md`.

### Out of Scope (Explicit Non-Goals)
- Installing any new npm packages.
- Modifying backend API routes, database schema, Drizzle migrations, or auth security logic (`src/lib/auth.ts`, `src/services/*`, `src/app/api/*`).
- Changing `FatCatLoader` (`src/components/ui/fat-cat-loader.tsx`) or `PageTransition` (`src/components/layout/page-transition.tsx`) motion contracts unless proven necessary without breaking existing tests.
- Phase 2 features (`recurring_rules`, `/api/cron/recurring`, Web Push).

---

## 2. Dependency Approval Check
- **New npm packages required?** `No`

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `dev-frontend` | `src/app/globals.css`, `src/components/layout/app-shell.tsx`, `src/components/ui/bottom-sheet.tsx`, `src/components/auth/sign-in-ambient-shell.tsx`, `src/components/settings/wallets-manager.tsx`, `src/components/ui/__tests__/bottom-sheet.test.tsx` *(plus optional UI unit test file)* | Apply `overflow-x: clip` + `100svh`, true iOS `position: fixed` body scroll-lock + `visualViewport` bounds sync in `BottomSheet`, opacity-only/decoupled `SignInAmbientShell`, `type="text" inputMode="numeric"` for wallet billing/due days, and Vitest tests |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/ROADMAP.md`, `docs/reports/YYYY-MM-DD.md` | Sync P1_8 completion, verification baseline, and daily report |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `src/app/globals.css` uses `overflow-x: clip`, `overscroll-behavior-y: none`, and `min-height: 100svh`; `AppShell` uses `min-h-svh` (zero implicit `body` scroll container or `dvh` layout jump) | Code review + `qa-reviewer` + `npm run build` |
| AC-2 | `BottomSheet` applies true iOS scroll lock (`position: fixed; top: -scrollY` on `body` + `html` overflow lock) and restores `window.scrollTo(0, scrollY)` on close, passes `{ preventScroll: true }` on focus/restore, removes idle `transition-transform`, uses `overscroll-contain`, and syncs overlay bounds cleanly via `computeBottomSheetViewportBounds` without `max-h-[90dvh]` | Vitest (`bottom-sheet.test.tsx`) + `tech-lead` + `qa-reviewer` |
| AC-3 | `SignInAmbientShell` uses `min-h-svh`, moves `<AnimatedGradientBackground>` to `fixed inset-0 -z-10 overflow-hidden`, removes `overflow-hidden` from `<main>`, and eliminates `y` transform ancestors around `#signin-otp` / `#signin-email` / `#signin-invite-code` | Vitest SSR/render test + `tech-lead` + `qa-reviewer` |
| AC-4 | All numeric inputs (`TransactionSheet` `#tx-amount`, `WalletsManager` `#wallet-statement-day`, `#wallet-due-day`, `#wallet-initial-balance`, `SignInCardActions` `#signin-otp`) use `type="text"` with `inputMode="numeric"` or `"decimal"`, `font-size >= 16px`, `tabular-nums`, and clean validation without `<input type="number">` WebKit quirks | Code review + `qa-reviewer` |
| AC-5 | Zero regressions in `docs/DESIGN.md` semantic tokens (solid opaque surfaces, no raw Tailwind colors), TH/EN `messages/{th,en}.json` key parity, and zero auth/XSS/CSP issues; all mechanical gates (`typecheck`, `lint`, `test`, `db:check`, `build`, `npm audit --audit-level=high`) pass with 0 errors and 0 warnings | Dev Handoff Certificate + `tech-lead` + `qa-reviewer` ∥ `security-auditor` + Main + GitHub CI |

---

## 5. Non-Negotiable Compliance Checklist
- [x] Money stored & calculated strictly as `BIGINT` / integer satang (zero floats) *(unchanged)*
- [x] `src/domain/` pure TypeScript with 100% unit test coverage *(unchanged)*
- [x] Neon HTTP driver compatible (no interactive `db.transaction()`) *(unchanged)*
- [x] Zero-Trust `session.userId` scoping, Origin CSRF, DB rate limiting, Zod validation *(unchanged)*
- [x] `docs/DESIGN.md` semantic tokens only, 4px/8px grid, `tabular-nums`, `>= 16px` inputs, `>= 44px` tap targets, Bottom Sheets on mobile, all 4 UI states
- [x] TH/EN `messages/{th,en}.json` 100% key parity (zero hardcoded UI strings)
- [x] Public Repo Hygiene: zero PII, secrets, local paths, real names, or real bank/insurance brand names

---

## 6. Gate Plan & Sign-Off
1. `boss` approves `docs/contracts/P1_8_CONTRACT.md` (`No Contract, No Code`).
2. `dev-frontend` implements + commits on `fix/p1-8-numeric-input-stability` + returns **Handoff Certificate**.
3. Main runs mechanical verification independently (`typecheck`, `lint`, `test`, `db:check`, `build`).
4. `tech-lead` reviews diff → `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P1_8-review.md`).
5. `qa-reviewer` ∥ `security-auditor` pass with 0 `CRITICAL`/`HIGH`/`MEDIUM`.
6. `secretary` updates `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/ROADMAP.md`, and daily report.
7. Main re-verifies gates, pushes `fix/p1-8-numeric-input-stability`, opens PR, waits for green CI → **STOP** for `boss` merge & iPhone PWA verification.
