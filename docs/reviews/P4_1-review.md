# Tech Lead Review Report — `P4_1` (`feat/phase-4-1-optimize`)

- **Verdict:** `APPROVE WITH NOTES`
- **Contract Reviewed:** `docs/contracts/P4_1_CONTRACT.md`
- **Branch / Commit Reviewed:** `feat/phase-4-1-optimize` @ `d854ba3` (diff `727a26c..d854ba3`: `f7af7ad`, `827f7cf`, `d854ba3`)

---

## CRITICAL
- None.

## HIGH
- None.

## MEDIUM
- None.

---

## LOW / NOTES (Non-Blocking)

1. **Silent post-mutation refresh preserves a stale initial `loadErrorKey` (`src/components/settings/passkey-manager-card.tsx:285-289, 538-558`):**
   - If the initial mount `listUserPasskeys()` fails (`loadErrorKey = "passkeyLoadError"`), adding a passkey later silently refreshes `passkeys` without clearing `loadErrorKey`. Optional follow-up: clear `loadErrorKey` inside `if (result.ok)` in `refreshPasskeysList`.
2. **Rapid add/delete interleaving window in `PasskeyManagerCard` (`src/components/settings/passkey-manager-card.tsx:400-402, 427-431`):**
   - `isAdding`/`deletingId` reset before `await loadPasskeys({ silent: true })`. Optional follow-up: monotonic request-sequence ref guard inside `loadPasskeys`.
3. **Minor defensive edge cases in `src/services/transactions.ts` (`:151, :219-222`):**
   - `parseValidatedTransactionRefs` relies on Zod `transactionPayloadSchema` (`uuid().nullable()`) rejecting `""`; internal TS callers passing empty string could send `""` to `UUID`.
4. **Reciprocal OTP-pending guards on non-Passkey sign-in buttons (`src/components/auth/sign-in-card-actions.tsx:496-503, 544-590`):**
   - Passkey CTA disables on `isRequestingOtp || isVerifyingOtp` per `AC-3`; existing Google/OTP buttons were kept untouched per scope.

---

## PASS — Verified Checklist & Evidence

1. **Contract & Scope Fidelity (`docs/contracts/P4_1_CONTRACT.md`):**
   - All 13 changed files fall strictly within assigned `dev-backend` / `dev-frontend` ownership and Contract scope. Zero new npm dependencies, zero schema edits, clean role commits (`827f7cf` `dev-backend`, `d854ba3` `dev-frontend`).
2. **`src/services/transactions.ts` (`AC-1`):**
   - Extracted shared query builders and assertions (`buildWalletOwnershipQuery`, `buildCategoryOwnershipQuery`, `buildExistingTransactionOwnershipQuery`, `assertOwnedWalletRow`, `assertOwnedCategoryRowForType`, `parseValidatedTransactionRefs`, `validateTransactionWriteOwnership`).
   - Validates `TRANSFER` distinctness upfront before DB calls, performs 1 single `db.batch([...])` ownership read for `createTransaction` and `updateTransaction`, preserves `allowInactiveId`, category-type enforcement, `404`/`400`/`23503` error semantics, and zero interactive `db.transaction()`.
3. **`src/services/push.ts`, `src/services/settings.ts`, `src/app/(protected)/settings/page.tsx` (`AC-2`):**
   - `buildPushSubscriptionCountQuery` + `buildPushStatusFromCount` folded into `getSettingsOverview`'s 1 `db.batch([...])` call (`pushStatus` included), and `SettingsPage` removes the redundant second DB call.
4. **`PasskeyManagerCard`, `SignInCardActions`, TH/EN i18n, & Strict TS (`AC-3`):**
   - `refreshPasskeysList(..., { silent })` eliminates post-add/delete skeleton flashes, preserves optimistic list on silent refresh failure, maps `403` / `SESSION_NOT_FRESH` registration failure to `passkeySessionNotFreshError` in `messages/{en,th}.json`, and guards Passkey sign-in CTA with `isRequestingOtp || isVerifyingOtp`.
5. **Independent Verification Gates (`AC-4`):**
   - `npm run typecheck`, `npm run lint`, `npm run db:check`, `npm run build` (`16/16` static pages, `28` routes), `npm audit --audit-level=high`, `npm run test` (`58` test files, `347` tests passed), `npx playwright test --grep-invert "@requires-db"` (`7` passed).
