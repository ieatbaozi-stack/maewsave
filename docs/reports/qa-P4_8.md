# QA Verification Report — `P4_8` (`feat/p4-8-bills-ux-upgrade`)

- **Verdict:** `PASS`
- **Role:** `qa-reviewer`
- **Branch / Commits Audited:** `feat/p4-8-bills-ux-upgrade` @ `7673e9f` + QA E2E flow update @ `7d2d32b` (diffed against `main` @ `7236fdd`; Tech Lead review at `docs/reviews/P4_8-review.md`)
- **Contract:** `docs/contracts/P4_8_CONTRACT.md` (`AC-1` through `AC-5`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW / NOTES
1. **Local dev DB rate-limit window across back-to-back E2E runs (`tests/e2e/security-guards.spec.ts:84-127`, `tests/e2e/finance-flows.spec.ts:94-162`):** `PASSKEY_REGISTER_IP` (`10` requests per `600s` in `src/domain/rate-limit.ts:26`) stays shared per client IP in the configured PostgreSQL `rate_limits` table. Running the full Playwright suite four times within 10 minutes triggered HTTP `429` on passkey registration probes during the 4th consecutive run; DB-free `npx playwright test --grep-invert "@requires-db"` passed `8/8` prior to the burst, and all non-passkey finance E2E flows (`tests/e2e/finance-flows.spec.ts` tests 2–6) passed `5/5` after the E2E update.
2. **Pre-existing `Save & Next` E2E reload race hardened (`tests/e2e/finance-flows.spec.ts:445-490`):** Test 5 (`P4_7`) previously triggered `page.reload()` immediately on optimistic sheet dismissal while background `PATCH /api/transactions/*` calls were still in flight against remote DB. Awaiting both `PATCH` responses prior to reload eliminated the race (`5/5` finance E2E flows passing).
3. **Minor UI polish notes aligned with Tech Lead (`docs/reviews/P4_8-review.md`):** Archived wallet sub-label uses `text-[11px]` (`src/components/bills/recurring-rule-sheet.tsx:495`, line-height `1.5`), segmented trays use `<p>` labels + `aria-pressed` (`lines 327-391`), and `messages/en.json:307` uses `"{count} bill(s)"`; none block `P4_8` acceptance criteria.

---

## PASS

### 1. Contract Acceptance Criteria (`AC-1` – `AC-5`)
- **`AC-1` Pure `BigInt` Domain Recurring Monthly Burn Math (`src/domain/recurring.ts` + `src/domain/__tests__/recurring.test.ts`):**
  - `prorateYearlyToMonthlySatang` (`lines 324-327`): validates `Number.isSafeInteger(yearlySatang) && yearlySatang >= 0` (`RangeError` otherwise) and performs pure `BigInt` half-up integer division `Number((BigInt(yearlySatang) + 6n) / 12n)` with zero floating-point math.
  - `summarizeRecurringMonthlyBurn` (`lines 334-397`): validates every rule's `amountSatang` (both active and paused), excludes `!rule.isActive` rules from monetary totals while counting `pausedCount`, accumulates `manualTotal` and `autoTotal` in `BigInt`, enforces `MAX_SAFE_SATANG_BIGINT` overflow guards (`lines 80-85`), and guarantees `totalMonthlyEquivalentSatang === manualMonthlyEquivalentSatang + autoMonthlyEquivalentSatang`.
  - Unit suite (`src/domain/__tests__/recurring.test.ts:387-655`): `24/24` recurring domain tests pass covering zero, multiples of `12`, half-up boundaries, `Number.MAX_SAFE_INTEGER`, paused exclusions, visual reconciliation, invalid inputs, and overflow bounds.
- **`AC-2` Monthly Recurring Burn Summary Card (`src/components/bills/bills-view.tsx`):**
  - Rendered when `overview.rules.length > 0` (`lines 331-397`) with solid surface (`rounded-2xl border border-border-subtle bg-surface p-4`), hero monthly total (`text-[32px] font-bold tracking-tight tabular-nums text-text-primary`), active/paused count summary, `monthlyBurnYearlyHint` shown iff `burnSummary.activeYearlyCount > 0`, and 2-column Manual Pay (`text-status-warning`) vs Auto-Charge (`text-brand-accent`) breakdown (`tabular-nums`).
  - Bill cards retain `CategoryIcon` medallions (`lines 587-600`, `711-724`), `min-h-11` buttons, solid opaque surfaces, zero `backdrop-blur`, and all 4 product states (Loading via `FatCatLoader`, Empty wallets/rules/filtered via `MaewsaveMark`, Error with Retry, and Optimistic updates).
- **`AC-3` Elevated `RecurringRuleSheet` (`src/components/bills/recurring-rule-sheet.tsx`):**
  - Hero Amount card (`lines 281-306`): `rounded-2xl border border-border-subtle bg-elevated px-4 py-3`, `฿` prefix, `#recurring-amount` with `type="text"`, `inputMode="decimal"`, `min-h-12`, `text-[28px] font-bold leading-tight tabular-nums`.
  - Unified segmented trays (`lines 327-391`): Action Type (`MANUAL_PAY` / `AUTO_CHARGE`) and Frequency (`MONTHLY` / `YEARLY`) inside `rounded-2xl border border-border-subtle bg-elevated p-1.5` trays with `min-h-11` buttons.
  - 1-tap Wallet picker (`#recurring-wallet`, `lines 459-503`): `role="radiogroup"` with `aria-labelledby="recurring-wallet-label"`, `min-h-12` `role="radio"` cards, `data-wallet-id`, `WalletTypeIcon`, archived wallet badge in edit mode, and roving `tabIndex`.
  - 1-tap Category picker (`#recurring-category`, `lines 514-574`): `role="radiogroup"` with `aria-labelledby="recurring-category-label"`, `min-h-11` `role="radio"` chips (`Tag` for Uncategorized + `CategoryIcon` for `EXPENSE` categories), roving `tabIndex`, and orphaned `categoryId` normalization to `""` (`lines 130-135`).
  - Yearly `SelectField` (`#recurring-billing-month`, `lines 421-444`) uses `h-12 min-h-12 text-base tabular-nums` with `ChevronDown`; `#recurring-billing-day` (`lines 405-418`) preserves `P1_8` `type="text" inputMode="numeric" pattern="[0-9]*" maxLength={2}` + `text-base tabular-nums`; `nonRetroactiveHint`, active switch (`role="switch"`), and delete confirmation remain intact.
- **`AC-4` Shared Radio-Group Keyboard Helper (`src/components/ui/radio-group-keyboard.ts` + `src/components/ledger/transaction-sheet.tsx`):**
  - `resolveRadioKeyIndex`, `getActiveRadioIndex`, and `handleRadioGroupKeyDown` extracted cleanly into `src/components/ui/radio-group-keyboard.ts` and reused by both `TransactionSheet` (preserving `resolveRadioKeyIndex` re-export) and `RecurringRuleSheet`. `transaction-sheet.test.tsx` (`8/8`) and `recurring-rule-sheet.test.tsx` (`4/4`) pass with zero regressions.
- **`AC-5` Bilingual i18n, Design System Hygiene, iOS PWA & E2E Verification:**
  - `messages/en.json` & `messages/th.json`: `462/462` leaf keys present with `0` missing keys and `0` ICU placeholder mismatches (`messages.test.ts` `2/2` pass).
  - Static audit of all changed files: `0` raw Tailwind palette colors, `0` `backdrop-blur`, `0` `type="number"` inputs, `0` `any`/`@ts-ignore`/`@ts-expect-error`, `0` `console.*` or `TODO`/`FIXME` leftovers, all inputs `>= 16px`, all interactive controls `>= 44px`, `tabular-nums` on monetary figures/dates/counts, and Thai-safe line heights (`1.5` body / `1.35` headings).
  - Added E2E test #6 in `tests/e2e/finance-flows.spec.ts:501-584` (`7d2d32b`) verifying `/bills` mobile layout (zero horizontal overflow), elevated 1-tap `RecurringRuleSheet` (`>= 16px` inputs, `>= 44px` Wallet & Category radiogroup chips, Yearly `SelectField`), Monthly Recurring Burn Summary Card proration (`฿1,200.00/yr` -> `฿100.00/mo`), and DB persistence across `page.reload()`.

---

## Independent Verification Gate Results
- `npm run typecheck` (`next typegen && tsc --noEmit`): **PASS** (`0` errors, re-verified on `7d2d32b`).
- `npm run lint` (`eslint .`): **PASS** (`0` errors, `0` warnings, re-verified on `7d2d32b`).
- `npm run test` (`vitest run`): **PASS** (`63` test files passed, `428` tests passed, re-verified on `7d2d32b`).
- `npm run build` (`next build`): **PASS** (Next.js `16.4.6` Turbopack, `16/16` static pages, `28` routes, re-verified on `7d2d32b`).
- `npx playwright test --grep-invert "@requires-db"`: **PASS** (`8/8` DB-free mobile E2E tests passed on `iphone-15-chromium` on `7673e9f`).
- `npx playwright test tests/e2e/finance-flows.spec.ts -g "2\.|3\.|4\.|5\.|6\."`: **PASS** (`5/5` DB-backed finance E2E tests passed on `iphone-15-chromium`, including test 5 `Save & Next` persistence and test 6 `/bills` Monthly Recurring Burn Summary Card + 1-tap `RecurringRuleSheet` on `7d2d32b`).
