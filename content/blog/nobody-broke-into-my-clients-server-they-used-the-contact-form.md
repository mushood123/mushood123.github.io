---
title: "Nobody Broke Into My Client’s Server. They used the contact form."
date: 2026-08-25
category: "Security"
medium: https://medium.com/@khawaja.muhammad.mushood/nobody-broke-into-my-clients-server-they-used-the-contact-form-66c5678748c9
---

_A ten-year-old Node.js app quietly became a spam relay. There was no exploit, no stolen password, and no malicious code—just a feature doing exactly what it was built to do._

> **_Note:_** _Client-identifying details have been removed. Some dates, volumes, and infrastructure details have been generalized or combined to protect confidentiality. This should be read as an anonymized/composite account rather than a literal incident log._

The client’s message was pretty ordinary: their emails had stopped arriving.

Invoices were disappearing. Password resets were landing in spam. Order confirmations were bouncing. At first, everyone assumed their mail provider had changed something. Then somebody checked the domain reputation, saw it had been flagged, and the conversation changed very quickly.

Had they been hacked?

Sort of. Just not in the way we usually mean when we say “hacked.”

Nobody had breached the server. We couldn’t find stolen credentials, a web shell, a compromised dependency, or an unauthorized login.

What we did find was much simpler.

Someone had discovered a public contact form that had been part of the site since around 2015 and started submitting directly to its backend endpoint. The abuse had been going on for a little over two weeks before anyone noticed.

During that time, the client’s own infrastructure had been sending the messages.

That’s the detail that mattered.

## The symptom everyone chases first

When you discover your domain on a blocklist, the immediate temptation is to fix the blocklist.

I understand why. It’s visible. There’s a scary status indicator, legitimate mail isn’t arriving, and somewhere there’s a form that appears to offer a way out.

But delisting wasn’t our first problem.

The sending was.

Until we could explain exactly why the unwanted mail was leaving the client’s infrastructure—and prove that it had stopped—there wasn’t much point asking anyone to restore the domain’s reputation.

Spamhaus, for example, makes an important distinction between different types of listings and their removal procedures. Depending on the list involved, remediation may require action from the provider responsible for the IP space rather than simply a request from the sender.

More importantly, getting delisted before fixing the underlying problem can put you right back where you started.

So our order was simple:

Stop the mail. Figure out what caused it. Fix it. Watch the traffic return to normal. Then deal with reputation.

There’s another detail worth mentioning because it came up almost immediately: legitimate Spamhaus removal doesn’t require paying some third party to “expedite” it.

The client had already received offers from people claiming otherwise.

## Finding the source: two logs, one timestamp

The investigation wasn’t particularly glamorous.

Most useful incident response isn’t.

We started with the Postfix mail logs and the provider’s delivery dashboard. The first thing that jumped out was the volume. Several thousand messages had gone to a relatively small collection of consumer email providers, with much of the traffic concentrated into short windows.

That gave us timestamps.

Then we went to the web server access logs.

Take one suspicious outbound-mail window, look at what the application was receiving during the same period, and suddenly a very noisy log becomes much easier to read.

One endpoint kept appearing:

`POST /api/contact`

Across the generalized incident window, it had received roughly 8,000 suspicious submissions. They weren’t all coming from one address, either. Requests rotated across IPs associated with several hosting providers.

That explained why a simple IP block wouldn’t have solved much.

A few other details were more interesting.

The requests didn’t resemble normal visitors moving through the site and then submitting the rendered contact form. They were hitting the endpoint directly.

In other words, the attacker didn’t need to automate a browser. Once they understood the request format, they could simply reproduce it.

The traffic wasn’t a giant, obvious burst either. It was steady enough to do damage without looking like the cartoon version of a denial-of-service attack.

Then we looked at the submitted data.

The same patterns kept showing up: repetitive promotional copy, externally supplied recipient information, and links to domains that had absolutely nothing to do with the client’s business.

At that point, there wasn’t much mystery left.

## What the code was actually doing

This was the part that bothered me most.

The application was roughly a decade old: Node.js on the backend, hand-written HTML, CSS, and JavaScript on the frontend.

Nothing unusual there.

But it came from an era when a lot of today’s baseline controls weren’t necessarily treated as baseline controls.

There was no meaningful rate limit on the form. The endpoint was public because the form was public, and nobody had gone back years later to question whether “public form” should also mean “unrestricted ability to trigger outbound email.”

Two weaknesses mattered most in this composite version of the incident.

**User-controlled data could influence the recipient.**

That’s a dangerous capability for any public form.

A contact form should normally have a boring destination: a fixed address controlled by the organization. The visitor supplies the message, their name, and perhaps a reply address. They shouldn’t get to decide where the server sends the resulting email.

