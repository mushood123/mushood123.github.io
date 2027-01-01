---
title: "pgvector HNSW Index: Create It, Size It, and Build It Fast"
date: 2026-10-12
category: "PostgreSQL"
medium: https://medium.com/@khawaja.muhammad.mushood/pgvector-hnsw-index-create-it-size-it-and-build-it-fast-996f623b513a
---

### How to create a pgvector HNSW index that queries actually use, how big it gets next to your table, and the settings that cut build time in half. Real build times from 100k vectors at 384, 768 and 1536 dimensions.

You add an HNSW index to your embeddings table, run your search, and it’s exactly as slow as before. Or the index build has been running for 40 minutes and Postgres just printed a NOTICE you’ve never seen. Or the index finished and it’s bigger than the table.

Most guides stop at one `CREATE INDEX` line. That line is fine. What they skip is everything around it: the operator class that has to match your query, the memory setting that decides whether the build takes 5 minutes or 15, and a Postgres quirk that silently turns off parallel builds for most real embedding sizes.

By the end you’ll know how to create a pgvector HNSW index that gets used, predict its size and memory needs, and build it on a live table without blocking writes. Every number below comes from builds I ran.

## The test setup

-   PostgreSQL 16.15 with pgvector 0.8.7 (the latest tag, built from source)
-   Small cloud VMs with 2 vCPUs and about 8 GB RAM, `shared_buffers` left at the default 128MB
-   Three tables, 100,000 rows each, with `vector(384)`, `vector(768)` and `vector(1536)` columns
-   Random values in \[-0.5, 0.5), generated with `random()` in SQL, plus one clustered 384-dim table for recall

Each build ran in a fresh `psql` session, timed with `\timing`, then the index was dropped. The runs happened in two sessions on two VMs of the same size but with different Xeon CPUs. The 1536-dim default build took 5:17 on the first and 7:37 on the second, so I only compare numbers inside the same block below, never across blocks. Each configuration ran once, so treat small differences as noise.

Random vectors are close to a worst case for HNSW recall, because real embeddings cluster. Build time and size don’t care much about that. Recall does.

## Create a pgvector HNSW index that queries actually use

Here’s the basic statement:

```sql
CREATE INDEX items384_hnsw ON items384 USING hnsw (embedding vector_cosine_ops);
```

The part that matters is `vector_cosine_ops`. An HNSW index is built for one distance function, and Postgres only uses it when the query's `ORDER BY` uses the matching operator:

```plaintext
operator   distance            operator class
<->        L2 (Euclidean)      vector_l2_ops
<#>        negative inner      vector_ip_ops
<=>        cosine              vector_cosine_ops
```

With the cosine index above, I ran the same query with each operator. Cosine uses the index:

```plaintext
Limit
   ->  Index Scan using items384_hnsw on items384
         Order By: (embedding <=> $0)
```

Switch to `<->` and it falls back to sorting the whole table:

```plaintext
Limit
   ->  Gather Merge
         Workers Planned: 2
         ->  Sort
               Sort Key: ((items384.embedding <-> $0))
               ->  Parallel Seq Scan on items384
```

`<#>` gave the same sequential plan. No error, no warning. Your results are still correct (exact, even), just slow. On this table the cosine query took 2 to 3 ms with the index and the L2 query took about 77 ms as a parallel scan (`EXPLAIN ANALYZE`, warm cache, two runs). That gap grows with every row you add.

Two more query shapes skip the index even with the right operator, and I see both in tutorials:

```sql
-- sorted the wrong way: Seq Scan
SELECT id FROM items384 ORDER BY embedding <=> $1 DESC LIMIT 10;
-- similarity instead of distance: Seq Scan
SELECT id FROM items384 ORDER BY 1 - (embedding <=> $1) DESC LIMIT 10;
```

The index can only return rows by ascending distance. If you want a similarity score, compute it in the `SELECT` list and keep `ORDER BY embedding <=> $1` as is. Also, the index needs both an `ORDER BY` and a `LIMIT` to be considered.

