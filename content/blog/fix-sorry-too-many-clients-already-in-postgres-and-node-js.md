---
title: "Fix “sorry, too many clients already” in Postgres and Node.js"
date: 2026-11-08
category: "PostgreSQL"
medium: https://medium.com/@khawaja.muhammad.mushood/fix-sorry-too-many-clients-already-in-postgres-and-node-js-7f1988654b51
---

### Why Postgres says “sorry, too many clients already” (SQLSTATE 53300) when your Node.js app uses pg Pool and PM2, how to find the leak with one query, and how to size pools so it stops happening.

You scale your Node.js API from one PM2 instance to four, deploy, and the logs fill with `sorry, too many clients already`. Or it shows up in development after a dozen file saves. Or only at 2 AM, when the billing cron runs next to the API.

The usual answer is “raise `max_connections`". That hides the real cause for a while: something opens more connections than you think, and more processes multiply it.

This post covers the real math, the four bugs behind most cases, a diagnosis query, and fixes in the order I’d apply them. Everything was reproduced on PostgreSQL 16.15 with `max_connections = 20` (small on purpose), node-postgres 8.23.1 on Node 22, and PgBouncer 1.22.0. PM2 cluster mode was simulated with `child_process.fork`, one pool per process, same as PM2.

## The exact error, and the one that comes before it

