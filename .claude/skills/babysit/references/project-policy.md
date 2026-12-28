# Deadlock Stats website babysitting policy

Use the shared workflow in [SKILL.md](../SKILL.md) with these repository rules.
The user's explicit readiness criteria take precedence when supplied.

## Checks and reviews

Use required checks when configured. If none are configured, every reported
check gates readiness. If the PR has no checks at all, run the local checks
before calling it ready:

```powershell
pnpm check
pnpm build
pnpm test
```

`pnpm test` checks `dist/`, so it comes after the build.

Unresolved actionable review threads and the latest `CHANGES_REQUESTED` block
readiness. When a failure also reproduces on the base branch, report it and ask
whether to exclude it.

## Verification, history, and decisions

Follow [git-conventions](../../git-conventions/SKILL.md) for scoped commits.
Use the `rebase` / `fix-pr` skills as appropriate, with the PR's actual base.
Verify the affected behavior before pushing. For visible changes, look at the
page in `pnpm dev`, on a desktop and a phone width.

Ask in one batch about anything that touches what [README.md](../../../../README.md)
promises (no cookies, nothing stored, which servers a page asks, the content
security policy, the imprint values), new dependencies, personal data, or
out-of-scope work. Give a recommendation
and stop watching for handoff.

A babysitting request alone does not authorize merging, enabling auto-merge,
or promoting a draft. Report readiness and leave those actions to the user
unless the user explicitly requested a workflow that authorizes them.
