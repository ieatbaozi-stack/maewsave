# QA Verification Report — `P5_1` (`feat/p5-1-mom-insights-csv-export`)

- **Verdict:** `PASS WITH NOTES`
- **Role:** `qa-reviewer`
- **Branch / Commit Audited:** `feat/p5-1-mom-insights-csv-export` @ `c633c68` (diff `c4f9307..c633c68`; Tech Lead review archived at `docs/reviews/P5_1-review.md`)
- **Contract:** `docs/contracts/P5_1_CONTRACT.md` (`AC-1` through `AC-5`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW / NOTES
1. **Sub-0.5% delta wording (`src/domain/money.ts:276-287`, `src/components/ledger/mini-summary-widget.tsx:171-185`):** When `0 < |deltaSatang| < 0.5%` of `previousExpenseSatang`, `compareMonthlySpending` returns `direction: "UP"` or `"DOWN"` with `deltaPercent: 0` due to `BigInt` half-up integer rounding, rendering `"0% more than last month (+฿...)"` / `"เพิ่มขึ้น 0% จากเดือนก่อน (+฿...)"`. This matches `P5_1_CONTRACT.md` §1.1 literally (`FLAT` only when `deltaSatang === 0`); a `<1%` phrasing refinement can be considered in a future UI polish pass.
2. **Client CSV export scope follows loaded month list (`src/services/transactions.ts:355-358`, `src/components/ledger/ledger-view.tsx:1143-1149`):** `getLedgerOverview` caps the loaded `transactions` slice at `500` rows per month, so `handleExportCsv` exports up to 500 rows from `filteredTransactions` (aligned with `P5_1_CONTRACT.md` §1.5).
3. **Export CSV button state during month switch (`src/components/ledger/ledger-view.tsx:1415-1438`):** While `isLoadingMonth` is `true`, the Export CSV button stays rendered in a `disabled` state showing the previous month's row count until the new month overview resolves, matching `P5_1_CONTRACT.md` §1.5.
4. **Light-mode token contrast note (`src/components/ledger/mini-summary-widget.tsx:148-155`):** `--status-income` (`#059669`) on `--bg-elevated` (`#F1F3F5`) inherits the existing `docs/DESIGN.md` token pair (~3.4:1 for `12px` text), consistent with `mini-summary-widget.tsx:203, 435, 513`.

---

## PASS

### 1. Contract Acceptance Criteria (`AC-1` – `AC-5`)
- **`AC-1` Pure `BigInt` Month-over-Month Spending Math (`src/domain/money.ts:39-47, 240-288`, `src/domain/__tests__/money.test.ts:260-395`):**
  - Exports `SpendingComparisonDirection` (`"UP" | "DOWN" | "FLAT" | "NO_BASELINE"`), `MonthlySpendingComparison`, and `compareMonthlySpending`.
  - Validates both inputs via `assertSafeSatang` (`Number.isSafeInteger`), throwing `RangeError` on non-safe integers, floats, `NaN`/`Infinity`, `deltaSatang` overflow, or `deltaPercent` overflow.
  - Uses pure `BigInt` arithmetic (zero floats) for delta and half-up integer percentage rounding `(absDeltaBig * 100n + previousBig / 2n) / previousBig`.
  - Returns `NO_BASELINE` with `deltaPercent: null` when `previousExpenseSatang <= 0`, and `FLAT` with `deltaPercent: 0` when `deltaSatang === 0`.
  - Verified by `24` passing tests in `src/domain/__tests__/money.test.ts`.
- **`AC-2` Single-Batch `previousMonthlyTotals` & Optimistic Sync (`src/domain/ledger-types.ts:82`, `src/services/transactions.ts:42-99, 348-445, 575-586`, `src/domain/ledger-optimistic.ts:51-86, 121-138, 188-197`):**
  - `getLedgerOverview` computes `previousMonth = shiftYearMonth(month, -1)` and appends `buildMonthlyTypeAggQuery(db, userId, previousMonthRange)` inside the existing single Neon HTTP `db.batch([...])` call (`8` queries for normal months; `7` queries returning `previousMonthlyTotals: null` at the `1900-01` boundary), strictly scoped by `eq(transactions.userId, userId)`.
  - Shared `buildMonthlyTotalsFromAggRows` aggregates `INCOME`, `EXPENSE`, `TRANSFER`, and nets `REFUND` against `EXPENSE` using `BigInt` accumulators with safe-integer bounds checks.
  - `applyTransactionMutationToOverview` incrementally updates `previousMonthlyTotals` across add, edit, delete, `REFUND`, and cross-month date moves via `applyMonthlyTotalsMutation`, while preserving `null` or `undefined` when absent.
  - Verified by `21` tests in `src/services/__tests__/finance-services.test.ts` and `6` tests in `src/domain/__tests__/ledger-optimistic.test.ts`.
- **`AC-3` Formula-Safe Bilingual CSV Export (`src/domain/csv-export.ts:1-118`, `src/domain/__tests__/csv-export.test.ts:1-267`):**
  - Pure domain module with zero `next-intl`, DOM, `services/`, or DB runtime imports.
  - Outputs `CSV_UTF8_BOM` (`"\uFEFF"`) + RFC-4180 CRLF (`"\r\n"`) rows across all 10 localized columns (`Date`, `Type`, `Merchant`, `Amount (THB)`, `Wallet`, `Destination Wallet`, `Category`, `Note`, `Reconciled`, `Source`).
  - `sanitizeCsvCell` neutralizes formula injection at start (`=`, `+`, `-`, `@`, `\t`, `\r`) and after leading whitespace or ASCII control characters (`^[\s\u0000-\u001f\u007f]+[=+\-@]`), then applies RFC-4180 double-quote escaping.
  - Formats `Amount (THB)` via `satangToInputString(tx.amountSatang)` (exact integer-satang decimal string, zero floats).
  - `buildLedgerCsvFilename` validates `getMonthRange(month) !== null` and restricts filenames strictly to `maewsave-${month}.csv` or `maewsave-ledger.csv`.
  - Verified by `8` passing tests in `src/domain/__tests__/csv-export.test.ts`.
- **`AC-4` MoM Delta Pill & RAM-Only CSV Export UI (`src/components/ledger/mini-summary-widget.tsx:87-92, 144-189`, `src/components/ledger/ledger-view.tsx:251-276, 1105-1161, 1415-1438`):**
  - `MiniSummaryWidget` renders the semantic MoM Delta Pill (`DOWN` -> `TrendingDown` + `text-status-income`, `UP` -> `TrendingUp` + `text-status-expense`, `FLAT` -> `Minus` + `text-text-secondary`), using `tabular-nums`, `flex-wrap`, `aria-hidden="true"` icons, and body-inherited `line-height: 1.5` (`src/app/globals.css:103`) safe for Thai tone marks. Hidden cleanly on `NO_BASELINE`, `null`/`undefined`, and `isLoadingMonth`.
  - `LedgerView` renders the `min-h-11` (`>= 44px`) Export CSV button only when `filteredTransactions.length > 0`, displays unfiltered vs. filtered localized counts with `tabular-nums`, disables while `isLoadingMonth`, handles RAM-only `Blob` download with `1000ms` deferred `URL.revokeObjectURL` cleanup for iOS WebKit reliability (and synchronous revocation on pre-initiation errors), clears stale `mutationError`, surfaces `t("actionError")` on failure, and shows localized confirmation toast `toastExportedCsv`.
  - Verified by `7` tests in `src/components/ledger/__tests__/mini-summary-widget.test.tsx` and `12` tests in `src/components/ledger/__tests__/ledger-view.test.tsx`.
- **`AC-5` Bilingual i18n, Design System, Strict TypeScript & Mobile Ergonomics (`messages/en.json`, `messages/th.json`, `src/app/globals.css`):**
  - `messages/en.json` and `messages/th.json` each contain `485` leaf keys with `0` missing keys and `0` placeholder mismatches (`{percent}`, `{amount}`, `{count}` verified across both locales).
  - Zero hardcoded UI strings, zero raw Tailwind palette colors, zero `backdrop-blur`, zero `any` / `@ts-ignore` / `@ts-expect-error` across modified/created source files.
  - All controls satisfy `>= 44px` tap target height (`min-h-11`), `>= 16px` input sizing (`src/app/globals.css:120`), and solid opaque surfaces.

---

## Independent Verification Gate Results
- `npm run typecheck` (`next typegen && tsc --noEmit`): **PASS** (`exit 0`, `0` errors)
- `npm run lint` (`eslint .`): **PASS** (`exit 0`, `0` errors, `0` warnings)
- `npm run test` (`vitest run`): **PASS** (`exit 0`, `65` test files passed, `454` tests passed)
- `npm run build` (`next build`): **PASS** (`exit 0`, Next.js `16.4.6` Turbopack, `16/16` static pages, `28` routes)
- `npx playwright test --grep-invert "@requires-db"`: **PASS** (`exit 0`, `8/8` DB-free mobile E2E tests passed on `iphone-15-chromium`)
