# QA Verification Report — `P2` (`feat/phase-2-recurring`)

- **Verdict:** `PASS`
- **Role:** `qa-reviewer`
- **Branch / Commit Audited:** `feat/phase-2-recurring` @ `7a63f59` *(Tech Lead review archived at `docs/reviews/P2-review.md`)*
- **Contract:** `docs/contracts/P2_CONTRACT.md` (`AC-1` through `AC-6`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## PASS

### 1. Contract Acceptance Criteria (`AC-1` – `AC-6`)
- **`AC-1` Pure Recurring Domain (`src/domain/recurring.ts`, `src/domain/__tests__/recurring.test.ts`):** Verified pure TypeScript scheduling and reminder logic with zero side effects: `computeInitialNextRunDate` and `advanceRecurringRunDate` handle `MONTHLY`/`YEARLY`, Feb 28/29 leap years, and day-31 recovery after short months (`src/domain/recurring.ts:105-189`); `classifyManualBillStatus`, `shouldSendManualReminder` (`[3, 1, 0]` lead days + same-day dedup), and `summarizeUpcomingManualBills` verified across 14 unit tests (`src/domain/__tests__/recurring.test.ts:11-384`).
- **`AC-2` Recurring CRUD & Non-Retroactive Edits (`src/app/api/recurring/**`, `src/services/recurring.ts`, `src/lib/validation/finance.ts`):** Verified live `authenticateApiRequest`, `enforceSameOrigin`, DB rate limiting (`FINANCE_OVERVIEW_USER_1M`, `FINANCE_MUTATION_USER_1M`), `userId` scoping, integer-satang `amountSatang` Zod validation (`1..MAX_SAFE_SATANG`), and non-retroactive `PATCH /api/recurring/[id]` updates that never mutate historical `transactions` (`src/services/recurring.ts:336-457`).
- **`AC-3` Atomic `[Mark as Paid]` & Daily Cron (`src/services/recurring.ts:481-901`, `src/app/api/recurring/[id]/mark-paid/route.ts`, `src/app/api/cron/recurring/route.ts`, `src/proxy.ts`):** Verified single-statement PostgreSQL CTEs (`WITH claimed AS (UPDATE recurring_rules ... RETURNING ...) INSERT INTO transactions ...`) compatible with `drizzle-orm/neon-http` (zero `db.transaction()`), `409 Conflict` handling for stale `expectedNextRunDate` or concurrent claims, `AUTO_CHARGE` catch-up on active wallets, atomic `last_reminded_date` claim before Web Push delivery, and constant-time `Bearer ${CRON_SECRET}` verification (`401` + `Cache-Control: no-store, private`) with `proxy.ts:43` pass-through.
- **`AC-4` Web Push Subscriptions & Test Delivery (`src/services/push.ts`, `src/app/api/push/**`, `src/lib/validation/finance.ts:255-385`):** Verified `POST`/`DELETE` `/api/push/subscribe` and `POST /api/push/test` enforce live auth, Same-Origin CSRF, DB rate limits (`PUSH_SUBSCRIPTION_USER_1M`, `PUSH_TEST_USER_1H`), HTTPS non-private-IP SSRF endpoint checks (`isSafePushEndpointUrl`), `userId` scoping, `404`/`410` expired subscription cleanup, and graceful unconfigured-VAPID handling without exposing `VAPID_PRIVATE_KEY`.
- **`AC-5` UI, `docs/DESIGN.md`, `P1_8` Input Stability, Service Worker & Bilingual i18n:**
  - `BillsView` (`src/components/bills/bills-view.tsx`) and `RecurringRuleSheet` (`src/components/bills/recurring-rule-sheet.tsx`) use semantic CSS tokens only (zero raw Tailwind palette colors, zero `backdrop-blur`), solid opaque `bg-surface`/`bg-elevated` surfaces, 4px/8px grid, `tabular-nums` on amounts/dates/badges, `>= 44px` (`min-h-11`/`h-11`) tap targets, `BottomSheet` portal with `P1_8` numeric input rules (`#recurring-amount` `type="text"` + `inputMode="decimal"` + `text-[24px]`, `#recurring-billing-day` `type="text"` + `inputMode="numeric"` + `pattern="[0-9]*"` + `maxLength={2}` + `text-base`), and all 4 UI states (`FatCatLoader` loading, `MaewsaveMark` empty states, inline/card error + `Retry`, and immediate state + toast feedback).
  - `MiniSummaryWidget` (`src/components/ledger/mini-summary-widget.tsx:326-401`) renders overdue/due-today/upcoming manual bills with `tabular-nums` and `min-h-11` link to `/bills`, using hydration-safe `usePrefersReducedMotion()`.
  - `PushNotificationsCard` (`src/components/settings/push-notifications-card.tsx`) uses `useSyncExternalStore` SSR-safe hydration, iOS Add-to-Home-Screen guidance (`ios-browser-install-required`), enable/disable controls, and `[Send test notification]`.
  - `public/sw.js` (`sanitizeRelativeUrl`), `next.config.ts:22-34` (`/sw.js` `no-cache, no-store, must-revalidate` + `application/javascript`), `vercel.json:8-11` (`/api/cron/recurring` at `0 0 * * *` UTC), and `src/lib/security-headers.ts:34` (`worker-src 'self'`) verified.
  - `messages/th.json` and `messages/en.json` maintain 100% key parity (328 lines each) with zero hardcoded UI strings.
- **`AC-6` Independent Mechanical Gates & Public Repo Hygiene:**
  - `npm run typecheck`: **PASS** (`next typegen && tsc --noEmit`, 0 errors)
  - `npm run lint`: **PASS** (`eslint .`, 0 errors, 0 warnings)
  - `npm run test`: **PASS** (`44` files, `254` tests passed)
  - `npx drizzle-kit check`: **PASS** (`Everything's fine`)
  - `npm run build`: **PASS** (`next build`, all 24 routes compiled)
  - `npm audit --audit-level=high`: **PASS** (`0` high/critical vulnerabilities; 1 low dev-only transitive `minimatch`)
  - Public Repo Hygiene: zero PII, zero secrets, zero local paths in `main..HEAD` diff.

### 2. Non-Blocking Observations (Informational)
- `messages/en.json:202-203` & `messages/th.json:202-203`: `bills.billingScheduleMonthly` and `bills.billingScheduleYearly` have 100% TH/EN key parity and pass `messages.test.ts` (currently unused by `BillsView`, as already noted in `docs/reviews/P2-review.md`).
- `src/components/bills/recurring-rule-sheet.tsx:446-458`: `role="switch"` active/paused toggle could optionally reference `activeStatusLabel` via `aria-label` for richer screen-reader context.
