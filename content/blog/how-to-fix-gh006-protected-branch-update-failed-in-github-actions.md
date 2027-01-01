---
title: "How to Fix “GH006: Protected Branch Update Failed” in GitHub Actions"
date: 2026-12-28
category: "Git"
medium: https://medium.com/@khawaja.muhammad.mushood/how-to-fix-gh006-protected-branch-update-failed-in-github-actions-1cb1ae1d4402
---

_Your workflow can’t push to main, and giving the token more permissions won’t help. Here are three fixes that work, and how to pick one._

Your release workflow bumps the version, commits, and then dies on the last line:

```plaintext
remote: error: GH006: Protected branch update failed for refs/heads/main.
remote: error: Changes must be made through a pull request.
 ! [remote rejected] main -> main (protected branch hook declined)
```

Nothing is broken. You told GitHub that nobody pushes straight to main, and your workflow counts as somebody.

If you locked the branch after reading [my post on blocking direct pushes to main](/blog/shielding-your-production-code-how-to-restrict-github-pushes-to-a-staging-only-workflow/), this is often the next wall. Please don’t fix it by switching the protection off.

## Read the second line first

GH006 only says the push was refused. The line below it says which rule refused it:

-   **Changes must be made through a pull request:** direct pushes are blocked.
-   **At least 1 approving review is required:** same problem, plus a reviewer.
-   **Required status check “build” is expected:** the new commit has no passing check, and it can’t have one, because it didn’t exist until a second ago.
-   **Cannot force-push to a protected branch:** something in your script is rewriting history. Fix the script, not the rule.

If you see GH013: Repository rule violations found instead, your repo uses rulesets, the newer system. The fixes below still apply.

## Why “contents: write” doesn’t help

The first thing most people try is this:

```yaml
permissions:
  contents: write
```

You need it to push to an ordinary branch. But permissions decide whether a token can write to the repo at all. Branch protection decides what may land on main. Those are separate gates, and you’re stuck at the second one.

You also can’t simply exempt the built-in GITHUB\_TOKEN. If you could, anyone able to push a branch could write a workflow that pushes to main for them, and your protection would be decoration.

So you have two choices: stop pushing to main, or push as an identity you’ve deliberately trusted.

## Fix 1: open a pull request instead

Before reaching for a bypass, ask whether the commit needs to go directly to main. For generated docs, formatting and dependency updates, it usually doesn’t.

```yaml
name: Version bump
on:
  workflow_dispatch:
 
permissions:
  contents: write
  pull-requests: write
 
jobs:
  bump:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - run: npm version patch --no-git-tag-version
      - uses: peter-evans/create-pull-request@v8
        with:
          branch: chore/version-bump
          commit-message: "chore: bump version"
          title: "chore: bump version"
```

Turn on “Allow GitHub Actions to create and approve pull requests” under Settings → Actions → General, or the last step fails.

There’s one catch. When GITHUB\_TOKEN opens the PR, its checks wait for someone with write access to approve the run. If the PR sits there looking stuck, [this post covers the other causes](/blog/how-to-fix-waiting-for-status-to-be-reported-in-github/).

## Fix 2: a deploy key on the bypass list

When the workflow really must push to main, this is the simplest route for a single repo. It isn’t tied to anyone’s personal account.

Create a key with no passphrase, then register both halves:

```bash
ssh-keygen -t ed25519 -C "release-workflow" -f release_key -N ""
 
gh repo deploy-key add release_key.pub --title "release-workflow" --allow-write
gh secret set RELEASE_DEPLOY_KEY < release_key
 
rm release_key release_key.pub
```

Next, go to Settings → Rules → Rulesets, open the ruleset covering main, and add **Deploy keys** to the bypass list.

Then check out with that key:

```yaml
name: Release
on:
  push:
    branches: [main]
 
permissions:
  contents: read
 
concurrency:
  group: release
  cancel-in-progress: false
 
jobs:
  release:
    if: "!startsWith(github.event.head_commit.message, 'chore(release)')"
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
        with:
          ssh-key: ${{ secrets.RELEASE_DEPLOY_KEY }}
      - run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          npm version patch -m "chore(release): %s"
          git push --follow-tags
```

contents: read is deliberate. The key does the pushing, so the built-in token doesn’t need write access.

Now the part that’s easy to miss: the bypass covers deploy keys as a group, not the one you just made. Every write-enabled deploy key on the repo can now push to main. Check the list, and make any key that only pulls code read-only.

## Fix 3: a GitHub App

Across several repos, keys become a chore. A GitHub App gives you one identity, short-lived tokens, and commits that clearly belong to a bot.

Create the app with read and write access to Contents, install it on the repo, and add it to the ruleset’s bypass list. Then swap the checkout:

```yaml
- uses: actions/create-github-app-token@v3
  id: app-token
  with:
    client-id: ${{ vars.APP_CLIENT_ID }}
    private-key: ${{ secrets.APP_PRIVATE_KEY }}
    permission-contents: write
 
- uses: actions/checkout@v6
  with:
    token: ${{ steps.app-token.outputs.token }}
```

Pass the token to checkout, not just to the push step. Checkout saves its credentials for later git commands, so if it ran with the default token, your push can go out as the default token too. If the app is on the bypass list and still gets rejected, look here first.

A personal access token from an admin also works, right up until that person leaves. I wouldn’t build a release process on it.

## What bites you afterwards

**The infinite loop.** Pushes made with GITHUB\_TOKEN don’t start new workflow runs. Pushes made with a deploy key or an app do. A release workflow that runs on every push to main, then pushes to main, will happily release forever. That’s what the if: line in Fix 2 prevents. Don’t delete it.

**Two sets of rules.** Classic branch protection and rulesets can both apply to main. A bypass in one does nothing for the other. If you’ve added the exception and still see GH006, look for an old rule under Settings → Branches.

**Personal repos.** Classic protection only offers bypass lists on organization repos. On a personal repo, use a ruleset. For private repos, you’ll need a paid plan.

**Who can reach the secret.** Anyone who can push a branch can write a workflow that reads a repository secret. If that worries you, and on a team it should, move the key into an environment that only main can deploy to.

## What I’d do

Start with the pull request. It needs no exceptions, and every change to main keeps a review trail.

If releases have to be hands-off, use a deploy key for one repo and an app for several. Either way, keep the bypass list short enough to recite from memory. Every name on it is a way around the rule you set up for a reason.

What’s your workflow pushing to main? If it’s something a pull request couldn’t handle, I’d like to hear about it in the responses.
