# Tech Lead Review Report — `P2` (`feat/phase-2-recurring`)

- **Verdict:** `APPROVE WITH NOTES`
- **Contract Reviewed:** `docs/contracts/P2_CONTRACT.md`
- **Commit Reviewed:** `7a63f59` (`feat/phase-2-recurring`, diff verified across `main..HEAD` and `007fcbd..7a63f59`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW / NOTES (Non-Blocking)

1. **`messages/en.json:202-203` & `messages/th.json:202-203` (`dev-frontend`, non-blocking):** `bills.billingScheduleMonthly` and `bills.billingScheduleYearly` maintain 100% TH/EN key parity and pass `messages.test.ts`, though `BillsView` currently displays `frequencyMonthly` / `frequencyYearly` + `nextDueLabel` instead of the day-of-month template. Optional polish: render the schedule hint on rule cards or prune unused keys in a follow-up cleanup.

---

## PASS (Verified Checklist & Evidence)

1. **Resolution of All Prior Review Findings (`007fcbd..7a63f59`):**
   - **Cron & Service Worker Proxy Pass-Through (`src/proxy.ts:8,43,133`, `src/__tests__/proxy.test.ts:51,53`):** Added `pathname === "/api/cron/recurring"` to `isPublicPath()` and `"/sw.js"` to both `PUBLIC_EXACT_ASSETS` and `config.matcher` negative lookahead. Verified unauthenticated `GET /api/cron/recurring` and `GET /sw.js` pass through `proxy()` with `200` + security headers while prefix-spoofed paths remain fail-closed (`401`/`307`).
   - **Stale `[Mark as Paid]` Optimistic Concurrency (`src/lib/validation/finance.ts:242-253`, `src/services/recurring.ts:694-723`):** Added optional `expectedNextRunDate: isoDateSchema.optional()` to `markRecurringPaidSchema`. `markRecurringBillPaid` rejects stale `expectedNextRunDate` with `409 CONFLICT` before executing the CTE and passes `expectedNextRunDate` into `executeRecurringClaimCte`, preventing staggered retries or stale tabs from double-paying future cycles while keeping empty-body 1-tap calls supported. Verified in `finance.test.ts`, `recurring-service.test.ts:412-428`, and `api/recurring/__tests__/route.test.ts:209-249`.
   - **Archived Wallet Rule Pause/Edit (`src/services/recurring.ts:356-363`, `src/services/__tests__/recurring-service.test.ts:270-319`):** `updateRecurringRule` restricts `requireActive` to `switchingWallet || activatingPausedRule`, allowing users to pause (`isActive: false`) or update existing rules on an archived wallet while rejecting wallet switches to or activations on archived wallets (`400`).
   - **Cron Hardening (`src/services/recurring.ts:495-500,513,555,803-804,836`, `src/app/api/cron/recurring/route.ts:35-46`):** `executeRecurringClaimCte` accepts `expectedActionType: "AUTO_CHARGE"` and uses `c.amount_satang` in Cron mode; `candidateManualRules` adds `gte(recurringRules.nextRunDate, todayIso)` to avoid overdue-rule starvation; and `GET /api/cron/recurring` wraps Cron execution in `try/catch` returning `500 INTERNAL_ERROR` with `NO_STORE_HEADERS` (`src/app/api/cron/recurring/__tests__/route.test.ts:80-92`).

2. **Contract Scope, Ops/Infra & Schema (`docs/contracts/P2_CONTRACT.md`, `package.json`, `vercel.json`, `next.config.ts`, `src/db/finance-schema.ts`, `drizzle/0003_recurring_last_reminded_date.sql`):**
   - `web-push@^4.0.0` + `@types/web-push@^3.6.4` installed per explicit `boss` approval.
   - `vercel.json:8-11` schedules `/api/cron/recurring` at `0 0 * * *` UTC (`07:00 ICT`); `next.config.ts:22-34` sets `/sw.js` `Cache-Control: no-cache, no-store, must-revalidate` and `Content-Type: application/javascript; charset=utf-8`; `src/lib/security-headers.ts:34` enforces `worker-src 'self'`.
   - Additive `last_reminded_date DATE` migration passes `drizzle-kit check`.

3. **Architecture, Neon HTTP Compatibility, Precision & Security:**
   - Zero `db.transaction()` calls; `getBillsOverview` (`src/services/recurring.ts:238-242`) and `getLedgerOverview` (`src/services/transactions.ts:182-232`) use single-round-trip `db.batch([...])`; `[Mark as Paid]` and Cron `AUTO_CHARGE` use single-statement atomic PostgreSQL CTEs (`src/services/recurring.ts:502-613`).
   - `src/domain/recurring.ts` is 100% pure TypeScript with 14 edge-case unit tests (`src/domain/__tests__/recurring.test.ts`) covering day-31 recovery and Feb 28/29 leap years.
   - Non-retroactive price updates (`PATCH /api/recurring/[id]`) never mutate historical `transactions`.
   - `BIGINT` / integer satang precision, strict TypeScript (`zero any`, `@ts-ignore`, `@ts-expect-error`), live auth (`disableCookieCache: true`), `Origin` CSRF checks, PostgreSQL `rate_limits`, strict `userId` scoping, SSRF-safe push endpoint validation (`isSafePushEndpointUrl`), `404`/`410` stale subscription cleanup, and constant-time `CRON_SECRET` auth verified.

4. **Frontend, `P1_8` Input Stability, iOS PWA & Bilingual i18n:**
   - `BillsView`, `RecurringRuleSheet` (inside `BottomSheet`), `MiniSummaryWidget`, `PushNotificationsCard` (`useSyncExternalStore` SSR-safe + iOS standalone guidance), and `public/sw.js` (`sanitizeRelativeUrl`) satisfy `docs/DESIGN.md` semantic tokens, `tabular-nums`, `>= 16px` inputs (`type="text"` + `inputMode`), `>= 44px` tap targets, all 4 UI states, and 100% `messages/{th,en}.json` key parity.

5. **Independent Mechanical Verification Gates (Executed on `7a63f59`):**
   - `npm run typecheck`: **PASS** (`next typegen && tsc --noEmit`, 0 errors)
   - `npm run lint`: **PASS** (`eslint .`, 0 errors, 0 warnings)
   - `npm run test`: **PASS** (`44` files, `254` tests passed)
   - `npx drizzle-kit check`: **PASS** (`Everything's fine`)
   - `npm run build`: **PASS** (`next build`, all 24 routes compiled)
