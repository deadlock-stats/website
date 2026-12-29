// The start page: replaces the lists of the build with the current numbers, and loads
// the top of the leaderboard once someone gets that far.

import "./finder.ts";
import { loadNames, type Names } from "../lib/names.ts";
import { people } from "../lib/player.ts";
import { compact } from "../lib/format.ts";
import { liveRows, matchesIn } from "../lib/tiers.ts";
import { topLists, TOP, type TopLine } from "../lib/overview.ts";
import { avatar, failed, h, icon, paint, skeleton } from "./dom.ts";
import { useSeason, useWorld } from "./standing.ts";
import { createStore } from "./store.ts";
import { badgeName } from "../lib/names.ts";

// The app had this address before, so older links to a section of its page still come here.
if (/^#(privacy|demo|features|fair-play|download|faq)$/.test(location.hash)) location.replace(`/app${location.hash}`);

const part = (name: string) => document.querySelector<HTMLElement>(`[data-part="${name}"]`)!;

function show(name: string, lines: TopLine[]): void {
  if (!lines.length) return;
  part(name).replaceChildren(...lines.map((l) => h("li", {}, h("a", { href: l.href }, icon(l.icon, 36), h("span", { class: "cut" }, l.name)), h("small", { title: "Matches" }, l.note), h("b", {}, l.value))));
}

/** Heroes and items on their own: one can be current while the other has no answer. */
async function update(names: Names): Promise<void> {
  const [heroes, items] = await Promise.allSettled([liveRows("heroes"), liveRows("items")]);
  if (heroes.status === "fulfilled" && heroes.value.length) {
    const { strong, played } = topLists("heroes", names.heroes, heroes.value);
    show("strong-heroes", strong);
    show("played-heroes", played);
    part("matches").textContent = compact(matchesIn(heroes.value));
  }
  if (items.status === "fulfilled" && items.value.length) show("strong-items", topLists("items", names.items, items.value).strong);
  if (heroes.status === "fulfilled" && items.status === "fulfilled") part("updated").textContent = "updated just now";
}

function best(names: Names): void {
  const board = part("leaderboard");
  const store = createStore(draw);
  function draw(): void {
    const season = useSeason(store, names);
    const world = season.data ? useWorld(store, season.data.start) : null;
    if (world?.error) return paint(board, failed("The leaderboard", world.error, store.retry));
    if (!world?.data) return paint(board, skeleton(TOP, 44), h("p", { class: "quiet" }, "This can take up to 20 seconds."));
    const top = world.data.slice(0, TOP);
    const ids = top.map((p) => p.account_id);
    const known = store.use("people", (signal) => people(ids, signal));
    paint(
      board,
      h(
        "ol",
        { class: "lines" },
        ...top.map((p) => {
          const person = known.data?.get(p.account_id);
          const name = person?.name ?? (known.data || known.error ? `Account ${p.account_id}` : "…");
          return h("li", {}, h("a", { href: `/stats/profile#${p.account_id}` }, avatar(person ?? { name, avatar: null, picture: null }, 36), h("span", { class: "cut" }, name)), h("small", {}, badgeName(names.ranks, p.badge)), h("b", {}, `#${p.rank}`));
        }),
      ),
    );
  }
  store.refresh();
}

void loadNames().then((names) => {
  if (!names) return paint(part("leaderboard"), h("p", { class: "note" }, "The leaderboard could not be loaded."));
  void update(names);
  // The list of the best is the one large request of this page, so it waits until it is in sight.
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    seen.disconnect();
    best(names);
  });
  seen.observe(part("leaderboard"));
});
