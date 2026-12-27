// Checks the finished site in dist/, so run `pnpm build` first.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { site } from "../src/site.ts";

const dist = (file) => readFileSync(new URL(`../dist/${file}`, import.meta.url), "utf8");
// Every page, those in folders too. The demo is the app's own and has its own test.
const pages = readdirSync(new URL("../dist/", import.meta.url), { recursive: true })
  .map((f) => f.replaceAll("\\", "/"))
  .filter((f) => f.endsWith(".html") && !f.startsWith("demo/"));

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

test("every page for search engines is in the sitemap, with its own title and description", () => {
  const sitemap = dist("sitemap.xml");
  const listed = pages.filter((page) => !/name="robots" content="noindex"/.test(dist(page)));
  assert.equal(sitemap.match(/<loc>/g).length, listed.length);
  for (const pattern of [/<title>([^<]+)/, /name="description" content="([^"]+)/, /<h1[^>]*>([^<]+)/]) {
    assert.equal(new Set(listed.map((page) => dist(page).match(pattern)?.[1])).size, listed.length, String(pattern));
  }
  for (const page of listed) {
    const url = new URL(page === "index.html" ? "/" : `/${page.replace(".html", "")}`, site.url).href;
    assert.ok(sitemap.includes(`<loc>${url}</loc>`), page);
    assert.ok(dist(page).includes(`rel="canonical" href="${url}"`), page);
  }
});

test("the start page describes the site and the app for search engines", () => {
  const data = JSON.parse(dist("index.html").match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
  assert.deepEqual(data["@graph"].map((x) => [x["@type"], x.name]), [["WebSite", "Deadlock Stats"], ["SoftwareApplication", "Deadlock Stats"]]);
});

test("no page takes files from another server or runs a script but its own", () => {
  for (const page of pages) {
    // Data for search engines sits in a script tag too, but does not run.
    const html = dist(page).replaceAll(/<script type="application\/ld\+json">.*?<\/script>/g, "");
    // One script of this site on the start page: it sets where the page snaps.
    let own = page === "index.html" ? html.replace('<script src="/snap.js" defer></script>', "") : html;
    // And one on the stats pages, which may ask deadlock-api.com alone.
    const live = page === "stats.html" || page.startsWith("stats/");
    if (live) own = own.replace(/<script type="module" src="\/_astro\/[^"]+\.js"><\/script>/, "");
    assert.equal(/connect-src 'self' https:\/\/api\.deadlock-api\.com;/.test(html), live, page);
    assert.doesNotMatch(own, /<script\b/i, page);
    for (const [tag] of html.matchAll(/<iframe\b[^>]*>/gi)) assert.match(tag, / src="\/demo\/index\.html"/, page);
    for (const [tag] of html.matchAll(/<(?:img|source|link)\b[^>]*>/gi)) {
      if (/rel="canonical"/.test(tag)) continue;
      assert.doesNotMatch(tag, /(?:src|srcset|href)="[^"]*\/\//i, `${page}: ${tag}`);
    }
  }
  for (const file of readdirSync(new URL("../dist/_astro/", import.meta.url)).filter((f) => f.endsWith(".css"))) {
    assert.doesNotMatch(dist(`_astro/${file}`), /url\(["']?(?:https?:)?\/\/|@import/i);
  }
});

test("the demo stays out of search engines and loads only its own files", { skip: !existsSync(new URL("../dist/demo/", import.meta.url)) }, () => {
  const html = dist("demo/index.html").replaceAll("&#39;", "'");
  assert.match(html, /name="robots" content="noindex"/);
  assert.match(html, /http-equiv="Content-Security-Policy" content="default-src 'none'; [^"]*connect-src 'self'/);
  assert.doesNotMatch(html, /https?:\/\//);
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
