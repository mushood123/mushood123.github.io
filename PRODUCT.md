# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary:** founders, product owners and hiring managers deciding whether to work with Khawaja Muhammad Mushood, directly or through Axentra. They arrive from a referral, LinkedIn, Axentra or a search result, and want to see shipped work and a way to get in touch.
- **Secondary:** developers who land on an article from search and may want to know who wrote it.
- **Secondary:** search engines and AI assistants that index or summarise his work.

## Product Purpose

The personal site of Khawaja Muhammad Mushood, Senior AI Engineer and founder of Axentra. It shows what he has built, where he has worked and what he writes, and makes it easy to contact him. It succeeds when a visitor can see real work on the first screen and reach him in one step.

## Positioning

The engineer behind the agency: products shipped by the Axentra team, plus first-hand engineering writing with the working code in it.

## Operating Context

- Static site on GitHub Pages at mushood.axentra.dev, deployed by GitHub Actions from `master`.
- Posts and projects are Markdown files in `content/`; everything derived from them is generated at build time.
- Axentra's own site is www.axentra.dev. Projects link to their Axentra case studies.

## Capabilities and Constraints

- Plain HTML, CSS and JavaScript with a Node build script. No framework.
- The contact form posts to Formspree. The chat assistant calls a separate backend he wrote.
- Every existing article and project URL must keep working.
- The portfolio projects were built by the team at Axentra and must be credited that way.

## Brand Commitments

- Shares Axentra's visual identity (confirmed 2027-01-02): its palette, type and component language, light theme only.
- It is a personal site, not an Axentra page. His name leads; the Axentra mark only refers to the agency.
- Voice: first person, plain and specific. Describes work done, not superlatives.

## Evidence on Hand

- 8 projects with covers, screenshots, live links and case studies (`content/projects/`, `assets/images/projects/`).
- 33 published articles (`content/blog/`).
- Four roles, one degree and 16 certificates with verification links.
- An illustrated portrait (`assets/images/mushood.png`).
- There are no testimonials, client quotes, usage figures or business results. Do not invent any.

## Product Principles

1. Show the work before describing it.
2. Every claim is a fact he can back up.
3. Contact is always one step away.
4. Articles are for reading; nothing competes with the text.
5. It works without JavaScript, on a slow phone.

## Accessibility & Inclusion

WCAG 2.2 AA, including reduced motion and keyboard use.
