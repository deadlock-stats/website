// Puts the app's demo into public/demo before a build. Every release of the app carries it as
// web-demo.tar.gz. A demo that is already there stays, so one built from the app's source can be
// tried out. Without a demo the site builds as well and leaves the section out.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { links } from "../src/site.ts";

const dir = "public/demo";
const archive = `${dir}/web-demo.tar.gz`;

if (!existsSync(`${dir}/index.html`)) {
  const url = `${links.releases}/latest/download/web-demo.tar.gz`;
  const res = await fetch(url).catch(() => null);
  if (res?.ok) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
    const { status } = spawnSync("tar", ["-xzf", "web-demo.tar.gz"], { cwd: dir, stdio: "inherit" });
    rmSync(archive);
    if (status !== 0 || !existsSync(`${dir}/index.html`)) {
      rmSync(dir, { recursive: true });
      console.warn("The demo could not be unpacked. Building without it.");
    }
  } else {
    console.warn(`No demo at ${url} (${res?.status ?? "not reachable"}). Building without it.`);
  }
}
