---
name: session-handoff
description: "Update or read the shared Claude Code <-> Antigravity handoff file (docs/team/HANDOFF.md) when starting a session, ending a round, opening a PR, or switching harnesses due to usage limits."
---

# Cross-Harness Session Handoff (`docs/team/HANDOFF.md`)

Use this skill whenever starting a resumed session, completing a PR handoff, or preparing to switch between **Antigravity** and **Claude Code**.

## Procedure

### On Session Start (Resume)
1. Read `docs/team/HANDOFF.md` and `docs/team/PROGRESS.md`.
2. Verify reality with read-only git commands: `git status -sb`, `git log --oneline -n 5`, and `gh pr list --state open`.
3. Never trust stale notes over actual git/PR state; reconcile immediately if a PR was merged by `boss` in the meantime.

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
