# Model Routing & Dispatch Guide (`.agents/MODEL_ROUTING.md`)

à¹€à¸­à¸à¸ªà¸²à¸£à¸­à¹‰à¸²à¸‡à¸­à¸´à¸‡à¸à¸¥à¸²à¸‡à¸¡à¸²à¸•à¸£à¸à¸²à¸™ **v2 (Dual-Harness Relay + Hot-Swap + Gemini Helium)** à¸ªà¸³à¸«à¸£à¸±à¸šà¸à¸²à¸£à¹€à¸¥à¸·à¸­à¸à¹‚à¸¡à¹€à¸”à¸¥, Effort Level, Speed Tracks à¹à¸¥à¸°à¸™à¹‚à¸¢à¸šà¸²à¸¢ Escalation à¸‚à¸­à¸‡à¸—à¸µà¸¡ **maewsave** à¸—à¸±à¹‰à¸‡à¸à¸±à¹ˆà¸‡ **Claude Code** à¹à¸¥à¸° **Antigravity**

> **à¸«à¸¡à¸²à¸¢à¹€à¸«à¸•à¸¸à¹€à¸£à¸·à¹ˆà¸­à¸‡ Antigravity Frontmatter:** YAML frontmatter à¹ƒà¸™ `.agents/agents/*.md` à¸£à¸­à¸‡à¸£à¸±à¸šà¸„à¹ˆà¸² `model: inherit | flash | pro` à¹à¸¥à¸°à¸¢à¸±à¸‡à¹„à¸¡à¹ˆà¸¡à¸µ key `effort` à¹à¸¢à¸à¸•à¹ˆà¸­ subagent à¸ˆà¸¶à¸‡à¸£à¸°à¸šà¸¸ Target Model à¹à¸¥à¸°à¸„à¸³à¹à¸™à¸°à¸™à¸³ `/effort` à¹„à¸§à¹‰à¹€à¸›à¹‡à¸™ YAML comment à¸”à¹‰à¸²à¸™à¸šà¸™à¸‚à¸­à¸‡à¹„à¸Ÿà¸¥à¹Œà¹à¸•à¹ˆà¸¥à¸°à¸•à¸±à¸§ à¹à¸¥à¸°à¸£à¸§à¸¡à¹„à¸§à¹‰à¹ƒà¸™à¸•à¸²à¸£à¸²à¸‡à¸™à¸µà¹‰à¹€à¸›à¹‡à¸™à¸ˆà¸¸à¸”à¸­à¹‰à¸²à¸‡à¸­à¸´à¸‡à¸à¸¥à¸²à¸‡
> **à¸Šà¸·à¹ˆà¸­à¹‚à¸¡à¹€à¸”à¸¥à¸¡à¸²à¸•à¸£à¸à¸²à¸™:** à¹ƒà¸Šà¹‰à¸Šà¸·à¹ˆà¸­à¹‚à¸¡à¹€à¸”à¸¥à¸›à¸±à¸ˆà¸ˆà¸¸à¸šà¸±à¸™à¹à¸šà¸šà¹„à¸¡à¹ˆà¹ƒà¸ªà¹ˆà¹€à¸¥à¸‚à¹€à¸§à¸­à¸£à¹Œà¸Šà¸±à¸™ (`Gemini Neon`, `Gemini Carbon`, `Gemini Helium`) à¹€à¸—à¹ˆà¸²à¸™à¸±à¹‰à¸™

---

## 1. Dual-Harness Model & Effort Matrix

