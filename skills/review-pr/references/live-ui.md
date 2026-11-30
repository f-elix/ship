# Live UI check

Run it when the PR changes visible layout, components, CSS, user-facing text, empty, loading or error states, or flags controlling what renders, or when a live look can settle a specific visual or interaction claim. Skip it for pure backend, config, docs, test-only or type-only diffs, and say why in the report.

## Find the environment

Read the repository's preview and deployment guidance (AGENTS.md, CLAUDE.md, its docs) and any project memory. Find the preview through the PR's status checks (`gh pr view <pr> --json statusCheckRollup`), deployment links or bot comments, and use the one built from the reviewed head SHA; record its URL and revision. A stale preview cannot show the PR's behavior. When a preview fails, check its deployment status and shared-service health before blaming the PR; another PR's preview can tell a shared outage apart but cannot verify this PR's UI.

When there is no preview and the repository documents running the app locally, run it from the review checkout on a free port of your own, never a port the repository's dev scripts pin, and label those observations as local.

## Browser and sign-in

Use the browser tools this session has and follow their skill. Take a snapshot of each page to find its controls before acting on them. When no browser tool is available, say so in the report and go on with the source review.

Sign in with the repository's documented test account when it has one: credentials in a gitignored file named in its docs. A temporary worktree lacks gitignored files, so read the file from the original checkout. Parse it as data (a dotenv parser), never source it as shell code. Pass the values only to the login fields through the browser tools, and only on the app's or its identity provider's expected login origin; keep them out of shell output, the report and screenshots. Sign in without asking the user. When the file or a value is missing, the login is rejected, or MFA or another challenge blocks it, report that blocker, don't retry a rejected login, and ask the user for the missing step. Without a documented test account, ask the user to sign in with their own account. When access stays blocked, report the states you could not reach.

### Broker Portal

- **Preview:** the `<!-- branch-preview -->` bot comment gives the preview URL and commit. Use that URL rather than guessing a host.
- **Preview login:** `.env.review-agent` in the user's checkout holds `REVIEW_AGENT_EMAIL` and `REVIEW_AGENT_PASSWORD`. On the login page, click the email/password login link (find it by its label in the snapshot; use the form directly when it is already shown), fill both fields, submit, wait for the redirect, and check the protected page renders beyond login. Sign in again the same way if the session expires.
- **Local:** follow "Browsing & diagnosing the running app (authenticated)" in `tests/e2e/README.md`. With the test database initialized, `yarn test-db:start`, then serve on your own port in 5200–5299 (`yarn dev:test` pins :4173): `APP_URL=http://localhost:<port> yarn cross-env APP_ENV=testing varlock run --inject vars -- vite dev --port <port>`. Then `APP_URL=http://localhost:<port> yarn dev:auth-state`, and open (or recreate) the `playwright-auth` browser session, which loads `playwright/.auth/0.json`; the plain `playwright` session has no sign-in. Minting the state does not create the user or broker in the database: report missing data rather than running migrations or seeds.

## Inspect the affected states

List the interactions and states the PR changes. For flag-gated behavior, look at the flag both on and off, using a session-only override when one is documented, and restore it afterwards. Changing shared flags, records or data is beyond a review; report a state you cannot reach without it. Look at empty, loading and error states where the change touches them. The author's screenshots show intent, not behavior.

Screenshot every visual failure and record the interaction, state, viewport and what goes wrong.

## Into the report

A **Live UI check** section: the environment and revision, what you looked at, each failure with its screenshot, and the states you could not reach, or the reason the check was skipped. Observed failures go into the findings as must-fix or nit like any other, marked as observed in the running app. Keep what you saw, what you infer, and what you could not check apart, and report a failed preview or a sign-in wall as an access limit unless the evidence ties it to the PR.
