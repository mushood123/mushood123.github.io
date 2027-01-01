#!/usr/bin/env node
/**
 * Checks the built site: local links resolve, every published post and project
 * is built and in the sitemap, and each page has sound head and heading markup.
 */

import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import { SITE_URL } from "./schemas.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "_site");
const errors = [];

const count = (html, pattern) => [...html.matchAll(pattern)].length;

// search engine ownership files hold a token, not a page
const pages = readdirSync(OUT, { recursive: true }).filter((name) => name.endsWith(".html") && !/^google/.test(name));
const sitemap = readFileSync(join(OUT, "sitemap.xml"), "utf8");
const titles = new Map();

const checkLinks = (file, html, fail) => {
  for (const [, url] of html.matchAll(/<(?:a|img|link|script|use)\b[^>]*?\s(?:href|src)="([^"]*)"/g)) {
    const [address, hash] = url.split("#");
    if (/^([a-z]+:|\/\/)/i.test(url) || url === "") continue;
    const path = decodeURI(address.split("?")[0]);
    let target = path === "" ? file : path.startsWith("/") ? join(OUT, path) : join(dirname(file), path);
    if (existsSync(target) && statSync(target).isDirectory()) target = join(target, "index.html");
    if (!existsSync(target)) fail(`broken link ${url}`);
    else if (hash && target.endsWith(".html") && !readFileSync(target, "utf8").includes(`id="${hash}"`)) fail(`no element for ${url}`);
  }
};

const checkPage = (page) => {
  const file = join(OUT, page);
  const fail = (message) => errors.push(`${relative(OUT, file)}: ${message}`);
  const source = readFileSync(file, "utf8");
  // code samples contain href="…" and headings as text
  const html = source.replace(/<pre[\s\S]*?<\/pre>/g, "");

  checkLinks(file, html, fail);

  if (count(html, /<h1\b/g) !== 1) fail("needs exactly one h1");
  if (/\{\{\w+\}\}/.test(html.replace(/<code[\s\S]*?<\/code>/g, ""))) fail("unfilled template placeholder");
  if (/<img(?![^>]*\balt=)[^>]*>/.test(html)) fail("image without alt");

  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
  const repeated = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (repeated.length) fail(`repeated id ${repeated.join(", ")}`);

  for (const [, json] of source.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      JSON.parse(json);
    } catch (error) {
      fail(`invalid JSON-LD: ${error.message}`);
    }
  }

  const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
  if (!title) fail("no title");
  else if (titles.has(title)) fail(`same title as ${titles.get(title)}`);
  titles.set(title, page);
  if (!/<meta name="description" content="[^"]+"/.test(html)) fail("no description");

  if (page === "404.html") {
    if (!html.includes('content="noindex"')) fail("must be noindex");
    return;
  }

  const url = `${SITE_URL}/${page.replace(/index\.html$/, "")}`;
  if (!html.includes(`<link rel="canonical" href="${url}" />`)) fail(`canonical is not ${url}`);
  if (!sitemap.includes(`<loc>${url}</loc>`)) fail("not in sitemap.xml");
};

for (const page of pages) checkPage(page);

for (const [folder, section] of [["blog", "blog"], ["projects", "portfolio"]]) {
  for (const name of readdirSync(join(ROOT, "content", folder)).filter((item) => item.endsWith(".md"))) {
    if (matter(readFileSync(join(ROOT, "content", folder, name), "utf8")).data.draft) continue;
    const page = join(section, name.replace(/\.md$/, ""), "index.html");
    if (!existsSync(join(OUT, page))) errors.push(`${page}: not built`);
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`Checked ${pages.length} pages: links, headings, metadata and structured data are sound`);
