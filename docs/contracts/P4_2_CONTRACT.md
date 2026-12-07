# Contract: `P4_2` — iPhone E-Slip Upload Support & Gemini Quick-Parse Reliability

- **Status:** `APPROVED` *(explicitly authorized by `boss` on 2026-12-07; amended on 2026-12-07 for Gemini 3.5 Flash-Lite migration & upstream diagnostics)*
- **Roadmap Alignment:** Post-Phase 4 Bugfix & UX Reliability (`docs/ROADMAP.md` Phase 3 follow-up)
- **Branch:** `fix/iphone-slip-ai-parse` (branched from `main` @ `40b70f0`)
- **Owner (Orchestrator):** Main
- **Assigned Roles:**
  - [ ] `architect` *(no schema or structural architecture change)*
  - [x] `dev-backend`
  - [x] `dev-frontend`
  - [ ] `ops-release` *(no dependency or CI workflow changes)*
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor` *(verifies upload Magic Bytes, HEIC/WebP validation, Zero-File Storage, non-PII diagnostics)*
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Fix iPhone e-slip & screenshot upload failures and live Gemini Quick-Parse `502 AI_PROVIDER_ERROR` failures on Quick Input (`QuickInputBar`) and Statement Reconciliation (`/reconcile`) so real iOS images (`.jpg`, `.png`, `.webp`, `.heic`/`.heif`, and unnormalized JPEG filenames) and short text inputs are parsed reliably via `gemini-3.5-flash-lite`, with non-PII diagnostic transparency for upstream errors.

### In Scope
1. **Magic Bytes & Image Format Support (`dev-backend` — `src/domain/file-validation.ts`, `src/domain/__tests__/file-validation.test.ts`):**
   - Extend `DetectedMagicKind` and `AllowedUploadKind` with `"webp"` and `"heic"` (covering HEIC/HEIF ISO BMFF `ftyp` brands `heic`, `heix`, `hevc`, `hevx`, `mif1`, `msf1`, `heis`, `hevm`, `hevs` and WebP `RIFF....WEBP` signature).
   - Map extensions `.webp`, `.heic`, `.heif` and MIME types `image/webp`, `image/heic`, `image/heif`, `image/heic-sequence`, `image/heif-sequence`, plus `.jfif` under `"jpeg"`.
   - Preserve strict Magic Bytes verification and active-markup blocking (`.svg`, `.html`, `.xml`, `.js`, `.exe`, `.zip`, `.gif` remain rejected) as well as strict MIME/extension vs Magic Bytes consistency.
   - Add 100% Vitest unit tests covering valid WebP/HEIC/HEIF/JFIF uploads, truncated/spoofed `ftyp` payloads, and existing negative cases.
2. **Gemini 3.5 Flash-Lite Migration, Quick-Parse Speed, Slip Extraction & Safe Diagnostics (`dev-backend` — `src/services/ai-parser.ts`, `src/services/reconciliation.ts`, `src/services/wallets.ts`, `src/lib/api-helpers.ts`, `src/lib/env.ts`, `src/app/api/ai/parse/route.ts`, `src/app/api/reconcile/parse/route.ts`, tests):**
   - Expand `SupportedAiImageMime` to `"image/jpeg" | "image/png" | "image/webp" | "image/heic" | "image/heif"` (normalizing `heic`/`heif` cleanly) and accept `["jpeg", "png", "webp", "heic"]` in `/api/ai/parse` and `reconciliation.ts`.
   - Export `export const maxDuration = 60;` in `/api/ai/parse/route.ts` and `/api/reconcile/parse/route.ts` to prevent premature 10s serverless cuts on image parsing.
   - Migrate default Gemini model from deprecated `gemini-2.5-flash` (auto-rerouted/retired Dec 2026) to `gemini-3.5-flash-lite` (with optional `GEMINI_MODEL` env override in `src/lib/env.ts` validated against `/^[a-zA-Z0-9._-]{1,80}$/`).
   - Use Gemini 3 `generationConfig`: `thinkingConfig: { thinkingLevel: "MINIMAL" }`, `responseMimeType: "application/json"`, `responseSchema`, and omit deprecated custom `temperature` (preventing `400 INVALID_ARGUMENT` caused by `thinkingBudget` on `gemini-3.5-flash-lite`).
   - Enhance `QUICK_INPUT_SYSTEM_INSTRUCTION` for Thai e-slips: extract recipient/payee/memo as `merchant` (not generic status headers), handle 2-digit & 4-digit Buddhist Era dates (e.g., `7 ธ.ค. 69` / `2569` -> CE `YYYY-MM-DD`), and classify transfer slips accurately (`EXPENSE` vs `TRANSFER` vs `INCOME` based on user's wallets).
   - Map Gemini HTTP `429` upstream quota throttling cleanly to `RATE_LIMITED` (`429`, preserving `retryAfterSec` + `X-Retry-After` / `Retry-After` headers) and emit strictly **non-PII** structured diagnostic codes (`UPSTREAM_<status>_<CODE>` / `UPSTREAM_<ERRORNAME>` matched against `/^[A-Z0-9_]{1,64}$/` — NEVER API keys, slip bytes, raw upstream messages, or user text) in server logs and `FinanceServiceError.diagnosticCode` (`detail` field in `mapFinanceErrorToResponse`).
   - Update/expand Vitest unit tests in `src/services/__tests__/ai-parser.test.ts`, `src/lib/__tests__/env.test.ts`, `src/app/api/ai/parse/__tests__/route.test.ts`, and `src/app/api/reconcile/__tests__/route.test.ts`.
3. **Frontend iPhone Compression, Picker & Actionable Error UX (`dev-frontend` — `src/components/ledger/image-compression.ts`, `src/components/ledger/quick-input-bar.tsx`, `src/components/reconcile/reconcile-view.tsx`, `messages/{th,en}.json`, UI tests):**
   - In `image-compression.ts`: when skipping re-encoding for an already-small `image/jpeg`, normalize filenames whose extension is not `.jpg`/`.jpeg` (e.g. `.jfif`, missing extension, or `.heic` label on iOS-transcoded JPEG) to `.jpg` via `toJpegFileName` so server extension validation never mismatches.
   - In `QuickInputBar`: update `<input type="file">` `accept` to `"image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"` so iPhone Photo Library, Camera, and Files picker seamlessly accept all iOS slip formats.
   - In `QuickInputBar`: distinguish `INVALID_FILE_TYPE` / `EMPTY_FILE` (`quickInputUnsupportedFile`) and `AI_PROVIDER_ERROR` (`quickInputAiProviderError`) from `quickInputGenericError` in `mapQuickParseErrorCode`, while keeping `503 AI_NOT_CONFIGURED`, `429 RATE_LIMITED`, `422 AI_PARSE_FAILED`, and `413 PAYLOAD_TOO_LARGE`. Also render strictly sanitized non-PII `detail` diagnostic tags (matching `/^[A-Z0-9_]{1,64}$/`) alongside provider/generic errors for immediate troubleshooting clarity.
   - In `reconcile-view.tsx`: update `detectSingleUploadKind` and `<input accept="...">` so `.webp`, `.heic`, and `.heif` screenshots from iPhone are accepted cleanly alongside `.jpg`, `.jpeg`, `.png`, `.csv`, and `.pdf`.
   - Update `messages/th.json` and `messages/en.json` with 100% key parity and update/add Vitest UI tests (`image-compression.test.ts`, `quick-input-bar.test.tsx`, `reconcile-view.test.tsx`, `messages.test.ts`).

### Out of Scope (Explicit Non-Goals)
- Adding new npm packages (no client HEIC polyfill library; zero `package.json` changes).
- Changing `enforceSameOrigin` / `BETTER_AUTH_URL` CSRF invariants or weakening Magic Bytes checks.
- Database schema migrations.

---

## 2. Dependency Approval Check
- **New npm packages required?** `No`

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `dev-backend` | `src/domain/file-validation.ts`, `src/lib/env.ts`, `src/services/ai-parser.ts`, `src/services/reconciliation.ts`, `src/services/wallets.ts`, `src/lib/api-helpers.ts`, `src/app/api/ai/parse/route.ts`, `src/app/api/reconcile/parse/route.ts`, backend Vitest tests | Add strict WebP + HEIC/HEIF Magic Bytes validation + `.jfif` JPEG ext; migrate Gemini default model to `gemini-3.5-flash-lite` + optional `GEMINI_MODEL`; set `thinkingConfig: { thinkingLevel: "MINIMAL" }` & `maxDuration = 60`; enhance Thai e-slip prompt; add non-PII `diagnosticCode` (`detail`) & `429` mapping + tests |
| `dev-frontend` | `src/components/ledger/image-compression.ts`, `src/components/ledger/quick-input-bar.tsx`, `src/components/reconcile/reconcile-view.tsx`, `messages/{th,en}.json`, UI Vitest tests | Normalize passthrough JPEG filenames; accept WebP/HEIC/HEIF in `QuickInputBar` and `ReconcileView`; add dedicated TH/EN messages for `INVALID_FILE_TYPE` & `AI_PROVIDER_ERROR` and render sanitized `detail` diagnostic tag; add UI & compression unit tests |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/reports/2026-12-07.md` | Sync `P4_2` round summary & verification counts |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `validateUploadFile` & `detectFileMagicBytes` accurately validate WebP (`RIFF....WEBP`), HEIC/HEIF (`ftyp` ISO BMFF brands), JPEG (including `.jfif`), and PNG while rejecting spoofed/truncated/active-markup payloads (`.svg`, `.html`, `.gif`, `.zip`, `.exe`) | Vitest (`file-validation.test.ts`) + `security-auditor` |
| AC-2 | `POST /api/ai/parse` & `POST /api/reconcile/parse` export `maxDuration = 60`, accept validated `jpeg`/`png`/`webp`/`heic` in RAM, call `gemini-3.5-flash-lite` (or valid `GEMINI_MODEL`) with `thinkingConfig: { thinkingLevel: "MINIMAL" }`, `responseMimeType`, `responseSchema`, Thai e-slip prompt rules, emit non-PII upstream error logs + safe `detail` code, and map `429` cleanly | Vitest (`ai-parser.test.ts`, `env.test.ts`, `api/ai/parse/__tests__/route.test.ts`, `api/reconcile/__tests__/route.test.ts`) + `tech-lead` |
| AC-3 | Client `compressImageFileForUpload`, `QuickInputBar`, and `ReconcileView` accept iPhone images (`.jpg`, `.png`, `.webp`, `.heic`, `.heif`), normalize passthrough JPEG filenames to `.jpg`, distinguish `INVALID_FILE_TYPE` and `AI_PROVIDER_ERROR` (with sanitized non-PII `detail` tag) in TH/EN UI alerts, and preserve 100% key parity in `messages/{th,en}.json` | Vitest (`image-compression.test.ts`, `quick-input-bar.test.tsx`, `reconcile-view.test.tsx`, `messages.test.ts`) + `qa-reviewer` |
| AC-4 | All mechanical gates (`typecheck`, `lint`, `test`, `build`, DB-free Playwright E2E) pass and GitHub CI passes green on PR | `tech-lead`, `qa-reviewer`, `security-auditor`, Main, GitHub CI |

---

## 5. Gate Plan & Sign-Off
1. Contract `P4_2_CONTRACT.md` approved & amended per `boss` fix instruction.
2. `dev-backend` & `dev-frontend` implement + test cleanly and deliver Handoff Certificates.
3. Main verifies mechanical gates (`typecheck`, `lint`, `test`, `build`, Playwright CI smoke).
4. `tech-lead` reviews diff → `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P4_2-review.md`).
5. `qa-reviewer` ∥ `security-auditor` pass with 0 `CRITICAL`/`HIGH`/`MEDIUM`.
6. `secretary` updates docs, Main pushes branch, updates PR #25, confirms green CI → **STOP** for `boss` review & merge.
