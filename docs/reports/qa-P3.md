# QA Verification Report — `P3` (`feat/phase-3-ai-reconcile`)

- **Verdict:** `PASS`
- **Role:** `qa-reviewer`
- **Branch / Commit Audited:** `feat/phase-3-ai-reconcile` @ `fefe392` *(Tech Lead review archived at `docs/reviews/P3-review.md` @ `505f071`)*
- **Contract:** `docs/contracts/P3_CONTRACT.md` (`AC-1` through `AC-5`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## PASS

### 1. Contract Acceptance Criteria (`AC-1` – `AC-5`)
- **`AC-1` Pure File Validation, CSV & Reconciliation Domain:**
  - `src/domain/file-validation.ts:1-407`: Pure TypeScript buffer validation enforcing `MAX_UPLOAD_PAYLOAD_BYTES` (`4 * 1024 * 1024` bytes, strictly under 4.5 MB), Magic Bytes inspection (`jpeg`, `png`, `pdf`, `gif`, `zip`, `exe`, `svg`, `html`), leading whitespace/HTML comment stripping (`132-158`), NUL/binary control-byte rejection, UTF-8 BOM / Windows-874 decoding (`234-276`), and extension/MIME spoofing rejection (`294-407`). Covered by 5 unit tests in `src/domain/__tests__/file-validation.test.ts:18-268`.
  - `src/domain/statement-parser.ts:1-640`: Pure RFC-4180 CSV tokenizer (`tokenizeCsv`, `89-153`), Gregorian/Buddhist Era (`>= 2500` -> `- 543`) and EN/TH date normalization (`169-212`), two-pass column header detection with `NON_DIRECTION_HEADER_TERMS` compound guards (`218-441`), integer-satang parsing via `parseBahtToSatang` (`449-495`, zero currency floats), and signed vs. unsigned statement direction inference (`552-622`). Covered by 7 unit tests in `src/domain/__tests__/statement-parser.test.ts:4-249`.
  - `src/domain/reconciliation.ts:1-287`: Pure merchant normalization preserving Thai combining marks (`\p{M}`, `20-26`), intra-batch deduplication across distinct `batchIndex` values (`78-124`), and 1-to-1 greedy pool matching within `±3` days (`168-287`) prioritizing exact-date `MATCHED` before `POSSIBLE_MATCH` and `NEW` fallback, including `TRANSFER` inflow/outflow wallet direction mapping. Covered by 5 unit tests in `src/domain/__tests__/reconciliation.test.ts:50-318`.
- **`AC-2` AI Quick Input API & Gemini Integration (`src/services/ai-parser.ts`, `src/app/api/ai/parse/route.ts`, `src/lib/validation/finance.ts`):**
  - Enforces `export const runtime = "nodejs"`, `authenticateApiRequest`, `enforceSameOrigin`, DB rate limiting (`AI_QUICK_PARSE_USER_1M`), `MAX_MULTIPART_BODY_BYTES` / `MAX_UPLOAD_PAYLOAD_BYTES` bounds, `validateUploadFile(..., ["jpeg", "png"])` Magic Bytes checks, and `NO_STORE_HEADERS`.
  - `src/services/ai-parser.ts` uses native `fetch` with `x-goog-api-key` header (never in URL), `AbortSignal.timeout(25_000)`, `<UNTRUSTED_DATA>` delimiter wrapping (`153-158`), Zod schema validation (`geminiQuickInputOutputSchema`, `geminiStatementExtractionOutputSchema`), `parseBahtToSatang`, strict user-owned wallet/category resolution (`167-229`), and graceful `503 AI_NOT_CONFIGURED` when `GEMINI_API_KEY` is unset (`141-151`). Covered by `src/services/__tests__/ai-parser.test.ts` (5 tests) and `src/app/api/ai/parse/__tests__/route.test.ts` (4 tests).
- **`AC-3` RAM-Only Statement Reconciliation Parse & Confirm (`src/services/reconciliation.ts`, `src/app/api/reconcile/parse/route.ts`, `src/app/api/reconcile/confirm/route.ts`):**
  - Enforces `export const runtime = "nodejs"`, live auth, Same-Origin CSRF, DB rate limits (`RECONCILE_PARSE_USER_1M`, `RECONCILE_CONFIRM_USER_1M`), `< 4 MiB` payload caps, Magic Bytes checks, and `NO_STORE_HEADERS`.
  - Unlocks password-protected PDFs strictly in RAM via `unpdf` (`extractTextFromPdfInRam`, `101-152`) with `401 PDF_PASSWORD_REQUIRED` / `INVALID_PDF_PASSWORD` responses, zero password persistence/logging, and `finally` cleanup (`proxy.cleanup(false)` + `proxy.loadingTask?.destroy?.()`).
  - Deterministic CSV reconciliation works without `GEMINI_API_KEY` (`288-298`); `confirmReconciliation` (`448-614`) scopes all `LINK`/`CREATE` entities to `userId` and commits via Neon HTTP `db.batch([...])` (zero `db.transaction()`), setting `isReconciled: true` and `source: "STATEMENT"`. Covered by `src/services/__tests__/reconciliation-service.test.ts` (4 tests), `src/app/api/reconcile/__tests__/route.test.ts` (3 tests), and `src/lib/validation/__tests__/finance.test.ts` (8 tests).
- **`AC-4` UI, `docs/DESIGN.md`, `P1_8` Input Stability & Bilingual i18n:**
  - `AppShell` (`src/components/layout/app-shell.tsx:30-32, 198-200`) expands `<main>` to `max-w-4xl` ONLY on `/reconcile*` routes while keeping `max-w-[480px]` on all other screens and `min-h-svh`.
  - `compressImageFileForUpload` (`src/components/ledger/image-compression.ts:131-238`) scales images to max 1600px and compresses JPEG toward ~450 KB (`< 4 MiB`) with clean object-URL revocation and SSR/error fallback (7 tests in `image-compression.test.ts`).
  - `QuickInputBar` (`src/components/ledger/quick-input-bar.tsx`), `LedgerView` (`src/components/ledger/ledger-view.tsx:145-228`), and `TransactionSheet` (`src/components/ledger/transaction-sheet.tsx:241-247`) support < 5s text/slip quick entry, Optimistic Save with `[Edit]`/`[Undo]` toast, or pre-filled `TransactionSheet` confirmation, with `usePrefersReducedMotion()` and error fallback.
  - `ReconcileView` (`src/components/reconcile/reconcile-view.tsx:1-1563`) provides unified `.csv`/`.pdf`/1–6 `.jpg`/`.png` upload, RAM-only PDF password prompt, `dedupRemovedCount` notice, `MATCHED`/`POSSIBLE_MATCH`/`NEW` review & inline editing, duplicate `LINK` validation, chunked retry idempotency (`applyConfirmedBatchToState` + `partialConfirmTotalsRef`), wallet-change state reset, and all 4 UI states (`FatCatLoader`, `MaewsaveMark` empty states, inline error + `Retry`, and completion summary).
  - Design System & `P1_8` compliance: semantic CSS tokens only (zero raw Tailwind palette colors, zero `backdrop-blur`), solid opaque `bg-surface`/`bg-elevated` surfaces, 4px/8px grid, `tabular-nums` on amounts/dates/counts, `>= 44px` (`min-h-11`/`h-11`/`min-h-12`) tap targets, `text-base` (`>= 16px`) on all inputs/selects, and `type="text" inputMode="decimal"` on `#reconcile-amount-*` (zero `type="number"`). Covered by `reconcile-view.test.tsx` (9 tests) and `numeric-inputs-stability.test.ts` (8 tests).
  - `messages/th.json` and `messages/en.json` (418 lines each) maintain 100% key parity (`src/i18n/__tests__/messages.test.ts`) with zero hardcoded UI strings.
- **`AC-5` Independent Mechanical Gates & Public Repo Hygiene:**
  - `npm run typecheck`: **PASS** (`next typegen && tsc --noEmit`, 0 errors; zero `any`, `@ts-ignore`, `@ts-expect-error`)
  - `npm run lint`: **PASS** (`eslint .`, 0 errors, 0 warnings)
  - `npm run test`: **PASS** (`53` test files, `309` tests passed)
  - `npx drizzle-kit check`: **PASS** (`Everything's fine`)
  - `npm run build`: **PASS** (`next build`, 28 routes compiled, 16/16 static pages generated)
  - `npm audit --audit-level=high`: **PASS** (`0` high/critical vulnerabilities; 1 low dev-only transitive `minimatch`)
  - Public Repo Hygiene: zero PII, zero secrets, zero local paths, and zero real bank/insurance brand names in the `main..HEAD` diff.
