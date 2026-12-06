# Contract: `P4_1` — Neon DB Batch Latency & Passkey UX Optimization Polish

- **Status:** `APPROVED` *(explicitly authorized by `boss` on 2026-12-07)*
- **Roadmap Alignment:** Post-Phase 4 Performance & UX Polish (`docs/ROADMAP.md` Phases 1.7 / 4 follow-up)
- **Branch:** `feat/phase-4-1-optimize` (branched from `main` @ `727a26c`)
- **Owner (Orchestrator):** Main
- **Assigned Roles:**
  - [ ] `architect` *(no schema/structural architecture change; extends existing `db.batch([...])` pattern)*
  - [x] `dev-backend`
  - [x] `dev-frontend`
  - [ ] `ops-release` *(no dependency or CI workflow changes)*
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor` *(verifies ownership checks & batch guards preserve Zero-Trust isolation)*
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Cut serverless Neon HTTP round-trips on Quick Input / transaction writes and `/settings` SSR loads while eliminating the post-mutation Passkey skeleton flash and adding explicit localized feedback for `403 SESSION_NOT_FRESH`.

### In Scope
1. **Batch Ownership Validation in `createTransaction` & `updateTransaction` (`dev-backend` — `src/services/transactions.ts`):**
   - Validate distinct `TRANSFER` wallet rules before issuing DB calls.
   - Combine ownership checks (`walletId`, optional `toWalletId`, optional `categoryId`, and `existing` row in `updateTransaction`) into a single Neon HTTP `db.batch([...])` round-trip prior to `INSERT` / `UPDATE`.
   - Preserve 100% identical authorization, active-wallet (`allowInactiveId`), category-type matching, and error codes (`404 NOT_FOUND`, `400 VALIDATION_ERROR`).
   - Update/expand Vitest unit tests (`src/services/__tests__/finance-services.test.ts`).
2. **Single Neon HTTP Round-Trip for `/settings` (`dev-backend` + `dev-frontend` — `src/services/push.ts`, `src/services/settings.ts`, `src/app/(protected)/settings/page.tsx`):**
   - Extract `buildPushSubscriptionCountQuery(db, userId)` and `buildPushStatusFromCount(subscriptionCount)` in `src/services/push.ts`.
   - Fold `buildPushSubscriptionCountQuery` into `getSettingsOverview`'s `db.batch([...])` in `src/services/settings.ts` and include `pushStatus` on `SettingsOverview`.
   - Update `src/app/(protected)/settings/page.tsx` to read `overview.pushStatus` instead of firing a second Neon HTTP round-trip, keeping `getPushStatus` working cleanly for push routes and tests.
   - Add unit test coverage in `src/services/__tests__/finance-services.test.ts` / `push-service.test.ts`.
3. **Passkey UX Polish (`dev-frontend` — `src/components/settings/passkey-manager-card.tsx`, `src/components/auth/sign-in-card-actions.tsx`, `messages/{th,en}.json`):**
   - Add `{ silent?: boolean }` option to `loadPasskeys` in `PasskeyManagerCard` so post-add / post-delete background refresh updates server metadata without flashing the loading skeleton or overwriting the updated list on transient refresh failure.
   - Map `403` / `SESSION_NOT_FRESH` in `classifyPasskeyFailure(..., "register")` to a dedicated localized key `passkeySessionNotFreshError` instructing the user cleanly in TH/EN to sign out and sign back in before registering a Passkey.
   - Include `isRequestingOtp || isVerifyingOtp` in `SignInCardActions` Passkey CTA concurrency guard / disabled state.
   - Maintain 100% key parity in `messages/th.json` and `messages/en.json` and add unit tests in `passkey-manager-card.test.tsx` & `sign-in-card-actions.test.tsx`.

### Out of Scope (Explicit Non-Goals)
- Adding new npm dependencies or Drizzle schema migrations.
- Changing any API response schema or authentication security invariants.
- Speculative DB index changes or `env.ts` / `pentest-probe.ts` lower-priority items outside the approved 3 items.

---

## 2. Dependency Approval Check
- **New npm packages required?** `No`

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `dev-backend` | `src/services/transactions.ts`, `src/services/push.ts`, `src/services/settings.ts`, `src/services/__tests__/finance-services.test.ts`, `src/services/__tests__/push-service.test.ts` | Single `db.batch([...])` validation reads for `createTransaction` & `updateTransaction`; fold push count query into `getSettingsOverview` `db.batch([...])` + unit tests |
| `dev-frontend` | `src/app/(protected)/settings/page.tsx`, `src/components/settings/passkey-manager-card.tsx`, `src/components/auth/sign-in-card-actions.tsx`, `messages/{th,en}.json`, UI tests | Consume `overview.pushStatus` in `SettingsPage`, `silent` passkey refresh, `SESSION_NOT_FRESH` localized error, OTP concurrency guard on Passkey CTA, 100% i18n parity + tests |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/reports/2026-12-07.md` | Sync `P4_1` optimization polish round |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `createTransaction` and `updateTransaction` validate referenced wallet(s), category, and existing row via 1 `db.batch([...])` round-trip while enforcing identical tenant isolation, `allowInactiveId`, category-type, and error status invariants | Vitest (`finance-services.test.ts`) + `security-auditor` |
| AC-2 | `/settings` fetches `isSuperAdmin`, `wallets`, `categories`, and `pushStatus` in a single `getSettingsOverview` `db.batch([...])` round-trip without duplicating DB calls | Vitest (`finance-services.test.ts`, `push-service.test.ts`) + `tech-lead` |
| AC-3 | `PasskeyManagerCard` avoids skeleton flash after add/delete via silent refresh, maps `403 SESSION_NOT_FRESH` to localized TH/EN guidance, `SignInCardActions` guards Passkey CTA during active OTP flow, and `messages/{th,en}.json` has 100% key parity | Vitest (`passkey-manager-card.test.tsx`, `sign-in-card-actions.test.tsx`, `messages.test.ts`) + `qa-reviewer` |
| AC-4 | All mechanical gates (`typecheck`, `lint`, `test`, `db:check`, `build`, `npm audit --audit-level=high`, DB-free Playwright E2E) pass and GitHub CI passes green on PR | `tech-lead`, `qa-reviewer`, `security-auditor`, Main, GitHub CI |

---

## 5. Gate Plan & Sign-Off
1. Contract `P4_1_CONTRACT.md` approved per `boss` optimization request.
2. `dev-backend` & `dev-frontend` implement + test cleanly and return Handoff Certificates.
3. Main verifies mechanical gates (`typecheck`, `lint`, `test`, `db:check`, `build`, Playwright CI smoke).
4. `tech-lead` reviews diff → `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P4_1-review.md`).
5. `qa-reviewer` ∥ `security-auditor` pass with 0 `CRITICAL`/`HIGH`/`MEDIUM`.
6. `secretary` updates docs, Main opens PR and waits for green CI → **STOP** for `boss` review & merge.
