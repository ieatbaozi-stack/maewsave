---
name: session-handoff
description: "Update or read the shared Claude Code <-> Antigravity handoff file (docs/team/HANDOFF.md) when starting a session, ending a round, opening a PR, or switching harnesses due to usage limits."
---

# Cross-Harness Session Handoff & Hot-Swap (`docs/team/HANDOFF.md`)

Use this skill whenever starting a resumed session, taking over mid-task after a usage limit (Hot-Swap), completing a PR handoff, or preparing to switch between **Antigravity** and **Claude Code**.

> **Strict Sequential Relay:** Run **strictly 1 harness at a time** (never concurrently on the same workspace/branch).

## Procedure

### On Session Start / Sudden Takeover (4-Step Takeover Protocol)
1. Run read-only inspection commands: `git status`, `git diff`, `git log -n 5 --stat`, and `gh pr list --state open` to spot uncommitted/partial changes.
2. Read `docs/team/HANDOFF.md`, `docs/team/PROGRESS.md`, and any active `docs/contracts/*_CONTRACT.md` (especially `## Execution Log & Checkpoint`). Never trust stale notes over actual git/PR state.
3. Run a Targeted Test or Gate check to verify whether the current workspace baseline is green or red and locate any failure.
4. Report the on-the-ground status + plan for any dirty files (continue or revert broken files only) + exact next step concisely to `boss`, then resume from the next unchecked `[ ]` task.

### During Active Work (Crash-Safe Micro-Commits)
- Finish 1 sub-task in the active Contract = `git commit` immediately + tick `[x]` in the Contract's `## Execution Log & Checkpoint`.
- Update Commit SHA and phase status in the Contract Checkpoint at the end of every phase.

### On Session End / Before Harness Switch
1. Update `docs/team/HANDOFF.md` with factual, verified data only:
   - `Last Updated` date and `Last Active Harness` (`Antigravity` or `Claude Code`)
   - Exact `main` HEAD SHA and active feature/chore branch name + commit SHA
   - Exact open/merged PR numbers and CI statuses
   - Exact gate results (`typecheck`, `lint`, `test`, `build`, `tech-lead`, `qa-reviewer`, `security-auditor`)
   - Concrete next step / pending `boss` decision or approval
2. **Public Repo Hygiene Check (Mandatory):**
   - Confirm ZERO secrets, API keys, `.env` values, personal emails, local machine paths, real names, production URLs, or unfixed security vulnerability details are written into `docs/team/HANDOFF.md`.
3. Commit on the active feature/chore branch (never directly on `main`).
