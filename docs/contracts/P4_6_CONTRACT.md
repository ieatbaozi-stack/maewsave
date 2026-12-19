# Contract: `P4_6` — Uncategorized Transaction Highlighting, iOS Form Controls & Whole-App UI/UX Polish

- **Status:** `APPROVED` *(explicitly authorized by `boss` on 2026-12-19)*
- **Roadmap Alignment:** Post-Phase 4 Usability, Categorization Triage & iOS PWA UI/UX Polish (`docs/DESIGN.md`, `AGENTS.md` §3)
- **Branch:** `feat/p4-6-uncategorized-ux-polish` (branched from `main` @ `0848491`)
- **Owner (Orchestrator):** Main
- **Assigned Roles:**
  - [ ] `architect` *(no schema or architecture change)*
  - [ ] `dev-backend` *(no backend, DB, domain, or API changes)*
  - [x] `dev-frontend`
  - [ ] `ops-release` *(no dependency or CI workflow changes)*
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor` *(verifies client static safety, public repo hygiene, Content Security Policy, and hydration safety)*
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Make uncategorized transactions (especially those created via AI Slip Quick Input or Statement Reconciliation) immediately unmistakable and effortless to triage in 1–2 taps; eliminate flat, cramped native iOS `<select>` strips and top-aligned WebKit `input[type="date"]` text across the entire app; and elevate `TransactionSheet`, `LedgerView`, `ReconcileView`, and form controls to crisp, refined minimalist FinTech UI/UX compliant with `docs/DESIGN.md`.

### In Scope
1. **Semantic Warning Surface Tokens & Global iOS Form Controls (`src/app/globals.css`):**
   - Add solid opaque semantic warning tokens in `:root` (Light Mode) and `.dark` (Dark Mode) and register them in `@theme inline`:
     - `--status-warning-surface`: `#FFFBEB` (Light) / `#241D11` (Dark) — solid opaque tint for uncategorized rows, callouts, and banners (zero `backdrop-blur`, 60fps iOS WebKit safe).
     - `--status-warning-border`: `#F59E0B` (Light) / `#D97706` (Dark) — crisp high-visibility highlight border.
   - Normalize ALL `<select>` elements inside `@layer base` (`-webkit-appearance: none; appearance: none; line-height: 1.5;`) so iOS Safari never collapses `<select>` into a skinny native menulist pill.
   - Fix `input[type="date"]` vertical alignment on iOS Safari WebKit AND Chromium/Firefox while preserving horizontal width containment:
     - Use `display: flex; align-items: center; line-height: 1.5; min-width: 0; max-width: 100%; width: 100%; -webkit-appearance: none; appearance: none;`.
     - Style `input[type="date"]::-webkit-date-and-time-value` (`text-align: left; margin: 0; line-height: 1.5;`) and `input[type="date"]::-webkit-datetime-edit` (`display: inline-flex; align-items: center; padding: 0; line-height: 1.5;`) so date text sits vertically centered — never stuck to the top border.

2. **Reusable iOS-Polished Form Field Primitives (`src/components/ui/form-fields.tsx`):**
   - Create lightweight presentational wrappers (strictly semantic CSS tokens, zero `backdrop-blur`, `min-h-12` / `h-12`, `text-base` 16px, `min-w-0`):
     - `SelectField`: styled relative wrapper around `<select>` with `appearance-none`, generous height (`min-h-12 h-12 py-2.5 pl-4 pr-11`), crisp `text-base font-medium`, optional leading icon, optional `warning` highlight variant (`border-status-warning-border bg-status-warning-surface`), and a non-interactive right-aligned `ChevronDown` icon (`pointer-events-none`).
     - `DateField`: styled relative wrapper around `<input type="date">` with a leading `Calendar` icon (`pointer-events-none`), `h-12 min-h-12 py-2.5 pl-11 pr-4 text-base tabular-nums`, and strict `min-w-0 max-w-full appearance-none` containment so date text is vertically centered and visually balanced on iOS Safari and desktop.
   - Apply `SelectField` / `DateField` across ALL remaining `<select>` and `<input type="date">` controls in the entire app (`LedgerView` wallet filter, `TransactionSheet` date input, `RecurringRuleSheet`, `ReconcileView`, and `InvitesManager`) so zero flat/skinny iOS strips remain anywhere.

