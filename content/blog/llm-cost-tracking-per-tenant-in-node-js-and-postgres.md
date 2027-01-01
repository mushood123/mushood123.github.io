---
title: "LLM Cost Tracking per Tenant in Node.js and Postgres"
date: 2026-10-14
category: "AI"
medium: https://medium.com/@khawaja.muhammad.mushood/llm-cost-tracking-per-tenant-in-node-js-and-postgres-f39d1777f8bb
---

### LLM cost tracking that matches the invoice: read the right usage fields, price them from a table you control, log every call in Postgres, enforce tenant budgets without race conditions, and reconcile.

The OpenAI invoice arrives and it’s twice what you expected. Which tenant did that? Which feature? You can’t tell, because nothing in your app recorded it.

Most LLM cost tracking advice stops at “multiply tokens by the price”. That misses what makes the numbers wrong: cached input has its own price, newer models charge for cache writes, reasoning tokens are easy to count twice, streams don’t report usage unless you ask, and a budget check that reads a total before calling the API lets a burst of requests straight through.

This post builds it in TypeScript: a usage table, a price table with effective dates, a wrapper no call can skip, budgets that hold under concurrency, rollups, and reconciliation. The numbers come from tests against Postgres 16 and a local mock of the OpenAI API.

## What the usage object actually contains

