---
title: "Fix ERR_ERL_UNEXPECTED_X_FORWARDED_FOR Behind Nginx"
date: 2026-10-10
category: "Node.js"
medium: https://medium.com/@khawaja.muhammad.mushood/fix-err-erl-unexpected-x-forwarded-for-behind-nginx-f40bd26c338c
---

### ERR\_ERL\_UNEXPECTED\_X\_FORWARDED\_FOR looks like a harmless warning. It means every visitor is sharing one rate limit. Here’s the right trust proxy value for Nginx, for Cloudflare in front of Nginx, and for PM2 cluster mode.

You deploy your Express API behind Nginx, and this shows up in the PM2 logs:

```plaintext
ValidationError: The 'X-Forwarded-For' header is set but the Express
'trust proxy' setting is false (default). This could indicate a
misconfiguration which would prevent express-rate-limit from accurately
identifying users. code: 'ERR_ERL_UNEXPECTED_X_FORWARDED_FOR'
```

The app keeps running, so it’s easy to ignore. Don’t. Your rate limiter is currently treating the entire internet as one user.

The usual answer online is “set `trust proxy` to true", and that's the one setting that makes things worse. By the end of this post you'll know which value fits your setup, why, and how to check it in production. Every result below comes from Express 5.2.1 and express-rate-limit 8.7.0, with a limit of 3 requests per window so the effects show up quickly.

## What ERR\_ERL\_UNEXPECTED\_X\_FORWARDED\_FOR actually means

When Nginx sits in front of Node, every request reaches Express from Nginx, which is `127.0.0.1` on the same server. The real visitor's IP only exists in the `X-Forwarded-For` header that Nginx adds.

Express ignores that header by default. That’s a sensible default, since anyone can send an `X-Forwarded-For` header. So `req.ip` is `127.0.0.1` for every single request, and express-rate-limit keys on `req.ip`.

Here’s four different users hitting a rate-limited endpoint with no `trust proxy` set:

```plaintext
X-Forwarded-For: 203.0.113.10  -> 200  req.ip = 127.0.0.1
X-Forwarded-For: 203.0.113.11  -> 200  req.ip = 127.0.0.1
X-Forwarded-For: 203.0.113.12  -> 200  req.ip = 127.0.0.1
X-Forwarded-For: 203.0.113.13  -> 429
```

The fourth user never made a request before, and they’re blocked anyway, because the first three used up the shared bucket. On a contact form that’s a minor annoyance. On a login endpoint during a busy hour, it locks real users out while an attacker’s requests count against everyone equally.

express-rate-limit noticed the header and the default setting, and logged the error to warn you. Credit to the maintainers for adding that check.

## Why `trust proxy: true` is the wrong fix

Set `app.set("trust proxy", true)` and the error goes away. But `true` tells Express to use the leftmost address in `X-Forwarded-For`, and the leftmost address is whatever the client sent.

Nginx’s standard `$proxy_add_x_forwarded_for` appends the real IP to the end of any header the client already sent. So an attacker sends a fake header, Nginx tacks their real IP on the right, and Express reads the fake one on the left.

Same test, one attacker, a new fake IP on each request:

```plaintext
X-Forwarded-For: 1.1.1.1, 198.51.100.7  -> 200  req.ip = 1.1.1.1
X-Forwarded-For: 1.1.1.2, 198.51.100.7  -> 200  req.ip = 1.1.1.2
X-Forwarded-For: 1.1.1.3, 198.51.100.7  -> 200  req.ip = 1.1.1.3
X-Forwarded-For: 1.1.1.4, 198.51.100.7  -> 200  req.ip = 1.1.1.4
X-Forwarded-For: 1.1.1.5, 198.51.100.7  -> 200  req.ip = 1.1.1.5
```

Five for five, with a limit of three. The rate limiter is gone, and now there’s a second problem: your logs record IPs the attacker chose. express-rate-limit warns about this too, with `ERR_ERL_PERMISSIVE_TRUST_PROXY`. If you've silenced that one, un-silence it.

## The right setting when Nginx is on the same server

For the setup from my Nginx and PM2 deployment post (Nginx and Node on one VPS, nothing in front), use either of these:

```javascript
app.set("trust proxy", 1);          // trust exactly one hop
// or
app.set("trust proxy", "loopback"); // trust only 127.0.0.1 and ::1
```

Both make Express read `X-Forwarded-For` from right to left and stop at the first address it doesn't trust. Nginx's appended IP is on the right, so that's what Express uses. Whatever the client stuffed in on the left gets ignored.

Same attacker as before, with `trust proxy` set to `1`:

```plaintext
X-Forwarded-For: 1.1.1.1, 198.51.100.7  -> 200  req.ip = 198.51.100.7
X-Forwarded-For: 1.1.1.2, 198.51.100.7  -> 200  req.ip = 198.51.100.7
X-Forwarded-For: 1.1.1.3, 198.51.100.7  -> 200  req.ip = 198.51.100.7
X-Forwarded-For: 1.1.1.4, 198.51.100.7  -> 429
```

`"loopback"` gave identical results. I'd pick `"loopback"`, because it describes the actual setup. A hop count is a number you have to remember to update, and a wrong one fails silently.

On the Nginx side, make sure the headers are actually being sent:

```nginx
location / {
    proxy_pass http://127.0.0.1:5000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

`X-Forwarded-Proto` isn't needed for rate limiting, but with `trust proxy` set, it makes `req.secure` and `req.protocol` correct, which secure cookies depend on.

## When Cloudflare or a load balancer sits in front

Now there are two proxies: Cloudflare, then Nginx. Cloudflare adds the visitor’s IP to `X-Forwarded-For`, and Nginx appends Cloudflare's edge IP after it.

Keep `trust proxy` at `1` and Express stops at Cloudflare's address. Four different users coming through the same Cloudflare edge:

```plaintext
X-Forwarded-For: 203.0.113.10, 172.70.1.5  -> 200  req.ip = 172.70.1.5
X-Forwarded-For: 203.0.113.11, 172.70.1.5  -> 200  req.ip = 172.70.1.5
X-Forwarded-For: 203.0.113.12, 172.70.1.5  -> 200  req.ip = 172.70.1.5
X-Forwarded-For: 203.0.113.13, 172.70.1.5  -> 429
```

This is the same shared-bucket bug, except now the error message doesn’t appear, because `trust proxy` is set. Several GitHub issues describe exactly this: one more proxy got added, nobody changed the hop count, and per-IP limits quietly became per-edge limits.

The obvious fix is `trust proxy: 2`, and it does return the right IPs. But it has a hole. Your server's IP is usually still reachable directly, skipping Cloudflare. An attacker who hits it directly sends one fake entry, Nginx appends their real IP, and Express counts back two hops and lands on the fake one:

```plaintext
trust proxy = 2, attacker bypassing Cloudflare
X-Forwarded-For: 9.9.9.1, <attacker's real IP>  -> 200  req.ip = 9.9.9.1
X-Forwarded-For: 9.9.9.2, <attacker's real IP>  -> 200  req.ip = 9.9.9.2
...five for five
```

The Express docs warn about exactly this: hop counts only work if every request takes the same path.

What I’d do instead is let Nginx resolve the real IP, and only trust Cloudflare’s header when the request actually comes from Cloudflare. That’s what Nginx’s realip module is for:

```nginx
# /etc/nginx/conf.d/cloudflare-realip.conf
# Ranges from https://www.cloudflare.com/ips (two shown, use the full list)
set_real_ip_from 173.245.48.0/20;
set_real_ip_from 2400:cb00::/32;
real_ip_header CF-Connecting-IP;
```

```nginx
location / {
    proxy_pass http://127.0.0.1:5000;
    proxy_set_header X-Forwarded-For $remote_addr;  # overwrite, don't append
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

```javascript
app.set("trust proxy", "loopback");
```

With this, `$remote_addr` becomes the visitor's IP only when the connection comes from a Cloudflare range. Someone hitting your server directly keeps their own IP, because their `CF-Connecting-IP` header is ignored. And since Nginx overwrites `X-Forwarded-For` with one clean value, Express never sees anything the client wrote.

Cloudflare’s own docs say the IP list needs regular updates, so put a script on a cron job that pulls the list and reloads Nginx. Better still, firewall the server so ports 80 and 443 only accept Cloudflare’s ranges. Then the direct path doesn’t exist at all.

## Check it in production

Don’t trust a config you haven’t checked. Add a temporary route:

```javascript
app.get("/debug/ip", (req, res) => {
  res.json({ ip: req.ip, ips: req.ips, xff: req.get("x-forwarded-for") });
});
```

Open it from your browser and compare `ip` with what a site like api.ipify.org shows for you. Then try it from your phone on mobile data. If both match, the happy path works.

Now try to break it, the way an attacker would:

```bash
curl -s https://yourdomain.com/debug/ip -H "X-Forwarded-For: 6.6.6.6"
```

If the response says `"ip": "6.6.6.6"`, anyone can pick their own IP and walk past your limiter. You want your real address in `ip`, and `6.6.6.6` nowhere in `ip` or `ips`. It may still show up in the raw `xff` value, and that's fine, because Express isn't using it. If you're behind Cloudflare, run the same command against your server's raw IP too, since that's the path attackers use to skip the CDN.

Delete the route when you’re done, since it hands out your proxy layout to anyone who asks.

## PM2 cluster mode quietly multiplies your limit

This one has nothing to do with proxies, but it hits the same people. express-rate-limit’s default store lives in memory, inside one Node process. Run PM2 in cluster mode with 4 instances and each one keeps its own count.

Here’s two processes, a limit of 3, and one client alternating between them:

```plaintext
memory store, 2 processes: 200 200 200 200 200 200 429 429
redis store,  2 processes: 200 200 200 429 429 429 429 429
```

The memory store let through 6. With 4 instances your “5 per 15 minutes” is really 20. The fix is a shared store:

```javascript
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { createClient } from "redis";
const redis = createClient({ url: process.env.REDIS_URL });
await redis.connect();
export const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  store: new RedisStore({
    prefix: "rl:contact:",
    sendCommand: (...args) => redis.sendCommand(args),
  }),
});
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => `${req.body?.email ?? "anon"}:${ipKeyGenerator(req.ip)}`,
  store: new RedisStore({
    prefix: "rl:login:",
    sendCommand: (...args) => redis.sendCommand(args),
  }),
});
```

Two details in there are easy to miss.

Each limiter gets its own `prefix`. Without one, both share the default `rl:` keys and the contact form starts eating into the login budget.

And if you write a custom `keyGenerator`, wrap the IP in `ipKeyGenerator()`. A single IPv6 user often controls a whole block of addresses and can rotate through them. `ipKeyGenerator` groups IPv6 addresses by /56 subnet, so `2001:db8:abcd:12ab::1` and `2001:db8:abcd:12ff::9` count as one client. Leave it out and express-rate-limit logs `ERR_ERL_KEY_GEN_IPV6` to tell you.

## What can go wrong

If Redis goes down, the limiter throws, and by default (`passOnStoreError: false`) the request fails with a 500. That's fail-closed. For a login endpoint it's probably what you want. For a public contact form you might prefer `passOnStoreError: true` and stay up without limits for a few minutes. Decide on purpose, per limiter.

An Express rate limiter also isn’t DDoS protection. Every blocked request still reaches Node, runs middleware, and makes a Redis round trip. For floods, Nginx’s `limit_req` or Cloudflare's rate limiting rules stop traffic before it touches your app. Keep express-rate-limit for the logic only your app knows, like per-email login limits or per-API-key quotas.

And don’t silence the validation errors with `validate: false` to make the logs quiet. They're the only alarm you get when someone adds a proxy in front of your app next year.

## What I’d do

In my post about the contact form that turned a client’s server into a spam relay, a missing rate limit was half the story. A misconfigured one is arguably worse, because everybody assumes it’s working.

So today: set `trust proxy` to `"loopback"` if Nginx is the only thing in front of Node, check `/debug/ip` from two networks, and move the limiter to Redis if you run more than one process. If Cloudflare is in front, set up the realip config before touching hop counts.

What’s sitting in front of your Node app right now, and do you actually know how many hops it is?
