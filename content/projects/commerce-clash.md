---
title: "Commerce Clash"
tagline: "A gamified classroom built directly into Zoom."
category: "Education"
type: "Web app, education platform"
order: 4
cover: /assets/images/projects/commerce-clash/01-cover.webp
coverAlt: "Commerce Clash sign-in screen on a desktop monitor, beside a gold chess rook"
live: https://app.commerceclash.com/
caseStudy: https://www.axentra.dev/case-study/commerce-clash
---

Commerce Clash is a gamified, real-time classroom built into Zoom with the Zoom Meeting SDK. Students and teachers register and take part in interactive, game-based learning during live sessions.

## The challenge

Standard video calls make it hard to keep students engaged and to give instant feedback. The goal was to turn ordinary Zoom meetings into interactive, collaborative learning environments without leaving Zoom.

## What it does

- **Role-based dashboards.** Teachers manage classes, approve or deny student actions and track progress, while students see their own skills and progress.
- **XP, skills and perks.** Students develop skills, earn XP, unlock perks and receive instant feedback.
- **Real-time sync.** Supabase handles authentication, data persistence and live updates, so every participant sees changes as they happen.
- **Inside Zoom.** The Zoom Meeting SDK (Component View) embeds the experience directly in the live session.

![Gold chess pieces on a desk, titled Learning through competition](/assets/images/projects/commerce-clash/02-competitive-learning.webp "Game mechanics carry the lesson")

## How it was built

The Axentra team designed the experience around the Zoom Meeting SDK, with Supabase keeping every participant's view in sync. The meeting stays at the center and each role sees only the controls it needs, so classes do not have to move to a new tool. Services are packaged with Docker.

![Gold medals and a knight shield on a podium, titled Skills, XP and perks](/assets/images/projects/commerce-clash/03-skills-xp-perks.webp "Students earn XP and unlock perks as they go")

## Results

Teachers can run a game-based class without leaving Zoom. They approve or deny student actions and track progress live, while students earn XP, unlock perks and see feedback as it happens.

## Technologies

React, Vite and TypeScript, TailwindCSS and shadcn/ui, NestJS, Prisma, Supabase (PostgreSQL, Auth, Realtime), Zoom Meeting SDK, WebSockets, Docker.
