#!/usr/bin/env node
/**
 * Builds the deployable site into _site/.
 *
 *   npm run build
 *
 * content/blog/*.md is the only source of blog posts, content/projects/*.md of
 * portfolio projects and content/profile.json of roles, certificates and skills.
 * Every page is scripts/templates/layout.html around one body template. All of
 * it, with llms.txt, sitemap.xml and feed.xml, is generated here and never
 * committed.
 */

import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync, cpSync, existsSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import MarkdownIt from "markdown-it";
import hljs from "highlight.js";
import {
  AUTHOR, SITE_URL, absolute, blogSchema, breadcrumbSchema, experienceSchema, personSchema, portfolioSchema, postSchema,
  profilePageSchema, projectSchema, websiteSchema,
} from "./schemas.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "_site");
const CONTENT = join(ROOT, "content", "blog");
const PROJECTS = join(ROOT, "content", "projects");
const EXCERPT_MAX = 200;
const WORDS_PER_MINUTE = 220;
/** Projects shown with their cover on the homepage, in this order. The rest are listed by name. */
const FEATURED_PROJECTS = ["custombot", "aitube", "voyaige-ai"];
/** Posts listed on the homepage under the latest one. */
const RECENT_POSTS = 4;
const SOCIAL_IMAGE = "/assets/images/social.png";
/** Filters on the Portfolio page, in this order. Every project must use one. */
const PROJECT_CATEGORIES = ["AI & LLM", "Consumer apps", "SaaS & marketing", "Education", "Corporate websites"];

/** Published as-is. Anything not listed here (and not generated) stays private to the repo. */
const STATIC_FILES = ["assets", "robots.txt", "CNAME", "BingSiteAuth.xml", "google1a6ee1d70bb049f0.html"];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Titles and excerpts land in llms.txt as markdown link text. */
const escapeMarkdown = (value) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/([\\[\]])/g, "\\$1");

const decodeEntities = (value) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const collapse = (value) => value.replace(/\s+/g, " ").trim();

const formatDate = (date) => `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;

const isoDate = (date) => date.toISOString().slice(0, 10);

/** `<` is escaped so post text can never close the script element. */
const jsonLd = (schema) =>
  `<script type="application/ld+json">\n${JSON.stringify(schema, null, 2).replace(/</g, "\\u003c")}\n</script>`;

/**
 * Text goes in through a replacer function: in a replacement *string*, a `$1`
 * inside a post (SQL placeholders, say) is expanded as a capture group.
 */
const replaceBlock = (text, marker, body, file) => {
  const pattern = new RegExp(`(<!-- ${marker}:START -->)[\\s\\S]*?(<!-- ${marker}:END -->)`);
  if (!pattern.test(text)) throw new Error(`Missing ${marker} markers in ${file}`);
  return text.replace(pattern, (_, start, end) => `${start}\n${body}\n${end}`);
};

const fill = (template, values) =>
  template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`Template placeholder {{${key}}} has no value`);
    return values[key];
  });

/** Intrinsic pixel size from the file header (PNG, WebP, JPEG). */
const imageSize = (file) => {
  const buffer = readFileSync(file);

  if (buffer.length > 24 && buffer.readUInt32BE(0) === 0x89504e47) {
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }

  if (buffer.length > 30 && buffer.toString("ascii", 0, 4) === "RIFF") {
    const chunk = buffer.toString("ascii", 12, 16);
    if (chunk === "VP8 ") {
      return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === "VP8L") {
      const bits = buffer.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8X") {
      return { width: buffer.readUIntLE(24, 3) + 1, height: buffer.readUIntLE(27, 3) + 1 };
    }
  }

  if (buffer.length > 4 && buffer.readUInt16BE(0) === 0xffd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
      }
      offset += 2 + buffer.readUInt16BE(offset + 2);
    }
  }

  return null;
};

/** width/height attributes, so the layout does not jump as images arrive. */
const sizeAttrs = (path, source) => {
  if (!path.startsWith("/")) return "";
  const file = join(ROOT, path);
  if (!existsSync(file)) throw new Error(`${source}: image not found: ${path}`);
  const size = imageSize(file);
  return size ? ` width="${size.width}" height="${size.height}"` : "";
};

const markdown = new MarkdownIt({
  html: false,
  highlight: (code, language) => {
    if (language && !hljs.getLanguage(language)) throw new Error(`Unknown code language "${language}"`);
    const body = language ? hljs.highlight(code, { language }).value : escapeHtml(code);
    return `<pre tabindex="0"><code class="hljs">${body}</code></pre>\n`;
  },
});

/** A paragraph holding a single image becomes a figure; the image title is its caption. */
markdown.core.ruler.after("inline", "figure", (state) => {
  const { tokens } = state;
  for (let i = 1; i < tokens.length - 1; i += 1) {
    const children = tokens[i].children;
    if (tokens[i].type === "inline" && tokens[i - 1].type === "paragraph_open" && children.length === 1 && children[0].type === "image") {
      tokens[i - 1].tag = tokens[i + 1].tag = "figure";
      children[0].meta = { figure: true };
    }
  }
});

markdown.renderer.rules.image = (tokens, index, options, env, self) => {
  const token = tokens[index];
  const src = token.attrGet("src");
  const alt = self.renderInlineAsText(token.children, options, env);
  const caption = token.attrGet("title");
  const image = `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy"${sizeAttrs(src, env.source)}>`;
  return token.meta?.figure && caption ? `${image}<figcaption>${escapeHtml(caption)}</figcaption>` : image;
};

