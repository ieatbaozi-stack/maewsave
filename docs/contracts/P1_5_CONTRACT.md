# Contract: `P1_5` — Ambient Brand Gradient UI Polish & Dependabot Hygiene

- **Status:** `APPROVED` *(explicitly approved by `boss` on 2026-12-01 for Dependabot security-only policy, Emerald Jade Dark/Light ambient UI on Sign-In + Ledger Hero, and `framer-motion` installation)*
- **Roadmap Alignment:** `docs/ROADMAP.md` — Phase 1.5 (inserted between Phase 1 and Phase 2 per `boss` request)
- **Branch:** `feat/p1-5-ambient-ui-polish`
- **Owner (Orchestrator):** Main
- **Assigned Roles:**
  - [ ] `architect`
  - [ ] `dev-backend`
  - [x] `dev-frontend`
  - [x] `ops-release`
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor`
  - [x] `secretary`

---

## 1. Goal & Scope
**Goal:** Elevate `maewsave`'s visual polish with a brand-aligned Emerald Jade animated radial gradient (`AnimatedGradientBackground`) on the Sign-In screen and Ledger Hero Summary Card (supporting both Light and Dark modes with iOS PWA performance safety), while silencing Dependabot version-PR spam and consolidating pending PR #7–#13 updates into one verified PR.

### In Scope
1. **Dependabot & Dependency Hygiene (`ops-release`):**
   - Update `.github/dependabot.yml` to set `open-pull-requests-limit: 0` for both `npm` and `github-actions` ecosystems (disables noisy version-update PRs while preserving GitHub Dependabot Security Updates for real CVEs).
   - Update `.github/workflows/codeql.yml` to pin BOTH `github/codeql-action/init` and `github/codeql-action/analyze` together to `@915412ff23e8b7659517e607487dbeae018f2934 # v4.39.5` (resolving the init/analyze mismatch in Dependabot PRs #7 and #8).
   - Update pending npm dependencies from Dependabot PRs #9–#13 in `package.json` and `package-lock.json`:
     - `better-auth`: `^1.7.28`
     - `lucide-react`: `^1.83.0`
     - `vitest`: `^5.1.2`
     - `@types/react`: `^19.3.3`
     - `@types/node`: `^22.20.7`
   - Install `framer-motion` (explicitly approved by `boss`), ensuring clean React 19 / Next.js 16 compatibility and `0` npm audit vulnerabilities.
2. **Ambient Brand Gradient UI Polish (`dev-frontend`):**
   - Amend `docs/DESIGN.md` to officially document the controlled **Ambient Brand Gradient** allowance (restricted to Sign-In backdrop and Ledger Hero Summary Card using semantic brand tokens, supporting Light & Dark modes, respecting `prefers-reduced-motion`, while keeping all list cards/sheets solid opaque).
   - Add semantic ambient gradient CSS custom properties in `src/app/globals.css` for both `:root` (Light Mode — warm crisp canvas + soft emerald/jade glow) and `.dark` (Dark Mode — deep obsidian canvas + rich emerald jade ambient glow), keeping zero raw hardcoded Tailwind palette colors inside components.
   - Create `src/components/ui/animated-gradient-background.tsx` (`"use client"`):
     - Cleanly integrates the requested `AnimatedGradientBackground` API (`startingGap`, `Breathing`, `gradientColors`, `gradientStops`, `animationSpeed`, `breathingRange`, `containerStyle`, `containerClassName`, `topOffset`) with strict TypeScript.
     - Defaults to `maewsave` semantic brand gradient variables (adapts seamlessly to Light & Dark modes without hardcoded rainbow defaults breaking Light mode).
     - Fixes the source snippet's battery/CPU bug: does NOT spin `requestAnimationFrame` continuously when `Breathing` is `false` or when `prefers-reduced-motion: reduce` is active (renders the static radial gradient once and stops), and cleans up listeners/animation frames cleanly on unmount.
     - Uses `framer-motion` (`motion.div` + `useReducedMotion`) for smooth entrance animation.
     - Validates `gradientColors.length === gradientStops.length` safely.
   - Upgrade **Sign-In page** (`src/app/sign-in/page.tsx` + lightweight client wrapper if needed for entrance motion):
     - Full-viewport ambient Emerald Jade `AnimatedGradientBackground` backdrop (`Breathing={true}`, subtle and calm).
     - Polished entrance animation for the Fat Cat mark (`MaewsaveMark`) and Sign-In card while preserving 100% of existing auth flows (Google OAuth, Email OTP, `#invite=` hash gate, theme/language preferences, safe-area padding, `>= 16px` inputs, `>= 44px` tap targets).
   - Upgrade **Ledger Hero Summary Card** (`src/components/ledger/mini-summary-widget.tsx`):
     - Subtle ambient Emerald Jade `AnimatedGradientBackground` layer behind the top Hero Summary section (clipped cleanly inside `rounded-2xl overflow-hidden` with `pointer-events-none` and `aria-hidden="true"`).
     - Preserves crisp contrast in both Light and Dark modes, strict `tabular-nums` for all monetary values/dates/percentages, and all 4 UI states (Loading skeleton, Empty, Error, Optimistic updates) without breaking any existing interaction or test.
   - Add Vitest unit tests covering `AnimatedGradientBackground` (mismatch validation, static render without rAF loop when `Breathing={false}`, reduced-motion guard, custom stops/colors, cleanup on unmount).
