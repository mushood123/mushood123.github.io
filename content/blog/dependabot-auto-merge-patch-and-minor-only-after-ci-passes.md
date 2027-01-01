---
title: "Dependabot Auto Merge: Patch and Minor Only, After CI Passes"
date: 2026-10-21
category: "CI/CD"
medium: https://medium.com/@khawaja.muhammad.mushood/dependabot-auto-merge-patch-and-minor-only-after-ci-passes-c034094a2fb3
---

### A Dependabot auto merge setup that only merges patch and minor bumps after required checks pass, why gh pr merge --auto can merge instantly, and the grouped-PR gap most YAML examples miss.

Dependabot opens its weekly batch of pull requests on Monday morning. Most of them are patch bumps to dev tools whose changelogs you'll never read. You click "Merge" on each one, which is a fine way to spend a morning if you have nothing else to do.

The usual fix is a small workflow: read the update type with `dependabot/fetch-metadata`, then run `gh pr merge --auto`. Most examples stop there. They skip three things that decide whether the setup is actually safe: what `--auto` does when nothing is blocking the merge, how grouped PRs report their update type, and which identity check can be fooled.

By the end you'll have a `dependabot.yml` and a workflow that auto-merge patch and minor updates only after CI passes, leave majors for humans, and hold up against those three gaps. I validated the YAML with actionlint and ran the gating logic against fetch-metadata's own parser. The test setup is described below.

## What "safe" means here

Three gates, and all three have to hold:

1.  **Only patch and minor bumps.** Majors get a human. So do minor bumps of `0.x` packages, because semver lets those break things.
2.  **Only after CI passes.** Not "after CI starts". This is enforced by the branch, not by the workflow.
3.  **Only real Dependabot PRs.** A PR that only looks like it came from Dependabot must not get write access.

Everything below exists to hold one of these.

## The dependabot.yml

```yaml
version: 2
updates:
  - package-ecosystem: npm
    directory: /
    schedule:
      interval: weekly
      day: monday
      time: "06:00"
      timezone: Etc/UTC
    open-pull-requests-limit: 10
    cooldown:
      default-days: 3
      semver-major-days: 14
      semver-minor-days: 7
      semver-patch-days: 3
    groups:
      dev-dependencies:
        dependency-type: development
        update-types: [minor, patch]
      prod-patches:
        dependency-type: production
        update-types: [patch]
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
    groups:
      actions:
        patterns: ["*"]
        update-types: [minor, patch]
```

A few choices worth explaining.

**Weekly, not daily.** Every Dependabot PR runs your CI. Daily schedules multiply that for very little gain, and security updates don't wait for the schedule anyway.

**Groups split by risk.** Dev dependency patches and minors land as one PR. Production dependencies only group patches, so a production minor bump arrives as its own PR with its own CI run. Majors aren't in any group, so each one shows up alone. That's what you want for the PRs a human has to read.