/** An article that opens on a heading is opening on its subtitle: set it as the intro, not as a section. */
markdown.core.ruler.after("inline", "standfirst", ({ tokens }) => {
  if (tokens[0]?.type !== "heading_open") return;
  tokens[0].tag = tokens[2].tag = "p";
  tokens[0].attrSet("class", "post-standfirst");
});

/** Wide tables scroll inside their own focusable box, so the keyboard can reach all of them. */
markdown.renderer.rules.table_open = () => '<div class="table-scroll" role="region" aria-label="Table" tabindex="0">\n<table>\n';
markdown.renderer.rules.table_close = () => "</table>\n</div>\n";

const buildExcerpt = (html) => {
  const blocks = [...html.matchAll(/<p>([\s\S]*?)<\/p>/g)]
    .map((match) => collapse(decodeEntities(match[1].replace(/<[^>]+>/g, ""))))
    .filter((text) => text.length > 30);

  // A lead-in ending in ":" only makes sense with whatever follows it.
  let text = blocks[0] ?? "";
  for (let i = 1; i < blocks.length && text.endsWith(":") && text.length < EXCERPT_MAX; i += 1) {
    text = `${text} ${blocks[i]}`;
  }

  if (text.length <= EXCERPT_MAX) return text;

  const clipped = text.slice(0, EXCERPT_MAX);
  const boundary = clipped.lastIndexOf(" ");
  return `${clipped.slice(0, boundary > 0 ? boundary : EXCERPT_MAX).replace(/[,.;:—-]+$/, "")}…`;
};

const toDate = (value, field, source) => {
  const date = value instanceof Date ? value : new Date(value ?? NaN);
  if (Number.isNaN(date.getTime())) throw new Error(`${source}: missing or invalid "${field}"`);
  return date;
};

const slugOf = (name) => {
  const slug = basename(name, ".md");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error(`${name}: use lowercase-words-with-hyphens.md`);
  return slug;
};

