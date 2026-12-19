# QA Verification Report — `P4_9` (`chore/p4-9-release-prep-hygiene`)

- **Verdict:** `PASS`
- **Role:** `qa-reviewer`
- **Branch / Commit Audited:** `chore/p4-9-release-prep-hygiene` @ `fdb88cf` (diffed against `main` @ `e53ec08`; Tech Lead review at `docs/reviews/P4_9-review.md`)
- **Contract:** `docs/contracts/P4_9_CONTRACT.md` (`AC-1` through `AC-5`)

---

## CRITICAL
None.

## HIGH
None.

## MEDIUM
None.

---

## LOW
1. **Static hygiene test regex precision (`src/components/__tests__/client-fetch-hygiene.test.ts:44`):** `/^encodeURIComponent\(.+\)$/` would accept nested parentheses or multi-part expressions if introduced later; tightening to `/^encodeURIComponent\([^()]+\)$/` is an optional future refinement. All 13 inspected `/api/` template interpolations in `src/components/**` are single-argument `encodeURIComponent(...)` calls.
2. **SSR attribute assertion scoping (`src/components/ledger/__tests__/ledger-view.test.tsx:735`):** `expect(defaultEnHtml).toContain('maxLength="120"')` checks the full rendered string, while `src/components/__tests__/client-fetch-hygiene.test.ts:61-63` enforces `id="ledger-search"` proximity to `maxLength={120}` directly against source.
3. **Minor documentation phrasing (`README.md:11`, `README.md:72-88`):** `"offline-ready PWA manifest/icons"` (`README.md:11`) can optionally be clarified as `"installable PWA manifest/icons and Web Push service worker"` in a later pass, and minor local helper scripts (`test:watch`, `db:studio` in `package.json:12,18`) are omitted from the primary scripts table. All 13 documented scripts match `package.json` accurately.

---

## PASS

### 1. Contract Acceptance Criteria (`AC-1` – `AC-5`)
- **`AC-1` Dependabot Alert #2 (`minimatch` Patch) & Dependency Discipline (`package-lock.json`, `package.json`):**
  - `package.json` is completely untouched (`"version": "0.1.0"`, zero new packages added, zero `overrides` changes).
  - `package-lock.json` updates `@typescript-eslint/typescript-estree`'s transitive `minimatch` from `11.0.9` to `11.0.19` (and `@isaacs/nonrecursive-glob-match` from `1.1.0` to `1.1.9`).
  - `npm ls minimatch --all` confirms zero `11.0.9` instances remain (`@typescript-eslint/typescript-estree@8.74.0` resolves `minimatch@11.0.19`; `eslint@9.39.5` and `eslint-config-next@16.4.6` plugins remain on `minimatch@3.1.5`).
  - `npm audit` and `npm audit --audit-level=high` both report `found 0 vulnerabilities` and exit `0`.
- **`AC-2` `CHANGELOG.md` & `.env.example` Parity (`CHANGELOG.md`, `.env.example`, `src/lib/env.ts`):**
  - `CHANGELOG.md:6-31` documents `P4_1` through `P4_9` accurately under `## [Unreleased]` (`Added`, `Changed`, `Fixed`, `Security`) in clean public English Keep a Changelog format, matching shipped packages (`@better-auth/passkey` `^1.7.29`, `@playwright/test` `^1.65.2`, `unpdf` `^2.2.3`) and `DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"` (`src/services/ai-parser.ts:30`).
  - `.env.example:33-34` includes optional `GEMINI_MODEL=""` (`# Optional Gemini model override (defaults to "gemini-3.5-flash-lite")`), matching `optionalGeminiModel` in `src/lib/env.ts:73-83,139` with zero real credentials or production URLs.
- **`AC-3` Client Defense-in-Depth Hygiene (`src/components/**` + Vitest assertions):**
  - Every dynamic ID path segment in client `fetch(...)` calls is wrapped with `encodeURIComponent(...)`:
    - `src/components/ledger/ledger-view.tsx:619,762,893` (`/api/transactions/${encodeURIComponent(...)}`, alongside query param at `line 487`)
    - `src/components/bills/bills-view.tsx:225` (`/api/recurring/${encodeURIComponent(rule.id)}/mark-paid`)
    - `src/components/bills/recurring-rule-sheet.tsx:211,244` (`/api/recurring/${encodeURIComponent(editingRule.id)}`)
    - `src/components/settings/wallets-manager.tsx:165,206,238` (`/api/wallets/${encodeURIComponent(...)}`)
    - `src/components/settings/categories-manager.tsx:129,177` (`/api/categories/${encodeURIComponent(...)}`)
    - `src/components/admin/invites-manager.tsx:159` (already using `encodeURIComponent(id)`)
  - `src/components/ledger/ledger-view.tsx:1200` enforces `maxLength={120}` on `#ledger-search`.
  - `src/components/bills/recurring-rule-sheet.tsx:181-187` enforces `!Number.isInteger(billingMonth) || billingMonth < 1 || billingMonth > 12`.
  - `src/components/__tests__/client-fetch-hygiene.test.ts` (`3/3` tests) and `src/components/ledger/__tests__/ledger-view.test.tsx` (`9/9` tests) verify all three invariants.
- **`AC-4` Public `README.md` & `docs/ROADMAP.md` Sync (`README.md`, `docs/ROADMAP.md`):**
  - `README.md:1-96` is written in clean, concise public English reflecting shipped Phases 0–4 and `P4_1`–`P4_8` features, updated tech stack, setup instructions, and scripts table, with zero internal agent instructions, workflow governance notes, or internal versioning rules.
  - `docs/ROADMAP.md:85` updates the Phase 4 DoD line from pre-merge status to `DoD (Merged: PR #23 727a26c)` while preserving all core specification content.
- **`AC-5` Quality, Design System, i18n, iOS PWA & Public Repo Hygiene:**
  - Zero new raw Tailwind palette colors, zero `any`/`@ts-ignore`/`@ts-expect-error`, zero hardcoded UI strings (`messages/en.json` and `messages/th.json` untouched with 100% key parity verified by `src/i18n/__tests__/messages.test.ts`), zero PII, and zero local filesystem paths in tracked diffs.

---

## Independent Verification Gate Results
- `npm ls minimatch --all`: **PASS** (zero `11.0.9` instances; `@typescript-eslint/typescript-estree` resolves `11.0.19`; `eslint` resolves `3.1.5`)
- `npm audit` & `npm audit --audit-level=high`: **PASS** (`found 0 vulnerabilities`)
- `npm run typecheck` (`next typegen && tsc --noEmit`): **PASS** (`0` errors)
- `npm run lint` (`eslint .`): **PASS** (`0` errors, `0` warnings)
- `npm run test` (`vitest run`): **PASS** (`64` test files passed, `431` tests passed)
- `npm run build` (`next build`): **PASS** (Next.js `16.4.6` Turbopack, `16/16` static pages, `28` routes)
- `npx playwright test --grep-invert "@requires-db"`: **PASS** (`8/8` DB-free mobile E2E tests passed on `iphone-15-chromium`)
