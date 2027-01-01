---
title: "Fix “context_length_exceeded” in Node.js: Count Tokens First"
date: 2026-11-08
category: "AI"
medium: https://medium.com/@khawaja.muhammad.mushood/fix-context-length-exceeded-in-node-js-count-tokens-first-f6d1deda2798
---

### Your chat app works for weeks, then long conversations start failing with context\_length\_exceeded. Here’s how to count tokens in Node.js before you send, and how to trim chat history without breaking it.

A user has been chatting with your assistant for an hour. They send one more message, and instead of an answer your logs show this (this copy came from my mock server, more on that below):

```plaintext
400 This model's maximum context length is 128000 tokens. However, your messages
resulted in 153177 tokens. Please reduce the length of the messages.
code: context_length_exceeded
```

Every earlier request worked. Nothing in your code changed. The conversation just got longer than the model can hold.

The usual advice is “keep the last 20 messages” or “estimate tokens as characters divided by 4”. Both work in a demo. In a real app with RAG chunks and tool calls, the first one can produce a request OpenAI rejects for a different reason, and the second one was off by 44% on JSON in my tests.

By the end of this post you’ll have a tested `fitToBudget()` function in TypeScript. It counts tokens locally, keeps the system prompt, drops whole turns from the oldest end and caps huge tool outputs. You'll also see when to ask OpenAI for the exact count instead.

## What context\_length\_exceeded looks like today

You’ll see two shapes of this error, and your error handling has to catch both.

On a normal (non-streaming) request, it’s an HTTP 400. In `openai` 7.32.0 that's a `BadRequestError` with `status: 400`, `type: "invalid_request_error"` and `code: "context_length_exceeded"`. The message text varies. Chat Completions has used "This model's maximum context length is..." and "Input tokens exceed the configured limit of...". The Responses API says "Your input exceeds the context window of this model. Please adjust your input and try again."

On a streaming request, the HTTP response has already started with a 200. The error arrives as an SSE `error` event. The SDK turns it into a plain `APIError` with `status` set to `undefined`. So `err instanceof BadRequestError` is false and `err.status === 400` is false. (If you stream through a proxy, [my post on Nginx SSE buffering](/blog/fix-nginx-sse-buffering-when-streaming-llm-responses/) covers the other half of that pipeline.)

Match on the code. It’s the only stable part:

```typescript
import { APIError } from "openai";
export function isContextLengthError(err: unknown): boolean {
  return err instanceof APIError && err.code === "context_length_exceeded";
}
```

