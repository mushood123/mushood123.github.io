---
title: "GitHub Actions Manual Approval Before Production Deploys"
date: 2026-10-09
category: "CI/CD"
medium: https://medium.com/@khawaja.muhammad.mushood/github-actions-manual-approval-before-production-deploys-ef0cbdf10b7e
---

### How to add a GitHub Actions manual approval step before production, which GitHub plans actually support it on private repos (fewer than most tutorials claim), and two workarounds that don’t need Enterprise.

You’ve automated deploys, and now every merge to main goes straight to production. That was the goal. Then a half-finished feature ships at 6 PM on a Friday, and somebody asks for a human to click “approve” first.

GitHub has this built in. You add an environment, tick “Required reviewers”, and the deploy job waits. The problem is that most tutorials stop there, and if your repo is private and you’re not on GitHub Enterprise, that checkbox isn’t available to you. One popular guide says GitHub Pro or Team is enough. It isn’t.

By the end of this post you’ll know exactly what your plan supports, how to set up a GitHub Actions manual approval gate the native way, and what to do instead on a private repo. It builds on the deploy workflow from my post on replacing SSH deploys with 30 lines of YAML, so if you followed that, you can drop this straight in.

## What your plan actually supports

This is straight from GitHub’s environment docs, which state each limit in a separate note, so it’s easy to miss:

```plaintext
Public repo   Private, Free   Private, Pro/Team   Enterprise
Required reviewers              yes            no               no              yes
Wait timer                      yes            no               no              yes
Deployment branches/tags        yes            no               yes             yes
Environment secrets             yes            no               yes             yes
Admin bypass setting            yes            no               no              yes
Custom protection rules         yes            no               no              yes
```

So required reviewers on a private repo means Enterprise. Pro and Team get deployment branch rules and environment secrets, which turn out to matter a lot for the workaround below.

## Setting up GitHub Actions manual approval with environments

If your repo is public or you’re on Enterprise, this is the cleanest option.

Go to Settings, then Environments, and create one called `production`. Then configure it:

1.  **Required reviewers**: add up to six people or teams. Any one of them can approve.
2.  Tick “Prevent self-review”, so whoever merged can’t approve their own deploy. Otherwise the approval is a formality.
3.  Under deployment branches, choose “Selected branches and tags” and add `main`. A workflow running from any other branch can't use this environment at all.
4.  Untick “Allow administrators to bypass configured protection rules” unless you want admins to skip the gate. On small teams, admins are usually the people merging.
5.  Move your deploy secrets (`VPS_HOST`, `VPS_SSH_KEY` and so on) from repository secrets into this environment's secrets.

That last step is the one people skip, and it’s the one that gives the gate teeth. Environment secrets aren’t available to a job until a reviewer approves it. Leave them as repository secrets and any workflow in the repo can read them, approval or not.

Then point the deploy job at the environment:

```yaml
name: Deploy
on:
  push:
    branches: [main]
concurrency:
  group: production-deploy
  cancel-in-progress: false
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm test
  deploy:
    needs: test
    runs-on: ubuntu-latest
    environment:
      name: production
      url: https://api.example.com
    steps:
      - name: Deploy over SSH
        uses: appleboy/ssh-action@v1.2.5
        with:
          host: ${{ secrets.VPS_HOST }}
          username: ${{ secrets.VPS_USER }}
          key: ${{ secrets.VPS_SSH_KEY }}
          port: ${{ secrets.VPS_PORT }}
          script_stop: true
          script: bash ~/deploy.sh
```

The only new part is `environment:`. When `test` passes, `deploy` stops in a "Waiting" state, reviewers get a notification, and the run page shows a "Review deployments" button. The `url` shows up on the run page and in the repo's Deployments list, which is handy when you're checking what's live.

On that screen a reviewer can approve or reject, and leave a comment either way. Rejecting fails the workflow run, so the deploy job never starts. The comment stays attached to the run, which gives you a lightweight record of who let each release out and why. If you ever need to answer “who approved the deploy that broke checkout?”, that’s where the answer lives.

A waiting job hasn’t been picked up by a runner, so it isn’t burning Actions minutes while it sits there. It can wait up to 30 days before GitHub fails it.

`concurrency` stops two deploys from running at the same time, which matters more once humans are involved. Two merges can be waiting for approval at once, and nobody wants them racing each other onto the server.

## A deploy button for private repos on Free, Pro, or Team

Without required reviewers, I’d flip the model. Instead of auto-deploying and pausing for approval, don’t deploy on merge at all. Deploy when an allowed person presses a button.

`workflow_dispatch` gives you that button in the Actions tab:

```yaml
name: Deploy to production
on:
  workflow_dispatch:
    inputs:
      confirm:
        description: 'Type "deploy" to confirm'
        required: true
permissions:
  contents: read
  checks: read
concurrency:
  group: production-deploy
  cancel-in-progress: false
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: production
    steps:
      - name: Check who is deploying
        env:
          CONFIRM: ${{ inputs.confirm }}
          DEPLOYERS: ${{ vars.DEPLOYERS }}
          ACTOR: ${{ github.triggering_actor }}
        run: |
          if [ "$CONFIRM" != "deploy" ]; then
            echo "Confirmation text didn't match"; exit 1
          fi
          if [ "$GITHUB_REF" != "refs/heads/main" ]; then
            echo "Only main can be deployed"; exit 1
          fi
          if ! echo "$DEPLOYERS" | jq -e --arg a "$ACTOR" 'index($a)' > /dev/null; then
            echo "$ACTOR is not allowed to deploy"; exit 1
          fi
      - name: Check CI passed for this commit
        env:
          GH_TOKEN: ${{ github.token }}
        run: |
          conclusion=$(gh api "repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA/check-runs?check_name=test" \
            --jq '.check_runs[0].conclusion')
          if [ "$conclusion" != "success" ]; then
            echo "CI hasn't passed on $GITHUB_SHA (got: $conclusion)"; exit 1
          fi
      - name: Deploy over SSH
        uses: appleboy/ssh-action@v1.2.5
        with:
          host: ${{ secrets.VPS_HOST }}
          username: ${{ secrets.VPS_USER }}
          key: ${{ secrets.VPS_SSH_KEY }}
          port: ${{ secrets.VPS_PORT }}
          script_stop: true
          script: bash ~/deploy.sh
```

Each check is there for a reason.

The confirmation input stops accidental clicks. Somebody exploring the Actions tab shouldn’t be one button away from a production deploy.

The ref check refuses anything except `main`, because the "Run workflow" dropdown happily lets you pick any branch.

The allowlist lives in a repository variable called `DEPLOYERS`, set to a JSON array like `["alice","bob"]`. Anyone with write access can trigger `workflow_dispatch`, so this narrows it to the people you actually trust with production. It uses `github.triggering_actor` instead of `github.actor` because on a re-run, `actor` can be the original author while `triggering_actor` is whoever clicked "Re-run".

The CI check queries the check runs for the exact commit being deployed and refuses unless the `test` job passed. Without it, the button deploys whatever is on main, green or not.

One detail in how the inputs are used: `CONFIRM` goes through an environment variable instead of `${{ inputs.confirm }}` written directly into the script. GitHub substitutes `${{ }}` expressions into the shell script before it runs, so interpolating user input directly is a script injection hole. It's a small thing, but it's in a workflow that holds your SSH key.

## Why the deploy button isn’t a security boundary on its own

Every check above lives inside the workflow file. Someone with write access can push a branch with an edited copy of the workflow that skips them, then dispatch it from that branch.

On Pro or Team, this is where the plan table pays off. Set the `production` environment's deployment branches to `main` only and keep the SSH key in environment secrets. A run from any other branch can't use the environment, so it never sees the key, no matter what the workflow says.

On a private repo on Free, there are no environment secrets. Deploy keys sit in repository secrets, and any workflow on any branch can read them. Anyone with write access could already exfiltrate them today, approval gate or not. The checks still stop mistakes, which is most of what a deploy gate is for. But if you need to stop a determined teammate with write access, the real boundary on Free is who you give write access to.

## Approving in an issue instead

If you want the “pause and wait” behavior on a private repo, `trstringer/manual-approval` opens an issue, assigns your approvers, and waits for someone to comment "approve":

```yaml
permissions:
  contents: read
  issues: write
jobs:
  approve:
    runs-on: ubuntu-latest
    timeout-minutes: 60
    steps:
      - uses: trstringer/manual-approval@v1.13.1
        with:
          secret: ${{ github.token }}
          approvers: alice,bob
          minimum-approvals: 1
          exclude-workflow-initiator-as-approver: true
          issue-title: "Deploy ${{ github.sha }} to production"
  deploy:
    needs: approve
    runs-on: ubuntu-latest
    steps:
      - run: echo "deploy steps go here"
```

It works, and the issue thread doubles as an audit log. The cost: unlike a native environment gate, this job is actually running on a runner while it waits. On a private repo, that’s billed Actions minutes for every minute nobody approves. GitHub-hosted jobs also hit a hard 6-hour limit.

That’s why `timeout-minutes: 60` is there. If nobody approves within an hour, the run fails cleanly instead of eating up to six hours of minutes. Pick a number that fits how fast your team actually responds.

And it has the same caveat as the deploy button: it’s a step in a workflow file, so it can be edited out on a branch.

## What can go wrong

Approvers go on holiday. With one required reviewer, a deploy can sit for days. Add at least two, and remember the approval can’t come from the person who triggered it if you enabled self-review prevention.

Approval also doesn’t make a deploy reversible. The gate catches “should this go out now”, not “is this code correct”. Keep your rollback path short. Reverting the bad commit on main and redeploying should take minutes, not an evening.

And watch for approval fatigue. If reviewers approve ten deploys a day without looking, the gate becomes a click that delays everything and checks nothing. Gate production, not staging.

## What I’d do

Check your plan against the table first. If you’re public or on Enterprise, use a `production` environment with two reviewers, self-review prevention, `main`\-only branches, and the secrets moved into it.

Either way, let staging keep deploying on every merge with no gate. Reviewers should be approving something they could already click through on staging, not guessing from a diff.

On a private repo with Pro or Team, use the deploy button with the environment locked to `main`. On Free, the deploy button still prevents most accidents, just be honest with yourself about what it doesn't stop.

Which camp is your team in: approve every deploy, or ship on merge and roll back fast?
