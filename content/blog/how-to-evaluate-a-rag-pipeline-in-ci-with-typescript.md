---
title: "How to Evaluate a RAG Pipeline in CI with TypeScript"
date: 2026-10-09
category: "AI"
medium: https://medium.com/@khawaja.muhammad.mushood/how-to-evaluate-a-rag-pipeline-in-ci-with-typescript-e0ea7afac0a9
---

### How to evaluate a RAG pipeline without Python or a hosted eval platform: a small golden set, retrieval metrics that run on every PR, an LLM-judged answer check that runs nightly, and a baseline that fails the build when quality drops.

Someone changes the chunk size from “split on headings” to “fixed 120 characters” because it’s simpler. The PR is twelve lines. Tests pass, because no test knows what a good answer looks like. Two weeks later support tickets mention the bot can’t find the webhook docs anymore.

That’s the gap: RAG quality changes with every tweak to chunking, prompts, models, or retrieval, and most teams only find out from users. This post shows how to evaluate a RAG pipeline in CI with plain TypeScript, so that the PR above fails with a table showing exactly what got worse.

By the end you’ll have a golden set format that survives re-chunking, three retrieval metrics you can compute without any API calls, a baseline comparison that fails the build, an LLM-judged answer stage, and a GitHub Actions workflow that runs the cheap part on every PR and the expensive part nightly.

## How to evaluate a RAG pipeline in two stages

A RAG pipeline can fail in two places. Retrieval can miss the chunk that holds the answer. Or retrieval works and the model still answers badly, ignores the context, or makes something up.

So I’d evaluate them separately:

1.  Retrieval eval: did the right text end up in the top k chunks? This is deterministic, takes seconds, and costs nothing beyond embedding the queries. Run it on every PR.
2.  Answer eval: given what was retrieved, is the answer correct, grounded, and willing to say “I don’t know”? This needs an LLM to generate and another to judge. Run it nightly, or on PRs that ask for it.

Most retrieval problems show up in stage one, and it’s the stage teams usually skip because the frameworks put answer metrics front and center.

## The demo setup

To keep everything runnable without API keys, the example uses a small fictional API’s docs: 6 markdown files, 18 sections covering auth, rate limits, webhooks, billing, errors, and messaging. The retriever is MiniSearch, a pure JavaScript keyword search library.

Your retriever will be pgvector or a vector database, not keyword search. That doesn’t matter for the eval code. It only needs one function:

```typescript
type Chunk = { id: string; source: string; text: string };
type Retriever = (query: string, k: number) => Chunk[] | Promise<Chunk[]>;
```

Swap in your real retrieval call and nothing else changes.

## A golden set that survives re-chunking

The golden set is a JSON file of questions real users would ask, plus what a correct retrieval must contain:

```json
[
  {
    "id": "rate-429",
    "question": "I'm getting 429 errors, how long should I wait before retrying?",
    "evidence": ["Retry-After header"]
  },
  {
    "id": "token-expiry",
    "question": "When do OAuth access tokens and refresh tokens expire?",
    "evidence": ["expire after 1 hour", "refresh tokens after 30 days"]
  }
]
```

The demo has 16 of these, with 20 evidence strings. Two choices here matter more than the size.

Label with evidence text, not chunk IDs. Most examples store “the answer is in chunk 42”. The moment someone changes the chunker, every ID changes and the eval breaks for reasons unrelated to quality. An evidence string is a short phrase that must appear in some retrieved chunk, whatever the chunks look like. That’s what lets this eval catch a chunking regression instead of crashing on one.

Write questions the way users write them. “If I cancel mid-month do I get money back?” is a better test than “What is the refund policy?”, because users don’t use your docs’ vocabulary. The demo’s questions were deliberately paraphrased away from the docs’ wording.

One small guard keeps the golden set honest: a script that fails if any evidence string no longer exists in the docs. Otherwise someone edits a page, an evidence phrase disappears, and that question silently scores zero forever.

```typescript
import { readFileSync, readdirSync } from "node:fs";
const corpus = readdirSync("docs")
  .map((f) => readFileSync(`docs/${f}`, "utf8"))
  .join("\n").toLowerCase().replace(/\s+/g, " ");
const golden: { id: string; evidence: string[] }[] =
  JSON.parse(readFileSync("eval/golden.json", "utf8"));
const stale = golden.flatMap((g) =>
  g.evidence.filter((e) => !corpus.includes(e.toLowerCase())).map((e) => `${g.id}: "${e}"`));
if (stale.length) {
  console.error("Evidence not found in docs:\n  " + stale.join("\n  "));
  process.exit(1);
}
```