| # | à¸šà¸—à¸šà¸²à¸— | Primary (`.claude/agents/`) | Claude Model | Antigravity Wrapper (`.agents/agents/`) | Antigravity Target & YAML | `mainAgent` | Tool Policy |
|---|---|---|---|---|---|---|---|
| 0 | **Main / Lead (Orchestrator)** | `CLAUDE.md` | `opus` | `AGENTS.md` *(Main Window)* | `Gemini Neon (highâ€“xhigh)` *(UI)* | â€” | Orchestrate, contracts, gates, PR only (à¹„à¸¡à¹ˆà¹€à¸‚à¸µà¸¢à¸™ feature code à¹€à¸­à¸‡) |
| 1 | **Backend Dev** (`dev-backend`) | `.claude/agents/dev-backend.md` | `sonnet` *(escalate `opus` à¹€à¸¡à¸·à¹ˆà¸­à¹à¸•à¸° Auth/Schema/Transaction à¸«à¸£à¸·à¸­à¹‚à¸”à¸™à¸•à¸µà¸à¸¥à¸±à¸š 2 à¸£à¸­à¸š)* | `.agents/agents/dev-backend.md` | `Gemini Neon (high)` Â· `inherit` *(escalate `xhigh` à¸•à¸²à¸¡à¹€à¸‡à¸·à¹ˆà¸­à¸™à¹„à¸‚à¹€à¸”à¸µà¸¢à¸§à¸à¸±à¸™)* | `false` | Full code + test tools within backend ownership |
| 2 | **Frontend Dev** (`dev-frontend`) | `.claude/agents/dev-frontend.md` | `sonnet` | `.agents/agents/dev-frontend.md` | `Gemini Neon (mediumâ€“high)` Â· `inherit` *(`medium` UI/i18n à¸—à¸±à¹ˆà¸§à¹„à¸› Â· `high` State à¸‹à¸±à¸šà¸‹à¹‰à¸­à¸™)* | `false` | Full code + test tools within frontend ownership |
| 3 | **Tech Lead** (`tech-lead`) | `.claude/agents/tech-lead.md` | `opus` | `.agents/agents/tech-lead.md` | `Gemini Carbon (mediumâ€“high)` Â· `pro` | `true` | **No Edit/Write tools** (`Read, Grep, Glob, Bash` / `view_file, grep_search, find_by_name, list_dir, run_command`) |
| 4 | **QA & E2E** (`qa-reviewer`) | `.claude/agents/qa-reviewer.md` | `sonnet` | `.agents/agents/qa-reviewer.md` | `Gemini Helium (high)` Â· `flash` | `false` | Read, test, E2E, tiny clear bugfixes only (`qa:`) under QA Strict Guardrail |
| 5 | **Security Auditor** (`security-auditor`) | `.claude/agents/security-auditor.md` | `opus` | `.agents/agents/security-auditor.md` | `Gemini Carbon (mediumâ€“high)` Â· `pro` | `true` | **STRICT Read-Only** (`Read, Grep, Glob` / `view_file, grep_search, find_by_name, list_dir`) |
| 6 | **Secretary** (`secretary`) | `.claude/agents/secretary.md` | `haiku` | `.agents/agents/secretary.md` | `Gemini Helium (medium)` Â· `flash` | `false` | Docs-only (`*.md`, `docs/**`) + read-only git/test inspection |
| 7 | **Architect** (`architect`) | `.claude/agents/architect.md` | `opus` | `.agents/agents/architect.md` | `Gemini Carbon (high)` Â· `pro` | `false` | Docs + web research only (à¹„à¸¡à¹ˆà¹à¸à¹‰ app code) |
| 8 | **Ops & Release** (`ops-release`) | `.claude/agents/ops-release.md` | `sonnet` | `.agents/agents/ops-release.md` | `Gemini Helium (high)` Â· `flash` | `false` | CI/config/docs tools (à¸«à¹‰à¸²à¸¡ merge, tag, à¸«à¸£à¸·à¸­ release à¹€à¸­à¸‡) |

---

## 2. Speed Tracks & Lean Dispatch Matrix

