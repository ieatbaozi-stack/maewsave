# Contract: `P5_1` — Month-over-Month Spending Insights & Safe Bilingual CSV Export

- **Status:** `APPROVED` *(explicitly authorized by `boss` on 2026-12-20)*
- **Roadmap Alignment:** Post-Phase 4 Financial Insights & Privacy-First Data Portability (`docs/DESIGN.md`, `docs/ARCHITECTURE.md`, `AGENTS.md` §2–4)
- **Branch:** `feat/p5-1-mom-insights-csv-export` (branched from `main` @ `c4f9307`)
- **Owner (Orchestrator):** Main
- **Assigned Roles:**
  - [ ] `architect` *(no schema or architecture change)*
  - [x] `dev-backend` *(pure `BigInt` MoM comparison math, pure formula-safe CSV export builder, single-batch previous-month aggregate in `getLedgerOverview`, optimistic update sync, TDD unit tests)*
  - [x] `dev-frontend` *(MoM Delta Pill in `MiniSummaryWidget`, client RAM-only CSV export trigger in `LedgerView`, bilingual TH/EN copy, UI tests)*
  - [ ] `ops-release` *(no dependency or CI workflow changes)*
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor` *(verifies CSV formula-injection defense, zero server file storage, tenant scoping, zero PII/credentials)*
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Help users immediately see whether this month's net spending is higher or lower than last month with zero added DB latency, and let them export their monthly (or currently filtered) transactions as an Excel/Numbers-ready Thai/English CSV file with FinTech-grade CSV formula-injection neutralization and 100% client-side RAM-only download.

### In Scope
1. **Pure `BigInt` Month-over-Month Spending Math (`dev-backend` — `src/domain/money.ts`, `src/domain/__tests__/money.test.ts`):**
   - Write Vitest unit tests first (TDD).
   - Export `SpendingComparisonDirection = "UP" | "DOWN" | "FLAT" | "NO_BASELINE"` and `MonthlySpendingComparison`:
     ```ts
     export interface MonthlySpendingComparison {
       direction: SpendingComparisonDirection;
       currentExpenseSatang: number;
       previousExpenseSatang: number;
       deltaSatang: number;
       deltaPercent: number | null;
     }
     ```
   - Export pure `compareMonthlySpending(currentExpenseSatang: number, previousExpenseSatang: number): MonthlySpendingComparison`:
     - Validates both inputs with `Number.isSafeInteger` (throws `RangeError` otherwise).
     - Computes `deltaSatang` via `BigInt` subtraction with safe-integer guard.
     - Returns `direction: "NO_BASELINE"` and `deltaPercent: null` whenever `previousExpenseSatang <= 0`.
     - Returns `direction: "FLAT"` and `deltaPercent: 0` when `deltaSatang === 0`.
     - Computes exact integer half-up percentage via `BigInt`: `Number((absDelta * 100n + prevBig / 2n) / prevBig)` — ZERO floating-point math.

2. **Single-Batch Previous-Month Totals & Optimistic Sync (`dev-backend` — `src/domain/ledger-types.ts`, `src/services/transactions.ts`, `src/domain/ledger-optimistic.ts`, tests):**
   - Add optional `previousMonthlyTotals?: MonthlyLedgerTotals | null` to `LedgerOverview` (`src/domain/ledger-types.ts`).
   - In `getLedgerOverview` (`src/services/transactions.ts`):
     - Compute `previousMonth = shiftYearMonth(month, -1)` and `previousMonthRange`.
     - Include the `previousMonth` `GROUP BY type` aggregate inside the **same single `db.batch([...])` call** (zero extra Neon HTTPS round-trips, zero schema changes, strictly scoped to `eq(transactions.userId, userId)`).
     - Reuse a shared helper `buildMonthlyTotalsFromAggRows(rows)` for both current and previous month totals (respecting `REFUND` expense netting identically).
   - In `applyTransactionMutationToOverview` (`src/domain/ledger-optimistic.ts`):
     - When `overview.previousMonthlyTotals` is present and a `removed` or `added` transaction falls inside `previousMonthRange`, incrementally update `previousMonthlyTotals` identically to `monthlyTotals`.
   - Update `src/services/__tests__/finance-services.test.ts` and `src/domain/__tests__/ledger-optimistic.test.ts` to verify single-batch previous-month aggregation and optimistic sync.

3. **Pure Formula-Safe Bilingual CSV Export Builder (`dev-backend` — `src/domain/csv-export.ts`, `src/domain/__tests__/csv-export.test.ts`):**
   - Write Vitest unit tests first (TDD).
   - Export `CSV_UTF8_BOM = "\uFEFF"`.
   - Export `sanitizeCsvCell(raw: string): string`:
     - Neutralizes CSV formula injection: if the cell starts with `=`, `+`, `-`, `@`, `\t`, or `\r`, OR if its first non-whitespace character (after spaces/tabs/control chars) is `=`, `+`, `-`, or `@`, prefix with `'` before RFC-4180 escaping.
     - RFC-4180 escapes internal `"` as `""` and wraps cells containing `,`, `"`, `\n`, or `\r` in double quotes.
   - Export `buildLedgerCsvFilename(month: string): string`:
     - Returns `maewsave-${month}.csv` when `getMonthRange(month)` is valid, else `maewsave-ledger.csv` (strictly alphanumeric/hyphen safe filename).
   - Export `buildLedgerCsv(input: BuildLedgerCsvInput): string`:
     - Pure function (zero `next-intl` or DOM imports) accepting `transactions`, `wallets`, `categories`, and localized column/type/source/boolean `labels`.
     - Outputs `CSV_UTF8_BOM` + RFC-4180 CRLF (`\r\n`) rows with columns: `Date`, `Type`, `Merchant`, `Amount (THB)`, `Wallet`, `Destination Wallet`, `Category`, `Note`, `Reconciled`, `Source`.
     - Formats `Amount (THB)` cleanly via `satangToInputString(tx.amountSatang)` (exact decimal string from integer satang, zero floats).
     - Applies `sanitizeCsvCell` to every text cell (including headers, merchant, wallet aliases, category names, notes, type/source labels).

