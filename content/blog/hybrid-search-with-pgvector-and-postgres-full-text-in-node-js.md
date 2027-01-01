---
title: "Hybrid Search with pgvector and Postgres Full-Text in Node.js"
date: 2026-10-09
category: "PostgreSQL"
medium: https://medium.com/@khawaja.muhammad.mushood/hybrid-search-with-pgvector-and-postgres-full-text-in-node-js-29033cbd0d73
---

### Hybrid search with pgvector and Postgres full-text search, combined with reciprocal rank fusion in one SQL query. Plus the tsquery mistake in popular guides that quietly turns your hybrid search back into vector-only search.

In my post on evaluating RAG pipelines, a simple keyword retriever missed 4 of 16 test questions. Users asked “do I get money back?” and the docs said “refunds”. Vector search fixes that kind of miss. Then it trips over something keyword search handles easily, like a user pasting `rk_test_` or an error code.

Hybrid search runs both and merges the results. And hybrid search with pgvector doesn’t need a second database: pgvector handles the vectors, built-in full-text search handles the keywords, and one SQL query fuses them.

By the end of this post you’ll have the schema, the fusion query, a Node.js function, and numbers from running keyword, vector, and hybrid search against the same golden set. You’ll also see a one-function mistake, used in two of the guides that rank for this topic, that makes the keyword half of a hybrid query return nothing.

## The test setup

Everything below uses the same corpus and golden set as the RAG evaluation post: 18 documentation sections from a small fictional API, and 16 questions written the way users write them, each labeled with the text a correct result must contain. There’s also a second set of 6 queries that are just pasted identifiers, like `insufficient_scope` or `X-Relay-Signature header missing`.

It runs on PostgreSQL 18.3 with pgvector 0.8.1 through PGlite. One caveat up front: embedding-model downloads weren’t possible in the test environment, so the vectors come from averaged 100-dimension word embeddings. That’s a much weaker model than `text-embedding-3-small` or similar, so treat the vector-only numbers as a floor. The keyword numbers and the fusion behavior don't depend on it.

## Why one retriever isn’t enough

The two approaches fail in opposite places.

Vector search matches meaning. “How long can an SMS be before it gets split?” lands near a chunk about message segments even when the words differ. But identifiers carry almost no meaning in vector space. With the test embedder, `rk_test_` and `idempotency_conflict` weren't even in its vocabulary. Real models break unknown strings into sub-word pieces instead of dropping them, but a rare identifier can still end up with a vector that doesn't sit near the chunk that defines it.

Keyword search matches tokens. A pasted error code finds the one chunk containing it. But it only finds what shares words with the query, so paraphrased questions can miss entirely.

Users do both. Sometimes in the same search box, within the same minute.

## The schema

One table, one generated column for full-text search, one vector column, and an index for each:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE chunks (
  id        text PRIMARY KEY,
  content   text NOT NULL,
  tsv       tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
  embedding vector(1536) NOT NULL
);
CREATE INDEX ON chunks USING gin (tsv);
CREATE INDEX ON chunks USING hnsw (embedding vector_cosine_ops);
```

The generated column means the `tsvector` can never drift from `content`. Update the text and Postgres recomputes it. The `'english'` configuration handles stemming (so "refunds" and "refund" match) and drops stop words. Use `1536` for `text-embedding-3-small`, or whatever your model outputs.

## The tsquery trap

Postgres gives you several ways to turn user text into a full-text query. The two that most guides reach for are `websearch_to_tsquery` and `plainto_tsquery`. Both combine words with AND: a chunk only matches if it contains every non-stop word in the query.

That’s perfect for a search box where users type two or three keywords. It’s terrible for natural-language questions. “How do I pass my API key when calling the API?” needs a chunk containing “pass”, “key”, “call”, and “api”, all together.

On the 16 test questions, `websearch_to_tsquery` returned zero rows for 15 of them.

The fix is to keep Postgres’s parsing and stemming, but join the terms with OR:

```sql
SELECT id, content
FROM chunks,
     (SELECT replace(plainto_tsquery('english', $1)::text, '&', '|')::tsquery AS q) t
