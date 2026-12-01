# Tech Lead Review Report — `P1_6`

- **Verdict:** `APPROVE WITH NOTES`
- **Contract Reviewed:** `docs/contracts/P1_6_CONTRACT.md` *(amended in `d31aa1d`)*
- **Branch:** `feat/p1-6-app-wide-theme-transitions`
- **Commit Reviewed:** `a3f0521` *(full range `222404b..a3f0521`)*
- **Review Rounds:** 2 (Round 1 `REQUEST CHANGES` at `bfd7cb2` → remediated in `a3f0521` → Round 2 `APPROVE WITH NOTES`)

---

## `CRITICAL`
None.

## `HIGH`
None. *(Round 1 `HIGH` stacking-context trap in `AppShell` verified resolved in `a3f0521`.)*

## `MEDIUM`
None. *(Round 1 `MEDIUM` `PageTransition` containing-block issue on `/?compose=1` verified resolved via hydration-safe `BottomSheet` body portal in `a3f0521`.)*

## `LOW / NOTES` *(Non-blocking)*
1. **120Hz ProMotion frame-rate scaling in `AnimatedGradientBackground`:**
   - Carried forward from `P1_5`: `src/components/ui/animated-gradient-background.tsx:288-312` steps by fixed `animationSpeed` per `requestAnimationFrame` callback rather than delta-time (`dt`). Compliant with the existing API.

## `PASS`
- **Stacking Context & Portal Remediation (`a3f0521`):**
  - `src/components/layout/app-shell.tsx:148-196` moves the persistent fixed `AnimatedGradientBackground` to `-z-10` inside `relative isolate` and removes `z-10` from `<main className="relative ...">`, ensuring `LedgerView` toast (`z-30`) and portaled `BottomSheet` (`z-50`) layer cleanly above `<header>`/`<nav>` (`z-20`).
  - `src/components/ui/bottom-sheet.tsx:24-42, 66-100, 145-202` portals `BottomSheet` to `document.body` behind a hydration-safe `useIsHydrated()` (`useSyncExternalStore`) guard with `[open, isHydrated]` in `useEffect`, verified by `src/components/ui/__tests__/bottom-sheet.test.tsx`.
  - `src/components/ui/fat-cat-loader.tsx`, `src/app/sign-in/loading.tsx`, `src/app/(protected)/loading.tsx`, and `src/app/admin/invites/loading.tsx` resolve duplicate `min-h-dvh`/safe-area padding and `min-h-*` cascade collisions via explicit `size="tall"` + `CUSTOM_MIN_HEIGHT_PATTERN`.
- **Contract, Scope & PR #15 Isolation:** Zero overlap with PR #15 files, zero new npm packages, zero DB/API/domain/auth changes, and `AdminLayout` preserves `requireSuperAdminPageOrNotFound()` above `admin/invites/loading.tsx`.
- **React 19 SSR Safety, Security & Design System:** Zero `framer-motion` `useReducedMotion` imports across `src/`; shared `usePrefersReducedMotion()` used everywhere; `isAllowedGradientColor` / `validateGradientConfig` strictly allowlist CSS color tokens; zero raw Tailwind palette colors, zero `backdrop-blur`, zero hardcoded UI strings, zero external URLs/PII/secrets.
- **Mechanical Gates Verified at `a3f0521`:** `typecheck` PASS (0 errors), `lint` PASS (0 errors, 0 warnings), `test` PASS (31 files, 172 tests), `build` PASS.
