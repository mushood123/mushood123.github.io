---
title: "Marshal"
tagline: "Evidence-backed drafting for construction project documents."
category: "AI & LLM"
type: "Web app, AI SaaS"
order: 5
cover: /assets/images/projects/marshal/01-cover.webp
coverAlt: "Marshal sign-in screen on a laptop, surrounded by construction drawings"
live: https://app.marshaltech.us
caseStudy: https://www.axentra.dev/case-study/marshal
---

Marshal turns a construction company's past project documents into an evidence-backed context graph, then completes new deliverables, such as a monthly report, section by section from that precedent. Every claim is traceable to its source document and page.

## The challenge

Project knowledge is locked in past reports, RFIs, change orders and schedules. Generic chatbots cannot reliably complete a deliverable from it, and reviewer corrections are normally lost. Writing a monthly report by hand means re-reading prior months to pull cost, schedule, risk and change items together.

## What it does

- **Cited chat drafting.** Marshal fills a template or writes from an outline section by section, citing its sources, with versions and DOCX or PDF download.
- **Vault and intelligence map.** Upload PDF, DOCX, XLSX, TXT or MD files, then explore a company-wide or per-project map with real evidence behind every dot.
- **Review that learns.** Reviewers accept, edit or reject each section with a reason, and corrections become reusable company context.
- **Evidence check.** Each claim is marked supported, unsupported or mismatched on numbers, so weak statements are flagged before sign-off.

![Construction report with a network of linked points rising from it, titled From documents to knowledge](/assets/images/projects/marshal/02-knowledge-graph.webp "Past documents become a graph of sourced facts")

## How it was built

The Axentra team designed a context graph in which every fact points to a source span. Documents are parsed into sentence-level spans, and facts that do not cite a source are dropped. Retrieval scores each section against seven signals, and one model call writes each section. The model writes; the graph and the reviewers decide what it can rely on.

![Lines linking passages in a stack of source documents to a new draft, titled Draft with evidence](/assets/images/projects/marshal/03-evidence-backed-drafting.webp "Each claim in a draft links back to its source")

## Results

Project teams can draft a new deliverable from their own past documents and trace each claim to its source. Weak statements are flagged before sign-off, and reviewer corrections become context for the next draft.

## Technologies

Next.js / React, TypeScript and Tailwind, Python and FastAPI, PostgreSQL, Qdrant, S3-compatible storage, OpenAI structured outputs, AWS, nginx and systemd.