4. **MoM Delta Pill in `MiniSummaryWidget` (`dev-frontend` — `src/components/ledger/mini-summary-widget.tsx`):**
   - Accept optional `previousMonthlyTotals?: MonthlyLedgerTotals | null` prop on `MiniSummaryWidget` (passed from `LedgerView`).
   - Compute `spendingComparison` via `compareMonthlySpending(monthlyTotals.expenseSatang, previousMonthlyTotals.expenseSatang)` when `previousMonthlyTotals` is present.
   - When `!isLoadingMonth && spendingComparison && spendingComparison.direction !== "NO_BASELINE"`:
     - Render a compact, calm semantic pill (`inline-flex items-center gap-1.5 rounded-xl bg-elevated px-2.5 py-1 text-[12px] font-semibold tabular-nums`) right under the Hero Spending figure:
       - `DOWN`: `TrendingDown` icon + `text-status-income` + localized `momSpendingDown` (`{ percent, amount }`)
       - `UP`: `TrendingUp` icon + `text-status-expense` + localized `momSpendingUp` (`{ percent, amount }`)
       - `FLAT`: `Minus` icon + `text-text-secondary` + localized `momSpendingFlat`
     - Hide cleanly when `direction === "NO_BASELINE"` or `previousMonthlyTotals` is null/omitted.

5. **Client RAM-Only CSV Export Trigger in `LedgerView` (`dev-frontend` — `src/components/ledger/ledger-view.tsx`):**
   - Wire `previousMonthlyTotals={overview.previousMonthlyTotals}` into `<MiniSummaryWidget>`.
   - Add a clean **Export CSV** button (`Download` icon, `min-h-11`, `rounded-xl border border-border-subtle bg-surface px-3.5 text-[13px] font-semibold text-text-primary`) in the Ledger header/toolbar whenever `filteredTransactions.length > 0` (and disabled while `isLoadingMonth`):
     - Generates CSV in RAM via `buildLedgerCsv(...)` using `filteredTransactions` (so users can export either the entire month or any filtered/searched subset!).
     - Triggers instant browser download via `new Blob([csv], { type: "text/csv;charset=utf-8;" })`, `URL.createObjectURL(blob)`, temporary `<a>` download (`buildLedgerCsvFilename(overview.month)`), and cleans up via `URL.revokeObjectURL(url)` in a `finally` block (strictly RAM-only, zero server storage).
     - Shows a concise confirmation toast (`toastExportedCsv` with `{ count: filteredTransactions.length }`).

6. **Bilingual Copy Parity (`messages/th.json`, `messages/en.json`) & Tests:**
   - Add all new localized UI and CSV header/label keys to BOTH `messages/th.json` and `messages/en.json` with 100% key parity (zero hardcoded strings).
   - Add thorough Vitest tests in `src/domain/__tests__/money.test.ts`, `src/domain/__tests__/csv-export.test.ts`, `src/domain/__tests__/ledger-optimistic.test.ts`, `src/services/__tests__/finance-services.test.ts`, `src/components/ledger/__tests__/mini-summary-widget.test.tsx`, and `src/components/ledger/__tests__/ledger-view.test.tsx`.

