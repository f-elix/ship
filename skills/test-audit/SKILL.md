---
name: test-audit
description: Audit a repo's existing tests against ship's test-case rules and remove the ones that fail them, with one auditor subagent per slice of the suite. Use when asked to audit, prune or clean up the tests, or to hold the test suite to the conventions.
---

# Test audit

Remove every test that fails rules 1 to 3 of the test-case rules: tautological, pinned to the implementation, or low-signal. The audit only removes. It adds no test and strengthens no assertion, and what it finds missing goes in the PR. You lead: you slice the suite, brief the auditors, re-verify their riskiest deletions, run the checks and open the PR.

## 1. Read the rules

From the repository root, run `node <ship-conventions skill dir>/scripts/conventions.ts test-cases` and read rules 1 to 3. The repository's own written rules (AGENTS.md, CLAUDE.md, its docs) win where they conflict.

## 2. Branch

On the default branch, create a branch for the audit. When `git status` shows changes you did not make, ask before going on.

## 3. Slice the suite

List every tracked test file with its line count (`git ls-files` filtered on the repo's test naming, piped to `wc -l`). Group the files into slices by domain folder, about 2,000 to 3,000 lines each and at most 6 slices, keeping a domain's client, server and component tests together so an auditor sees the repeats across levels.

A slice is a concrete list: file paths, or folders whose every test file it owns. Every test file belongs to exactly one slice. Shared test helpers (a test database, fakes, fixtures used by several slices) belong to no slice: you clean them up in step 5.

The step is done when the slices, side by side, cover every test file once.

## 4. Dispatch the auditors

Start one general-purpose subagent per slice, all in parallel, each with the brief below, filled in. Before sending, read each brief once for a placeholder left unfilled: an auditor handed none of its files audits nothing, and you lose a round trip.

> You are pruning tests in the repo at `<absolute checkout path>`. Run everything there; never use git stash; do not commit.
>
> Read the rules: `<the test-cases.md path step 1 printed>`. Rules 1 to 3 apply to every existing test. Skim `<the repo's AGENTS.md, glossary and standards files>` for domain context.
>
> Audit only these files; other agents own the rest: `<the slice's paths>`.
>
> For each test case, read the code under test and judge it against rules 1 to 3:
>
> - Delete a test whose assertions would still pass with the code under test stubbed, because they assert what setup or a fake produced (rule 1).
> - Delete or strip a test pinned to the implementation: call or order assertions on internal functions, intermediate state, which helper ran. Call assertions at the edges stay: `<the slice's edges, such as the payment provider's requests, emails sent, external HTTP>` (rule 2). When a test's behaviour assertion is good but it also asserts an internal call, remove that assertion alone.
> - Delete a low-signal test (rule 3): what the type checker guarantees, a `toBeDefined()`-only check, the behaviour of a library or framework (`<the repo's libraries, such as its schema library, its SDKs, its database>`), coverage padding, and a test that only repeats a failure mode another test already catches, in the slice or elsewhere by grep. Every test you keep catches a bug you can name that no other test catches.
> - A migration test earns its place only while its migration can still run against old data. Check whether the migration has shipped (the deploy flow, the migration files' git log, ADRs). A test of a shipped migration whose tables a later migration rebuilt, or that stops the migrations short of the current schema, pins history: delete it. Keep the assertions that check the current schema in a way no other test does.
> - Remove only tests and assertions, plus the helpers, fixtures and imports they leave unused. A test you are unsure about stays.
>
> Then run your files with the repo's test runner and confirm they pass, and run the linter on the files you changed. Report a file that failed before your changes; do not fix code.
>
> Report, per file, each removed test by name with its rule number and one line saying why it catches no bug; the tests you kept though borderline; any gap a deletion leaves; and any behaviour of the code that looks wrong, unfixed. Keep the report compact.

The step is done when every auditor has reported. Retry an auditor that fails once.

## 5. Re-verify and clean up

- For each deletion a report says leaves a gap, and each deleted file, read the deleted test with `git show HEAD:<path>` and the code it covered. When the test did exercise the gap, restore it. When it never did, the gap was already there: it goes under "Not covered" in the PR.
- Remove options and exports of shared test helpers that only deleted tests used.
- Read `git diff --stat` for a file outside every slice that an auditor changed, and look at why.

## 6. Check

Format the changed files and run the repo's lint, typecheck and full test suite with the `checks` skill until every check passes.

## 7. Commit and open the PR

Commit with a message naming the rules applied. Open the PR with the `pr` skill. Its body groups what went by kind (repeats, library behaviour, implementation pinning, tautological, shipped migrations), names each deleted file with its reason, and adds two lists:

- `Not covered:` each gap the audit found, existing before it or left by a deletion, with its reason.
- `Found while auditing:` each piece of code an auditor reported as looking wrong, with its `file:line`, left unchanged for the user to decide.

End with the PR's URL, the count of tests removed and files deleted, and the "Found while auditing" list.
