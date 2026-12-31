# ship

Agent skills for the coding loop (plan → implement → check → review → PR), with the few scripts that make it more reliable than a prompt alone: a reviewer selector that picks the topics each of three reviewers checks, and their models with [Cloudflare Clef](https://developers.cloudflare.com/workers-ai/models/clef-flash/), and a machine-wide queue that limits how many checks run at once.

## Install

Needs Node 26.13 or later, git, and `gh` signed in for PRs. From a checkout:

```sh
pnpm install
for skill in skills/*/; do ln -sfn "$PWD/$skill" ~/.agents/skills/; done
```

The links follow the checkout, and the scripts resolve their files from it, so keep it in place.

## Skills

| Skill              | What it does                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `plan-out`         | Designs a change with you and writes `spec.md` and `implementation-plan.md`                                             |
| `implement`        | Hands the plan to a fresh session: branch, implement, checks, commit, `review-your-work`, then the PR                   |
| `review-your-work` | Loops `code-review` and fixes until a review comes back clean                                                           |
| `code-review`      | Plans the reviewers with `select-reviewers.ts`, runs each as a subagent on its model, verifies every finding            |
| `review-pr`        | Reviews someone else's PR with `code-review`, taking its existing threads into account and checking visual changes live |
| `checks`           | Runs check commands through `check.ts`, the machine-wide queue                                                          |
| `pr`               | Opens or updates the branch's PR with a fast-to-review body                                                             |
| `ship-conventions` | Prints the design conventions that apply to the repo, and any other topic on demand                                     |
| `test-audit`       | Fixes or removes the tests that fail the test-case rules, one auditor subagent per slice in turn                        |
| `update-package`   | Updates outdated dependencies: one PR for the low-impact ones, one per impactful change, a report of what was held      |

## Reviewer selection

`skills/code-review/scripts/select-reviewers.ts --base <ref> [--head <ref>]` prints a review plan as JSON. Each reviewer brief in `skills/code-review/reviewers/` has deterministic triggers (paths, added lines, file kinds); every topic whose triggers match the change is picked, and picked topics are grouped under the spec, standards and design reviewers. One Clef call then:

- adds topics whose triggers missed but whose scope the change touches (probability 0.5 or more);
- adds convention topics of the repo's stack whose triggers missed, the same way;
- rates the change's risk, which picks the model of each topic without its own; a reviewer runs on the highest of its topics': `haiku` when trivial, `sonnet` when routine, `opus` when risky.

Clef is never required. Without credentials, with `--no-clef`, or when the call fails or takes over 30 seconds, the triggers alone decide, reviewers run on `sonnet` (`opus` with security picked), and the plan's `clefSkipped` says why. Clef reads `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (a token with the Workers AI permission) from the environment, or else `~/.ship/credentials.json`:

```json
{ "cloudflare": { "accountId": "…", "apiToken": "…" } }
```

## Check queue

`skills/checks/scripts/check.ts '<command>'` runs the command once a place is free: at most 3 checks run at once across all sessions on the machine (`SHIP_CHECK_LIMIT` changes it). Each waiting or running check holds a ticket file in `~/.ship/check-queue` (`SHIP_CHECK_QUEUE` overrides it), named by arrival time; a check runs when fewer live tickets than the limit are ahead of its own. A ticket whose process died is removed by the next check that sees it. `check.ts --status` lists the queue.

## Conventions

`conventions/` holds the programming philosophy and conventions the skills apply in any repo: one Markdown file per topic (naming, comments, Effect, error handling, testing, TypeScript, Svelte, styling and more), plus the `software-design-philosophy`, `codebase-design` and `testing` references. A topic applies when a git-tracked `package.json` depends on its stack (or a `tsconfig.json` is tracked, for TypeScript). See `conventions/README.md`.
