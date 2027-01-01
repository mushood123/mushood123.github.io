#!/usr/bin/env node
/**
 * Builds the deployable site into _site/.
 *
 *   npm run build
 *
 * content/blog/*.md is the only source of blog posts and content/projects/*.md
 * of portfolio projects. Everything derived from them — detail pages, homepage
 * cards, llms.txt, sitemap.xml and feed.xml — is generated here and never
 * committed.
 */

import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync, cpSync, existsSync } from "node:fs";
import { dirname, join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import MarkdownIt from "markdown-it";
import hljs from "highlight.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "_site");
const CONTENT = join(ROOT, "content", "blog");
const PROJECTS = join(ROOT, "content", "projects");
const SITE_URL = "https://mushood.axentra.dev";
const AUTHOR = "Khawaja Muhammad Mushood";
const EXCERPT_MAX = 200;
const WORDS_PER_MINUTE = 220;
/** Cards shown at a time in the Blog tab. */
const POSTS_PER_PAGE = 6;
/** Filters in the Portfolio tab, in this order. Every project must use one. */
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

const absolute = (path) => (path.startsWith("/") ? `${SITE_URL}${path}` : path);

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

const renderProjectCards = (projects) =>
  projects
    .map(
      (project) => `                <li class="project-item blog-post-item active" data-filter-item data-category="${escapeHtml(project.category.toLowerCase())}">
                  <a href="${project.path}">
                    <figure class="blog-banner-box">
                      <img src="${escapeHtml(project.cover)}" alt="" loading="lazy"${sizeAttrs(project.cover, project.slug)} class="blog-banner" />
                    </figure>

                    <div class="blog-content">
                      <div class="blog-meta">
                        <p class="blog-category">${escapeHtml(project.category)}</p>
                      </div>

                      <h3 class="h3 blog-item-title">${escapeHtml(project.title)}</h3>

                      <p class="blog-text">${escapeHtml(project.tagline)}</p>
                    </div>
                  </a>
                </li>`,
    )
    .join("\n\n");

/** The button bar and the mobile dropdown offer the same categories. */
const projectFilters = (projects) => [
  "All",
  ...PROJECT_CATEGORIES.filter((category) => projects.some((project) => project.category === category)),
];

const renderFilterButtons = (filters) =>
  filters
    .map(
      (name, i) => `                <li class="filter-item">
                  <button${i === 0 ? ' class="active"' : ""} data-filter-btn aria-pressed="${i === 0}">${escapeHtml(name)}</button>
                </li>`,
    )
    .join("\n");

const renderFilterOptions = (filters) =>
  filters
    .map(
      (name) => `                  <li class="select-item">
                    <button data-select-item>${escapeHtml(name)}</button>
                  </li>`,
    )
    .join("\n");

const renderCover = (post) =>
  post.cover
    ? `<figure class="blog-banner-box">
                    <img src="${escapeHtml(post.cover)}" alt="" loading="lazy"${sizeAttrs(post.cover, post.slug)} class="blog-banner" />
                  </figure>`
    : `<div class="blog-banner-box blog-banner-text" aria-hidden="true">
                    <span>${escapeHtml(post.category)}</span>
                  </div>`;

const listPageOf = (index) => Math.floor(index / POSTS_PER_PAGE) + 1;

const listHref = (number) => (number === 1 ? "/#blog" : `/#blog/${number}`);

/** Every card is in the HTML so crawlers see all posts; article.js switches pages. */
const renderCards = (posts) =>
  posts
    .map(
      (post, i) => `              <li class="blog-post-item" data-list-page="${listPageOf(i)}"${listPageOf(i) > 1 ? " hidden" : ""}>
                <a href="${post.path}">
                  ${renderCover(post)}

                  <div class="blog-content">
                    <div class="blog-meta">
                      <p class="blog-category">${escapeHtml(post.category)}</p>

                      <span class="dot"></span>

                      <time datetime="${isoDate(post.date)}">${formatDate(post.date)}</time>
                    </div>

                    <h3 class="h3 blog-item-title">${escapeHtml(post.title)}</h3>

                    <p class="blog-text">${escapeHtml(post.excerpt)}</p>
                  </div>
                </a>
              </li>`,
    )
    .join("\n\n");

const renderPagination = (posts) => {
  const total = listPageOf(posts.length - 1);
  if (total === 1) return "";

  const numbers = Array.from({ length: total }, (_, i) => i + 1)
    .map(
      (number) =>
        `                <li><a href="${listHref(number)}" data-list-link="${number}" aria-label="Page ${number}"${number === 1 ? ' aria-current="page"' : ""}>${number}</a></li>`,
    )
    .join("\n");

  return `            <nav class="blog-pagination" aria-label="Blog pages" data-blog-pagination>
              <a class="blog-pagination-step" data-list-prev aria-disabled="true">← Previous</a>
              <ol class="blog-pagination-numbers">
${numbers}
              </ol>
              <p class="blog-pagination-status" data-list-status>Page 1 of ${total}</p>
              <a class="blog-pagination-step" href="${listHref(2)}" data-list-next>Next →</a>
            </nav>`;
};

const postSchema = (post) => ({
  "@type": "BlogPosting",
  headline: post.title,
  url: post.url,
  datePublished: isoDate(post.date),
  dateModified: isoDate(post.updated),
  description: post.excerpt,
  ...(post.cover && { image: absolute(post.cover) }),
  keywords: post.category,
  author: { "@type": "Person", name: AUTHOR, url: `${SITE_URL}/` },
});

const renderBlogJsonLd = (posts) =>
  jsonLd({
    "@context": "https://schema.org",
    "@type": "Blog",
    name: `${AUTHOR} — Engineering Blog`,
    url: `${SITE_URL}/#blog`,
    author: { "@type": "Person", name: AUTHOR, url: `${SITE_URL}/` },
    blogPost: posts.map(postSchema),
  });

const renderPagerLink = (post, label, rel) =>
  post
    ? `<a class="post-pager-link" href="${post.path}" rel="${rel}"><span>${label}</span>${escapeHtml(post.title)}</a>`
    : "";

/** A detail page is the homepage shell with the article in its section's panel. */
const renderDetail = (shell, { head, body }, marker, values, schemas) => {
  let page = replaceBlock(shell, "PAGE_HEAD", fill(head, values).trimEnd(), "index.html");
  page = replaceBlock(page, "PAGE_JSONLD", schemas.map(jsonLd).join("\n"), "index.html");
  return replaceBlock(page, marker, fill(body, values).trimEnd(), "index.html");
};

const breadcrumbSchema = (section, hash, { title, url }) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
    { "@type": "ListItem", position: 2, name: section, item: `${SITE_URL}/#${hash}` },
    { "@type": "ListItem", position: 3, name: title, item: url },
  ],
});

