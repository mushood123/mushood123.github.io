---
title: "pgvector Filter by Metadata Returning Too Few Rows? Fix It"
date: 2026-10-09
category: "PostgreSQL"
medium: https://medium.com/@khawaja.muhammad.mushood/pgvector-filter-by-metadata-returning-too-few-rows-fix-it-13b4b2744649
---

### Your pgvector filter by metadata returns 2 results instead of 10, or none at all, even though the tenant has hundreds of documents. Here’s why HNSW does that, what iterative scans really fix, and the Node.js query I’d ship for multi-tenant RAG.

You add `WHERE tenant_id = $1` to your vector search, ask for 10 results, and get 3. Sometimes zero. The tenant has 500 documents. Nothing errors, nothing logs, and your RAG pipeline quietly answers with no context.

This is the most common pgvector filter by metadata problem, and it has a well-known cause. The fixes people usually suggest only half work, though, and one of them has an ordering bug on Postgres 17 and later that almost nobody mentions.

By the end of this post you’ll know how to spot the problem, which setting does what, and when to skip the vector index entirely. You’ll also get a Node.js function that handles small and large tenants differently.

## The test setup

All the numbers below come from one setup, so here it is up front: pgvector 0.8.1 on PostgreSQL 18.3 (running through PGlite), a `docs` table with 100,000 rows split across 200 tenants (about 0.5% each), 64-dimension embeddings, an HNSW index with default parameters, and a btree index on `tenant_id`.

Two caveats. The embeddings are random, which is close to a worst case for HNSW, since real embeddings cluster and recall better. And timings from a WASM build don’t transfer to a real server, so the results below report rows returned and recall (how many of the true 10 nearest neighbors came back), not latency.

The query is the one everybody writes:

```sql
SELECT id, embedding <=> $1 AS distance
FROM docs
WHERE tenant_id = $2
ORDER BY embedding <=> $1
LIMIT 10;
```

## Why a pgvector filter by metadata loses rows

An HNSW index doesn’t know anything about `tenant_id`. When Postgres uses it, the index walks its graph and hands back the nearest candidates it found. Only then does Postgres apply your `WHERE` clause and throw away everything from other tenants.

How many candidates? `hnsw.ef_search`, which defaults to 40. If your tenant owns 0.5% of the table, you'd expect about 0.2 of those 40 to belong to them. So you get zero rows, sometimes one.

Here’s tenant 7, which has 521 documents:

```plaintext
Setting                       Rows   Recall
default (ef_search = 40)        0     0/10
ef_search = 100                 0     0/10
ef_search = 400                 2     2/10
ef_search = 1000 (maximum)      4     4/10
```

Cranking `ef_search` to its ceiling still gets you 4 rows.

There’s a nasty twist in how you discover this. On a 20,000-row version of the same table, Postgres skipped the HNSW index completely, did a sequential scan, and returned perfect results. The planner decided a full scan was cheaper. So the bug doesn’t exist on your laptop, and it shows up when production data crosses some size the planner cares about.

Adding a btree index on `tenant_id` didn't help either. With both indexes available, the planner still picked HNSW and still returned 0 rows.

## Iterative scans: they fill the page, but check what’s on it

pgvector 0.8.0 added iterative index scans for exactly this. When filtering leaves too few rows, the scan keeps going through the graph until it finds enough:

```sql
SET hnsw.iterative_scan = relaxed_order;  -- or strict_order
```

Same query, tenant 7:

```plaintext
Setting          Rows   Recall   Sorted
strict_order      10     4/10     yes
relaxed_order     10     7/10     no
```

Both return a full page of 10 now, which is what most people check, and then they move on. But on this data, only 4 to 7 of those 10 were actually the nearest documents. Rebuilding the index with the same data gave anywhere from 5/10 to 10/10, so treat these as illustrative, not as a benchmark. The point is that a full page and a correct page aren’t the same thing.

Raising `hnsw.max_scan_tuples` (default 20,000) to 100,000, and `hnsw.scan_mem_multiplier` to 2 and 4, is what the pgvector README suggests when recall is low. Neither changed the result here. Your data may behave differently, so measure before you tune.

If 7 of the right 10 is fine for your use case, iterative scans are a big improvement over zero. For RAG, where a missing chunk means a wrong answer, I’d want more.

## The relaxed\_order sorting trap on Postgres 17+

`relaxed_order` is faster than `strict_order`, and the price is that results can come back slightly out of order. The pgvector README's fix is to wrap the query in a materialized CTE and sort again outside it.

The obvious way to write that doesn’t work:

```sql
WITH r AS MATERIALIZED (
  SELECT id, embedding <=> $1 AS distance
  FROM docs WHERE tenant_id = $2
  ORDER BY embedding <=> $1 LIMIT 10
)
SELECT * FROM r ORDER BY distance;   -- still unsorted
```

On PostgreSQL 18.3 this still came back unsorted. Postgres sees that the CTE is “already” ordered by the same expression and skips the outer sort. The README has a one-line note about it: on Postgres 17+, you need `ORDER BY distance + 0`. The `+ 0` makes it a different expression, so Postgres has to sort for real. With it, the results came back in order.

If you show results with a “most relevant first” ranking, or pass the top 3 chunks to an LLM, this matters. Without the `+ 0`, your third-best chunk might be your best one.

