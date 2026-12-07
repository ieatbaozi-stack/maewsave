# Tech Lead Review Report — `P4_2`

- **Verdict:** `APPROVE WITH NOTES`
- **Contract Reviewed:** `docs/contracts/P4_2_CONTRACT.md`
- **Branch / Commit Reviewed:** `fix/iphone-slip-ai-parse` @ `692ac6f` (diff `main...HEAD`, commits `3260708`, `ec90ecd`, `692ac6f`)
- **Independent Verification Gate Results:**
  - `npm run typecheck` (`next typegen && tsc --noEmit`): **PASS** (0 errors)
  - `npm run lint` (`eslint .`): **PASS** (0 errors, 0 warnings)
  - `npm run test` (`vitest run`): **PASS** (59 test files, 358 tests passed)
  - `npm run build` (`next build`): **PASS** (clean Next.js 16.4.6 production build)
  - `package.json` / `package-lock.json` / `next.config.ts` / `vercel.json`: **UNCHANGED** (zero new npm packages)

---

## `CRITICAL`
None.

## `HIGH`
None.

## `MEDIUM`
None.

---

## `LOW / NOTES` (Non-Blocking)

1. **Contract Section 3 File-List Traceability (`src/services/wallets.ts`, `src/lib/api-helpers.ts`, `src/services/__tests__/reconciliation-service.test.ts`)**
   - **Observation:** To fulfill AC-2's upstream `429` → `RATE_LIMITED` mapping with `retryAfterSec` and `X-Retry-After` / `Retry-After` headers uniformly via `mapFinanceErrorToResponse`, `dev-backend` extended `FinanceErrorCode` / `FinanceServiceError` in `src/services/wallets.ts`, updated `mapFinanceErrorToResponse` in `src/lib/api-helpers.ts`, and added a WebP/HEIF integration test in `src/services/__tests__/reconciliation-service.test.ts`.
   - **Risk Assessment:** Zero functional regression risk — `FinanceServiceError` options are optional and `mapFinanceErrorToResponse` preserves exact existing response bodies/headers for all other error codes; all edits stay inside `dev-backend`'s file ownership (`TEAM.md` §1) and directly satisfy AC-2.

2. **Extension-Only `.jfif` Detection in `ReconcileView` (`src/components/reconcile/reconcile-view.tsx`)**
   - **Observation:** `detectSingleUploadKind` accepts `.jfif` when the browser reports `image/jpeg` or `image/jpg` (normal browser behavior), whereas a `.jfif` file with an empty `file.type === ""` would return `null` on `/reconcile` even though backend `src/domain/file-validation.ts` accepts `.jfif` under `"jpeg"`.
   - **Risk Assessment:** Low practical impact; `QuickInputBar` does not reject by extension in JS and browsers standardly set `image/jpeg` for `.jfif`. Optional future polish: add `lowerName.endsWith(".jfif")` to `detectSingleUploadKind`.

3. **2-Digit Thai BE Year Date Fallback (`src/services/ai-parser.ts`)**
   - **Observation:** `QUICK_INPUT_SYSTEM_INSTRUCTION` explicitly instructs Gemini to convert both 4-digit BE years and 2-digit Thai BE years (e.g., `7 ธ.ค. 69` → `2026-12-07`) into CE `YYYY-MM-DD`, while `normalizeStatementDate` (`src/domain/statement-parser.ts`) normalizes 4-digit CE/BE dates (`>= 2500` → `- 543`). If Gemini ever returned a 2-digit year string verbatim, `normalizeStatementDate` safely returns `null` and falls back to `referenceDateIso` (never corrupting the date to `0069`).

---

## `PASS` (Verified Checklist Items)

1. **Contract Scope & Dependency Discipline (`AC-1`–`AC-4`):**
   - All requirements in `docs/contracts/P4_2_CONTRACT.md` are cleanly implemented across `file-validation`, `ai-parser`, `reconciliation`, `/api/ai/parse`, `/api/reconcile/parse`, `image-compression`, `QuickInputBar`, `ReconcileView`, and `messages/{th,en}.json`.
   - Zero new npm packages, zero DB schema/migration changes, and `enforceSameOrigin` / auth / rate-limit invariants preserved.

