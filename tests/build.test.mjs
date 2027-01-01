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
  for (const page of ["imprint", "privacy", "stats/match"]) {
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
    // Longer ones are cut off in the results.
    const description = dist(page).match(/name="description" content="([^"]+)/)[1].replaceAll(/&#?\w+;/g, "x");
    assert.ok(description.length <= 160, `${page}: ${description.length}`);
  }
  // Only pages which show the numbers of the build say when they changed.
  const dated = [...sitemap.matchAll(/<loc>([^<]+)<\/loc><lastmod>\d{4}-\d\d-\d\d<\/lastmod>/g)].map((m) => new URL(m[1]).pathname);
  const heroes = listed.filter((page) => page.startsWith("stats/heroes/")).map((page) => `/${page.replace(".html", "")}`);
  assert.deepEqual(dated.sort(), ["/", "/stats/heroes", "/stats/items", ...heroes].sort());
});

test("the address Cloudflare gives the site stays out of search engines", () => {
  assert.match(dist("_headers"), /^https:\/\/:project\.pages\.dev\/\*\r?\n {2}X-Robots-Tag: noindex$/m);
});

test("the start page describes the site and the app's page the app for search engines", () => {
  for (const [page, type, path] of [["index", "WebSite", "/"], ["app", "SoftwareApplication", "/app"]]) {
    const data = JSON.parse(dist(`${page}.html`).match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
    assert.deepEqual([data["@type"], data.name, data.url], [type, "Deadlock Stats", new URL(path, site.url).href]);
  }
});

test("the old address of the stats leads to the start page, and no page links to it", () => {
  assert.match(dist("_redirects"), /^\/stats \/ 301\r?$/m);
  for (const page of pages) assert.doesNotMatch(dist(page), /href="\/stats\/?["#]/, page);
});

// What stands behind the # on the stats pages is for their scripts.
test("every link to a section of the app's page leads to one that is there", () => {
  for (const page of pages) {
    assert.doesNotMatch(dist(page), /href="\/#/, page);
    for (const [, id] of dist(page).matchAll(/href="\/app#([\w-]+)"/g)) assert.ok(dist("app.html").includes(`id="${id}"`), `${page}: ${id}`);
  }
});

test("the app's page alone has a link back to the top, and it comes last", () => {
  for (const page of pages) assert.equal(/<\/section>\s*<a class="btn to-top" href="#top" aria-label="Back to top"[^>]*>.*?<\/a>\s*<\/main>/s.test(dist(page)), page === "app.html", page);
});

test("the app's page has one dot per section, in the order of the page", () => {
  const app = dist("app.html").match(/<main.*<\/main>/s)[0];
  const dots = [...app.match(/<nav class="dots".*?<\/nav>/s)[0].matchAll(/href="#([\w-]+)" aria-label="[^"]+"/g)].map(([, id]) => id);
  const sections = [...app.matchAll(/<section\b([^>]*)>/g)].map(([, attributes]) => attributes.match(/\bid="([^"]+)"/)?.[1] ?? "top");
  assert.deepEqual(dots, sections);
  assert.deepEqual(app.match(/<a href="#[\w-]+" aria-label="[^"]+" aria-current="true">/g), ['<a href="#top" aria-label="Start" aria-current="true">']);
});

test("every row of the comparison has a cell for each column", () => {
  const table = dist("app.html").match(/<section id="compare".*?<\/section>/s)[0];
  const [head, ...rows] = [...table.matchAll(/<tr\b.*?<\/tr>/gs)].map(([row]) => row);
  const columns = head.match(/<th scope="col"/g).length;
  assert.ok(rows.length > 0);
  for (const row of rows) assert.equal(row.match(/<t[hd]\b/g).length, columns, row);
});

test("no page takes files from another server or runs a script but its own", () => {
  for (const page of pages) {
    // Data for search engines sits in a script tag too, but does not run.
    const html = dist(page).replaceAll(/<script type="application\/ld\+json">.*?<\/script>/g, "");
    // One script of this site on the app's page: it sets where the page snaps, which dot is lit and when the link back to the top shows.
    const snap = page === "app.html";
    // And one on the stats pages, which may ask deadlock-api.com alone and show Steam's pictures of players.
    const live = page === "index.html" || page.startsWith("stats/");
    const own = snap || live ? html.replace(/<script type="module" src="\/_astro\/[^"]+\.js"><\/script>/, "") : html;
    assert.equal(/connect-src 'self' https:\/\/api\.deadlock-api\.com;/.test(html), live, page);
    const images = html.match(/img-src ([^;"]*)/)[1].replaceAll("&#39;", "'");
    assert.equal(images, live ? "'self' data: https://avatars.steamstatic.com" : "'self' data:", page);
    // No other server anywhere in the policy.
    const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)[1];
    assert.deepEqual(policy.match(/https?:\/\/[^\s;]+/g) ?? [], live ? ["https://api.deadlock-api.com", "https://avatars.steamstatic.com"] : [], page);
    assert.doesNotMatch(policy, /unsafe|\*/, page);
    assert.doesNotMatch(html, /<[^>]+\sstyle=/i, page);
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

const stats = ["", "stats/profile", "stats/heroes", "stats/items", "stats/leaderboard"];

test("the header of every page leads to the stats and the app, and marks the one the page belongs to", () => {
  for (const page of pages) {
    const halves = [...dist(page).matchAll(/<a class="btn half[^"]*" href="([^"]+)"(?: aria-current="(\w+)")?/g)].map((m) => [m[1], m[2]]);
    const stats = page === "index.html" ? "page" : page.startsWith("stats/") ? "true" : undefined;
    const app = page === "app.html" ? "page" : ["overlay.html", "builds.html", "no-overwolf.html"].includes(page) ? "true" : undefined;
    assert.deepEqual(halves, [["/", stats], ["/app", app]], page);
  }
});

test("the stats pages link to each other, each marks itself, and none sends anyone to the app instead", () => {
  for (const page of stats) {
    const html = dist(`${page || "index"}.html`);
    const nav = html.match(/<nav class="sub"[^>]*>(.*?)<\/nav>/s)[1];
    assert.deepEqual([...nav.matchAll(/href="\/([^"]*)"/g)].map((m) => m[1]), stats);
    assert.deepEqual([...nav.matchAll(/href="\/([^"]*)" aria-current="page"/g)].map((m) => m[1]), [page]);
    assert.equal(html.match(/role="combobox"/g)?.length, 1, `${page}: one search`);
  }
  // Which match it is stands behind the #, so there is one page for all of them, under the profiles.
  assert.match(dist("stats/match.html"), /href="\/stats\/profile" aria-current="true"/);
  for (const page of pages) assert.doesNotMatch(dist(page), /For other ranks, matchups, builds and your own profile/, page);
});

test("a hero's page has the numbers in it, for whoever gets none from deadlock-api.com", { skip: !existsSync(new URL("../dist/stats/names.json", import.meta.url)) }, () => {
  const heroes = JSON.parse(dist("stats/names.json")).heroes.map((hero) => `stats/heroes/${hero.slug}.html`);
  assert.deepEqual(pages.filter((page) => page.startsWith("stats/heroes/")).sort(), heroes.sort());
  const list = dist("stats/heroes.html");
  for (const page of heroes) {
    assert.ok(list.includes(`href="/${page.replace(".html", "")}"`), `${page}: linked from the tier list`);
    const html = dist(page);
    assert.match(html, /<title>[^<]+ Build, Counters and Skill Order/, page);
    assert.match(html, /aria-current="true"[^>]*>Heroes</, page);
    if (/could not be loaded|not enough matches/i.test(html)) continue;
    for (const part of ["Hard against", "Max order", "Late game", "wins least against"]) assert.ok(html.includes(part), `${page}: ${part}`);
  }
});

test("the scripts of the stats pages ask nobody else, store nothing and use none of the forbidden addresses", () => {
  const scripts = readdirSync(new URL("../dist/_astro/", import.meta.url)).filter((f) => f.endsWith(".js"));
  assert.ok(scripts.length > 0);
  for (const file of scripts) {
    const code = dist(`_astro/${file}`);
    const hosts = new Set((code.match(/https?:\/\/[a-z0-9.-]+/g) ?? []).filter((x) => x !== "http://www.w3.org"));
    for (const host of hosts) assert.ok(["https://api.deadlock-api.com", "https://avatars.steamstatic.com"].includes(host), `${file}: ${host}`);
    assert.doesNotMatch(code, /force_refetch|refresh=true|\/v1\/sql|demo\/live|api_key|innerHTML|localStorage|sessionStorage|document\.cookie|no-store/i, file);
  }
});

test("the copies of the build name no player", { skip: !existsSync(new URL("../dist/stats/names.json", import.meta.url)) }, () => {
  for (const file of readdirSync(new URL("../dist/stats/", import.meta.url), { recursive: true }).map(String).filter((f) => f.endsWith(".json"))) {
    assert.doesNotMatch(dist(`stats/${file.replaceAll("\\", "/")}`), /account_id|personaname|steamstatic/, file);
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
