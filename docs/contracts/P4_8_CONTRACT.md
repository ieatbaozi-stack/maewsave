# Contract: `P4_8` — Bills Monthly Burn Summary & Elevated `RecurringRuleSheet`

- **Status:** `APPROVED` *(explicitly authorized by `boss` on 2026-12-20 as Round 2 of the approved 1->2->3 sequence)*
- **Roadmap Alignment:** Post-Phase 4 Tab 2 Recurring Cash-Flow Visibility & Whole-App UI Consistency (`docs/DESIGN.md`, `AGENTS.md` §2–3)
- **Branch:** `feat/p4-8-bills-ux-upgrade` (branched from `main` @ `7236fdd`)
- **Owner (Orchestrator):** Main
- **Assigned Roles:**
  - [ ] `architect` *(no schema or architecture change)*
  - [x] `dev-backend` *(pure satang domain summary math + unit tests in `src/domain/recurring.ts`)*
  - [x] `dev-frontend` *(Bills Monthly Burn Summary Card, elevated `RecurringRuleSheet`, DRY radio keyboard helper, i18n, UI tests)*
  - [ ] `ops-release` *(no dependency or CI workflow changes)*
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor` *(verifies static safety, public repo hygiene, Content Security Policy, and hydration safety)*
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Give users instant monthly cash-flow visibility on Tab 2 (`/bills`) by summarizing active recurring commitments (separated into Manual Pay vs Auto-Charge, with exact `BigInt` integer satang monthly proration for yearly bills), and elevate `RecurringRuleSheet` to the exact same tactile 1-tap iOS FinTech design standard as `TransactionSheet` (`P4_6`–`P4_7`).

### In Scope
1. **Pure Domain Recurring Monthly Burn Math (`dev-backend` — `src/domain/recurring.ts`, `src/domain/__tests__/recurring.test.ts`):**
   - Write Vitest unit tests first (TDD) covering all normal and edge cases.
   - Export pure helper `prorateYearlyToMonthlySatang(yearlySatang: number): number`:
     - Validates `Number.isSafeInteger(yearlySatang) && yearlySatang >= 0` (throws `RangeError` otherwise).
     - Computes exact integer half-up division via `BigInt`: `Number((BigInt(yearlySatang) + 6n) / 12n)` — ZERO floating-point math.
   - Export pure interfaces `RecurringBurnRuleInput` & `RecurringMonthlyBurnSummary` and pure function `summarizeRecurringMonthlyBurn(rules: readonly RecurringBurnRuleInput[]): RecurringMonthlyBurnSummary`:
     - Counts `activeCount`, `pausedCount`, `activeManualCount`, `activeAutoCount`, and `activeYearlyCount`.
     - Ignores paused rules (`!rule.isActive`) in monetary totals while counting them in `pausedCount`.
     - Validates every active rule's `amountSatang` (`Number.isSafeInteger(amountSatang) && amountSatang >= 0`, throwing `RangeError` if invalid; validate paused rules' integer satang invariants consistently as well).
     - Accumulates `manualMonthlyEquivalentSatang` and `autoMonthlyEquivalentSatang` using `BigInt` satang arithmetic (adding `BigInt(amountSatang)` for `MONTHLY` and `BigInt(prorateYearlyToMonthlySatang(amountSatang))` for `YEARLY`), and sets `totalMonthlyEquivalentSatang` strictly to `manualMonthlyEquivalentSatang + autoMonthlyEquivalentSatang` (guaranteeing exact visual reconciliation with zero rounding drift).

2. **DRY Shared Radio Group Keyboard Helper (`dev-frontend` — `src/components/ui/form-fields.tsx` or `src/components/ui/radio-group-keyboard.ts`):**
   - Extract the pure WAI-ARIA radio-group helpers (`resolveRadioKeyIndex`, `getActiveRadioIndex`, `handleRadioGroupKeyDown`) into a clean shared UI utility module (`src/components/ui/radio-group-keyboard.ts`) consumed by BOTH `TransactionSheet` (preserving its existing re-exports for test compatibility) and `RecurringRuleSheet`.

3. **Bills Monthly Burn Summary Card (`dev-frontend` — `src/components/bills/bills-view.tsx`):**
   - When `overview.rules.length > 0`, render a solid-surface **Monthly Recurring Burn Summary Card** (`rounded-2xl border border-border-subtle bg-surface p-4 space-y-4`, matching `MiniSummaryWidget`'s design system tokens and hierarchy):
     - Hero monthly total (`monthlyBurnLabel`, `text-[32px] font-bold tracking-tight tabular-nums text-text-primary`, `formatSatang(burnSummary.totalMonthlyEquivalentSatang)`).
     - Concise metadata line: shows `monthlyBurnCounts` (active / paused count in `tabular-nums`) and, whenever `burnSummary.activeYearlyCount > 0`, displays `monthlyBurnYearlyHint` explaining that yearly bills are averaged monthly.
     - Clean 2-column metric grid (`grid min-w-0 grid-cols-2 gap-3 border-t border-border-subtle pt-3`):
       - **Manual Pay (`monthlyBurnManualLabel`):** `formatSatang(burnSummary.manualMonthlyEquivalentSatang)` in `text-status-warning` + localized active count (`monthlyBurnRuleCount`).
       - **Auto-Charge (`monthlyBurnAutoLabel`):** `formatSatang(burnSummary.autoMonthlyEquivalentSatang)` in `text-brand-accent` + localized active count (`monthlyBurnRuleCount`).
   - Keep bill cards refined (clean `CategoryIcon` medallion when a category is assigned, `tabular-nums`, `min-h-11` buttons, solid opaque surfaces, zero `backdrop-blur`, all 4 product states intact).

4. **Elevated `RecurringRuleSheet` (`dev-frontend` — `src/components/bills/recurring-rule-sheet.tsx`):**
   - **Hero Amount Card:** Dedicated rounded-2xl container (`border border-border-subtle bg-elevated px-4 py-3`) with `฿` prefix and bold `text-[28px] font-bold tabular-nums` input (`id="recurring-amount"`, `type="text"`, `inputMode="decimal"` — preserving `P1_8` numeric input stability; update `numeric-inputs-stability.test.ts` & `bills-view.test.tsx` regex from `text-[24px]` to `text-[28px]` cleanly).
   - **Unified Segmented Controls:** Wrap Action Type (`MANUAL_PAY` / `AUTO_CHARGE`) and Frequency (`MONTHLY` / `YEARLY`) button groups in crisp `rounded-2xl border border-border-subtle bg-elevated p-1.5` trays (`min-h-11` buttons).
   - **1-Tap Visual Wallet Picker (`#recurring-wallet`):** Replace `<SelectField>` for wallet with tactile `role="radiogroup"` / `role="radio"` visual cards (`data-wallet-id`, `Landmark`/`CreditCard`/`Smartphone` icons, `min-h-12`, crisp `14px–15px` alias + archived badge when applicable, WAI-ARIA roving `tabIndex` + `Arrow`/`Home`/`End` keyboard navigation).
   - **1-Tap Visual Category Picker (`#recurring-category`):** Replace `<SelectField>` for category with tactile `role="radiogroup"` / `role="radio"` chips (`CategoryIcon` + explicit `"ไม่ระบุหมวดหมู่"` / `"Uncategorized"` chip + all `EXPENSE` categories, `min-h-11`, WAI-ARIA roving `tabIndex` + keyboard navigation, edit-mode orphaned-category normalization so deleted/missing categories fall back cleanly to `""`).
   - Keep `billingMonth` (when `frequency === "YEARLY"`) using `SelectField` (`h-12`, `text-base`, `ChevronDown`), keep `billingDay` on `P1_8` numeric rules (`type="text" inputMode="numeric" pattern="[0-9]*" maxLength={2}`), and preserve `nonRetroactiveHint`, active toggle, and delete confirmation.

