# QA Verification Report — `P4_3` (`feat/reconcile-inbound-transfer`)

- **Verdict:** `PASS`
- **Role:** `qa-reviewer`
- **Branch / Commit Audited:** `feat/reconcile-inbound-transfer` @ `af23fb9` (implementation commits `8e601c1`, `ef928a4`; contract `d155517`; Tech Lead review archived at `docs/reviews/P4_3-review.md` @ `af23fb9`)
- **Contract:** `docs/contracts/P4_3_CONTRACT.md` (`AC-1` through `AC-4`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW / NOTES
1. **Unhyphenated `"Payment Thank You"` CSV Wording (`src/domain/statement-parser.ts:493-495`):**
   - `CREDIT_CARD_BILL_PAYMENT_RE` matches `payment\s+received`, `payment\s*-\s*thank\s*you`, `thank\s*you\s*payment`, `autopay`, and `direct\s+debit\s+payment`. An unhyphenated CSV description `"Payment Thank You"` remains `INCOME`, while `"Payment - Thank You"`, `"Payment received..."`, Thai bill-payment keywords, and AI PDF/image parsing classify as `TRANSFER` (`INBOUND`). Non-blocking.
2. **Single-Wallet `TRANSFER` Draft Behavior (`src/components/reconcile/reconcile-view.tsx:214-217, 1616-1618, 1682-1737`):**
   - When `activeWallets.length < 2` (`!canTransfer`), `buildInitialReviewDrafts` safely defaults `TRANSFER` rows to `action: "SKIP"` and disables the counterparty `<select>` with `needTwoWalletsHint`. Keeping `<option value="TRANSFER">` rendered when `draft.type === "TRANSFER"` preserves controlled `<select>` integrity if the user expands the row, while `validateAndBuildConfirmActions` blocks submission until switched to `EXPENSE`/`INCOME` or `SKIP`. Non-blocking.

---

## PASS

### 1. Contract Acceptance Criteria (`AC-1` – `AC-4`)

- **`AC-1` Pure Domain Inbound Transfer Matching & CSV Bill-Payment Detection:**
  - `src/domain/ledger-types.ts:103`: `StatementCandidateRow` adds optional `transferDirection?: "OUTBOUND" | "INBOUND"`.
  - `src/domain/reconciliation.ts:105-106, 130-151`: `getCandidateDirection` maps `type === "TRANSFER"` with `transferDirection === "INBOUND"` to `"INFLOW"` (matching `tx.toWalletId === walletId && tx.type === "TRANSFER"` 1-to-1 in `reconcileStatementEntries`), while `OUTBOUND` (default) resolves to `"OUTFLOW"`; `deduplicateStatementRows` enforces matching `(transferDirection ?? "OUTBOUND")` across batches.
  - `src/domain/statement-parser.ts:493-555, 653-672`: `parseCsvStatementTransactions(csvText, { walletType })` classifies credit rows on `CREDIT_CARD` statements matching bill-payment wording as `type: "TRANSFER"` + `transferDirection: "INBOUND"`, while excluding cashback, point redemptions, refunds, and reversals (`CREDIT_CARD_REWARD_OR_REFUND_RE` / `_TH_RE`) so they stay `INCOME`.
  - Verified by `src/domain/__tests__/reconciliation.test.ts` (`7` tests passed) and `src/domain/__tests__/statement-parser.test.ts` (`8` tests passed).

- **`AC-2` AI Context (`walletType`), Zod Boundaries & Bidirectional Transfer Persistence:**
  - `src/services/reconciliation.ts:79-99, 289-348`: `assertUserOwnsActiveWallet` returns `{ id, type }` and forwards `walletType` into CSV parsing and `extractStatementRowsWithAi` across CSV AI fallback, PDF text, PDF binary, and image uploads.
  - `src/lib/validation/finance.ts:491-565, 576-654` & `src/services/ai-parser.ts:121-126, 400-407, 549-699`:
    - `STATEMENT_EXTRACTION_RESPONSE_SCHEMA` and `geminiStatementRowSchema` include `transferDirection: "OUTBOUND" | "INBOUND" | null`.
    - `STATEMENT_SYSTEM_INSTRUCTION` injects `Statement wallet type` guidance for `CREDIT_CARD` vs `BANK_CASH`/`EWALLET` while preserving `<UNTRUSTED_DATA>` prompt-injection delimiters; `mapAiStatementRows` defaults omitted `transferDirection` on `TRANSFER` to `"INBOUND"` for `CREDIT_CARD` and `"OUTBOUND"` otherwise.
    - `reconcileConfirmActionSchema` and `reconcileConfirmSchema` enforce XOR `fromWalletId` vs `toWalletId` on `TRANSFER`, reject non-null counterparty IDs on `EXPENSE`/`INCOME`, reject categories on `TRANSFER`, and reject self-transfers (`fromWalletId === walletId` or `toWalletId === walletId`).
  - `src/services/reconciliation.ts:517-662`: `confirmReconciliation` verifies `userId` ownership and active status of all `fromWalletId`/`toWalletId` counterparties and writes `{ walletId: action.fromWalletId, toWalletId: input.walletId }` for inbound transfers atomically via `db.batch([...])`.
  - Verified by `src/lib/validation/__tests__/finance.test.ts` (`9` tests passed), `src/services/__tests__/ai-parser.test.ts` (`9` tests passed), `src/services/__tests__/reconciliation-service.test.ts` (`7` tests passed), and `src/app/api/reconcile/__tests__/route.test.ts` (`4` tests passed).

- **`AC-3` Reconcile Review UI, Bilingual i18n & `DESIGN.md` / iOS PWA Compliance:**
  - `src/components/reconcile/reconcile-view.tsx:63-77, 199-350, 453-465, 613-623, 1484-1766`:
    - `ReconcileDraftEntry` adds `transferDirection` and `fromWalletId`; `buildInitialReviewDrafts` initializes `transferDirection` from `candidate.transferDirection ?? "OUTBOUND"` and defaults `TRANSFER` rows to `"SKIP"` when `!canTransfer`.
    - Switching `type` to `"TRANSFER"` defaults to `"INBOUND"` when `selectedWalletType === "CREDIT_CARD"` (or `prev.type === "INCOME"`).
    - `EditableReconcileFields` renders the direction selector (`INBOUND` / `OUTBOUND`) and dynamically swaps `fromWalletLabel` (`fromWalletId`) vs `toWalletLabel` (`toWalletId`); `validateAndBuildConfirmActions` validates the active counterparty field and emits mutually exclusive `{ fromWalletId, toWalletId: null }` or `{ fromWalletId: null, toWalletId }`.
  - **i18n Parity & Zero Hardcoded Strings:** `messages/en.json` and `messages/th.json` share 100% key parity across `431` leaf keys with zero empty values (`src/i18n/__tests__/messages.test.ts`, `2` tests passed); zero hardcoded UI strings in `reconcile-view.tsx`.
  - **Design Tokens & iOS PWA Ergonomics:** Uses semantic CSS tokens only (`bg-surface`, `bg-elevated`, `border-border-subtle`, `bg-brand-accent`, `text-brand-accent`, `text-brand-accent-fg`, `border-status-expense`, `text-status-expense`, `border-status-warning`, `text-status-warning`, `text-status-income`, `text-status-transfer`); solid opaque surfaces (zero raw Tailwind palette colors, zero `backdrop-blur`); `text-base` (`>= 16px`) on all visible `<input>` and `<select>` elements; `min-h-11` / `min-h-12` (`>= 44px`) tap targets on all interactive controls; `tabular-nums` on all amounts, dates, counts, and summary hints; and all 4 UI states covered (`FatCatLoader` loading, `MaewsaveMark` empty wallet/parsed states, `role="alert"` error banners with Retry, and batch confirmation summary + `router.refresh()`).
  - Verified by `src/components/reconcile/__tests__/reconcile-view.test.tsx` (`12` tests passed).

- **`AC-4` Independent Mechanical Gates & DB-Free Playwright Mobile E2E:**
  - `npm run test` (`vitest run`): **PASS** (`59` test files, `374` tests passed).
  - `npm run typecheck` (`next typegen && tsc --noEmit`): **PASS** (`0` errors; zero `any`, `@ts-ignore`, `@ts-expect-error`, or `db.transaction` in `main...HEAD`).
  - `npm run lint` (`eslint .`): **PASS** (`0` errors, `0` warnings).
  - `npm run build` (`next build`): **PASS** (Next.js 16.4.6 Turbopack; `16/16` static pages, `28` routes).
  - `npx playwright test --grep-invert "@requires-db"` (`iphone-15-chromium`): **PASS** (`7/7` tests passed in `7.8s` — `security-guards.spec.ts` `5/5`, `signin-passkey-mobile.spec.ts` `2/2`).
  - **Public Repo Hygiene:** Zero PII, zero secrets, zero local machine paths, zero real bank/insurance brand names, and zero unfixed vulnerability details in tracked files.
