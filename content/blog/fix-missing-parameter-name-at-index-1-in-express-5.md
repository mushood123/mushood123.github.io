---
title: "Fix “Missing parameter name at index 1” in Express 5"
date: 2026-11-08
category: "Node.js"
medium: https://medium.com/@khawaja.muhammad.mushood/fix-missing-parameter-name-at-index-1-in-express-5-2a497d2af6b3
---

### Upgraded to Express 5 and the app dies on startup with “Missing parameter name at index 1”? Here’s every route pattern that changed, what to replace it with, and a script that finds them all.

You bump Express from 4 to 5, run `npm start`, and the app dies before it serves a single request:

```plaintext
PathError [TypeError]: Missing parameter name at index 1: *; visit https://git.new/pathToRegexpError for info
    at consumeUntil (node_modules/path-to-regexp/dist/index.js:108:27)
    at parse (node_modules/path-to-regexp/dist/index.js:140:26)
    ...
  originalPath: '*'
}
```

The usual answer is “change `*` to `/*splat`". That fixes this one line. It doesn't tell you that `/*splat` no longer matches `/`, that your next error will probably be `Unexpected ?`, or that a few Express 4 patterns still load on Express 5 but quietly mean something else.

This post covers all of it: every route syntax change, the exact error each one throws, the fix, and a small script that scans your codebase for Express 4-only patterns before you deploy. Then the non-routing breaking changes that usually show up an hour later.

Test setup for everything below: Node 22.22.0, Express 4.22.3 and Express 5.3.0 (which ships router 2.2.0 and path-to-regexp 8.4.2), cors 2.8.6. Every before/after snippet was run on both versions.

## What “Missing parameter name at index” actually means