### Out of Scope (Explicit Non-Goals)
- Installing any new npm packages.
- Adding DB migrations or server-side file storage.
- Multi-month custom date-range analytics dashboard (keep `P5_1` focused, fast, and single-batch).

---

## 2. Dependency Approval Check
- **New npm packages required?** `No`

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `dev-backend` | `src/domain/money.ts`, `src/domain/csv-export.ts` *(new)*, `src/domain/ledger-types.ts`, `src/domain/ledger-optimistic.ts`, `src/services/transactions.ts`, `src/domain/__tests__/{money,csv-export,ledger-optimistic}.test.ts`, `src/services/__tests__/finance-services.test.ts` | TDD `compareMonthlySpending`, formula-safe RFC-4180 + UTF-8 BOM `buildLedgerCsv`, single-batch `previousMonthlyTotals` in `getLedgerOverview`, optimistic sync for previous-month edits |
| `dev-frontend` | `src/components/ledger/{mini-summary-widget,ledger-view}.tsx`, `messages/{th,en}.json`, `src/components/ledger/__tests__/{mini-summary-widget,ledger-view}.test.tsx` | Render MoM Delta Pill in `MiniSummaryWidget`, add RAM-only CSV export trigger + toast in `LedgerView`, ensure 100% TH/EN parity & component tests |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/reports/2026-12-20.md` | Sync `P5_1` round completion and verification baseline |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `compareMonthlySpending` in `src/domain/money.ts` is 100% pure `BigInt` integer math (zero floats), handles `UP`/`DOWN`/`FLAT`/`NO_BASELINE` (including `previousExpenseSatang <= 0` and half-up percentage rounding), rejects non-safe integers with `RangeError`, and has 100% Vitest coverage | `src/domain/__tests__/money.test.ts` + `tech-lead` |
| AC-2 | `getLedgerOverview` computes `previousMonthlyTotals` inside the single existing Neon HTTP `db.batch([...])` (zero extra round-trips, `userId`-scoped, `REFUND` netted identically), and `applyTransactionMutationToOverview` keeps `previousMonthlyTotals` synchronized on previous-month mutations | `finance-services.test.ts` + `ledger-optimistic.test.ts` + `tech-lead` |
| AC-3 | `src/domain/csv-export.ts` outputs UTF-8 BOM (`\uFEFF`) + RFC-4180 CRLF CSV, neutralizes CSV formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`, including after leading whitespace), uses `satangToInputString` (zero floats), validates safe filenames via `buildLedgerCsvFilename`, and has 100% Vitest coverage | `src/domain/__tests__/csv-export.test.ts` + `security-auditor` |
| AC-4 | `MiniSummaryWidget` displays the semantic MoM Delta Pill (`DOWN` green / `UP` red / `FLAT` neutral, `tabular-nums`, hidden on `NO_BASELINE`), and `LedgerView` provides a `>= 44px` Export CSV button triggering RAM-only `Blob` download (`URL.revokeObjectURL` cleanup) with localized toast | `mini-summary-widget.test.tsx` + `ledger-view.test.tsx` + `qa-reviewer` |
| AC-5 | 100% TH/EN key parity in `messages/th.json` and `messages/en.json`, zero hardcoded strings, zero raw Tailwind colors, zero `backdrop-blur`, strict TypeScript (zero `any`), and all mechanical gates (`typecheck`, `lint`, `test`, `build`, DB-free Playwright Mobile E2E) + CI pass cleanly | Main, `tech-lead`, `qa-reviewer`, `security-auditor`, GitHub CI |

---

## 5. Gate Plan & Sign-Off
1. Contract `P5_1_CONTRACT.md` approved by `boss` on `2026-12-20`.
2. `dev-backend` implements & tests domain + service changes (TDD) and returns a Handoff Certificate.
3. `dev-frontend` implements MoM Delta Pill, CSV export UI, i18n, and component tests, returning a Handoff Certificate.
4. Main independently verifies `typecheck`, `lint`, `test`, `build`, and DB-free Playwright Mobile E2E.
5. `tech-lead` reviews diff -> `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P5_1-review.md`).
6. `qa-reviewer` ∥ `security-auditor` pass with 0 `CRITICAL` / `HIGH` / `MEDIUM`.
7. `secretary` updates docs, Main verifies gates + git hygiene, pushes branch, opens PR, confirms green CI -> **STOP** for `boss` review & merge.