WHERE tsv @@ t.q
ORDER BY ts_rank_cd(tsv, t.q) DESC
LIMIT 5;
```

`plainto_tsquery` turns the question into stemmed terms joined by `&`, and swapping `&` for `|` makes it match any of them. You don't get a flood of junk, because `ts_rank_cd` scores chunks higher when they contain more of the terms, closer together. With OR, the same 16 questions went from 1 hit to 15.

The subquery wrapper is there because Postgres doesn’t accept a cast like `...::tsquery` directly as a `FROM` item. Writing it inline is a syntax error.

## Fusing the results with reciprocal rank fusion

Now merge the two lists. The tempting approach is adding the scores, cosine similarity plus `ts_rank_cd`. Don't. They're on different scales that don't relate to each other, so one side quietly dominates depending on the query.

Reciprocal rank fusion (RRF) ignores scores and uses positions. Each result gets `1 / (60 + rank)` from each list it appears in, and those get added up. A chunk ranked first in both lists beats one ranked first in only one. The 60 comes from the original RRF paper by Cormack, Clarke, and Büttcher, and it's the standard default. It keeps the top few positions from dominating.

```sql
WITH semantic AS (
  SELECT id, row_number() OVER (ORDER BY embedding <=> $1) AS rank
  FROM chunks
  ORDER BY embedding <=> $1
  LIMIT 20
),
keyword AS (
  SELECT id, row_number() OVER (ORDER BY ts_rank_cd(tsv, t.q) DESC) AS rank
  FROM chunks,
       (SELECT replace(plainto_tsquery('english', $2)::text, '&', '|')::tsquery AS q) t
  WHERE tsv @@ t.q
  ORDER BY ts_rank_cd(tsv, t.q) DESC
  LIMIT 20
)
SELECT c.id, c.content,
       coalesce(1.0 / (60 + s.rank), 0) + coalesce(1.0 / (60 + k.rank), 0) AS score