à¸£à¸°à¸šà¸¸ Track à¸—à¸µà¹ˆà¸«à¸±à¸§à¹„à¸Ÿà¸¥à¹Œ Contract à¸—à¸¸à¸à¸„à¸£à¸±à¹‰à¸‡ à¹à¸¥à¸°à¹€à¸£à¸µà¸¢à¸à¹€à¸‰à¸žà¸²à¸° Agent à¸—à¸µà¹ˆà¸ˆà¸³à¹€à¸›à¹‡à¸™à¹€à¸žà¸·à¹ˆà¸­à¸›à¸£à¸°à¸«à¸¢à¸±à¸” quota à¹à¸¥à¸°à¸¥à¸” latency:

| Speed Track | à¹€à¸‡à¸·à¹ˆà¸­à¸™à¹„à¸‚ | à¸‚à¸±à¹‰à¸™à¸•à¸­à¸™à¸à¸²à¸£à¹€à¸£à¸µà¸¢à¸à¸—à¸µà¸¡ (Dispatch Flow) | à¸«à¸¡à¸²à¸¢à¹€à¸«à¸•à¸¸ |
|---|---|---|---|
| **Track S (Express)** | à¹à¸à¹‰ â‰¤ 3 à¹„à¸Ÿà¸¥à¹Œ à¹„à¸¡à¹ˆà¹à¸•à¸° Schema/Auth/API à¸«à¸¥à¸±à¸ | Micro-Contract (5 à¸šà¸£à¸£à¸—à¸±à¸”) â†’ Dev (1 à¸•à¸±à¸§) â†’ `tech-lead` (quick diff review) â†’ PR | à¸‚à¹‰à¸²à¸¡ `qa-reviewer`/`security-auditor` à¹„à¸”à¹‰; à¸‡à¸²à¸™ Docs à¸¥à¹‰à¸§à¸™à¸‚à¹‰à¸²à¸¡ `tech-lead` à¹„à¸”à¹‰ |
| **Track M (Standard)** | à¸Ÿà¸µà¹€à¸ˆà¸­à¸£à¹Œà¸—à¸±à¹ˆà¸§à¹„à¸› (UI / Ledger / Bills / i18n / Helpers) | Contract à¹€à¸•à¹‡à¸¡ â†’ Dev (`dev-backend` âˆ¥ `dev-frontend`) â†’ `tech-lead` â†’ `qa-reviewer` â†’ `secretary` â†’ PR | à¹€à¸£à¸µà¸¢à¸ `security-auditor` à¹€à¸‰à¸žà¸²à¸°à¹€à¸¡à¸·à¹ˆà¸­à¹à¸•à¸° Auth/XSS/CSP/Upload |
| **Track L (Heavy)** | à¹à¸•à¸° Schema/Migration, Auth/Invite/Super Admin, Money/Transaction/Reconciliation, Uploads/AI, PII, à¸£à¸·à¹‰à¸­à¹‚à¸„à¸£à¸‡à¸ªà¸£à¹‰à¸²à¸‡ | `architect` *(à¸–à¹‰à¸²à¸•à¹‰à¸­à¸‡à¸¡à¸µ ADR)* â†’ Contract (`boss` à¸­à¸™à¸¸à¸¡à¸±à¸•à¸´) â†’ Dev *(escalate `opus` / `Gemini Neon xhigh` à¹ƒà¸™à¸ˆà¸¸à¸”à¹€à¸ªà¸µà¹ˆà¸¢à¸‡)* â†’ `tech-lead` â†’ `qa-reviewer` âˆ¥ `security-auditor` â†’ `secretary` â†’ PR | à¸šà¸±à¸‡à¸„à¸±à¸š `security-auditor` à¹€à¸ªà¸¡à¸­ (+ `ops-release` à¸–à¹‰à¸²à¸¡à¸µ Cron/CI/Headers/Config à¹ƒà¸«à¸¡à¹ˆ) |

---

## 3. Efficiency & Quality Guardrails

