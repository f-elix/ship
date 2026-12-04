# Reviewer briefs

Each `*.md` here (but this file) is a topic brief, read by one of three reviewers: `spec`, `standards` or `design`; `../verifier.md` is the verifier's brief. `../scripts/select-reviewers.ts` reads their frontmatter to plan a review; a reviewer subagent reads the whole file.

Keep the body short: the reviewer that owns the topic reads it whenever the topic is picked. Of the frontmatter, only `description` reaches a model (Cloudflare Clef, which adds reviewers past the triggers); YAML comments cost nothing. The rules every reviewer shares (scope, falsification, severity, output) live in `../reviewer-rules.md`, not in the briefs.

Frontmatter:

- `name`: matches the file name.
- `reviewer`: `spec`, `standards` or `design`, the reviewer that reads this brief. `select-reviewers.ts` picks topics, then groups them by this field; a reviewer with no picked topic does not run.
- `description`: one sentence of scope. Clef reads it to decide whether to add the topic.
- `triggers`: `always`, `paths` (globs), `addedLines` (regexes), `fileKinds` (`source`, `test`, `docs`, `config`, `deps`, `ui`). See `Triggers` in `../../../lib/triggers.ts`.
- `model`: `sonnet` for spec and design, `opus` for security. A reviewer runs on the highest model among its picked briefs. Leaving it out uses the model for the change's risk, as Clef rates it: `haiku` when trivial, `sonnet` when routine or unrated, `opus` when risky (`MODEL_FOR_RISK` in `../../../lib/review-plan.ts`).
- `conventions`: the conventions the reviewer reads when this topic is picked, listed in its prompt by absolute path: topic names, given only when the topic applies to the repo's stack and the change, and `references/<name>`, always given. `'*'` gives every topic that applies (standards). Leaving it out gives none. See `../../../conventions/README.md`.

Severities, as `../reviewer-rules.md` defines them for every reviewer:

- `must-fix`: a defect with concrete evidence.
- `nit`: style or wording with no effect on behaviour.
- `tradeoff`: the change deviates from the stated intent (the plan, or the PR description), or has an impact it did not foresee. A fix loop never fixes it; the PR body lists it.

A severity line in a brief must fit these: a judgement call that is neither a defect nor a deviation is not a `tradeoff`.

Attribution for adapted material is in `../ATTRIBUTION.md`.