5. **Bilingual Copy Parity (`messages/th.json`, `messages/en.json`) & Tests:**
   - Add all new localized keys cleanly to BOTH `messages/th.json` and `messages/en.json` with 100% key parity (zero hardcoded strings).
   - `dev-backend`: 100% Vitest coverage of `prorateYearlyToMonthlySatang` and `summarizeRecurringMonthlyBurn` in `src/domain/__tests__/recurring.test.ts`.
   - `dev-frontend`: Update `src/components/bills/__tests__/bills-view.test.tsx` and `src/components/__tests__/numeric-inputs-stability.test.ts`, and add `src/components/bills/__tests__/recurring-rule-sheet.test.tsx` covering Hero Amount, 1-tap Wallet & Category pickers, roving `tabIndex`, yearly `SelectField`, orphaned category normalization, and bilingual rendering.

### Out of Scope (Explicit Non-Goals)
- Installing any new npm packages.
- Modifying DB schema, Drizzle migrations, API routes, backend services, or authentication/security logic.
- Touching `CHANGELOG.md`, Dependabot alerts, or release prep (scheduled for Round 3 `P4_9`).

---

## 2. Dependency Approval Check
- **New npm packages required?** `No`

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `dev-backend` | `src/domain/recurring.ts`, `src/domain/__tests__/recurring.test.ts` | TDD pure `BigInt` satang helpers `prorateYearlyToMonthlySatang` & `summarizeRecurringMonthlyBurn` with 100% edge-case unit tests |
| `dev-frontend` | `src/components/ui/radio-group-keyboard.ts` *(new)*, `src/components/ledger/transaction-sheet.tsx`, `src/components/bills/{bills-view,recurring-rule-sheet}.tsx`, `messages/{th,en}.json`, `src/components/bills/__tests__/{bills-view,recurring-rule-sheet}.test.tsx`, `src/components/__tests__/numeric-inputs-stability.test.ts` | Extract shared radio keyboard helper, build Monthly Recurring Burn Summary Card in `BillsView`, elevate `RecurringRuleSheet` with Hero Amount + segmented trays + 1-tap Wallet & Category pickers, ensure 100% TH/EN key parity & full component tests |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/reports/2026-12-20.md` | Sync `P4_8` round completion and verification baseline |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `prorateYearlyToMonthlySatang` and `summarizeRecurringMonthlyBurn` in `src/domain/recurring.ts` are 100% pure, use exact `BigInt` integer satang math (zero floats), exclude paused rules from monetary totals, guarantee `totalMonthlyEquivalentSatang === manualMonthlyEquivalentSatang + autoMonthlyEquivalentSatang`, reject invalid amounts with `RangeError`, and have 100% Vitest edge-case coverage | `src/domain/__tests__/recurring.test.ts` + `tech-lead` |
| AC-2 | `BillsView` renders a solid-surface Monthly Recurring Burn Summary Card when rules exist, displaying hero total, Manual Pay vs Auto-Charge breakdown (`tabular-nums`, semantic tokens), active/paused counts, and `monthlyBurnYearlyHint` iff `activeYearlyCount > 0` | `bills-view.test.tsx` + `qa-reviewer` |
| AC-3 | `RecurringRuleSheet` renders Hero Amount card (`฿`, `text-[28px]`, `inputMode="decimal"`, `tabular-nums`), unified segmented Action Type & Frequency trays, tactile 1-tap `role="radiogroup"` Wallet & Category pickers (`>= 44px` tap targets, icons, roving `tabIndex` + shared `Arrow`/`Home`/`End` keyboard navigation, orphaned-category normalization), `SelectField` for yearly month, and `P1_8` `billingDay` invariants | `recurring-rule-sheet.test.tsx` + `bills-view.test.tsx` + `numeric-inputs-stability.test.ts` + `qa-reviewer` |
| AC-4 | Shared WAI-ARIA radio-group keyboard helper (`src/components/ui/radio-group-keyboard.ts`) is reused cleanly by both `TransactionSheet` and `RecurringRuleSheet` with zero regressions on `TransactionSheet` tests | `transaction-sheet.test.tsx` + `recurring-rule-sheet.test.tsx` + `tech-lead` |
| AC-5 | 100% TH/EN key parity in `messages/th.json` and `messages/en.json`, zero hardcoded UI strings, zero raw Tailwind palette colors, zero `backdrop-blur`, strict TypeScript (zero `any`), inputs `>= 16px`, tap targets `>= 44px`, and all mechanical gates (`typecheck`, `lint`, `test`, `build`, Playwright Mobile E2E) + CI pass cleanly | Main, `tech-lead`, `qa-reviewer`, `security-auditor`, GitHub CI |

---

## 5. Gate Plan & Sign-Off
1. Contract `P4_8_CONTRACT.md` approved per `boss` 1->2->3 authorization on `2026-12-20`.
2. `dev-backend` implements & tests pure domain burn math (TDD) and returns a Handoff Certificate.
3. `dev-frontend` builds `BillsView` summary card, elevated `RecurringRuleSheet`, DRY keyboard helper, i18n, and tests, returning a Handoff Certificate.
4. Main independently verifies `typecheck`, `lint`, `test`, `build`, and DB-free Playwright Mobile E2E.
5. `tech-lead` reviews diff -> `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P4_8-review.md`).
6. `qa-reviewer` ∥ `security-auditor` pass with 0 `CRITICAL` / `HIGH` / `MEDIUM`.
7. `secretary` updates docs, Main verifies gates + git hygiene, pushes branch, opens PR, confirms green CI -> **STOP** for `boss` review & merge (then immediately proceed to Round 3 `P4_9`).
