---
title: "I Deleted My Database Query and My App Got Faster"
date: 2026-01-29
category: "Backend"
cover: /assets/images/blog/1db6ee53abb7.webp
medium: https://medium.com/@khawaja.muhammad.mushood/i-deleted-my-database-query-and-my-app-got-faster-1db6ee53abb7
---

_How the “lazy genius” approach to caching saved my sanity (and my server bill)_

---

Last month, I watched a client rage-quit our app in a screen recording.

They clicked a button. Waited. Clicked again. Waited more. Then — my favorite part — they started aggressively scrolling up and down like they were trying to shake the data loose from the screen.

The culprit? A 400ms database query. Not even that slow by “enterprise standards.” But in 2024, 400ms might as well be geological time.

So I did what any sleep-deprived engineer would do: I threw Redis at the problem. But here’s the thing — caching is one of those “goldilocks” problems. Too little, and your database eventually chokes. Too aggressive, and your users see stale data while you descend into cache invalidation hell.

After a few weeks of trial, error, and one memorable incident involving corrupted session data (sorry, QA team), I landed on a pattern that actually works. Here’s the playbook.

---

## The Read Flow: Be Lazy, But Smart About It

The philosophy here is simple: **never do expensive work twice.**

![I Deleted My Database Query and My App Got Faster](/assets/images/blog/i-deleted-my-database-query-and-my-app-got-faster/1.webp)

Here’s how a read request actually flows:

**1\. User asks for data** → Nothing fancy. Just a GET request knocking on your door.

**2\. Check the cache first** → This is the “lazy genius” part. Before bothering the database, we peek at Redis. If the data’s there? Ship it. We’re talking 1–5ms response times — fast enough that users think your app is running locally on their machine.

**3\. Cache miss? Hit the database** → When the cache comes up empty, we grudgingly query the actual database. This is the “expensive” path.

**4\. Backfill the cache** → Here’s the critical step most tutorials skip. After fetching from the database, we immediately store that result in Redis _before_ responding to the user. The next person asking for the same data gets the fast path.

This is called the **Cache-Aside pattern**, and it’s beautiful in its simplicity. Hot data stays hot. Cold data gets fetched once, then promoted to the fast lane.

---

## The Write Flow: Lie to Your Users (Kindly)

Standard writes are a UX nightmare. The traditional flow looks like this:

1.  User submits data
2.  App writes to database
3.  Database confirms (50–200ms later)
4.  App finally tells user “Success!”

That’s 50–200ms of your user staring at a spinner, questioning their life choices.

My approach? **Lie to them. Kindly.**

![I Deleted My Database Query and My App Got Faster](/assets/images/blog/i-deleted-my-database-query-and-my-app-got-faster/2.webp)

**Step 1: Update the cache immediately.** The moment a user hits “Save,” I write to Redis first.

**Step 2: Tell the user it worked.** Right then. Immediately. “Success! ✓” They feel like they’re using an app carved from pure speed.

**Step 3: Sync to the database… eventually.** A background worker picks up the change and persists it to the actual database. The user never knows. They don’t need to know.

This is called **Write-Behind** (or Write-Back) caching, and it transforms perceived performance from “enterprise software” to “native app.”

---

## The Catch (Because There’s Always a Catch)

I’d be lying if I said this was risk-free.

See that dotted line in the write flow diagram? That’s where things can go sideways. If Redis crashes _after_ you’ve told the user “Success!” but _before_ the background worker syncs to the database — congratulations, you’ve got data loss.

Here’s how I sleep at night:

-   **Retry logic with exponential backoff** — Failed DB writes get retried, not dropped
-   **Dead letter queues** — After X retries, the job goes somewhere I can manually investigate
-   **Idempotency keys** — So retry attempts don’t create duplicate records
-   **Monitoring & alerts** — If the background queue backs up, I want to know _immediately_

Is this more complex than just waiting for the database? Yes. Is it worth it when your app feels instant? Also yes.

---

## When NOT to Use This

Before you go refactoring everything:

-   **Financial transactions** — When money moves, you wait for confirmation. Period.
-   **Compliance-critical writes** — If an auditor needs to prove a record existed at a specific time, don’t get clever
-   **Small apps with low traffic** — This adds complexity. If you’re getting 100 requests/day, just use the database directly

---

## The Bottom Line

The biggest win here isn’t technical — it’s psychological. By prioritizing the cache for both reads _and_ writes, you’re not actually making your system faster in absolute terms. The database still does the same work.

But to your users? The app feels like it’s running on their machine. And perception is reality.

The trade-off is operational complexity. You need solid background job infrastructure. You need monitoring. You need to actually think about failure modes.

But once you have that safety net? It’s a game-changer.

---

_Found this useful? Follow me for more._