If they can, you’ve built something surprisingly close to a mail relay.

And because the application’s legitimate mail infrastructure is doing the sending, SPF and DKIM aren’t going to save you. They can actually make the unwanted messages look more legitimate because, technically, they really were sent by authorized infrastructure.

**There was no meaningful send-rate ceiling.**

No useful per-source limit. No per-address limit. No global threshold saying, “Something is obviously wrong; stop sending.”

That meant the application could keep doing exactly what it had been asked to do.

Thousands of times.

There was no sophisticated zero-day here. No movie-scene intrusion. No brilliant exploit chain.

Just an old capability whose assumptions had never been revisited.

That’s what made it interesting.

## The fix, in the order we did it

First, **stop the sending**.

We blocked access to the affected path at the reverse proxy before trying to make the application code beautiful. Every additional message was another tiny withdrawal from the domain’s reputation.

Then we dealt with the outbound queue.

The remaining queued messages were reviewed, and the abusive mail was removed before it could continue generating deliveries, bounces, and complaints after the endpoint itself had been shut down.

Next came credentials.

We had no strong evidence that the sending credentials themselves had leaked, but we rotated them anyway. It was cheap insurance and eliminated one unanswered question from the incident.

Then we rewrote the send path.

The recipient became a fixed server-side value.

User input could appear in the message body and, after validation, in the reply-to field. It could not decide where the server delivered mail.

We also added rate limits at multiple levels rather than trusting one control: per source, per submitted identity, and a broader global ceiling designed to catch abnormal outbound volume.

Only after the sending had stopped, the root cause had been addressed, and outbound volume looked normal again did the reputation work begin.

The affected sending infrastructure cleared the relevant reputation listing within several days of remediation and the appropriate delisting process.

Not instantly.

But that wasn’t the goal.

The goal was to make sure that once it cleared, we weren’t going straight back onto it.

## Making the next attempt boring

Closing one vulnerable endpoint isn’t the same thing as hardening an application.

The useful question was, what happens when somebody tries this again?

Because somebody will.

Public endpoints get scanned, catalogued, and revisited. The objective isn’t to create a contact form that no automated system could possibly abuse. That’s an unrealistic standard.

The objective is to make abuse expensive, slow, visible, and unrewarding.

We added a honeypot field and submission timing checks. They’re simple controls, but they filter a surprising amount of low-effort automation without asking every legitimate visitor to identify traffic lights.

We tightened request validation around the endpoint.

We separated sending identities so that a problem with one class of email couldn’t automatically destroy the reputation of everything else. Transactional messages such as password resets and invoices no longer had to share quite so much blast radius with lower-trust application mail.

DMARC reporting became something we actually watched rather than something that merely existed in DNS.

And, most importantly, we added outbound-volume alerting.

Looking back, that was the embarrassingly obvious missing piece.

If the application normally sends a predictable number of messages and suddenly starts sending several times that amount, somebody should know.

Not two weeks later.

Within an hour.

A blocklist is a terrible monitoring system. By the time somebody else has accumulated enough evidence to tell you that your infrastructure is sending spam, you’ve already lost.

We also added structured logging around outbound messages: request identifier, source, endpoint, recipient, and timestamp.

Reconstructing this incident from separate log streams took several hours.

With that information connected from the beginning, the interesting part of the investigation probably would have taken minutes.

## The part I keep coming back to

Legacy systems don’t always fail because somebody discovers one spectacular vulnerability.

Sometimes they fail because of a completely reasonable feature.

Ten years ago, somebody needed a website to send an email when a visitor filled out a form. They built it. It worked. The ticket was closed.

Years passed.

The internet around that feature changed. Automation got cheaper. Attackers started looking for different things. The application accumulated infrastructure and reputation that suddenly made an old capability more valuable to abuse.

But the original assumption stayed frozen in place.

That’s the lesson I took from this one.

The ability to send email isn’t just a utility function.

It’s a privilege.

Every message carries some piece of your domain’s reputation with it. If an unauthenticated internet user can cause your infrastructure to emit one, you’ve effectively handed that user a tiny piece of that reputation.

Maybe that’s acceptable.

But you should know you’ve done it.

So if you’re responsible for an application old enough to contain features nobody has seriously looked at in years, there’s a fairly boring audit that’s worth doing.

Find every place the application sends something.

Then ask three questions:

_Who can trigger this?_

_How often can they trigger it?_

_Who decides where it goes?_

For this client, the uncomfortable answer was essentially “anyone, as often as they wanted, with too much influence over the destination.”

The immediate incident took about three business days to contain, remediate, and move into reputation recovery.

The code change wasn’t the difficult part.

Realizing that a forgotten contact form had effectively become part of the company’s email infrastructure was.
