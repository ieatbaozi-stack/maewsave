# Contract: `P3` — AI Quick Input & Statement Reconciliation

- **Status:** `APPROVED` *(approved by `boss` on 2026-12-06, including `unpdf`)*
- **Roadmap Alignment:** `docs/ROADMAP.md` — Phase 3 (AI Quick Input & Statement Reconciliation)
- **Branch:** `feat/phase-3-ai-reconcile` (branched from `main` @ `f0b8838`)
- **Owner (Orchestrator):** Main
- **Assigned Roles:** *(per `.agents/MODEL_ROUTING.md` Full-Stack Feature Matrix)*
  - [ ] `architect` *(design decisions documented below; zero schema changes required)*
  - [x] `dev-backend`
  - [x] `dev-frontend`
  - [x] `ops-release` *(for `boss`-approved `unpdf` install + `CHANGELOG.md`)*
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor` *(Mandatory — RAM-only uploads, Magic Bytes, AI prompt injection, Gemini API key isolation)*
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Deliver < 5-second AI Quick Input (short Thai/English text or client-compressed slip image parsed in RAM via Gemini Structured Output with 1-tap Optimistic Save + `[Edit]`/`[Undo]`) and unified RAM-only Statement Reconciliation (`.csv`, password-protected `.pdf`, and multiple overlapping `.jpg`/`.png` screenshots) with 1-to-1 ±3-day pool matching (`MATCHED` / `POSSIBLE_MATCH` / `NEW`) and safe reconciliation confirmation.

### In Scope
1. **Pure File Validation, CSV & Reconciliation Domain (`dev-backend` — `src/domain/file-validation.ts`, `src/domain/statement-parser.ts`, `src/domain/reconciliation.ts`, `src/domain/ledger-types.ts`, `src/domain/rate-limit.ts` + 100% Vitest unit tests):**
   - **Magic Bytes & Size Guards (`src/domain/file-validation.ts`):**
     - Pure buffer inspection enforcing strict `< 4.5MB` payload cap (max `4 * 1024 * 1024` bytes per request / bounded per-file limits), declared MIME verification, and Magic Bytes signatures:
       - JPEG (`FF D8 FF`)
       - PNG (`89 50 4E 47 0D 0A 1A 0A`)
       - PDF (`25 50 44 46 2D` / `%PDF-`)
       - CSV (reject binary magic signatures, `<svg` / `<script` payloads, and NUL bytes; decode UTF-8 / BOM / TIS-620 cleanly)
     - Reject spoofed extensions (e.g., `.svg` renamed to `.png` or `.pdf`) with `400`.
   - **Pure RFC-4180 CSV Statement Parser (`src/domain/statement-parser.ts`):**
     - Tokenizes quoted commas/newlines, strips BOM, skips preamble metadata lines, detects standard date/description/debit/credit/amount columns heuristically, and normalizes amounts strictly into integer satang (`BIGINT`-safe) without floating-point rounding drift.
   - **Pure Reconciliation Algorithm (`src/domain/reconciliation.ts`):**
     - `deduplicateStatementRows`: detects and merges overlapping entries across multi-screenshot uploads (exact date + exact `amountSatang` + direction + normalized merchant match across distinct image batches), returning unique candidates + `dedupRemovedCount`.
     - `reconcileStatementEntries`: 1-to-1 greedy pool matching against user DB transactions for the target `walletId` within `[minDate - 3 days, maxDate + 3 days]`:
       - `MATCHED`: exact `amountSatang` + exact `transactionDate` (same direction/wallet match; auto-skipped on confirm unless already reconciled or optionally flagged)
       - `POSSIBLE_MATCH`: exact `amountSatang` + date difference `1..3` days (candidate DB transaction IDs/details surfaced for 1-tap link or add-as-new)
       - `NEW`: no matching pool entry (carries optional AI-suggested `categoryId` / `merchant` / `type`)
     - Pool removal ensures duplicate same-day transactions of equal value (e.g., two identical transit rides) match 1-to-1 without double-claiming a single DB row.
   - **Rate-Limit Rules (`src/domain/rate-limit.ts`):**
     - `AI_QUICK_PARSE_USER_1M`, `RECONCILE_PARSE_USER_1M`, and `RECONCILE_CONFIRM_USER_1M`.
2. **Gemini Structured Output, RAM-Only PDF/Slip Services & API Routes (`dev-backend` — `src/services/ai-parser.ts`, `src/services/reconciliation.ts`, `src/lib/validation/finance.ts`, `src/app/api/ai/parse/route.ts`, `src/app/api/reconcile/parse/route.ts`, `src/app/api/reconcile/confirm/route.ts`):**
   - **Zero-File Storage:** Process all uploaded bytes strictly in RAM (`Buffer` / `Uint8Array`) inside Node.js runtime (`export const runtime = "nodejs"` on upload routes); zero disk, S3, or Vercel Blob writes.
   - **Gemini REST Integration (`src/services/ai-parser.ts`):**
     - Uses native `fetch` to `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent` with `x-goog-api-key` header (never in URL), `AbortSignal.timeout(25_000)`, `generationConfig.response_mime_type = "application/json"`, and `response_schema`.
     - Prompt injection defense: wraps untrusted user text, CSV fallback snippets, and extracted PDF text inside explicit `<UNTRUSTED_DATA>...</UNTRUSTED_DATA>` delimiters with strict system instructions ignoring embedded directives.
     - Validates every AI response strictly via Zod (`src/lib/validation/finance.ts`), converts amounts to integer satang via `parseBahtToSatang`, and resolves `walletId` / `categoryId` strictly against the authenticated user's own DB records (never trusting raw AI-returned UUIDs without ownership verification).
     - Gracefully returns `503 AI_NOT_CONFIGURED` when `GEMINI_API_KEY` is missing (deterministic CSV parsing + reconciliation still work without `GEMINI_API_KEY`!).
   - **Quick Input API (`POST /api/ai/parse`):**
     - Accepts either JSON `{ text }` or `multipart/form-data` (`file` JPEG/PNG `< 4MB` + optional `text` hint).
     - Enforces live `authenticateApiRequest`, `enforceSameOrigin`, DB rate limit, Magic Bytes check, and returns a validated `QuickParseDraft` (`type`, `amountSatang`, `walletId`, `toWalletId`, `categoryId`, `merchant`, `note`, `transactionDate`, `source: "AI_TEXT" | "AI_SLIP"`).
   - **Statement Parse API (`POST /api/reconcile/parse`):**
     - Unified `multipart/form-data` endpoint accepting `walletId`, optional `pdfPassword` (used solely in RAM, never logged/persisted), and `files` (single `.csv`, single `.pdf`, or 1–6 `.jpg`/`.png` screenshots totaling `< 4MB`).
     - Unlocks password-protected PDFs in RAM via `unpdf` (`getDocumentProxy(bytes, { password })`), returning clean `401 PDF_PASSWORD_REQUIRED` / `INVALID_PDF_PASSWORD` when a password is needed or wrong; extracts text (or sends unencrypted scanned `< 4MB` PDF / compressed screenshots to Gemini Structured Output); parses CSV via `statement-parser.ts` (with AI column fallback only if header layout is unrecognized and `GEMINI_API_KEY` is set); runs `deduplicateStatementRows` + `reconcileStatementEntries` against `walletId`'s DB pool; returns classified `ReconcilePreviewResult`.
   - **Reconciliation Confirm API (`POST /api/reconcile/confirm`):**
     - Accepts `walletId` and user-reviewed actions (`LINK` existing DB transaction -> sets `isReconciled = true`; `CREATE` new transaction -> inserts with `source = 'STATEMENT'`, `isReconciled = true`; `SKIP`), strictly Zod-validated, scoped to `session.userId`, executed via Neon HTTP `db.batch([...])` (zero interactive `db.transaction()`).
   - **Existing Ledger Create API (`src/app/api/transactions/route.ts` / `src/lib/validation/finance.ts`):**
     - Allow `source: "MANUAL" | "AI_TEXT" | "AI_SLIP"` (default `"MANUAL"`) cleanly when saving Quick Input transactions from Tab 1.
3. **Client Image Compression, Quick Input & Statement Reconciliation UI (`dev-frontend` — `src/lib/image-compression.ts` or `src/components/ledger/image-compression.ts`, `src/components/ledger/quick-input-bar.tsx`, `src/components/ledger/ledger-view.tsx`, `src/components/ledger/transaction-sheet.tsx`, `src/app/(protected)/reconcile/page.tsx`, `src/components/reconcile/reconcile-view.tsx`, `src/components/layout/app-shell.tsx`, `messages/{th,en}.json`):**
   - **Client-Side Canvas Compression:** Downscale/compress slip and screenshot images in-browser (target ~300–500 KB JPEG, max 1600px edge) before `multipart/form-data` upload so multi-screenshot batches stay well under Vercel's 4.5MB limit.
   - **Tab 1 Quick Input + Optimistic Save (`LedgerView` + `QuickInputBar`):**
     - Thumb-friendly Quick Input bar (short text input + slip image upload trigger + link/button to Statement Reconciliation) using semantic tokens, `>= 16px` inputs, `>= 44px` tap targets, and `P1_8` viewport stability.
     - On parse success: immediately saves optimistically (when `amountSatang > 0`, `merchant`, and `walletId` are resolved) with instant bottom Toast `[Edit]` / `[Undo]` — or opens `TransactionSheet` pre-filled when user confirmation/wallet selection is needed.
   - **Statement Reconciliation Screen (`/reconcile`):**
     - Expand `AppShell` `<main>` container to `max-w-4xl` when `pathname.startsWith("/reconcile")` per `docs/DESIGN.md` (`max-w-[480px]` on all other screens).
     - Unified upload dropzone/picker supporting `.csv`, `.pdf` (reveals RAM-only password input when needed or pre-entered), and multiple `.jpg`/`.png` screenshots.
     - Clean Review list/table showing `dedupRemovedCount` notice and 3 clear sections/badges (`MATCHED` skipped by default, `POSSIBLE_MATCH` with 1-tap Link vs Add New toggle, `NEW` with inline editable amount/date/merchant/category using `P1_8` numeric input rules), plus Confirm button and all 4 UI states (Loading `FatCatLoader`, Empty `MaewsaveMark`, Error + Retry, Instant Confirm feedback).
   - **Bilingual i18n (`messages/th.json`, `messages/en.json`):** 100% key parity, zero hardcoded UI strings.
4. **Ops & Docs (`ops-release` + `secretary`):**
   - `ops-release`: Install `boss`-approved `unpdf` (`^2.2.3`, MIT license), verify `npm audit --audit-level=high`, update `CHANGELOG.md`.
   - `secretary`: Update `PROGRESS.md`, `HANDOFF.md`, `ROADMAP.md`, and daily report.
   - Zero-Manual-Handoff compliance: `dev-backend` / Main verify zero unapplied DB migrations (`db:check`) and green CI before PR handoff.

### Out of Scope (Explicit Non-Goals)
- Phase 4 features (Passkey / Face ID WebAuthn login, Playwright E2E suite, DAST / Pen-Test).
- Storing uploaded slip images, PDFs, CSVs, or PDF passwords in DB, filesystem, S3, or Vercel Blob.
- Installing heavyweight native PDF binaries or browser canvas polyfills.
- Hardcoding any real bank/insurance brand names or sample user PII in code, tests, or docs.

---

## 2. Dependency Approval Check
- **New npm packages required?** `Yes` — requires explicit `boss` approval before installation:
  1. `unpdf` *(dependencies — MIT license, `^2.2.3`; serverless-native PDF.js wrapper with zero native dependencies for RAM-only PDF text extraction and password decryption on Vercel Node.js Serverless)*
  *(Note: Gemini API integration uses Node.js built-in `fetch` + Zod validation; CSV parsing uses pure TypeScript — zero extra SDK/CSV packages needed.)*

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `ops-release` | `package.json`, `package-lock.json` *(after `boss` approves `unpdf`)*, `CHANGELOG.md` | Install `unpdf`, verify `npm audit --audit-level=high`, update `[Unreleased]` changelog |
| `dev-backend` | `src/domain/file-validation.ts`, `src/domain/statement-parser.ts`, `src/domain/reconciliation.ts`, `src/domain/ledger-types.ts`, `src/domain/rate-limit.ts`, `src/domain/__tests__/**`, `src/lib/validation/finance.ts`, `src/services/ai-parser.ts`, `src/services/reconciliation.ts`, `src/services/transactions.ts`, `src/app/api/ai/parse/route.ts`, `src/app/api/reconcile/**`, `src/app/api/transactions/route.ts`, API/service tests | Magic Bytes & <4.5MB validation, CSV parser, intra-batch dedup + ±3-day 1-to-1 reconciliation + 100% tests, Gemini REST structured output + prompt-injection defense, RAM-only PDF unlock via `unpdf`, reconcile parse/confirm routes, `source` support on transaction create |
| `dev-frontend` | `src/components/layout/app-shell.tsx`, `src/components/ledger/image-compression.ts`, `src/components/ledger/quick-input-bar.tsx`, `src/components/ledger/ledger-view.tsx`, `src/components/ledger/transaction-sheet.tsx`, `src/app/(protected)/reconcile/page.tsx`, `src/components/reconcile/reconcile-view.tsx`, `messages/{th,en}.json`, UI/i18n tests | Client Canvas compression, Tab 1 AI Quick Input + Optimistic Save `[Edit]`/`[Undo]`, `/reconcile` (`max-w-4xl`) unified `.csv`/`.pdf` (password)/multi-screenshot upload + review/confirm UI, `P1_8` numeric inputs, TH/EN parity |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/ROADMAP.md`, `docs/reports/YYYY-MM-DD.md` | Sync Phase 3 completion, verification baseline, and daily report |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `src/domain/file-validation.ts`, `src/domain/statement-parser.ts`, and `src/domain/reconciliation.ts` are 100% pure TypeScript with integer satang math, Magic Bytes detection, CSV parsing, intra-batch screenshot dedup, and 1-to-1 ±3-day pool matching (`MATCHED`, `POSSIBLE_MATCH`, `NEW`), covered by comprehensive Vitest unit tests | Vitest (`file-validation.test.ts`, `statement-parser.test.ts`, `reconciliation.test.ts`) |
| AC-2 | `POST /api/ai/parse` enforces live auth, Same-Origin CSRF, DB rate limiting, `< 4.5MB` & Magic Bytes checks, RAM-only Buffer handling, prompt-injection delimiters, Zod schema validation, user-owned wallet/category resolution, and graceful `503` if `GEMINI_API_KEY` is unset | API & service Vitest tests + `security-auditor` |
| AC-3 | `POST /api/reconcile/parse` & `POST /api/reconcile/confirm` enforce live auth, Same-Origin CSRF, DB rate limiting, Magic Bytes / `< 4.5MB` validation, RAM-only password-protected PDF unlock via `unpdf` (`401` on missing/wrong password, zero password logging/storage), `userId` scoping, and Neon HTTP `db.batch([...])` confirmation (`is_reconciled = true`, `source = 'STATEMENT'`) | API & service Vitest tests + `tech-lead` + `security-auditor` |
| AC-4 | Tab 1 AI Quick Input (text + client-compressed slip -> Optimistic Save + `[Edit]`/`[Undo]`) and `/reconcile` (`max-w-4xl` desktop, unified `.csv`/`.pdf`/multi-screenshot upload, password prompt, `MATCHED`/`POSSIBLE_MATCH`/`NEW` review & confirm) comply with `docs/DESIGN.md`, `P1_8` numeric input rules, all 4 UI states, and 100% `messages/{th,en}.json` key parity | `qa-reviewer` + UI/i18n Vitest tests + `npm run build` |
| AC-5 | Zero disk/S3/Blob file writes, zero PII/secrets/real bank brand names in code/tests/docs, `npx drizzle-kit check` passes, all mechanical gates (`typecheck`, `lint`, `test`, `build`, `npm audit --audit-level=high`) pass, and GitHub CI/Gitleaks/CodeQL/Vercel pass green on PR | Dev Handoff Certificates + `tech-lead` + `qa-reviewer` ∥ `security-auditor` + Main + GitHub CI |

---

## 5. Non-Negotiable Compliance Checklist
- [x] Money stored & calculated strictly as `BIGINT` / integer satang (zero floats)
- [x] `src/domain/` pure TypeScript with 100% unit test coverage
- [x] Neon HTTP driver compatible (no interactive `db.transaction()`)
- [x] Zero-Trust `session.userId` scoping, Origin CSRF, DB rate limiting, Zod validation
- [x] Zero-File Storage (RAM `Buffer` + Magic Bytes + `< 4.5MB`) & AI Prompt Injection defense
- [x] `docs/DESIGN.md` semantic tokens only, 4px/8px grid, `tabular-nums`, `>= 16px` inputs, `>= 44px` tap targets, Bottom Sheets on mobile, all 4 UI states
- [x] TH/EN `messages/{th,en}.json` 100% key parity (zero hardcoded UI strings)
- [x] Public Repo Hygiene: zero PII, secrets, local paths, real names, or real bank/insurance brand names

---

## 6. Gate Plan & Sign-Off
1. `boss` approves `docs/contracts/P3_CONTRACT.md` **AND** approves installing `unpdf` (`^2.2.3`, MIT).
2. `ops-release` installs `unpdf` + verifies `npm audit --audit-level=high` + updates `CHANGELOG.md`.
3. `dev-backend` and `dev-frontend` implement + test + return Handoff Certificates (Zero Manual Handoff).
4. Main runs mechanical gates independently (`typecheck`, `lint`, `test`, `db:check`, `build`).
5. `tech-lead` reviews diff → `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P3-review.md`).
6. `qa-reviewer` ∥ `security-auditor` pass with 0 `CRITICAL`/`HIGH`/`MEDIUM`.
7. `secretary` syncs `PROGRESS.md`, `HANDOFF.md`, `ROADMAP.md`, and daily report.
8. Main re-verifies gates, pushes `feat/phase-3-ai-reconcile`, opens PR, waits for green CI (all checks green) → **STOP** for `boss` review & merge.
