# Tech Lead Review Report — `P1_5`

- **Verdict:** `APPROVE WITH NOTES`
- **Contract Reviewed:** `docs/contracts/P1_5_CONTRACT.md`
- **Branch:** `feat/p1-5-ambient-ui-polish`
- **Commit Reviewed:** `fe10eaf` (full branch range `b00bfea..fe10eaf`)
- **Review Rounds:** 2 (Round 1 `REQUEST CHANGES` at `f7f6c71` → remediated in `fe10eaf` → Round 2 `APPROVE WITH NOTES`)

---

## `CRITICAL`
None.

## `HIGH`
None. *(Round 1 `HIGH` SSR hydration mismatch finding on `prefers-reduced-motion: reduce` verified resolved in `fe10eaf`.)*

## `MEDIUM`
None.

## `LOW / NOTES` *(Non-blocking)*
1. **Refresh-rate independence on 120Hz ProMotion iOS displays:**
   - `src/components/ui/animated-gradient-background.tsx:270-287`: `startGradientBreathingLoop` steps by a fixed `animationSpeed` per `requestAnimationFrame` callback, so breathing cycles run 2x faster on 120Hz displays than 60Hz displays. Compliant with the Contract prop API (`animationSpeed` per frame); delta-time (`dt`) normalization can be considered in a future polish pass if needed.
2. **Pre-existing Light Mode token contrast values:**
   - `src/app/globals.css:10-18, 29-33`: Computed WCAG 2.1 contrast on Ledger Hero Card in Light Mode is `16.07:1` (`--text-primary` on `--hero-ambient-base`), `6.84:1` (`--text-secondary`), `4.66:1` (`--status-expense` on `--hero-ambient-glow-2`), `4.99:1` (`--status-transfer`), and `3.64:1` (`--status-income`, vs `3.77:1` on solid `#FFFFFF`). Dark Mode Hero contrast is `13.64:1` (`--text-primary`), `5.91:1` (`--text-secondary`), `8.74:1` (`--status-income`), `6.07:1` (`--status-expense`), and `6.61:1` (`--status-transfer`).

## `PASS`
- **Hydration-Safe Reduced Motion Remediation:** `src/components/ui/animated-gradient-background.tsx:81-117, 323`, `src/components/auth/sign-in-ambient-shell.tsx:7, 27`, and `src/components/ledger/mini-summary-widget.tsx:19, 66` all use the shared `usePrefersReducedMotion()` hook backed solely by `useSyncExternalStore` (`getServerSnapshot` always returns `false`), preventing React 19 SSR hydration mismatches while reacting live to `matchMedia` changes and suppressing `requestAnimationFrame` when reduced motion is active. Verified by `src/components/ui/__tests__/animated-gradient-background.test.ts:86-148`.
- **Stacking Context & Hot-Path Guards:** `isolate` added on `<main>` (`sign-in-ambient-shell.tsx:30`) and `<motion.section>` (`mini-summary-widget.tsx:88`); finite assertions and `>= 0` radial clamping added in `animated-gradient-background.tsx:119-251`; `backgroundImage` used instead of `background` shorthand (`lines 341, 373`).
- **Contract & Scope Fidelity (AC-1 – AC-8):**
  - `.github/dependabot.yml` sets `open-pull-requests-limit: 0` for both `npm` and `github-actions`.
  - `.github/workflows/codeql.yml` pins both `github/codeql-action/init` and `analyze` to exact SHA `915412ff23e8b7659517e607487dbeae018f2934` (`v4.39.5`) with `persist-credentials: false`.
  - `package.json` & `package-lock.json` cleanly consolidate Dependabot bumps and approved `framer-motion` (`^14.14.0`) with `@lottiefiles/dotlottie-react` absent and `npm audit` = `0` vulnerabilities.
  - `src/app/sign-in/page.tsx` remains an `async` Server Component (`force-dynamic`); `MiniSummaryWidget` preserves all ledger/billing functionality, `tabular-nums`, and solid opaque credit card cards.
  - Zero DB queries/domain logic in components, zero `any`/`@ts-ignore`/`@ts-expect-error`, zero raw Tailwind palette colors, zero external asset URLs, zero PII/secrets/local paths, 100% TH/EN `messages/{th,en}.json` key parity.
- **Mechanical Gates Verified at `fe10eaf`:** `typecheck` PASS (0 errors), `lint` PASS (0 errors, 0 warnings), `test` PASS (28 files, 158 tests), `build` PASS, `npm audit` PASS (0 vulnerabilities).
