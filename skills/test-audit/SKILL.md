---
name: test-audit
description: Audit a repo's existing tests against ship's test-case rules and fix or remove the ones that fail them, with one auditor subagent per slice of the suite. Use when asked to audit, prune or clean up the tests, or to hold the test suite to the conventions.
---

# Test audit

Hold every existing test to rules 1 to 3 of the test-case rules. A test that fails them is **updated** when its behaviour has no other test and only the assertion is wrong, **deleted** otherwise. The audit adds no tests: a gap goes in the PR.

1. **Branch.** On the default branch, create a branch for the audit. When `git status` shows changes you did not make, ask before going on.
2. **Slice.** List the tracked test files with their line counts. Group them by domain into slices of about 2,000 to 3,000 lines, keeping a domain's tests at every level together. Every test file is in exactly one slice; shared test helpers are in none.
3. **Audit.** Run `node <ship-conventions skill dir>/scripts/conventions.ts test-cases` for the rules' path. For each slice in turn, start one general-purpose subagent with the brief below filled in, and wait for its report before starting the next: auditors break code to see tests fail, so two at once would see each other's breaks. Retry one that fails once.
4. **Re-verify.** For each deletion a report says leaves a gap, read the deleted test (`git show HEAD:<path>`) and the code: restore the test when it covered the gap. Read each update's diff: it names the same behaviour and its auditor saw it fail against broken code. Check that `git diff --stat` shows no source file changed, then remove shared-helper options only deleted tests used.
5. **Check** with the `checks` skill until every check passes, then commit, naming the rules applied.
6. **Open the PR** with the `pr` skill. Its body lists the updates and deletions with their reasons, a `Not covered:` list (rule 12) and a `Found while auditing:` list of the code auditors reported as wrong, with `file:line`.

End with the PR's URL, the counts of tests updated and deleted, and the "Found while auditing" list.

## Auditor brief

> Audit the tests in `<slice paths>` of the repo at `<absolute checkout path>`, and change no other test file. Never use git stash; do not commit.
>
> Read `<test-cases.md path>` and apply rules 1 to 3 to each test, reading the code under test. Skim `<AGENTS.md, glossary, standards files>` for domain context. Call assertions stay at these edges: `<the slice's edges>`.
>
> - Update a failing test only when its behaviour has no other test, and only in how it proves that behaviour, never which one. Break the code it covers, see it fail, restore the code (rule 8).
> - Delete a failing test otherwise, and a test of a shipped migration unless it checks the current schema in a way no other test does.
> - Merge tests that differ only in input into one table-driven test, keeping every case that catches a distinct bug.
> - When the honest assertion would fail because the code is wrong, leave the test and report the code. Leave a test you are unsure about. Do not fix code.
> - Remove the helpers, fixtures and imports your changes leave unused, then run your files and the linter on them with the `checks` skill.
>
> Report compactly, per file: each deleted test with its rule and the reason; each updated test with its rule, what it asserts now and the code you broke; any gap a deletion leaves; code that looks wrong; files that failed before your changes.