## Three retrieval metrics worth tracking

For each question, retrieve the top k chunks and check which evidence strings showed up:

-   hit@k: did any evidence appear in the top k? Answers “did we find anything useful”.
-   recall@k: what fraction of the evidence appeared? Matters for questions that need two facts, like the token expiry one above.
-   MRR (mean reciprocal rank): 1 divided by the position of the first chunk with evidence. A hit at rank 1 scores 1.0, rank 2 scores 0.5. It tells you whether the good chunk is near the top, which matters when you only pass the top 3 to the model.

```typescript
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { buildRetriever } from "../src/retriever";
type GoldenItem = { id: string; question: string; evidence: string[] };
const K = Number(process.env.EVAL_K ?? 5);
const golden: GoldenItem[] = JSON.parse(readFileSync("eval/golden.json", "utf8"));
const retrieve = buildRetriever("docs");
const has = (text: string, evidence: string) =>
  text.toLowerCase().replace(/\s+/g, " ").includes(evidence.toLowerCase());
const perItem = golden.map((item) => {
  const chunks = retrieve(item.question, K);
  const found = item.evidence.filter((e) => chunks.some((c) => has(c.text, e)));
  const firstRank = chunks.findIndex((c) => item.evidence.some((e) => has(c.text, e)));
  return {
    hit: found.length > 0 ? 1 : 0,
    recall: found.length / item.evidence.length,
    rr: firstRank === -1 ? 0 : 1 / (firstRank + 1),
  };
});
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const scores = {
  hitRate: mean(perItem.map((p) => p.hit)),
  recall: mean(perItem.map((p) => p.recall)),
  mrr: mean(perItem.map((p) => p.rr)),
};
```

On the demo, with heading-based chunks and k=5:

```plaintext
Retrieval eval: 16 questions, k=5
hit@5 0.750  recall@5 0.750  MRR 0.688
Misses:
  rotate-key: missing two active keys per project
  rate-raise: missing 1,000 requests per second
  refund: missing no refunds for partial months
  idempotency: missing Idempotency-Key header | 24 hours
```

The misses list is the useful part. All four are vocabulary problems: “money back” never matches “refunds”, and “duplicate messages” never matches “Idempotency-Key”. That’s a keyword retriever’s weakness, and it’s exactly the case for hybrid search. Without the eval, you’d be guessing whether you need it.

## Turning scores into a failing build

A score on its own doesn’t fail anything. What you want is “did this PR make it worse?”, which means comparing against a baseline stored in the repo:

```typescript
const TOLERANCE = 0.05; // allowed drop per metric before CI fails
if (process.argv.includes("--update-baseline")) {
  writeFileSync("eval/baseline.json", JSON.stringify(scores, null, 2) + "\n");
  process.exit(0);
}
const baseline: typeof scores = JSON.parse(readFileSync("eval/baseline.json", "utf8"));
const rows = (Object.keys(scores) as (keyof typeof scores)[]).map((m) => {
  const delta = scores[m] - baseline[m];
  return { m, base: baseline[m], now: scores[m], delta, failed: delta < -TOLERANCE };
});
const table = [
  "| metric | baseline | this PR | change |",
  "|---|---|---|---|",
  ...rows.map((r) => `| ${r.m} | ${r.base.toFixed(3)} | ${r.now.toFixed(3)} | ${r.delta.toFixed(3)}${r.failed ? " FAIL" : ""} |`),
].join("\n");
console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Retrieval eval\n\n${table}\n`);
}
if (rows.some((r) => r.failed)) process.exit(1);
```

Writing to `GITHUB_STEP_SUMMARY` puts the table on the workflow run page, so reviewers see the numbers without opening logs.

Now the twelve-line PR from the intro. Switching the demo from heading-based chunks to fixed 120-character windows gives this:

```plaintext
| metric  | baseline | this PR | change      |
|---------|----------|---------|-------------|
| hitRate | 0.750    | 0.625   | -0.125 FAIL |
| recall  | 0.750    | 0.594   | -0.156 FAIL |
| mrr     | 0.688    | 0.583   | -0.104 FAIL |
Retrieval regressed by more than 0.05 on at least one metric.
```

Exit code 1, red build. The misses list grew from 4 questions to 7. One new miss is the signature verification question, because a fixed window cut “raw body before any JSON parsing” in half, so no chunk contains it anymore. The other two still exist intact in some chunk, but the shorter windows dropped the surrounding words that used to make those chunks rank in the top 5.

When a PR improves retrieval, the author runs the baseline update and commits the new `baseline.json`. The diff shows up in review, so raising the bar is a deliberate, visible decision instead of something that drifts.

## The answer stage: deterministic checks first, then a judge

For answers, start with the checks that don’t need judgment. Did the answer cite a chunk that was actually retrieved? For questions the docs can’t answer, did it say “I don’t know” instead of inventing something? The demo keeps a separate file with two of those, like “Can I make voice calls through the Relay API?”, which the docs never mention.

Correctness needs a judge. Reuse the structured outputs approach so the verdict is typed instead of parsed out of prose:

```typescript
const Verdict = z.object({
  verdict: z.enum(["correct", "partially_correct", "incorrect"]),
  reason: z.string(),
});
async function judge(question: string, facts: string[], reply: string) {
  const res = await client.responses.parse({
    model: process.env.JUDGE_MODEL ?? "gpt-5",
    input: [
      {
        role: "system",
        content: "You grade answers from a support bot. Compare the answer to the reference facts only. Ignore style. 'correct' means every reference fact is stated and nothing contradicts them.",
      },
      {
        role: "user",
        content: `Question: ${question}\nReference facts:\n- ${facts.join("\n- ")}\n\nAnswer:\n${reply}`,
      },
    ],
    text: { format: zodTextFormat(Verdict, "verdict") },
  });
  if (!res.output_parsed) throw new Error("Judge returned no verdict");
  return res.output_parsed;
}
```

The evidence strings from the golden set double as the judge’s reference facts, so there’s one dataset to maintain, not two.

Two rules I’d hold to. Give the judge reference facts, never just “is this answer good?”, because an unanchored judge grades fluency, and fluent wrong answers are the dangerous kind. And use a stronger model for judging than for answering, or at least a different one, so the judge isn’t grading its own habits.

The pass condition in the demo is simple: at least 85% of answers judged correct with a valid citation, and zero answers to unanswerable questions. Tune the 85% after you’ve run it a few times and seen how much it moves between runs, since LLM output isn’t deterministic.

## Wiring it into GitHub Actions

```yaml
name: RAG evals
on:
  pull_request:
    types: [opened, synchronize, reopened, labeled]
  schedule:
    - cron: "30 1 * * *" # nightly, 01:30 UTC
  workflow_dispatch:
permissions:
  contents: read
jobs:
  retrieval:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run eval:retrieval
  answers:
    needs: retrieval
    if: github.event_name != 'pull_request' || contains(github.event.pull_request.labels.*.name, 'run-answer-evals')
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run eval:answers
        env:
          OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}
```

Retrieval runs on every PR. The answer stage runs nightly, on demand, or when someone adds the `run-answer-evals` label to a PR that touches prompts or models. `labeled` is in the trigger types on purpose: without it, adding the label doesn't start a new run.

If you use a real embedding model, the retrieval job needs an API key too, for embedding the 16 queries. That costs fractions of a cent per run. Keep in mind that PRs from forks don’t get secrets, so that job will fail on outside contributions unless you cache query embeddings in the repo.

## What can go wrong

A small golden set moves in big steps. With 16 questions, one question flipping changes hit rate by 0.0625, which is more than the 0.05 tolerance. That's fine at first (any lost question is worth a look), but grow the set toward 50 to 100 questions from real user queries, and the gate gets less jumpy.

The golden set goes stale. New features need new questions, and the check script only catches evidence that disappeared, not topics that were never covered. Adding a golden question should be part of shipping any docs change.

And a passing eval only means the pipeline does well on these questions. Log real queries where users rephrase or give up, and feed the worst ones back into the golden set. That loop is what makes the numbers mean something over time.

## What I'd do

Start with stage one this week. Write 20 questions in your users' words, label them with evidence strings, compute hit@5 and MRR against your real retriever, and commit the baseline. It's an afternoon of work, and it'll catch most of the regressions that otherwise reach users.

Add the judged answer stage once retrieval is stable. When a RAG answer is wrong, retrieval is the first place I'd look, and stage one already tells you whether it's the culprit.

What's your current way of knowing whether a RAG change made things better or worse?
