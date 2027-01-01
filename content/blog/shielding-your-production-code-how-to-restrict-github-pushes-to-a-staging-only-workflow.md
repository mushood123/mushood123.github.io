---
title: "How to Protect Your Main Branch from Direct Pushes"
date: 2025-12-13
category: "Git"
cover: /assets/images/blog/1d81ec9375f4.webp
medium: https://medium.com/@khawaja.muhammad.mushood/shielding-your-production-code-how-to-restrict-github-pushes-to-a-staging-only-workflow-1d81ec9375f4
---

A single accidental “git push” on last day of your unpaid intern to the master branch can bring down an entire production system. Whether it’s a half-finished feature or a bug as a thanks from your unpaid intern, the risks of allowing direct pushes to your primary branch are high.

The solution? **Branch Protection Rules.**

I’ll show you how to configure GitHub so that your `master` branch is locked down. Due to this workflow, no one can push code directly to master. Instead, code must first go in a `staging` branch, and then move to `master` only though a Pull Request (PR).

![How to Protect Your Main Branch from Direct Pushes](/assets/images/blog/shielding-your-production-code-how-to-restrict-github-pushes-to-a-staging-only-workflow/1.webp)

## The Goal: A Clean Github History

Before we look into the settings, let’s visualize the workflow we are building:

1.  **Feature Branch:** Developers work here.
2.  **Staging Branch:** All features are merged here first for integration testing.
3.  **Master Branch:** Only accepts merges from the `staging` branch. Direct pushes are blocked.

> PS: This is workflow that I prefer, Your’s maybe different but over all you get what I trying to say.

## Step 1: Create Your Staging Branch

If you haven’t already, ensure your `staging` branch exists and is pushed to GitHub.

![How to Protect Your Main Branch from Direct Pushes](/assets/images/blog/shielding-your-production-code-how-to-restrict-github-pushes-to-a-staging-only-workflow/2.webp)

## Step 2: Access Branch Protection Settings

1.  Navigate to your repository on GitHub.
2.  Click on the **Settings** tab (the gear icon).

![How to Protect Your Main Branch from Direct Pushes](/assets/images/blog/shielding-your-production-code-how-to-restrict-github-pushes-to-a-staging-only-workflow/3.webp)

1.  In the left-hand sidebar, click on **Branches** under the “Code and automation” section.

![How to Protect Your Main Branch from Direct Pushes](/assets/images/blog/shielding-your-production-code-how-to-restrict-github-pushes-to-a-staging-only-workflow/4.webp)

1.  Click the **Add branch protection rule** button.

![How to Protect Your Main Branch from Direct Pushes](/assets/images/blog/shielding-your-production-code-how-to-restrict-github-pushes-to-a-staging-only-workflow/5.webp)

## Step 3: Configure the Master Branch Protection

In the “Branch name pattern” field, type `master` or the branch name that you want to protect. Now, check the following boxes to enforce your security policy:

### 1\. Require a Pull Request before merging

This is the most critical setting. It disables direct pushes.

-   **Recommendation:** Check “Require approvals” and set the number to at least 1. This ensures a second pair of eyes sees the code.

### 2\. Restrict pushes

By default, the above setting allows anyone with write access to open a PR. If you want to be even stricter:

-   Scroll down to **Restrict who can push to matching branches**.
-   This ensures that only specific users, in my case senior software engineers can perform the final merge.

## Step 4: Restricting the Source

For majority, the code review process is done manually by the PR:

-   The PR must be created with `staging` as the **head branch** and `master` as the **base branch**.
-   Direct pushes are disabled; the only way code gets in `master` is through this PR process.

## Why This Matters

By integrating this configuration, you can achieve three things:

-   **Stability:** Your master branch remains a “clean” reflection of what is in production.
-   **Accountability:** Every change in the `master` branch can be tracked by PR history.
-   **Safety:** You eliminate the “Oops, I pushed to the wrong branch” heart-attack moments.