Express 5 hands your route strings to [path-to-regexp](https://github.com/pillarjs/path-to-regexp) v8. Express 4 used path-to-regexp 0.1.x, a very different parser. In v8, `*` and `:` both start a named parameter, and the name must come right after. A bare `*` has no name, so the parser stops.

The number is the character position where it expected the name. For `'*'` that's index 1. For `'/api/*'` it's index 6. The `originalPath` at the bottom of the error tells you which route string it was.

You might also see the older wording. path-to-regexp 8.2.0 (still pinned in some lockfiles) printed it differently:

```plaintext
8.2.0:  TypeError: Missing parameter name at 1: https://git.new/pathToRegexpError
8.3.0+: TypeError: Missing parameter name at index 1: *; visit https://git.new/pathToRegexpError for info
```

Same problem, same fix. The newer one includes the route, which helps a lot.

One annoying detail: Node keeps 10 stack frames by default, and the router eats all of them. My test file’s line number wasn’t in the trace at all. Raise the limit and your own file shows up:

```bash
node --stack-trace-limit=50 server.js 2>&1 | grep -v node_modules
#   at Object.<anonymous> (/app/server.js:3:5)
```

If the frame points into another package instead of your code, that dependency registers a v4-style route. Check whether it has an Express 5 compatible release.

## Every pattern that breaks, tested on both versions

I registered each pattern with `app.get()` on both versions and requested a couple of URLs. "THROWS" means the app doesn't start.

```plaintext
pattern                Express 4.22.3            Express 5.3.0
*                      / and /a/b match          THROWS Missing parameter name at index 1
/api/*                 /api/x/y match            THROWS Missing parameter name at index 6
/users/:id?            /users and /users/42      THROWS Unexpected ? at index 10
/:file.:ext?           /image and /image.png     THROWS Unexpected ? at index 11
/user/:id(\d+)         /user/42 only             THROWS Unexpected ( at index 9
/api/(.*)              only /api/.x/y (!)        THROWS Unexpected ( at index 5
/ab?cd  /ab+cd         match                     THROWS Unexpected ? / Unexpected +
/:id+                  match                     THROWS Unexpected + at index 4
/[discussion|page]/:s  404 for /page/x           THROWS Unexpected [ at index 1
/:1st                  {"1st":"7"}               THROWS Missing parameter name at index 2
/:a:b                  {"a":"x","b":"y"}         THROWS Missing text before "b" param
/ab*cd                 {"0":"XYZ"}               {"cd":["XYZcd"]}  (no error!)
```

Two rows deserve a second look.

`/api/(.*)` is Koa and path-to-regexp v6 syntax that people copy into Express. In Express 4 it never did what it looked like. path-to-regexp 0.1 treats the `.` as a literal dot, so the route only matched `/api/.x/y`. If you have one of these, it's been dead code since day one.

`/ab*cd` is worse. Express 5 parses it without complaint, but `*cd` is now a wildcard named `cd`. No error, different behavior. The scanner further down flags this case.

The full rules are in the [Express 5 migration guide](https://expressjs.com/en/guide/migrating-5.html#path-syntax) and the [path-to-regexp README](https://github.com/pillarjs/path-to-regexp#errors). Wildcards need names, `?` is gone, `()[]?+!` are reserved, and parameter names must be valid JavaScript identifiers (or quoted, like `:"my-param"`).

## Fixing wildcards: `/*splat`, `/{*splat}`, and the root path

The direct replacement for `*` is a named wildcard. The name can be anything; the docs use `splat`.

```javascript
app.get("/*splat", handler);   // matches /a and /a/b, but NOT /
app.get("/{*splat}", handler); // matches /, /a and /a/b
```

Braces make a section optional. `/{*splat}` means "slash, then optionally a wildcard", so the root path matches too. If your old `'*'` route served an SPA's `index.html`, you want the brace version, or `/` returns 404.

For prefixed wildcards, watch where the slash goes:

```plaintext
pattern            /files    /files/a/b.txt
/files/*splat      404       {"splat":["a","b.txt"]}
/files/{*splat}    404       {"splat":["a","b.txt"]}
/files{/*splat}    match     {"splat":["a","b.txt"]}
```

`/files/{*splat}` still requires the trailing slash, because the slash is outside the optional group. Put it inside, `/files{/*splat}`, if `/files` should match too. Express 4's `/files/*` didn't match `/files` either, so `/files/*splat` is the like-for-like swap.

The handler needs a change too. In Express 4 the wildcard value was a string in `req.params[0]`. In Express 5 it's an array of path segments under the name you gave it, and it's missing entirely when nothing matched:

```javascript
app.get("/files{/*filepath}", (req, res) => {
  const parts = req.params.filepath ?? []; // array in v5, missing on /files
  res.json({ filepath: parts.join("/") });
});
// GET /files          -> {"filepath":""}
// GET /files/a/b/c.txt -> {"filepath":"a/b/c.txt"}
```

Code that did `req.params[0].split("/")` now gets `undefined` and throws. Search for `req.params[0]` before you ship.

## The CORS preflight and 404 catch-all lines

The single most common source of this error is one of these three lines:

```javascript
app.options("*", cors());
app.all("*", (req, res) => res.status(404).json({ error: "Not found" }));
app.use("*", someMiddleware);
```

All three throw `Missing parameter name at index 1` on Express 5. I checked `app.use('*')` separately, since `use` matches prefixes, and it throws the same way.

For CORS, you usually don’t need the `options` line at all. `app.use(cors())` already answers preflight requests:

```javascript
app.use(cors({ origin: "https://app.example.com" }));
app.put("/users/:id", (req, res) => res.json({ ok: 1 }));
// OPTIONS /users/1 -> 204
//   access-control-allow-origin: https://app.example.com
//   access-control-allow-methods: GET,HEAD,PUT,PATCH,POST,DELETE
```

If you configure CORS per route and do want an explicit preflight handler, use `app.options("/{*splat}", cors())`.

For the 404 handler, skip the path. Middleware with no path runs for everything that reached it, which is exactly what a catch-all is:

```javascript
app.use((req, res) => res.status(404).json({ error: "Not found", path: req.originalUrl }));
```

`app.all("/{*splat}", ...)` also works (I tested both `/` and `/no/such`), but the plain `app.use` version has no syntax to get wrong.

## Optional params, regex params, and “Unexpected ?”

Optional parameters move into braces:

```javascript
// Express 4                     // Express 5
app.get("/users/:id?", h);       app.get("/users{/:id}", h);
app.get("/:file.:ext?", h);      app.get("/:file{.:ext}", h);
```

Results on Express 5: `/users` gives `{}` and `/users/42` gives `{"id":"42"}`. `/image` gives `{"file":"image"}`. Note that an unmatched optional param is missing from `req.params`, not `undefined`, so `"id" in req.params` behaves differently from before.

Inline regex like `/user/:id(\\d+)` is gone. You have two options. Validate in the handler and skip to the next route on a mismatch:

```javascript
app.get("/user/:id", (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) return next("route"); // was /user/:id(\\d+)
  res.json({ id: Number(req.params.id) });
});
// GET /user/42  -> 200 {"id":42}
// GET /user/abc -> 404
```

Or pass a real `RegExp` object. Express 5 still accepts those, and they behave like Express 4 did: `app.get(/^\/user\/(\d+)$/, h)` matched `/user/42` with `req.params` as `{"0":"42"}` and returned 404 for `/user/x`. It works, but you lose named params, so I only use it for odd legacy URLs.

Alternation like `/[discussion|page]/:slug` becomes an array of paths: `app.get(["/discussion/:slug", "/page/:slug"], h)`. If you need a literal `(` or `[` in a URL, escape it: `"/a\\(b\\)"` matched `/a(b)` on both versions.

## Find every broken route before you deploy

Fixing errors one restart at a time is slow, and it misses the silent cases. This script walks your source, pulls out the first string argument of `.get/.post/.use/.all/...` calls, and feeds each one to path-to-regexp 8's own parser. So the error text is exactly what Express 5 will throw. It also flags removed APIs on the same line.

```bash
npm i -D path-to-regexp@8
node check-routes.mjs src
```

```javascript
// check-routes.mjs: find Express 4 route strings that break on Express 5
// usage: node check-routes.mjs [dir]   (needs: npm i -D path-to-regexp@8)
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToRegexp } from "path-to-regexp";
const root = process.argv[2] ?? ".";
const SKIP = new Set(["node_modules", ".git", "dist", "build", "coverage"]);
const EXT = /\.(c|m)?(j|t)sx?$/;
// app.get('/x'  router.use("/x"  r.route(`/x`  (first argument only)
const ROUTE = /\.(get|post|put|patch|delete|del|all|use|options|head|route)\(\s*(['"`])((?:\\.|(?!\2).)*)\2/g;
const API = [
  [/\breq\.params\[0\]/, "wildcards are named now: req.params.splat (an array)"],
  [/\breq\.param\(/, "req.param() removed: use req.params / req.body / req.query"],
  [/\bres\.sendfile\(/, "res.sendfile() removed: use res.sendFile()"],
  [/\b(app|router)\.del\(/, "app.del() removed: use app.delete()"],
  [/\bres\.send\(\s*\d{3}\s*\)/, "res.send(<number>) now sends the number as the body with status 200: use res.sendStatus()"],
  [/\bres\.(redirect|location)\(\s*['"]back['"]/, "'back' removed: use req.get('Referrer') || '/'"],
];
function suggest(p) {
  const s = p
    .replace(/\(\.\*\)/g, "*splat")
    .replace(/^\*$/, "/{*splat}")
    .replace(/\/\*(?![\w"{])/g, "/*splat")
    .replace(/\/:(\w+)\?/g, "{/:$1}")
    .replace(/([.-]):(\w+)\?/g, "{$1:$2}")
    .replace(/:(\w+)\([^)]*\)/g, ":$1");
  try { pathToRegexp(s); return s === p ? null : s; } catch { return null; }
}
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (EXT.test(name)) out.push(full);
  }
  return out;
}
let problems = 0;
for (const file of walk(root)) {
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    const where = `${relative(root, file)}:${i + 1}`;
    for (const m of line.matchAll(ROUTE)) {
      const path = m[2] === "`" ? m[3] : m[3].replace(/\\\\/g, "\\");
      if (m[2] === "`" && path.includes("${")) continue; // dynamic, can't check
      if (!/^[/*(]/.test(path)) continue; // not a route path
      let error = null;
      try { pathToRegexp(path); } catch (e) { error = e.message.split(";")[0]; }
      // Parses on v5 but means something else now:
      const warn = !error && /[^/{]\*\w/.test(path) ? "'*' inside a segment is now a named wildcard" : null;
      if (!error && !warn) continue;
      problems++;
      const fix = suggest(path);
      console.log(`${where}  ${JSON.stringify(path)}\n  ${error ?? "WARN " + warn}${fix ? `\n  try: ${JSON.stringify(fix)}` : ""}`);
    }
    for (const [re, msg] of API) {
      if (re.test(line)) { problems++; console.log(`${where}  ${line.trim()}\n  ${msg}`); }
    }
  });
}
console.log(problems ? `\n${problems} problem(s) found` : "No Express 4-only patterns found");
process.exitCode = problems ? 1 : 0;
```

On a fixture app with 16 route lines (JS and TS, mixed old and new syntax), it reported 15 problems and exited 1. Trimmed output:

```bash
src/app.js:4  "*"
  Missing parameter name at index 1: *
  try: "/{*splat}"
src/app.js:8  "/docs/:page.:ext?"
  Unexpected ? at index 16: /docs/:page.:ext?
  try: "/docs/:page{.:ext}"
src/app.js:9  "/ab*cd"
  WARN '*' inside a segment is now a named wildcard
src/routes/users.ts:4  "/users/:id(\\d+)/posts"
  Unexpected ( at index 10: /users/:id(\d+)/posts
  try: "/users/:id/posts"
src/routes/users.ts:7  "/u/:1st"
  Missing parameter name at index 4: /u/:1st
```

A `node:test` suite checks that every expected pattern is flagged, that valid v5 routes like `/fine/{*splat}` are not, that all 7 suggested fixes compile on path-to-regexp 8, and that a clean project exits 0. All 3 tests pass. The suggestions are a starting point. `try: "/users/:id/posts"` drops the `\d+` check, so you still add the validation by hand.

Because it exits non-zero, you can drop it into CI as a step before the upgrade PR merges. If you deploy with GitHub Actions, it fits right before the build step from [my SSH deploy workflow](/blog/i-stopped-ssh-ing-into-my-server-to-deploy-heres-the-30-lines-of-yaml-that-replaced-it/).

## The breaking changes you hit next

Once the routes load, these are the ones that showed up in my test app. Same versions as above.

```plaintext
behavior                       Express 4.22.3           Express 5.3.0
?a[b]=1&tags[]=x               {a:{b:"1"},tags:["x"]}   {"a[b]":"1","tags[]":["x"]}
req.query.page = 1 (mutate)    sticks                   lost on next read
req.query = {...}              works                    TypeError (getter only)
express.json(), empty POST     req.body = {}            req.body = undefined
res.status("404")              404 + deprecation        500 Invalid status code
res.status(200.5)              200 + deprecation        500 must be an integer
res.send(201)                  status 201               status 200, body "201"
res.redirect("back")           to Referrer or /         Location: back
res.sendfile / req.param       work, deprecated         "is not a function"
app.del                        works, deprecated        app.del is not a function
GET /.well-known/x.json        200                      404
async handler throws           process crashes          error middleware, 500
```

The fixes, in order:

-   **Query strings.** The default parser is now “simple”. If your API takes `filter[status]=open`, set `app.set("query parser", "extended")`. With that, `?a[b]=1&tags[]=x` parsed back to `{"a":{"b":"1"},"tags":["x"]}` on Express 5. Validation middleware that rewrote `req.query` needs to store its result elsewhere, like `res.locals`.
-   **Empty bodies.** Write `req.body ?? {}` or validate that the body exists. Destructuring `const { email } = req.body` now throws on an empty request.
-   `res.send(201)` is the sneaky one. No error, no warning, wrong status. Use `res.sendStatus(201)` or `res.status(201).json(...)`.
-   **Dotfiles.** `express.static` now ignores hidden directories in the request path, so `/.well-known/` (Let's Encrypt, Android App Links, Apple Universal Links) returns 404. Mount it explicitly: `app.use("/.well-known", express.static("public/.well-known", { dotfiles: "allow" }))`. That returned 200 in my test while `/.env` stayed 404.
-   **Async errors** are the good news. On Express 4 my throwing `async` handler killed the Node 22 process. On Express 5 it reached the error middleware and returned 500. You can delete your `asyncHandler` wrappers.

The [migration guide](https://expressjs.com/en/guide/migrating-5.html) lists the rest (`req.host` keeps the port, `express.urlencoded` defaults to `extended: false`, `app.listen` passes errors to the callback).

## What can go wrong

**There’s no route syntax that works on both versions.** I ran the fixed Express 5 app on Express 4.22.3: `/files{/*filepath}` and `/users{/:id}` didn't throw, they just returned 404 for every request. So don't try to make one branch support both. If you need a gradual rollout, RegExp routes are the only patterns that behave the same on 4 and 5.

**The scanner only sees literal strings.** Routes built from variables, arrays of paths, or config files get skipped. Calls like `cache.get("/*")` on a `Map` could be a false positive. Treat a clean run as "probably fine", then start the app and hit your main routes.

**Dependencies can throw this error too.** Older middleware packages that register `'*'` internally fail the same way. The stack trace trick above shows whose code it is.

**Downgrading is a fine short-term fix.** `npm i express@4` gets you running today, and 4.x still gets security releases (4.22.3 came out in September 2026). Just don't leave `express@latest` unpinned in `package.json` while you're on 4, or the next fresh install upgrades you mid-deploy.

The Express team also publishes a codemod (`npx codemod@latest @expressjs/v5-migration-recipe`, per the migration guide). I didn't run it for this post, so check its diff carefully.

## What I’d do

Run the scanner first and fix everything it reports in one commit. Replace `'*'` catch-alls with path-less `app.use()`, and use `/{*splat}` anywhere the root path must match. Grep for `req.params[0]`, `res.send(<number>)`, and `req.body.` destructuring. Set the extended query parser if your API uses brackets, and mount `/.well-known` explicitly. Then delete your async wrappers, because that part of Express 5 is a real improvement.

Which Express 5 change broke your app first: the `*` route, or something the error message didn't mention?
