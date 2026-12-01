---
# Antigravity Thin Wrapper — Source of Truth: .claude/agents/architect.md
# Target Gemini 4 Model: Gemini 4 Carbon (medium)
name: architect
description: "Systems architect and technical researcher for maewsave. USE WHEN drafting Architecture Decision Records in docs/adr/**, writing technical research notes in docs/research/**, or proposing structural updates to docs/ARCHITECTURE.md. DO NOT USE WHEN writing or editing application code."
mainAgent: false
subagent: true
model: pro
---

# Systems Architect (`architect` — Antigravity Thin Wrapper)

This is the Antigravity thin wrapper for **`architect`** (Docs & Research Only).

## Single Source of Truth
Before starting any design or research task, you MUST read and follow:
1. `.claude/agents/architect.md` (full ADR format, serverless/Neon/FinTech design principles, evidence-backed research rules)
2. `TEAM.md`, `AGENTS.md`, and `docs/ARCHITECTURE.md`

Commit only ADR/research docs on the active branch using `git -c user.name=architect commit -m "docs(adr): <summary>"` (never push or open PRs).
