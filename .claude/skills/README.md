# Agent skills

Skills for coding agents (Claude Code reads `.claude/skills/<name>/SKILL.md`). They are not part of the website and are not published with it.

## Origin

Copied on 2026-12-28 from [deadlock-stats](https://github.com/deadlock-stats/deadlock-stats/tree/main/.claude/skills) (GPL-3.0) and adapted to this repository: paths, commands, commit format and project rules. `dan` and `isitsimple` followed on 2026-12-30. Most of them come from the `.agents/skills` folder of [deadlock-mod-manager](https://github.com/deadlock-mod-manager/deadlock-mod-manager) (GPL-3.0). The agents in `.claude/agents` belong to `impeccable`.

Some skills carry their own upstream license, kept in the skill folder:

| Skill | Upstream | License |
| --- | --- | --- |
| humanizer | Siqi Chen | MIT, `humanizer/LICENSE` |
| security-best-practices | not named upstream | Apache-2.0, `security-best-practices/LICENSE.txt` |

## Not taken from the app

| Skill | Reason |
| --- | --- |
| react-best-practices, split-react-components | The website has no React |
| security-review | Written for Tauri and Rust; `security-best-practices` covers the web |

## Removed

Taken out on 2026-12-30, as they had no known use here or another skill covers them: `adversarial-review`, `babysit`, `calldiff`, `code-simplifier`, `create-verification-skill`, `fix-pr`, `handoff`, `improve-codebase-architecture`, `maintain-verification-skill`, `opensrc`, `rebase`, `recomposing-commits`, `security-threat-model`, `show-me`, `skill-creator`, `skill-scanner`, `thermo-nuclear-code-quality-review`, `wait-what`. The Git history still has them.

Project rules every skill defers to: [README.md](../../README.md).
