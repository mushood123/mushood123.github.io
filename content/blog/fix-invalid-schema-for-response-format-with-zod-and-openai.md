---
title: "Fix “Invalid schema for response_format” with Zod and OpenAI"
date: 2026-10-05
category: "OpenAI"
medium: https://medium.com/@khawaja.muhammad.mushood/fix-invalid-schema-for-response-format-with-zod-and-openai-d292aa7c1416
---

### Your Zod schema works everywhere except OpenAI. Here’s what each “Invalid schema for response\_format” error actually means, how to fix it in TypeScript, and a test that catches it before you spend a single API call.

Your Zod schema validates fine. Your types are happy. Then you pass it to OpenAI and get this back:

```plaintext
400 Invalid schema for response_format 'ticket': In context=(), 'required' is
required to be supplied and to be an array including every key in properties.
Missing 'dueDate'.
```

Nothing is wrong with your schema as far as Zod is concerned. The problem is that OpenAI’s strict mode only accepts a subset of JSON Schema, and Zod can describe plenty of things that sit outside it.

By the end of this post you’ll be able to read each version of this error and know the fix, you’ll have a pattern for keeping your app’s types clean while the model gets a strict schema, and you’ll have a test that fails in CI instead of in production. Everything here is tested against `openai` 7.27.0 and `zod` 4.6.5.

## Why “Invalid schema for response\_format” happens

Structured Outputs with `strict: true` guarantees the model's JSON matches your schema. To make that guarantee, OpenAI constrains generation to the schema, and that only works for schemas it can fully reason about. So strict mode enforces a few hard rules:

1.  Every key in `properties` must also be listed in `required`.
2.  Every object must set `additionalProperties: false`.
3.  The root must be `type: "object"`. A top-level `anyOf` is rejected.

Zod doesn’t care about any of these. An optional field, a `z.record()`, or a discriminated union at the root are all normal Zod, and all three break a rule above.

There’s a fourth category too: things JSON Schema can’t express at all. Transforms, `z.date()`, `z.bigint()`, and custom refinements live in your JavaScript, not in the schema.

## Step zero: check how the schema reaches OpenAI

Before fixing individual fields, check two things, because they cause a lot of confusing reports.

First, your SDK version. If you’re on Zod 4 with `openai` older than 6.7.0, the helpers produced a broken schema and you'd see `schema must be a JSON Schema of 'type: "object"', got 'type: "string"'` no matter what your schema looked like. That was fixed in 6.7.0. Run `npm ls openai zod` and upgrade if you're behind.

Second, whether you’re using the SDK helper at all. The current SDK validates your schema before sending anything, and its error messages are far clearer than the API’s. The 400 from the server mostly shows up now when the schema skips the helper: you called `z.toJSONSchema()` yourself, you're using `fetch`, or another library is doing the conversion.

Here’s the setup I’d use, with the Responses API:

```typescript
import OpenAI from "openai";
import { z } from "zod";
import { zodTextFormat } from "openai/helpers/zod";
const client = new OpenAI();
const TicketLLM = z.object({
  summary: z.string(),
  priority: z.enum(["low", "medium", "high"]),
  dueDate: z.string().nullable(), // ISO date or null. Never .optional()
  metadata: z.array(z.object({ key: z.string(), value: z.string() })),
});
const response = await client.responses.parse({
  model: process.env.OPENAI_MODEL ?? "gpt-5-mini",
  input: [
    { role: "system", content: "Extract a support ticket from this email." },
    { role: "user", content: emailText },
  ],
  text: { format: zodTextFormat(TicketLLM, "ticket") },
});
if (!response.output_parsed) {
  throw new Error("Model returned no parsed output (refusal or empty response)");
}
const ticket = response.output_parsed; // typed from TicketLLM
```

`zodTextFormat` turns the Zod schema into a strict JSON Schema, and `responses.parse` validates the reply back through Zod, so `output_parsed` is typed. If you're on Chat Completions, `zodResponseFormat` with `client.chat.completions.parse` does the same job.

If you need the schema for something other than the SDK, like a raw `fetch` call or a provider with an OpenAI-compatible API, still generate it with the helper and use its `.schema` property. Don't hand-roll it with `z.toJSONSchema()`. More on why below.

## The errors one by one

### “‘required’ is required to be supplied… Missing ‘x’”

This is the one from the top of the post, and it’s almost always `.optional()`.

Strict mode has no concept of a missing field. Every field must be present, so “this might not exist” has to become “this exists and might be null”:

```typescript
// Breaks: dueDate is left out of "required"
dueDate: z.string().optional(),
// Works: dueDate is required, but its value can be null
dueDate: z.string().nullable(),
```

With the SDK helper you won’t even get as far as a 400. `zodTextFormat` throws locally with `uses .optional() without .nullable() which is not supported by the API`. `.nullable().optional()` is accepted and treated the same as `.nullable()`, since the field is still always present.

### “‘additionalProperties’ is required to be supplied and to be false”

Some object in your schema allows extra keys. The usual suspects:

-   `z.record(z.string(), z.number())`, which is literally a map of arbitrary keys
-   `z.looseObject()` or `.catchall()`
-   calling `z.toJSONSchema(schema, { io: "input" })`, which drops `additionalProperties: false` even from plain `z.object()`

That last one is sneaky. Plain `z.toJSONSchema(schema)` keeps it, but switch to input mode and every object loses it.

You’ll find older forum answers recommending `z.object({}).catchall(...)` as a replacement for records. On the current SDK it throws the same `must set additionalProperties: false` error, so that advice is out of date.