### 3.1 Single-Gate SHA Verification
1. **Dev** à¸£à¸±à¸™ Full Gate à¸šà¸™ commit à¸¥à¹ˆà¸²à¸ªà¸¸à¸” à¹à¸¥à¹‰à¸§à¹à¸™à¸š **Commit SHA + à¸œà¸¥à¸¥à¸±à¸žà¸˜à¹Œà¸ˆà¸£à¸´à¸‡** à¹ƒà¸™ Handoff Certificate à¹à¸¥à¸° `## Execution Log & Checkpoint` à¸—à¹‰à¸²à¸¢ Contract
2. **`tech-lead`** à¸•à¸£à¸§à¸ˆà¸§à¹ˆà¸² `HEAD` à¸•à¸£à¸‡à¸à¸±à¸š Commit SHA à¸—à¸µà¹ˆ Dev à¸£à¸±à¸™ Gate à¹à¸¥à¹‰à¸§à¸«à¸£à¸·à¸­à¹„à¸¡à¹ˆ:
   - **à¸•à¸£à¸‡à¹à¸¥à¸°à¸œà¸¥ Gate à¹€à¸‚à¸µà¸¢à¸§:** à¹€à¸™à¹‰à¸™à¸­à¹ˆà¸²à¸™ Diff à¹€à¸Šà¸´à¸‡à¸¥à¸¶à¸ + à¸£à¸±à¸™à¹€à¸‰à¸žà¸²à¸° **Targeted Test** à¹ƒà¸™à¸ˆà¸¸à¸”à¸—à¸µà¹ˆà¸ªà¸‡à¸ªà¸±à¸¢ (à¹„à¸¡à¹ˆà¸•à¹‰à¸­à¸‡à¸£à¸±à¸™ full suite à¸‹à¹‰à¸³)
   - **à¹„à¸¡à¹ˆà¸•à¸£à¸‡ à¸«à¸£à¸·à¸­à¸ªà¸‡à¸ªà¸±à¸¢à¸§à¹ˆà¸²à¹€à¸—à¸ªà¸•à¹Œà¸«à¸¥à¸­à¸/à¸–à¸¹à¸à¸‚à¹‰à¸²à¸¡:** à¸£à¸±à¸™ Full Gate à¹€à¸­à¸‡à¸—à¸±à¸™à¸—à¸µ
3. **Main** à¸£à¸±à¸™ Full Gate à¸£à¸­à¸šà¸ªà¸¸à¸”à¸—à¹‰à¸²à¸¢à¸à¹ˆà¸­à¸™ Push PR à¹€à¸‰à¸žà¸²à¸°à¹€à¸¡à¸·à¹ˆà¸­à¸¡à¸µà¸à¸²à¸£à¹à¸à¹‰à¹‚à¸„à¹‰à¸”à¹€à¸žà¸´à¹ˆà¸¡à¸«à¸¥à¸±à¸‡ `tech-lead`/`qa-reviewer` (à¸«à¸£à¸·à¸­à¹€à¸¡à¸·à¹ˆà¸­à¸¢à¸±à¸‡à¹„à¸¡à¹ˆà¸¡à¸µà¸œà¸¥ Gate à¹€à¸‚à¸µà¸¢à¸§à¸‚à¸­à¸‡ `HEAD` à¸›à¸±à¸ˆà¸ˆà¸¸à¸šà¸±à¸™)

