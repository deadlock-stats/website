# Deadlock Stats website

The website of [Deadlock Stats](https://github.com/deadlock-stats/deadlock-stats), a free, open source companion app for Deadlock on Windows and Linux.

It is a static [Astro](https://astro.build) site. The only JavaScript is a small script of its own on the start page, which sets where the page snaps, one on the stats pages, which fetches the current numbers, and the demo of the app, in a frame of its own. It sets no cookies. The only other server a visitor's browser asks is deadlock-api.com, on the stats pages. A content security policy in every page enforces that.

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
- `release`: fetched from the latest GitHub release at build time, so a new release only needs a rebuild. If GitHub is unreachable it falls back to the last known version in `latestRelease()`.

## Publishing

`pnpm build:release` builds the site for the public. It stops when the domain, one of the values below or a download file is missing.

| Variable | Content |
| --- | --- |
| `IMPRINT_NAME` | Name for the imprint |
| `IMPRINT_ADDRESS` | Postal address, lines separated by commas |
| `IMPRINT_EMAIL` | Email address |

They come from the environment or from a local `.env` (see [.env.example](.env.example)), which Git ignores. Never commit real values. Without them, the pages show placeholders.

Cloudflare builds and hosts the site. Every release of the app starts a new build.

## Demo

The demo on the start page is the app's own interface with made-up players. `pnpm build` takes it from the app's latest release (`web-demo.tar.gz`) into `public/demo`, which Git ignores. To try one out before a release, run `pnpm demo:build` in the app's repository and copy `dist-demo` to `public/demo`. Without a demo, the page leaves the section out.

## Pictures

The app pictures in `src/assets/shots` show the real interface with invented players. Leave names and IDs of real players out of new ones. Game images in them belong to Valve.

## License

[GPL-3.0](LICENSE). The font [Big Shoulders](https://github.com/xotypeco/big_shoulders) is under the [SIL Open Font License 1.1](src/assets/fonts/OFL-BigShoulders.txt).

Deadlock Stats is a fan project. It is not affiliated with or endorsed by Valve.