There are actually two messages, both with SQLSTATE `53300` (`too_many_connections` in the [Postgres error code table](https://www.postgresql.org/docs/current/errcodes-appendix.html)). I opened connections one by one until Postgres refused, first as a normal app role, then as the superuser:

```plaintext
app: connection #18 failed -> code=53300 message="remaining connection slots are reserved for roles with the SUPERUSER attribute"
app role holds 17 connections
postgres: connection #4 failed -> code=53300 message="sorry, too many clients already"
total held: 20
```

With `max_connections = 20`, a non-superuser gets 17 slots. The last 3 are kept by `superuser_reserved_connections` (default 3) so an admin can still log in. If your app connects as a normal role, which it should, you'll see the "reserved for roles with the SUPERUSER attribute" message first. Before version 16 it read "remaining connection slots are reserved for non-replication superuser connections".

PostgreSQL 16 also added `reserved_connections` (default 0). With it set to 2, the app role got a third wording: `remaining connection slots are reserved for roles with privileges of the "pg_use_reserved_connections" role`. Same code, same cause.

In node-postgres all of them arrive as an error with `err.code === '53300'`, so match on the code, not the text.

## The connection math nobody does

The number that matters isn’t `max_connections`. It's this:

```plaintext
available = max_connections - superuser_reserved_connections - reserved_connections
needed    = pool max x instances per server x servers
          + migrations + cron jobs + workers + admin tools + monitoring
```

The defaults: `max_connections` is typically 100 ([Postgres docs](https://www.postgresql.org/docs/current/runtime-config-connection.html)) and node-postgres `Pool` has `max: 10` ([pg Pool docs](https://node-postgres.com/apis/pool)). So the default app role gets 97 slots.

Now run `pm2 start app.js -i max` on an 8 core server. That's 8 processes with a pool of 10 each, up to 80 connections. Add a second server and you need 160. Nothing in your code is broken, and you're over the limit as soon as traffic fills the pools.

Here’s that exact effect with `max_connections = 20` (17 usable). Each simulated PM2 instance runs 30 concurrent `pg_sleep(0.5)` queries through one pool:

```plaintext
instances  pool_max  queries    ok  errors (53300)  time
        1        10       30    30               0  1607ms
        2        10       60    37              23  1615ms
        4        10      120    37              83  1693ms
        4         4      120   120               0  4237ms
```

Two instances want 20 connections, there are 17, and 23 queries fail. Cut the pool to 4 per instance (16 total) and every query succeeds. It’s slower because queries wait for a free client inside the pool, which is exactly what a pool is for. Waiting in Node beats an error from Postgres.

Also budget for deploys. A zero-downtime `pm2 reload` means old and new workers overlap for a moment, and both hold connections.

## Four bugs that eat connections

The math explains the steady state. These four explain most of the “it worked yesterday” cases.

### 1\. A new Pool per request

```javascript
async function handleRequest(i) {
  const pool = new Pool(config); // new pool, new connection, every request
  const { rows } = await pool.query('SELECT $1::int AS n', [i]);
  return rows[0].n; // pool is never ended, its idle client stays open
}
```

In a loop, this failed on request 18:

```plaintext
request 18 failed: 53300 remaining connection slots are reserved for roles with the SUPERUSER attribute
17 requests succeeded
```

Each pool keeps its idle client for `idleTimeoutMillis` (10 seconds by default), so at a couple of requests per second you run out. Create the pool once at module level and import it everywhere.

### 2\. A client that isn’t released on the error path

This one is sneakier, because it usually does not produce the 53300 error. One shared pool, but `release()` is skipped when the query throws:

```javascript
async function handleRequest(id) {
  const client = await pool.connect();
  const { rows } = await client.query('SELECT 1 / $1::int AS x', [id]); // id = 0 throws
  client.release(); // skipped when the query throws
  return rows[0];
}
```

With every second request failing:

```plaintext
request 20: division by zero (0 ms) total=10 idle=0 waiting=0
request 21: still waiting after 3s (2999 ms) total=10 idle=0 waiting=1
request 22: still waiting after 3s (3004 ms) total=10 idle=0 waiting=2
```

After 10 leaked clients the pool is full and every new request hangs forever, because `connectionTimeoutMillis` defaults to 0 (no timeout). With `connectionTimeoutMillis: 2000` you get `timeout exceeded when trying to connect` instead. Either way, 10 connections stay open on the server, and other processes hit the limit sooner. With `release()` in `finally`, the same loop ran 1,000 requests (500 failing) on a single connection.

If you only run single queries, use `pool.query()`. It checks out and releases for you.

### 3\. Leaked transactions: `idle in transaction`

A `BEGIN` that never gets a `COMMIT` or `ROLLBACK` keeps the connection busy, holds locks, and blocks vacuum. It happens when code returns early between `BEGIN` and `COMMIT`, or awaits an HTTP call that never resolves inside a transaction.

### 4\. Hot reload creating a pool on every save

Next.js dev mode and similar tools re-evaluate changed modules. If `db.js` creates a pool at the top level, every reload adds a pool and the old one never closes. I simulated five reloads by clearing `require.cache` and requiring the module again (`max: 5`):

```plaintext
db-naive.js: after 5 reloads, open connections = 15
db-global.js: after 5 reloads, open connections = 3
```

The fix is to cache the pool on `globalThis` outside production:

```javascript
const { Pool } = require('pg');
const globalForPg = globalThis;
const pool = globalForPg.__pgPool ?? new Pool({ /* connection settings trimmed */ max: 5, application_name: 'next-dev' });
if (process.env.NODE_ENV !== 'production') globalForPg.__pgPool = pool;
module.exports = { pool };
```

Serverless has the same problem at scale: every concurrent instance has its own pool. That’s where a pooler stops being optional.

## Diagnose with pg\_stat\_activity

When the limit is hit, log in as the superuser (that’s what the reserved slots are for) and group connections by who opened them:

```sql
SELECT application_name, usename, state, count(*) AS conns,
       max(now() - state_change)::interval(0) AS longest_in_state
FROM pg_stat_activity
WHERE backend_type = 'client backend'
GROUP BY 1, 2, 3
ORDER BY conns DESC;
```

This only helps if every pool sets `application_name`. Here it is during a test with three API workers and a "cron" that forgot to commit:

```plaintext
application_name | usename  |        state        | conns | longest_in_state
------------------+----------+---------------------+-------+------------------
 api-worker-1     | app      | active              |     4 | 00:00:00
 api-worker-2     | app      | active              |     4 | 00:00:00
 api-worker-3     | app      | active              |     4 | 00:00:00
 billing-cron     | app      | idle in transaction |     1 | 00:00:03
 psql             | postgres | active              |     1 | 00:00:00
```

What to look for:

-   **Many** `idle` **rows from one app**: oversized pools, or pools never closed (bugs 1 and 4).
-   `idle in transaction` **with a growing** `longest_in_state`: a leaked transaction or unreleased client (bugs 2 and 3).
-   **An empty** `application_name`: something you didn't configure. Check `client_addr`.

## Fixes, in the order I’d apply them

### Step 1: one pool per process, configured on purpose

```javascript
// db.js: one pool per process, sized from a budget
const { Pool } = require('pg');
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: Number(process.env.PG_POOL_MAX || 5),
  idleTimeoutMillis: 10_000, // close idle clients after 10s (the default, made explicit)
  connectionTimeoutMillis: 5_000, // fail fast instead of waiting forever for a client
  application_name: `api-${process.env.NODE_APP_INSTANCE ?? process.pid}`,
  statement_timeout: 30_000, // sent as a startup parameter, enforced by Postgres
  idle_in_transaction_session_timeout: 60_000,
});
pool.on('error', (err) => {
  // an idle client died (server restart, network); the pool already removed it
  console.error('pg pool error', err.code, err.message);
});
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
module.exports = { pool, withTransaction };
```

`NODE_APP_INSTANCE` is set by PM2 in cluster mode, so each worker shows up as `api-0`, `api-1` and so on. 50 transactions through `withTransaction`, half of them failing, left exactly one open connection.

### Step 2: size `max` from the budget

Pick the pool size by dividing, not by guessing. With the default 100 connections, 2 servers running 4 PM2 instances each, and 15 slots kept for migrations, cron, and your own `psql`:

```plaintext
(100 - 3 reserved - 15 other) / (2 servers x 4 instances) = 10.25  ->  PG_POOL_MAX=10
```

Most APIs need fewer than 10 per process. A connection is only busy while a query runs: at 5 ms per query, one connection handles about 200 queries per second. Start at 5 and raise it only if `pool.waitingCount` stays above zero.

### Step 3: let Postgres kill leaked transactions

The timeouts in the config above are a safety net for bug 3. I set `idle_in_transaction_session_timeout` to 5 seconds and ran the forgotten-`BEGIN` script again:

```plaintext
BEGIN sent, now forgetting about it
client error event: 25P03 terminating connection due to idle-in-transaction timeout
client error event: undefined Connection terminated unexpectedly
later query failed: Client has encountered a connection error and is not queryable
```

The slot is free again, and the leaking code gets an error instead of hanging. Listen for that `error` event, or an unhandled one can crash the process.

### Step 4: PgBouncer in transaction mode

When the math doesn’t work (many servers, serverless, many apps on one database), put [PgBouncer](https://www.pgbouncer.org/config.html) in front. In transaction mode, a server connection is only assigned to a client for the duration of one transaction. I ran 4 instances with `max: 25` each, so 100 client connections, through PgBouncer with `default_pool_size = 10`:

```plaintext
instances=4 pool_max=25 queries=120 ok=120 errors={} time=8159ms
```

Postgres saw 10 connections, and `SHOW POOLS` showed 82 clients active and 18 waiting. Note the time: 8.2 seconds against 4.2 for the direct test with 16 connections. PgBouncer doesn't make the database faster. It queues clients instead of letting Postgres reject them.

Transaction mode has caveats, and I hit all of them:

**Prepared statements.** node-postgres prepares a statement when you pass a `name`. With `max_prepared_statements = 0`, 200 named queries from 20 clients gave 100 failures: `prepared statement "get-user" already exists`. With `max_prepared_statements = 200`, all 200 passed. Support arrived in PgBouncer 1.21, and the default became 200 in 1.24 ([changelog](https://www.pgbouncer.org/changelog.html)). Ubuntu 24.04 ships 1.22, where it's still 0, so set it explicitly.

**Session** `SET` **leaks.** One client ran `SET statement_timeout = '1ms'` outside a transaction. Other clients then randomly got that server connection: 1 of 20 queries saw `1ms`. Use `SET LOCAL` inside a transaction instead. Advisory locks taken with `pg_advisory_lock` and `LISTEN` are session features too, and they don't work reliably in transaction mode.

**Startup parameters.** The pool config above fails through PgBouncer with `unsupported startup parameter: statement_timeout`. Adding the names to `track_extra_parameters` stopped the error, but the timeouts silently came out as `0`. What worked was setting them on the role, which applies whether or not a pooler sits in between:

```sql
ALTER ROLE app SET statement_timeout = '30s';
ALTER ROLE app SET idle_in_transaction_session_timeout = '60s';
```

### Step 5 (last): raise `max_connections`

Each Postgres connection is a separate OS process with its own memory, and `work_mem` applies per operation in each one. Postgres also sizes some shared memory from `max_connections`. Going from 100 to 200 is usually fine with a few GB of RAM. Going to 2,000 to cover leaks is not. It needs a restart. In Docker, pass it as a command: `command: postgres -c max_connections=200` in your compose file.

## What can go wrong

-   **Pool too small.** Requests wait in Node and, with `connectionTimeoutMillis` set, fail with `timeout exceeded when trying to connect`. Watch `pool.waitingCount` before blaming the database.
-   `idle_in_transaction_session_timeout` **too short.** A legitimate transaction that awaits something slow gets killed. Keep it well above your longest gap between statements.
-   **Forgetting the other clients.** Migrations on deploy, a BI tool, a queue worker with its own default pool of 10. They all share the limit. I covered the deploy side in [my post on deploying Node.js with Nginx and PM2](/blog/how-to-deploy-a-node-js-backend-the-correct-way-with-nginx-pm2-on-any-vps/).
-   **PgBouncer as a band-aid.** A leaked transaction now holds a PgBouncer server connection, and other clients queue behind it.
-   **Per-role limits.** `ALTER ROLE ... CONNECTION LIMIT` gives `too many connections for role "name"`, but the same diagnosis applies.

## What I’d do

Set `application_name` on every pool today and run the `pg_stat_activity` query under normal load. Five minutes tells you whether you have a math problem or a leak.

Then set `PG_POOL_MAX` from the division, wrap every `pool.connect()` in `try`/`finally`, and set `idle_in_transaction_session_timeout` on the app role. Add PgBouncer in transaction mode when the division gives a pool size below 3 or so, or when you go serverless. Raise `max_connections` last, and modestly.

How many connections does your app actually hold right now, and did you know before you checked?
