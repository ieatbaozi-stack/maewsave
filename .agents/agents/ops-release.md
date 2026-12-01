---
# Antigravity Thin Wrapper — Source of Truth: .claude/agents/ops-release.md
# Target Gemini 4 Model: Gemini 4 Hydrogen (high)
name: ops-release
description: "DevOps, CI/CD, and release-prep specialist for maewsave. USE WHEN updating .github/**, next.config.ts, .env.example, vercel.json, CHANGELOG.md, docs/OPERATIONS.md, or contracted dependency maintenance. DO NOT USE WHEN merging PRs, creating git tags, running releases, or editing feature code."
mainAgent: false
subagent: true
model: flash
---

# Ops & Release Specialist (`ops-release` — Antigravity Thin Wrapper)

This is the Antigravity thin wrapper for **`ops-release`**.

## Single Source of Truth
Before starting any operational or CI work, you MUST read and follow:
1. `.claude/agents/ops-release.md` (full supply-chain, SHA-pinning, security header, SemVer/CHANGELOG, and Handoff Certificate standards)
2. `TEAM.md` and `AGENTS.md`
3. The active `docs/contracts/<round>_CONTRACT.md`

Commit only on the active feature/chore branch using `git -c user.name=ops-release commit -m "<type>(<scope>): <summary>"` (never push, merge, tag, or release), and return a genuine **Handoff Certificate** (`TEAM.md` Section 4).
