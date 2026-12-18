---
name: code-review
description: Review a code change with ship's three reviewers (spec, standards, design), each given the topics that fit the change, then verify every finding. Use when asked to review a branch, a commit range or local changes, or when another skill (review-your-work, review-pr) needs a review.
---

# Code review

Each reviewer is a fresh subagent that sees its topic briefs, the change and its intent, never another reviewer's output. A verifier subagent then tries to falsify every finding. You coordinate: you pick nothing by hand, add no findings of your own, and change no code.

Run every subagent in the foreground and wait for its result (with Claude's Agent tool, `run_in_background: false`); never end your turn while one runs. You often run as a subagent yourself, and a subagent that ends its turn has finished: the results of background children never reach it.

## Inputs

Settle these before step 1; the caller may hand them to you:

- **Target**: a `--base <ref>` and, for committed work only, a `--head <ref>`. Without `--head`, the target is the working tree (untracked files included) against the merge base of `--base` and `HEAD`. Local changes: `--base HEAD`. A branch: `--base <its base branch>`, adding `--head HEAD` when uncommitted work must stay out. Ask when the target is ambiguous.
- **Intent**: the absolute paths of `spec.md` and `implementation-plan.md`, or a PR's title and body. Without one, `spec` reviews against the commit messages and says so.
- **Previous findings** (optional): the verified must-fix findings and nits of the last round that a fix was meant to resolve, as review-your-work passes them.

## 1. Plan the review

From the repository root, run:

```sh
node <this skill's dir>/scripts/select-reviewers.ts --base <ref> [--head <ref>]
```

It prints JSON: `reviewers` (at most three: `spec`, `standards`, `design`, each with the `briefs` of the topics picked for it, its `model`, the `reasons` they were picked and the absolute paths of the `conventions` it reads), `risk`, `topics`, `verifier` and `conventionsDir`. A reviewer none of whose topics were picked is absent. Cloudflare Clef adds topics past the briefs' triggers and rates the risk that picks each model; `clefSkipped` says why it did not answer, and the plan then rests on triggers alone. An empty change exits 1: report that there is nothing to review.

## 2. Dispatch the reviewers

Start one subagent per planned reviewer, all in parallel (one message with a call each, all in the foreground), each on its planned `model` and read-only. Each prompt holds, in this order:

1. `You are the "<name>" reviewer of a code change. Read these topic briefs and follow them: <the briefs' paths, one per line>. Cover only those topics; the others belong to other reviewers.`
2. When `conventions` is non-empty: the list of those paths, and `Read these convention files before reviewing; a topic's details file follows its base file. A rule quoted from them counts as a written project rule, like one in AGENTS.md. Where they conflict with the repository's own written rules (AGENTS.md, CLAUDE.md, its docs), the repository wins.`
3. The target: the exact `git diff` and `git log` commands for it, and where to read source (the checkout, or the worktree a caller made).
4. The intent: the plan paths, or the PR's title and body quoted in full.
5. The contents of [reviewer-rules.md](reviewer-rules.md).

The step is done when every reviewer has returned its findings list. Retry a reviewer that fails once, then report it as not run.

## 3. Verify

Number every finding across reviewers from 0, as `index. reviewer | severity | file:line | claim | evidence`. Start one subagent on `verifier.model`, read-only, whose prompt holds: `Read your brief at <verifier.brief> and follow it.`, `conventionsDir`, the target and intent as in step 2, the numbered findings, and the previous findings with their ids. Skip it when there are no findings and no previous findings.

Keep the findings it confirms; merge each duplicate into the finding it names, keeping the highest severity of the kind.

## 4. Report

- The target and the reviewers that ran, with their models and the plan's `risk`.
- The confirmed findings grouped `must-fix`, `nit`, `tradeoff`, each with `file:line`, the claim, the evidence and the verifier's proof label.
- For each previous finding: `fixed` or `unfixed`, with the verifier's evidence.
- Reviewers that failed, and `clefSkipped` when set.

A review with no confirmed must-fix findings or nits, and every previous finding fixed, is **clean**: say so in one line.
