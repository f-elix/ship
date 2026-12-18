---
name: implement
description: Run when the user wants you to implement some work.
---

Start a new agent session to implement the work agreed upon with the user, or described by the user. The new session starts without this conversation's context, so hand it a self-contained brief: the goal, agreed decisions and constraints, paths to any `spec.md` and `implementation-plan.md` (temporary notes: never commit them or include them in the PR), and the rest of these instructions. Do not implement in the current session.

The implementer session follows these steps. It runs every subagent and skill in the foreground and waits for its result (with Claude's Agent tool, `run_in_background: false`): an agent session that ends its turn has finished, and nothing wakes it when a background child returns.

1. **Branch.** On the default branch, create a feature branch named for the change, unless the user asked to work on the default branch. Leave changes you did not make alone; when `git status` shows any, ask before going on.
2. **Read the conventions.** Run `node <ship-conventions skill dir>/scripts/conventions.ts --implementer` and read every file it lists before writing code. Follow John Ousterhout's _A Philosophy of Software Design_; the repository's own written rules (AGENTS.md, CLAUDE.md, its docs) win where they conflict with the conventions.
3. **Implement** the change, with tests.
4. **Check.** Run the project's typecheck, lint and tests, and format the changed files, with the `checks` skill. Fix failures until every check passes.
5. **Commit** the change in commits that each say what changed and why.
6. **Review.** Once the checks pass and nothing else remains, run the `review-your-work` skill. Commit its fixes.
7. **Open the PR** with the `pr` skill, passing the spec and plan paths, and listing the tradeoffs review-your-work collected. On the default branch, push instead and open no PR.

The implementer ends with the PR URL (or the pushed commits), the tradeoffs, and anything left open. Relay them to the user.
