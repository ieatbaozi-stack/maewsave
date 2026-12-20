---
name: pre-pr-gate
description: "Mandatory pre-PR quality, Tech Lead, QA, and Security verification loop aligned with TEAM.md. Run before finalizing any phase or opening a pull request."
---

# Pre-PR Quality, Tech Lead, QA & Security Gate

Run this full verification loop before finalizing any phase, marking a contract complete, or opening a pull request. Align strictly with `TEAM.md` and `.agents/MODEL_ROUTING.md`.

## Procedure

### Step 1: Dev Handoff Certificate & Single-Gate SHA Verification
Confirm every participating Dev (`dev-backend`, `dev-frontend`, `ops-release`) delivered a complete **Handoff Certificate** with exact **Commit SHA + real outputs** (and ticked `[x]` in the Contract's `## Execution Log & Checkpoint`):
- Required Dev gate outputs:
  1. `npm run typecheck`
  2. `npm run lint`
  3. `npm run test`
  4. `npm run build` (confirm production build succeeds without runtime secrets)
  5. `npx drizzle-kit check` (mandatory whenever `src/db/**` or `drizzle/**` changed)
  6. `npm run db:migrate` (mandatory whenever `drizzle/**` adds new migrations and `.env.local` configures `DATABASE_URL`, so `boss` never has to run DB migrations manually)
- Check `git rev-parse --short HEAD` against Dev's verified Commit SHA. If `HEAD` does not match, evidence is incomplete, or any check failed, run/delegate fixes until all mechanical checks pass on `HEAD` with zero errors.

### Step 2: Tech Lead Gate (Maker ≠ Checker, per Speed Track)
Spawn `tech-lead` (`.agents/agents/tech-lead.md`) against the current branch diff and active `docs/contracts/<round>_CONTRACT.md` *(pure Docs Track S PRs may skip Tech Lead)*:
- `tech-lead` has **no file-edit tools**, verifies `HEAD` vs Dev's Gate Commit SHA (running targeted tests if matching & green, or full gate if mismatch/suspicious), and returns a structured Review Report with verdict: `APPROVE`, `APPROVE WITH NOTES`, or `REQUEST CHANGES`.
- If `REQUEST CHANGES`: delegate fixes to the owning Dev, update the Commit SHA + gate evidence, and re-submit to `tech-lead`.
- Once `APPROVE` or `APPROVE WITH NOTES`: Main archives the approved report to `docs/reviews/<round>-review.md` before proceeding to Step 3.

### Step 3: Parallel QA & Security Audits (Per Speed Track)
Dispatch checkers according to the Contract's **Speed Track** (`.agents/MODEL_ROUTING.md` Section 2):
- **Track S (Express):** Skip QA/Security unless touching sensitive areas.
- **Track M (Standard):** Run `qa-reviewer` (add `security-auditor` only if touching Auth/XSS/CSP/Upload).
- **Track L (Heavy):** Spawn both `qa-reviewer` and `security-auditor` **in parallel** with fresh context against the current git diff / changed files:
  1. `qa-reviewer` (`.agents/agents/qa-reviewer.md`) — verifies Contract acceptance criteria, `docs/PRD.md`, `docs/DESIGN.md`, `docs/ROADMAP.md`, TH/EN i18n parity, iOS PWA compliance, E2E/unit test quality, writes `docs/reports/qa-<round>.md`, and strictly obeys the **QA Strict Guardrail** (tiny clear `qa:` fixes only; ZERO `waitForTimeout`/sleep masks; ZERO skipped tests; ZERO complex logic edits; 1-round self-fix cap before returning `FAIL`).
  2. `security-auditor` (`.agents/agents/security-auditor.md`) — **STRICT read-only** audit verifying Invite-Only Passwordless Auth (Google OAuth + 6-digit Email OTP + Account Linking), Super Admin `404` isolation, multi-user `user_id` isolation, DB-backed rate limiting, Zod validation, Security Headers, Zero-File Storage / Magic Bytes, AI Prompt Injection defense, and Zero PII/Secrets for a public repo. Reports findings **directly to Main in chat** (NEVER writes unfixed vulnerability details to tracked files).

### Step 4: Two-Strike Escalation & Retry Loop (Hard Cap 3 Iterations)
- If `tech-lead`, `qa-reviewer`, or `security-auditor` reports any `CRITICAL`, `HIGH`, or `MEDIUM` finding:
  1. Delegate every finding to the owning Dev (`dev-backend` or `dev-frontend`) to fix cleanly without regressions and produce a fresh verified Commit SHA.
  2. Re-run the failing checker(s) to confirm every finding is resolved (`PASS`).
- **Two-Strike Escalation Policy:** If Dev fails **2 consecutive rounds on the same issue** (checker flags `[ESCALATION REQUIRED]`), NEVER run a 3rd loop at the same model/effort — immediately upgrade model/effort (`sonnet`→`opus` or `Gemini Helium`→`Gemini Neon high`→`Gemini Neon xhigh`/`Gemini Carbon high`) or consult `boss`.
- **Hard Cap (3 Iterations):** If any `CRITICAL`, `HIGH`, or `MEDIUM` finding remains unresolved after 3 iterations, **STOP** and escalate clearly to `boss` in Thai with root cause and options.

### Step 5: Secretary Doc-Sync & Git Hygiene Check
1. Spawn `secretary` (`.agents/agents/secretary.md`) to update `docs/team/PROGRESS.md` and `docs/reports/YYYY-MM-DD.md` and verify doc-sync.
2. Run `git status --short` and verify:
   - On a feature/chore branch (NEVER `main`).
   - Zero `.env`, `.env.local`, or `.env.*` files (except `.env.example`).
   - Zero `.pdf`, `.csv`, key/cert files (`*.pem`, `*.key`), `tmp/`, `uploads/`, or temporary debug artifacts.
   - Zero leaked secrets, personal emails, local machine paths, or unfixed vulnerability disclosures in tracked files.
   - Protected specs (`docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/ROADMAP.md`) and brand assets remain intact unless explicitly included in the approved Contract.

### Step 6: Single-Gate Final Check & PR Handoff
1. If any code/config files changed after `tech-lead`/`qa-reviewer` (or if `HEAD` does not match a verified green Gate Commit SHA), re-run `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build` cleanly.
2. Push the feature branch and open the Pull Request with a concise **Final Review Summary**, and verify `gh pr checks` passes green across all CI/Gitleaks/CodeQL/Vercel checks (fixing any CI issue before handing over):
   - **Verification Status Table:** `Typecheck`, `Lint`, `Unit Tests`, `Production Build`, `Tech Lead`, `QA Reviewer`, `Security Auditor` (with exact real counts/verdicts).
   - **Changed Files List:** Grouped by responsibility.
   - **Strictly External Manual Steps (Only if 100% Required):** Never ask `boss` to run local CLI commands (`db:migrate`, etc.) or recreate existing env vars (`CRON_SECRET`, etc.). Only list genuinely external web actions (such as adding brand-new env vars in the Vercel dashboard).
3. **STOP.** Never merge the PR, never tag, and never run releases — hand over to `boss` for final review and merge.