const renderPost = (shell, templates, post, listPage, newer, older) =>
  renderDetail(
    shell,
    templates,
    "BLOG_POST",
    {
      title: escapeHtml(post.title),
      description: escapeHtml(post.excerpt),
      url: post.url,
      image: escapeHtml(absolute(post.cover ?? "/assets/images/mushood.png")),
      published: isoDate(post.date),
      modified: isoDate(post.updated),
      date: formatDate(post.date),
      category: escapeHtml(post.category),
      minutes: String(post.minutes),
      list: listHref(listPage),
      content: post.html,
      medium: post.medium
        ? `<a class="post-medium" href="${escapeHtml(post.medium)}" target="_blank" rel="noopener">Also on Medium</a>`
        : "",
      older: renderPagerLink(older, "Older post", "prev"),
      newer: renderPagerLink(newer, "Newer post", "next"),
    },
    [
      { "@context": "https://schema.org", ...postSchema(post), mainEntityOfPage: post.url },
      breadcrumbSchema("Blog", "blog", post),
    ],
  );

const renderProject = (shell, templates, project, previous, next) =>
  renderDetail(
    shell,
    templates,
    "PROJECT_POST",
    {
      title: escapeHtml(project.title),
      tagline: escapeHtml(project.tagline),
      description: escapeHtml(project.excerpt),
      url: project.url,
      image: escapeHtml(absolute(project.cover)),
      category: escapeHtml(project.category),
      type: escapeHtml(project.type),
      live: escapeHtml(project.live),
      caseStudy: escapeHtml(project.caseStudy),
      cover: escapeHtml(project.cover),
      coverAlt: escapeHtml(project.coverAlt),
      coverSize: sizeAttrs(project.cover, project.slug),
      content: project.html,
      previous: renderPagerLink(previous, "Previous project", "prev"),
      next: renderPagerLink(next, "Next project", "next"),
    },
    [
      {
        "@context": "https://schema.org",
        "@type": "CreativeWork",
        name: project.title,
        headline: project.tagline,
        description: project.excerpt,
        url: project.url,
        image: absolute(project.cover),
        genre: project.category,
        sameAs: [project.live, project.caseStudy],
        creator: { "@type": "Organization", name: "Axentra", url: "https://axentra.dev/" },
      },
      breadcrumbSchema("Portfolio", "portfolio", project),
    ],
  );

