---
title: "Voyaige AI"
tagline: "A travel OS for discovery, one-click booking, trip management, and live AI copilot execution."
category: "AI & LLM"
type: "Web app, AI travel platform"
order: 6
cover: /assets/images/projects/voyaige-ai/01-cover.webp
coverAlt: "Voyaige AI planning chat on a desktop screen, asking Where to next"
live: https://dev-voyiage-ai.vercel.app/
caseStudy: https://www.axentra.dev/case-study/voyaige-ai
---

Voyaige AI brings travel planning, booking and trip management into one product. A chat learns the traveller's style and builds itineraries, bookings take one click, and a live copilot helps when plans change. The product is currently in beta.

## The challenge

Planning a trip normally means juggling separate tools for inspiration, itineraries, bookings and day-of changes. Voyaige AI keeps the whole journey in one place. Bookings are never made automatically: each one needs an explicit confirmation.

## What it does

- **AI planning chat.** A streaming chat learns the traveller's style, using OpenAI embeddings and pgvector to retrieve preferences, and builds itineraries on a map.
- **One-click booking.** Activities, cars, flights and stays go through one basket and checkout, with Stripe payment and confirmation.
- **Trip organizer.** Trips are organized into days and activities, with a list view and a detail page for each trip.
- **Live AI copilot.** It suggests dining, routing, weather-aware changes, ideas for free hours and alternatives when something sells out.

![Voyaige AI explore page, with places to visit beside a map of New York](/assets/images/projects/voyaige-ai/02-explore.webp "Explore places on a map and add them to a trip")

## How it was built

The Axentra team designed a modular backend of 22 modules behind Next.js Server Actions and proxy routes, so the browser never calls it directly, and tokens live in an encrypted httpOnly cookie. Chat is streamed to the browser as it is written. AI does the searching and re-planning, and people make the decisions.

![Travel photos and a route drawn on a paper map, titled Plan the whole journey](/assets/images/projects/voyaige-ai/03-trip-planning.webp "Planning, booking and day-of changes in one place")

## Results

In the beta, travellers can plan a trip in chat, see it on a map, book each part through one checkout and manage it day by day. When something sells out or the weather turns, the copilot suggests alternatives in the same place.

## Technologies

Next.js / React, TypeScript and Tailwind, Node and Express, Prisma and PostgreSQL, Redis, Anthropic Claude and OpenAI, Stripe, AWS.