FROM semantic s
FULL OUTER JOIN keyword k ON s.id = k.id
JOIN chunks c ON c.id = coalesce(s.id, k.id)
ORDER BY score DESC
LIMIT $3;
```

Each side fetches 20 candidates, more than the final limit, so a chunk ranked 8th by one retriever and 3rd by the other still gets a fair shot. The `FULL OUTER JOIN` keeps chunks that only one side found, and `coalesce(..., 0)` gives them zero from the side that missed. `$1` is the query embedding and `$2` is the raw query text.

## Hybrid search with pgvector vs. each retriever alone

Same 16 natural-language questions, top 5 results:

```plaintext
hit@5   recall@5   MRR
keyword, websearch_to_tsquery       0.063   0.063      0.063   (15 queries returned nothing)
keyword, OR of terms                0.938   0.938      0.786
vector only                         0.875   0.875      0.669
hybrid (RRF), OR keyword            1.000   1.000      0.867
hybrid (RRF), websearch_to_tsquery  0.875   0.875      0.669
```

Hybrid search found the right chunk for every question and ranked it highest on average (MRR 0.867, where 1.0 means always first). Each single retriever missed something the other caught: vector search missed the `rk_test_` key-prefix question, and keyword search missed the webhook retry question. (Postgres full-text search beat the simple keyword library from the evaluation post, mostly thanks to stemming, but it still missed one.) The numbers were identical across three runs.

Now look at the last row. Hybrid search built on `websearch_to_tsquery` scored exactly the same as vector-only, to the third decimal. The keyword side returned nothing for almost every question, so RRF just passed the vector results through. Nothing errored. The query looked like hybrid search, ran like hybrid search, and behaved like vector search. If you've built hybrid search from one of those guides, it's worth checking.

## What about pasted identifiers?

On the 6 identifier queries, keyword search alone was the best ranker:

```plaintext
hit@5   MRR
keyword, OR of terms      1.000   0.917
hybrid (RRF)              1.000   0.681
```

Hybrid still found every answer in the top 5, but ranked them lower, because the vector side added noise for queries it couldn’t represent. (Vector-only results for this set aren’t worth quoting. With the stand-in embedder, most of these tokens had no vector at all.)

The usual fix is to weight the vector side down. At a weight of 0.5, it didn’t change the identifier ranking at all, and it made the natural-language set worse, dropping MRR from 0.867 to 0.781. A global weight is a blunt tool.

If identifiers are a big share of your traffic, I’d route them instead: a query with no spaces, or one containing `_` or `/`, goes to keyword search first. Either way, measure with your own golden set before adding knobs. The plain RRF query above is the better default.

## The Node.js version

```typescript
import pg from "pg";
import pgvector from "pgvector/pg";
import OpenAI from "openai";
const openai = new OpenAI();
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
pool.on("connect", async (client) => {
  await pgvector.registerTypes(client);
});
export type SearchHit = { id: string; content: string; score: number };
const HYBRID_SQL = `
  WITH semantic AS (
    SELECT id, row_number() OVER (ORDER BY embedding <=> $1) AS rank
    FROM chunks
    ORDER BY embedding <=> $1
    LIMIT 20
  ),
  keyword AS (
    SELECT id, row_number() OVER (ORDER BY ts_rank_cd(tsv, t.q) DESC) AS rank
    FROM chunks,
         (SELECT replace(plainto_tsquery('english', $2)::text, '&', '|')::tsquery AS q) t
    WHERE tsv @@ t.q
    ORDER BY ts_rank_cd(tsv, t.q) DESC
    LIMIT 20
  )
  SELECT c.id, c.content,
         coalesce(1.0 / (60 + s.rank), 0) + coalesce(1.0 / (60 + k.rank), 0) AS score
  FROM semantic s
  FULL OUTER JOIN keyword k ON s.id = k.id
  JOIN chunks c ON c.id = coalesce(s.id, k.id)
  ORDER BY score DESC
  LIMIT $3`;
export async function hybridSearch(query: string, limit = 5): Promise<SearchHit[]> {
  const res = await openai.embeddings.create({ model: "text-embedding-3-small", input: query });
  const embedding = pgvector.toSql(res.data[0].embedding);
  const { rows } = await pool.query<SearchHit>(HYBRID_SQL, [embedding, query, limit]);
  return rows;
}
```

One round trip for the embedding, one for the query. The SQL string above is the exact one that produced the results earlier.

A query made only of stop words, like “the a of”, gives an empty `tsquery`. Postgres logs a notice that the query doesn't contain lexemes, the keyword side returns nothing, and you get vector results only. It doesn't error, which is the behavior you want, but don't be surprised by the notice in your logs.

## What can go wrong

Language matters. The `'english'` configuration stems English words and drops English stop words. For other languages, use the matching configuration, or `'simple'` for no stemming. Mixed-language content needs a per-row language column.

Filters bring back the pgvector problem from my earlier post. Add `WHERE tenant_id = $4` to the semantic CTE and the HNSW side can return far fewer than 20 candidates. Apply the same fixes there: iterative scans, or exact search for small tenants. The keyword side uses the GIN index and filters fine.

And both sides have to index the same text. If the embedding was computed from a chunk with its heading and the `tsvector` from the body only, they'll disagree in ways that are hard to debug. Embed and index exactly what you store in `content`.

## What I’d do

If you already have hybrid search, check which tsquery function it uses. If it’s `websearch_to_tsquery` or `plainto_tsquery` on natural-language questions, run your eval with and without the OR version. There's a fair chance your keyword side has been returning nothing.

If you’re starting fresh, use the schema and query above, and wire the golden set from the evaluation post into CI before you tune anything. Hybrid search has a lot of knobs, and without numbers every change is a guess.

Do your users mostly ask questions, or paste things into the search box? It changes which half of hybrid search is doing the work.
