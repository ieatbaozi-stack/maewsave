# Tech Lead Review Report — `P5_1` (Re-Verification)

- **Verdict:** `APPROVE WITH NOTES`
- **Contract Reviewed:** `docs/contracts/P5_1_CONTRACT.md`
- **Branch / Commit Reviewed:** `feat/p5-1-mom-insights-csv-export` @ `0616e3b` (diff `c4f9307..0616e3b`; commits `6238c1e`, `8df24cb`, `ce1eef9`, `0616e3b`)
- **Reviewer:** `tech-lead` (independent, read-only, `Maker ≠ Checker`)

---

## `CRITICAL`
None.

## `HIGH`
None.

## `MEDIUM`
None. *(Previously reported `M-1` resolved in `0616e3b` — see `PASS`.)*

## `LOW / NOTES` (Non-Blocking)

1. **`src/components/ledger/mini-summary-widget.tsx:171-185` + `src/domain/money.ts:276-286` — Sub-0.5% delta wording (future polish):**
   - When `0 < |deltaSatang| < 0.5%` of `previousExpenseSatang` (e.g., `100_400` vs `100_000`), `compareMonthlySpending` returns `direction: "UP"` with `deltaPercent: 0`, rendering `"0% more than last month (+฿4.00)"` / `"เพิ่มขึ้น 0% จากเดือนก่อน (+฿4.00)"`. This strictly matches Contract §1.1 (`FLAT` only when `deltaSatang === 0`, integer half-up rounding via `BigInt`). A future polish could introduce a `<1%` label when `direction !== "FLAT" && deltaPercent === 0`.
2. **`src/components/ledger/ledger-view.tsx:1143-1149` & `src/services/transactions.ts:355-358` — 500-row cap on CSV export:**
   - Because `getLedgerOverview` caps `transactions` at `500` rows per month, exporting from `filteredTransactions` silently exports at most the 500 loaded rows if a user exceeds 500 transactions in one month. Matches Contract §1.5 scope; worth noting or adding a dedicated export endpoint/warning in a future round.
3. **`src/components/ledger/mini-summary-widget.tsx:148-155` — Light-mode token contrast:**
   - `--status-income` (`#059669`) on `--bg-elevated` (`#F1F3F5`) is ~3.4:1 for 12px text, inherited from existing `docs/DESIGN.md` tokens and used consistently in `mini-summary-widget.tsx:203, 435, 513`. Can be addressed in a future `DESIGN.md` token contrast pass.
4. **`src/domain/money.ts:276-279` & `src/components/ledger/mini-summary-widget.tsx:87-92` — Theoretical extreme `RangeError`:**
   - `compareMonthlySpending` throws `RangeError` if `deltaPercent > Number.MAX_SAFE_INTEGER` (unreachable under normal `MAX_SAFE_SATANG = 1e11` bounds unless corrupted/synthetic rows reach ~`9e13` satang vs `1` satang).
5. **`src/components/ledger/ledger-view.tsx:1415` — Stale count during month switch:**
   - While `isLoadingMonth` is `true`, the Export CSV button stays rendered (disabled) displaying the prior month's transaction count until the new overview resolves. Matches Contract §1.5 explicitly.
6. **`src/domain/csv-export.ts:107` — Unquoted numeric `Amount (THB)` cell (intentional):**
   - `satangToInputString(tx.amountSatang)` intentionally bypasses `sanitizeCsvCell` so spreadsheets parse amounts as numeric values (DB enforces `CHECK (amount_satang > 0)`, and even a synthetic negative safe integer outputs a pure numeric `-x.xx` literal). Aligned with AC-3.

*(Previously reported `LOW-1` — missing `try/catch` in `handleExportCsv` — resolved in `0616e3b`.)*

---

## `PASS` (Verified Checklist Items)

- **Resolved Fix Verification (`0616e3b` — `M-1` & `LOW-1`):**
  - `src/components/ledger/ledger-view.tsx:251-276`: `triggerCsvDownload` tracks `downloadInitiated`, removes the temporary `<a>` node in the inner `finally`, and in the outer `finally` defers `URL.revokeObjectURL(objectUrl)` by `1000ms` via `window.setTimeout` when `downloadInitiated && typeof window !== "undefined"` (preventing iOS Safari / WebKit async download races) while revoking synchronously immediately on pre-initiation errors or non-window environments.
  - `src/components/ledger/ledger-view.tsx:1110, 1143-1160`: `handleExportCsv` clears stale `mutationError`, wraps `buildLedgerCsv`, `triggerCsvDownload`, and `showToast` in `try/catch`, and surfaces `setMutationError(t("actionError"))` on failure without emitting a false success toast.
  - `src/components/ledger/__tests__/ledger-view.test.tsx:1012-1107`: Uses `vi.useFakeTimers()` (restored in `finally` alongside descriptor-safe `document`/`window` restoration) to verify zero premature revocation at `0ms` and `999ms`, single revocation at `1000ms`, and immediate synchronous cleanup when `link.click()` throws.
