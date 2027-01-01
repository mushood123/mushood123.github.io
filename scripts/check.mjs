#!/usr/bin/env node
/** Fails if the built site links to a local file that does not exist. */

import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "_site");
const errors = [];

const pages = readdirSync(OUT, { recursive: true }).filter((name) => name.endsWith(".html"));

for (const page of pages) {
  const file = join(OUT, page);
  // code samples contain href="…" as text, not as links
  const html = readFileSync(file, "utf8").replace(/<pre[\s\S]*?<\/pre>/g, "");

  for (const [, url] of html.matchAll(/<(?:a|img|link|script)\b[^>]*?\s(?:href|src)="([^"]*)"/g)) {
    if (/^([a-z]+:|#|\/\/)/i.test(url) || url === "") continue;
    const path = decodeURI(url.split(/[?#]/)[0]);
    let target = path.startsWith("/") ? join(OUT, path) : join(dirname(file), path);
    if (existsSync(target) && statSync(target).isDirectory()) target = join(target, "index.html");
    if (!existsSync(target)) errors.push(`${relative(OUT, file)}: broken link ${url}`);
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`Checked ${pages.length} pages: all local links resolve`);
