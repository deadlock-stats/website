// What the box shows about an item: its numbers, and on which heroes it is bought and wins.

import { liveOrCopy } from "../lib/copies.ts";
import { compact, count, duration, percent } from "../lib/format.ts";
import type { Item, Names } from "../lib/names.ts";
import { itemSplit, type Split } from "../lib/tiers.ts";
import { wilsonLower } from "../lib/wilson.ts";
import { copied, empty, failed, h, icon, paint, skeleton } from "./dom.ts";
import type { Numbers } from "./live-tiers.ts";
import { createStore } from "./store.ts";

export function itemDetails(names: Names, current: Promise<Numbers>) {
  const heroes = new Map(names.heroes.map((hero) => [hero.id, hero]));
  let shown: { item: Item; body: HTMLElement } | null = null;
  const store = createStore(draw);

  function draw(): void {
    if (!shown) return;
    const { item, body } = shown;
    const numbers = store.use("numbers", () => current).data;
    if (!numbers) return paint(body, skeleton(4, 26));
    const rank = numbers.ranks.find((r) => r.id === item.id);
    const row = numbers.rows.find((r) => r.id === item.id);
    if (!rank || !row) return paint(body, empty("Not enough matches in the last 14 days."));
    // Large answers, so they are asked for with the first item someone opens, not with the page.
    const split = store.use("split", (signal) => liveOrCopy(() => itemSplit(signal), "/stats/item-heroes.json", (kept: Split & { at: number }) => kept));

    // Every player of every match once: the base for "bought in x% of games".
    const games = split.data?.data.games.reduce((sum, [, matches]) => sum + matches, 0);
    const fact = (name: string, value: string) => [h("dt", {}, name), h("dd", {}, value)];
    const facts = h(
      "dl",
      {},
      ...fact("Win rate", `${percent(rank.winRate)} (${rank.stat} vs. same price)`),
      ...fact("Bought in", `${games ? `${percent(rank.matches / games)} of games · ` : ""}${compact(rank.matches)} buys`),
      ...(row.boughtAt != null ? fact("Bought at", `~${duration(row.boughtAt)} on average`) : []),
      ...(row.sold != null ? fact("Sold again", `${Math.round((row.sold / row.matches) * 100)}% of buys`) : []),
    );
    paint(
      body,
      facts,
      copied(split.data?.at ?? (numbers.live ? null : names.at)),
      split.error ? failed("The heroes", split.error, store.retry) : split.data ? buyers(item.id, rank.matches, split.data.data) : skeleton(8, 28),
    );
  }

  function buyers(id: number, buys: number, { rows, games }: Split): HTMLElement {
    const played = new Map(games);
    const by = rows
      .filter(([item, hero, , matches]) => item === id && matches > 0 && heroes.has(hero))
      .map(([, hero, wins, matches]) => ({ hero: heroes.get(hero)!, matches, winRate: wins / matches, score: wilsonLower(wins, matches), share: matches / (played.get(hero) || matches) }));
    if (!by.length) return empty("Not enough buys.");
    // Small samples say little about a hero: rank only heroes with enough buys.
    const reliable = by.filter((r) => r.matches >= Math.max(50, Math.round(buys / 400)));
    const group = (title: string, list: typeof by, value: (r: (typeof by)[number]) => string) =>
      h("section", {}, h("h3", {}, title), h("ul", { class: "lines" }, ...list.map((r) => h("li", {}, icon(r.hero.icon, 28), h("span", { class: "cut" }, r.hero.name), h("b", {}, value(r)), h("small", { title: `${count(r.matches)} buys` }, compact(r.matches))))));
    return h(
      "div",
      { class: "thirds" },
      group("Bought most by", [...by].sort((a, b) => b.share - a.share).slice(0, 6), (r) => percent(r.share, r.share < 0.01 ? 1 : 0)),
      group("Wins most on", [...reliable].sort((a, b) => b.score - a.score).slice(0, 5), (r) => percent(r.winRate)),
      group("Wins least on", [...reliable].sort((a, b) => a.winRate - b.winRate).slice(0, 5), (r) => percent(r.winRate)),
    );
  }

  return {
    show(item: Item, body: HTMLElement, line: HTMLElement): void {
      shown = { item, body };
      line.textContent = [item.cost && `${count(item.cost)} souls`, item.slot].filter(Boolean).join(" · ");
      paint(body, skeleton(4, 26));
      store.refresh();
    },
    gone(): void {
      shown = null;
      store.refresh();
    },
  };
}
