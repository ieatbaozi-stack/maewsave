# Contract: `P4_7` — Ledger Search, Category Filter, "Save & Next" Uncategorized Triage & Quick Input Polish

- **Status:** `APPROVED` *(explicitly authorized by `boss` on 2026-12-20 as Round 1 of the approved 1→2→3 sequence)*
- **Roadmap Alignment:** Post-Phase 4 Daily Ledger Ergonomics & High-Speed Categorization (`docs/DESIGN.md`, `AGENTS.md` §3)
- **Branch:** `feat/p4-7-ledger-search-triage` (branched from `main` @ `cf51bd8`)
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
**Goal:** Eliminate friction when searching, filtering, and batch-categorizing monthly ledger transactions on iPhone PWA — adding instant merchant/note/category/wallet search, a unified Category filter (cleanly synchronized with the Uncategorized triage banner/pill), a flicker-free **"Save & Next"** rapid-categorization action inside `TransactionSheet` when triaging uncategorized entries, and a cohesive visual refresh of `QuickInputBar` matching `P4_6`'s craft.

### In Scope
1. **Pure Search, Filter & Triage Queue Helpers (`src/components/ledger/ledger-view.tsx`):**
   - Export pure helper `matchesLedgerSearch(tx, query, categoryMap, walletMap)`:
     - Trimmed case-insensitive substring match against `tx.merchant`, `tx.note`, matched category name, source wallet alias, and destination wallet alias.
     - Empty/whitespace query always returns `true`.
   - Export pure helper `filterLedgerTransactions(transactions, filters, categoryMap, walletMap)` supporting:
     - `typeFilter`: `"ALL" | TransactionType`
     - `walletFilter`: `"ALL" | string` (matches `walletId` or `toWalletId`)
     - `categoryFilter`: `"ALL" | "UNCATEGORIZED" | string` (unifying the previous `uncategorizedOnly` boolean with specific category filtering so contradictory filter states cannot occur)
     - `searchQuery`: string (via `matchesLedgerSearch`)
   - Export pure helper `findNextUncategorizedTransaction(transactions, currentTxId, categoryMap)`:
     - Finds the next uncategorized transaction (`isTransactionUncategorized(tx, categoryMap)`) after `currentTxId` in `transactions` (wrapping around to earlier entries if needed, strictly excluding `currentTxId`), or `null` if none remain.

2. **Ledger Search Bar, Unified Category Filter & Active-Filter Summary (`src/components/ledger/ledger-view.tsx`):**
   - Add a crisp **Search Input** (`type="text"`, `inputMode="search"`, `enterKeyHint="search"`, `h-12 min-h-12`, `text-base` 16px, leading `Search` icon, trailing clear `X` button with `min-h-11 min-w-11` when non-empty) inside the filter section.
   - Pair the existing Wallet `SelectField` with a new **Category Filter `SelectField`** in a responsive `grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2` row:
     - Leading `Tag` icon, `surface="surface"`, `tone={categoryFilter === "UNCATEGORIZED" ? "warning" : "default"}`.
     - Options: `"ALL"` (`filterAllCategories`), `"UNCATEGORIZED"` (`uncategorizedFilterOption` with count when `uncategorizedCount > 0` or currently active), plus user categories.
   - Keep the Uncategorized Attention Banner and `uncategorizedFilterPill` seamlessly synchronized with `categoryFilter === "UNCATEGORIZED"` (using pure non-nested state updates, clearing `typeFilter` from `"TRANSFER"` to `"ALL"` when switching into `"UNCATEGORIZED"`).
   - When any filter or search query is active (`hasActiveFilters`), render a compact localized status row (`filteredResultsSummary` showing shown vs total count in `tabular-nums`) with a 1-tap `clearFilters` button (`min-h-11`).
   - Preserve the encouraging `isAllUncategorizedDone` empty state when `categoryFilter === "UNCATEGORIZED"` and `uncategorizedCount === 0` (and no narrowing search/wallet filter is hiding items).

