# QA Verification Report — `P4_7` (`feat/p4-7-ledger-search-triage`)

- **Verdict:** `PASS`
- **Role:** `qa-reviewer`
- **Branch / Commits Audited:** `feat/p4-7-ledger-search-triage` @ `2293663` + QA E2E flow addition @ `85042ac` (diffed against `main` @ `cf51bd8`; Tech Lead review at `docs/reviews/P4_7-review.md`)
- **Contract:** `docs/contracts/P4_7_CONTRACT.md` (`AC-1` through `AC-5`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW / NOTES
1. **Unreachable `canSaveAndNext` vs `isTransactionUncategorized` type-match nuance (tracked from Tech Lead `LOW-3`):** `isTransactionUncategorized` (`src/components/ledger/ledger-view.tsx:74-88`) checks `!categoryMap.has(tx.categoryId)`, whereas `canSaveAndNext` (`src/components/ledger/transaction-sheet.tsx:446-461`) also checks `c.type === editingCategoryType`. Unreachable under backend validation; aligning in a future pass keeps a single source of truth.
2. **Error banner presentation during open sheet (`LedgerView` + `TransactionSheet`):** When a background `Save & Next` `PATCH` fails, `mutationError` renders inside `<BottomSheet>` via `externalError` (`src/components/ledger/transaction-sheet.tsx:958-977`) as well as behind the sheet on `LedgerView` (`src/components/ledger/ledger-view.tsx:1104-1121`) so dismissing or closing the sheet preserves visibility until acknowledged.

---

## PASS

### 1. Contract Acceptance Criteria (`AC-1` – `AC-5`)
- **`AC-1` Pure Search, Filter & Triage Queue Helpers (`src/components/ledger/ledger-view.tsx`):**
  - `matchesLedgerSearch` (`lines 90-119`): trims and lowercases queries, returns `true` for empty/whitespace input, and matches EN/TH substrings across `tx.merchant`, `tx.note`, matched category name, source wallet alias, and destination wallet alias (`toWalletId`).
  - `filterLedgerTransactions` (`lines 121-152`): applies `typeFilter`, `walletFilter` (matching `walletId` or `toWalletId`), unified `categoryFilter` (`"ALL" | "UNCATEGORIZED" | categoryId`), and `searchQuery`.
  - `findNextUncategorizedTransaction` (`lines 154-192`) and `countRemainingUncategorized` (`lines 194-210`): traverse sequentially with wrap-around, strictly exclude `currentTxId` / dual IDs (`editingTx.id` + `editingResolvedId`) and `TRANSFER`, and safely ignore `null`/`undefined`/empty IDs.
- **`AC-2` Ledger Search Bar, Unified Category Filter & Active-Filter Summary (`src/components/ledger/ledger-view.tsx`):**
  - `#ledger-search` (`lines 1181-1207`): `type="text"`, `inputMode="search"`, `enterKeyHint="search"`, `h-12 min-h-12`, `text-base` (`16px`), solid `bg-surface`, leading `Search` icon, and trailing clear `X` button (`h-11 w-11 min-h-11 min-w-11` >= `44px`) shown when `searchQuery.length > 0`.
  - Paired Wallet + Category `SelectField` row (`lines 1255-1291`): `grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2`, `surface="surface"`, `tone={isUncategorizedFilterActive ? "warning" : "default"}`, and synchronized state handlers (`lines 1033-1061`) clearing incompatible `TRANSFER` / `categoryFilter` combinations without nested state updates.
  - Active-filter summary row (`lines 1293-1309`): localized `filteredResultsSummary` in `tabular-nums` paired with a `min-h-11` `clearFilters` button, while preserving `isAllUncategorizedDone` (`lines 1027-1031`, `1352-1401`) only when no search/wallet narrowing hides items.
- **`AC-3` Rapid "Save & Next" Uncategorized Triage (`src/components/ledger/transaction-sheet.tsx` & `src/components/ledger/ledger-view.tsx`):**
  - `<BottomSheet>` stays continuously mounted across transitions while `<TransactionSheetForm key={resolvedFormKey}>` (`lines 194-904`, `948-950`, `978-992`) resets inner form state cleanly without backdrop flicker or scroll-lock thrash.
  - `wasOpenRef` / `getIsAlreadyOpen` (`lines 227-235`, `925-931`) resets sheet scroll position and focuses `<form ref={formRef} tabIndex={-1}>` with `{ preventScroll: true }` strictly on in-sheet `Save & Next` transitions without triggering the iOS soft keyboard.
  - `canSaveAndNext` (`lines 446-461`) renders `Save & Next` (`min-h-12`, `tabular-nums`, `bg-brand-accent`) + `Save & Close` (`min-h-12`, `border-border-subtle bg-elevated`) strictly when editing an uncategorized non-`TRANSFER` item with `remainingUncategorizedCount > 0` and `onSaveAndNext` provided.
  - Counter-based `activeSubmissionsRef` + `hasActiveSubmissionRef` (`lines 211-241`, `924`, `933-946`) guards safe dismissal, and `externalError` (`lines 958-977`) renders an inline `role="alert"` banner with a `min-h-11 min-w-11` close button inside the sheet if an optimistic background mutation fails.
- **`AC-4` Cohesive `QuickInputBar` Visual Refresh (`src/components/ledger/quick-input-bar.tsx`):**
  - Header row (`lines 218-236`) renders `Sparkles` inside `h-7 w-7 rounded-lg bg-elevated text-brand-accent` and `/reconcile` pill link (`min-h-11 rounded-xl border border-border-subtle bg-elevated`).
  - Input bar (`lines 238-278`) aligns `h-12 min-h-12` `text-base` input, `h-12 w-12` slip camera trigger, and `h-12 min-h-12` `bg-brand-accent` submit CTA while preserving `QUICK_INPUT_IMAGE_ACCEPT`, `sanitizeDiagnosticDetail`, solid opaque surfaces, and zero `backdrop-blur`.
- **`AC-5` Bilingual i18n, Design System Hygiene & E2E Coverage:**
  - `messages/en.json` and `messages/th.json`: **100% key parity** (`455` EN keys / `455` TH keys; `0` missing keys; `0` placeholder mismatches).
  - Static audit of `ledger-view.tsx`, `transaction-sheet.tsx`, and `quick-input-bar.tsx`: `0` raw Tailwind palette colors, `0` `backdrop-blur` occurrences, `0` `type="number"` inputs, `0` `any`/`@ts-ignore`/`@ts-expect-error`, `0` debug `console.*` or `TODO`/`FIXME` leftovers, `>= 16px` inputs, `>= 44px` tap targets, `tabular-nums` on counts/amounts/dates, and Thai-safe line heights.
  - Added mobile E2E test #5 in `tests/e2e/finance-flows.spec.ts:346-484` (`85042ac`) verifying `#ledger-search` (`>= 16px`, zero horizontal overflow, `>= 44px` clear button), unified Category `SelectField` + Uncategorized pill/banner sync, continuous `BottomSheet` mount across `Save & Next`, and DB persistence across `page.reload()`.

---

## Independent Verification Gate Results
- `npm run typecheck` (`next typegen && tsc --noEmit`): **PASS** (`0` errors).
- `npm run lint` (`eslint .`): **PASS** (`0` errors, `0` warnings).
- `npm run test` (`vitest run`): **PASS** (`62` test files passed, `413` tests passed).
- `npm run build` (`next build`): **PASS** (Next.js `16.4.6` Turbopack, `16/16` static pages, `28` routes).
- `npx playwright test --grep-invert "@requires-db"`: **PASS** (`8/8` DB-free mobile E2E tests passed on `iphone-15-chromium`).
- `npx playwright test`: **PASS** (`13/13` full Playwright E2E tests passed on `iphone-15-chromium`, including all `5` `@requires-db` tests in `tests/e2e/finance-flows.spec.ts`).
