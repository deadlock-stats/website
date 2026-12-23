// Checks the finished site in dist/, so run `pnpm build` first.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { site } from "../src/site.ts";

const dist = (file) => readFileSync(new URL(`../dist/${file}`, import.meta.url), "utf8");
const pages = readdirSync(new URL("../dist/", import.meta.url)).filter((f) => f.endsWith(".html"));

test("pages with an address are noindex, not in the sitemap and not blocked", () => {
  const sitemap = dist("sitemap.xml");
  for (const page of ["imprint", "privacy"]) {
    assert.match(dist(`${page}.html`), /<meta name="robots" content="noindex">/);
    assert.ok(!sitemap.includes(page));
  }
  assert.doesNotMatch(dist("index.html"), /noindex/);
  assert.doesNotMatch(dist("robots.txt"), /Disallow/i);
  assert.ok(dist("index.html").includes(`rel="canonical" href="${new URL("/", site.url).href}"`));
  assert.ok(sitemap.includes(`<loc>${new URL("/", site.url).href}</loc>`));
});

test("every page links to the imprint and the privacy policy", () => {
  for (const page of pages) {
    assert.match(dist(page), /href="\/imprint"/, page);
    assert.match(dist(page), /href="\/privacy"/, page);
  }
});

test("no page loads anything from another server or runs a script", () => {
  for (const page of pages) {
    const html = dist(page);
    assert.doesNotMatch(html, /<(script|iframe)\b/i, page);
    for (const [tag] of html.matchAll(/<(?:img|source|link)\b[^>]*>/gi)) {
      if (/rel="canonical"/.test(tag)) continue;
      assert.doesNotMatch(tag, /(?:src|srcset|href)="[^"]*\/\//i, `${page}: ${tag}`);
    }
  }
  for (const file of readdirSync(new URL("../dist/_astro/", import.meta.url)).filter((f) => f.endsWith(".css"))) {
    assert.doesNotMatch(dist(`_astro/${file}`), /url\(["']?(?:https?:)?\/\/|@import/i);
  }
});

test("the release check stops without the imprint values or the domain", () => {
  const values = { IMPRINT_NAME: "Test", IMPRINT_ADDRESS: "Street 1, Town", IMPRINT_EMAIL: "test@mail.invalid" };
  const run = (env) => spawnSync(process.execPath, ["scripts/check-release.mjs"], { env: { PATH: process.env.PATH, ...env }, encoding: "utf8" });
  for (const name of Object.keys(values)) {
    const result = run({ ...values, [name]: "" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, new RegExp(`${name} is not set`));
  }
  if (site.url.endsWith(".invalid")) assert.match(run(values).stderr, /domain is missing/);
});