Which operator class should you pick? The one your embedding model’s docs recommend. If the model returns vectors normalized to length 1, cosine, L2 and inner product all rank results the same way, and cosine is the safe default.

## m and ef\_construction: what the defaults cost

HNSW has two build parameters, set with `WITH (m = 16, ef_construction = 64)`. From the [pgvector README](https://github.com/pgvector/pgvector#index-options):

-   `m`: max connections per layer, default 16
-   `ef_construction`: size of the candidate list while building, default 64

Higher values build a better-connected graph, which helps recall. They also cost build time. On the 1536-dim table:

```plaintext
setting (1536 dims, 100k rows)   build time   index size
m=16, ef_construction=64            5:17        781 MB
m=16, ef_construction=128           7:34        781 MB
m=32, ef_construction=64           10:31        781 MB
```

Doubling `m` doubled the build time. Doubling `ef_construction` added 43%.

What did it buy? I measured recall@10 (how many of the true 10 nearest neighbors came back) for 50 queries on two 100k-row, 384-dim datasets. One is the pure random table. The other is clustered: 1,000 random centers with each row a noisy copy of one, which is closer to how real embeddings behave.

```plaintext
index   ef_search   random data   clustered data
m=16        40          6.2%          97.8%
m=16       100         12.2%         100.0%
m=32        40         10.8%         100.0%
m=32       100         26.0%         100.0%
```

The shape of your data mattered far more than either knob. On clustered data the defaults were already at 97.8%, and raising `ef_search` closed the gap without a rebuild. On structureless random vectors, nothing short of a much bigger graph helps, and even that only reached 26%. Don't trust anyone's recall benchmark, including mine. Measure on your own embeddings.

`hnsw.ef_search` is a query-time setting (default 40), so `SET LOCAL hnsw.ef_search = 100` raises it per transaction with no rebuild. Tune it first, and only rebuild with a higher `m` if it can't reach the recall you need.

## maintenance\_work\_mem and the “hnsw graph no longer fits” notice

This setting had the biggest effect on build time in my tests. pgvector builds the graph in memory, and when it outgrows `maintenance_work_mem`, it prints this and keeps going on disk:

```plaintext
NOTICE:  hnsw graph no longer fits into maintenance_work_mem after 39017 tuples
DETAIL:  Building will take significantly more time.
HINT:  Increase maintenance_work_mem to speed up builds.
```

“Significantly” is accurate:

```plaintext
maintenance_work_mem   1536 dims        384 dims
64MB                   15:40 (notice)   2:36 (notice)
256MB                  12:32 (notice)   -
1GB                     5:17            1:44
```

The Postgres default is 64MB. Most people never change it, so most first builds are the slow kind.

The notice also tells you how much memory you need. With 256MB the graph overflowed at 39,017 rows, which is about 6.9 KB per 1536-dim row. At 64MB the 384-dim graph overflowed at 28,365 rows, about 2.4 KB per row. Both work out to the raw vector (4 bytes per dimension) plus roughly 800 bytes of graph overhead at `m = 16`.

So a quick estimate:

```plaintext
memory needed ≈ rows × (dims × 4 + 800) bytes
1M rows × 1536 dims  ≈ 7 GB
1M rows × 384 dims   ≈ 2.3 GB
```

Set it with `SET maintenance_work_mem = '1GB'` in the session that builds the index, not globally. Don't set it higher than the RAM you can spare. The [README](https://github.com/pgvector/pgvector#index-build-time) warns about exhausting server memory, and if you run Postgres in Docker, `--shm-size` must be at least that large for parallel builds.

## Parallel builds, and why they silently didn’t happen

`max_parallel_maintenance_workers` defaults to 2, and the README suggests raising it (`SET max_parallel_maintenance_workers = 7`). On the 384-dim table, I sampled `pg_stat_activity` during each build to see what actually launched:

```plaintext
384 dims, 1GB            build time   workers seen
max_parallel_maint = 2      1:51          2
max_parallel_maint = 0      3:34          0
```

Close to 2x on 2 vCPUs. Then I ran the same check on the 768-dim table, and Postgres launched zero workers.

The reason is TOAST. A `vector(768)` value is about 3 KB, which is over Postgres's TOAST threshold, so it's stored out of line. The table itself only holds small pointers. Look at the sizes:

```sql
SELECT relname,
       pg_size_pretty(pg_relation_size(oid)) AS heap,
       pg_size_pretty(pg_table_size(oid))    AS with_toast
FROM pg_class WHERE relname LIKE 'items%' AND relkind = 'r';
```

```plaintext
relname   | heap    | with_toast
 items1536 | 5888 kB | 796 MB
 items384  | 156 MB  | 156 MB
 items768  | 5888 kB | 401 MB
```

Postgres decides the number of build workers from the heap size only, and a heap under `min_parallel_table_scan_size` (8MB) gets none. It's a [known limitation raised on pgsql-hackers](https://www.postgresql.org/message-id/ad8a178f-bbe7-d89d-b407-2f0fede93144@postgresql.org) in 2023, and the same logic is still in the PostgreSQL 18 source. At 60 bytes of heap per row, you need about 140,000 rows before you get even one worker, whatever `max_parallel_maintenance_workers` says. The worker count then grows slowly with heap size, and the 1M-row test in that thread still only got 2.

This hits any vector over roughly 500 dimensions, because that’s where a row crosses the TOAST threshold of about 2 KB. Common sizes like 768, 1024 and 1536 are all above it.

The fix is the `parallel_workers` storage parameter, which [skips the cost model](https://www.postgresql.org/docs/current/sql-createindex.html) for index builds:

```sql
SET maintenance_work_mem = '1GB';
SET max_parallel_maintenance_workers = 2;
ALTER TABLE items768 SET (parallel_workers = 2);
CREATE INDEX ON items768 USING hnsw (embedding vector_cosine_ops);
ALTER TABLE items768 RESET (parallel_workers);
```

```plaintext
768 dims, 1GB                         build time   workers seen
default                                  5:20          0
ALTER TABLE ... parallel_workers = 2     2:29          2
#
1536 dims, 1GB
default                                  7:37          0
ALTER TABLE ... parallel_workers = 2     3:51          2
```

Same index, same settings, half the time. Nothing in the build output tells you workers were skipped. You only see it by watching `pg_stat_activity` for `backend_type = 'parallel worker'` while the build runs.

Reset it afterwards, because it also affects parallel query plans on that table. If your server has more cores, raise both numbers together.

## pgvector HNSW index size vs table size

That TOAST split also explains a common scare: `pg_relation_size('items')` says 6MB, the index says 781MB. Use `pg_table_size` (includes TOAST) for the table and `pg_relation_size` for the index. What I measured, all with defaults:

```plaintext
dims   type      table (with TOAST)   HNSW index
384    vector         156 MB            195 MB
768    vector         401 MB            391 MB
1536   vector         796 MB            781 MB
```

Rule of thumb: an HNSW index is about the same size as the vectors themselves. The graph adds less than you’d think. Raising `m` to 32 didn't change the 1536-dim index at all (781 MB), because each 6 KB element already gets its own 8 KB page. At 384 dims it grew 4%.

### halfvec halves it

You don’t have to change your column to get a smaller index. Index a cast to `halfvec` (16-bit floats) instead:

```sql
CREATE INDEX ON items1536 USING hnsw ((embedding::halfvec(1536)) halfvec_cosine_ops);
```

The 1536-dim index dropped from 781 MB to 391 MB, and the 384-dim one from 195 MB to 112 MB. Build time barely moved on the second VM (7:37 to 6:52 at 1536 dims, 1:51 to 1:53 at 384). (The first VM was much faster with halfvec, so speed depends on your CPU. Size doesn’t.) It also raises the HNSW limit from 2,000 to 4,000 dimensions, so it’s the way to index embeddings that are too wide for a `vector` index.

The catch: the query must use the same expression, or the planner ignores the index.

```sql
-- Seq Scan
SELECT id FROM items1536 ORDER BY embedding <=> $1 LIMIT 10;
-- Index Scan
SELECT id FROM items1536 ORDER BY embedding::halfvec(1536) <=> $1::halfvec(1536) LIMIT 10;
```

I confirmed both plans with `EXPLAIN` on the 384-dim table. Half precision can shift distances slightly, so check recall on your own data before switching.

## Build after the bulk load, and CONCURRENTLY on a live table

The README says it’s faster to create the index after loading your initial data. I measured it with the 100k 384-dim rows:

```plaintext
order (384 dims, 100k rows, 1GB)          time     index size
CREATE INDEX on empty table, then INSERT  11:44      195 MB
INSERT, then CREATE INDEX                  1:56      195 MB
                                       (1.1 s insert + 1:55 build)
```

Six times slower, for an identical-size index. Inserting into an existing graph means a search per row, one row at a time, while the bulk build works on an in-memory graph and can use parallel workers. If you’re loading a backfill, drop the index (or create the table without it), load, then build.

Once the table is live, a plain `CREATE INDEX` blocks writes until it's done. Reads keep working, inserts wait. I started a build, waited 10 seconds, then tried one `INSERT` with `lock_timeout = '3s'`:

```plaintext
insert: ERROR:  canceling statement due to lock timeout
insert: Time: 3001.030 ms (00:03.001)
build: Time: 122408.577 ms (02:02.409)
```

Without the timeout, it would have waited the full two minutes, and so would your API.

With `CONCURRENTLY`, the same insert finished in 10 ms, and the build took 2:05:

```sql
SET maintenance_work_mem = '1GB';
CREATE INDEX CONCURRENTLY items_embedding_hnsw
  ON items USING hnsw (embedding vector_cosine_ops);
```

It can’t run inside a transaction block, so most migration tools need a “no transaction” flag for it. And if it fails, Postgres leaves an `INVALID` index behind that still slows down writes. Drop it and try again.

## IVFFlat, briefly

pgvector’s other index type, IVFFlat, builds much faster. On the 1536-dim table with `lists = 100` it took 8 seconds versus 5:17 for HNSW, at the same 782 MB.

The [README](https://github.com/pgvector/pgvector#ivfflat) lists the cost: a worse speed-recall trade-off at query time, and it must be built after the table has data, because its lists come from existing rows. Fine for a mostly static dataset you rebuild often. For a table that keeps getting inserts, I’d use HNSW.

## What can go wrong

The operator mismatch is silent. Run `EXPLAIN` on the exact query your app sends, including the ORM's version of it. If you see `Seq Scan` and `Sort`, the index isn't used.

Memory is per build, but builds stack up. If a migration creates three indexes with `maintenance_work_mem = '8GB'` on a 16 GB server, plus autovacuum workers using the same setting, you can push the box into the OOM killer.

Filtered queries are a separate problem. An HNSW index plus a `WHERE tenant_id = $1` can return fewer rows than your `LIMIT`. I covered that in [my post on pgvector filtering by metadata](/blog/pgvector-filter-by-metadata-returning-too-few-rows-fix-it/).

Extensions built with `-march=native` don't travel. pgvector compiles that way by default on x86. When my build moved to the second VM, the server crashed with `signal 4: Illegal instruction`, but only on a `halfvec` build, while `vector` builds worked. If you build pgvector yourself for more than one machine, use `make OPTFLAGS=""` as the [README's troubleshooting section](https://github.com/pgvector/pgvector#troubleshooting) says.

Finally, every insert updates the graph. Bulk inserts into a table with an HNSW index are slower than without, which is the cost you pay for not rebuilding.

## What I’d do

For a new table: load the data, then build with defaults, `SET maintenance_work_mem` to the estimate above (plus some headroom), and, if your vectors are over about 500 dimensions, `ALTER TABLE ... SET (parallel_workers = N)` before the build and reset it after. Use `CONCURRENTLY` on anything that takes writes.

Then check three things: `EXPLAIN` shows `Index Scan using` your index, there's no NOTICE in the build output, and recall on 20 real queries is good enough. If not, raise `hnsw.ef_search` first, consider `halfvec` if size is the problem, and only then rebuild with a larger `m`.

How long does your biggest HNSW build take right now, and did you know whether it was running in parallel?
