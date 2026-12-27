// Replaces the numbers of the day of the build with the current ones from deadlock-api.com.
// Names and pictures are those on the page. If there is no answer, the page stays as it is.

import { get, rank, statsPath, tooltip, type Kind, type Row } from "../lib/tiers.ts";
import { itemDetails } from "./item-details.ts";

const stats = document.querySelector<HTMLElement>(".stats[data-kind]");
if (stats) {
  const kind = stats.dataset["kind"] as Kind;
  const cards = new Map([...stats.querySelectorAll<HTMLLIElement>("li[data-id]")].map((li) => [Number(li.dataset["id"]), li]));
  const prices = new Map([...cards].map(([id, li]) => [id, Number(li.dataset["price"])]));
  get<Row[]>(statsPath(kind))
    .then((rows) => {
      const ranks = rank(kind, rows, prices);
      if (!ranks.length) return;
      // Everyone back to the unranked, then each to their tier, best first.
      stats.querySelector(".unranked")!.append(...cards.values());
      for (const r of ranks) {
        const li = cards.get(r.id)!;
        li.querySelector("b")!.textContent = r.stat;
        li.title = tooltip(li.querySelector("span")!.textContent, r);
        stats.querySelector(`.row-${r.tier} ul`)!.append(li);
      }
      stats.querySelector(".updated")!.textContent = "updated just now";
      stats.querySelector(".board")!.removeAttribute("hidden");
      for (const el of stats.querySelectorAll(".dated")) el.removeAttribute("hidden");
      stats.querySelector(".missing")?.remove();
      if (kind === "items") itemDetails(stats, cards, ranks, rows);
    })
    .catch((error: unknown) => console.warn(`No current numbers: ${error}`));
}
