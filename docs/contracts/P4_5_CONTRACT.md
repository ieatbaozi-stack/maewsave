# Contract: `P4_5` — iOS Sheet Scroll Lock, Date Input Containment & Whole-App Responsive UI Polish

- **Status:** `APPROVED` *(explicitly authorized by `boss` on 2026-12-08)*
- **Roadmap Alignment:** Post-Phase 4 iOS Safari PWA Ergonomics & Visual Restraint (`docs/DESIGN.md`, `AGENTS.md` §3)
- **Branch:** `fix/ios-ui-overflow-polish` (branched from `main` @ `59f5c58`)
- **Owner (Orchestrator):** Main
- **Assigned Roles:**
  - [ ] `architect` *(no schema or architecture change)*
  - [ ] `dev-backend` *(no backend, DB, domain, or API changes)*
  - [x] `dev-frontend`
  - [ ] `ops-release` *(no dependency or CI workflow changes)*
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor` *(verifies static-safety of client UI edits, CSP/hydration safety, zero inline script/PII)*
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Eliminate horizontal overflow, multi-directional scroll wobble inside `BottomSheet` on iPhone Safari/PWA, WebKit `<input type="date">` edge bleeding, cramped/wrapping segmented controls & summary columns across mobile viewports (`375px–390px`), and gratuitous ambient dark-mode gradient glow ("AI slop") in main workspace views so the entire app adheres strictly to `docs/DESIGN.md`'s minimalist monochrome + solid opaque surface discipline.

### In Scope
1. **Global WebKit Form & Date Input Containment (`src/app/globals.css`):**
   - Preserve `font-size: 16px` (`text-base`) on all `input, textarea, select` and enforce `min-width: 0; max-width: 100%; box-sizing: border-box;` inside `@layer base`.
   - Normalize `input[type="date"]` (`display: block; width: 100%; min-width: 0; max-width: 100%; -webkit-appearance: none; appearance: none;`) and `input[type="date"]::-webkit-date-and-time-value { text-align: left; }` so native iOS WebKit date pickers never expand beyond their padded column or trigger container overflow.
2. **`BottomSheet` Axis-Locked Scroll & Swipe Guard (`src/components/ui/bottom-sheet.tsx`, `src/components/ui/__tests__/bottom-sheet.test.tsx`):**
   - Clip outer sheet frame cleanly (`overflow-hidden min-w-0` on `sheetRef`) and lock `scrollBodyRef` strictly to vertical scrolling (`min-w-0 w-full overflow-y-auto overflow-x-hidden overscroll-contain overscroll-x-none touch-pan-y`).
   - Clamp accidental horizontal scroll offset (`scrollLeft = 0` on `scroll`) and reset `scrollBodyRef` scroll position to `(0, 0)` on sheet open so initial render never starts scrolled down clipping top controls.
   - Add pure helper `computeVerticalDragOffset(deltaX, deltaY, maxDragPx)` so diagonal/horizontal touches on the drag handle do not jitter vertical translation; cover helper with Vitest unit tests.
3. **Remove Ambient Workspace AI-Slop Glow & Solidify Surfaces (`src/components/layout/app-shell.tsx`, `src/components/ledger/mini-summary-widget.tsx`):**
   - Remove continuous `<AnimatedGradientBackground />` canvas/hero ambient green glow from `AppShell` and `MiniSummaryWidget` (preserving the component and its unit tests intact; keeping workspace strictly opaque `--bg-canvas` `#0F1115` and `--bg-surface` `#171A21` per `docs/DESIGN.md`).
   - Restyle `MiniSummaryWidget` 3-metric summary row from cramped `grid-cols-3` + `truncate` (which hid digits on mobile) to a clean responsive `grid-cols-2 gap-3 sm:grid-cols-3` with `min-w-0` and readable full `tabular-nums` monetary figures (no silent digit truncation), plus clean section labels without excessive uppercase decoration.
4. **Fix Cramped Buttons, Filter Bars & Form Grids Across All Views:**
   - `src/components/ledger/transaction-sheet.tsx`: add `min-w-0` to `<form>` and every field wrapper, keep `min-w-0 max-w-full appearance-none` on `#tx-date`, tighten dense modal spacing (`space-y-3` / `space-y-1.5`, `min-h-12` amount input) so the form sits cleanly on an iPhone 15 viewport without clipping top tabs, and refine the `grid-cols-2 gap-2 sm:grid-cols-4` type buttons (`px-3 py-2 text-center leading-snug`).
   - `src/components/ledger/ledger-view.tsx` + `src/components/ledger/__tests__/ledger-view.test.tsx`: change the cramped 5-item `grid-cols-3` type filter bar to natural wrapping pills (`flex flex-wrap gap-2`, each pill `min-h-11 px-3.5 py-2 whitespace-nowrap`) with `min-w-0` on wallet select and list rows.
   - `src/components/bills/bills-view.tsx`: change cramped `grid-cols-3` filter bar (`ทั้งหมด`, `จ่ายเอง`, `ตัดอัตโนมัติ`) to `flex flex-wrap gap-2` (`min-h-11 px-3.5 py-2 whitespace-nowrap`), ensuring `min-w-0` on header & bill rows.
   - `src/components/bills/recurring-rule-sheet.tsx`: change cramped `grid-cols-2` action-type buttons (`actionManualPay`, `actionAutoCharge`) to `grid-cols-1 gap-2 sm:grid-cols-2` with `px-3 py-2 text-center leading-snug` and `min-w-0` on form wrappers.
   - `src/components/settings/wallets-manager.tsx`: change cramped `grid-cols-3` wallet-type selector (`บัญชี / เงินสด`, `บัตรเครดิต`, `อีวอลเล็ต`) to `flex flex-wrap gap-2` (`min-h-11 flex-1 basis-[calc(50%-0.25rem)] sm:basis-0 px-3 py-2 text-center leading-snug`) with `min-w-0` on form & day fields.
   - `src/components/settings/preferences-controls.tsx`: add `min-w-0 px-2 py-2 whitespace-nowrap` to theme buttons and clean `min-w-0` wrappers.
   - `src/components/reconcile/reconcile-view.tsx`: add `min-w-0` to all grid/select/date wrappers and `min-w-0 max-w-full appearance-none` to `<input type="date">`, change cramped `grid-cols-3` possible-match decision buttons (`LINK`, `CREATE`, `SKIP`) to `flex flex-wrap gap-2` (`min-h-11 flex-1 basis-[calc(50%-0.25rem)] sm:basis-0 px-3 py-2 text-center leading-snug`), and prevent narrow mobile clipping in summary counters.
   - `src/components/admin/invites-manager.tsx`: change `grid-cols-4` expiry bar to `grid-cols-2 gap-2 sm:grid-cols-4` (`min-h-11 px-3 py-2`) with `min-w-0` field wrappers.