const loadPosts = () =>
  readdirSync(CONTENT)
    .filter((name) => name.endsWith(".md"))
    .map((name) => {
      const { data, content } = matter(readFileSync(join(CONTENT, name), "utf8"));
      const slug = slugOf(name);
      if (data.draft) return null;
      if (!data.title) throw new Error(`${name}: missing "title"`);

      const date = toDate(data.date, "date", name);
      const html = markdown.render(content, { source: name });

      return {
        slug,
        path: `/blog/${slug}/`,
        url: `${SITE_URL}/blog/${slug}/`,
        title: String(data.title),
        date,
        updated: data.updated ? toDate(data.updated, "updated", name) : date,
        category: data.category ?? "Engineering",
        excerpt: data.excerpt ?? buildExcerpt(html),
        cover: data.cover ?? null,
        medium: data.medium ?? null,
        minutes: Math.max(1, Math.round(content.split(/\s+/).length / WORDS_PER_MINUTE)),
        html,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.date - a.date || a.title.localeCompare(b.title));

const PROJECT_FIELDS = ["title", "tagline", "category", "type", "order", "cover", "coverAlt", "live", "caseStudy"];

const loadProjects = () =>
  readdirSync(PROJECTS)
    .filter((name) => name.endsWith(".md"))
    .map((name) => {
      const { data, content } = matter(readFileSync(join(PROJECTS, name), "utf8"));
      const slug = slugOf(name);
      for (const field of PROJECT_FIELDS) if (!data[field]) throw new Error(`${name}: missing "${field}"`);
      if (!PROJECT_CATEGORIES.includes(data.category)) throw new Error(`${name}: unknown category "${data.category}"`);

      const html = markdown.render(content, { source: name });
      return {
        ...data,
        slug,
        path: `/portfolio/${slug}/`,
        url: `${SITE_URL}/portfolio/${slug}/`,
        excerpt: buildExcerpt(html),
        html,
      };
    })
    .sort((a, b) => a.order - b.order);

const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

/** An 800px copy of a cover, used wherever it is not shown full width. */
const smallCover = (cover) => cover.replace(/\.webp$/, "-800.webp");

const coverImage = (project, { sizes, lazy = true }) => {
  const small = smallCover(project.cover);
  const size = imageSize(join(ROOT, project.cover));
  return `<img src="${escapeHtml(small)}" srcset="${escapeHtml(small)} 800w, ${escapeHtml(project.cover)} ${size.width}w" sizes="${sizes}" alt=""${lazy ? ' loading="lazy"' : ""}${sizeAttrs(small, project.slug)} style="view-transition-name: cover-${project.slug}">`;
};

/** `heading` is the level that fits the page the card is on. */
const renderProjectCard = (project, { heading, sizes, attributes = "", lazy }) => `            <li${attributes}>
              <a class="cover" href="${project.path}">
                <span class="cover-media">${coverImage(project, { sizes, lazy })}</span>
                <span class="cover-text">
                  <${heading}>${escapeHtml(project.title)}</${heading}>
                  <span class="cover-tagline">${escapeHtml(project.tagline)}</span>
                </span>
                ${icon("arrow")}
              </a>
            </li>`;

const renderProjectRow = (project) => `            <li>
              <a class="index-row" href="${project.path}">
                <h3>${escapeHtml(project.title)}</h3>
                <span class="index-row-text">${escapeHtml(project.tagline)}</span>
                ${icon("arrow")}
                <span class="index-row-media">${coverImage(project, { sizes: "250px" })}</span>
              </a>
            </li>`;

const renderFilters = (projects) =>
  ["All", ...PROJECT_CATEGORIES]
    .map((name, i) => {
      const count = i === 0 ? projects.length : projects.filter((project) => project.category === name).length;
      return count
        ? `            <li><button type="button" class="chip" data-filter-btn="${i === 0 ? "" : escapeHtml(name)}" aria-pressed="${i === 0}">${escapeHtml(name)} <span class="chip-count">${count}</span></button></li>`
        : "";
    })
    .join("\n");

const renderRole = (role, { heading, text }) => `            <li class="role">
              <p class="role-period">${escapeHtml(role.period)}</p>
              <div>
                <${heading}>${escapeHtml(role.title)}, <a href="${role.url}" target="_blank" rel="noopener noreferrer">${escapeHtml(role.company)}</a></${heading}>
                <p>${escapeHtml(text)}</p>
              </div>
            </li>`;

const renderCertificates = (groups) =>
  groups
    .map(
      (group) => `            <h3>${escapeHtml(group.name)}</h3>
            <ul class="certificates">
${group.items
  .map(
    (item) => `              <li>
                <a href="${item.url}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.name)}</a>
${item.issuer === group.name ? "" : `                <span class="certificate-issuer">${escapeHtml(item.issuer)}</span>\n`}                <span class="certificate-topics">${escapeHtml(item.topics)}</span>
              </li>`,
  )
  .join("\n")}
            </ul>`,
    )
    .join("\n");

const renderSkills = (groups) =>
  groups
    .map(
      (group) => `            <div class="skill-group">
              <h3>${escapeHtml(group.name)}</h3>
              <div>
${group.groups
  .map(({ name, items }) => `                <p>${name ? `<span class="skill-name">${escapeHtml(name)}</span> ` : ""}${escapeHtml(items.join(", "))}</p>`)
  .join("\n")}
              </div>
            </div>`,
    )
    .join("\n");

const postMeta = (post) =>
  `<span class="post-row-meta"><time datetime="${isoDate(post.date)}">${formatDate(post.date)}</time> <span>${escapeHtml(post.category)}</span></span>`;

const renderPostRow = (post) => `              <li>
                <a class="post-row" href="${post.path}">
                  <h3>${escapeHtml(post.title)}</h3>
                  ${postMeta(post)}
                </a>
              </li>`;

const renderLatestPost = (post) => `            <a class="latest-post" href="${post.path}">
              <h3>${escapeHtml(post.title)}</h3>
              <span class="latest-post-excerpt">${escapeHtml(post.excerpt)}</span>
              ${postMeta(post)}
            </a>`;

/** Posts are sorted newest first, so each year is one run. */
const renderPostsByYear = (posts) =>
  [...new Set(posts.map((post) => post.date.getUTCFullYear()))]
    .map(
      (year) => `          <section class="post-year" aria-labelledby="year-${year}">
            <h2 id="year-${year}">${year}</h2>
            <ul class="post-rows">
${posts.filter((post) => post.date.getUTCFullYear() === year).map(renderPostRow).join("\n")}
            </ul>
          </section>`,
    )
    .join("\n");

const renderPagerLink = (item, label, rel) =>
  item
    ? `<a class="post-pager-link" href="${item.path}" rel="${rel}"><span class="post-pager-label">${rel === "prev" ? `${icon("arrow")} ${label}` : `${label} ${icon("arrow")}`}</span> ${escapeHtml(item.title)}</a>`
    : "";

const NAV = [
  ["/portfolio/", "Work"],
  ["/resume/", "Resume"],
  ["/blog/", "Writing"],
  ["/#about", "About"],
  ["/#contact", "Contact"],
];

/** `aria-current` is "page" on the page itself and "true" on the pages beneath it. */
const renderNav = (path) =>
  NAV.map(([href, label]) => {
    const current = path === href ? ' aria-current="page"' : path.startsWith(href) ? ' aria-current="true"' : "";
    return `<li><a href="${href}"${current}>${label}</a></li>`;
  }).join("\n            ");

const write = (path, text) => {
  const file = join(OUT, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

const read = (path) => readFileSync(join(ROOT, path), "utf8");
const template = (name) => read(`scripts/templates/${name}`).trimEnd();

const layout = `${template("layout.html")}\n`;
const icons = template("icons.svg");
/** Indexed pages, in sitemap order. */
const sitemap = [];

/**
 * One page: the layout around a body template. `path` is its URL; a path ending
 * in .html (the 404) is not indexed.
 */
const writePage = ({ path, body, values = {}, title, socialTitle = title, description, image = SOCIAL_IMAGE, ogType = "website", meta = "", headScript = "", article = false, lastmod, schemas = [] }) => {
  const indexed = !path.endsWith(".html");
  const url = `${SITE_URL}${path}`;
  write(
    indexed ? join(path, "index.html") : path,
    fill(layout, {
      title: escapeHtml(title),
      socialTitle: escapeHtml(socialTitle),
      description: escapeHtml(description),
      url,
      image: escapeHtml(absolute(image)),
      ogType,
      meta,
      headScript,
      index: indexed
        ? `<link rel="canonical" href="${url}" />\n    <meta name="robots" content="index, follow" />`
        : '<meta name="robots" content="noindex" />',
      // every page but the articles opens on a cobalt field, which the header joins
      themeColor: article ? "#f1efe9" : "#2b36f5",
      headerState: article ? "" : " data-over",
      styles: article ? '<link rel="stylesheet" href="/assets/css/article.css" />' : "",
      scripts: article ? '<script src="/assets/js/article.js" defer></script>' : "",
      nav: renderNav(path),
      icons,
      schemas: schemas.map(jsonLd).join("\n"),
      main: fill(template(body), values),
    }),
  );
  if (indexed) sitemap.push({ loc: url, lastmod });
};

const renderSitemap = () => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemap
  .map(({ loc, lastmod }) => `  <url>\n    <loc>${loc}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ""}\n  </url>`)
  .join("\n")}
</urlset>
`;

const renderFeed = (posts) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${AUTHOR} — Engineering Blog</title>
    <link>${SITE_URL}/blog/</link>
    <description>Writing on backend, deployment, databases and AI engineering.</description>
    <language>en</language>
    <atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml" />
${posts
  .map(
    (post) => `    <item>
      <title>${escapeHtml(post.title)}</title>
      <link>${post.url}</link>
      <guid>${post.url}</guid>
      <pubDate>${post.date.toUTCString()}</pubDate>
      <category>${escapeHtml(post.category)}</category>
      <description>${escapeHtml(post.excerpt)}</description>
    </item>`,
  )
  .join("\n")}
  </channel>
</rss>
`;

const posts = loadPosts();
if (posts.length === 0) throw new Error("No posts found in content/blog — refusing to publish an empty blog");
const projects = loadProjects();
if (projects.length === 0) throw new Error("No projects found in content/projects — refusing to publish an empty portfolio");
const profile = JSON.parse(read("content/profile.json"));

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const name of STATIC_FILES) cpSync(join(ROOT, name), join(OUT, name), { recursive: true });

const newest = isoDate(new Date(Math.max(...posts.map((post) => post.updated))));
const featured = FEATURED_PROJECTS.map((slug) => {
  const project = projects.find((item) => item.slug === slug);
  if (!project) throw new Error(`FEATURED_PROJECTS: no project "${slug}"`);
  return project;
});

const HOME_DESCRIPTION =
  "Mushood is a Senior AI Engineer and founder of Axentra, crafting scalable web, mobile and AI products with React, Node.js & AI automation.";

writePage({
  path: "/",
  body: "home.html",
  title: "Mushood | Senior AI Engineer, Founder of Axentra",
  description: HOME_DESCRIPTION,
  lastmod: newest,
  meta: `<meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="Khawaja Muhammad Mushood, Senior AI Engineer, founder of Axentra" />
    <meta name="twitter:image:alt" content="Khawaja Muhammad Mushood, Senior AI Engineer, founder of Axentra" />
    <meta name="twitter:url" content="${SITE_URL}/" />
    <meta name="twitter:creator" content="@mushood" />
    <meta name="twitter:site" content="@mushood" />
    <meta name="keywords" content="Senior AI Engineer, AI Engineer, Founder of Axentra, Software Engineer, Full-stack Developer, React Developer, Node.js Developer, Mobile Developer, React Native, TypeScript, PostgreSQL, AWS, Mushood, Khawaja Muhammad Mushood, Web Development, AI Automation" />`,
  headScript: `<script>
      // Resume, Portfolio and Blog used to be tabs at /#resume, /#portfolio, /#blog and /#blog/2.
      (function () {
        var tab = /^#(resume|portfolio|blog)(\\/\\d+)?$/i.exec(location.hash);
        if (tab) location.replace("/" + tab[1].toLowerCase() + "/");
      })();
    </script>`,
  schemas: [personSchema(profile), websiteSchema(HOME_DESCRIPTION), profilePageSchema(), breadcrumbSchema()],
  values: {
    featured: featured
      .map((project) => renderProjectCard(project, { heading: "h3", sizes: "(min-width: 1440px) 419px, (min-width: 768px) 31vw, 92vw", lazy: false }))
      .join("\n"),
    moreProjects: projects.filter((project) => !featured.includes(project)).map(renderProjectRow).join("\n"),
    roles: profile.experience.map((role) => renderRole(role, { heading: "h3", text: role.summary })).join("\n"),
    latestPost: renderLatestPost(posts[0]),
    recentPosts: posts.slice(1, 1 + RECENT_POSTS).map(renderPostRow).join("\n"),
    postCount: String(posts.length),
  },
});

writePage({
  path: "/resume/",
  body: "resume.html",
  title: "Resume | Mushood, Senior AI Engineer",
  description:
    "Resume of Khawaja Muhammad Mushood, Senior AI Engineer and founder of Axentra: experience at Axentra, Texagon, Code To Kloud and Arbisoft, education, certifications and technical skills.",
  schemas: [experienceSchema(profile.experience), breadcrumbSchema(["Resume", "/resume/"])],
  values: {
    roles: profile.experience.map((role) => renderRole(role, { heading: "h3", text: role.description })).join("\n"),
    school: escapeHtml(profile.education.school),
    schoolPeriod: escapeHtml(profile.education.period),
    degree: escapeHtml(profile.education.degree),
    schoolText: escapeHtml(profile.education.description),
    certificates: renderCertificates(profile.certifications),
    skills: renderSkills(profile.skills),
  },
});

writePage({
  path: "/portfolio/",
  body: "portfolio.html",
  title: "Portfolio | Mushood, Senior AI Engineer",
  description: `${projects.length} web, mobile and AI products built by the team at Axentra, including ${projects.slice(0, 3).map((project) => project.title).join(", ")}.`,
  schemas: [portfolioSchema(projects), breadcrumbSchema(["Portfolio", "/portfolio/"])],
  values: {
    filters: renderFilters(projects),
    count: String(projects.length),
    projects: projects
      .map((project, i) =>
        renderProjectCard(project, {
          heading: "h2",
          sizes: "(min-width: 1440px) 644px, (min-width: 768px) 46vw, 92vw",
          attributes: ` data-filter-item="${escapeHtml(project.category)}"`,
          lazy: i > 1,
        }),
      )
      .join("\n"),
  },
});

writePage({
  path: "/blog/",
  body: "blog.html",
  title: "Blog | Mushood, Senior AI Engineer",
  description: "Articles by Khawaja Muhammad Mushood on backend, deployment, databases and AI engineering.",
  lastmod: newest,
  schemas: [blogSchema(posts), breadcrumbSchema(["Blog", "/blog/"])],
  values: { years: renderPostsByYear(posts) },
});

posts.forEach((post, i) => {
  writePage({
    path: post.path,
    body: "post.html",
    article: true,
    title: `${post.title} | Mushood`,
    socialTitle: post.title,
    description: post.excerpt,
    image: post.cover ?? SOCIAL_IMAGE,
    ogType: "article",
    meta: `<meta property="article:published_time" content="${isoDate(post.date)}" />
    <meta property="article:modified_time" content="${isoDate(post.updated)}" />`,
    lastmod: isoDate(post.updated),
    schemas: [postSchema(post), breadcrumbSchema(["Blog", "/blog/"], [post.title, post.path])],
    values: {
      title: escapeHtml(post.title),
      published: isoDate(post.date),
      date: formatDate(post.date),
      category: escapeHtml(post.category),
      minutes: String(post.minutes),
      content: post.html,
      medium: post.medium
        ? `<a class="post-medium" href="${escapeHtml(post.medium)}" target="_blank" rel="noopener">Also on Medium</a>`
        : "",
      older: renderPagerLink(posts[i + 1], "Older post", "prev"),
      newer: renderPagerLink(posts[i - 1], "Newer post", "next"),
    },
  });
});

projects.forEach((project, i) => {
  const size = imageSize(join(ROOT, project.cover));
  writePage({
    path: project.path,
    body: "project.html",
    article: true,
    title: `${project.title} | Mushood`,
    socialTitle: project.title,
    description: project.excerpt,
    image: project.cover,
    schemas: [projectSchema(project), breadcrumbSchema(["Portfolio", "/portfolio/"], [project.title, project.path])],
    values: {
      slug: project.slug,
      title: escapeHtml(project.title),
      tagline: escapeHtml(project.tagline),
      category: escapeHtml(project.category),
      type: escapeHtml(project.type),
      live: escapeHtml(project.live),
      caseStudy: escapeHtml(project.caseStudy),
      cover: escapeHtml(project.cover),
      coverSmall: escapeHtml(smallCover(project.cover)),
      coverAlt: escapeHtml(project.coverAlt),
      coverWidth: String(size.width),
      coverHeight: String(size.height),
      content: project.html,
      previous: renderPagerLink(projects[i - 1], "Previous project", "prev"),
      next: renderPagerLink(projects[i + 1], "Next project", "next"),
    },
  });
});

writePage({
  path: "/404.html",
  body: "404.html",
  title: "Page not found | Mushood",
  description: "This page doesn't exist.",
});

const llmsPosts = posts
  .map((post) => `- [${escapeMarkdown(post.title)}](${post.url}): ${escapeMarkdown(post.excerpt)}`)
  .join("\n");
const llmsProjects = projects
  .map((project) => `- [${escapeMarkdown(project.title)}](${project.url}): ${escapeMarkdown(project.tagline)}`)
  .join("\n");
const llms = replaceBlock(read("llms.txt"), "LLMS_POSTS", llmsPosts, "llms.txt");
write("llms.txt", replaceBlock(llms, "LLMS_PROJECTS", llmsProjects, "llms.txt"));
write("sitemap.xml", renderSitemap());
write("feed.xml", renderFeed(posts));

console.log(`Built ${sitemap.length} pages (${posts.length} posts, ${projects.length} projects) into _site/`);
