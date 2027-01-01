---
title: "AITube"
tagline: "A video platform where every video is AI-generated."
category: "Consumer apps"
type: "Mobile & web app"
order: 1
cover: /assets/images/projects/aitube/01-cover.webp
coverAlt: "AITube home feed on a laptop, with video categories and AI model tags"
live: https://aitube.app/
caseStudy: https://www.axentra.dev/case-study/aitube
---

AITube is a YouTube-style consumer platform built around AI video. A free generator turns text or scripts into video, and people can also upload videos made elsewhere. Each video is tagged with the model behind it, such as Veo 3, Seedance, Kling, CapCut or Grok.

## The challenge

AI video tools are scattered across many models and apps, with no single place to watch, share and compete with what people make. The goal was one platform for creating, discovering and monetizing AI-generated video, on web, Android and iOS.

## What it does

- **Browse and watch.** A feed with about 40 categories, plus Shorts, channels, likes and comments.
- **Generate and upload.** A free generator turns text or scripts into video, and creators can bring in videos made with other tools.
- **Prompt Battles.** Contests for creators, with a wallet, referrals and a credits store.
- **Monetize and promote.** Creators can earn from their videos and pay to boost them.

![AITube video feed with two videos enlarged to show their Sora and Boosted labels](/assets/images/projects/aitube/02-content-discovery.webp "Each video in the feed shows the model that made it")

## How it was built

The Axentra team planned one backend for web, Android and iOS, with video stored on S3 and delivered through CloudFront. The AI model is treated as part of the content: every video carries its model tag, whether it was generated on AITube or uploaded, so people can compare what each model produces.

![Film strip of AI-generated scenes with a play button, titled Create with AI](/assets/images/projects/aitube/03-ai-creation.webp "The generator turns text or scripts into video")

## Results

Creators have one place to make, publish and earn from AI video. Viewers can see which model made each video and follow channels, Shorts and Prompt Battles without switching apps. A public RSS feed keeps the catalog open to AI crawlers.

## Technologies

React.js / Next.js, React Native, Python, FastAPI, Prisma, PostgreSQL, AWS CloudFront and S3, Cloudinary.
