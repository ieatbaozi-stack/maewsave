# QA Verification Report — `P1_8`

- **Verdict:** `PASS`
- **Contract:** `docs/contracts/P1_8_CONTRACT.md`
- **Branch:** `fix/p1-8-numeric-input-stability`
- **Audited Commit:** `eed3081` *(Tech Lead review archived in `docs/reviews/P1_8-review.md`)*
- **Auditor:** `qa-reviewer`

---

## `CRITICAL`
None.

## `HIGH`
None.

## `MEDIUM`
None.

---

## `PASS`

### 1. Contract Acceptance Criteria (`AC-1` – `AC-5`)
- **AC-1 (`src/app/globals.css`, `src/components/layout/app-shell.tsx`):**
  - `src/app/globals.css:85-101`: Both `html` and `body` set `overflow-x: clip;` and `overscroll-behavior-y: none;` (eliminating the implicit `body` scroll container caused by `overflow-x: hidden`), and `body` uses `min-height: 100svh;` instead of `100dvh`.
  - `src/components/layout/app-shell.tsx:148`: Root container uses `min-h-svh`, with the decoupled fixed ambient background layer at lines `149-160`.
- **AC-2 (`src/components/ui/bottom-sheet.tsx`, `src/components/ui/__tests__/bottom-sheet.test.tsx`):**
  - `src/components/ui/bottom-sheet.tsx:130-188,289-294,350-358`: Applies true iOS scroll lock (`html` `overflow: hidden; overscroll-behavior: none;` + `body` `position: fixed; top: -scrollY; left: 0; right: 0; width: 100%; overflow: hidden`) on open and synchronously restores prior inline styles + `window.scrollTo(0, scrollSnapshot.scrollY)` on close/unmount.
  - `src/components/ui/bottom-sheet.tsx:234,243-245,296,363`: Passes `{ preventScroll: true }` on both `sheetRef.current?.focus` and `opener.focus`, and keeps `onClose` in `onCloseRef` so inline `onClose` handlers do not re-trigger the scroll-lock effect.
  - `src/components/ui/bottom-sheet.tsx:98-124,298-330,434-445`: Syncs `overlayRef` directly via DOM ref (`height` and `translate3d(0, offsetTopPx, 0)`) using pure `computeBottomSheetViewportBounds` on `visualViewport` `resize`/`scroll` without React state churn or CSS transitions on the overlay, and moves backdrop to `absolute inset-0 bg-canvas/85`.
  - `src/components/ui/bottom-sheet.tsx:194-211,247-265,430-431,460-462,490-496`: Replaces `max-h-[90dvh]` with `max-h-[min(90svh,calc(100%-env(safe-area-inset-top,0px)-0.75rem))]`, eliminates idle `transition-transform duration-150` via `shouldAnimateSnapBack`, adds `overscroll-contain` to `scrollBodyRef`, and scrolls focused controls inside `scrollBodyRef` via `computeScrollContainerDelta` without calling `scrollIntoView()`.
  - `src/components/ui/__tests__/bottom-sheet.test.tsx:50-187`: 10 tests pass covering hydration snapshots, empty SSR when open, `computeBottomSheetViewportBounds`, `applyIosScrollLock`/`restoreIosScrollLock`, and `computeScrollContainerDelta`.
- **AC-3 (`src/components/auth/sign-in-ambient-shell.tsx`, `src/components/auth/__tests__/sign-in-ambient-shell.test.tsx`):**
  - `src/components/auth/sign-in-ambient-shell.tsx:89-103`: `<main>` uses `min-h-svh flex-col` (removing `min-h-dvh`, `justify-center`, and `overflow-hidden`), centers the card stack with `my-auto`, and places `<AnimatedGradientBackground>` in a decoupled `pointer-events-none fixed inset-0 -z-10 overflow-hidden` wrapper.
  - `src/components/auth/sign-in-ambient-shell.tsx:28-66,85,104-142`: Uses opacity-only `getSignInCardMotion` presets (zero `y` or `scale` transform ancestors around `#signin-otp`, `#signin-email`, `#signin-invite-code`) and hydration-safe `usePrefersReducedMotion()`.
  - `src/components/auth/__tests__/sign-in-ambient-shell.test.tsx:11-128`: 4 tests pass verifying opacity-only motion presets, reduced-motion behavior, SSR markup structure, and SSR determinism across `matchMedia` states.
