# Tech Lead Review Report — `P4_8`

- **Verdict:** `APPROVE WITH NOTES`
- **Contract Reviewed:** `docs/contracts/P4_8_CONTRACT.md`
- **Branch / Commits Reviewed:** `feat/p4-8-bills-ux-upgrade` @ `a2edb49` (commits `8dad4a3` + `a2edb49`; contract commit `170777d` from `7236fdd`)
- **Reviewer:** `tech-lead` (independent, read-only / zero edits)

---

## Findings Summary

### `CRITICAL`
- None.

### `HIGH`
- None.

### `MEDIUM`
- None.

### `LOW / NOTES` (Non-Blocking)
1. **Archived wallet sub-label size (`src/components/bills/recurring-rule-sheet.tsx:495`):** `text-[11px]` can optionally be bumped to `text-[12px]` in a future UI polish pass for looser Thai vowel headroom.
2. **Segmented tray group semantics (`src/components/bills/recurring-rule-sheet.tsx:327-391`):** Action Type and Frequency trays use `<p>` headings + `aria-pressed` matching `TransactionSheet`; optionally add `role="group" aria-labelledby="..."` in a future pass.
3. **English plural copy (`messages/en.json:307`):** `"{count} bill(s)"` can optionally be refined to ICU plural syntax later; key parity is 100%.
4. **Pre-existing `billingMonth` `NaN` guard (`src/components/bills/recurring-rule-sheet.tsx:181`):** Safe via fixed `1`–`12` options and server Zod; optionally add `!Number.isInteger(billingMonth)` when next editing validation.
5. **Test-depth notes:** `handleRadioGroupKeyDown` DOM focus/event flow is covered via pure helper tests and SSR markup; `qa-reviewer` may optionally verify `RecurringRuleSheet` radiogroups in E2E.
6. **Domain loop style (`src/domain/recurring.ts:355-362`):** `prorateYearlyToMonthlySatang` stays self-validating even when invoked from `summarizeRecurringMonthlyBurn` — clean defensive design.

---

## Verified Checklist (`PASS`)
- **Contract & Scope Fidelity:** Only contracted domain/frontend/i18n/test files changed; zero new npm packages, zero DB/API/service/auth edits; clean role commit attribution (`8dad4a3` `dev-backend`, `a2edb49` `dev-frontend`, `170777d` `lead`).
- **AC-1 (`src/domain/recurring.ts` + `src/domain/__tests__/recurring.test.ts`):** Pure `BigInt` half-up integer satang math (`(BigInt(yearlySatang) + 6n) / 12n`), zero floats, strict safe-integer validation & overflow guards on all inputs (active & paused), exact `total === manual + auto` invariant, 24/24 recurring unit tests passing.
- **AC-2 (`src/components/bills/bills-view.tsx`):** Solid-surface Monthly Recurring Burn Summary Card with hero `text-[32px]` `tabular-nums`, Manual Pay (`text-status-warning`) vs Auto-Charge (`text-brand-accent`) breakdown, active/paused clarity, `monthlyBurnYearlyHint` iff `activeYearlyCount > 0`, and `CategoryIcon` pills on bill cards.
- **AC-3 (`src/components/bills/recurring-rule-sheet.tsx`):** Hero Amount card (`text-[28px]`, `inputMode="decimal"`, `tabular-nums`), segmented Action Type & Frequency trays, tactile 1-tap `role="radiogroup"` Wallet & Category pickers (`>= 44px`, icons, roving `tabIndex`, orphaned-category normalization, no redundant `aria-label`), `SelectField` for yearly `billingMonth`, and `P1_8` `billingDay` invariants.
- **AC-4 (`src/components/ui/radio-group-keyboard.ts` + `transaction-sheet.tsx`):** Shared SSR-safe WAI-ARIA radio keyboard helper reused cleanly across both sheets with zero regressions.
- **AC-5:** `462/462` EN/TH key parity, zero hardcoded strings, zero `any`/`@ts-ignore`/`@ts-expect-error`, zero raw Tailwind palette colors, zero `backdrop-blur`, `>= 16px` inputs, `>= 44px` tap targets.
- **Independent Verification by `tech-lead` on `a2edb49`:** `typecheck` PASS (`0` errors), `lint` PASS (`0` errors, `0` warnings), `test` PASS (`63` files / `428` tests), `build` PASS (`16/16` static pages, `28` routes).