## Tiny tenants: skip the vector index entirely

Now a tenant with only 6 documents:

```plaintext
Approach                                    Rows   Recall
default                                       0     0/6
relaxed_order iterative scan                  0     0/6
relaxed_order + scan_mem_multiplier = 4       0     0/6
filter first, exact distance                  6     6/6
```

Iterative scans gave up before finding any of them. With a filter this selective, the matching rows are scattered across a huge graph, and the scan hits its limits first.

The fix is the opposite of tuning: don’t use HNSW for small tenants at all. Fetch the tenant’s rows with the btree index, then compute exact distances:

```sql
WITH t AS MATERIALIZED (
  SELECT id, embedding FROM docs WHERE tenant_id = $2
)
SELECT id, embedding <=> $1 AS distance
FROM t
ORDER BY distance
LIMIT 10;
```

The `MATERIALIZED` keyword stops the planner from folding the CTE back into the main query and choosing HNSW again. This returned all 6 rows for the tiny tenant, and the true top 10 for tenant 7 as well, in about 2 ms on the test setup.

That makes sense when you do the math. Computing 521 distances in 64 dimensions is nothing. Even a few thousand rows is cheap. HNSW earns its keep when you’d otherwise scan hundreds of thousands of vectors, which is rarely true inside one tenant.

## The Node.js version: pick a strategy per tenant

So I’d split by tenant size. Small tenants get the exact path. Large tenants get HNSW with iterative scans, plus the `+ 0` re-sort.

One more trap, specific to Node: if you run `SET hnsw.iterative_scan = ...` on a pooled connection, the setting sticks to that connection. The next request that borrows it inherits your settings. `SET LOCAL` inside a transaction resets when the transaction ends. On the test database, the setting read `relaxed_order` inside the transaction and was back to `off` after commit.

```typescript
import pg from "pg";
import pgvector from "pgvector/pg";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
pool.on("connect", async (client) => {
  await pgvector.registerTypes(client);
});
// Below this many docs, an exact scan of the tenant's rows is fast and always correct.
const EXACT_SCAN_MAX_ROWS = 5_000;
type Hit = { id: number; title: string; distance: number };
export async function searchDocs(
  tenantId: number,
  tenantDocCount: number, // keep this cached on the tenants table
  embedding: number[],
  limit = 10,
): Promise<Hit[]> {
  const vec = pgvector.toSql(embedding);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    let sql: string;
    if (tenantDocCount <= EXACT_SCAN_MAX_ROWS) {
      // Filter first with the btree index, then compute exact distances.
      sql = `
        WITH t AS MATERIALIZED (
          SELECT id, title, embedding FROM docs WHERE tenant_id = $1
        )
        SELECT id, title, embedding <=> $2 AS distance
        FROM t ORDER BY distance LIMIT $3`;
    } else {
      // SET LOCAL ends with the transaction, so it can't leak to the next pool user.
      await client.query("SET LOCAL hnsw.iterative_scan = relaxed_order");
      await client.query("SET LOCAL hnsw.ef_search = 100");
      sql = `
        WITH r AS MATERIALIZED (
          SELECT id, title, embedding <=> $2 AS distance
          FROM docs WHERE tenant_id = $1
          ORDER BY embedding <=> $2 LIMIT $3
        )
        SELECT * FROM r ORDER BY distance + 0`; // + 0 forces a real sort on Postgres 17+
    }
    const { rows } = await client.query<Hit>(sql, [tenantId, vec, limit]);
    await client.query("COMMIT");
    return rows;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
```

The 5,000 threshold is a starting point, not a measured constant. Time the exact path for your biggest “small” tenant on your real hardware and move the line until it stays under your latency budget.

If you use Drizzle or Prisma, the same rule applies: run the `SET LOCAL` statements and the search inside one transaction (`db.transaction` in Drizzle, an interactive `$transaction` in Prisma), never as standalone queries.

## What can go wrong

The tenant count can go stale. If it lives on the `tenants` table, update it in the same transaction that inserts documents, or recompute it with a nightly job. Being off by a few hundred doesn't matter. Being off by 50,000 does, because a big tenant would get the exact path and full-scan their rows on every query.

Big tenants with very selective extra filters (say, `tenant_id = 7 AND doc_type = 'invoice'`) bring the original problem back inside the HNSW path. If that's common, a partial HNSW index for the hot filter, or partitioning by tenant, keeps each index small enough that filters stay meaningful. The pgvector README covers both.

It’s also worth logging one cheap signal in production: any search where `rows.length < limit` but the tenant has at least `limit` documents. That should never happen on the exact path. If it shows up on the HNSW path, you have a number to watch instead of a vague feeling that search got worse.

And measure recall yourself. Pick 20 real queries, run each through the exact path to get the true top 10, then compare what production returns. It takes one script and it’s the only way to know whether iterative scans are good enough for your data.

## What I’d do

Run your filtered query with `EXPLAIN` against production-sized data, not your dev database, and check whether it says `Index Scan using` your HNSW index. If it does, count the rows that come back for your smallest real tenant.

If that number is lower than your `LIMIT`, add the exact path for small tenants first. It's the cheapest fix and the only one that returned complete results in every test above. Then add iterative scans with `SET LOCAL` and `+ 0` for the big ones.

How many tenants do you have, and how lopsided is the split? I’d be curious where people end up putting the threshold.
