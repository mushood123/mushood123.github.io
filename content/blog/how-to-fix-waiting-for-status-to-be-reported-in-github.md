---
title: "How to Fix “Waiting for Status to Be Reported” in GitHub"
date: 2026-10-02
category: "GitHub Actions"
medium: https://medium.com/@khawaja.muhammad.mushood/how-to-fix-waiting-for-status-to-be-reported-in-github-984b9c44cee4
---

### Your required check says “Waiting for status to be reported” and never moves. Here are the causes worth checking, in the order I’d check them, and the gate job that stops it coming back.

Every check on the pull request is green. The merge button is still grey. And one row at the bottom just says **Expected**, followed by “Waiting for status to be reported.”

You can refresh all afternoon. That row won’t change, because GitHub is waiting for a check that is never going to run.

If you set up branch protection after my post on blocking direct pushes to main, this is usually the next wall you hit. By the end of this post you’ll be able to find which cause you have in a couple of minutes, and you’ll have a workflow pattern that keeps it from happening again.

## Why “waiting for status to be reported” never resolves

Required status checks are matched by name. Exact string, case sensitive. When you mark `test` as required, GitHub doesn't know or care which workflow produces it. It just waits until something reports a check called `test` on the latest commit of the PR.

If nothing ever reports that name, GitHub can’t tell “still running” apart from “never going to run”. So it shows Expected forever.

That leaves two families of bugs: the check never ran, or it ran under a different name. Almost every report in GitHub’s community forum falls into one of those two.

Before guessing, compare the two lists directly. With the GitHub CLI this takes about a minute.

What branch protection expects:

```bash
# Classic branch protection
gh api repos/OWNER/REPO/branches/main/protection/required_status_checks \
  --jq '.contexts[]'
# Rulesets (newer repos often use these instead)
gh api repos/OWNER/REPO/rules/branches/main \
  --jq '.[] | select(.type == "required_status_checks")
        | .parameters.required_status_checks[].context'
```

What actually reported on the PR’s latest commit:

```bash
SHA=$(gh pr view 123 --json headRefOid --jq .headRefOid)
gh api "repos/OWNER/REPO/commits/$SHA/check-runs?per_page=100" \
  --jq '.check_runs[] | "\(.name)  \(.status)  \(.conclusion)"'
```

The `per_page=100` matters. The endpoint returns 30 check runs by default, and on a busy repo the one you're looking for can sit on page two.

If a required name is missing from the second list, you’ve found the problem. Now you need to know why.

## Cause 1: the workflow never started

This is the most common one, and GitHub’s docs are blunt about it. If a workflow is skipped because of path filtering, branch filtering, or a commit message, its checks stay Pending. In practice that means forever.

The setup that causes it usually looks like this:

```yaml
on:
  pull_request:
    paths:
      - 'server/**'
```

Somebody opens a PR that only touches `README.md`. The workflow never starts, `test` never reports, and a typo fix in the docs is now blocked by a test suite that had nothing to test.

The same thing happens with:

-   `paths-ignore` that matches every file in the PR
-   a `branches` filter that doesn't include the PR's base branch
-   `[skip ci]` or `[skip actions]` in the head commit message
-   a merge conflict, because workflows don’t run on `pull_request` activity while the PR has conflicts

Quick test: open the PR’s Checks tab. If the workflow isn’t listed at all, it never started, and you’re looking at this cause.

The tempting fix is deleting the path filter so everything runs on every PR. It works, but now every one-line docs change pays for a full test run. The gate job further down keeps the filtering and still fixes the hang.

## Cause 2: the check ran under a different name

The workflow ran, it passed, and the PR is still blocked. That’s a name mismatch.

The check name is the job’s `name:` if you set one, otherwise it's the job id. The workflow name isn't included. The PR page shows something like `CI / test (pull_request)`, but the required check is just `test`.

So a harmless looking cleanup like this breaks every PR that comes after it:

```yaml
jobs:
  test:                 # check name was "test"
    name: Unit tests    # now the check name is "Unit tests"
    runs-on: ubuntu-latest
```

Renaming the job id does the same thing. Branch protection doesn’t follow renames, and it doesn’t warn you either.

Matrix jobs add another layer. This job:

```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node: [20, 22, 24]
```

reports three separate checks: `test (20)`, `test (22)` and `test (24)`. Requiring plain `test` hangs. Drop Node 20 from the matrix later and a required `test (20)` hangs too.

Typos count as well. One thread in GitHub’s community forum came down to a required check name with a stray colon at the end.

The fix is boring. Go to Settings, then Branches (or Rules, then Rulesets), remove the stale name, and add the real one from your check-runs output. GitHub’s search box only suggests checks it has seen report in the repo recently, so if your new name doesn’t show up, run the workflow once on any branch and try again.

## Three less obvious causes

If the names match and the workflow does start, check these next.

### A matrix job skipped with `if:`