/** Swap text that must be present, so a markup change can't be missed silently. */
const swap = (text, from, to) => {
  if (!text.includes(from)) throw new Error(`index.html: expected to find ${from}`);
  return text.replace(from, () => to);
};

/** The homepage minus its own sections, with one tab ("blog" or "portfolio") open on an article. */
const buildShell = (home, section) => {
  let shell = home.replace(/[ \t]*<!-- HOME_ONLY:START -->[\s\S]*?<!-- HOME_ONLY:END -->\n?/g, "");
  shell = swap(shell, `class="${section}" data-page="${section}"`, `class="${section} active" data-page="${section}"`);
  shell = swap(shell, `<div data-article="${section}" hidden>`, `<div data-article="${section}">`);
  shell = swap(shell, 'class="navbar-link active" data-nav-link="about" aria-current="page"', 'class="navbar-link" data-nav-link="about"');
  shell = swap(shell, `class="navbar-link" data-nav-link="${section}"`, `class="navbar-link active" data-nav-link="${section}" aria-current="page"`);
  // the article title is this page's h1
  return swap(shell, '<h1 class="name" title="Mushood">Mushood</h1>', '<p class="name" title="Mushood">Mushood</p>');
};

const renderSitemap = (posts, projects) => {
  const newest = isoDate(new Date(Math.max(...posts.map((post) => post.updated))));
  const entries = [
    { loc: `${SITE_URL}/`, lastmod: newest },
    ...posts.map((post) => ({ loc: post.url, lastmod: isoDate(post.updated) })),
    ...projects.map((project) => ({ loc: project.url })),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries
  .map(({ loc, lastmod }) => `  <url>\n    <loc>${loc}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ""}\n  </url>`)
  .join("\n")}
</urlset>
`;
};

const renderFeed = (posts) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${AUTHOR} — Engineering Blog</title>
    <link>${SITE_URL}/#blog</link>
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

const write = (path, text) => {
  const file = join(OUT, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

const read = (path) => readFileSync(join(ROOT, path), "utf8");

const posts = loadPosts();
if (posts.length === 0) throw new Error("No posts found in content/blog — refusing to publish an empty blog");
const projects = loadProjects();
if (projects.length === 0) throw new Error("No projects found in content/projects — refusing to publish an empty portfolio");

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const name of STATIC_FILES) cpSync(join(ROOT, name), join(OUT, name), { recursive: true });

const source = read("index.html");
let home = replaceBlock(source, "BLOG_POSTS", renderCards(posts), "index.html");
home = replaceBlock(home, "BLOG_PAGINATION", renderPagination(posts), "index.html");
const filters = projectFilters(projects);
home = replaceBlock(home, "PROJECT_FILTERS", renderFilterButtons(filters), "index.html");
home = replaceBlock(home, "PROJECT_SELECT", renderFilterOptions(filters), "index.html");
home = replaceBlock(home, "PROJECTS", renderProjectCards(projects), "index.html");
write("index.html", replaceBlock(home, "BLOG_JSONLD", renderBlogJsonLd(posts), "index.html"));

const readTemplates = (name) => ({
  head: read(`scripts/templates/${name}-head.html`),
  body: read(`scripts/templates/${name}.html`),
});

const blogShell = buildShell(source, "blog");
const postTemplates = readTemplates("post");
posts.forEach((post, i) => {
  write(`blog/${post.slug}/index.html`, renderPost(blogShell, postTemplates, post, listPageOf(i), posts[i - 1], posts[i + 1]));
});

const portfolioShell = buildShell(source, "portfolio");
const projectTemplates = readTemplates("project");
projects.forEach((project, i) => {
  write(`portfolio/${project.slug}/index.html`, renderProject(portfolioShell, projectTemplates, project, projects[i - 1], projects[i + 1]));
});

const llmsPosts = posts
  .map((post) => `- [${escapeMarkdown(post.title)}](${post.url}): ${escapeMarkdown(post.excerpt)}`)
  .join("\n");
const llmsProjects = projects
  .map((project) => `- [${escapeMarkdown(project.title)}](${project.url}): ${escapeMarkdown(project.tagline)}`)
  .join("\n");
const llms = replaceBlock(read("llms.txt"), "LLMS_POSTS", llmsPosts, "llms.txt");
write("llms.txt", replaceBlock(llms, "LLMS_PROJECTS", llmsProjects, "llms.txt"));
write("sitemap.xml", renderSitemap(posts, projects));
write("feed.xml", renderFeed(posts));

console.log(`Built ${posts.length} posts and ${projects.length} projects into _site/`);