3. **Rapid "Save & Next" Uncategorized Triage Flow (`src/components/ledger/transaction-sheet.tsx` & `src/components/ledger/ledger-view.tsx`):**
   - Refactor `TransactionSheet` internally so `<BottomSheet>` stays continuously mounted when transitioning between transactions via an inner keyed form component (`key={formInstanceKey}`), avoiding backdrop flicker and iOS scroll-lock thrash while keeping `BottomSheet` prop API cleanly backward-compatible.
   - Add optional props to `TransactionSheet`:
     - `remainingUncategorizedCount?: number` (count of OTHER uncategorized transactions remaining in the current month besides the one being edited)
     - `onSaveAndNext?: (payload: TransactionPayloadInput, editingId: string) => Promise<void>`
   - When editing an existing transaction that is currently uncategorized (or being triaged via uncategorized flow) AND `remainingUncategorizedCount > 0` AND `onSaveAndNext` is provided:
     - Render a prominent primary CTA **`บันทึกและไปรายการถัดไป`** / **`Save & Next`** (displaying remaining count in `tabular-nums`, e.g., `saveAndNextButton` with `{ count }`, `min-h-12`, `bg-brand-accent`) alongside a clean secondary **`บันทึกและปิด`** / **`Save & Close`** button (`min-h-12`, `border border-border-subtle bg-elevated`).
     - Tapping `Save & Next` validates the form identically to `Save`, saves optimistically via `handleSaveTransaction(..., { advanceToNext: nextTx })`, shows the toast, and seamlessly loads the next uncategorized transaction into the open `TransactionSheet`!
   - When creating a new transaction, editing a categorized transaction, or when `remainingUncategorizedCount === 0`, keep the single standard `Save` button cleanly unchanged.

4. **Cohesive `QuickInputBar` Visual Refresh (`src/components/ledger/quick-input-bar.tsx`):**
   - Align `QuickInputBar` with `P4_6`'s refined FinTech craft:
     - Crisp header row with `Sparkles` icon badge (`bg-elevated text-brand-accent`) + pill-styled `/reconcile` link (`border border-border-subtle bg-elevated`, `min-h-11`).
     - Balanced `h-12 min-h-12` input (`text-base`), `h-12 w-12` slip camera button (`border-border-subtle bg-elevated`), and `h-12` primary submit button (`bg-brand-accent`).
     - Keep all existing error mapping, diagnostic sanitization, image compression, `QUICK_INPUT_IMAGE_ACCEPT`, `min-h-11` / `text-base`, solid opaque surfaces, and zero `backdrop-blur` intact.

5. **Bilingual Copy Parity (`messages/th.json`, `messages/en.json`) & Automated Tests:**
   - Add all new localized UI keys cleanly to BOTH `messages/th.json` and `messages/en.json` with 100% key parity (zero hardcoded visible strings).
   - Add/update Vitest suites (`ledger-view.test.tsx`, `transaction-sheet.test.tsx`, `quick-input-bar.test.tsx`, `reconcile-view.test.tsx`) verifying:
     - `matchesLedgerSearch`, `filterLedgerTransactions`, and `findNextUncategorizedTransaction` edge cases (case-insensitive Thai/EN search, merchant/note/category/wallet matching, wrap-around queue traversal, excluding current tx & `TRANSFER`).
     - `LedgerView` search input, Category `SelectField`, filtered results summary bar, and uncategorized banner/pill sync.
     - `TransactionSheet` `Save & Next` CTA rendering when `remainingUncategorizedCount > 0` on an uncategorized edit, and omission when `0` / categorized / create mode, while keeping all `P4_6` roving `tabIndex` + `DateField` + `REFUND` checks passing.
     - `QuickInputBar` refreshed classes and bilingual strings.

