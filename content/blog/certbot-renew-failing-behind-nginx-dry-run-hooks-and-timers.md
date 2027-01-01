---
title: "Certbot Renew Failing Behind Nginx? Dry Run, Hooks, and Timers"
date: 2026-11-06
category: "DevOps"
medium: https://medium.com/@khawaja.muhammad.mushood/certbot-renew-failing-behind-nginx-dry-run-hooks-and-timers-48e92156ed95
---

### Why certbot renew fails behind Nginx, how to check renewal is really scheduled, the deploy hook that makes Nginx serve the new cert, and what Let’s Encrypt’s 2025–2026 changes mean for you.

You set up HTTPS months ago with `sudo certbot --nginx -d app.example.com`, it said "Certbot has set up a scheduled task to automatically renew this certificate", and you moved on. Then a browser warning shows up one morning. Or worse, `certbot certificates` says the cert was renewed last week, and Nginx is still serving the old one.

Most guides stop at “run `certbot renew --dry-run`". A dry run doesn't tell you whether a timer exists, whether Nginx will reload, or whether your redirect eats the challenge request. And since June 2025, Let's Encrypt no longer emails you before a certificate expires.

So I built a test setup: Ubuntu 24.04, the Ubuntu-packaged Nginx 1.24.0, certbot 5.8.0, and [Pebble](https://github.com/letsencrypt/pebble), Let’s Encrypt’s own ACME test server, issuing real certificates to a local domain. Every failure in this post was reproduced there. By the end you’ll know how renewal is scheduled on your box, the Nginx config that keeps HTTP-01 working, the hook that makes Nginx pick up the new cert, and what 45-day certificates and ARI change.

## How certbot renew is actually scheduled

Certbot doesn’t run in the background. Something has to call `certbot renew` regularly, and it depends on how you installed it.

**Snap** (what certbot.eff.org recommends): the snap defines a `renew` app with the timer `00:00~24:00/2`, which means twice a day at a random time. Systemd sees it as `snap.certbot.renew.timer`. The snap runs `certbot -q renew`, and certbot adds its own random sleep of 1 to 480 seconds when it renews non-interactively.

**apt** (`apt install certbot` on Ubuntu 24.04): you get certbot 2.9.0 and two schedulers. Here's what the package installs:

```ini
# /usr/lib/systemd/system/certbot.timer
[Timer]
OnCalendar=*-*-* 00,12:00:00
RandomizedDelaySec=43200
Persistent=true
# /usr/lib/systemd/system/certbot.service
ExecStart=/usr/bin/certbot -q renew --no-random-sleep-on-renew
```

There’s also `/etc/cron.d/certbot`, but its line starts with `test ... \! -d /run/systemd/system`, so it does nothing on a normal systemd server. It only exists for containers and other non-systemd setups.

Avoid having both. If you installed the snap without `apt remove certbot` first, you have two certbots and two timers.

## Check what you have before you change anything

Three commands tell you most of the story:

```bash
systemctl list-timers | grep -i certbot
sudo certbot certificates
sudo cat /etc/letsencrypt/renewal/app.example.com.conf
```

`list-timers` shows the next and last run. If nothing matches, renewal isn't scheduled, whatever certbot said at install time.

`certbot certificates` shows each cert name, expiry and paths. Here's the output from the test box:

```plaintext
Certificate Name: app.example.test
  Serial Number: 73ab03df18838d2b
  Key Type: ECDSA
  Identifiers: app.example.test
  Expiry Date: 2027-01-08 20:14:42+00:00 (VALID: 89 days)
```

The renewal config is what `certbot renew` actually replays. After `certbot --nginx`, mine looked like this:

```ini
[renewalparams]
account = 4dc44449d85ab3bf510adc0e2fb984a3
server = https://localhost:14000/dir
authenticator = nginx
installer = nginx
key_type = ecdsa
```

Two lines matter most. `authenticator` decides how Let's Encrypt validates your domain: `nginx` (certbot edits Nginx temporarily), `webroot` (certbot drops a file in a folder Nginx serves), or `standalone` (certbot starts its own server on port 80). `installer = nginx` means certbot reloads Nginx after a renewal. If that line is missing, nothing reloads Nginx unless you add a hook.

To change these, use `certbot reconfigure --cert-name app.example.com ...` instead of editing the file. It runs a test renewal first and only saves if that works.

## certbot renew — dry-run: what it really tests

```bash
sudo certbot renew --dry-run
```

This runs the full renewal against the Let’s Encrypt staging server and throws the certs away. Two details I confirmed in the test:

1.  **It ignores the** `server` **in your renewal config.** My lineage pointed at Pebble, and `--dry-run` still tried `acme-staging-v02.api.letsencrypt.org` until I passed `--server` explicitly. So a dry run tests staging, not whatever CA you configured.
2.  **It does a real validation.** Certbot deactivates any cached valid authorizations before a dry run (you can see it in `client.py`), so the challenge really has to succeed. A passing dry run means port 80, DNS and Nginx are fine right now.

What it doesn’t test: deploy hooks. They’re skipped unless you add `--run-deploy-hooks`. Pre and post hooks do run.

To renew a specific domain, use the cert name, not the domain:

```bash
sudo certbot renew --cert-name app.example.com --dry-run
```

## Why certbot renew fails behind Nginx

I ran each common setup through Pebble. Pebble validates HTTP-01 the same way Let’s Encrypt does: it fetches `http://<domain>/.well-known/acme-challenge/<token>` on port 80 and follows redirects. The "app" was a small Node server that returns an Express-style 404 for unknown paths.

```plaintext
setup                                                   result
nginx authenticator, config written by certbot --nginx  pass
webroot, / proxied to Node via redirect to HTTPS        fail: 404 (from Node)
webroot, challenge location + certbot's "if" redirect   fail: 301 wins (curl)
webroot, challenge location, redirect inside location / pass
webroot, HTTPS only + default_server "return 444"       fail: EOF
nginx authenticator, same "return 444" config           pass
standalone while Nginx is running                       fail: can't bind port 80
```

**The proxy eats the challenge.** With webroot, certbot writes the token to `/var/www/certbot/.well-known/acme-challenge/`. If no location serves that folder, the request ends up at Node. The error says `http://app.example.test:80/... returned 404`, but the access log showed the validator followed the 301 to HTTPS and got Node's 404 there. That's confusing when you're staring at your port 80 block.

**The** `if` **redirect beats your location.** The obvious fix is adding a challenge location to the port 80 block that certbot generated. It doesn't work. Certbot writes the redirect as `if ($host = ...) { return 301 ...; }` at server level, and server-level `return` runs before Nginx even picks a location. curl got a 301 for the challenge path.

Here’s the port 80 block that passed:

```nginx
server {
    listen 80;
    server_name app.example.test;
    location ^~ /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }
    location / {
        return 301 https://$host$request_uri;
    }
}
```

`^~` stops Nginx from checking regex locations, so a `location ~ \.` rule can't steal the request. The redirect moves inside `location /`.

One catch: when I ran `certbot --nginx` again on this config, it added the `if ($host ...)` block back above my locations, and the challenge path returned 301 again. If you use webroot, check your port 80 block after every `certbot --nginx` run.

**HTTPS-only setups.** If you removed the domain’s port 80 block and kept a catch-all `return 444`, Nginx closes the connection and webroot fails with `EOF`. The nginx authenticator passed in the same setup because it injects its own temporary config. That's the main reason I stick with `authenticator = nginx` on a single VPS.

**Standalone needs port 80 free.** Certbot printed `Could not bind TCP port 80 because it is already in use`. If you must use standalone, stop Nginx in hooks: `--pre-hook "systemctl stop nginx" --post-hook "systemctl start nginx"`. That's a short outage on every renewal, which is why webroot or nginx is better.

Two failures I couldn’t reproduce in the sandbox, so here they are from the docs:

-   **Firewall.** Let's Encrypt needs port 80 open from the internet, even if your site is HTTPS only. On Ubuntu, `sudo ufw allow 'Nginx Full'` opens 80 and 443. Cloud security groups need the same rule.
-   **IPv6.** The sandbox had no IPv6. Per [Let's Encrypt's IPv6 docs](https://letsencrypt.org/docs/ipv6-support/), if your domain has an AAAA record, validation tries IPv6 first and falls back to IPv4 only on connection timeouts, not on other errors. A stale AAAA pointing to an old server, or an Nginx without `listen [::]:80`, breaks renewal while your site works fine over IPv4.

## The reload nobody adds: certbot renewal hooks

Here's the test that matches "certbot says renewed, browser says expired". I switched the lineage to `authenticator = webroot` (no installer line), forced a renewal, and compared the cert on disk with the one Nginx served:

```plaintext
before renewal:  served 73AB03DF18838D2B   disk 73AB03DF18838D2B
after renewal:   served 73AB03DF18838D2B   disk 109F02383235B6AA
```

Nginx loads certificates at startup and on reload. Without a reload, it keeps serving the old one from memory until it expires. With `installer = nginx`, certbot reloaded Nginx itself and the serials matched. With webroot or standalone, you need a deploy hook.

The cleanest version is a file in the hooks directory, which applies to every certificate on the box:

```bash
#!/bin/sh
# /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
# Runs once per successfully renewed certificate. $RENEWED_LINEAGE is set by certbot.
echo "$(date -Is) deploy hook: $RENEWED_LINEAGE ($RENEWED_DOMAINS)" >> /var/log/certbot-deploy-hook.log
nginx -t -q && nginx -s reload
```

Make it executable with `chmod +x`. With this hook, served and disk serials matched after a forced renewal. Don't panic if certbot prints "Hook 'deploy-hook' ran with error output": it shows anything on stderr, and Nginx writes its normal notices there. `systemctl reload nginx` works just as well as `nginx -s reload`.

Or attach it to one certificate:

```bash
sudo certbot reconfigure --cert-name app.example.com --deploy-hook "systemctl reload nginx"
```

This saved `renew_hook = systemctl reload nginx` in the renewal config.

The three hook types:

-   **pre**: before a renewal attempt, only when a cert is due.
-   **deploy**: after each successful renewal, once per certificate. Reloads go here.
-   **post**: after the attempt, success or not.

Test the deploy hook with `sudo certbot renew --dry-run --run-deploy-hooks`. In my test, the plain dry run left the hook log empty, and adding the flag ran it.

One thing to know for monitoring: when the deploy hook failed (I pointed it at `systemctl` in a container without systemd), `certbot renew -q` still exited with code 0. The cert renewed, the reload didn't, and the exit code said everything was fine.

## certbot renew --force-renewal, and why not to cron it

`--force-renewal` renews now, whether the cert is due or not. It's useful once, for example after changing key type. It's a bad idea in cron.

Let's Encrypt's [rate limits](https://letsencrypt.org/docs/rate-limits/) allow 5 certificates for the exact same set of names every 7 days, refilling one every 34 hours, and that limit can't be raised. A twice-daily forced renewal hits it in under three days. After that, even a legitimate renewal is refused. Failed validations have their own limit too: 5 per hostname, per account, per hour. So don't retry a broken setup in a loop. Fix it with `--dry-run`, which runs against staging and its much higher limits.

Plain `certbot renew` already decides when to renew. Since certbot 4.0, a certificate is due when less than a third of its lifetime is left (half, for certs of 10 days or less). Before 4.0 it was a fixed 30 days.

## What changed in 2025-2026: OCSP, emails, 45-day certs, ARI

This is where older tutorials are now wrong.

**Expiration emails are gone.** Let's Encrypt [stopped sending them on June 4, 2025](https://letsencrypt.org/2025/01/22/ending-expiration-emails). Nothing warns you anymore.

**OCSP is gone.** Let's Encrypt [turned off its OCSP service on August 6, 2025](https://letsencrypt.org/2025/08/06/ocsp-service-has-reached-end-of-life), and new certs have no OCSP URL. If your Nginx config still has `ssl_stapling on`, `nginx -t` prints `"ssl_stapling" ignored, no OCSP responder URL in the certificate`. It's harmless, but you can delete those lines.

**Certificates are getting shorter.** Per the [Let's Encrypt announcement](https://letsencrypt.org/2025/12/02/from-90-to-45):

```plaintext
date           profile     lifetime   authorization reuse
2026-05-13     tlsserver   45 days    opt-in only
2027-02-10     classic     64 days    10 days
2028-02-16     classic     45 days    7 hours
```

`classic` is the default, so you'll get there without doing anything. With certbot's one-third rule, a 90-day cert renews with 30 days left. A 45-day cert renews with 15 days left, about twice as often. That's twice as many chances for a broken redirect to bite, and half the time to notice before the cert expires. Shorter authorization reuse doesn't change much for renewals: by renewal time, the last validation is already older than the reuse window, so certbot validates again anyway.

**ARI (ACME Renewal Information).** The CA can now tell clients when to renew, for example to renew early before a mass revocation. Certbot supports it from 4.1.0: `certbot renew` asks the CA and renews early if the suggested window has started. I tested it by revoking the cert in Pebble. Before that, ARI suggested a window in December and `certbot renew` skipped the cert. After, ARI returned a window in the past, and a plain `certbot renew` renewed immediately and ran the deploy hook. Certbot respects the server's `Retry-After` (6 hours from Pebble) and stores it as `ari_retry_after` in the renewal config, so it doesn't ask on every run.

Let's Encrypt says ARI renewals are exempt from all rate limits, but only when the new order names the certificate it replaces. In my test, certbot 5.8.0's new order didn't include that `replaces` field, so I wouldn't count on that exemption with certbot yet.

Here's the catch for Ubuntu users: the apt package is certbot 2.9.0. That's no ARI, the fixed 30-day threshold, and no `--preferred-profile`. If you care about any of this, use the snap.

## What can go wrong

-   **Two certbots.** Snap and apt installed together means two timers and two different versions. Run `which -a certbot` and remove one.
-   **The dry run passes, the browser shows the old cert.** Dry runs skip deploy hooks, so check the served serial after a real renewal.
-   **A hook fails silently.** Exit code 0 with a failed reload. Monitor the served cert, not certbot's exit code.
-   **Pebble differences.** If you reproduce this, Pebble picks a random profile when the client doesn't request one (I got some 6-day certs) and reuses authorizations 50% of the time. Run it with `PEBBLE_AUTHZREUSE=0` or some failures will randomly pass.

Since the emails are gone, here's the check I'd run from cron or an uptime monitor. It checks the cert Nginx actually serves:

```bash
#!/bin/sh
# Checks the certificate Nginx is actually serving, not the file on disk.
HOST=${1:-app.example.com}
DAYS=${2:-10}
echo | openssl s_client -connect "$HOST:443" -servername "$HOST" 2>/dev/null \
  | openssl x509 -noout -enddate -checkend $((DAYS * 86400)) \
  || { echo "ALERT: $HOST cert expires within $DAYS days (or no cert)"; exit 1; }
```

Against the test box with a 6-day cert, `DAYS=3` exited 0 and `DAYS=10` exited 1 with the alert. Pipe the failure into whatever alerts you already use. With 45-day certs and a renewal at 15 days left, an alert at 10 days still gives you over a week.

## What I'd do

On a single VPS running Nginx in front of Node (like the setup from [my Nginx + PM2 deploy post](/blog/how-to-deploy-a-node-js-backend-the-correct-way-with-nginx-pm2-on-any-vps/)):

1.  Install certbot from snap and remove the apt package, so you get ARI and the current renewal rules.
2.  Keep `authenticator = nginx` and `installer = nginx`. It passed every config in my tests, and it reloads Nginx for you.
3.  Still drop `reload-nginx.sh` into `/etc/letsencrypt/renewal-hooks/deploy/`. It costs nothing and covers any lineage that later switches to webroot.
4.  Run `sudo certbot renew --dry-run --run-deploy-hooks` once now and after every Nginx change.
5.  Add the served-cert check, because Let's Encrypt won't email you anymore.
6.  Never put `--force-renewal` in cron.

When did you last check what certificate your Nginx is actually serving?
