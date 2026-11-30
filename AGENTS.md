# AGENTS.md

- `skills/` holds the skills; `lib/` the code their scripts share; `conventions/` the topics the scripts select. Scripts are plain TypeScript run by Node's type stripping (`node script.ts`): no build, no framework, `yaml` the only dependency.
- Skills are installed by symlinking their directories, and Node resolves a script's symlink, so scripts reach `lib/` and `conventions/` through relative paths from their real location. Scripts print absolute paths for anything an agent reads.
- Scripts degrade instead of failing where the loop can go on: a Clef failure falls back to the triggers; a dead process's check ticket is removed.
- pnpm runs scripts on the Node version in `devEngines`.

## Verify

Run `pnpm check` and `pnpm format`.