5. **Regression & Layout Verification Tests:**
   - Update/expand Vitest component tests (`bottom-sheet.test.tsx`, `transaction-sheet.test.tsx`, `ledger-view.test.tsx`, `mini-summary-widget.test.tsx`, `bills-view.test.tsx`, `reconcile-view.test.tsx`) to verify horizontal containment guards, date-input containment classes, button wrapping/tap-targets (`min-h-11`), non-truncated summary values, zero `backdrop-blur`, and clean removal of ambient workspace gradient bloat.
   - Add DB-free Playwright mobile (`390x844` iPhone 15 viewport) assertions checking zero document horizontal overflow (`documentElement.scrollWidth <= window.innerWidth`).

### Out of Scope (Explicit Non-Goals)
- Installing any new npm packages.
- Modifying DB schema, migrations, API routes, backend services, auth flows, or `messages/{th,en}.json` business logic.
- Breaking changes to `SignInAmbientShell` or `AnimatedGradientBackground` component unit APIs.

---

## 2. Dependency Approval Check
- **New npm packages required?** `No`

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `dev-frontend` | `src/app/globals.css`, `src/components/ui/bottom-sheet.tsx`, `src/components/layout/app-shell.tsx`, `src/components/ledger/{mini-summary-widget,transaction-sheet,ledger-view}.tsx`, `src/components/bills/{bills-view,recurring-rule-sheet}.tsx`, `src/components/settings/{wallets-manager,preferences-controls}.tsx`, `src/components/reconcile/reconcile-view.tsx`, `src/components/admin/invites-manager.tsx`, component Vitest suites + `tests/e2e/signin-passkey-mobile.spec.ts` | Fix iOS date-input width bleeding, lock BottomSheet horizontal scroll & diagonal drag jitter, remove ambient workspace gradient glow, eliminate cramped grids & truncated money figures across all views, add Vitest & mobile Playwright checks |
| `secretary` | `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/reports/2026-12-08.md` | Sync `P4_5` round completion and verification counts |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `input[type="date"]` across `globals.css`, `TransactionSheet`, and `ReconcileView` carries WebKit width/appearance containment (`min-w-0`, `max-w-full`, `appearance-none`) inside `min-w-0` wrappers so it never protrudes past its column | CSS review + `transaction-sheet.test.tsx` + `reconcile-view.test.tsx` + `qa-reviewer` |
| AC-2 | `BottomSheet` locks horizontal axis (`overflow-x-hidden`, `overscroll-x-none`, `touch-pan-y`, `scrollLeft` reset/clamp, `scrollTop = 0` on open, vertical drag dominance helper) and clips sheet edges cleanly | `bottom-sheet.test.tsx` + `qa-reviewer` |
| AC-3 | `AppShell` and `MiniSummaryWidget` render clean solid `bg-canvas` / `bg-surface` UI per `docs/DESIGN.md` without ambient glowing background loops, and all segmented controls / filters / summary metrics across Ledger, Bills, Wallets, Settings, Reconcile, and Invites wrap/size cleanly on `390px` mobile with `>= 44px` tap targets (`min-h-11`), `text-base` inputs, `tabular-nums`, and zero `backdrop-blur` | Component Vitest suites + Playwright mobile viewport check + `tech-lead` + `qa-reviewer` |
| AC-4 | All mechanical gates (`typecheck`, `lint`, `test`, `build`, DB-free Playwright E2E) and GitHub CI pass cleanly | Main, `tech-lead`, `qa-reviewer`, `security-auditor`, GitHub CI |

---

## 5. Gate Plan & Sign-Off
1. Contract `P4_5_CONTRACT.md` approved per `boss` authorization.
2. `dev-frontend` implements + tests cleanly and returns a Handoff Certificate.
3. Main verifies mechanical gates (`npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, DB-free Playwright E2E).
4. `tech-lead` reviews diff -> `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P4_5-review.md`).
5. `qa-reviewer` || `security-auditor` pass with 0 `CRITICAL`/`HIGH`/`MEDIUM`.
6. `secretary` updates docs, Main pushes branch, opens PR, confirms green CI -> **STOP** for `boss` review & merge.
