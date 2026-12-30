# Agent skills

Skills for coding agents (Claude Code reads `.claude/skills/<name>/SKILL.md`). They are not part of the website and are not published with it.

## Origin

Copied on 2026-12-28 from [deadlock-stats](https://github.com/deadlock-stats/deadlock-stats/tree/main/.claude/skills) (GPL-3.0) and adapted to this repository: paths, commands, commit format and project rules. `dan` and `isitsimple` followed on 2026-12-30. Most of them come from the `.agents/skills` folder of [deadlock-mod-manager](https://github.com/deadlock-mod-manager/deadlock-mod-manager) (GPL-3.0). The agents in `.claude/agents` belong to `impeccable`.

Some skills carry their own upstream license, kept in the skill folder:

| Skill | Upstream | License |
| --- | --- | --- |
| babysit | t3dotgg/tstack (Theo Browne) | MIT, `babysit/LICENSE` |
| humanizer | Siqi Chen | MIT, `humanizer/LICENSE` |
| security-best-practices | not named upstream | Apache-2.0, `security-best-practices/LICENSE.txt` |
| security-threat-model | not named upstream | Apache-2.0, `security-threat-model/LICENSE.txt` |
| skill-creator | Anthropic and OpenAI skill-creator | see the note in `skill-creator/SKILL.md` |

## Not taken from the app

| Skill | Reason |
| --- | --- |
| react-best-practices, split-react-components | The website has no React |
| security-review | Written for Tauri and Rust; `security-best-practices` covers the web |
| logging-best-practices | The website writes no logs |

Project rules every skill defers to: [README.md](../../README.md).