### 3.2 Two-Strike Escalation Policy
- à¸«à¸²à¸ Dev à¸–à¸¹à¸ `tech-lead` à¸«à¸£à¸·à¸­ `qa-reviewer` (à¸«à¸£à¸·à¸­ `security-auditor`) à¸•à¸µà¸à¸¥à¸±à¸š (`REQUEST CHANGES` / `FAIL`) **2 à¸£à¸­à¸šà¸•à¸´à¸”à¹ƒà¸™à¸›à¸£à¸°à¹€à¸”à¹‡à¸™à¹€à¸”à¸´à¸¡** â†’ à¸«à¹‰à¸²à¸¡à¸§à¸™à¸£à¸­à¸šà¸—à¸µà¹ˆ 3 à¸”à¹‰à¸§à¸¢à¹‚à¸¡à¹€à¸”à¸¥/Effort à¹€à¸”à¸´à¸¡
- `tech-lead` (à¸«à¸£à¸·à¸­ checker) à¸£à¸°à¸šà¸¸ `[ESCALATION REQUIRED]` à¹ƒà¸™à¸£à¸²à¸¢à¸‡à¸²à¸™ â†’ Main à¸­à¸±à¸›à¹€à¸à¸£à¸”à¹‚à¸¡à¹€à¸”à¸¥à¸—à¸±à¸™à¸—à¸µ (`sonnet`â†’`opus` à¸«à¸£à¸·à¸­ `Gemini Helium`â†’`Gemini Neon high`â†’`Gemini Neon xhigh`/`Gemini Carbon high`) à¸«à¸£à¸·à¸­à¸«à¸¢à¸¸à¸”à¸–à¸²à¸¡ `boss`
- à¸«à¸²à¸à¸„à¸£à¸š 3 à¸£à¸­à¸šà¹à¸¥à¹‰à¸§à¸¢à¸±à¸‡à¸•à¸´à¸” `CRITICAL` / `HIGH` / `MEDIUM` à¹ƒà¸«à¹‰ **STOP** à¹à¸¥à¸° escalate à¸à¸¥à¸±à¸š `boss` à¸—à¸±à¸™à¸—à¸µà¸žà¸£à¹‰à¸­à¸¡ root cause à¹à¸¥à¸°à¸—à¸²à¸‡à¹€à¸¥à¸·à¸­à¸

### 3.3 QA Strict Guardrail (`qa-reviewer`)
- à¹à¸à¹‰à¹€à¸­à¸‡à¹„à¸”à¹‰à¹€à¸‰à¸žà¸²à¸°à¸šà¸±à¹Šà¸à¹€à¸¥à¹‡à¸à¸—à¸µà¹ˆà¸Šà¸±à¸”à¹€à¸ˆà¸™ (selector, typo, a11y, layout overflow à¹€à¸¥à¹‡à¸à¸™à¹‰à¸­à¸¢) à¹‚à¸”à¸¢ commit `qa: ...`
- **à¸«à¹‰à¸²à¸¡à¹€à¸”à¹‡à¸”à¸‚à¸²à¸”:** à¸«à¹‰à¸²à¸¡à¹ƒà¸ªà¹ˆ `waitForTimeout`/sleep à¸à¸¥à¸š flaky test, à¸«à¹‰à¸²à¸¡ skip/à¸›à¸´à¸” test, à¸«à¹‰à¸²à¸¡à¹à¸à¹‰ business logic/API contract/state management à¸‹à¸±à¸šà¸‹à¹‰à¸­à¸™
- à¸–à¹‰à¸²à¹à¸à¹‰à¹€à¸­à¸‡à¹à¸¥à¹‰à¸§à¹„à¸¡à¹ˆà¸œà¹ˆà¸²à¸™à¹ƒà¸™ **1 à¸£à¸­à¸š** â†’ à¸«à¸¢à¸¸à¸”à¹à¸à¹‰à¹à¸¥à¹‰à¸§à¸ªà¹ˆà¸‡ `FAIL` à¸à¸¥à¸±à¸š Main à¹ƒà¸«à¹‰ Dev à¹€à¸ˆà¹‰à¸²à¸‚à¸­à¸‡à¹„à¸Ÿà¸¥à¹Œà¹à¸à¹‰

---

