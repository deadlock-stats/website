---
name: git-conventions
description: "Repository conventions for commit messages, branch names, and version control. Use when writing a commit message, naming or creating a branch, or deciding which branch to commit on."
---

# Git Commit and Version Control Conventions

## Commit Message Format

This project follows the [Conventional Commits](https://www.conventionalcommits.org/) specification for commit messages. This keeps the history easy to scan and makes release notes easy to write.

### Structure

```text
<type>: <subject>

[optional body]

[optional footer(s)]
```

### Type

The type must be one of the following:

- `feat` - A new feature for the user
- `fix` - A bug fix
- `docs` - Documentation only changes
- `style` - Changes that don't affect the meaning of code (white-space, formatting, etc.)
- `refactor` - Code change that neither fixes a bug nor adds a feature
- `perf` - Code change that improves performance
- `test` - Adding missing tests or correcting existing tests
- `build` - Changes that affect the build system or external dependencies
- `ci` - Changes to CI configuration files and scripts
- `chore` - Other changes that don't modify src or test files
- `revert` - Reverts a previous commit

### Scope

Commits here carry no scope. The subject says what changed.

### Subject

The subject contains a succinct description of the change:

- Use the imperative, present tense: "change" not "changed" nor "changes"
- Don't capitalize the first letter
- No period (.) at the end
- Keep it under 72 characters

### Body (Optional)

The body should include the motivation for the change and contrast this with previous behavior.

- Use the imperative, present tense
- Wrap at 72 characters
- Separate from subject with a blank line

### Footer (Optional)

The footer should contain information about Breaking Changes and reference issues that this commit closes.

**Breaking Changes** should start with `BREAKING CHANGE:` followed by a description.

**Closes** references should be on a separate line and use the format: `Closes #123, #456`

## Examples

```text
feat: snap earlier on the start page and let long scrolls through
```

```text
fix: say in the privacy policy that profiles rate players
```

```text
fix: retry a search after the API asked to wait

Keep the last results on the page and ask again once Retry-After has
passed, instead of showing an error until the visitor reloads.

Closes #142
```

```text
chore: update astro to v7.5.3
```

## Branch Naming Conventions

### Branch Format

```text
<type>/<ticket-or-description>
```

### Types

- `feature/` - New features
- `fix/` - Bug fixes
- `refactor/` - Code refactoring
- `chore/` - Maintenance tasks
- `docs/` - Documentation updates

### Branch Naming Rules

- Use kebab-case for descriptions
- Include ticket/issue numbers when applicable
- Keep names descriptive but concise
- Use lowercase letters

### Branch Examples

```bash
# With ticket number
feature/12-hero-counters
fix/34-search-retry

# Without ticket number
feature/stats-hub
fix/grade-letters
refactor/extract-api-client
chore/update-dependencies
docs/add-api-limits
```

## Gathering Git Context

Run this single command to gather all necessary information:

```bash
echo "=== BRANCH ===" && git rev-parse --abbrev-ref HEAD && echo "=== STAGED FILES ===" && git diff --staged --stat && echo "=== STAGED CHANGES ===" && git diff --staged
```

This provides:

- Current branch name
- Staged files summary → what the change touches
- Actual changes → determine commit type and write description

### Attribution

Never add Claude attribution: no `Co-Authored-By: Claude` trailer and no
"Generated with Claude Code" line, in commits, PR bodies, issues or comments.

### Author

If git has no user identity configured, commit as the author of the previous
commit instead of asking or inventing one:

```bash
git -c user.name="$(git log -1 --format=%an)" -c user.email="$(git log -1 --format=%ae)" commit ...
```

### Current branch (agents)

Changes reach `main` through a pull request: Cloudflare publishes `main`. On
`main`, create a branch before committing. On any other branch, use the
checked-out branch as-is.

## Parallel work and recovery

Separate worktrees are preferred when tasks need independent branches or Git
operations. Shared-checkout parallel work is also supported; follow the user's
preference rather than requiring isolation.

- Assign each writer files or hunks. Coordinate overlapping edits while other
  tasks continue. Read-only reviews can share either checkout arrangement.
- In a shared checkout, coordinate operations that change HEAD, the index, or
  working files: staging, commits, branch switches, merges, rebases, resets,
  restores, cleans, and stash application. Recheck status and HEAD immediately
  before acting; a status snapshot is not a lock.
- Stage only the task's files or hunks, inspect the staged diff, and commit only
  that scope. Preserve other tasks' staged and unstaged changes. Avoid blanket
  staging or whole-file commits when ownership is split within a file.
- Before a branch switch, history rewrite, cleanup, or recovery, preserve all
  affected work in scoped commits or a verified backup. Include untracked files
  and record the source HEAD and backup identifier. A dirty checkout is not
  permission to discard changes or stash another task's work.
- Stashes are shared across worktrees. Identify a stash by its exact commit SHA,
  check its contents, and apply that SHA rather than whichever stash is newest.
  Verify the restored work before dropping a stash; resolve its current selector
  to the recorded SHA immediately before dropping it.
- Resolve conflicts against the current target branch, preserving each change's
  intent. Before restoring an older whole file, inspect every newer change it
  would remove and carry forward the ones outside the intended recovery.
- Treat commit ancestry and patch equivalence as leads. Before skipping work as
  already merged, verify its implementation and intended behavior in the target
  tree, including changes that remained uncommitted beside that commit.
- Before integration, review the final diff against the current target, explain
  unrelated deletions or reversals, and run the relevant checks. Use the existing
  merge queue for PRs; coordinate direct integration into the same branch. A
  rejected push calls for inspecting new remote work, not force-pushing over it.

## References

- [Conventional Commits Specification](https://www.conventionalcommits.org/)
- [Semantic Versioning](https://semver.org/)
- [Keep a Changelog](https://keepachangelog.com/)
