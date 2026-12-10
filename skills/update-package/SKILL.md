---
name: update-package
description: Update outdated dependencies: one PR for the low-impact updates, one per impactful change, and a report of what was held back.
disable-model-invocation: true
---

# Update packages

Bring every outdated dependency to its latest version, or report why not. Each update lands in one of three places:

- **Batch**: the single PR of low-impact updates. An update is low-impact when the repo needs a fix of a dozen lines or fewer for it, or when it cannot change production behaviour (dev tooling, type definitions, test-only packages).
- **Own PR**: every other update, in a PR of its own. Packages that must move together share one: a framework and its plugins, a package and its `@types`, a family released in lockstep, a peer range that ties two together.
- **Held**: an update the repo should not take or cannot take now, with the reason: pinned on purpose (a comment, an `overrides`/`resolutions` entry, an ignore rule in Renovate or Dependabot config), blocked by another package's peer range, needing a runtime or engine upgrade, deprecated with no replacement, or failing checks with no fix in reach.

## Steps

1. **Base.** Use the branch the user named as the base, the default branch otherwise. Leave changes you did not make alone; when `git status` shows any, ask before going on. `git fetch origin <base>`.
2. **Inventory.** Run the package manager's outdated command for every workspace (`pnpm outdated -r --format json`, `npm outdated --json`, `cargo outdated`…), and list the current and latest version of each outdated package, with whether it is a production or dev dependency.
3. **Assess** every outdated package. Read its release notes for every version between the current and the latest (`gh release view`, the changelog in its repository or published package). For each breaking change, search the repo for the API it touches and note the files and lines a fix needs, and whether production code runs through them. For each new feature or API, look for repo code it could replace or simplify (a workaround, a hand-rolled helper, a polyfill, a deprecated call) and note the sites. The step is done when every outdated package has a group, a target version and a place, and every breaking change has its sites in the repo or a note that the repo does not use it.
4. **Plan the PRs.** Write the plan to a scratch file: the batch, each own-PR group with its breaking changes, and the held packages with their reasons.
5. **Update**, one PR at a time, the batch first. For each, start one general-purpose subagent with the brief below filled in, and wait for its report before starting the next: they share the checkout. When the batch's report sends packages back as impactful, give each its own PR. When a report says no PR was opened, the packages are held with its reason.
6. **Report** to the user:
    - **Held**: each package, its current and latest version, and why it was not updated.
    - **Impactful changes made**: per own PR, its URL, the packages and versions, the breaking changes, the code changed for them and what in production behaves differently.
    - **Batch**: its URL and the packages it updates.
    - **Worth adopting**: each new feature or API the repo could use, with the package and version that brings it, the sites it would replace or simplify, and the gain. The updates adopt none of them.
    - The PRs all touch the lockfile, so each merge leaves the others to regenerate theirs on rebase: give the merge order that keeps this cheapest.

## Updater brief

> Update `<packages with current → target versions>` in the repo at `<absolute checkout path>`, as `<the batch | one impactful change>`.
>
> Breaking changes found, with their sites in the repo: `<from the assessment>`. Release notes: `<links>`.
>
> 1. From `origin/<base>`, create the branch `deps/<short name>`.
> 2. Update the packages with the repo's package manager, so the manifest and the lockfile both change.
> 3. Make the code changes the update needs. Follow the repo's written rules (AGENTS.md, CLAUDE.md).
> 4. Run the repo's checks with the `checks` skill until every one passes.
>     - In the batch: when a package needs more than a dozen lines of fixes, or changes production behaviour, revert it and report it as impactful instead.
>     - When checks cannot pass without a fix out of reach, open no PR: revert, delete the branch, and report why.
> 5. Commit, saying which packages moved and what code changed for them.
> 6. For an impactful change, run the `review-your-work` skill.
> 7. Open the PR against `<base>` with the `pr` skill. Its summary lists each package's version change, and for each breaking change, the code changed for it and what behaves differently.
> 8. Check out `<base>` again.
>
> Report compactly: the PR URL or why none was opened, each package's version change, each breaking change and the code changed for it, any package sent back as impactful, and the tradeoffs review-your-work collected.
