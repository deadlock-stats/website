# Deadlock Stats website

The website of [Deadlock Stats](https://github.com/deadlock-stats/deadlock-stats), a free, open source companion app for Deadlock on Windows and Linux.

It is a static [Astro](https://astro.build) site. The only JavaScript is a small script of its own on the app's page, which sets where the page snaps, which dot beside it is lit and when the link back to the top shows, one on each of the stats pages, the start page among them, and the demo of the app, in a frame of its own. It sets no cookies and stores nothing in the browser. Only the stats pages ask other servers: deadlock-api.com for the numbers, and avatars.steamstatic.com for the profile pictures of players. A content security policy in every page enforces that.

## Run it

You need Node 24 or newer and pnpm.

```sh
pnpm install
pnpm dev       # with live reload
pnpm build     # static files in dist/
pnpm preview   # serves dist/
pnpm check     # types
pnpm test      # checks dist/, run pnpm build first
```

## Settings

[src/site.ts](src/site.ts) holds the two things that change:

- `url`: the public address. Canonical links, the sitemap, `robots.txt` and the preview image derive from it.
- `release`: fetched from the latest GitHub release at build time, so a new release only needs a rebuild. Without an answer from GitHub the build stops, and the site that is online stays.

## Publishing

`pnpm build:release` builds the site for the public. It stops when the domain, one of the values below or a download file is missing.

| Variable | Content |
| --- | --- |
| `IMPRINT_NAME` | Name for the imprint |
| `IMPRINT_ADDRESS` | Postal address, lines separated by commas |
| `IMPRINT_EMAIL` | Email address |

They come from the environment or from a local `.env` (see [.env.example](.env.example)), which Git ignores. Never commit real values. Without them, the pages show placeholders.

Cloudflare builds and hosts the site. Every release of the app starts a new build. [public/_headers](public/_headers) keeps its `pages.dev` address out of search engines.

## Stats

The start page and everything under `/stats` come live from [deadlock-api.com](https://deadlock-api.com), straight from the visitor's browser. [src/lib/api.ts](src/lib/api.ts) is the only place that asks it, in the browser and in the build: it joins equal requests, keeps answers for as long as the app does, runs at most four statistics and three other requests at a time, and honours `Retry-After`. No API key, no `force_refetch`, no polling.

The build makes copies of what does not depend on a player, in `dist/stats`: names and pictures (`names.json`), the tier lists, who buys which item and what is usual at each rank. The pages show such a copy only until the live numbers are there, or when deadlock-api.com does not answer, and then say from which day it is. Without an answer during the build, the site still builds.

Every hero has a page of its own, `/stats/heroes/haze`. deadlock-api.com lets no search engine in, so the page holds the numbers of the build, and the browser puts the live ones in. [src/lib/heroParts.ts](src/lib/heroParts.ts) writes both.

A match has the address `/stats/match#<match>-<account>`, seen from that player. All of it, the map replay included, comes from one answer, which [src/lib/match.ts](src/lib/match.ts) cuts down to what the page shows.

The grade, the six scores and the deaths are worked out as in the app: `strengths.ts`, `deaths.ts` and the other pure files in `src/lib` are taken from there, with their tests. Change them in both places, or the same player gets two different grades.

## Demo

The demo on the app's page, `/app`, is the app's own interface with made-up players. `pnpm build` takes it from the app's latest release (`web-demo.tar.gz`) into `public/demo`, which Git ignores. To try one out before a release, run `pnpm demo:build` in the app's repository and copy `dist-demo` to `public/demo`. Without a demo, the page leaves the section out.

## Pictures

The app pictures in `src/assets/shots` show the real interface with invented players. Leave names and IDs of real players out of new ones. Game images in them belong to Valve.

## License

[GPL-3.0](LICENSE). The font [Big Shoulders](https://github.com/xotypeco/big_shoulders) is under the [SIL Open Font License 1.1](src/assets/fonts/OFL-BigShoulders.txt).

Deadlock Stats is a fan project. It is not affiliated with or endorsed by Valve.
