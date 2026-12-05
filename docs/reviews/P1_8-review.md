# Tech Lead Review Report — `P1_8` (`fix/p1-8-numeric-input-stability`)

- **Verdict:** `APPROVE WITH NOTES`
- **Contract Reviewed:** `docs/contracts/P1_8_CONTRACT.md`
- **Commit Reviewed:** `eed3081` (`fix/p1-8-numeric-input-stability`, diff verified across `main..HEAD`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW / NOTES

1. **`src/components/ui/bottom-sheet.tsx:450-454` (`dev-frontend`, non-blocking):** `onTransitionEnd` on `sheetRef` does not check `event.target === event.currentTarget` (or `event.propertyName === "transform"`). Because React `onTransitionEnd` bubbles, a child control's `transition-colors` ending during the 150ms snap-back window after a partial swipe release could clear `isSnappingBack` slightly early (idle typing/normal states are unaffected since `isSnappingBack` is `false`). Optional polish: guard with `if (event.target === event.currentTarget && isSnappingBack) { setIsSnappingBack(false); }`.
2. **`src/components/ui/bottom-sheet.tsx:279-366` (`dev-frontend`, non-blocking):** If `open` flips to `false` programmatically mid-touch-drag (before `handleTouchEnd`/`handleTouchCancel`), `dragOffsetPx` and `isDragging` are not reset when closing, which would only matter if the exact mounted `BottomSheet` instance were reopened later after a mid-drag programmatic close. Optional polish: reset drag state cleanly on close/unmount without violating React 19 hook lint rules.
3. **`src/app/sign-in/error.tsx:14` (`dev-frontend`, non-blocking / out of `P1_8` scope):** The `/sign-in` error boundary fallback still uses `min-h-dvh`. Since it contains only a Retry button (no form inputs), it poses no numeric input regression and was appropriately left untouched per `P1_8_CONTRACT.md` scope; can be aligned to `min-h-svh` in a future housekeeping pass.

---

## PASS (Verified Checklist & Evidence)

1. **Contract Scope & Role Ownership (`docs/contracts/P1_8_CONTRACT.md`):**
   - All 8 files changed in `eed3081` (`src/app/globals.css`, `src/components/layout/app-shell.tsx`, `src/components/ui/bottom-sheet.tsx`, `src/components/ui/__tests__/bottom-sheet.test.tsx`, `src/components/auth/sign-in-ambient-shell.tsx`, `src/components/auth/__tests__/sign-in-ambient-shell.test.tsx`, `src/components/settings/wallets-manager.tsx`, `src/components/__tests__/numeric-inputs-stability.test.ts`) fall strictly inside `dev-frontend` ownership and Contract Section 3. Zero new npm dependencies (`package.json` unchanged), zero backend/DB/schema/auth-logic modifications, and `FatCatLoader` / `PageTransition` contracts remain untouched.
2. **AC-1 — Root CSS & AppShell Viewport Stability:**
   - `src/app/globals.css:85-101` applies `overflow-x: clip;` and `overscroll-behavior-y: none;` on both `html` and `body`, and switches `body` `min-height` from `100dvh` to `100svh`.
   - `src/components/layout/app-shell.tsx:148` switches root wrapper to `min-h-svh` with the fixed ambient layer at lines `149-160`.
3. **AC-2 — `BottomSheet` iOS Scroll Lock, `visualViewport` Sync & Focus Containment:**
   - `src/components/ui/bottom-sheet.tsx:130-188,279-366` applies true iOS scroll lock (`html` `overflow: hidden; overscroll-behavior: none;` + `body` `position: fixed; top: -scrollY; left: 0; right: 0; width: 100%; overflow: hidden`) and synchronously restores exact prior inline styles + `window.scrollTo(0, scrollSnapshot.scrollY)` on close or unmount.
   - Passes `{ preventScroll: true }` to both `sheetRef.current?.focus({ preventScroll: true })` (line `296`) and `opener.focus({ preventScroll: true })` (line `363`), and stores `onClose` in `onCloseRef` (lines `234,243-245`) so inline `onClose` callbacks never re-trigger the scroll-lock/focus `useEffect` while typing.
   - Syncs `overlayRef` directly via DOM ref (`height` and `translate3d(0, offsetTopPx, 0)`) using pure `computeBottomSheetViewportBounds` (lines `98-124,298-330`) with zero React state churn and zero CSS transition on `overlayRef`; moves backdrop to `absolute inset-0 bg-canvas/85` (line `442`); replaces `max-h-[90dvh]` with `max-h-[min(90svh,calc(100%-env(safe-area-inset-top,0px)-0.75rem))]` (line `460`); eliminates idle `transition-transform duration-150` via `shouldAnimateSnapBack` (lines `430-431,461`); and constrains focused-control scrolling inside `scrollBodyRef` (`overflow-y-auto overscroll-contain`, line `493`) via coalesced `rAF` + `computeScrollContainerDelta` (lines `194-211,247-265,340-343`).
   - SSR hydration safety preserved via `useIsHydrated()` (`useSyncExternalStore`, `getServerHydratedSnapshot = () => false`, lines `74-92`), returning `""` on SSR even when `open={true}`.
4. **AC-3 — `SignInAmbientShell` Layout & Motion Stability:**
   - `src/components/auth/sign-in-ambient-shell.tsx:89-103` removes `min-h-dvh`, `justify-center`, and `overflow-hidden` from `<main>`, uses `min-h-svh flex-col` + `my-auto` on the card stack, and decouples `<AnimatedGradientBackground>` into `pointer-events-none fixed inset-0 -z-10 overflow-hidden` (lines `90-101`).
   - `getSignInCardMotion` (lines `28-66`) uses opacity-only presets (zero `y` or `scale` transform ancestors around `#signin-otp`, `#signin-email`, `#signin-invite-code`) and honors `usePrefersReducedMotion()` (line `85`), verified SSR-deterministic in `src/components/auth/__tests__/sign-in-ambient-shell.test.tsx`.
5. **AC-4 — Numeric Input Standardization (`TransactionSheet`, `WalletsManager`, `SignInCardActions`):**
   - `src/components/settings/wallets-manager.tsx:30-32,462-516`: `#wallet-statement-day` and `#wallet-due-day` replace `type="number"` with `type="text" inputMode="numeric" pattern="[0-9]*" maxLength={2}`, `text-base tabular-nums`, and `sanitizeDayDigitsInput` (`\D` strip + 2-digit slice) while preserving `parseOptionalDay` (1–31) and integer-satang `parseBahtToSatang` on `#wallet-initial-balance` (`type="text" inputMode="decimal" text-base tabular-nums`).
   - `src/components/ledger/transaction-sheet.tsx:249-258`: `#tx-amount` uses `type="text" inputMode="decimal" text-[24px] font-bold tabular-nums` (`>= 16px`), and all sibling inputs/selects (lines `268-392`) use `text-base` (`16px`).
   - `src/components/auth/sign-in-card-actions.tsx:377-507`: `#signin-otp` uses `type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} text-base ... tabular-nums`, `#signin-email` and `#signin-invite-code` use `text-base`.
6. **AC-5 — Design System, TypeScript, Hygiene & Independent Verification Gates:**
   - Zero `any`, `@ts-ignore`, `@ts-expect-error`, raw Tailwind palette colors, `backdrop-blur`, or leaked PII/secrets/local paths across all changed files.
   - Independent command verification on `eed3081`:
     - `npm run typecheck`: **PASS** (`next typegen && tsc --noEmit`, 0 errors)
     - `npm run lint`: **PASS** (`eslint .`, 0 errors, 0 warnings)
     - `npm run test`: **PASS** (`34` test files, `200` tests passed)
     - `npm run db:check`: **PASS** (`drizzle-kit check`)
     - `npm run build`: **PASS** (`next build`, 18 routes compiled cleanly)
     - `npm audit --audit-level=high`: **PASS** (0 high/critical vulnerabilities)
