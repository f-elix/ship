---
name: review-pr
description: Review someone else's GitHub pull request from its number or URL with the code-review skill, taking its existing review threads into account and checking visual changes live on the PR's preview. Produces a chat report; posts to GitHub only when asked.
---

# Review a PR

1. **Pin the PR.** `gh pr view <pr> --json number,url,title,body,author,state,baseRefName,headRefName,baseRefOid,headRefOid,files,commits,statusCheckRollup`. Fetch both sides: `git fetch origin <baseRefName> pull/<number>/head`, and check that the fetched head is `headRefOid`. Record the base and head SHAs; the whole review uses them.
2. **Get a checkout of the head.** When the working tree is clean, `gh pr checkout <number>`. Otherwise, `git worktree add --detach <temp dir> <headRefOid>` and review there; remove the worktree at the end.
3. **Read the existing feedback**, every page: `gh api --paginate repos/{owner}/{repo}/pulls/<number>/comments`, `.../pulls/<number>/reviews` and `.../issues/<number>/comments`. It stays with you: reviewers never see it.
4. **Review.** Run the `code-review` skill from the checkout with `--base <base SHA> --head <head SHA>`, the PR's title and body as the intent, and any spec the PR links to (an issue, a doc) as well.
5. **Check the UI live** when the PR changes what renders: follow [live-ui.md](references/live-ui.md), in parallel with the review.
6. **Check the head did not move**: `gh pr view <pr> --json headRefOid`. When it did, say which SHA you reviewed.
7. **Report** in chat: the code-review report and the Live UI check section, minus findings an existing thread already raised (name the thread instead), plus existing threads your review shows are wrong or already fixed.

Post to GitHub only when the user asks: one review on the reviewed head with `gh api repos/{owner}/{repo}/pulls/<number>/reviews`, an inline comment per finding on a diff line, the rest listed in the body; `REQUEST_CHANGES` when there is a must-fix finding, `COMMENT` otherwise. Never approve.
