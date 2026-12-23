// Runs before `astro build` in `pnpm build:release` and stops it when something is missing that must
// not be missing in public. Prints names of settings only, never their values.
import { existsSync } from "node:fs";
import { downloadUrl, downloads, site } from "../src/site.ts";

if (existsSync(".env")) process.loadEnvFile(".env");

const problems = [];
for (const name of ["IMPRINT_NAME", "IMPRINT_ADDRESS", "IMPRINT_EMAIL"]) {
  if (!process.env[name]?.trim()) problems.push(`${name} is not set.`);
}
const email = process.env.IMPRINT_EMAIL?.trim();
if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.push("IMPRINT_EMAIL is not an email address.");

const host = URL.parse(site.url)?.hostname ?? "";
if (!site.url.startsWith("https://") || !host.includes(".") || /\.(invalid|example|test|localhost)$/.test(host)) {
  problems.push("The domain is missing: set `url` in src/site.ts.");
}

if (site.release) {
  for (const download of downloads) {
    const url = downloadUrl(download, site.release);
    const ok = await fetch(url, { method: "HEAD" }).then((r) => r.ok, () => false);
    if (!ok) problems.push(`Download not found: ${url}`);
  }
}

if (problems.length > 0) {
  console.error(`Not ready to publish:\n${problems.map((p) => `- ${p}`).join("\n")}`);
  process.exit(1);
}