- **Contract & Scope Fidelity:**
  - All changes in `c4f9307..0616e3b` stay strictly within `docs/contracts/P5_1_CONTRACT.md` §3 ownership (`dev-backend`, `dev-frontend`, contract doc). Zero unapproved npm packages, zero DB migrations, zero edits to protected core specs (`PRD.md`, `ARCHITECTURE.md`, `DESIGN.md`, `ROADMAP.md`).
- **AC-1 (`src/domain/money.ts` & `src/domain/__tests__/money.test.ts`):**
  - `compareMonthlySpending` uses pure `BigInt` integer math (zero floats), validates `Number.isSafeInteger`, guards `deltaSatang` and `deltaPercent` against overflow (`RangeError`), handles `UP` / `DOWN` / `FLAT` / `NO_BASELINE`, and computes exact half-up integer percentage via `BigInt`. (`24` tests passing.)
- **AC-2 (`src/domain/ledger-types.ts`, `src/services/transactions.ts`, `src/domain/ledger-optimistic.ts`):**
  - `getLedgerOverview` computes `previousMonthlyTotals` inside the single existing Neon HTTP `db.batch([...])` (8 queries in-range; 7 queries at `1900-01` boundary returning `null`), scoped to `eq(transactions.userId, userId)`, with `REFUND` netted identically via shared `BigInt` `buildMonthlyTotalsFromAggRows`. No DTO stripping in `src/app/api/transactions/route.ts` or `src/app/(protected)/page.tsx`.
  - `applyTransactionMutationToOverview` keeps `previousMonthlyTotals` synchronized on add/edit/delete/cross-month moves while preserving `null`/`undefined`. (`21` service tests + `6` optimistic tests passing.)
- **AC-3 (`src/domain/csv-export.ts` & `src/domain/__tests__/csv-export.test.ts`):**
  - Pure module (zero `next-intl`, DOM, `services/`, or runtime DB imports). UTF-8 BOM (`\uFEFF`) + RFC-4180 CRLF quoting, formula-injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r` at start and `=`, `+`, `-`, `@` after leading `\s` or ASCII control chars), `satangToInputString` formatting, safe `buildLedgerCsvFilename` validation, RFC 2606 `.test` TLD in tests. (`8` tests passing.)
- **AC-4 (`src/components/ledger/mini-summary-widget.tsx` & `src/components/ledger/ledger-view.tsx`):**
  - Semantic MoM Delta Pill (`DOWN` green / `UP` red / `FLAT` neutral, `tabular-nums`, `flex-wrap`, `aria-hidden="true"` icons, inherited `line-height: 1.5` for Thai script), hidden on `NO_BASELINE`, `null`/`undefined`, and `isLoadingMonth`.
  - `>= 44px` (`min-h-11`) Export CSV button with unfiltered/filtered localized counts, RAM-only `Blob` download, iOS-safe deferred revocation, error fallback, and localized confirmation toast. (`7` widget tests + `12` ledger-view tests passing.)
- **AC-5 (i18n, Design Tokens, Strict TS, Public Repo Hygiene):**
  - `messages/en.json` and `messages/th.json`: `485` keys each, `0` missing keys, `0` placeholder mismatches.
  - Zero raw Tailwind palette colors or hex codes in modified/created source files; zero `backdrop-blur`, `any`, `@ts-ignore`, or `@ts-expect-error` in `src/`.
- **Independent Verification Runs (Executed by `tech-lead` on `0616e3b`):**
  - `npm run typecheck`: PASS (`0` errors)
  - `npm run lint`: PASS (`0` errors, `0` warnings)
  - `npm run test`: PASS (`65` test files, `454` tests)
  - `npm run build`: PASS (`16/16` static pages, `28` routes)
  - `npx drizzle-kit check`: N/A (zero schema or migration changes)

---

### Gate Decision
`APPROVE WITH NOTES` — Ready to proceed to parallel `qa-reviewer` + `security-auditor` gates.