**Cooldown.** As of [July 2026, Dependabot applies a 3-day cooldown to version updates by default](https://github.blog/changelog/2026-07-14-dependabot-version-updates-introduce-default-package-cooldown/), even with no config. A new release isn't proposed until it has been on the registry for three days. I still write it out, partly so the policy is visible in the repo and partly to make minors wait a week. Per the [options reference](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference), cooldown applies to version updates only. Security updates still open immediately.

`open-pull-requests-limit` defaults to 5 for version updates. With groups you rarely hit it, but 10 gives some headroom.

I validated this file against the SchemaStore `dependabot-2.0.json` schema with `check-jsonschema`. It passed, and a typo like `semver-pach-days` was rejected. That catches the "Dependabot silently ignored my config" class of mistake before you push.

## The Dependabot auto merge workflow

`.github/workflows/dependabot-automerge.yml`:

```yaml
name: Dependabot auto-merge
on: pull_request
permissions: {}
jobs:
  automerge:
    # PR author, not github.actor (see below)
    if: github.event.pull_request.user.login == 'dependabot[bot]' && github.repository == 'acme/api'
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
    steps:
      - name: Fetch Dependabot metadata
        id: meta
        uses: dependabot/fetch-metadata@25dd0e34f4fe68f24cc83900b1fe3fe149efef98 # v3.1.0
      - name: Decide
        id: gate
        env:
          DEPS_JSON: ${{ steps.meta.outputs.updated-dependencies-json }}
        run: |
          # yes only if EVERY dependency in the PR is a patch,
          # or a minor bump of a package that is already >= 1.0
          verdict=$(jq -r '
            if length == 0 then "no"
            elif all(.[];
              .updateType == "version-update:semver-patch"
              or (.updateType == "version-update:semver-minor"
                  and ((.prevVersion // "") | test("^v?[1-9]"))))
            then "yes" else "no" end' <<< "$DEPS_JSON")
          echo "automerge=$verdict" >> "$GITHUB_OUTPUT"
          jq -r '.[] | "\(.dependencyName) \(.prevVersion) -> \(.newVersion) \(.updateType) \(.dependencyType)"' <<< "$DEPS_JSON"
          echo "auto-merge: $verdict"
      - name: Approve and enable auto-merge
        if: steps.gate.outputs.automerge == 'yes'
        env:
          GH_TOKEN: ${{ github.token }}
          PR_URL: ${{ github.event.pull_request.html_url }}
        run: |
          gh pr review --approve "$PR_URL"
          gh pr merge --auto --squash "$PR_URL"
```

Replace `acme/api` with your repo. That condition stops the workflow from running in forks.

`dependabot/fetch-metadata` is at v3.1.0 as of today (`git ls-remote --tags` on the repo shows `v3`, `v3.0.0`, `v3.1.0`). The only breaking change in v3 was moving to the Node 24 runtime. GitHub's own docs page still pins a v2.3.0 SHA, which works, but I'd start new workflows on v3. Pin the SHA, not the tag. This is a workflow with `contents: write`, and a moved tag is exactly the supply-chain problem you're trying to avoid. The `github-actions` entry in `dependabot.yml` keeps the SHA and the version comment updated for you.

`permissions: {}` at the top and write access on the one job means any job added to this file later starts with nothing.

`gh pr review --approve` is only needed if your branch requires approving reviews. If it does, also tick "Allow GitHub Actions to create and approve pull requests" under Settings, Actions, General. New personal repos have it off, and the step fails without it. Drop the line if you don't require reviews.

## pull\_request, not pull\_request\_target

Workflows triggered by Dependabot on `pull_request` run as if the PR came from a fork. The token is read-only by default, and the only secrets available are [Dependabot secrets, not Actions secrets](https://docs.github.com/en/code-security/dependabot/troubleshooting-dependabot/troubleshooting-dependabot-on-github-actions).

The part many posts miss: the same page says you can raise the token with the `permissions` key. So `pull_request` plus `contents: write` and `pull-requests: write` is enough to approve and enable auto-merge. That's what [GitHub's own auto-merge example](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/automating-dependabot-with-github-actions) uses.

The fetch-metadata README examples use `pull_request_target` instead. That works too, but it's the trigger behind most "pwn request" incidents: it runs with a write token and all your Actions secrets. This workflow never checks out PR code, so it would be fine either way. I still prefer `pull_request`, because someone will eventually add an `actions/checkout` and `npm ci` step to "just run the tests here too". Under `pull_request_target`, that's a remote code execution hole. Under `pull_request`, it's an annoying but harmless mistake.

## Why user.login and not github.actor

Plenty of examples use `if: github.actor == 'dependabot[bot]'`. `github.actor` is whoever triggered this particular event, not who opened the PR.

[Synacktiv showed how that breaks](https://www.synacktiv.com/publications/github-actions-exploitation-dependabot): an attacker opens a PR, then gets Dependabot to push to the branch. Dependabot is now the last actor, so `github.actor` says `dependabot[bot]`, while the PR author is still the attacker. They reproduced it against real projects using `pull_request_target`.

`github.event.pull_request.user.login` is the PR author, and you can't make Dependabot open a PR on a repo you don't control. fetch-metadata adds its own check on top. I read its `verified_commits.ts`: it refuses unless the PR author and the first commit's author are both `dependabot[bot]`, and the commit signature is verified. If that check fails, the step fails and nothing after it runs.

## Gating patch and minor, including groups

The obvious condition is:

```yaml
if: steps.meta.outputs.update-type != 'version-update:semver-major'
```

`update-type` is the highest semver change across every dependency in the PR, so a group with one major reports major. Good. But two things slip through.

First, the scalar `previous-version` and `new-version` outputs come from the first dependency only. I checked this in fetch-metadata's `output.ts` and confirmed it by running the parser. For a group with `eslint 9.12.0 -> 9.13.0` and `tiny-tool 0.8.1 -> 0.9.0`, the outputs were `update-type: version-update:semver-minor` and `previous-version: 9.12.0`. Any "skip 0.x minors" check based on `previous-version` passes, and the `0.x` minor merges.

Second, `update-type` can be empty when Dependabot doesn't provide one and the versions can't be compared. `'' != 'version-update:semver-major'` is true, so the naive check merges the unknown case.

That's why the Decide step walks `updated-dependencies-json` and requires every entry to pass. An empty list, an empty `updateType` or a missing `prevVersion` all produce "no".

To test this, I compiled `update_metadata.ts` from fetch-metadata v3.1.0, fed it Dependabot-style commit messages, serialized the result the way `core.setOutput` does, then pulled the `run:` block out of the workflow YAML and ran it with bash and jq 1.7. Same script as above, not a copy:

```plaintext
case                        want  got
prod patch                  yes   yes
dev minor                   yes   yes
prod major                  no    no
0.x minor                   no    no
0.x patch                   yes   yes
group patch+minor           yes   yes
group with a major          no    no
group, 0.x minor second     no    no
indirect patch              yes   yes
action minor                yes   yes
empty list                  no    no
```

What this doesn't test: the GitHub side. No real PR was opened or merged.

If you want a stricter policy, the JSON has `dependencyType` too. For example, allow minors only when `dependencyType == "direct:development"` and keep production at patch only.

## Auto-merge only waits if something is blocking

This is the gap that matters most. `gh pr merge --auto` doesn't always enable auto-merge. In the [gh source](https://github.com/cli/cli/blob/trunk/pkg/cmd/pr/merge/merge.go), auto-merge is only used when the PR isn't "immediately mergeable", and immediately mergeable means a `mergeStateStatus` of `CLEAN`, `HAS_HOOKS` or `UNSTABLE`. In those states, gh just merges.

`UNSTABLE` is defined in GitHub's GraphQL schema as "Mergeable with non-passing commit status". So with no required checks, a PR whose CI has failed counts as mergeable, and gh merges it on the spot. A PR whose CI is still running is in the same "non-passing" bucket. Your workflow says "auto", and the PR is merged before the tests finish.

So the repo needs:

1.  **Allow auto-merge** ticked under Settings, General, Pull Requests. If it's off and the PR is blocked, the API call fails and so does the step.
2.  **Required status checks** on the default branch, through branch protection or a ruleset, naming your CI jobs. This is what makes the state `BLOCKED` and makes GitHub wait. I covered the setup in [my post on protecting the main branch](/blog/shielding-your-production-code-how-to-restrict-github-pushes-to-a-staging-only-workflow/).

Check the plan first. [Auto-merge](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-auto-merge-for-pull-requests-in-your-repository) and protected branches are both available on public repos with Free, but private repos need Pro, Team or Enterprise. On a private Free repo, neither gate exists, so `--auto` merges straight away.

If you're in that spot, don't use a separate workflow. Put the job in your CI workflow with `needs: test`, so it can only run after tests pass on that commit:

```yaml
automerge:
    needs: test
    if: github.event.pull_request.user.login == 'dependabot[bot]'
    # same permissions and steps as above
```

## Majors, security updates, and dev versus production

**Majors** get a PR and a human. Groups keep them separate, and the gate says no even if they ended up grouped.

**Security updates** use the same PR format and the same metadata, so a patch security fix auto-merges like any other patch. They skip cooldown, which is what you want for a fix. A major security update still waits for a person, and that's the PR you should look at the same day. If you want alert details in the workflow, `alert-lookup: true` fills `ghsa-id` and `cvss`, but it needs a PAT or GitHub App token, not `GITHUB_TOKEN`.

**Dev versus production**: a broken dev dependency usually breaks CI, which is loud and safe. A broken production dependency can pass CI and fail at runtime. That's why production minors come as single PRs in my config, and why a production-patch-only policy is a reasonable choice for a service without much test coverage.