The fix that does work is turning the map into an array of pairs:

```typescript
// Breaks
scores: z.record(z.string(), z.number()),
// Works
scores: z.array(z.object({ key: z.string(), value: z.number() })),
```

Then convert it back with `Object.fromEntries()` after parsing. Slightly uglier for the model, but it's fully strict and the model handles it fine.

### “schema must be a JSON Schema of ‘type: \\”object\\”’”

The root of your schema isn’t an object. With the helper you’ll see `Root schema must have type: 'object' but got type: undefined` instead. Two common causes.

A union or discriminated union at the root generates a top-level `anyOf`, which strict mode rejects. Wrap it in an object:

```typescript
const ClassifyLLM = z.object({
  result: z.discriminatedUnion("status", [
    z.object({ status: z.literal("ok"), category: z.string() }),
    z.object({ status: z.literal("unclear"), reason: z.string() }),
  ]),
});
```

Nested `anyOf` is allowed, so this goes through, and you read `output_parsed.result` instead of `output_parsed`. One extra property access is a cheap price.

The other cause is the old SDK bug from step zero. If your root clearly is an object and you still get this, check your `openai` version first.

### “Transforms cannot be represented in JSON Schema”

This one comes from Zod itself, and you’ll see siblings like `Date cannot be represented in JSON Schema` and `BigInt cannot be represented in JSON Schema`. JSON Schema describes data, and a transform is code. There's nothing to send.

Keep the model-facing field as a string and convert afterwards. For dates, `z.iso.datetime()` is a decent choice because it emits a `format` and a pattern the model can follow. For big integers, ask for a decimal string and call `BigInt()` on it yourself. OpenAI's own SDK docs recommend exactly that to avoid precision loss.

### “‘uniqueItems’ is not permitted” and other keyword errors

Since May 2025, OpenAI’s strict mode has accepted string patterns and formats, number ranges, and array length limits, so `.email()`, `.regex()`, `.min()` and `.max()` are generally fine. But not every keyword made the cut, and `uniqueItems` still gets rejected.

This bites hardest if you send the same schema to Azure OpenAI or another provider behind an OpenAI-compatible endpoint. Some are stricter than OpenAI itself. If you support several providers, keep model-facing schemas plain (types, enums, nullable, arrays, nested objects) and enforce the fancy constraints in your own validation after parsing.

## The ones that don’t error

These are worse than the 400s because nothing tells you.

`.default()` is sent to the model, but the field is still required. The model has to output a value, and if it picks something other than your default, that's what you get. Defaults don't kick in for strict outputs, so don't rely on them.

`.refine()` disappears from the JSON Schema without a warning. The model never sees your rule. But `responses.parse` still runs the Zod schema on the reply, so a refinement the model didn't know about fails at parse time with a `ZodError`. If a rule matters to the model, put it in the field's description or the prompt, not only in a refinement.

And `.nullable()` changes your data. Code that checks `ticket.dueDate === undefined` will never match, because the value is now `null`. This one surfaces weeks later in some unrelated component.

## Keep two schemas: one for the model, one for your app

All of these fixes push the model-facing schema toward nulls, arrays of pairs, and strings. You probably don’t want that shape leaking through your codebase.

So keep them separate. The LLM schema lives in its own file and only uses what strict mode accepts. A small function maps it to the type the rest of the app uses:

```typescript
type Ticket = {
  summary: string;
  priority: "low" | "medium" | "high";
  dueDate?: Date;
  metadata: Record<string, string>;
};
function toTicket(t: z.infer<typeof TicketLLM>): Ticket {
  return {
    summary: t.summary,
    priority: t.priority,
    dueDate: t.dueDate ? new Date(t.dueDate) : undefined,
    metadata: Object.fromEntries(t.metadata.map((m) => [m.key, m.value])),
  };
}
```

Nulls become `undefined`, the pairs become a record, and strings become dates in one place. Your components never learn that an LLM was involved, and when OpenAI's rules change, there's exactly one file to update.

## Catch it in CI before it costs a request

Since the SDK helper throws on almost every problem above, you can test your schemas without calling the API at all. Export all model-facing schemas from one file, then:

```typescript
// test/llm-schemas.test.ts
import { test } from "node:test";
import { zodTextFormat } from "openai/helpers/zod";
import * as schemas from "../src/llm-schemas";
for (const [name, schema] of Object.entries(schemas)) {
  test(`${name} converts to a strict Structured Outputs schema`, () => {
    zodTextFormat(schema, name); // throws on .optional(), records, transforms, root unions
  });
}
```

Run it with `node --import tsx --test "test/**/*.test.ts"`. No API key, no network, a few hundred milliseconds.

Change `dueDate` back to `.optional()` and the test fails with the full `uses .optional() without .nullable()` message plus a link to the docs. That's the error you want a teammate to see in a PR, not a 400 in your logs after deploy.

It won’t catch the provider-specific keyword rejections, since those only happen on the server. For those, one real call per schema in a nightly job is enough.

## What I’d do

If you’re stuck on the error right now, upgrade `openai`, switch to `zodTextFormat`, and read the local error it throws. That message names the exact field, which is more than the 400 does.

Then move your model-facing schemas into one file, add the four-line test, and write a mapper for anything that needs nulls or pairs. It’s maybe half an hour of work, and schema errors stop reaching production.

Which Zod feature broke first for you? I’m curious whether records or optional fields hit more people.