When a matrix job is skipped at the job level, GitHub doesn’t expand the matrix. It reports a single skipped check called `test`, without the `(20)`. Your required `test (20)` never appears, and since required checks are exact string matches, no rule can cover both forms.

Don’t put a job level `if:` on a matrix job you require. Move the condition onto its steps, or use the gate job below.

### Merge queue without `merge_group`

If you turned on the merge queue, your workflow needs a `merge_group` trigger next to `pull_request`. Without it, the PR looks fine right up until it enters the queue. Then it sits there waiting for checks nothing will ever trigger.

### Commits pushed by a workflow

Events created with the default `GITHUB_TOKEN` don't start new workflow runs. That's deliberate, so workflows can't trigger themselves in a loop. But it means that when a bot workflow pushes a formatting fix or a version bump to your PR branch, the new commit gets no checks.

And the checks from the previous commit don’t help, because required checks only count for the latest SHA. For PRs that a workflow opens or updates, GitHub now starts the runs in an approval-required state, so someone with write access has to approve them. If that automation needs to trigger CI on its own, give it a GitHub App token or a fine-grained PAT.

One more for completeness. If the rule pins `build` to a specific GitHub App and something else reports a check called `build`, you'll see "not set by the expected GitHub App". Pick the right source in the rule, or set it to any source.

## The fix that stops it coming back: one gate job

Every cause above comes from the same design. Branch protection requires several job names, and each name has its own ways of failing to show up. So require exactly one job, and make sure that job always runs.

Here’s a complete workflow:

```yaml
name: CI
on:
  pull_request:
  merge_group:
permissions:
  contents: read
  pull-requests: read
jobs:
  changes:
    runs-on: ubuntu-latest
    outputs:
      backend: ${{ steps.filter.outputs.backend }}
    steps:
      - uses: actions/checkout@v7
      - uses: dorny/paths-filter@v4
        id: filter
        with:
          filters: |
            backend:
              - 'server/**'
              - 'package.json'
              - 'package-lock.json'
  test:
    needs: changes
    if: needs.changes.outputs.backend == 'true'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm test
  ci-ok:
    if: always()
    needs: [changes, test]
    runs-on: ubuntu-latest
    steps:
      - name: Fail if any needed job failed or was cancelled
        if: contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled')
        run: exit 1
      - run: echo "Everything that needed to run passed"
```

Then open branch protection, remove every other required check, and require only `ci-ok`.

There’s no `paths` filter on the trigger, so the workflow runs on every PR and `ci-ok` always reports. The path decision moved into the `changes` job, where `dorny/paths-filter` outputs `backend` as `true` or `false`.

`test` only runs when backend files changed. When it's skipped, nothing breaks, because nobody requires it directly any more. You can add more filtered jobs (frontend, docs, migrations) and just list them in `ci-ok`'s `needs`. Branch protection never has to change again.

`merge_group` is there so the merge queue works on the day you turn it on. Leave it out and someone finds out three weeks later, staring at a queue that never moves.

Now the part most examples skip. **Without** `if: always()`**, a gate job lets broken code merge.**

When a job in `needs` fails, GitHub skips every job that depends on it. And GitHub's own docs say a skipped job reports its status as Success, even when it's a required check. So a gate job without `if: always()` gets skipped every time the tests fail, reports Success, and the PR merges with a red test job sitting right above it.

`if: always()` makes `ci-ok` run whatever happened upstream. The first step then looks at `needs.*.result` and fails if anything failed or was cancelled. Skipped jobs pass through, because here a skip means there was nothing to test.

If you’d rather not maintain that condition by hand, `re-actors/alls-green` does the same check and lets you list jobs that are allowed to fail or skip. For a workflow with two or three jobs I'd keep the inline version. It's one `if:` line and anyone on the team can read it.

## What can go wrong with the gate job

The workflow itself still has to start. `ci-ok` only covers skipped jobs. If the whole workflow is skipped, nothing reports at all, so keep `paths`, `paths-ignore` and `branches` filters off this workflow's trigger.

`needs` only works inside one workflow file. If lint and tests live in separate files, either move them into one workflow or give each file its own gate job and require both.

Every PR now starts at least two jobs, even a docs-only one. Neither does real work in that case, so it’s a small cost, but on a private repo with a tight Actions budget it’s worth knowing.

And test it before you trust it. Open a throwaway PR that breaks a test on purpose and confirm `ci-ok` goes red. Then open one that only touches a README and confirm it goes green without running `test`. Five minutes, and you'll know the trap above isn't sitting in your repo.

## What I’d do

If a PR is stuck right now, run the two `gh api` commands and compare the names. That finds the cause most of the time. Fix the required list, merge, and get on with your day.

Then, when you have half an hour, switch to a single `ci-ok` gate. Without it you'll be back here the next time somebody renames a job.

If you’ve hit a cause that isn’t on this list, leave it in the responses and I’ll add it.
