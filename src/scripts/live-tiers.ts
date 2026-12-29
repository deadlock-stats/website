// Replaces the numbers of the day of the build with the current ones from deadlock-api.com, and opens
// the box with the details of an item. If there is no answer, the page stays as it is.

import "./finder.ts";
import { hrefOf, loadNames } from "../lib/names.ts";
import { liveRows, rank, tooltip, type Kind, type Rank, type Row } from "../lib/tiers.ts";
import { detailBox } from "./box.ts";
import { itemDetails } from "./item-details.ts";

/** `live` is false for the numbers of the day of the build. */
export type Numbers = { rows: Row[]; ranks: Rank[]; live: boolean };

const tiers = document.querySelector<HTMLElement>(".tiers");
// Heroes had a box here too: a link to one from then, /stats/heroes#haze, leads to the page of the hero.
const moved = tiers?.dataset["kind"] === "heroes" && location.hash && [...tiers.querySelectorAll<HTMLAnchorElement>(".pick")].find((a) => a.pathname === hrefOf("heroes", { slug: location.hash.slice(1).toLowerCase() }));
if (moved) location.replace(moved.href);
else if (tiers) {
  const kind = tiers.dataset["kind"] as Kind;
  const cards = new Map([...tiers.querySelectorAll<HTMLLIElement>("li[data-id]")].map((li) => [Number(li.dataset["id"]), li]));
  const prices = new Map([...cards].map(([id, li]) => [id, Number(li.dataset["price"])]));

  const built = (): Numbers => {
    const optional = (value: string | undefined) => (value ? Number(value) : null);
    const rows = [...cards].flatMap(([id, { dataset: d }]): Row[] => (d["matches"] ? [{ id, wins: Number(d["wins"]), matches: Number(d["matches"]), sold: optional(d["sold"]), boughtAt: optional(d["bought"]) }] : []));
    return { rows, ranks: rank(kind, rows, prices), live: false };
  };

  const current: Promise<Numbers> = liveRows(kind)
    .then((rows): Numbers => {
      const ranks = rank(kind, rows, prices);
      if (!ranks.length) return built();
      // Everyone back to the unranked, then each to their tier, best first.
      tiers.querySelector(".unranked")!.append(...cards.values());
      for (const r of ranks) {
        const li = cards.get(r.id)!;
        li.querySelector("b")!.textContent = r.stat;
        li.title = tooltip(li.querySelector("span")!.textContent, r);
        tiers.querySelector(`.row-${r.tier} ul`)!.append(li);
      }
      document.querySelector(".updated")!.textContent = "updated just now";
      tiers.querySelector(".board")!.removeAttribute("hidden");
      for (const el of document.querySelectorAll(".dated")) el.removeAttribute("hidden");
      document.querySelector(".missing")?.remove();
      return { rows, ranks, live: true };
    })
    .catch((error: unknown) => {
      console.warn(`No current numbers: ${error}`);
      return built();
    });

  if (kind === "items") {
    void loadNames().then((names) => {
      if (!names) return;
      const { show, gone } = itemDetails(names, current);
      detailBox((slug) => names.items.find((x) => x.slug === slug), show, gone);
    });
  }
}
