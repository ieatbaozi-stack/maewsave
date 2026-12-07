# Contract: `P4_3` — Credit Card Bill Payment & Inbound Transfer Reconciliation

- **Status:** `APPROVED` *(explicitly authorized by `boss` on 2026-12-08)*
- **Roadmap Alignment:** Post-Phase 4 Accounting Accuracy Polish (`docs/ROADMAP.md` Phase 3 follow-up)
- **Branch:** `feat/reconcile-inbound-transfer` (branched from `main` @ `fa88900`)
- **Owner (Orchestrator):** Main
- **Assigned Roles:**
  - [ ] `architect` *(no DB schema/migration change; extends existing `StatementCandidateRow` and `reconcileConfirmSchema`)*
  - [x] `dev-backend`
  - [x] `dev-frontend`
  - [ ] `ops-release` *(no dependency or CI workflow changes)*
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor` *(verifies `fromWalletId` ownership/tenant isolation, `INBOUND` transfer matching, prompt-injection defense)*
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Prevent credit card bill payments (e.g., `"Payment received from..."`) and incoming inter-wallet transfers on uploaded statements from being misclassified as `INCOME` or persisted as inverted `Card -> Bank` transfers during Statement Reconciliation (`/reconcile`), while keeping genuine rewards/cashback redemptions (e.g., `"Redemption as Cashback"`) as `INCOME`.

### In Scope
1. **Pure Domain Inbound Transfer Matching & CSV Bill-Payment Detection (`dev-backend` — `src/domain/ledger-types.ts`, `src/domain/reconciliation.ts`, `src/domain/statement-parser.ts`, domain tests):**
   - Add optional `transferDirection?: "OUTBOUND" | "INBOUND"` to `StatementCandidateRow` (`src/domain/ledger-types.ts`).
   - Update `getCandidateDirection` in `src/domain/reconciliation.ts` so `type === "TRANSFER"` with `transferDirection === "INBOUND"` resolves to `"INFLOW"` (matching `tx.toWalletId === walletId && tx.type === "TRANSFER"` 1-to-1 in `reconcileStatementEntries`), while `OUTBOUND` (default) resolves to `"OUTFLOW"`.
   - Update `deduplicateStatementRows` to respect `transferDirection` (`prev.transferDirection ?? "OUTBOUND"` === `row.transferDirection ?? "OUTBOUND"`).
   - Add optional `options?: { walletType?: WalletType }` to `parseCsvStatementTransactions` (`src/domain/statement-parser.ts`): when `walletType === "CREDIT_CARD"` and a credit row matches card bill-payment wording (and NOT cashback/redemption/refund), classify it as `type: "TRANSFER"` with `transferDirection: "INBOUND"`.
   - Add 100% Vitest coverage in `src/domain/__tests__/reconciliation.test.ts` and `src/domain/__tests__/statement-parser.test.ts`.
2. **AI Statement Context (`walletType`), Validation & Bidirectional Transfer Confirmation (`dev-backend` — `src/lib/validation/finance.ts`, `src/services/ai-parser.ts`, `src/services/reconciliation.ts`, backend tests):**
   - Pass `walletType` from `assertUserOwnsActiveWallet` in `src/services/reconciliation.ts` to `parseCsvStatementTransactions` and `extractStatementRowsWithAi`.
   - Extend `STATEMENT_EXTRACTION_RESPONSE_SCHEMA` and `geminiStatementRowSchema` (`src/lib/validation/finance.ts`) with optional `transferDirection: z.enum(["OUTBOUND", "INBOUND"]).nullable().optional().default(null)`.
   - Enhance `STATEMENT_SYSTEM_INSTRUCTION` (`src/services/ai-parser.ts`) with `Statement wallet type: <walletType>`:
     - On `CREDIT_CARD` statements: classify bill payments/repayments (`Payment received...`, `Payment - Thank You`, `Autopay`, `ชำระค่าบัตร`, `รับชำระเงิน`) as `type: "TRANSFER"` + `transferDirection: "INBOUND"`, while keeping cashback / point redemptions / refunds (`Redemption`, `Cashback`, `Refund`, `คืนเงิน`) as `type: "INCOME"`.
     - On `BANK_CASH` / `EWALLET`: classify transfers out as `TRANSFER` + `OUTBOUND` and self-transfers in as `TRANSFER` + `INBOUND`.
   - Extend `reconcileCreateActionSchema` (`src/lib/validation/finance.ts`) with optional `fromWalletId: z.string().uuid().nullable().optional().default(null)`:
     - When `type === "TRANSFER"`, require **exactly one** of `fromWalletId` (inbound: `fromWalletId -> input.walletId`) or `toWalletId` (outbound: `input.walletId -> toWalletId`) — never both, never neither, and neither may equal `input.walletId`.
     - Reject non-null `fromWalletId` when `type !== "TRANSFER"`.
   - Update `confirmReconciliation` (`src/services/reconciliation.ts`) to verify `userId` ownership & active status for both `fromWalletId` and `toWalletId`, and insert `{ walletId: action.fromWalletId, toWalletId: input.walletId }` for inbound transfers.
   - Add Vitest coverage in `src/lib/validation/__tests__/finance.test.ts`, `src/services/__tests__/ai-parser.test.ts`, `src/services/__tests__/reconciliation-service.test.ts`, and `src/app/api/reconcile/__tests__/route.test.ts`.
3. **Reconcile Review UI & TH/EN i18n (`dev-frontend` — `src/components/reconcile/reconcile-view.tsx`, `messages/{th,en}.json`, UI tests):**
   - Extend `ReconcileDraftEntry` with `transferDirection: "OUTBOUND" | "INBOUND"` and `fromWalletId: string`.
   - Initialize `transferDirection` from `item.candidate.transferDirection ?? "OUTBOUND"` in `buildInitialReviewDrafts`; if `item.candidate.type === "TRANSFER"` and `!canTransfer`, default `action` to `"SKIP"` so single-wallet setups are never stuck.
   - When switching `type` to `"TRANSFER"` on a `CREDIT_CARD` wallet, default `transferDirection` to `"INBOUND"`.
   - In `EditableReconcileFields`, when `draft.type === "TRANSFER"`, provide a direction selector (`INBOUND` = โอนเข้ากระเป๋านี้ / Transfer in, `OUTBOUND` = โอนออกจากกระเป๋านี้ / Transfer out) and dynamically show `fromWalletLabel` (selecting `fromWalletId`) for `INBOUND` vs `toWalletLabel` (selecting `toWalletId`) for `OUTBOUND`.
   - Update `validateAndBuildConfirmActions` to validate `fromWalletId` for `INBOUND` and `toWalletId` for `OUTBOUND`, emitting `{ type: "TRANSFER", fromWalletId, toWalletId: null }` or `{ type: "TRANSFER", toWalletId, fromWalletId: null }`.
   - Add TH/EN i18n keys in `messages/th.json` & `messages/en.json` with 100% key parity and expand `src/components/reconcile/__tests__/reconcile-view.test.tsx`.

### Out of Scope (Explicit Non-Goals)
- Adding new npm packages or Drizzle schema/migration changes.
- Adding a new `EXPENSE_REFUND` / split-bill reimbursement transaction type (tracked separately if `boss` requests it later).

---

## 2. Dependency Approval Check
- **New npm packages required?** `No`

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `dev-backend` | `src/domain/ledger-types.ts`, `src/domain/reconciliation.ts`, `src/domain/statement-parser.ts`, `src/lib/validation/finance.ts`, `src/services/ai-parser.ts`, `src/services/reconciliation.ts`, backend Vitest suites | Add `transferDirection` (`INBOUND`/`OUTBOUND`), `INFLOW` matching for inbound transfers, CSV & AI `walletType` bill-payment classification, `fromWalletId` Zod & DB ownership validation + atomic insert |
| `dev-frontend` | `src/components/reconcile/reconcile-view.tsx`, `messages/{th,en}.json`, `src/components/reconcile/__tests__/reconcile-view.test.tsx` | Support `INBOUND` vs `OUTBOUND` transfer direction & `fromWalletId` picker in Reconcile Review, smart `CREDIT_CARD` defaults, 100% TH/EN key parity + tests |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/reports/2026-12-08.md` | Sync `P4_3` round summary & verification counts |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `reconcileStatementEntries` matches `TRANSFER` (`transferDirection: "INBOUND"`) candidates against `tx.toWalletId === walletId` (`INFLOW`) 1-to-1, and `parseCsvStatementTransactions` classifies credit card bill payments as `TRANSFER` + `INBOUND` while keeping cashback/redemptions as `INCOME` | Vitest (`reconciliation.test.ts`, `statement-parser.test.ts`) |
| AC-2 | `parseStatementForReconciliation` passes `walletType` to Gemini (`extractStatementRowsWithAi`), AI classifies `CREDIT_CARD` bill payments as `TRANSFER` (`INBOUND`) and cashback/redemption as `INCOME`, and `confirmReconciliation` validates `fromWalletId` ownership/active state and writes `walletId = fromWalletId, toWalletId = input.walletId` | Vitest (`finance.test.ts`, `ai-parser.test.ts`, `reconciliation-service.test.ts`, `api/reconcile/__tests__/route.test.ts`) + `security-auditor` |
| AC-3 | `ReconcileView` supports `INBOUND` (`fromWalletId` source picker) and `OUTBOUND` (`toWalletId` destination picker), defaults `CREDIT_CARD` transfers to `INBOUND`, safely defaults `action` to `SKIP` when `!canTransfer`, and preserves 100% TH/EN parity + `DESIGN.md` tokens | Vitest (`reconcile-view.test.tsx`, `messages.test.ts`) + `qa-reviewer` |
| AC-4 | All mechanical gates (`typecheck`, `lint`, `test`, `build`, DB-free Playwright E2E) pass and GitHub CI passes green on PR | `tech-lead`, `qa-reviewer`, `security-auditor`, Main, GitHub CI |

---

## 5. Gate Plan & Sign-Off
1. Contract `P4_3_CONTRACT.md` approved per `boss` confirmation (`"ทำเลยครับ"`).
2. `dev-backend` & `dev-frontend` implement + test cleanly and deliver Handoff Certificates.
3. Main verifies mechanical gates (`typecheck`, `lint`, `test`, `build`, Playwright CI smoke).
4. `tech-lead` reviews diff → `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P4_3-review.md`).
5. `qa-reviewer` ∥ `security-auditor` pass with 0 `CRITICAL`/`HIGH`/`MEDIUM`.
6. `secretary` updates docs, Main pushes branch, opens PR, confirms green CI → **STOP** for `boss` review & merge.
