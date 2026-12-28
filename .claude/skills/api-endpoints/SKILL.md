---
name: api-endpoints
description: Check every deadlock-api endpoint the website uses against the live API and its OpenAPI document, and update the site when one has changed, moved, been deprecated or stopped returning data. Use when asked to "check the API endpoints", "is the API still working", or when a stats page stays empty, shows an old day's numbers, or the build writes no copies.
---

# Check and update deadlock-api endpoints

The stats pages read everything from the community API at `api.deadlock-api.com`. It is not from Valve and changes without notice. This skill finds every endpoint the site depends on, checks it against `/openapi.json` and a live answer, and fixes what drifted.

Adapted from the skill of the same name in [deadlock-stats](https://github.com/deadlock-stats/deadlock-stats), which is modeled on deadlock-mod-manager's `stats-dashboard-endpoints` (GPL-3.0).

## Where the endpoints live

| File | Role |
| --- | --- |
| `src/lib/api.ts` | The only way to the API: how long answers are kept (`ttlFor`), how many requests run at a time, `Retry-After`. |
| `src/lib/*.ts`, `src/scripts/*.ts` | The requests, in the visitor's browser. |
| `src/pages/stats/` | The copies made during the build (`*.json.ts`). |

Answers are typed in TypeScript and not checked at runtime, so a renamed field shows up as an empty or wrong number, not as an error.

## Step 1: Collect the requests

```bash
git grep -nE '/v1/[a-z]' -- src scripts
```

For each path, note the query parameters the code sends and the fields it reads.

## Step 2: Check against OpenAPI

Save `https://api.deadlock-api.com/openapi.json` outside the repository. For every path: it exists, its GET is not `deprecated`, every parameter the site sends is still declared, and the fields the code reads still exist with the same type. Read the operation's description for rate limits.

## Step 3: Request each endpoint once

Use real parameters, such as a hero ID from `/v1/assets/heroes` and an account from `/v1/leaderboard/Europe`, and compare the answer with the fields the code reads. Keep the number of requests small: the statistics share one budget. Never send `force_refetch`, and call neither the live broadcast nor `/v1/sql`.

`HTTP 429` and network errors are not drift. Wait for `Retry-After` and ask again.

## Step 4: Classify and fix

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `HTTP 404` | Endpoint moved or removed | Find the replacement in OpenAPI and update the path everywhere, including `ttlFor`. |
| `HTTP 400` | A parameter was renamed or dropped | Rename it. Change values only if the meaning changed. |
| `deprecated` in OpenAPI | Still works, replacement announced | Move to the replacement now. |
| Empty or `NaN` numbers | A field was renamed, retyped or dropped | Update the type and the code that reads the field. |
| Empty array | A filter is too strict, or the data moved | Look at the raw answer; the sample limit or the time window may need loosening. |

- Change only what drifted.
- The pure files in `src/lib` that come from the app (see "Stats" in [README.md](../../../README.md)) change in both repositories. Name them in the report.
- Every request goes through `src/lib/api.ts`. No endpoint that is Patreon-only, needs a key, or has a limit a public page would exceed.

## Step 5: Verify

```bash
pnpm check
pnpm build
pnpm test
```

Then open the affected pages in `pnpm dev` and confirm they show live data. Report which endpoints changed and what the visitor will notice.

Do not commit. Leave the changes for the user to review.