3. **Prominent Uncategorized Transaction Highlighting & 1-Tap Triage UX (`LedgerView`, `MiniSummaryWidget`, `ReconcileView`):**
   - Export pure helper `isTransactionUncategorized(tx, categoryMap?)` from `src/components/ledger/ledger-view.tsx` (true iff `tx.type !== "TRANSFER"` and `!tx.categoryId` or missing from `categoryMap`; `TRANSFER` is NEVER flagged).
   - **Ledger Transaction Rows (`src/components/ledger/ledger-view.tsx`):**
     - Uncategorized rows render with:
       - Left warning accent bar (`border-l-4 border-l-status-warning`) + solid opaque tinted surface (`bg-status-warning-surface`).
       - Amber-accented icon medallion (`text-status-warning` with a subtle amber indicator dot) instead of a muted fallback tag.
       - An unmistakable inline action pill badge (`needsCategoryBadge`, e.g., `"ยังไม่ระบุหมวดหมู่"` / `"Needs category"`) with a `Tag` / `AlertCircle` icon right beside/below the merchant so the user knows immediately that tapping opens categorization.
     - Polished typography, spacing, and metadata clarity across all transaction rows (wallet alias + category badge/text clearly legible, clean date-group headers with subtle count/net expense alignment).
   - **Uncategorized Attention Banner & 1-Tap Quick Filter (`src/components/ledger/ledger-view.tsx`):**
     - Compute `uncategorizedCount` across the current month's transactions.
     - When `uncategorizedCount > 0`, render a clean solid-surface attention bar (`border-status-warning-border bg-status-warning-surface`) showing the localized count (`uncategorizedBannerTitle`, e.g., `"มี {count} รายการที่ยังไม่ระบุหมวดหมู่"`) and a 1-tap toggle button (`filterUncategorizedAction` / `showAllAction`, `min-h-11`) to filter immediately to uncategorized transactions only.
     - Also integrate an `"ยังไม่ระบุหมวดหมู่ ({count})"` / `"Uncategorized ({count})"` quick-filter pill (or active indicator) that works cleanly with `clearFilters`, and when all uncategorized items are categorized while filtered, cleanly reset or show an encouraging localized all-categorized state (`emptyUncategorizedDoneTitle` / `emptyUncategorizedDoneDescription`) with a button back to all transactions.
   - **Mini Summary Widget (`src/components/ledger/mini-summary-widget.tsx`):**
     - In the Category Breakdown bar list, style the uncategorized (`entry.categoryId === null`) progress bar and label using `status-warning` accents so missing categories stand out in the summary too.
   - **Statement Reconciliation Review (`src/components/reconcile/reconcile-view.tsx`):**
     - For `CREATE` drafts where `draft.type !== "TRANSFER"` and `draft.categoryId === ""`: highlight the category `SelectField` with `warning` styling + a compact inline `"ยังไม่ระบุหมวดหมู่"` / `"Needs category"` cue next to the Category label.
     - Show an optional non-blocking uncategorized count note in the reconciliation confirm bar when `uncategorizedCreateCount > 0` (`confirmUncategorizedHint`), so users are aware before confirming without blocking fast imports.

4. **Elevated `TransactionSheet` (1-Tap Visual Wallet & Category Pickers + Hero Amount + Refined Form Layout):**
   - **Hero Amount Input:** Prominent centered/clean amount card at the top with `฿` currency prefix and bold `text-[28px]` `tabular-nums` input (`text-base` minimum preserved; `28px >= 16px`), subtly colored by transaction type (`status-expense` / `status-income` / `status-transfer`), keeping `type="text" inputMode="decimal"` for iOS PWA stability.
   - **Unified Segmented Type Control:** Clean solid container (`rounded-2xl bg-elevated p-1.5`) housing the `grid min-w-0 grid-cols-2 gap-1.5 sm:grid-cols-4` type buttons (`min-h-11`, clear active contrast).
   - **Visual 1-Tap Wallet Picker (`src/components/ledger/transaction-sheet.tsx`):**
     - Replace cramped native `<select>` for `walletId` (and `toWalletId` on Transfer) with tactile visual **Wallet Picker Cards/Chips** (`role="radiogroup"`, buttons with `aria-pressed` / `aria-checked`, `min-h-12`, crisp `15px` medium wallet alias, wallet-type icon `Landmark`/`CreditCard`/`Smartphone`, clear active emerald border + background highlight, and `min-w-0`).
     - Supports archived wallets in edit mode identically to existing behavior.
   - **Visual 1-Tap Category Picker (`src/components/ledger/transaction-sheet.tsx`):**
     - Replace cramped native `<select>` for `categoryId` with tactile **Category Picker Chips** (`CategoryIcon` + clear `14px` medium label, `min-h-11`, natural wrapping/grid layout, explicit `"ไม่ระบุหมวดหมู่"` / `"Uncategorized"` chip + all filtered categories for `EXPENSE`/`REFUND` or `INCOME`).
     - When `type !== "TRANSFER"` and `categoryId === ""`, display a clear amber prompt badge (`categoryMissingHint`, e.g., `"ยังไม่ได้เลือก"` / `"Not set"`) beside the Category heading so users tapping an uncategorized row immediately spot and pick a category in 1 tap.
   - **Balanced Date & Note Section:** Use `DateField` for `#tx-date` (vertically centered date text + `Calendar` icon, zero top-edge hugging, zero horizontal overflow) and clean `min-h-12 py-2.5 px-4 text-base` styling for Merchant & Note fields.
   - **RecurringRuleSheet (`src/components/bills/recurring-rule-sheet.tsx`):** Upgrade its `<select>` fields (wallet, category, billing month) using `SelectField` so Tab 2 matches the exact same polished iOS control standard.

