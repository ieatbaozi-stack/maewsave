# Contract: `P4_9` — Release Prep, Dependabot Alert #2 Patch, Docs Sync & Client Hygiene

- **Status:** `APPROVED` *(explicitly authorized by `boss` on 2026-12-20 as Round 3 of the approved 1->2->3 sequence)*
- **Roadmap Alignment:** Post-Phase 4 Supply-Chain Security Hygiene, Release Readiness & Public Repo Polish (`TEAM.md` §2, `AGENTS.md` §4–5)
- **Branch:** `chore/p4-9-release-prep-hygiene` (branched from `main` @ `e53ec08`)
- **Owner (Orchestrator):** Main
- **Assigned Roles:**
  - [ ] `architect` *(no schema or architecture change)*
  - [ ] `dev-backend` *(no DB, migration, API, domain, or service changes)*
  - [x] `ops-release` *(Dependabot Alert #2 `minimatch` patch, `CHANGELOG.md` sync, `.env.example` parity)*
  - [x] `dev-frontend` *(uniform `encodeURIComponent` on client dynamic API route segments, `#ledger-search` `maxLength`, `billingMonth` integer guard)*
  - [x] `tech-lead` *(Mandatory Code Review Gate)*
  - [x] `qa-reviewer`
  - [x] `security-auditor` *(AppSec & supply-chain/hygiene audit)*
  - [x] `secretary` *(`README.md` public feature/scripts sync, `docs/ROADMAP.md` Phase 4 merged-status sync, `PROGRESS.md`, `HANDOFF.md`, `docs/reports/2026-12-20.md`)*

---

## 1. Goal & Scope
**Goal:** Bring the public repository to 0 open Dependabot security alerts, synchronize `CHANGELOG.md`, `README.md`, `docs/ROADMAP.md`, and `.env.example` with all shipped Phase 0–4 and `P4_1`–`P4_8` capabilities (ready for `boss` to tag the next SemVer release manually), and close remaining client-side defense-in-depth notes uniformly across UI components.

### In Scope
1. **Dependabot Alert #2 (`minimatch` >= `11.0.10`) Patch (`ops-release` — `package-lock.json` / `package.json` if needed):**
   - Resolve GitHub Dependabot Security Alert #2 on transitive devDependency `minimatch@11.0.9` (pulled via `eslint-config-next -> typescript-eslint -> @typescript-eslint/typescript-estree`) to `>= 11.0.10` WITHOUT adding any new npm packages.
   - Prefer clean lockfile update (`npm update minimatch`); if npm does not lift `minimatch@11.0.9` automatically, add a narrowly scoped `overrides` entry in `package.json` (`"@typescript-eslint/typescript-estree": { "minimatch": "^11.0.10" }`) so `minimatch@3.x` consumers (`eslint`) are untouched.
   - Verify `npm ls minimatch --all` shows zero `11.0.9` instances and `npm audit` reports `0 vulnerabilities` (and `npm audit --audit-level=high` exits `0`).
   - Do NOT bump `package.json` `version`, do NOT create git tags, and do NOT publish releases (`boss` controls all releases/tags).

2. **Changelog & Environment Template Sync (`ops-release` — `CHANGELOG.md`, `.env.example`):**
   - Update `CHANGELOG.md` `[Unreleased]` section (Keep a Changelog format, clean English, zero internal agent instructions or granular internal versioning rules) to accurately capture all shipped enhancements from `P4_1` through `P4_8`:
     - `P4_1`: Neon DB batch ownership validation & single-batch Settings reads, Passkey UX polish.
     - `P4_2` & Amendment: iPhone WebP/HEIC/HEIF slip & statement upload support, Gemini 3.5 Flash-Lite migration (`GEMINI_MODEL` env), sanitized upstream diagnostics.
     - `P4_3`: Credit card bill payment & inbound transfer reconciliation (`INBOUND`/`OUTBOUND` counterparty pickers).
     - `P4_4`: 13 bilingual starter categories & `REFUND` (split-bill / expense offset) tracking.
     - `P4_5`: iOS `BottomSheet` horizontal scroll lock, WebKit date containment, solid-surface responsive UI polish.
     - `P4_6`: Prominent uncategorized transaction highlighting & 1-tap triage filter, normalized iOS `SelectField`/`DateField`, elevated `TransactionSheet` with Hero Amount and 1-tap Wallet/Category radio pickers.
     - `P4_7`: Ledger search, unified Category filter, flicker-free `Save & Next` uncategorized triage, `QuickInputBar` polish.
     - `P4_8`: Pure `BigInt` monthly recurring burn summary card on `/bills`, elevated `RecurringRuleSheet`, shared WAI-ARIA radio-group keyboard helper.
     - `P4_9`: Transitive `minimatch` security patch (`>= 11.0.10`), `.env.example` parity, client URL segment encoding hygiene.
   - Update `.env.example` to include optional `GEMINI_MODEL=""` under the AI Engine section (matching `src/lib/env.ts` 100%, zero real keys or production URLs).

3. **Client Defense-in-Depth Hygiene (`dev-frontend` — `src/components/**` + tests):**
   - Wrap all dynamic ID path segments in client `fetch(...)` URLs with `encodeURIComponent(...)` uniformly across:
     - `src/components/ledger/ledger-view.tsx` (`/api/transactions/${encodeURIComponent(...)}`)
     - `src/components/bills/bills-view.tsx` (`/api/recurring/${encodeURIComponent(rule.id)}/mark-paid`)
     - `src/components/bills/recurring-rule-sheet.tsx` (`/api/recurring/${encodeURIComponent(editingRule.id)}`)
     - `src/components/settings/wallets-manager.tsx` (`/api/wallets/${encodeURIComponent(...)}`)
     - `src/components/settings/categories-manager.tsx` (`/api/categories/${encodeURIComponent(...)}`)
   - Add `maxLength={120}` to `#ledger-search` in `src/components/ledger/ledger-view.tsx` (matching `#tx-merchant` and closing `security-auditor` `P4_7` `LOW-1`).
   - Add `!Number.isInteger(billingMonth)` guard to `billingMonth` validation in `src/components/bills/recurring-rule-sheet.tsx` (closing `tech-lead`/`security-auditor` `P4_8` `LOW`).
   - Add targeted unit assertions verifying `#ledger-search` `maxLength={120}` and `encodeURIComponent` usage cleanly without breaking existing tests.

4. **Public `README.md` & `docs/ROADMAP.md` Sync (`secretary` — `README.md`, `docs/ROADMAP.md`, `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/reports/2026-12-20.md`):**
   - Refresh `README.md` in clean, concise public English focused strictly on what `maewsave` does today (Phases 0–4 + `P4_1`–`P4_8`: invite-only passwordless auth + Passkey/Face ID, Core Ledger + `REFUND` + Search/Triage, AI Quick Input & RAM-only Statement Reconciliation, Smart Recurring Bills + Monthly Burn Summary + iOS Web Push, bilingual TH/EN + Light/Dark iOS PWA), updated Tech Stack, setup steps, and full Available Scripts table (including `test:e2e`, `db:check`, `security:pentest`). Strictly ZERO personal agent instructions, internal governance notes, or internal versioning policies in `README.md`.
   - Update `docs/ROADMAP.md` Phase 4 DoD line to accurately reflect merged PR #23 (`727a26c`) instead of pre-merge branch status (leaving all core spec text intact).
   - Sync `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, and `docs/reports/2026-12-20.md` with `P4_8` merged (`e53ec08`) and `P4_9` Ready for PR.

### Out of Scope (Explicit Non-Goals)
- Installing any new npm packages.
- Modifying DB schema, migrations, API routes, domain logic, or `messages/{th,en}.json`.
- Bumping `package.json` `version`, creating git tags, or publishing GitHub Releases (`boss` executes releases manually).

---

## 2. Dependency Approval Check
- **New npm packages required?** `No` (transitive security patch `minimatch >= 11.0.10` only — explicitly approved by `boss` as Round 3).

---

## 3. File Ownership & Implementation Plan
| Role | Target Files / Modules | Summary of Work |
|---|---|---|
| `ops-release` | `package-lock.json` (+ `package.json` `overrides` only if required), `CHANGELOG.md`, `.env.example` | Patch transitive `minimatch` to `>= 11.0.10` (`npm audit` = 0), sync `CHANGELOG.md` `[Unreleased]` for `P4_1`–`P4_9`, add optional `GEMINI_MODEL=""` to `.env.example` |
| `dev-frontend` | `src/components/ledger/ledger-view.tsx`, `src/components/bills/{bills-view,recurring-rule-sheet}.tsx`, `src/components/settings/{wallets-manager,categories-manager}.tsx`, and Vitest assertions | Apply `encodeURIComponent(...)` to all dynamic client fetch IDs, add `maxLength={120}` to `#ledger-search`, harden `billingMonth` integer check |
| `secretary` | `README.md`, `docs/ROADMAP.md`, `docs/team/PROGRESS.md`, `docs/team/HANDOFF.md`, `docs/reports/2026-12-20.md` | Refresh public `README.md`, mark Phase 4 merged in `ROADMAP.md`, sync `P4_9` progress/handoff/report |

---

## 4. Acceptance Criteria (Testable)
| ID | Acceptance Criterion | Verification Method |
|---|---|---|
| AC-1 | `npm ls minimatch --all` contains zero `11.0.9` instances (`@typescript-eslint/typescript-estree` resolves `minimatch >= 11.0.10`), `npm audit` reports `0 vulnerabilities`, and zero new packages are added | `ops-release` + Main + `security-auditor` + GitHub CI |
| AC-2 | `CHANGELOG.md` accurately documents `P4_1`–`P4_9` under `[Unreleased]` in clean English Keep a Changelog format (with `package.json` `version` untouched), and `.env.example` includes optional `GEMINI_MODEL=""` matching `src/lib/env.ts` | `tech-lead` + `qa-reviewer` |
| AC-3 | All dynamic client `fetch(...)` ID segments across Ledger, Bills, Wallets, and Categories use `encodeURIComponent(...)`, `#ledger-search` enforces `maxLength={120}`, and `RecurringRuleSheet` checks `Number.isInteger(billingMonth)` | Unit tests + `tech-lead` + `security-auditor` |
| AC-4 | `README.md` accurately reflects all shipped features & scripts in clean public English (zero internal agent/workflow/versioning rules), and `docs/ROADMAP.md` Phase 4 DoD reflects merged PR #23 (`727a26c`) | `tech-lead` + `qa-reviewer` + `security-auditor` |
| AC-5 | All mechanical gates (`typecheck`, `lint`, `test`, `build`, `npm audit`, DB-free Playwright Mobile E2E) and GitHub CI (`Typecheck, Lint & Unit Tests`, `Playwright Mobile E2E`, `Gitleaks`, `CodeQL`, `Vercel`) pass green | Main, `tech-lead`, `qa-reviewer`, `security-auditor`, GitHub CI |

---

## 5. Gate Plan & Sign-Off
1. Contract `P4_9_CONTRACT.md` approved per `boss` 1->2->3 authorization on `2026-12-20`.
2. `ops-release` patches `minimatch`, syncs `CHANGELOG.md` + `.env.example`, and returns a Handoff Certificate.
3. `dev-frontend` applies client URL encoding hygiene, `#ledger-search` `maxLength={120}`, and `billingMonth` guard + tests, returning a Handoff Certificate.
4. `secretary` updates `README.md` and `docs/ROADMAP.md` (pre-review so Tech Lead/QA/Security audit `README.md` too!).
5. Main independently verifies `typecheck`, `lint`, `test`, `build`, `npm audit`, and DB-free Playwright Mobile E2E.
6. `tech-lead` reviews diff -> `APPROVE` / `APPROVE WITH NOTES` (archived to `docs/reviews/P4_9-review.md`).
7. `qa-reviewer` ∥ `security-auditor` pass with 0 `CRITICAL` / `HIGH` / `MEDIUM`.
8. `secretary` finalizes `PROGRESS.md`, `HANDOFF.md`, and `docs/reports/2026-12-20.md`.
9. Main verifies gates + git hygiene, pushes branch, opens PR #33, confirms green CI -> **STOP** for `boss` review, merge, and manual SemVer release!
