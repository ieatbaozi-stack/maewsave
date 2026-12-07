# QA Verification Report — `P4_4` (`feat/refund-and-starter-categories`)

- **Verdict:** `PASS`
- **Role:** `qa-reviewer`
- **Branch / Commit Audited:** `feat/refund-and-starter-categories` @ `d466b3b` (contract `ed8f7ab`; backend `5c3123a`; frontend `43f538c`; Tech Lead review archived at `docs/reviews/P4_4-review.md` @ `d466b3b`)
- **Contract:** `docs/contracts/P4_4_CONTRACT.md` (`AC-1` through `AC-4`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW / NOTES
1. **Unused `bills.refundCategoryHint` Key (`messages/en.json:333`, `messages/th.json:333`):**
   - `refundCategoryHint` is defined under `"bills"` in addition to `"ledger"`. Since `recurring_rules` and `RecurringRuleSheet` stay `INCOME`/`EXPENSE`/`TRANSFER` per contract scope, `bills.refundCategoryHint` is unused while TH/EN key parity remains 100%. Non-blocking.
2. **`BANK_CASH` / `EWALLET` CSV Refund Classification (`src/domain/statement-parser.ts:674-681`):**
   - `parseCsvStatementTransactions` auto-classifies explicit refund/reversal credit rows as `"REFUND"` when `walletType === "CREDIT_CARD"`, whereas `BANK_CASH`/`EWALLET` CSV inflows default to `"INCOME"` unless parsed via AI (`STATEMENT_SYSTEM_INSTRUCTION`) or switched manually to `"REFUND"` in `ReconcileView`. Non-blocking.

---

## PASS

### 1. Contract Acceptance Criteria (`AC-1` – `AC-4`)

- **`AC-1` Expanded Starter Categories (13 Templates):**
  - `src/services/categories.ts:29-43`: `STARTER_CATEGORY_TEMPLATES` defines 13 bilingual templates (`11` `EXPENSE`, `2` `INCOME`) using allowed `CategoryIconKey` values (`src/components/ui/category-icon.tsx:22-50`).
  - `seedStarterCategories` preserves idempotent `ON CONFLICT DO NOTHING` insertion and `MAX_CATEGORIES_PER_USER = 100` enforcement.
  - Verified by `src/services/__tests__/finance-services.test.ts` (`20` tests passed).

- **`AC-2` Pure Domain `REFUND` Math & Reconciliation:**
  - `src/db/finance-schema.ts:24`: `TRANSACTION_TYPES = ["INCOME", "EXPENSE", "TRANSFER", "REFUND"]` (fits `varchar(15)` with zero SQL migration).
  - `src/domain/money.ts:154-226`: `calculateMonthlyLedgerTotals` subtracts `REFUND` from `expenseSatang` without inflating `incomeSatang`; `calculateCategoryBreakdown` nets `REFUND` (`-BigInt`) against `"EXPENSE"` categories and filters to net `totalBig > 0n` before computing `sharePercent`, returning `[]` when net expenses `<= 0`.
  - `src/domain/billing-cycle.ts:364-441`: `calculateWalletBalanceSatang` increases `BANK_CASH`/`EWALLET` balance and decreases `CREDIT_CARD` owed balance on `REFUND`; `calculateCreditCardSummary` reduces `currentCycleSpend` on `REFUND`.
  - `src/domain/ledger-optimistic.ts:13-152`: Mirrors `REFUND` deltas across `walletBalances`, `monthlyTotals`, and `creditCardSummaries`.
  - `src/domain/reconciliation.ts:132-145`: Maps `REFUND` to `"INFLOW"` in both `getDbTxWalletDirection` and `getCandidateDirection`.
  - `src/domain/statement-parser.ts:536-571, 674-681`: Classifies `CREDIT_CARD` refund/reversal rows as `REFUND` while keeping cashback/points rewards as `INCOME` and bill payments as `TRANSFER` (`INBOUND`).
  - Verified by `money.test.ts` (`19`), `billing-cycle.test.ts` (`14`), `ledger-optimistic.test.ts` (`4`), `reconciliation.test.ts` (`8`), and `statement-parser.test.ts` (`8`).

- **`AC-3` Validation, Service Scoping, AI Prompts, UI & iOS PWA / `DESIGN.md` Compliance:**
  - `src/services/transactions.ts:122-138, 364-410` & `src/services/reconciliation.ts:603-612`: Enforces `toWalletId === null` on `REFUND`, validates non-null `categoryId` ownership against `"EXPENSE"` categories only (`400 VALIDATION_ERROR` on `"INCOME"` categories, `404` on unowned categories), and matches domain `REFUND` math in `getLedgerOverview` SQL aggregates.
  - `src/services/ai-parser.ts:81-126, 228-235, 397-413`: Exposes `"REFUND"` via `TRANSACTION_TYPES`, resolves `REFUND` category matches against `"EXPENSE"` categories, and guides split-bill/reimbursement/merchant-refund classification inside `<UNTRUSTED_DATA>` delimiters.
  - `src/components/ledger/transaction-sheet.tsx:186-210, 276-305, 416-442`, `src/components/ledger/ledger-view.tsx:62-88, 205-214, 850-877, 981-1068`, and `src/components/reconcile/reconcile-view.tsx:1506-1627`:
    - `TransactionSheet` supports `EXPENSE`, `INCOME`, `REFUND`, `TRANSFER` (`grid-cols-2 sm:grid-cols-4`, `min-h-11` `>= 44px`), filters categories to `"EXPENSE"` for `REFUND`, and displays `refundCategoryHint`.
    - `LedgerView` adds `REFUND` filter pill (`grid-cols-3 sm:grid-cols-5`, `min-h-11`), accepts `"EXPENSE"` categories on `REFUND` AI drafts, nets `REFUND` in `groupTransactionsByDate`, and renders `+฿...` (`text-status-income`, `tabular-nums`) with localized `refundBadge` (`bg-elevated text-text-secondary`).
    - `ReconcileView` (`EditableReconcileFields`) adds `<option value="REFUND">` and preserves `"EXPENSE"` categories across `"EXPENSE"` ↔ `"REFUND"` switches.
  - **i18n Parity & Zero Hardcoded Strings:** `messages/en.json` and `messages/th.json` share 100% key parity across `437` leaf keys with zero empty values (`src/i18n/__tests__/messages.test.ts`, `2` tests passed); zero hardcoded UI strings in changed components.
  - **Design Tokens, iOS PWA Ergonomics & 4 UI States:** Semantic CSS tokens only (zero raw Tailwind palette colors, zero `backdrop-blur`), `text-base` (`>= 16px`) / `text-[24px]` on all `<input>` and `<select>` controls, `min-h-11`/`min-h-12`/`min-h-14` (`>= 44px`) tap targets, `tabular-nums` on all amounts/dates/subtotals, and all 4 UI states intact (`FatCatLoader` loading, `MaewsaveMark` empty states, `role="alert"` error + Retry, optimistic updates + Edit/Undo toast).
  - Verified by `finance.test.ts` (`10`), `finance-services.test.ts` (`20`), `ai-parser.test.ts` (`10`), `reconciliation-service.test.ts` (`8`), `ledger-view.test.tsx` (`2`), `transaction-sheet.test.tsx` (`3`), `reconcile-view.test.tsx` (`13`), and `messages.test.ts` (`2`).

- **`AC-4` Independent Mechanical Gates & DB-Free Playwright Mobile E2E:**
  - `npm run test` (`vitest run`): **PASS** (`61` test files, `391` tests passed).
  - `npm run typecheck` (`next typegen && tsc --noEmit`): **PASS** (`0` errors; zero `any`, `@ts-ignore`, `@ts-expect-error`, or `db.transaction`).
  - `npm run lint` (`eslint .`): **PASS** (`0` errors, `0` warnings).
  - `npm run build` (`next build`): **PASS** (Next.js 16.4.6 Turbopack; `16/16` static pages, `28` routes).
  - `npx drizzle-kit check`: **PASS** (`Everything's fine`).
  - `npx playwright test --grep-invert "@requires-db"` (`iphone-15-chromium`): **PASS** (`7/7` tests passed in `5.0s` — `security-guards.spec.ts` `5/5`, `signin-passkey-mobile.spec.ts` `2/2`).
  - **Public Repo Hygiene:** Zero PII, zero secrets, zero local machine paths, zero real brand names, and zero unfixed vulnerability details in tracked files.
