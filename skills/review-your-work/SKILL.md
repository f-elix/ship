---
name: review-your-work
description: Review your own changes with the code-review skill and fix findings until a review comes back clean.
---

# Review your work

A loop of rounds over your own change. Each round, labelled "round N of 3" in your report and in the prompt you hand to `code-review`:

1. **Review.** Run the `code-review` skill in a fresh subagent, so it reviews with none of your reasoning. Run it in the foreground (with Claude's Agent tool, `run_in_background: false`) and wait for its report: when you run as a subagent yourself, ending your turn to wait ends your run, and its report never reaches you. Hand it the target (your branch's base as `--base`, working tree included), the intent (the spec and plan paths, or the goal in a few lines when there are none) and, from round 2, the previous findings: last round's must-fix findings and nits, with ids.
2. **Fix.** Fix every confirmed must-fix finding and nit. Keep each `tradeoff` in a list for the PR body; it is the user's decision, not a fix.
3. **Check.** Run the project's checks with the `checks` skill until they pass.

The loop ends when a round comes back **clean**: no must-fix findings or nits, every previous finding `fixed`. Run at most 3 rounds: after round 3 is fixed and checked, stop and report what is still open.

Stop early and report to the user when a must-fix finding comes back `unfixed` a second time, or when fixing one would contradict the spec or the plan: give the finding, its evidence and what you tried.

When done, report the rounds run, the tradeoffs collected, and anything left open.
