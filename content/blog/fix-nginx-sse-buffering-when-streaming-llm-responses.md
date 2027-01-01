---
title: "Fix Nginx SSE Buffering When Streaming LLM Responses"
date: 2026-10-08
category: "DevOps"
medium: https://medium.com/@khawaja.muhammad.mushood/fix-nginx-sse-buffering-when-streaming-llm-responses-355fbc3bfe4f
---

### Your LLM stream works on localhost and arrives in one lump in production. Here’s what actually causes Nginx SSE buffering (it’s usually compression, not proxy\_buffering), plus the timeout and cost traps that come with streaming in Express.

The chat UI works perfectly on your laptop. Tokens appear one by one, exactly like ChatGPT. You deploy it behind Nginx, open the site, and nothing happens for eight seconds. Then the whole answer appears at once.

Every guide on Nginx SSE buffering says the same thing: Nginx buffers responses, add `proxy_buffering off`. So you add it, reload Nginx, and it's still broken. Or it works when you test with curl and breaks in the browser, which makes no sense at all.

So here’s a measured test instead: Nginx 1.31.7 built from source, an Express 5 endpoint that streams 30 fake tokens at 100 ms intervals, and a client that records when each chunk arrives over the wire. By the end of this post you’ll know which settings matter, the Nginx block and Express route I’d ship, and two production problems that show up right after streaming starts working.

## What the measurements showed

Here’s when chunks arrived at the client in each setup. A healthy stream shows about 31 chunks, the first within milliseconds:

```plaintext
setup                                              first chunk   chunks
direct to Node                                         7 ms        31
Nginx, typical proxy block (buffering on)              7 ms        31
Nginx, proxy_buffering off                             7 ms        31
Nginx, gzip on for event streams + buffering on     3019 ms         1
  same config, request without Accept-Encoding         7 ms        31
  same config, app sends X-Accel-Buffering: no         7 ms        33
Express compression() middleware, with or w/o Nginx    8 ms         2
  compression() + res.flush() after each write         8 ms        32
  compression() + Cache-Control: no-transform          9 ms        31
```

Two things stand out.

Plain proxy buffering didn’t hold anything back in these tests. Nginx with default settings streamed fine. I’d still turn it off for streaming routes, but it wasn’t the cause.

Compression was. With gzip enabled for `text/event-stream` and default buffering, nothing arrived for 3 seconds and then everything came in one chunk. Express's `compression()` middleware did the same thing on its own, with or without Nginx in front. Gzip needs a decent amount of data to compress well, so unless something explicitly flushes, the output waits.

## Why it works in curl and breaks in the browser

Look at the indented line under the gzip row. The same broken config streamed perfectly when the request didn’t include `Accept-Encoding: gzip`.

Plain `curl` doesn't ask for compression. Every browser does. So you test with curl, everything streams, you conclude the server is fine, and the browser keeps getting one big lump. If you're debugging this, test with `curl -N --compressed`. That sends the same header a browser would, and you'll see the real behavior.

## Nginx SSE buffering: the fix on the Nginx side

For the streaming route, turn off both buffering and gzip, and give slow models room to think:

```nginx
location /api/chat {
    proxy_pass http://127.0.0.1:5000;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;
    gzip off;
    proxy_read_timeout 300s;
}
```

Put this location above your general `location /` block, so the rest of the app keeps its buffering and compression. This exact block, placed inside a server with gzip turned on for event streams, streamed 31 chunks, uncompressed.

`gzip off` is the line that fixed the measured failure. `proxy_buffering off` makes Nginx pass upstream data to the client as it arrives. In these tests buffering alone didn't cause delays, but it costs nothing here and removes one more place for data to sit.

`proxy_http_version 1.1` is only the default from Nginx 1.29.7 onwards. Ubuntu's packaged Nginx is older and defaults to HTTP/1.0 for upstream connections, so set it explicitly. The empty `Connection` header lets Nginx reuse upstream connections.

## The fix on the Express side

Even with a perfect Nginx config, the app can still buffer. Send these headers from the streaming route:

```javascript
res.set({
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  "X-Accel-Buffering": "no",
});
res.flushHeaders();
```

`X-Accel-Buffering: no` tells Nginx to stop buffering this response, whatever the config says. In the tests, it fixed the gzip-plus-buffering case on its own. It's useful when you don't control the Nginx config, or when someone later "cleans up" the location block.

`no-transform` asks proxies not to modify the response. It also has a useful side effect in Express: the `compression()` middleware skips responses marked `no-transform`. In the tests, that one header turned 2 chunks back into 31, with no other code changes. The alternative is calling `res.flush()` after every write, which also works but is easy to forget in one code path.

## Timeouts: the stream that dies silently

Now streaming works, and a new problem shows up with reasoning models that think for a while before the first token.

Nginx’s `proxy_read_timeout` defaults to 60 seconds, measured between two reads from your app, not over the whole response. If the model is silent longer than that, Nginx closes the connection.

The test used a 2-second timeout and a model that paused for 3 seconds before streaming:

```plaintext
proxy_read_timeout 2s, model pauses 3s:
  status 200 | 0 data events | finished cleanly: false | closed at 2010 ms
same, with a ": ping" comment every 1s:
  status 200 | 31 data events | finished cleanly: true
```

Status 200, zero events, and then the connection just closes. Because the headers were already sent, the browser sees a successful response that ended early. Nginx logs `upstream timed out` in its error log, but nothing on the client says timeout.

Raising `proxy_read_timeout` to 300 seconds handles Nginx. But a load balancer, Cloudflare, or a corporate proxy in front may have its own idle limit. AWS's Application Load Balancer, for example, defaults to a 60-second idle timeout. The fix that covers every hop is a heartbeat: SSE treats lines starting with `:` as comments, so the browser's `EventSource` ignores them, but every proxy sees traffic. In the test, a comment every second kept the stream alive through the 3-second pause.

## Closed tabs still cost money

The second problem is quieter. A user asks a question, then closes the tab or switches to another page after half a second. What happens to the model call?

In the test, the client disconnected at 500 ms. The server generated 25 more tokens before it noticed nothing was listening. With a real model, you pay for every one of those. Multiply by users who refresh while waiting, and it adds up.

Express emits `close` on the response when the client goes away. Wire that to an `AbortController` and pass its signal to the OpenAI SDK. With that in place, the same test produced 1 token after disconnect (the one already in flight).

## The full Express route

```javascript
import express from "express";
import OpenAI from "openai";
const app = express();
app.use(express.json());
const openai = new OpenAI();
app.post("/api/chat", async (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no", // tells Nginx not to buffer this response
  });
  res.flushHeaders();
  // Stop paying for tokens nobody will read.
  const abort = new AbortController();
  res.on("close", () => abort.abort());
  // Comment lines keep idle proxies from closing the connection while the model thinks.
  const heartbeat = setInterval(() => res.write(": ping\n\n"), 15_000);
  try {
    const stream = await openai.responses.create(
      { model: process.env.OPENAI_MODEL ?? "gpt-5-mini", input: req.body.message, stream: true },
      { signal: abort.signal },
    );
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") {
        res.write(`data: ${JSON.stringify({ delta: event.delta })}\n\n`);
      }
    }
    res.write("data: [DONE]\n\n");
  } catch (err) {
    if (!abort.signal.aborted) {
      res.write(`event: error\ndata: ${JSON.stringify({ message: "generation failed" })}\n\n`);
    }
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
});
app.listen(5000);
```

A few details. Each delta is JSON-encoded, because a raw token containing a newline would break the SSE framing. The `catch` only writes an error event when the failure wasn't our own abort, since nobody's listening after a disconnect. And `finally` always clears the heartbeat, which otherwise keeps writing to a dead response every 15 seconds.

## Reading the stream in the browser

The route is a `POST`, because the message goes in the request body. `EventSource` only supports `GET`, so the browser side uses `fetch` and reads the body as a stream:

```javascript
async function streamChat(message, onDelta) {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += value;
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? ""; // keep a partial event for the next chunk
    for (const event of events) {
      for (const line of event.split("\n")) {
        if (!line.startsWith("data: ")) continue; // skips ": ping" heartbeats
        const data = line.slice(6);
        if (data === "[DONE]") return;
        onDelta(JSON.parse(data).delta);
      }
    }
  }
}
```

The part people get wrong is assuming one network chunk equals one event. It doesn’t. A chunk can end halfway through an event, or carry three events at once, especially once proxies are involved. Splitting on the blank line between events and keeping the leftover in `buffer` handles both cases. Heartbeat comments don't start with `data:`, so they're skipped without any extra code. The same reader, pointed at the test endpoint through the Nginx block above, received all 30 tokens with heartbeats mixed in.

If the user hits “stop”, call `abort()` on an `AbortController` passed to `fetch`. The connection closes, Express fires `close`, and the server-side abort from the previous section cancels the model call.

## What can go wrong

Cloudflare and other CDNs sit outside your Nginx config. The `no-transform` header helps, but check your CDN's documentation for streaming support and idle timeouts on your plan, and test through the real domain with `curl -N --compressed`, not against the origin.

PM2 cluster mode and `pm2 reload` will cut active streams during a deploy, since the old process exits. If long generations are common, give your processes a shutdown grace period (PM2's `kill_timeout`) so in-flight streams can finish.

And streams hold a connection open for their whole duration. A Node process handles many idle connections easily, but your upstream API key’s rate limits and concurrency become the real ceiling. That’s worth a rate limiter on the chat route, keyed per user.

## What I’d do

Test your production streaming route right now with `curl -N --compressed https://yourdomain.com/api/chat`. If the output arrives in one lump, check for gzip or `compression()` first, before touching buffering settings.

Then add the three headers, the abort controller, and the heartbeat to the route. They’re about ten lines total, and together they fix the lump, the silent cutoff, and the bill for tokens nobody read.

Where did your stream break: Nginx, the app, or something in front of both?
