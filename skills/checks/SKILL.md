---
name: checks
description: Run a project's checks (typecheck, lint, tests, build, formatter) through a queue that limits how many run at once across every agent session on this machine. Use whenever you run a check command.
---

# Checks

Run every check command through the machine-wide queue, from the directory the command belongs in:

```sh
node <this skill's dir>/scripts/check.ts '<command>'
```

e.g. `node …/check.ts 'pnpm test'`. At most 3 checks run at once on this machine (`SHIP_CHECK_LIMIT` changes it); it waits for a free place in arrival order, then runs the command in a shell; the output and exit code are the command's own. The limit keeps parallel sessions from exhausting memory. `check.ts --status` lists the queue.

Find the commands in the repository's written rules (AGENTS.md, CLAUDE.md, CONTRIBUTING.md), then its scripts (`package.json`, `Makefile`, `justfile`, CI workflows). Prefer one aggregate command (`pnpm check`) when the repo has one. Run the formatter in write mode on the changed files, then the checks.

A wait can be long while another session's tests run: give the command a generous timeout, or run it in the background and wait for it.
