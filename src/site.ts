// @ts-expect-error: the project has no types for Node, and this is all it needs.
import { existsSync } from "node:fs";

const repo = "https://github.com/deadlock-stats/deadlock-stats";

/**
 * The version the app's own updater is offered. GitHub's API would allow only 60 questions an hour
 * per address, which every build at Cloudflare shares. Without an answer the build stops, and the
 * site that is online stays: better than an old version to download.
 */
async function latestRelease(): Promise<string> {
  const res = await fetch(`${repo}/releases/latest/download/latest.json`).catch(() => null);
  const version: unknown = res?.ok ? (await res.json()).version : null;
  if (typeof version !== "string") throw new Error(`GitHub did not name the app's latest release (${res?.status ?? "not reachable"}).`);
  return version;
}

/** Everything that changes when the site moves to its domain or the app gets a release. */
export const site = {
  /** The one place for the public address: canonical links, sitemap, robots.txt and the preview image derive from it. */
  url: "https://deadlockstats.app",

  /** The latest GitHub release, fetched at build time, such as "0.3.0". */
  release: await latestRelease(),
};

/** The app's demo, or `null` when `scripts/get-demo.mjs` found none. */
export const demo = existsSync("public/demo/index.html") ? "/demo/index.html" : null;

export const links = {
  repo,
  releases: `${repo}/releases`,
  changelog: `${repo}/blob/main/CHANGELOG.md`,
  source: `${repo}/blob/main/CONTRIBUTING.md#building-from-source`,
  bug: `${repo}/issues/new`,
  license: `${repo}/blob/main/LICENSE`,
  api: "https://deadlock-api.com",
  /** Has to be an invitation that never expires; `pnpm build:release` checks it. */
  discord: "https://discord.gg/Wf2VBpGdZR",
  recorder: "https://git.dec05eba.com/gpu-screen-recorder/about/",
};

export type Download = { system: string; kind: string; file: (version: string) => string };

/** File names as the app's release workflow uploads them; `pnpm build:release` checks that they exist. */
export const downloads: Download[] = [
  { system: "Windows 10 and 11", kind: ".exe setup", file: (v) => `Deadlock.Stats_${v}_x64-setup.exe` },
  { system: "Debian, Ubuntu", kind: ".deb", file: (v) => `Deadlock.Stats_${v}_amd64.deb` },
  { system: "Fedora, openSUSE", kind: ".rpm", file: (v) => `Deadlock.Stats-${v}-1.x86_64.rpm` },
  { system: "Other Linux", kind: ".AppImage", file: (v) => `Deadlock.Stats_${v}_amd64.AppImage` },
];

export const downloadUrl = (download: Download, version: string) =>
  `${links.releases}/download/v${version}/${download.file(version)}`;
