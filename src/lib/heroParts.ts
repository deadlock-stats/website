// What a hero's numbers look like: the same lists for the build of the hero's page and for the browser,
// which puts the live numbers in. Each brings its own way to make an element.

import { compact, count, duration, percent, points } from "./format.ts";
import { PHASES, phaseItems, type ItemRow, type Matchup, type Matchups, type PhaseItem, type SkillOrder } from "./heroDetails.ts";
import { hrefOf, type Hero, type Item } from "./names.ts";
import { matchesIn, type Rank, type Row } from "./tiers.ts";

type Tag = "a" | "b" | "div" | "h3" | "h4" | "img" | "li" | "ol" | "p" | "section" | "small" | "span" | "strong" | "table" | "td" | "th" | "tr" | "ul";
export type Make<N> = (tag: Tag, props?: Record<string, string | number | boolean | null | undefined>, ...children: (N | string | number | null | undefined | false)[]) => N;

/** Heroes per list of the matchups. */
const PAIRS = 10;

const picture = <N>(h: Make<N>, src: string | undefined, size: 28 | 32 | 36): N =>
  src ? h("img", { class: `icon i${size}`, alt: "", width: size, height: size, loading: "lazy", decoding: "async", src }) : h("span", { class: `icon blank i${size}` });
const nothing = <N>(h: Make<N>, text: string): N => h("p", { class: "quiet nothing" }, text);

/** `wait` stands where a number is not there yet, or not at all. */
export function figures<N>(h: Make<N>, rank: Rank | undefined, rows: Row[], wait: string): N {
  const mark = (value: string, label: string) => h("div", { class: "figure" }, h("b", {}, value), h("span", {}, label));
  return h(
    "div",
    { class: "figures" },
    mark(rank?.tier ?? wait, "Tier"),
    mark(rank ? percent(rank.winRate) : wait, "Win rate"),
    mark(rank ? percent(rank.matches / matchesIn(rows)) : wait, "Pick rate"),
    mark(rank ? compact(rank.matches) : wait, "Matches"),
  );
}

export function phaseLists<N>(h: Make<N>, phases: ItemRow[][], heroMatches: number, all: Item[]): N {
  const items = new Map(all.map((item) => [item.id, item]));
  const costs = new Map(all.map((item) => [item.id, item.cost]));
  const line = (r: PhaseItem) => {
    const item = items.get(r.item)!;
    const what = [picture(h, item.icon, 36), h("span", {}, h("strong", {}, item.name), h("small", {}, `${percent(r.share, 0)} buy it${r.boughtAt == null ? "" : ` · ~${duration(r.boughtAt)}`}`))];
    return h("li", {}, h("a", { href: hrefOf("items", item) }, ...what), h("span", { class: "right", title: `${count(r.matches)} buys` }, h("b", {}, percent(r.winRate)), h("small", {}, points(r.delta))));
  };
  return h(
    "div",
    {},
    h(
      "div",
      { class: "thirds" },
      ...PHASES.map((phase, i) => {
        const { core, situational } = phaseItems(phases[i] ?? [], costs, heroMatches);
        return h(
          "section",
          {},
          h("h3", {}, phase.label, h("small", {}, phase.range)),
          core.length || situational.length ? null : nothing(h, "Not enough matches."),
          core.length > 0 && h("h4", {}, "Core"),
          core.length > 0 && h("ul", { class: "lines" }, ...core.map(line)),
          situational.length > 0 && h("h4", {}, "Situational"),
          situational.length > 0 && h("ul", { class: "lines" }, ...situational.map(line)),
        );
      }),
    ),
    h("p", { class: "quiet" }, "Win rate, and below it the points above items of the same price bought in the same phase."),
  );
}

export function skillTable<N>(h: Make<N>, hero: Hero, order: SkillOrder | null): N {
  if (!order) return nothing(h, "Not enough matches for a skill order yet.");
  const by = new Map(hero.skills.map((skill) => [skill.id, skill]));
  const level = (n: number) => (n === 0 ? "Unlock" : `Upgrade ${n}`);
  return h(
    "div",
    {},
    h("h3", {}, "Max order", h("small", {}, `${compact(order.matches)} matches`)),
    h("ol", { class: "chain" }, ...order.maxOrder.map((id) => h("li", {}, picture(h, by.get(id)?.icon, 32), by.get(id)?.name))),
    h(
      "div",
      { class: "table", role: "region", tabindex: 0, "aria-label": "Skill order, one column per point" },
      h(
        "table",
        { class: "skills" },
        ...hero.skills.map((skill) =>
          h(
            "tr",
            {},
            h("th", { scope: "row" }, picture(h, skill.icon, 28), h("span", {}, skill.name)),
            ...order.steps.map((step, i) =>
              step.skill !== skill.id
                ? h("td")
                : h("td", { class: `level-${step.level}`, title: [level(step.level), step.share == null ? "finishes the skills already started" : `${Math.round(step.share * 100)}% of players pick this here`].join(" · ") }, h("b", {}, i + 1), h("small", {}, step.level === 0 ? "U" : step.level)),
            ),
          ),
        ),
      ),
    ),
    h("p", { class: "quiet" }, "The most common pick at each of the 16 points. U is the unlock, 1 to 3 are the upgrades."),
  );
}

export function matchupLists<N>(h: Make<N>, { against, beside }: Matchups, all: Hero[]): N {
  const heroes = new Map(all.map((hero) => [hero.id, hero]));
  const line = (m: Matchup) => {
    const hero = heroes.get(m.hero)!;
    const who = [picture(h, hero.icon, 28), h("span", { class: "cut" }, hero.name)];
    return h("li", {}, h("a", { href: hrefOf("heroes", hero) }, ...who), h("b", {}, percent(m.wins / m.matches)), h("small", { title: `${count(m.matches)} matches` }, compact(m.matches)));
  };
  const pairs = (title: string, list: Matchup[]) => {
    const known = list.filter((m) => heroes.has(m.hero)).slice(0, PAIRS);
    return h("section", {}, h("h3", {}, title), known.length ? h("ul", { class: "lines" }, ...known.map(line)) : nothing(h, "Not enough matches."));
  };
  return h("div", { class: "thirds" }, pairs("Hard against", against), pairs("Easy against", [...against].reverse()), pairs("Good with", beside));
}

/** The numbers of a hero in one sentence. */
export function standingLine(name: string, ranks: Rank[], id: number): string {
  const at = ranks.findIndex((r) => r.id === id);
  const rank = ranks[at];
  return rank ? `${name} wins ${percent(rank.winRate)} of matches. That is tier ${rank.tier}, and place ${at + 1} of ${ranks.length} heroes.` : `${name} has not enough matches in the last 14 days.`;
}

/** Who a hero does worst and best against. */
export function matchupLine(name: string, { against }: Matchups, all: Hero[]): string {
  const names = new Map(all.map((hero) => [hero.id, hero.name]));
  const known = against.flatMap((m) => names.get(m.hero) ?? []);
  if (known.length < 6) return "";
  const list = ([a, b, c]: string[]) => `${a}, ${b} and ${c}`;
  return `${name} wins least against ${list(known.slice(0, 3))}, and most against ${list(known.slice(-3).reverse())}.`;
}
