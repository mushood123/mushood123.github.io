---
title: "CustomBot"
tagline: "Configure, embed, converse: an AI advisor widget for any website."
category: "AI & LLM"
type: "Web app, AI SaaS"
order: 2
cover: /assets/images/projects/custombot/01-cover.webp
coverAlt: "CustomBot console on a desktop screen, with widget settings beside a live preview"
live: https://www.custombot.store/
caseStudy: https://www.axentra.dev/case-study/custombot
---

CustomBot (advisorAI) is a multi-tenant SaaS that puts an AI advisor on any website. The site owner sets the brand, personality, FAQs and opening questions in a console, with a live preview beside the settings and no deploy step.

## The challenge

Businesses want an assistant that answers from their own content, but building one means wiring up document indexing, language models, voice and per-customer data isolation. The goal was to make that a single script tag.

## What it does

- **Console with live preview.** Brand, personality, FAQs and opening questions are edited next to a live preview.
- **Answers from your documents.** Documents of up to 20 MB each are indexed, and the advisor answers from them using RAG.
- **One-line install.** The whole integration is one script tag containing a widget id.
- **Text and live voice.** Visitors can type, or start a live voice call, inside the same conversation.
- **Multi-tenant by design.** Each widget has its own identity mode and allowed origins, and tenants' data is kept isolated.

![Three views of the CustomBot widget: the opening message, a conversation and the FAQ list](/assets/images/projects/custombot/02-branded-widget.webp "The widget at opening, mid-conversation and in its FAQs")

## How it was built

The Axentra team designed a RAG architecture that works with hosted and self-hosted LLMs, keeping each tenant's data and allowed origins separate. Indexing, retrieval, voice and isolation all sit behind the widget id, so the owner only makes decisions about content and brand. Docker and GitHub Actions are behind each release.

![Green speech bubble with a voice waveform and a code symbol, titled One embed, real conversations](/assets/images/projects/custombot/03-voice-and-text.webp "One embed covers both text and voice")

## Results

A site owner can upload documents, set the brand and personality, check the result in a live preview and add the advisor with one script tag. Visitors get answers drawn from the owner's own content, by text or by voice.

## Technologies

React / Next.js, FastAPI, RAG with hosted and self-hosted LLMs, FAISS / Qdrant / Weaviate, Supabase (PostgreSQL), Azure Blob Storage, Docker, GitHub Actions.
