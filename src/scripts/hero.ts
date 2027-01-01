// Replaces the numbers of the build on a hero's page with the current ones from deadlock-api.com, each
// part when it comes into sight. Without an answer, or with an empty one, a part stays as it is, with its date.

import "./finder.ts";
import { heroItems, heroMatchups, heroSkills } from "../lib/heroDetails.ts";
import { figures, matchupLine, matchupLists, phaseLists, skillTable, standingLine } from "../lib/heroParts.ts";
import { loadNames, type Hero, type Names } from "../lib/names.ts";
import { liveRows, rank } from "../lib/tiers.ts";
import { h, paint } from "./dom.ts";

const page = document.querySelector<HTMLElement>(".hero-page")!;
const part = (name: string) => page.querySelector<HTMLElement>(`[data-part="${name}"]`)!;

/** An empty answer says nothing about the hero, so it must not replace the numbers of the build. */
function need(some: boolean): void {
  if (!some) throw new Error("the answer is empty");
}

function start(names: Names, hero: Hero): void {
  const current = liveRows("heroes").then((rows) => {
    need(rows.length > 0);
    return { rows, ranks: rank("heroes", rows, new Map(names.heroes.map((x) => [x.id, 0]))) };
  });

  const parts: Record<string, () => Promise<void>> = {
    figures: async () => {
      const { rows, ranks } = await current;
      part("standing").textContent = standingLine(hero.name, ranks, hero.id);
      paint(part("figures"), figures(h, ranks.find((r) => r.id === hero.id), rows, "–"));
    },
    items: async () => {
      const [phases, { ranks }] = await Promise.all([heroItems(hero.id), current]);
      need(phases.some((rows) => rows.length > 0));
      paint(part("items"), phaseLists(h, phases, ranks.find((r) => r.id === hero.id)?.matches ?? 0, names.items));
    },
    skills: async () => {
      const order = await heroSkills(hero.id, hero.skills.map((x) => x.id));
      need(order != null);
      paint(part("skills"), skillTable(h, hero, order));
    },
    matchups: async () => {
      const matchups = await heroMatchups(hero.id);
      need(matchups.against.length + matchups.beside.length > 0);
      part("matchups-line").textContent = matchupLine(hero.name, matchups, names.heroes);
      paint(part("matchups"), matchupLists(h, matchups, names.heroes));
    },
  };

  const seen = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        seen.unobserve(target);
        const name = (target as HTMLElement).dataset["part"]!;
        parts[name]!().then(
          () => (part(`${name}-date`).textContent = "updated just now"),
          (error: unknown) => console.warn(`No current numbers: ${error}`),
        );
      }
    },
    { rootMargin: "200px" },
  );
  for (const name of Object.keys(parts)) seen.observe(part(name));
}

void loadNames().then((names) => {
  const hero = names?.heroes.find((x) => x.slug === page.dataset["hero"]);
  if (names && hero) start(names, hero);
});