- **AC-4 (`WalletsManager`, `TransactionSheet`, `SignInCardActions`, `numeric-inputs-stability.test.ts`):**
  - `src/components/settings/wallets-manager.tsx:30-32,99-112,462-516`: `#wallet-statement-day` and `#wallet-due-day` use `type="text" inputMode="numeric" pattern="[0-9]*" maxLength={2}` with `sanitizeDayDigitsInput` (`\D` strip + 2-digit cap), `parseOptionalDay` (1–31), `min-h-12`, `text-base`, and `tabular-nums`; `#wallet-initial-balance` uses `type="text" inputMode="decimal" text-base tabular-nums` with integer-satang `parseBahtToSatang`.
  - `src/components/ledger/transaction-sheet.tsx:249-258,268-392`: `#tx-amount` uses `type="text" inputMode="decimal" min-h-14 text-[24px] font-bold tabular-nums` (`>= 16px`), and all sibling inputs/selects use `text-base` (`16px`) and `min-h-12`.
  - `src/components/auth/sign-in-card-actions.tsx:377-386,412-426,491-507`: `#signin-otp` uses `type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}` with `text-base tabular-nums` and digit sanitization; `#signin-email` and `#signin-invite-code` use `text-base` and `min-h-12`.
  - `src/components/__tests__/numeric-inputs-stability.test.ts:12-94`: 6 tests pass verifying `sanitizeDayDigitsInput`, root CSS/AppShell rules, BottomSheet invariants, and numeric input attributes across all 3 forms.
- **AC-5 (Independent Mechanical Quality Gates):**
  - `npm run typecheck`: **PASS** (`next typegen && tsc --noEmit`, 0 errors)
  - `npm run lint`: **PASS** (`eslint .`, 0 errors, 0 warnings)
  - `npm run test`: **PASS** (`34` test files, `200` tests passed, 0 skipped)
  - `npm run build`: **PASS** (`next build`, 18 routes compiled, 9/9 static pages generated)
  - `npm run db:check`: **PASS** (`drizzle-kit check`)
  - `npm audit --audit-level=high`: **PASS** (0 high/critical vulnerabilities; 1 low in dev dependency `minimatch`)

### 2. `docs/DESIGN.md`, i18n Parity, iOS PWA & Public Repo Hygiene
- **Design Tokens & Surfaces:** Semantic CSS tokens only (`bg-canvas`, `bg-surface`, `bg-elevated`, `border-border-subtle`, `text-text-primary`, `text-text-secondary`, `bg-brand-accent`, `text-brand-accent-fg`, `text-status-expense`, etc.); zero raw Tailwind palette colors and zero `backdrop-blur`; Light/Dark contrast preserved.
- **iOS PWA Ergonomics & Motion:** `4px`/`8px` spacing grid, tap targets `>= 44px` (`h-11 w-11`, `min-h-11`, `min-h-12`, `min-h-14`), all form inputs/selects `>= 16px`, `tabular-nums` on monetary/day/date/OTP fields, `pt-safe`/`pb-safe` safe-area insets respected, hydration-safe `usePrefersReducedMotion()` (`useSyncExternalStore`).
- **i18n Parity:** `messages/th.json` and `messages/en.json` both contain **219** keys with **0** missing keys and zero hardcoded user-facing UI strings in audited components.
- **Public Repo Hygiene:** Zero TypeScript escape hatches (`any`, `@ts-ignore`, `@ts-expect-error`), zero PII, zero local paths, zero secrets, and zero unapproved npm packages.

---

## Non-Blocking Observations (`LOW`)
1. `src/components/ui/bottom-sheet.tsx:450-454`: `onTransitionEnd` does not guard `event.target === event.currentTarget`, so a bubbling child `transition-colors` ending during the 150ms snap-back window could clear `isSnappingBack` slightly early (idle typing/normal usage is unaffected).
2. `src/components/ui/bottom-sheet.tsx:279-366`: A programmatic `open=false` mid-touch-drag does not reset `dragOffsetPx`/`isDragging` (relevant only if the same mounted instance were reopened after a mid-drag programmatic close).
3. `src/app/sign-in/error.tsx:14`: Uses `min-h-dvh` on the error fallback (out of `P1_8` scope; contains no form inputs).
