# QA Verification Report — `P4_2` (`fix/iphone-slip-ai-parse`)

- **Verdict:** `PASS`
- **Role:** `qa-reviewer`
- **Branch / Commit Audited:** `fix/iphone-slip-ai-parse` @ `03cfa9e` (implementation commits `ec90ecd` + `692ac6f`, contract `3260708`, Tech Lead review archived at `docs/reviews/P4_2-review.md`)
- **Contract:** `docs/contracts/P4_2_CONTRACT.md` (`AC-1` through `AC-4`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW / NOTES
1. **Tech Lead non-blocking notes (`docs/reviews/P4_2-review.md`):**
   - `ReconcileView`'s `detectSingleUploadKind` (`src/components/reconcile/reconcile-view.tsx:76-112`) accepts `.jfif` via `image/jpeg` / `image/jpg` MIME (standard browser behavior), whereas a `.jfif` file with an empty `file.type === ""` would return `null` on the client picker even though `src/domain/file-validation.ts:114` accepts `.jfif`.
   - `QUICK_INPUT_SYSTEM_INSTRUCTION` (`src/services/ai-parser.ts:369`) instructs Gemini to convert both 4-digit and 2-digit Thai BE years into CE `YYYY-MM-DD`; if a 2-digit year string were ever returned verbatim, `normalizeStatementDate` safely returns `null` and falls back to `referenceDateIso` (`src/services/ai-parser.ts:495-501`).
   - Non-blocking; neither affects acceptance criteria, security invariants, or iPhone upload reliability.

---

## PASS

### 1. Contract Acceptance Criteria (`AC-1` – `AC-4`)

- **`AC-1` WebP, HEIC/HEIF & `.jfif` Magic Bytes Validation:**
  - `src/domain/file-validation.ts:3-23, 69-79, 94-138, 182-208, 253-305, 390-545`:
    - `DetectedMagicKind` and `AllowedUploadKind` extended with `"webp"` and `"heic"`; `isWebpMagic` validates `RIFF....WEBP` (`bytes.length >= 12`), and `isHeicMagic` validates ISO BMFF `ftyp` boxes (`boxSize >= 12`) against `HEIC_FTYP_BRANDS` (`heic`, `heix`, `hevc`, `hevx`, `mif1`, `msf1`, `heis`, `hevm`, `hevs`) across major and 4-byte-aligned compatible brands clamped to `Math.min(boxSize, bytes.length)`.
    - `ALLOWED_MIMES_BY_KIND` and `ALLOWED_EXTENSIONS_BY_KIND` accept `.webp`, `.heic`, `.heif`, `image/webp`, `image/heic`, `image/heif`, `image/heic-sequence`, `image/heif-sequence`, and `.jfif` under `"jpeg"`.
    - Active-markup and dangerous-binary rejection (`.svg`, `.html`, `.xml`, `.js`, `.exe`, `.zip`, `.gif`) and strict extension/MIME vs Magic Bytes consistency remain enforced; `resolveNormalizedImageMime` normalizes outputs to `"image/jpeg" | "image/png" | "image/webp" | "image/heic" | "image/heif"`.
    - Verified by `src/domain/__tests__/file-validation.test.ts` (`7` test cases passed).

- **`AC-2` Gemini Quick-Parse Speed, Slip Extraction & Safe Error Mapping:**
  - `src/app/api/ai/parse/route.ts:21, 163-200` & `src/app/api/reconcile/parse/route.ts:20`: Both routes export `export const maxDuration = 60;`, process uploads strictly in RAM (`Uint8Array`), and validate `["jpeg", "png", "webp", "heic"]` (alongside `"csv"` and `"pdf"` in `src/services/reconciliation.ts:201-279`).
  - `src/services/ai-parser.ts:25-26, 256-260, 267-325, 363-372`:
    - `callGeminiStructuredJson` calls `gemini-2.5-flash:generateContent` with `thinkingConfig: { thinkingBudget: 0 }` inside `generationConfig`.
    - `QUICK_INPUT_SYSTEM_INSTRUCTION` preserves `<UNTRUSTED_DATA>` prompt-injection delimiters while adding Thai e-slip recipient/memo extraction, `EXPENSE` / `TRANSFER` / `INCOME` classification, and 2-digit/4-digit BE-to-CE date rules.
    - Upstream failures log only sanitized `errorName` (`[A-Za-z0-9_]{1,64}`) or `{ status, code }` (`[A-Z0-9_]{1,64}`) — zero PII, API keys, slip bytes, or user text.
    - Upstream `429` maps to `FinanceServiceError("RATE_LIMITED", ..., 429, { retryAfterSec })` (`1..3600`, fallback `60`) via `src/services/wallets.ts:11-45`, returned by `mapFinanceErrorToResponse` (`src/lib/api-helpers.ts:120-144`) with `NO_STORE_HEADERS`, `X-Retry-After`, and `Retry-After` headers.
    - Verified by `src/services/__tests__/ai-parser.test.ts` (`7` tests), `src/services/__tests__/reconciliation-service.test.ts` (`5` tests), `src/app/api/ai/parse/__tests__/route.test.ts` (`5` tests), and `src/app/api/reconcile/__tests__/route.test.ts` (`3` tests).

- **`AC-3` Frontend iPhone Compression, Picker & Actionable Error UX + i18n Parity:**
  - `src/components/ledger/image-compression.ts:65-80, 136-258`:
    - `compressImageFileForUpload` accepts `application/octet-stream` with image extensions (`.jpg`, `.jpeg`, `.jfif`, `.png`, `.webp`, `.heic`, `.heif`), falls back safely on browsers that cannot decode HEIC, and normalizes passthrough `image/jpeg` filenames whose extension is not `.jpg`/`.jpeg` via `toJpegFileName`.
    - Verified by `src/components/ledger/__tests__/image-compression.test.ts` (`9` tests passed).
  - `src/components/ledger/quick-input-bar.tsx:18-56, 171-278`:
    - `QUICK_INPUT_IMAGE_ACCEPT` set to `"image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"`.
    - `mapQuickParseErrorCode` separates `INVALID_FILE_TYPE` / `EMPTY_FILE` → `quickInputUnsupportedFile` and `AI_PROVIDER_ERROR` / `502` → `quickInputAiProviderError`, preserving `503 AI_NOT_CONFIGURED`, `429 RATE_LIMITED`, `422 AI_PARSE_FAILED`, and `413 PAYLOAD_TOO_LARGE`.
    - Verified by `src/components/ledger/__tests__/quick-input-bar.test.tsx` (`3` tests passed).
  - `src/components/reconcile/reconcile-view.tsx:76-112, 848-857`:
    - `detectSingleUploadKind` and `<input id="reconcile-file-input" accept="...">` support `.webp`, `.heic`, `.heif` and `image/webp`, `image/heic`, `image/heif`, `image/heic-sequence`, `image/heif-sequence`.
    - Verified by `src/components/reconcile/__tests__/reconcile-view.test.tsx` (`9` tests passed).
  - `messages/en.json:138-139, 152, 164-165` & `messages/th.json:138-139, 152, 164-165`:
    - 100% key parity verified across all namespaces (`src/i18n/__tests__/messages.test.ts`, `2` tests passed); zero hardcoded UI strings in modified components.

- **`docs/DESIGN.md` & iOS Standalone PWA Ergonomics:**
  - Modified components (`quick-input-bar.tsx`, `reconcile-view.tsx`) use semantic CSS tokens only (`bg-surface`, `bg-elevated`, `border-border-subtle`, `bg-brand-accent`, `text-brand-accent`, `text-brand-accent-fg`, `border-status-expense`, `text-status-expense`), solid opaque surfaces (zero `backdrop-blur`, zero raw Tailwind palette classes), `text-base` (`>= 16px`) on all `<input>` and `<select>` controls (`#quick-input-text`, `#reconcile-wallet`, `#reconcile-pdf-password`), `>= 44px` tap targets (`min-h-11`, `h-11 w-11`, `min-h-12`), and Loading / Error / Manual-fallback states.

- **`AC-4` Independent Mechanical Gates & DB-Free Playwright Mobile E2E:**
  - `npm run test` (`vitest run`): **PASS** (`59` test files, `358` tests passed).
  - `npm run typecheck` (`next typegen && tsc --noEmit`): **PASS** (`0` errors; zero `any`, `@ts-ignore`, `@ts-expect-error` in `main...HEAD` diff).
  - `npm run lint` (`eslint .`): **PASS** (`0` errors, `0` warnings).
  - `npm run build` (`next build`): **PASS** (Next.js 16.4.6 Turbopack, `16/16` static pages, `28` routes).
  - `npx playwright test --grep-invert "@requires-db"` (`iphone-15-chromium`): **PASS** (`7/7` tests passed in `6.1s` — `security-guards.spec.ts` `5/5`, `signin-passkey-mobile.spec.ts` `2/2`).
  - Public Repo Hygiene: Zero PII, zero secrets, zero local machine paths, and zero unfixed vulnerability details in tracked files.
