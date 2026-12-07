# Tech Lead Review Report — `P4_4`

- **Verdict:** `APPROVE WITH NOTES`
- **Contract Reviewed:** `docs/contracts/P4_4_CONTRACT.md`
- **Commit Reviewed:** `feat/refund-and-starter-categories` @ `43f538c` (with `5c3123a` backend and `ed8f7ab` contract on `main` @ `7ad1e49`)

## Independent Verification Gate Results
- `npm run typecheck` (`next typegen && tsc --noEmit`): **PASS** (exit code 0, 0 errors)
- `npm run lint` (`eslint .`): **PASS** (exit code 0, 0 errors, 0 warnings)
- `npm run test` (`vitest run`): **PASS** (`61` test files, `391` tests passed)
- `npm run build` (`next build`): **PASS** (Next.js 16.4.6 Turbopack; `16/16` static pages, `28` routes)
- `npx drizzle-kit check`: **PASS** (`Everything's fine`)
- Protected / Out-of-Scope Files (`package.json`, `package-lock.json`, `drizzle/`, `next.config.ts`, `vercel.json`): **UNCHANGED** (zero new npm packages, zero SQL migrations)

---

## `CRITICAL`
None.

## `HIGH`
None.

## `MEDIUM`
None.

---

## `LOW / NOTES` (Non-Blocking)

1. **Unused `bills.refundCategoryHint` Key in Translation Dictionaries (`messages/en.json`, `messages/th.json`)**
   - `refundCategoryHint` was added under `"bills"` in both locale files alongside `"ledger"`. Because `recurring_rules` and `RecurringRuleSheet` stay `INCOME`/`EXPENSE`/`TRANSFER`, `bills.refundCategoryHint` is unused (while TH/EN key parity in `messages.test.ts` remains 100%). Can be removed cleanly in a future copy cleanup.

2. **`BANK_CASH` / `EWALLET` CSV Refunds vs. AI & `CREDIT_CARD` CSV (`src/domain/statement-parser.ts`)**
   - `parseCsvStatementTransactions` classifies explicit refund/reversal credit rows as `"REFUND"` when `walletType === "CREDIT_CARD"`, while `BANK_CASH`/`EWALLET` CSV deposits remain `"INCOME"` unless parsed by AI (`STATEMENT_SYSTEM_INSTRUCTION`) or switched manually to `"REFUND"` in `ReconcileView`.

---

## `PASS` (Verified Checklist Items)

1. **Contract & Scope Alignment (`AC-1`–`AC-4`):** `TRANSACTION_TYPES` includes `"REFUND"` (`varchar(15)` fits without SQL migration), zero new npm packages, Conventional Commits with role attribution.
2. **Starter Categories (`src/services/categories.ts`):** All 13 bilingual `STARTER_CATEGORY_TEMPLATES` (`11 EXPENSE` + `2 INCOME`) verified idempotent with `MAX_CATEGORIES_PER_USER = 100` (`finance-services.test.ts`).
3. **Pure Domain `REFUND` Math & SQL Aggregate Parity (`AC-2`):** `money.ts` (`calculateMonthlyLedgerTotals`, `calculateCategoryBreakdown` net `BigInt` positive-only share calc), `billing-cycle.ts` (`calculateWalletBalanceSatang`, `calculateCreditCardSummary`), `ledger-optimistic.ts`, `reconciliation.ts` (`INFLOW`), `statement-parser.ts` (precedence order), and `transactions.ts` (`getLedgerOverview` SQL aggregates) match 100%, scoped strictly to `userId` via `db.batch([...])`.
4. **Authorization, Validation, AI Prompt Safety & Public Repo Hygiene (`AC-3`):** `REFUND` strictly rejects `"INCOME"` categories (`400 VALIDATION_ERROR`) and unowned categories (`404 NOT_FOUND`), enforces `toWalletId === null`, keeps `<UNTRUSTED_DATA>` wrapping intact, and has zero `any`, `@ts-ignore`, PII, secrets, local paths, or real brand names.
5. **Frontend UI, iOS PWA & Bilingual Parity (`AC-3`):** `TransactionSheet`, `LedgerView`, and `ReconcileView` implement `REFUND` selectors/filters/badges/daily netting with semantic `DESIGN.md` tokens, `text-base` (16px) inputs/selects, `min-h-11` (`>= 44px`) tap targets, `tabular-nums`, and 100% TH/EN key parity (`messages.test.ts` 2/2).