3. **Documentation Sync (`secretary`):**
   - Update `docs/team/PROGRESS.md`, `docs/ROADMAP.md` (sync completed checkboxes for Phase 0–1 and record Phase 1.5), and `docs/reports/2026-12-01.md`.

### Out of Scope (Explicit Non-Goals)
- Installing `@lottiefiles/dotlottie-react` or fetching external animations from `lottie.host` (explicitly excluded for Strict CSP compliance and brand cohesion).
- Phase 2 features (`recurring_rules`, `/api/cron/recurring`, Web Push).
- Any database schema, Drizzle migration, API route, or authentication logic changes.
- Translucent glassmorphism (`backdrop-blur` / layered `rgba`) on scrolling transaction lists or bottom sheets.

---

## 2. Dependency Approval Check
- **New npm packages required?** `Yes`
  - `framer-motion` (MIT License) — Explicitly approved by `boss` on 2026-12-01 for `AnimatedGradientBackground` entrance motion and future Phase 2–3 UI micro-interactions.
  - `@lottiefiles/dotlottie-react` — **Explicitly rejected** (third-party external fetch conflicts with Strict CSP `connect-src 'self'`).
- **Existing dependency updates (consolidating Dependabot PRs #7–#13):**
  - `better-auth` `^1.7.28`, `lucide-react` `^1.83.0`, `vitest` `^5.1.2`, `@types/react` `^19.3.3`, `@types/node` `^22.20.7`, `github/codeql-action/{init,analyze}` `@915412ff23e8b7659517e607487dbeae018f2934` (`v4.39.5`).

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `ops-release` | `.github/dependabot.yml`, `.github/workflows/codeql.yml`, `package.json`, `package-lock.json` | Silence Dependabot version PRs (`open-pull-requests-limit: 0`), pin CodeQL `init`+`analyze` together to `v4.39.5`, update the 5 npm packages from PR #9–#13, install approved `framer-motion`, verify `npm audit` and all gates |
| `dev-frontend` | `docs/DESIGN.md`, `src/app/globals.css`, `src/components/ui/animated-gradient-background.tsx`, `src/components/ui/__tests__/animated-gradient-background.test.ts` (or `.tsx`), `src/components/auth/sign-in-ambient-shell.tsx` (optional client wrapper), `src/app/sign-in/page.tsx`, `src/components/ledger/mini-summary-widget.tsx` | Document Ambient Brand Gradient in `docs/DESIGN.md`, define semantic gradient CSS tokens in `globals.css`, build & test `AnimatedGradientBackground`, integrate on Sign-In & Ledger Hero Summary Card (Dark + Light, `prefers-reduced-motion`, iOS PWA compliant) |
| `secretary` | `docs/team/PROGRESS.md`, `docs/ROADMAP.md`, `docs/reports/2026-12-01.md` | Sync progress baseline, Roadmap Phase 0–1 + P1.5 status, and daily report |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `.github/dependabot.yml` sets `open-pull-requests-limit: 0` for both `npm` and `github-actions` so version PR spam stops while Security Updates remain enabled | File inspection (`tech-lead` + `security-auditor`) |
| AC-2 | `.github/workflows/codeql.yml` pins both `github/codeql-action/init` and `analyze` to exact SHA `915412ff23e8b7659517e607487dbeae018f2934` (`v4.39.5`) | File inspection + GitHub Actions CodeQL check green |
| AC-3 | Pending npm bumps (`better-auth`, `lucide-react`, `vitest`, `@types/react`, `@types/node`) and approved `framer-motion` are cleanly installed with `npm audit` = 0 vulnerabilities | `package.json`, `npm audit`, `npm run typecheck/lint/test/build` |
| AC-4 | `src/components/ui/animated-gradient-background.tsx` supports all requested props, defaults to `maewsave` semantic Emerald Jade tokens (Light & Dark), validates `gradientColors.length === gradientStops.length`, respects `prefers-reduced-motion`, and never loops `requestAnimationFrame` when `Breathing={false}` | Vitest unit tests + code review |
| AC-5 | Sign-In page (`/sign-in`) renders full-screen ambient Emerald Jade gradient with smooth entrance and intact auth/invite/preferences flows in Light & Dark modes | Code review + build + QA verification |
| AC-6 | Ledger Hero Summary Card (`MiniSummaryWidget`) renders subtle ambient Emerald Jade gradient with high-contrast `tabular-nums` figures, intact month navigation, expandable breakdown, credit card cycles, and Loading/Empty/Error states | Code review + Vitest + build + QA verification |
| AC-7 | Strict CSP (`connect-src 'self'`, `script-src 'self'`) remains completely intact with zero external asset URLs, zero raw Tailwind palette colors, zero hardcoded UI strings, and 100% TH/EN key parity | `security-auditor` + `qa-reviewer` |
| AC-8 | All mechanical gates (`typecheck`, `lint`, `test`, `build`) pass with 0 errors and 0 warnings | Dev Handoff Certificates + Main independent run + GitHub CI |

---

## 5. Non-Negotiable Compliance Checklist
- [x] Money stored & calculated strictly as `BIGINT` / integer satang (zero floats) — untouched / preserved
- [x] `src/domain/` pure TypeScript with 100% unit test coverage — untouched / preserved
- [x] Neon HTTP driver compatible (no interactive `db.transaction()`) — untouched / preserved
- [x] Zero-Trust `session.userId` scoping, Origin CSRF, DB rate limiting, Zod validation — untouched / preserved
- [x] Zero-File Storage & Strict CSP — zero external URLs (`lottie.host` excluded)
- [x] `docs/DESIGN.md` semantic tokens only, 4px/8px grid, `tabular-nums`, `>= 16px` inputs, `>= 44px` tap targets, all 4 UI states
- [x] TH/EN `messages/{th,en}.json` 100% key parity (zero hardcoded UI strings)
- [x] Public Repo Hygiene: zero PII, secrets, local paths, real names, or real bank/insurance brand names

---

## 6. Gate Plan & Sign-Off
1. `boss` approved scope, Dependabot policy, UI direction, and `framer-motion` on 2026-12-01.
2. `ops-release` updates `.github/**` and dependencies + returns **Handoff Certificate**.
3. `dev-frontend` implements ambient UI polish + tests + returns **Handoff Certificate**.
4. Main runs mechanical checks independently (`typecheck`, `lint`, `test`, `build`).
5. `tech-lead` reviews diff against this Contract → returns `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P1_5-review.md`).
6. `qa-reviewer` ∥ `security-auditor` audit in parallel → 0 `CRITICAL`/`HIGH`/`MEDIUM`.
7. `secretary` syncs `docs/team/PROGRESS.md`, `docs/ROADMAP.md`, `docs/reports/2026-12-01.md`.
8. Main re-runs all mechanical gates, verifies clean `git status`, pushes `feat/p1-5-ambient-ui-polish`, opens 1 clean PR, confirms CI green → **STOP** for `boss` review and merge.
