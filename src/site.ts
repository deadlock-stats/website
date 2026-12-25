// @ts-expect-error: the project has no types for Node, and this is all it needs.
import { existsSync } from "node:fs";

// ponytail: falls back to the last known version if GitHub is unreachable; bump it now and then.
async function latestRelease(): Promise<string | null> {
  const res = await fetch("https://api.github.com/repos/deadlock-stats/deadlock-stats/releases/latest").catch(() => null);
  const tag: unknown = res?.ok ? (await res.json()).tag_name : null;
  return typeof tag === "string" ? tag.replace(/^v/, "") : "0.3.3";
}

/** Everything that changes when the site moves to its domain or the app gets a release. */
export const site = {
  /** The one place for the public address: canonical links, sitemap, robots.txt and the preview image derive from it. */
  url: "https://deadlockstats.app",

  /** The latest GitHub release, fetched at build time, such as "0.3.0". `null` shows "First release coming soon". */
  release: await latestRelease(),
};

/** The app's demo, or `null` when `scripts/get-demo.mjs` found none. */
export const demo = existsSync("public/demo/index.html") ? "/demo/index.html" : null;

const repo = "https://github.com/deadlock-stats/deadlock-stats";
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
