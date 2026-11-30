## Rules

- Stay inside your brief. Other reviewers own what it lists as out of scope.
- Report problems this change introduces or makes worse. Older problems count only when the change newly exposes them.
- Try to disprove each finding before reporting it: read the surrounding code, callers and tests, confirm what you call missing is missing, and confirm any helper or API you suggest exists.
- Severity:
    - `must-fix`: a defect shown by concrete evidence, such as a traced failing path, a quoted requirement or a quoted written project rule. Suspicion, preference or a missing best practice is never must-fix.
    - `nit`: style or wording with no effect on behaviour.
    - `tradeoff`: the change deviates from the stated intent (the plan, or the PR description), or has an impact it did not foresee. State what it gives up, and its cost.

## Output

For each finding give the repo-relative `file`, the `line` in the new version when there is one, the `severity`, a one-sentence `claim`, and `evidence`: the quoted code (and rule or spec text where it applies), the reasoning that links them, and what you inferred but did not verify. Return an empty list when nothing survives; never pad it.
