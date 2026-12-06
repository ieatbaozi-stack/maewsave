# QA Verification Report — `P4_1` (`feat/phase-4-1-optimize`)

- **Verdict:** `PASS`
- **Role:** `qa-reviewer`
- **Branch / Commit Audited:** `feat/phase-4-1-optimize` @ `fdf9959` (implementation commits `827f7cf` + `d854ba3`, Tech Lead review archived at `docs/reviews/P4_1-review.md`)
- **Contract:** `docs/contracts/P4_1_CONTRACT.md` (`AC-1` through `AC-4`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW / NOTES
1. **Tech Lead non-blocking notes (`docs/reviews/P4_1-review.md`):**
   - `PasskeyManagerCard` silent post-mutation refresh preserves an earlier `loadErrorKey` if initial mount failed before a subsequent add/delete, and rapid sequential add/delete actions do not serialize via a monotonic request-sequence ref (`src/components/settings/passkey-manager-card.tsx:275-293, 400-402, 427-431`).
   - `parseValidatedTransactionRefs` assumes callers validate UUIDs via `transactionPayloadSchema` (`src/services/transactions.ts:137-152`), and non-Passkey sign-in buttons in `SignInCardActions` retain their pre-existing pending states (`src/components/auth/sign-in-card-actions.tsx:496-503, 544-590`).
   - None of these affect contract acceptance criteria or security invariants.

---

## PASS

### 1. Contract Acceptance Criteria (`AC-1` – `AC-4`)

- **`AC-1` Batch Ownership Validation in `createTransaction` & `updateTransaction`:**
  - `src/services/transactions.ts:73-233, 522-615`:
    - `parseValidatedTransactionRefs` validates distinct `TRANSFER` source/destination wallet rules (`!input.toWalletId || input.toWalletId === input.walletId` -> `400 VALIDATION_ERROR`) upfront before issuing any DB call.
    - `validateTransactionWriteOwnership` composes `buildWalletOwnershipQuery`, optional `buildWalletOwnershipQuery` (`toWalletId`) or `buildCategoryOwnershipQuery` (`categoryId`), and `buildExistingTransactionOwnershipQuery` (when `transactionId` is present in `updateTransaction`) into a single Neon HTTP `db.batch([...])` round-trip prior to `INSERT` / `UPDATE`.
    - Preserves `userId` tenant scoping on every query, `404 NOT_FOUND` for missing/cross-tenant transactions/wallets/categories, `allowInactiveId` (`existing?.walletId`, `existing?.toWalletId`) so existing transactions on archived wallets remain editable while blocking new/switched archived wallets (`400 VALIDATION_ERROR`), category-type matching (`400 VALIDATION_ERROR`), and zero interactive `db.transaction()`.
    - Verified by `src/services/__tests__/finance-services.test.ts` (19 tests passed).

- **`AC-2` Single Neon HTTP Round-Trip for `/settings`:**
  - `src/services/push.ts:267-295`: Extracts non-awaited `buildPushSubscriptionCountQuery(db, userId)` and pure `buildPushStatusFromCount(subscriptionCount)` while keeping `getPushStatus(db, userId)` backward-compatible for push API routes and tests.
  - `src/services/settings.ts:12-37`: `getSettingsOverview` folds `buildPushSubscriptionCountQuery` alongside `buildSuperAdminLookupQuery`, `buildListWalletsQuery`, and `buildListCategoriesQuery` into a single `db.batch([...])` round-trip (`4` queries, `1` HTTP call) and returns `pushStatus` on `SettingsOverview`.
  - `src/app/(protected)/settings/page.tsx:12-35`: Consumes `overview.pushStatus` directly for `<PushNotificationsCard initialPushStatus={overview.pushStatus} />` and removes the redundant second `getPushStatus` DB call.
  - Verified by `src/services/__tests__/finance-services.test.ts` and `src/services/__tests__/push-service.test.ts` (6 tests passed).

- **`AC-3` Passkey UX Polish, Ergonomics, 4 UI States & TH/EN Parity:**
  - `src/components/settings/passkey-manager-card.tsx:113-149, 275-293, 323-336, 401, 430`:
    - `refreshPasskeysList` / `loadPasskeys` supports `{ silent?: boolean } = {}` and is invoked with `{ silent: true }` after `handleAddPasskey` and `handleDeletePasskey`, updating server-canonical passkey metadata without triggering the loading skeleton (`setIsLoading`) or overwriting the optimistic list on transient refresh failure.
    - `classifyPasskeyFailure(..., "register")` maps `SESSION_NOT_FRESH` or HTTP `403` to `passkeySessionNotFreshError` without affecting `list` or `delete` error classification.
    - All 4 UI states verified: Loading (`aria-busy="true"` skeleton), Empty (`MaewsaveMark` + localized guidance), Error (`role="alert"` + Retry button), and Optimistic Feedback (`role="status"`).
  - `src/components/auth/sign-in-card-actions.tsx:119-135, 320-350, 505-515`: `isPasskeySignInBlocked` / `isPasskeyDisabled` includes `isRequestingOtp || isVerifyingOtp` alongside `isCheckingInvite || isGooglePending || isPasskeyPending` on both `disabled={isPasskeyDisabled}` and `handlePasskeySignIn` guard.
  - `messages/en.json:392` & `messages/th.json:392`: Added `settings.passkeySessionNotFreshError` with 100% key parity (`src/i18n/__tests__/messages.test.ts`, 2 tests passed).
  - `docs/DESIGN.md` / iOS PWA Ergonomics: Solid opaque semantic tokens (`bg-surface`, `bg-elevated`, `border-border-subtle`, `bg-brand-accent`, `text-status-*`), zero `backdrop-blur`, zero raw Tailwind palette classes, `text-base` (`>= 16px`) on all inputs, `min-h-11` / `min-h-12` (`>= 44px`) on all tap targets, and `tabular-nums` on timestamps/OTP/invite inputs.
  - Verified by `src/components/settings/__tests__/passkey-manager-card.test.tsx` (11 tests passed) and `src/components/auth/__tests__/sign-in-card-actions.test.tsx` (6 tests passed).

- **`AC-4` Independent Mechanical Gates & Playwright Mobile E2E:**
  - `npm run typecheck` (`next typegen && tsc --noEmit`): **PASS** (`0` errors; zero `any`, `@ts-ignore`, `@ts-expect-error` in `main..HEAD` diff).
  - `npm run lint` (`eslint .`): **PASS** (`0` errors, `0` warnings).
  - `npm run db:check` (`drizzle-kit check`): **PASS** (`Everything's fine`).
  - `npm run test` (`vitest run`): **PASS** (`58` test files, `347` tests passed).
  - `npm run build` (`next build`): **PASS** (Next.js 16.4.6 Turbopack, `16/16` static pages, `28` routes).
  - `npm audit --audit-level=high`: **PASS** (`0` high/critical vulnerabilities; 1 low dev-only transitive `minimatch`).
  - `npm run test:e2e` (`playwright test`, iPhone 15 `390x844`): **PASS** (`11/11` passed in `13.7s` — `4` `@requires-db` finance/reconcile/passkey/upload-guard flows + `7` security/header/mobile-ergonomics flows).
  - Post-E2E PostgreSQL cleanup check: **PASS** (`0` remaining `e2e-*` rows across `user`, `session`, `passkey`, `wallets`, `categories`, and `transactions`).
  - Public Repo Hygiene: Zero secrets, zero PII, zero local paths, and zero unfixed vulnerability details in tracked files.
