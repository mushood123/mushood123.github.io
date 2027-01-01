---
title: "Before You Rewrite Your Node.js Backend in Go or Rust, Measure This"
date: 2026-12-29
category: "Backend"
medium: https://medium.com/@khawaja.muhammad.mushood/before-you-rewrite-your-node-js-backend-in-go-or-rust-measure-this-18b5cb259ee7
---

_Your language might be the problem. Two numbers will tell you, and they cost less than a rewrite._

Every few months the same argument comes back. Node is finished, Python is finished, and serious backends are written in Go or Rust now.

Then somebody on your team drops a benchmark in the channel, and by Thursday there’s a document called “Migration Proposal”.

I like Go. I have nothing against Rust. But most slow APIs I’d be asked to look at aren’t waiting for a faster language. They’re waiting for a database.

## Do the arithmetic first

Say an endpoint takes 200ms. It spends 170ms waiting on Postgres and another service, and 30ms running your code.

Rewrite it in something ten times faster. Your 30ms becomes 3ms, and the request now takes 173ms.

That’s months of work for an improvement nobody will notice. One missing index could have beaten it by lunchtime.

Now flip the numbers: 30ms waiting, 170ms running your code. The same rewrite takes you from 200ms to 47ms, and I’d sign the proposal myself.

Same language, same rewrite, opposite decision. The only thing that changed is where the time goes, and most proposals never say.

## What the teams who did it found

The public write-ups are more careful than the headlines about them.

[**Grab**](https://engineering.grab.com/counter-service-how-we-rewrote-it-in-rust) moved a busy counter service from Go to Rust. At about 1,000 requests per second, it went from 20 cores to 4.5, while p99 latency stayed similar or got slightly worse. They saved a lot of money. They didn’t get a faster service.

[**Discord**](https://discord.com/blog/why-discord-is-switching-from-go-to-rust) left Go for Rust on one service because garbage collection was scanning a huge in-memory cache and causing a latency spike roughly every two minutes. They had a specific fault, they’d traced it to the runtime, and they’d tried tuning it first.

[**Resend**](https://resend.com/blog/migrating-our-email-api-to-go) moved its email API from Node to Go. Large request bodies were blocking the event loop, so one burst could freeze a whole task. In their early results, median latency fell from 58ms to 31ms, and memory per task from about 1.3GB to 180MB. But p99 only went from 498ms to 420ms, because the slowest requests were mostly waiting on storage and the database.

None of them started with “Node is dead”. They started with a fault they could name.

## The two numbers to get

**1\. How busy is your event loop?**

Node runs your JavaScript on one thread. If that thread is busy, everyone waits. You can measure it with what’s already built in:

```javascript
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
 
const delay = monitorEventLoopDelay({ resolution: 20 });
delay.enable();
let last = performance.eventLoopUtilization();
 
setInterval(() => {
  const now = performance.eventLoopUtilization();
  const { utilization } = performance.eventLoopUtilization(now, last);
  last = now;
  console.log({
    loopBusy: `${Math.round(utilization * 100)}%`,
    loopDelayP99: `${Math.round(delay.percentile(99) / 1e6)}ms`,
  });
  delay.reset();
}, 10_000).unref();
```

An idle process shows a delay of about 20ms here, because that’s the sampling interval. Treat 20 as your zero.

Run it at peak traffic, not on your laptop. If the loop is mostly idle while users complain, your language isn’t what they’re waiting for.

**2\. How much of each request is spent waiting?**

Time your database and outgoing calls, add them up per request, and compare that with the total. Tracing does this for you. If you don’t have tracing, a timer around your query function is enough to start.

Look at the slow requests, not the average. The average is rarely what people are complaining about.

## Reading the result

**Idle loop, long waits.** Leave the language alone. Look for missing indexes, queries inside loops, calls that run one after another when they could run together, and a connection pool that’s too small. If your fix is to raise the pool size, [read this before you hit Postgres’s limit](/blog/fix-sorry-too-many-clients-already-in-postgres-and-node-js/).

**Busy loop, one obvious culprit.** Something heavy is running on the main thread: big JSON payloads, image work, PDF generation, a bad regular expression. Move that one job to a worker thread or a queue.

**Busy loop everywhere, and you’ve already done the above.** Now you have a real case. Move the hottest piece, keep the rest, and see whether the numbers follow.

**The service is fast enough but the bill hurts.** Also a real case, and Grab’s is a good example. Just call it a cost project, so nobody expects it to feel faster.

## The part missing from the benchmark

A benchmark doesn’t show you the years of odd behaviour your customers now depend on. Resend’s team compared stored rows, files and rate limits between the two versions, not just the responses, and kept some of Node’s quirks on purpose. That was the careful version, for one API.

It also doesn’t show you who’s on call. If two people on your team can debug the new service at 3am, you haven’t removed a bottleneck. You’ve moved it onto two people.

## What I’d ask in the meeting

1.  Which endpoint is slow, and at which percentile?
2.  How much of that time is our own code running?
3.  What have we already tried in the current language?
4.  If we move one piece, what number should change, and by how much?

If the room can answer all four, go ahead, and start small. If it can’t, you don’t have a migration proposal yet. You have a favourite language.

Has your team done a rewrite like this? I’d like to know which number moved, and which one didn’t.