5. **Bilingual Copy Parity (`messages/th.json`, `messages/en.json`) & Automated Tests:**
   - Add all new localized UI keys to BOTH `messages/th.json` and `messages/en.json` with 100% key parity (zero hardcoded visible strings).
   - Update and expand Vitest component suites (`transaction-sheet.test.tsx`, `ledger-view.test.tsx`, `mini-summary-widget.test.tsx`, `reconcile-view.test.tsx`, plus tests for `form-fields.tsx` / `isTransactionUncategorized` / i18n parity).
   - Keep all Playwright mobile (`390x844`) E2E checks passing with zero horizontal overflow.

### Out of Scope (Explicit Non-Goals)
- Installing any new npm packages.
- Modifying DB schema, Drizzle migrations, API routes, backend services, or authentication/security logic.
- Blocking users from saving or confirming transactions without a category (categorization remains optional, just prominently highlighted and easy to complete).

---

## 2. Dependency Approval Check
- **New npm packages required?** `No`

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `dev-frontend` | `src/app/globals.css`, `src/components/ui/form-fields.tsx`, `src/components/ledger/{ledger-view,transaction-sheet,mini-summary-widget}.tsx`, `src/components/reconcile/reconcile-view.tsx`, `src/components/bills/recurring-rule-sheet.tsx`, `src/components/admin/invites-manager.tsx`, `messages/{th,en}.json`, and component Vitest suites | Add solid warning surface tokens, fix iOS `<select>` and `input[type="date"]` vertical alignment globally, create `SelectField`/`DateField`, implement uncategorized row highlighting + 1-tap triage banner/filter across Ledger/MiniSummary/Reconcile, upgrade `TransactionSheet` with Hero Amount + 1-tap Wallet & Category pickers, ensure 100% TH/EN key parity & full unit test coverage |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/reports/2026-12-19.md` | Sync `P4_6` round completion, PR status, and verification baseline |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `isTransactionUncategorized` flags `EXPENSE`/`INCOME`/`REFUND` with missing/null `categoryId` and NEVER flags `TRANSFER`; uncategorized Ledger rows display high-visibility warning styling (`border-l-4 border-l-status-warning`, `bg-status-warning-surface`, `needsCategoryBadge`) and Ledger shows an actionable uncategorized count banner + 1-tap filter when `uncategorizedCount > 0` | `ledger-view.test.tsx` + `qa-reviewer` |
| AC-2 | `TransactionSheet` provides a refined Hero Amount input (`tabular-nums`, `inputMode="decimal"`), segmented type bar, 1-tap visual Wallet picker (`>= 44px` tap targets, icons), 1-tap visual Category picker (`CategoryIcon`, missing-category amber hint when unset, EXPENSE-only categories for `REFUND`), and vertically centered `DateField` (`#tx-date`) | `transaction-sheet.test.tsx` + `qa-reviewer` |
| AC-3 | `src/app/globals.css` defines solid opaque `--status-warning-surface` and `--status-warning-border` (Light/Dark), normalizes `<select>` (`appearance: none`), and vertically centers `input[type="date"]` (`display: flex; align-items: center;` + WebKit pseudo-elements) while preventing horizontal overflow; ALL remaining `<select>` and `<input type="date">` across Ledger, Bills, Reconcile, and Admin Invites use `SelectField` / `DateField` (`h-12`/`min-h-12`, `text-base`, `ChevronDown`/`Calendar`) | CSS review + `form-fields.test.tsx` + `reconcile-view.test.tsx` + `bills-view.test.tsx` + `qa-reviewer` |
| AC-4 | `ReconcileView` highlights uncategorized `CREATE` rows' category control (`border-status-warning-border` + cue) and displays non-blocking uncategorized count hint; `MiniSummaryWidget` renders uncategorized breakdown bar in `status-warning` | `reconcile-view.test.tsx` + `mini-summary-widget.test.tsx` + `qa-reviewer` |
| AC-5 | 100% TH/EN key parity in `messages/th.json` and `messages/en.json`, zero hardcoded UI strings, zero raw Tailwind palette colors, zero `backdrop-blur`, strict TypeScript (zero `any`), and all mechanical gates (`typecheck`, `lint`, `test`, `build`, DB-free Playwright E2E) + CI pass cleanly | Main, `tech-lead`, `qa-reviewer`, `security-auditor`, GitHub CI |

---

## 5. Gate Plan & Sign-Off
1. Contract `P4_6_CONTRACT.md` approved by `boss` on `2026-12-19`.
2. `dev-frontend` implements + tests cleanly and returns a complete Handoff Certificate.
3. Main independently verifies `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, and DB-free Playwright mobile E2E.
4. `tech-lead` reviews diff -> `APPROVE` / `APPROVE WITH NOTES` (archived by Main to `docs/reviews/P4_6-review.md`).
5. `qa-reviewer` ∥ `security-auditor` run in parallel -> 0 `CRITICAL` / `HIGH` / `MEDIUM`.
6. `secretary` updates `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, and `docs/reports/2026-12-19.md`.
7. Main runs final verification, pushes `feat/p4-6-uncategorized-ux-polish`, opens PR, confirms green CI -> **STOP** for `boss` review & merge.
