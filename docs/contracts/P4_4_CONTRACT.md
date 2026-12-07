# Contract: `P4_4` — Real-Life Starter Categories (13 Templates) & `REFUND` (Split-Bill / Expense Offset)

- **Status:** `APPROVED` *(explicitly authorized by `boss` on 2026-12-08)*
- **Roadmap Alignment:** Post-Phase 4 Real-World Accounting Completeness (`docs/ROADMAP.md` Phase 1/3 follow-up)
- **Branch:** `feat/refund-and-starter-categories` (branched from `main` @ `7ad1e49`)
- **Owner (Orchestrator):** Main
- **Assigned Roles:**
  - [ ] `architect` *(no DB migration needed; `transactions.type` is `varchar(15)`, accommodating `"REFUND"` cleanly)*
  - [x] `dev-backend`
  - [x] `dev-frontend`
  - [ ] `ops-release` *(no dependency or CI workflow changes)*
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor` *(verifies `REFUND` category-type authorization, `userId` isolation, integer satang math, zero PII)*
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Align `maewsave` with real-life personal finance workflows by (1) expanding `STARTER_CATEGORY_TEMPLATES` to 13 practical bilingual categories covering pets, maintenance & gear, donations & gifts, savings & investment, and transport & auto, and (2) adding `REFUND` (`เงินคืน / หารบิล` / `Refund / Split`) as a first-class transaction type that adds cash back to a bank/e-wallet (or reduces credit card debt) while offsetting the linked `EXPENSE` category and monthly expense total without inflating `INCOME`.

### In Scope
1. **Schema Type & Expanded Starter Categories (`dev-backend` — `src/db/finance-schema.ts`, `src/services/categories.ts`, tests):**
   - Extend `TRANSACTION_TYPES` in `src/db/finance-schema.ts` to `["INCOME", "EXPENSE", "TRANSFER", "REFUND"]` (no Drizzle SQL migration needed; `varchar(15)` already supports `"REFUND"`). Keep `CATEGORY_TYPES = ["INCOME", "EXPENSE"]` unchanged.
   - Expand `STARTER_CATEGORY_TEMPLATES` in `src/services/categories.ts` to 13 bilingual templates:
     - `EXPENSE` (11): `อาหารและเครื่องดื่ม` (`Food & Drink`, `utensils`), `กาแฟและของว่าง` (`Coffee & Snacks`, `coffee`), `เดินทางและรถ` (`Transport & Auto`, `car`), `ช้อปปิ้ง` (`Shopping`, `shopping-bag`), `ที่พักและสาธารณูปโภค` (`Housing & Utilities`, `home`), `สุขภาพ` (`Health`, `heart-pulse`), `ความบันเทิงและสมาชิก` (`Subscriptions & Fun`, `tv`), `สัตว์เลี้ยง` (`Pets`, `heart-pulse`), `ซ่อมบำรุงและอุปกรณ์` (`Maintenance & Gear`, `zap`), `ทำบุญและของขวัญ` (`Donations & Gifts`, `gift`), `ออมและลงทุน` (`Savings & Investment`, `wallet`).
     - `INCOME` (2): `เงินเดือน` (`Salary`, `briefcase`), `รายได้เสริมและคืนเงิน` (`Other Income & Cashback`, `gift`).
   - Preserve idempotent `seedStarterCategories` behavior (`ON CONFLICT DO NOTHING`, slot cap `MAX_CATEGORIES_PER_USER = 100`).
2. **Pure Domain `REFUND` Math & Matching (`dev-backend` — `src/domain/money.ts`, `src/domain/billing-cycle.ts`, `src/domain/ledger-optimistic.ts`, `src/domain/reconciliation.ts`, `src/domain/statement-parser.ts`, domain tests):**
   - `src/domain/money.ts`:
     - `calculateMonthlyLedgerTotals`: `REFUND` subtracts `item.amountSatang` from `expenseSatang` (preserving exact integer satang math and `netCashFlowSatang = incomeSatang - expenseSatang`, without adding to `incomeSatang`).
     - `calculateCategoryBreakdown(items, targetType)`: when `targetType === "EXPENSE"`, add `+BigInt(item.amountSatang)` for `EXPENSE` and `-BigInt(item.amountSatang)` for `REFUND`; retain only entries with net `totalBig > 0n` for `grandTotal` and percentage share calculation (`0..100%`), returning `[]` safely if net expenses `<= 0`.
   - `src/domain/billing-cycle.ts`:
     - `calculateWalletBalanceSatang`: for `CREDIT_CARD`, `REFUND` (`tx.walletId === wallet.id`) reduces owed balance (`balance -= amount`); for `BANK_CASH` / `EWALLET`, `REFUND` increases available balance (`balance += amount`).
     - `calculateCreditCardSummary`: `REFUND` on the card inside the cycle reduces `currentCycleSpend` (`currentCycleSpend -= amount`).
   - `src/domain/ledger-optimistic.ts`:
     - Mirror exact `REFUND` behavior in `walletBalanceDeltaForTransaction`, `applyTransactionMutationToOverview` (`monthlyTotals`), and `applyCycleDelta` (`creditCardSummaries`).
   - `src/domain/reconciliation.ts`:
     - Update `getDbTxWalletDirection` and `getCandidateDirection` so `"REFUND"` resolves to `"INFLOW"` (matching incoming bank split-bill paybacks or card merchant refunds 1-to-1).
   - `src/domain/statement-parser.ts`:
     - On `CREDIT_CARD` CSV statements, classify explicit refund/reversal credit rows (e.g., `/\b(?:refund|reversal)\b/i` or Thai `/คืนเงิน/` when not bill payment or cashback/points redemption) as `type: "REFUND"` instead of `INCOME`.
   - Achieve 100% Vitest coverage across all pure domain updates.
3. **Validation, Transaction Services & AI Classification (`dev-backend` — `src/lib/validation/finance.ts`, `src/services/transactions.ts`, `src/services/reconciliation.ts`, `src/services/ai-parser.ts`, tests):**
   - `src/services/transactions.ts` & `src/services/reconciliation.ts`: when `type === "REFUND"`, enforce `toWalletId === null` and validate any non-null `categoryId` against user-owned categories of type `"EXPENSE"` (rejecting `"INCOME"` categories with `400 VALIDATION_ERROR`). Keep `recurringRules` restricted to `"INCOME" | "EXPENSE" | "TRANSFER"`.
   - `src/services/ai-parser.ts`:
     - Update `resolveUserCategoryId` so `txType === "REFUND"` matches `"EXPENSE"` categories.
     - `QUICK_INPUT_RESPONSE_SCHEMA` & `STATEMENT_EXTRACTION_RESPONSE_SCHEMA` automatically include `"REFUND"` via `TRANSACTION_TYPES`.
     - Enhance `QUICK_INPUT_SYSTEM_INSTRUCTION` & `STATEMENT_SYSTEM_INSTRUCTION` to classify friend split-bill paybacks/reimbursements (`เพื่อนโอนคืน`, `คืนเงินค่าข้าว`, `หารค่า...`, `reimbursement`, `split bill payback`) and merchant refunds/reversals (`refund`, `reversal`, `คืนเงิน`) as `REFUND` paired with the matching `EXPENSE` category, while keeping salary/cashback/points redemption as `INCOME` and card bill payments as `TRANSFER` (`INBOUND`).
   - Expand backend Vitest coverage (`finance.test.ts`, `finance-services.test.ts`, `ai-parser.test.ts`, `reconciliation-service.test.ts`).
4. **Frontend `REFUND` UI & Bilingual TH/EN Parity (`dev-frontend` — `src/components/ledger/transaction-sheet.tsx`, `src/components/ledger/ledger-view.tsx`, `src/components/reconcile/reconcile-view.tsx`, `messages/{th,en}.json`, UI tests):**
   - `TransactionSheet`: support all 4 transaction types (`EXPENSE`, `INCOME`, `REFUND`, `TRANSFER`) cleanly on mobile (`grid-cols-2 sm:grid-cols-4`, `min-h-11` >= 44px tap targets); when `type === "REFUND"`, filter category picker to `"EXPENSE"` categories and display a concise localized helper hint (`refundCategoryHint`).
   - `LedgerView`:
     - Add `REFUND` filter pill alongside `ALL`, `EXPENSE`, `INCOME`, `TRANSFER` using responsive wrapping (`flex-wrap` / `grid-cols-3 sm:grid-cols-5` with `min-h-11` >= 44px).
     - Update `handleAiParsedDraft` so `REFUND` drafts accept `"EXPENSE"` categories.
     - Update `groupedByDate` daily expense subtotal so `REFUND` reduces `dailyExpenseSatang` cleanly (displaying daily total when `dailyExpenseSatang > 0`).
     - Render `REFUND` rows with `+฿...` (`text-status-income`) and a clear localized badge (`refundBadge`, `bg-elevated text-text-secondary`) so refunds/split-bill paybacks are visually distinct from income.
   - `ReconcileView`: add `<option value="REFUND">{t("typeRefund")}</option>` in `EditableReconcileFields`, filter categories against `"EXPENSE"` when `draft.type === "REFUND"`, and preserve `categoryId` when switching between `"EXPENSE"` and `"REFUND"`.
   - Update `messages/th.json` and `messages/en.json` with 100% key parity (`typeRefund`, `filterRefund`, `refundCategoryHint`, `refundBadge`, plus `reconcile.typeRefund`) and add UI tests (`ledger` + `reconcile` + `messages.test.ts`).

### Out of Scope (Explicit Non-Goals)
- Adding new npm packages or Drizzle SQL migrations.
- Modifying `recurring_rules` types (recurring bills stay `INCOME` / `EXPENSE` / `TRANSFER`).

---

## 2. Dependency Approval Check
- **New npm packages required?** `No`

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `dev-backend` | `src/db/finance-schema.ts`, `src/services/categories.ts`, `src/domain/{money,billing-cycle,ledger-optimistic,reconciliation,statement-parser}.ts`, `src/lib/validation/finance.ts`, `src/services/{transactions,reconciliation,ai-parser}.ts`, backend Vitest suites | Add `REFUND` to `TRANSACTION_TYPES`, expand `STARTER_CATEGORY_TEMPLATES` to 13, implement pure `REFUND` net-expense/wallet-balance/reconcile math, enforce `EXPENSE` category checks on `REFUND`, teach AI prompts & CSV parser `REFUND`, add unit tests |
| `dev-frontend` | `src/components/ledger/{transaction-sheet,ledger-view}.tsx`, `src/components/reconcile/reconcile-view.tsx`, `messages/{th,en}.json`, UI Vitest suites | Add `REFUND` selector/filter/badge/daily-netting in Ledger & TransactionSheet + `REFUND` option in ReconcileView, 100% TH/EN key parity + UI tests |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/reports/2026-12-08.md` | Sync `P4_4` round summary & verification counts |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `seedStarterCategories` seeds all 13 bilingual real-life categories (`11` `EXPENSE` + `2` `INCOME`) idempotently without duplicating existing user categories | Vitest (`finance-services.test.ts`) |
| AC-2 | `REFUND` increases `BANK_CASH`/`EWALLET` balance, decreases `CREDIT_CARD` owed balance and current-cycle spend, subtracts from `expenseSatang` and `EXPENSE` category breakdown without inflating `incomeSatang`, and matches `"INFLOW"` in reconciliation | Vitest (`money.test.ts`, `billing-cycle.test.ts`, `ledger-optimistic.test.ts`, `reconciliation.test.ts`, `statement-parser.test.ts`) |
| AC-3 | API/services validate `REFUND` category ownership against `"EXPENSE"` categories only (`400` on `"INCOME"` category), AI prompts classify split-bill paybacks & merchant refunds as `REFUND`, and UI renders `REFUND` cleanly in `TransactionSheet`, `LedgerView`, and `ReconcileView` with 100% TH/EN parity & `DESIGN.md` tokens | Vitest (`finance.test.ts`, `finance-services.test.ts`, `ai-parser.test.ts`, `reconciliation-service.test.ts`, `reconcile-view.test.tsx`, `messages.test.ts`) + `qa-reviewer` + `security-auditor` |
| AC-4 | All mechanical gates (`typecheck`, `lint`, `test`, `build`, DB-free Playwright E2E) pass and GitHub CI passes green on PR | `tech-lead`, `qa-reviewer`, `security-auditor`, Main, GitHub CI |

---

## 5. Gate Plan & Sign-Off
1. Contract `P4_4_CONTRACT.md` approved per `boss` confirmation (`"อนุมัติครับ"`).
2. `dev-backend` & `dev-frontend` implement + test cleanly and deliver Handoff Certificates.
3. Main verifies mechanical gates (`typecheck`, `lint`, `test`, `build`, Playwright CI smoke).
4. `tech-lead` reviews diff → `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P4_4-review.md`).
5. `qa-reviewer` ∥ `security-auditor` pass with 0 `CRITICAL`/`HIGH`/`MEDIUM`.
6. `secretary` updates docs, Main pushes branch, opens PR, confirms green CI → **STOP** for `boss` review & merge.