The two OpenAI APIs name the same fields differently. From the current [openai-node](https://github.com/openai/openai-node) types (v7.32.0):

```plaintext
Responses API (usage.)                       Chat Completions (usage.)
input_tokens                                 prompt_tokens
input_tokens_details.cached_tokens           prompt_tokens_details.cached_tokens
input_tokens_details.cache_write_tokens      prompt_tokens_details.cache_write_tokens
output_tokens                                completion_tokens
output_tokens_details.reasoning_tokens       completion_tokens_details.reasoning_tokens
```

Two rules matter for cost:

1.  Cached and cache write tokens are already inside the input count. The [prompt caching guide](https://developers.openai.com/api/docs/guides/prompt-caching) computes ordinary input as `input_tokens - cached_tokens - cache_write_tokens` and prices each part separately. For GPT-5.6 and later, cache writes cost 1.25x the input rate. Older models have no cache write charge.
2.  Reasoning tokens are already inside the output count. The [reasoning guide](https://developers.openai.com/api/docs/guides/reasoning) says they’re “billed as output tokens”, and its example includes them in `output_tokens`.

I normalize both into one `Tokens` type, defaulting missing details to zero (they're optional in the Chat Completions types).

One call from my test: 1,726 input tokens, 1,536 written to cache, 312 output tokens including 192 reasoning. With example prices of 2.00 input, 2.50 cache write and 8.00 output per 1M tokens:

```plaintext
method                                  cost (USD)
input * in + output * out                 0.005948
+ cache writes priced correctly           0.006716
+ reasoning added again (wrong)           0.008252
```

The naive formula is 11% low. The double count is 23% high. Same call, three answers.

## A price table you control

Prices hardcoded in a constant mean a deploy per price change, and computing cost at read time reprices history. Put them in Postgres with an effective date:

```sql
CREATE TABLE model_prices (
  model               text        NOT NULL,
  service_tier        text        NOT NULL DEFAULT 'default',
  effective_from      timestamptz NOT NULL,
  input_per_1m        numeric(12,6) NOT NULL,
  cached_input_per_1m numeric(12,6) NOT NULL,
  cache_write_per_1m  numeric(12,6) NOT NULL,
  output_per_1m       numeric(12,6) NOT NULL,
  PRIMARY KEY (model, service_tier, effective_from)
);
-- EXAMPLE prices, not real ones. Copy current numbers from the provider's pricing page.
INSERT INTO model_prices (model, service_tier, effective_from, input_per_1m, cached_input_per_1m, cache_write_per_1m, output_per_1m) VALUES
('example-small', 'default', '2026-01-01', 0.40, 0.04, 0.50,  1.60),
('example-small', 'default', '2027-01-01', 0.30, 0.03, 0.375, 1.20),
('example-large', 'default', '2026-01-01', 2.00, 0.20, 2.50,  8.00)
```

The names and prices are made up; take real ones from the [official pricing page](https://developers.openai.com/api/docs/pricing). `service_tier` is in the key because tiers like Flex and Batch are priced differently, and the response says which tier served the call.

## The llm\_usage table

One row per call that reached the provider:

```sql
CREATE TABLE llm_usage (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at         timestamptz NOT NULL DEFAULT now(),
  tenant_id          text NOT NULL,
  user_id            text,
  feature            text NOT NULL,
  api                text NOT NULL,          -- 'responses' | 'chat'
  requested_model    text NOT NULL,
  model              text NOT NULL,          -- what the API says it used
  service_tier       text NOT NULL,
  request_id         text,                   -- x-request-id header
  response_id        text,
  status             text NOT NULL,          -- completed | incomplete | failed | aborted
  input_tokens       integer NOT NULL,
  cached_tokens      integer NOT NULL,
  cache_write_tokens integer NOT NULL,
  output_tokens      integer NOT NULL,       -- includes reasoning tokens
  reasoning_tokens   integer NOT NULL,
  usage_missing      boolean NOT NULL DEFAULT false,
  cost_usd           numeric(18,10)          -- NULL = no price matched
);
CREATE INDEX llm_usage_tenant_time ON llm_usage (tenant_id, created_at);
CREATE UNIQUE INDEX llm_usage_request_id ON llm_usage (request_id) WHERE request_id IS NOT NULL;
```

Why `numeric`: in my first test, JavaScript computed `0.0033431999999999997` where Postgres stored `0.0033432000`. Sum a million floats and enjoy explaining the difference. Integer micro-dollars work too (USD per 1M tokens is exactly micro-dollars per token).

The API returns a dated snapshot as `model`, so I store both that and `requested_model`. The cost is computed inside the INSERT, which looks up the price by snapshot first, then by alias:

```sql
INSERT INTO llm_usage (tenant_id, user_id, feature, api, requested_model, model, service_tier,
  request_id, response_id, status, input_tokens, cached_tokens, cache_write_tokens,
  output_tokens, reasoning_tokens, usage_missing, cost_usd)
SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
  CASE WHEN $16 THEN NULL ELSE
    (($11::int - $12::int - $13::int) * p.input_per_1m
      + $12::int * p.cached_input_per_1m
      + $13::int * p.cache_write_per_1m
      + $14::int * p.output_per_1m) / 1000000 END
FROM (SELECT 1) one
LEFT JOIN LATERAL (
  SELECT * FROM model_prices
   WHERE model IN ($6, $5) AND service_tier = $7 AND effective_from <= now()
   ORDER BY (model = $6) DESC, effective_from DESC LIMIT 1
) p ON true
RETURNING cost_usd
```

It’s a `LEFT JOIN` on purpose. If no price matches, the usage is still saved with a NULL cost. Losing tokens is worse than not knowing their price yet.

## A wrapper so no LLM call escapes cost tracking

Every call goes through `createMeter(openai, pool)`, which exposes `respond`, `respondStream`, `chat` and `chatStream`. Each takes a context (tenant, user, feature), estimates a worst case, reserves budget, calls the API, and records:

```typescript
async respond(ctx: Ctx, params: ResponseCreateParamsNonStreaming): Promise<Response> {
  const p = { ...params, max_output_tokens: params.max_output_tokens ?? DEFAULT_MAX_OUTPUT };
  const res = await reserve(ctx, await estimate(String(p.model), p, p.max_output_tokens));
  let out: { data: Response; request_id: string | null };
  try {
    out = await openai.responses.create(p).withResponse();
  } catch (e) {
    await release(res); // no usage came back; reconciliation catches billed timeouts
    throw e;
  }
  const r = out.data;
  await record({
    ctx, api: "responses", requestedModel: String(p.model), model: r.model,
    serviceTier: r.service_tier, requestId: out.request_id, responseId: r.id, status: r.status ?? "completed",
    tokens: r.usage ? fromResponses(r.usage) : ZERO, usageMissing: !r.usage,
  }, res);
  return r;
},
```

`.withResponse()` exposes the `x-request-id` header, useful for OpenAI support and as a unique key. The output cap is always set because the budget needs a worst case.

A wrapper is a convention until CI enforces it:

```bash
#!/usr/bin/env bash
# Fail if anything outside src/llm/ imports the OpenAI SDK directly.
leaks=$(grep -rlE --include='*.ts' "from ['\"]openai(/[^'\"]*)?['\"]" src | grep -v '^src/llm/')
if [ -n "$leaks" ]; then
  echo "Direct OpenAI imports outside src/llm/ (use the metered client):"
  echo "$leaks"
  exit 1
fi
```

## Streaming usage: Chat Completions vs Responses

Chat Completions streams send no usage unless you set `stream_options: { include_usage: true }`. Then usage arrives on one extra final chunk with an empty `choices` array. In my test, a raw stream without the option produced no usage at all. The wrapper forces it (excerpt):

```javascript
const p = {
  ...params,
  max_completion_tokens: params.max_completion_tokens ?? DEFAULT_MAX_OUTPUT,
  stream_options: { ...params.stream_options, include_usage: true }, // not optional for us
};
// ... reserve and create, same as respond() ...
try {
  for await (const chunk of call.data) {
    last = chunk;
    if (chunk.usage) usage = chunk.usage; // only on the final chunk, with choices: []
    if (chunk.choices.length) yield chunk;
  }
} finally {
  await record({
    ctx, api: "chat", requestedModel: p.model, model: last?.model ?? p.model,
    serviceTier: last?.service_tier, requestId: call.request_id, responseId: last?.id ?? null,
    status: usage ? "completed" : "aborted",
    tokens: usage ? fromChat(usage) : ZERO, usageMissing: !usage,
  }, res);
}
```

For the Responses API, the `response.completed` event carries the full response with `usage`. So do `response.incomplete` and `response.failed`, and `respondStream` reads whichever arrives.

The `finally` runs when the stream ends, throws, or the caller breaks out. The SDK types warn that an interrupted stream may never deliver usage. Then the row gets `usage_missing = true` and the budget is charged the full reservation (0.008306 USD in my test). Overcharge internally, correct later.

One trap I found only by testing: a consumer that does `if (chunk.choices[0]?.finish_reason) break;` stops one chunk before the usage chunk, so every call is recorded as `usage_missing`. If you stream to a browser, also check [Nginx buffering](/blog/fix-nginx-sse-buffering-when-streaming-llm-responses/).

## Budget enforcement without race conditions

The obvious check is: sum this month’s cost, call the API if under the limit. Under concurrency, every request reads the same total before any of them writes. I tested it with a 0.05 USD limit and 60 calls of about 0.0059 USD each, mock latency 40 ms:

```plaintext
setup                 ran   spent (USD)
naive, burst of 60     60      0.356400
naive, 8 workers       16      0.095040
reserve, burst of 60    4      0.023760
reserve, 8 workers      6      0.035640
```

The naive check let a burst spend 7x the limit. The fix is to reserve a worst-case cost in one conditional UPDATE:

```typescript
async function reserve(ctx: Ctx, amount: number): Promise<Reservation> {
  const month = monthOf();
  await pool.query(
    `INSERT INTO tenant_spend (tenant_id, month) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [ctx.tenantId, month]);
  // Check and reserve in one statement. The row lock serializes concurrent callers.
  const r = await pool.query(
    `UPDATE tenant_spend s SET reserved_usd = s.reserved_usd + $3
       FROM tenants t
      WHERE t.id = s.tenant_id AND s.tenant_id = $1 AND s.month = $2
        AND s.spent_usd + s.reserved_usd + $3 <= t.monthly_limit_usd`,
    [ctx.tenantId, month, amount]);
  if (r.rowCount === 0) throw new BudgetExceededError(`Tenant ${ctx.tenantId} is over budget`);
  return { tenantId: ctx.tenantId, month, amount };
}
```

The UPDATE locks the row, so concurrent callers queue and each sees the previous reservation. `record` later swaps the reservation for the real cost in the same transaction as the usage INSERT. If the call throws, `release` returns the hold.

The estimate is the request body’s JSON length divided by two (the mock counts 4 characters per token, so 2x margin), priced at the higher of input and cache write, plus the output cap at the output price. That’s about 0.0119 USD per call, double the real cost. Hence the trade-off in the table: the reservation never overspent, but it left 17% to 52% of the budget unused (the last row ranged from 4 to 7 calls across runs). A real tokenizer and tighter output caps shrink the gap.

Soft limits use the same trick. After settling, one UPDATE sets `soft_alerted_at` only where it's NULL and spend crossed the threshold. Exactly one caller gets a row back, so one alert goes out. In the test, 8 workers crossed a 30% threshold and the handler fired once.

## Per-tenant daily and monthly rollups

With the `(tenant_id, created_at)` index, rollups are plain SQL:

```sql
SELECT (created_at AT TIME ZONE 'UTC')::date::text AS day, tenant_id, feature,
       count(*) AS calls, sum(input_tokens) AS input, sum(cached_tokens) AS cached,
       sum(output_tokens) AS output, round(sum(cost_usd), 6) AS cost_usd,
       count(*) FILTER (WHERE cost_usd IS NULL) AS unpriced
  FROM llm_usage
 WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
 GROUP BY 1, 2, 3 ORDER BY 1, 2, 3
```

```plaintext
day        tenant feature      calls  input  cached  output  cost_usd  unpriced
2026-10-10 acme   support-bot      6   5204    1536     864  0.010984         2
2026-10-10 tiny   load             4   6888       0    1248  0.023760         0
```

Use UTC days to match the provider’s buckets. The `::text` cast is deliberate: node-postgres parses `date` as local midnight, and on my UTC+5 machine `toISOString()` turned 2026-10-10 into 2026-10-09. `unpriced` is your to-do list (here, the two aborted streams). For monthly per-user numbers, group by `user_id` and join `tenants` for percent of budget.

## Reconciling with the provider’s Usage API

Your numbers will drift: aborted streams, calls that skipped the wrapper, timeouts the server still billed. OpenAI’s `/v1/organization/usage/completions` endpoint (admin key, see the [usage API cookbook](https://github.com/openai/openai-cookbook/blob/main/examples/completions_usage_api.ipynb)) returns daily buckets with `input_tokens`, `output_tokens`, `input_cached_tokens` and `num_model_requests`, grouped by `model` on request. `/v1/organization/costs` gives dollars by `line_item` and `project_id`.

I reconcile tokens, not dollars. Tokens should match exactly, while dollars depend on the price table you’re trying to verify. Sum `llm_usage` per UTC day and model (excluding `usage_missing` rows), compare, and flag drift over 1%. Against the mock:

```plaintext
day|model                           ours  req     tok   theirs req     tok   drift
2026-10-10|example-large-2026-01-15   88  179000          88  179000    0.0%
2026-10-10|example-small-2026-01-15    2    1992           5    7560   73.7%  <-- check
```

The three missing calls were one raw client call and two aborted streams. The Usage API works per project, not per tenant, so it can’t fix attribution, but it tells you how big the gap is.

## What can go wrong

-   **No price row.** The wrapper refuses to call an unpriced model, so a new model name fails in staging, not in billing.
-   **Price changes.** Add a row with a future `effective_from`. Stored costs don't change. The test's 2027 row is correctly ignored.
-   **Retries.** The SDK retries twice by default. An attempt that reached the server can be billed, but only the final one reaches your wrapper.
-   **Long context and regional pricing.** The pricing page has separate long context columns and a 10% uplift for regional processing on newer models. Add columns if that applies.
-   **Tools.** Web search and file search are priced per 1k calls (file storage per GB per day), not per token. Record them separately.
-   **Hot tenants.** One tenant’s reservations queue on one row lock. I didn’t load test that. At very high volume per tenant, reserve in batches.

When not to bother: for one internal app, the provider dashboard by project may be enough. This is for when you bill customers or need to cut someone off.

## What I’d do

Add `llm_usage` and the wrapper first, before you think you need budgets. The data is cheap to collect and impossible to backfill. Price from a table, store `numeric`, force `include_usage`, and add the import check on day one. Add reservations once a tenant can spend real money, and reconcile nightly with a 1% alert.

Test setup: Node 22.22, TypeScript 7.0 (`--strict`), openai 7.32.0, pg 8.23, Postgres 16.15, and a local mock server returning usage objects in the SDK's shapes. All 10 test groups passed on ten consecutive runs.

How do you handle streams your users abandon halfway: charge the estimate, or eat it?