## 4. Strict Sequential Relay & Hot-Swap (Claude Code â†” Antigravity)
- à¸—à¸³à¸‡à¸²à¸™à¹à¸šà¸š **à¸§à¸´à¹ˆà¸‡à¸œà¸¥à¸±à¸”à¸—à¸µà¸¥à¸° 1 Harness à¹€à¸—à¹ˆà¸²à¸™à¸±à¹‰à¸™ (à¸«à¹‰à¸²à¸¡à¹€à¸›à¸´à¸”à¸£à¸±à¸™à¸‹à¹‰à¸­à¸™à¸—à¸±à¸šà¸à¸±à¸™)**
- **Crash-Safe Micro-Commits (à¸à¸±à¹ˆà¸‡à¸—à¸³):** à¸ˆà¸š 1 Task à¸¢à¹ˆà¸­à¸¢à¹ƒà¸™ Contract = `git commit` + à¸•à¸´à¹Šà¸ `[x]` à¸—à¸±à¸™à¸—à¸µ; à¸ˆà¸šà¹à¸•à¹ˆà¸¥à¸° Phase à¸­à¸±à¸›à¹€à¸”à¸• Commit SHA à¹à¸¥à¸°à¸ªà¸–à¸²à¸™à¸°à¹ƒà¸™ `## Execution Log & Checkpoint` à¸—à¹‰à¸²à¸¢ Contract
- **4-Step Takeover Protocol (à¸à¸±à¹ˆà¸‡à¸£à¸±à¸šà¹„à¸¡à¹‰à¹€à¸¡à¸·à¹ˆà¸­à¸­à¸µà¸à¸à¸±à¹ˆà¸‡à¸Šà¸™ Limit):**
  1. à¸£à¸±à¸™ `git status`, `git diff`, `git log -n 5 --stat` à¸•à¸£à¸§à¸ˆà¹„à¸Ÿà¸¥à¹Œà¹à¸à¹‰à¸„à¹‰à¸²à¸‡à¸„à¸£à¸¶à¹ˆà¸‡à¸—à¸²à¸‡ (uncommitted/dirty)
  2. à¸­à¹ˆà¸²à¸™ Contract à¸—à¸µà¹ˆà¹€à¸›à¸´à¸”à¸­à¸¢à¸¹à¹ˆ (`docs/contracts/*_CONTRACT.md`) à¹à¸¥à¸° `docs/team/HANDOFF.md`
  3. à¸£à¸±à¸™ Targeted Test à¸«à¸£à¸·à¸­ Gate à¹€à¸Šà¹‡à¸à¸§à¹ˆà¸²à¸à¸²à¸™à¸›à¸±à¸ˆà¸ˆà¸¸à¸šà¸±à¸™à¹€à¸‚à¸µà¸¢à¸§à¸«à¸£à¸·à¸­à¹à¸”à¸‡à¸•à¸£à¸‡à¹„à¸«à¸™
  4. à¸ªà¸£à¸¸à¸›à¸ªà¸–à¸²à¸™à¸°à¸«à¸™à¹‰à¸²à¸‡à¸²à¸™ + à¹à¸œà¸™à¸ˆà¸±à¸”à¸à¸²à¸£à¹„à¸Ÿà¸¥à¹Œà¸„à¹‰à¸²à¸‡ (à¸•à¹ˆà¸­à¸¢à¸­à¸”à¸«à¸£à¸·à¸­ revert à¹€à¸‰à¸žà¸²à¸°à¹„à¸Ÿà¸¥à¹Œà¸—à¸µà¹ˆà¸žà¸±à¸‡) + à¸‚à¸±à¹‰à¸™à¸–à¸±à¸”à¹„à¸›à¹ƒà¸«à¹‰ `boss` à¸”à¸¹à¸ªà¸±à¹‰à¸™à¹† à¹à¸¥à¹‰à¸§à¸—à¸³à¸•à¹ˆà¸­à¸ˆà¸²à¸ Task à¸—à¸µà¹ˆà¸¢à¸±à¸‡à¹€à¸›à¹‡à¸™ `[ ]`
