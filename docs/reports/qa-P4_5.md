# QA Verification Report — `P4_5` (`fix/ios-ui-overflow-polish`)

- **Verdict:** `PASS`
- **Role:** `qa-reviewer`
- **Branch / Commit Audited:** `fix/ios-ui-overflow-polish` @ `62a3278` (diffed against `main` @ `59f5c58`, Tech Lead review at `docs/reviews/P4_5-review.md`)
- **Contract:** `docs/contracts/P4_5_CONTRACT.md` (`AC-1` through `AC-4`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW / NOTES
1. **Unauthenticated-only DB-free mobile E2E scope (`tests/e2e/signin-passkey-mobile.spec.ts:84-154`):** `npx playwright test --grep-invert "@requires-db"` verifies zero horizontal overflow (`documentElement.scrollWidth <= 390` and `body.scrollWidth <= 390`), `>= 16px` inputs, and `>= 44px` bounded controls at `390x844` on `/sign-in` across theme toggles; authenticated pages and `BottomSheet` runtime touch/scroll mechanics are verified via Vitest component/source-invariant tests (`@requires-db` specs cover full DB-backed flows).
2. **`BottomSheet` DOM scroll-reset handler coverage (`src/components/ui/__tests__/bottom-sheet.test.tsx:160-177`):** `computeVerticalDragOffset` is unit-tested across finite, diagonal, negative, upward, and clamped boundaries, while `scrollTop = 0` / `scrollLeft = 0` reset and `onScroll` clamping are guarded by source-invariant assertions in Node Vitest.
3. **`ReconcileView` 3-column summary counters (`src/components/reconcile/reconcile-view.tsx:835-860, 1103-1128`):** Retains `grid min-w-0 grid-cols-3 gap-2 sm:gap-3` with `min-w-0` cards, `break-words` labels, and `tabular-nums` counts; safe for concise localized summary labels.

---

## PASS

### 1. Contract Acceptance Criteria (`AC-1` – `AC-4`)
- **`AC-1` WebKit `<input type="date">` Containment:**
  - `src/app/globals.css:110-132`: Preserves `font-size: 16px` on `input, textarea, select`, adds `min-width: 0; max-width: 100%; box-sizing: border-box;`, normalizes `input[type="date"]` (`display: block; width: 100%; min-width: 0; max-width: 100%; -webkit-appearance: none; appearance: none;`), and sets `input[type="date"]::-webkit-date-and-time-value { text-align: left; }`.
  - `src/components/ledger/transaction-sheet.tsx:444-460`: `#tx-date` carries `min-h-12 w-full min-w-0 max-w-full appearance-none rounded-xl ... text-base tabular-nums` inside `min-w-0` grid and field wrappers.
  - `src/components/reconcile/reconcile-view.tsx:1551-1570`: `#reconcile-date-${draft.candidateId}` carries `min-h-11 w-full min-w-0 max-w-full appearance-none rounded-xl ... text-base tabular-nums` inside `min-w-0` grid and field wrappers.
  - Verified by `src/components/ledger/__tests__/transaction-sheet.test.tsx` and `src/components/reconcile/__tests__/reconcile-view.test.tsx`.

- **`AC-2` `BottomSheet` Axis-Locked Scroll & Swipe Guard:**
  - `src/components/ui/bottom-sheet.tsx:218-237, 325-328, 404-463, 502, 532-539`:
    - Pure helper `computeVerticalDragOffset(deltaX, deltaY, maxDragPx = 240)` rejects non-finite inputs, non-positive `maxDragPx`, upward drags, and horizontal-dominant gestures (`Math.abs(deltaX) > Math.abs(deltaY)`), wired into `handleTouchStart` / `handleTouchMove` via `touchStartXRef` / `touchStartYRef`.
    - `sheetRef` enforces `w-full min-w-0 max-w-[480px] flex-col overflow-hidden` on solid `bg-surface`.
    - `scrollBodyRef` enforces `min-w-0 w-full overflow-y-auto overflow-x-hidden overscroll-contain overscroll-x-none touch-pan-y`, resets `scrollTop = 0` and `scrollLeft = 0` on open, and clamps `scrollLeft = 0` in `handleBodyScroll`.
    - Verified by `src/components/ui/__tests__/bottom-sheet.test.tsx` (14 tests).

- **`AC-3` Solid Opaque Surfaces, Responsive Wrapping & `docs/DESIGN.md` Ergonomics:**
  - `src/components/layout/app-shell.tsx:148-186`: Removes `<AnimatedGradientBackground />` ambient glow, keeps root on solid `bg-canvas` (`min-h-svh`), solid `bg-surface` header/bottom nav with `pt-safe`/`pb-safe`, `min-w-0` on `<main>`, and `h-11 w-11`/`min-h-11` tap targets.
  - `src/components/ledger/mini-summary-widget.tsx:91-178`: Removes radial gradient / ambient glow, keeps solid `bg-surface` card, updates 3-metric summary row to `grid min-w-0 grid-cols-2 gap-3 border-t border-border-subtle pt-3 sm:grid-cols-3`, removes `truncate` from monetary figures so digits never clip on `390px` viewports, and preserves `tabular-nums`.
  - Responsive button/filter bars & `min-w-0` wrappers across all views:
    - `src/components/ledger/transaction-sheet.tsx:267-305`: `min-w-0 space-y-3` form, `grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4`, `min-h-11 min-w-0 ... px-3 py-2 text-center leading-snug`.
    - `src/components/ledger/ledger-view.tsx:770-893, 1024-1030`: `flex flex-wrap gap-2` filter pills (`min-h-11 whitespace-nowrap px-3.5 py-2`), `min-w-0` on wallet `<select>` and transaction rows.
    - `src/components/bills/bills-view.tsx:259-350`: `flex flex-wrap gap-2` filter pills (`min-h-11 whitespace-nowrap px-3.5 py-2`), `min-w-0` wrappers.
    - `src/components/bills/recurring-rule-sheet.tsx:219-391`: `grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2` action-type buttons (`min-h-11 min-w-0 px-3 py-2 text-center leading-snug`), `min-w-0` form/field wrappers.
    - `src/components/settings/wallets-manager.tsx:392-522`: `flex flex-wrap gap-2` wallet-type buttons (`min-h-11 min-w-0 flex-1 basis-[calc(50%-0.25rem)] sm:basis-0 px-3 py-2 text-center leading-snug`), `min-w-0` form and numeric day wrappers.
    - `src/components/settings/preferences-controls.tsx:132-192`: `min-w-0` containers and `min-h-11 min-w-0 whitespace-nowrap px-2 py-2` theme buttons.
    - `src/components/reconcile/reconcile-view.tsx:1247-1281, 1512-1772`: `flex flex-wrap gap-2` decision buttons (`min-h-11 min-w-0 flex-1 basis-[calc(50%-0.25rem)] sm:basis-0 px-3 py-2 text-center leading-snug`), `min-w-0` wrappers on upload/review grids and editable fields.
    - `src/components/admin/invites-manager.tsx:210-415`: `grid min-w-0 grid-cols-2 gap-2 rounded-xl bg-elevated p-1 sm:grid-cols-4` expiry bar (`min-h-11 min-w-0 px-3 py-2 tabular-nums`) and `min-w-0` wrappers.
  - Design System, iOS PWA & 4-State Audit:
    - Zero `backdrop-blur` across `src/`.
    - Zero raw Tailwind palette colors across `src/`.
    - All `<input>`, `<textarea>`, `<select>` inherit `font-size: 16px` (`text-base` / `text-[24px]`); all interactive buttons/links meet `>= 44px` (`min-h-11` / `h-11` / `min-h-12`).
    - All 4 UI states (Loading skeleton / `FatCatLoader`, Empty with `MaewsaveMark`, Error + Retry, Optimistic / instant mutation feedback) remain intact across `LedgerView`, `BillsView`, `ReconcileView`, `WalletsManager`, `CategoriesManager`, and `InvitesManager`.

- **`AC-4` Bilingual i18n Parity & Independent Verification Gates:**
  - `messages/th.json` and `messages/en.json`: **100% key parity** (`437` keys in TH, `437` keys in EN, `0` missing keys either way; verified via JSON key diff and `src/i18n/__tests__/messages.test.ts`).
  - `npm run typecheck` (`next typegen && tsc --noEmit`): **PASS** (`0` errors).
  - `npm run lint` (`eslint .`): **PASS** (`0` errors, `0` warnings).
  - `npm run test` (`vitest run`): **PASS** (`61` test files, `395` tests passed).
  - `npm run build` (`next build`): **PASS** (Next.js `16.4.6` Turbopack, `16/16` static pages, `28` routes).
  - `npx playwright test --grep-invert "@requires-db"`: **PASS** (`8/8` tests passed on `iphone-15-chromium`, `390x844` viewport, including `/sign-in` zero horizontal overflow and bounded controls across `Light` / `Dark` / `System` theme toggles).