### Out of Scope (Explicit Non-Goals)
- Installing any new npm packages.
- Modifying DB schema, Drizzle migrations, API routes, backend services, or authentication/security logic.
- Touching `BillsView` / `RecurringRuleSheet` (scheduled for Round 2 `P4_8`) or `CHANGELOG.md` / Dependabot (scheduled for Round 3 `P4_9`).

---

## 2. Dependency Approval Check
- **New npm packages required?** `No`

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `dev-frontend` | `src/components/ledger/{ledger-view,transaction-sheet,quick-input-bar}.tsx`, `messages/{th,en}.json`, and component Vitest suites (`ledger-view.test.tsx`, `transaction-sheet.test.tsx`, `quick-input-bar.test.tsx`, `reconcile-view.test.tsx`) | Implement pure search/filter/triage helpers, Ledger search input + Category `SelectField` + filtered results summary, flicker-free `Save & Next` uncategorized triage in `TransactionSheet`, cohesive `QuickInputBar` polish, 100% TH/EN key parity, and full unit tests |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/reports/2026-12-20.md` | Sync `P4_7` round completion and verification baseline |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `matchesLedgerSearch`, `filterLedgerTransactions`, and `findNextUncategorizedTransaction` are pure, strictly typed, and handle Thai/EN case-insensitive search (merchant/note/category/wallet), unified `categoryFilter` (`ALL` / `UNCATEGORIZED` / categoryId), and wrap-around queue resolution excluding `TRANSFER` and `currentTxId` | `ledger-view.test.tsx` + `tech-lead` |
| AC-2 | `LedgerView` renders a `16px` (`text-base`) `h-12` Search input with clear button, a Category `SelectField` paired with Wallet `SelectField` (synchronized with the Uncategorized attention banner/pill), and an active-filter result count bar with `clearFilters` | `ledger-view.test.tsx` + `qa-reviewer` |
| AC-3 | `TransactionSheet` keeps `BottomSheet` smoothly mounted across `Save & Next` transitions via an inner keyed form, renders `Save & Next` (with remaining count) + `Save & Close` only when editing an uncategorized transaction with `remainingUncategorizedCount > 0` and `onSaveAndNext` provided, and advances cleanly to the next uncategorized item after optimistic save | `transaction-sheet.test.tsx` + `ledger-view.test.tsx` + `qa-reviewer` |
| AC-4 | `QuickInputBar` matches `P4_6`'s refined solid-surface `h-12` visual craft while preserving all existing AI text/slip upload behavior, `QUICK_INPUT_IMAGE_ACCEPT`, sanitized error details, and zero `backdrop-blur` | `quick-input-bar.test.tsx` + `reconcile-view.test.tsx` + `qa-reviewer` |
| AC-5 | 100% TH/EN key parity in `messages/th.json` and `messages/en.json`, zero hardcoded UI strings, zero raw Tailwind palette colors, zero `backdrop-blur`, strict TypeScript (zero `any`), inputs `>= 16px`, tap targets `>= 44px`, and all mechanical gates (`typecheck`, `lint`, `test`, `build`, Playwright Mobile E2E) + CI pass cleanly | Main, `tech-lead`, `qa-reviewer`, `security-auditor`, GitHub CI |

---

## 5. Gate Plan & Sign-Off
1. Contract `P4_7_CONTRACT.md` approved per `boss` 1→2→3 authorization on `2026-12-20`.
2. `dev-frontend` implements + tests cleanly and returns a Handoff Certificate.
3. Main independently verifies `typecheck`, `lint`, `test`, `build`, and DB-free Playwright Mobile E2E.
4. `tech-lead` reviews diff -> `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P4_7-review.md`).
5. `qa-reviewer` ∥ `security-auditor` pass with 0 `CRITICAL` / `HIGH` / `MEDIUM`.
6. `secretary` updates docs, Main verifies gates + git hygiene, pushes branch, opens PR, confirms green CI -> **STOP** for `boss` review & merge (then immediately proceed to Round 2 `P4_8`).