I tested this against a local mock server that returns both shapes, driven through the real `openai` SDK. The mock copies the error bodies from test fixtures in the [openai/codex](https://github.com/openai/codex) and LiteLLM repos. No real API was called, since I had no key in the test environment.

## Why it happens in chat apps

The context window is the total for one request: input, output and reasoning tokens together. OpenAI’s [conversation state guide](https://developers.openai.com/api/docs/guides/conversation-state) says exactly that. Three things push you over it.

1.  **History grows.** Every turn re-sends every previous turn. A 300-turn support chat in my fixtures came to 152,967 tokens.
2.  **RAG chunks pile up.** If you put retrieved chunks in the user message, they stay in history forever. Five 2,000-character chunks per turn added up to 151,918 tokens after 60 turns. (Retrieving fewer, better chunks helps too. See [my post on hybrid search with pgvector](/blog/hybrid-search-with-pgvector-and-postgres-full-text-in-node-js/).)
3.  **Tool results are huge.** One `search_orders` result with 200 rows of order JSON came to 14,969 tokens. A handful of those and you're done.

Number 3 is the sneaky one. A single tool call can blow the budget on turn two.

## Your budget is not the context window

The budget for input is:

```plaintext
budget = context window - max output tokens - safety margin
```

You have to reserve the output. If you set `max_completion_tokens` (or `max_output_tokens` on Responses) to 16,384, those tokens count against the window before the model writes a word. On reasoning models, the reasoning tokens come out of that same allowance.

The margin covers what you can’t count locally: tool definitions, structured output schemas, and the per-message overhead on models that don’t document it. I use 2,000 tokens, more if I send a lot of tool schemas.

For a 128k model with 16,384 reserved for output, that’s `128,000 - 16,384 - 2,000 = 109,616` tokens of input. Bigger models just change the numbers. [gpt-5-mini](https://developers.openai.com/api/docs/models/gpt-5-mini), for example, lists a 400,000 token window and 128,000 max output.

## Count input tokens in Node.js with js-tiktoken

Install the pure-JS tokenizer:

```bash
npm install js-tiktoken
```

Use the `o200k_base` encoding. It's what [OpenAI's tiktoken](https://github.com/openai/tiktoken/blob/main/tiktoken/model.py) maps gpt-4o, gpt-4.1, gpt-5 and the o-series to.

One gotcha: call `getEncoding("o200k_base")` directly. Don't use `encodingForModel(model)`. In js-tiktoken 1.0.21 that's an exact-name lookup, so `"gpt-5-mini"` works but `"gpt-5.1"` throws `Unknown model`. The Python version matches on prefix, which is why copied Python examples work and the JS port doesn't.

Then add the message framing. OpenAI’s [token counting cookbook](https://github.com/openai/openai-cookbook/blob/main/examples/How_to_count_tokens_with_tiktoken.ipynb) uses 3 tokens per message, 1 extra per `name`, and 3 to prime the reply. Those numbers are documented for gpt-4o-era models. For newer ones, treat them as an estimate and let the margin absorb the difference.

```typescript
import { getEncoding } from "js-tiktoken";
// o200k_base is the encoding for gpt-4o, gpt-4.1, gpt-5 and the o-series.
// getEncoding avoids encodingForModel's exact-name lookup ("gpt-5.1" throws).
const enc = getEncoding("o200k_base");
export type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};
export type Message =
  | { role: "system" | "developer"; content: string }
  | { role: "user"; content: string; name?: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; content: string; tool_call_id: string };
const PER_MESSAGE = 3; // <|start|>{role}...<|end|> framing, from OpenAI's cookbook
const REPLY_PRIMING = 3; // <|start|>assistant<|message|>
export const countText = (s: string): number => enc.encode(s).length;
// Messages are immutable once stored, so cache counts by object identity.
const cache = new WeakMap<Message, number>();
export function countMessage(m: Message): number {
  const hit = cache.get(m);
  if (hit !== undefined) return hit;
  let n = PER_MESSAGE + countText(m.role) + countText(m.content ?? "");
  if ("name" in m && m.name) n += countText(m.name) + 1;
  if ("tool_calls" in m && m.tool_calls) n += countText(JSON.stringify(m.tool_calls));
  if ("tool_call_id" in m) n += countText(m.tool_call_id);
  cache.set(m, n);
  return n;
}
export function countMessages(messages: Message[]): number {
  return messages.reduce((sum, m) => sum + countMessage(m), REPLY_PRIMING);
}
```

The cache matters more than it looks. Tokenizing about 150k tokens of history from cold took 250 to 590 ms per request in my sandbox. With cached counts, re-fitting the same conversation took under 1 ms. My simulation of 300 growing requests ran for over two minutes without the cache (I killed it) and in 4 seconds with it.

If you need more speed, the WASM `tiktoken` package returned identical counts (366,000 tokens on a 980k-character mix) and ran about 2x faster. The trade-off is a WASM binary in your bundle and calling `.free()` when you're done.

## The OpenAI count tokens endpoint

If you need the exact number, OpenAI has an endpoint for it: `POST /v1/responses/input_tokens`. It takes the same body as a Responses request and returns `{ object: "response.input_tokens", input_tokens }`. In the SDK:

```javascript
const r = await client.responses.inputTokens.count({ model: "gpt-5-mini", input: msgs as OpenAI.Responses.ResponseInputItem[] });
```

According to the [token counting guide](https://developers.openai.com/api/docs/guides/token-counting), the count includes message formatting, tool definitions, images and PDFs. Those are exactly the things tiktoken can’t see.

The catch is that it’s a network round trip before every real request. I use it for the cases local counting gets wrong: requests with images or files, and requests close to the limit (say, within 10% of the budget). Everything else gets counted locally.

I checked that the SDK posts to the right path using the mock server. I couldn’t compare its numbers against my local count without a key.

## Why characters / 4 is the wrong count

“Four characters per token” is a rule of thumb for English prose. Here’s what it did on real text: README files and JS source shipped in `node_modules`, generated order JSON, and a short multilingual sample.

```plaintext
content              chars   chars/4    real   error
English prose        37162      9291    8812     +5%
JS source            40000     10000    8245    +21%
JSON tool output     33455      8364   14969    -44%
Urdu/German/Chinese   6080      1520    2040    -25%
```

On prose it’s close. On JSON it undercounts by 44%, and JSON is what your tools return. Applied to whole conversations, chars/4 put the agent conversation at 106,927 tokens, under the 109,616 budget. The real count was 158,701. Using that estimate, you’d send the request and get the error you were trying to avoid.

## fitToBudget: trim chat history without breaking it

Here’s the trimming logic. It works on a few rules:

-   The leading system/developer messages are pinned. Without them, the model forgets who it is.
-   Tool outputs are capped first, keeping the head and tail, cut on token boundaries.
-   History is grouped into turns. A turn starts at a user message and includes the assistant’s tool calls and their results.
-   Whole turns are kept from newest to oldest until the next one doesn’t fit.
-   If even the latest turn doesn’t fit, it throws instead of sending.

```typescript
// Keep the head and tail of a long text, cut on token boundaries.
export function truncateMiddle(text: string, maxTokens: number): string {
  const tokens = enc.encode(text);
  if (tokens.length <= maxTokens) return text;
  const keep = Math.max(0, maxTokens - 20); // room for the marker
  const head = enc.decode(tokens.slice(0, Math.ceil(keep * 0.7)));
  const tail = enc.decode(tokens.slice(tokens.length - Math.floor(keep * 0.3)));
  const cut = tokens.length - keep;
  return `${head}\n\n[... ${cut} tokens truncated ...]\n\n${tail}`;
}
export type FitOptions = { maxToolTokens?: number };
export type FitResult = {
  messages: Message[];
  tokens: number;
  droppedTurns: Message[][];
};
export class PromptTooLargeError extends Error {
  constructor(public tokens: number, public budget: number) {
    super(`Latest turn needs ${tokens} tokens, budget is ${budget}`);
  }
}
export function fitToBudget(
  messages: Message[],
  budget: number,
  opts: FitOptions = {},
): FitResult {
  const maxTool = opts.maxToolTokens ?? 4000;
  // 1. Pin the leading system/developer messages. They are never dropped.
  let i = 0;
  while (i < messages.length && (messages[i].role === "system" || messages[i].role === "developer")) i++;
  const pinned = messages.slice(0, i);
  // 2. Cap every tool output before deciding what to drop.
  const rest: Message[] = messages.slice(i).map((m) =>
    m.role === "tool" ? { ...m, content: truncateMiddle(m.content, maxTool) } : m,
  );
  // 3. Group into turns: a turn starts at a user message. This keeps an
  //    assistant tool_calls message together with its tool results.
  const turns: Message[][] = [];
  for (const m of rest) {
    if (m.role === "user" || turns.length === 0) turns.push([m]);
    else turns[turns.length - 1].push(m);
  }
  // 4. Walk backwards from the newest turn, keeping whole turns while they fit.
  let used = countMessages(pinned);
  const kept: Message[][] = [];
  let k = turns.length - 1;
  for (; k >= 0; k--) {
    const cost = turns[k].reduce((s, m) => s + countMessage(m), 0);
    if (used + cost > budget) break;
    used += cost;
    kept.unshift(turns[k]);
  }
  if (kept.length === 0 && turns.length > 0) {
    const last = turns[turns.length - 1];
    throw new PromptTooLargeError(used + last.reduce((s, m) => s + countMessage(m), 0), budget);
  }
  return {
    messages: [...pinned, ...kept.flat()],
    tokens: used,
    droppedTurns: turns.slice(0, k + 1),
  };
}
```

Calling it is one line before the request:

```javascript
const history = supportChat(); // your stored conversation
const { messages } = fitToBudget(history, WINDOW - 16_384 - 2_000);
const r = await client.chat.completions.create({
  model: "gpt-5-mini",
  messages: messages as OpenAI.Chat.ChatCompletionMessageParam[],
  max_completion_tokens: 16_384,
});
```

Against the mock server, the untrimmed 300-turn chat got the 400 and the trimmed one got a 200. Here are the three test conversations with a budget of 109,616:

```plaintext
conversation   msgs   tokens | kept   tokens   dropped turns
support chat    601   152967 |  431   109420              85
RAG chat        121   151918 |   87   109227              17
agent+tools     101   158701 |  101    55592               0
```

The agent conversation didn’t lose a single turn. Capping the seven big tool outputs at 4,000 tokens each was enough to bring it from 158,701 tokens down to 55,592.

The `node:test` suite checks that the system prompt survives, the latest user message survives, history starts on a turn boundary, and no `tool` message is left without the assistant message that called it. All 11 tests pass under `tsc --strict` with Node 22.

## What NOT to do

**Don’t** `slice(-N)`**.** One of my tests takes the last 6 messages of the agent conversation. The first one is a `tool` result whose `tool_calls` message was cut off. The API rejects that, so you've swapped one 400 for another.

**Don’t cut inside a message.** Chopping the oldest message in half leaves the model reading a sentence with no start. Drop whole turns. The one exception is tool output, and there you keep the head and tail and say what was removed.

**Don’t drop the system prompt** to make room. It’s the cheapest message with the biggest effect.

**Don’t count characters / 4.** See the table above.

## Summarize instead of dropping

`droppedTurns` is returned for a reason. If old context matters (a support case number, the user's stack), summarize the dropped turns with a cheap model and add the summary as a developer message after the system prompt. Re-summarize only when new turns get dropped, not on every request.

OpenAI can also do this server side. The Responses API has [compaction](https://developers.openai.com/api/docs/guides/compaction): `context_management: [{ type: "compaction", compact_threshold: ... }]` on a create call, or a standalone `client.responses.compact()`. The result is an encrypted item you can't read or edit. That's fine if you don't need to know what was kept, and a problem if you do.

## Don’t trim on every request

[Prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching) needs “the entire rendered prefix to match.” If you trim to exactly the budget, the oldest kept turn changes on almost every request once you’re full, and you lose the cache each time.

So trim with headroom. When you go over, cut down to a lower target. Here `window` is the history I carry into the next request:

```javascript
if (countMessages(msgs) > BUDGET) {
  msgs = fitToBudget(msgs, Math.floor(BUDGET * lowWater)).messages;
  window = msgs;
}
```

I simulated the 300-turn chat growing one request at a time:

```plaintext
trim target     prefix changes   avg input tokens
100% budget       77 / 300           69,002
 90% budget        4 / 300           67,388
 70% budget        2 / 300           63,618
```

At 70%, the prefix changed twice instead of 77 times. The trade-off is less history right after a trim.

## What can go wrong

-   **Your local count is an estimate.** Tool schemas, `response_format` schemas and images aren't in it. Keep a margin, and use the count tokens endpoint for multimodal or near-limit requests.
-   **A new encoding.** If OpenAI ships a model on a new tokenizer, `o200k_base` quietly miscounts. The input token endpoint is your ground truth.
-   **The newest turn alone is too big.** One pasted log file can do it. `fitToBudget` throws `PromptTooLargeError`, so you can tell the user, or truncate that message on purpose. Don't let it fail inside the API call.
-   **Tool truncation runs every call.** Truncated messages are new objects, so they miss the cache. That’s why the agent conversation still took about 250 ms warm. Truncate tool output once, when you store it.
-   **A failed stream that doesn’t throw.** On Responses streams, the failure can also arrive as a `response.failed` event with the code in `response.error.code`. Check for that event type in your stream loop, not only in `catch`.
-   **Responses API items.** If you use `function_call` and `function_call_output` items instead of chat messages, the same rule applies: keep each pair together by `call_id`.

## What I’d do

Count locally with js-tiktoken and `o200k_base`, cache per-message counts, and run `fitToBudget` before every request, with output tokens and a margin reserved. Cap tool outputs when you store them. Trim to 70% when you go over so prompt caching keeps working. Catch `context_length_exceeded` by `err.code` as a last line of defense, and call the input token endpoint only when images, files or a near-limit count make the local estimate shaky.

What fills up your context first: chat history, RAG chunks or tool results?
