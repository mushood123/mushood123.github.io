# Mushood — personal portfolio

The site at [mushood.axentra.dev](https://mushood.axentra.dev/): Khawaja Muhammad Mushood, Senior AI Engineer and founder of [Axentra](https://axentra.dev/). Plain HTML, CSS and JavaScript, built by one Node script and hosted on GitHub Pages.

- [DESIGN.md](DESIGN.md): the design system and its rules
- [PRODUCT.md](PRODUCT.md): who the site is for and the facts it may state

## Run it

Needs Node.js 22 or later, and Python 3 for the local server.

```bash
npm install
npm run dev      # build, then serve http://localhost:8000
npm run check    # links, headings, metadata, structured data, sitemap
```

Pushing to `master` builds, checks and deploys the site. Pull requests are built and checked, not deployed.

## Pages

| URL                  | Template         | Content from                            |
| -------------------- | ---------------- | --------------------------------------- |
| `/`                  | `home.html`      | the template, plus the sources below    |
| `/resume/`           | `resume.html`    | `content/profile.json`                  |
| `/portfolio/`        | `portfolio.html` | `content/projects/*.md`                 |
| `/portfolio/<slug>/` | `project.html`   | one project file                        |
| `/blog/`             | `blog.html`      | `content/blog/*.md`                     |
| `/blog/<slug>/`      | `post.html`      | one post file                           |
| `/404.html`          | `404.html`       | the template                            |

`scripts/build.mjs` puts each template inside `scripts/templates/layout.html` and writes the result to `_site/`, along with `sitemap.xml`, `feed.xml` and `llms.txt`. Nothing generated is committed.

The site used to be tabs on one page. `/#resume`, `/#portfolio`, `/#blog` and `/#blog/2` still work: a script in the homepage's `<head>` sends them to the new pages.

## Structure

```
├── content/
│   ├── blog/                  # posts, one Markdown file each
│   ├── projects/              # projects, one Markdown file each
│   └── profile.json           # roles, education, certificates, skills
├── assets/
│   ├── css/style.css          # tokens, shared components, home and list pages
│   ├── css/article.css        # post and project pages
│   ├── js/script.js           # header, menu, project filters, contact form, chat
│   ├── js/article.js          # copy buttons on code blocks
│   ├── fonts/                 # self-hosted, SIL OFL 1.1
│   └── images/
├── scripts/
│   ├── build.mjs              # builds _site/
│   ├── schemas.mjs            # structured data
│   ├── check.mjs              # fails the build on broken output
│   └── templates/
└── .github/workflows/deploy.yml
```

## Change the resume

Edit `content/profile.json`. It feeds the resume page, the homepage's experience section and the structured data. In a role, `summary` is the short text on the homepage and `description` the full text on the resume. Update the matching lines in `llms.txt`, which is written by hand outside its generated blocks.

## Add a project

Create `content/projects/<slug>.md`; it is published at `/portfolio/<slug>/`. Put its images in `assets/images/projects/<slug>/`. All fields are required:

| Field       | Meaning                                                        |
| ----------- | -------------------------------------------------------------- |
| `title`     | Project name                                                   |
| `tagline`   | One line, shown in lists and under the title                   |
| `category`  | Filter it belongs to, from `PROJECT_CATEGORIES` in `build.mjs` |
| `type`      | Kind of product, e.g. `Web app, AI SaaS`                       |
| `order`     | Position in the list, starting at 1                            |
| `cover`     | List, page and social image, WebP                              |
| `coverAlt`  | Alt text for the cover on the project page                     |
| `live`      | URL of the live site                                           |
| `caseStudy` | URL of the Axentra case study                                  |

Each cover needs an 800px copy beside it, used wherever the cover is not shown full width. The build fails without it:

```bash
cwebp -q 80 -resize 800 0 01-cover.webp -o 01-cover-800.webp
```

The body follows the same rules as a post. Its first paragraph is the search description. The three projects with covers on the homepage are `FEATURED_PROJECTS` in `build.mjs`.

`portrait-360.webp`, `portrait-640.webp` and `portrait-face.webp` are crops of `assets/images/mushood.png`, and `social.png` is a rendered layout that uses the same portrait. Replace them together if the portrait changes.

## Write a post

Create `content/blog/my-post-title.md`. The file name becomes the URL: `/blog/my-post-title/`.

```markdown
---
title: "My post title"
date: 2027-01-15
category: "Node.js"
---

The first paragraph is used as the excerpt.
```

| Field      | Required | Meaning                                              |
| ---------- | -------- | ---------------------------------------------------- |
| `title`    | yes      | Page and list title                                  |
| `date`     | yes      | Publish date, used for ordering                      |
| `category` | no       | Label in lists (default `Engineering`)               |
| `excerpt`  | no       | Search description                                   |
| `cover`    | no       | Social image, e.g. `/assets/images/blog/…`           |
| `updated`  | no       | Last edit date, used in the sitemap                  |
| `medium`   | no       | URL of a Medium copy; shows "Also on Medium"         |
| `draft`    | no       | `true` keeps the post out of the built site          |

- Start headings at `##`; the title is already the page's `<h1>`.
- Give code blocks a language (` ```bash `). An unknown language fails the build.
- Put images in `assets/images/blog/<slug>/` and link them from the root. A quoted title becomes a caption: `![alt text](/assets/images/blog/<slug>/1.webp "Caption")`.
- Raw HTML is not rendered.

## Services

- **Contact form:** posts to [Formspree](https://formspree.io/).
- **Chat assistant:** calls a separate backend; its address is `CHAT_API_URL` in `assets/js/script.js`. The facts it answers from live in that backend, not here.
- **Analytics:** Cloudflare Web Analytics, no cookies.

## Contact

khawaja.muhammad.mushood@gmail.com · [LinkedIn](https://www.linkedin.com/in/khawaja-muhammad-mushood/) · [GitHub](https://github.com/mushood123) · [Medium](https://medium.com/@khawaja.muhammad.mushood)
