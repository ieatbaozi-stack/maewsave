# Contract: `P1_6` — App-Wide Ambient Emerald Jade Theme, Animated Fat Cat Loader & Smooth Page Transitions

- **Status:** `APPROVED` *(explicitly requested and approved by `boss` on 2026-12-01 prior to Phase 2)*
- **Roadmap Alignment:** `docs/ROADMAP.md` — Phase 1.6 (UI Polish & Motion Continuity before Phase 2)
- **Branch:** `feat/p1-6-app-wide-theme-transitions`
- **Owner (Orchestrator):** Main
- **Assigned Roles:**
  - [ ] `architect`
  - [ ] `dev-backend`
  - [x] `dev-frontend`
  - [ ] `ops-release`
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor`
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Extend `maewsave`'s Deep Emerald Jade ambient background theme consistently across every route in the app, introduce a playful centered animated Fat Cat progress loader with smooth fade-in/fade-out motion, and add silky page & data transitions so route switching and loading never snap abruptly.

### In Scope
1. **App-Wide Emerald Jade Ambient Canvas (`src/components/layout/app-shell.tsx`, `src/app/globals.css`, `docs/DESIGN.md`):**
   - Mount one persistent, non-restarting fixed `<AnimatedGradientBackground>` layer inside `AppShell` (`fixed inset-0 pointer-events-none`) behind `z-10` content so ALL authenticated routes (`/`, `/bills`, `/settings`, `/admin/invites`) share the exact same Deep Emerald Jade ambient atmosphere as `/sign-in` in both Light Mode and Dark Mode — without resetting/flashing on tab navigation.
   - Preserve solid opaque `bg-surface` on top header, fixed bottom nav bar, content cards, and mobile Bottom Sheets for 60fps iOS WebKit scrolling and strong WCAG contrast.
   - Keep `MiniSummaryWidget`'s hero ambient styling harmonious with the app-wide canvas.
   - Update `docs/DESIGN.md` to document App-Wide Ambient Canvas, Animated Fat Cat Loader, and Smooth Motion Transitions.
2. **Playful Animated Fat Cat Progress Loader (`src/components/ui/fat-cat-loader.tsx`):**
   - Create a reusable `"use client"` `FatCatLoader` component centered in its container/viewport featuring the plump Fat Cat mascot (`MaewsaveMark`) performing a cute gentle bounce/wiggle animation (subtle bob + soft tilt + breathing aura ring) paired with a smooth indeterminate Emerald Jade progress bar and localized loading text (via `next-intl` `common.loading` — zero hardcoded UI strings).
   - Support smooth **fade-in and fade-out** via `framer-motion` (`AnimatePresence` + `motion.div`, cubic-bezier `[0.22, 1, 0.36, 1]`).
   - Strictly use the hydration-safe `usePrefersReducedMotion()` hook (`useSyncExternalStore`) — NEVER `framer-motion`'s `useReducedMotion()`.
   - Integrate `FatCatLoader` cleanly across:
     - `src/app/(protected)/loading.tsx`
     - `src/app/sign-in/loading.tsx` (layered over `AnimatedGradientBackground` so `/sign-in` loading never flashes a flat canvas)
     - `src/app/admin/invites/loading.tsx`
     - `src/components/ledger/ledger-view.tsx` (`AnimatePresence mode="wait"` smoothly cross-fading between centered `FatCatLoader` and the transaction list when switching months).
3. **Smooth Seamless Page & Interaction Transitions (`src/components/layout/page-transition.tsx`, `src/components/layout/app-shell.tsx`, `src/components/ledger/mini-summary-widget.tsx`):**
   - Create `PageTransition` (`"use client"`) wrapping `{children}` inside `AppShell`, keyed by `usePathname()`, providing silky fade-in + subtle vertical settle (`opacity: 0, y: 8` → `opacity: 1, y: 0`, ~240ms `[0.22, 1, 0.36, 1]`, disabled cleanly when reduced motion is active).
   - Add an in-flight route navigation feedback overlay in `AppShell`: when tapping a link to a different route (`/` ↔ `/bills` ↔ `/settings`), delay ~140ms before fading in a subtle centered `FatCatLoader` backdrop (prevents flicker on instant cached routes while making real server transitions feel smooth and alive), and fade out cleanly once `pathname` resolves (with a safe timeout fallback so it can never get stuck).
   - Add a smooth `layoutId` active indicator pill on Bottom Nav tabs and smooth `AnimatePresence` fade/expand transition for `MiniSummaryWidget`'s expandable wallet/category details.
4. **Defense-in-Depth Hardening (`src/components/ui/animated-gradient-background.tsx`):**
   - Add strict CSS color token allowlist validation inside `validateGradientConfig` (`/^var\(--[a-z0-9-]+\)$/`, standard hex `#RGB`/`#RGBA`/`#RRGGBB`/`#RRGGBBAA`, `transparent`, `currentColor`) to prevent any future CSS injection risk, plus unit tests.
5. **Unit Tests:**
   - Add Vitest unit tests covering `validateGradientConfig` color allowlist, `FatCatLoader` SSR determinism & reduced-motion safety, and `PageTransition` / navigation transition helpers.