2. **Clean Layer Separation (`docs/ARCHITECTURE.md` §2):**
   - `src/domain/file-validation.ts` remains 100% pure TypeScript with zero imports and zero side effects.
   - `src/services/` orchestrates DB/Gemini calls and error mapping; `src/app/api/` handles auth, CSRF, rate-limit, payload cap, and Magic Bytes validation in RAM; `src/components/` remains purely presentational with client compression and localized error UX.

3. **Domain File Validation & Magic Bytes Security (`src/domain/file-validation.ts`):**
   - `isWebpMagic` validates `bytes.length >= 12` and `RIFF....WEBP`, rejecting non-WebP RIFF containers and truncated signatures.
   - `isHeicMagic` parses `boxSize` via unsigned `readUint32Be` (`>>> 0`), requires `boxSize >= 12` and `ftyp` at bytes 4–7, and checks `HEIC_FTYP_BRANDS` (`heic`, `heix`, `hevc`, `hevx`, `mif1`, `msf1`, `heis`, `hevm`, `hevs`) at major brand and 4-byte-aligned compatible brands clamped to `Math.min(boxSize, bytes.length)`.
   - `validateUploadFile` preserves strict extension/MIME/Magic-Bytes consistency, accepts `.jfif` under `"jpeg"`, normalizes `image/heif`/`image/heif-sequence`/`.heif` vs `image/heic`/`image/heic-sequence`/`.heic`, keeps active-markup and dangerous-binary rejection intact, and blocks WebP/HEIC masquerading as CSV.

4. **AI Parser, Reconciliation & API Routes:**
   - `export const maxDuration = 60;` added to both `src/app/api/ai/parse/route.ts` and `src/app/api/reconcile/parse/route.ts`.
   - `callGeminiStructuredJson` includes `thinkingConfig: { thinkingBudget: 0 }` inside `generationConfig`.
   - `QUICK_INPUT_SYSTEM_INSTRUCTION` retains `<UNTRUSTED_DATA>` prompt-injection defense and adds Thai e-slip extraction rules without PII or real bank brand names.
   - Upstream error diagnostics log strictly sanitized `errorName` or `{ status, code }` matching `/^[A-Z0-9_]{1,64}$/`; upstream `429` maps to `FinanceServiceError("RATE_LIMITED", ..., 429, { retryAfterSec })` with bounded `retryAfterSec` (`1..3600`, fallback `60`), returned with `NO_STORE_HEADERS`, `X-Retry-After`, and `Retry-After` headers.

5. **Frontend Compression, Picker, Error UX & i18n:**
   - `compressImageFileForUpload` accepts `application/octet-stream` with image extensions, falls back safely on browsers without HEIC `<img>` decode, and normalizes passthrough `image/jpeg` filenames whose extension is not `.jpg`/`.jpeg` via `toJpegFileName`.
   - `QuickInputBar` updates `QUICK_INPUT_IMAGE_ACCEPT` and maps `INVALID_FILE_TYPE`/`EMPTY_FILE` → `quickInputUnsupportedFile` and `AI_PROVIDER_ERROR`/502 → `quickInputAiProviderError`.
   - `ReconcileView` accepts `.webp`, `.heic`, `.heif`, and sequence MIMEs.
   - `messages/en.json` and `messages/th.json` maintain 100% key parity, semantic CSS tokens, `text-base` inputs, and `>= 44px` tap targets.

6. **Type Safety, Attribution & Public Repo Hygiene:**
   - Zero `any`, `@ts-ignore`, `@ts-expect-error`, PII, secrets, local machine paths, or real bank brand names found in `git diff main...HEAD`.
   - Conventional Commits with role attribution and `@users.noreply.github.com`.