6. **Doc Sync (`secretary`):**
   - Update `docs/team/PROGRESS.md`, `docs/ROADMAP.md`, and `docs/reports/2026-12-01.md` (do NOT touch `docs/team/HANDOFF.md`, `CLAUDE.md`, `TEAM.md`, `README.md`, or `CHANGELOG.md` to guarantee zero merge conflicts with PR #15).

### Out of Scope (Explicit Non-Goals)
- Installing any new npm packages (uses existing `framer-motion` + `lucide-react` + `MaewsaveMark`).
- Phase 2 features (`recurring_rules`, `/api/cron/recurring`, Web Push).
- Any DB schema, API route, auth guard, or backend service modifications.
- Touching `.claude/**`, `.agents/**`, `CLAUDE.md`, `TEAM.md`, `README.md`, `CHANGELOG.md`, or `docs/team/HANDOFF.md` (owned by parallel PR #15).

---

## 2. Dependency Approval Check
- **New npm packages required?** `No` (reuses `framer-motion` already approved & merged in PR #14).

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `dev-frontend` | `docs/DESIGN.md`, `src/app/globals.css`, `src/components/ui/animated-gradient-background.tsx`, `src/components/ui/__tests__/animated-gradient-background.test.ts`, `src/components/ui/fat-cat-loader.tsx`, `src/components/ui/__tests__/fat-cat-loader.test.ts`, `src/components/ui/bottom-sheet.tsx`, `src/components/layout/page-transition.tsx`, `src/components/layout/__tests__/page-transition.test.ts`, `src/components/layout/app-shell.tsx`, `src/components/ledger/ledger-view.tsx`, `src/components/ledger/mini-summary-widget.tsx`, `src/app/(protected)/loading.tsx`, `src/app/sign-in/loading.tsx`, `src/app/admin/invites/loading.tsx` | App-wide Emerald Jade backdrop in `AppShell`, playful animated `FatCatLoader` with fade-in/out across loading boundaries & Ledger month loads, smooth `PageTransition` + route transition indicator + nav active pill, hydration-safe `BottomSheet` body portal for transform/stacking safety, `gradientColors` allowlist hardening, and Vitest tests |
| `secretary` | `docs/team/PROGRESS.md`, `docs/ROADMAP.md`, `docs/reports/2026-12-01.md` | Sync progress baseline, Roadmap P1.6 status, and daily report |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `AppShell` renders one persistent fixed Deep Emerald Jade `AnimatedGradientBackground` behind all authenticated routes (`/`, `/bills`, `/settings`, `/admin/invites`) in both Light & Dark modes without resetting on navigation, while headers/nav/cards/sheets remain solid opaque | Code review + build + QA check |
| AC-2 | `FatCatLoader` renders a centered animated Fat Cat mascot (`MaewsaveMark`) with gentle bounce/wiggle, smooth emerald progress indicator, localized label (zero hardcoded strings), `AnimatePresence` fade-in/fade-out, and hydration-safe `usePrefersReducedMotion()` | Unit tests + code review + QA check |
| AC-3 | All route loading boundaries (`(protected)/loading.tsx`, `sign-in/loading.tsx`, `admin/invites/loading.tsx`) and `LedgerView` month switching smoothly display `FatCatLoader` with fade-in/fade-out transitions | Code review + build + QA check |
| AC-4 | Route switching uses `PageTransition` (`usePathname()` keyed smooth fade + subtle settle) and `AppShell` provides delayed non-flickering in-flight navigation feedback + animated active nav indicator with guaranteed timeout cleanup | Unit tests + code review + QA check |
| AC-5 | `validateGradientConfig` strictly allowlists CSS color tokens (`var(--...)`, hex, `transparent`, `currentColor`) and rejects unsafe CSS injection strings (`url(...)`, `;`, etc.) | Vitest unit tests + `security-auditor` |
| AC-6 | Zero React 19 SSR hydration mismatches (zero `framer-motion` `useReducedMotion` usage; shared `useSyncExternalStore` hook only), zero raw Tailwind palette colors, zero external URLs, 100% TH/EN key parity, and all iOS PWA constraints preserved | `tech-lead` + `qa-reviewer` + `security-auditor` |
| AC-7 | All mechanical gates (`typecheck`, `lint`, `test`, `build`) pass with 0 errors and 0 warnings | Dev Handoff Certificate + Main independent run + GitHub CI |

---

## 5. Non-Negotiable Compliance Checklist
- [x] Money stored & calculated strictly as `BIGINT` / integer satang (untouched)
- [x] `src/domain/` pure TypeScript with 100% unit test coverage (untouched)
- [x] Zero-Trust Auth, Super Admin `404` (`AdminLayout` keeps `requireSuperAdminPageOrNotFound()` outside nested `loading.tsx`), and multi-user isolation preserved
- [x] Strict CSP intact (zero external URLs, zero `dangerouslySetInnerHTML`, strict CSS color allowlist)
- [x] `docs/DESIGN.md` semantic tokens only, 4px/8px grid, `tabular-nums`, `>= 16px` inputs, `>= 44px` tap targets, safe-area insets, all 4 UI states
- [x] TH/EN `messages/{th,en}.json` 100% key parity (zero hardcoded UI strings)
- [x] Public Repo Hygiene: zero PII, secrets, local paths, or unfixed security details

---

## 6. Gate Plan & Sign-Off
1. `boss` requested and approved scope on 2026-12-01.
2. `dev-frontend` implements + commits on `feat/p1-6-app-wide-theme-transitions` + returns **Handoff Certificate**.
3. Main runs independent mechanical gates (`typecheck`, `lint`, `test`, `build`).
4. `tech-lead` reviews diff against Contract → returns `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P1_6-review.md`).
5. `qa-reviewer` ∥ `security-auditor` audit in parallel → 0 `CRITICAL`/`HIGH`/`MEDIUM`.
6. `secretary` updates `docs/team/PROGRESS.md`, `docs/ROADMAP.md`, `docs/reports/2026-12-01.md`.
7. Main re-runs all mechanical gates, verifies clean `git status`, pushes branch, opens PR #16, confirms CI green on both PR #15 & PR #16 → **STOP** for `boss` review and merge.
