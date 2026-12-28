// What the box shows about a hero: the place in the tier list, and in tabs the items by phase, the
// order of the skills and the matchups. A tab loads when it is opened.

import { liveOrCopy } from "../lib/copies.ts";
import { compact, count, duration, percent, points } from "../lib/format.ts";
import { heroItems, heroMatchups, heroSkills, PHASES, phaseItems, type HeroCopy, type ItemRow, type Matchup, type PhaseItem, type SkillOrder } from "../lib/heroDetails.ts";
import type { Hero, Names } from "../lib/names.ts";
import { matchesIn } from "../lib/tiers.ts";
import { copied, empty, failed, h, icon, paint, skeleton, tabs } from "./dom.ts";
import type { Numbers } from "./live-tiers.ts";
import { createStore, type Loaded } from "./store.ts";

const TABS = [["items", "Items"], ["skills", "Skills"], ["matchups", "Matchups"]] as const;
type Tab = (typeof TABS)[number][0];
/** Heroes per list of the matchups. */
const PAIRS = 10;

export function heroDetails(names: Names, current: Promise<Numbers>) {
  const heroes = new Map(names.heroes.map((hero) => [hero.id, hero]));
  const items = new Map(names.items.map((item) => [item.id, item]));
  const costs = new Map(names.items.map((item) => [item.id, item.cost]));
  let shown: { hero: Hero; body: HTMLElement; line: HTMLElement } | null = null;
  let tab: Tab = "items";
  const store = createStore(draw);

  /** Live, or without an answer from the hero's file of the build. */
  const part = <T>(name: Tab, hero: Hero, live: (signal: AbortSignal) => Promise<T>, read: (copy: HeroCopy) => T | null) =>
    store.use(`${name}-${hero.id}`, (signal) => liveOrCopy(() => live(signal), `/stats/hero-details/${hero.slug}.json`, read));

  function body<T>(what: string, loaded: Loaded<{ data: T; at: number | null }>, show: (data: T) => HTMLElement): (Node | null)[] {
    if (loaded.error) return [failed(what, loaded.error, store.retry)];
    if (!loaded.data) return [skeleton(8, 40)];
    return [copied(loaded.data.at), show(loaded.data.data)];
  }

  function draw(): void {
    if (!shown) return;
    const { hero } = shown;
    const numbers = store.use("numbers", () => current).data;
    const rank = numbers?.ranks.find((r) => r.id === hero.id);
    const mark = (value: string, label: string) => h("div", { class: "figure" }, h("b", {}, value), h("span", {}, label));
    const wait = numbers ? "–" : "…";
    paint(
      shown.line,
      numbers && !numbers.live ? `Last 14 days, all ranks. Numbers from ${new Date(names.at * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.` : "Last 14 days, all ranks",
    );
    const content =
      tab === "items"
        ? body("The items", part("items", hero, (signal) => heroItems(hero.id, signal), (copy) => copy.items), (phases) => phaseLists(phases, rank?.matches ?? 0))
        : tab === "skills"
          ? body("The skill order", part("skills", hero, async (signal) => ({ order: await heroSkills(hero.id, hero.skills.map((x) => x.id), signal) }), (copy) => copy.skills), ({ order }) => skills(hero, order))
          : body("The matchups", part("matchups", hero, (signal) => heroMatchups(hero.id, signal), (copy) => copy.matchups), ({ against, beside }) =>
              h("div", { class: "thirds" }, pairs("Hard against", against), pairs("Easy against", [...against].reverse()), pairs("Good with", beside)),
            );
    paint(
      shown.body,
      h(
        "div",
        { class: "figures" },
        mark(rank?.tier ?? wait, "Tier"),
        mark(rank ? percent(rank.winRate) : wait, "Win rate"),
        mark(rank && numbers ? percent(rank.matches / matchesIn(numbers.rows)) : wait, "Pick rate"),
        mark(rank ? compact(rank.matches) : wait, "Matches"),
      ),
      tabs("Hero", TABS, tab, (id) => {
        tab = id;
        store.refresh();
      }),
      h("div", { role: "tabpanel", "aria-label": TABS.find(([id]) => id === tab)![1] }, ...content),
    );
  }

  function phaseLists(phases: ItemRow[][], heroMatches: number): HTMLElement {
    const line = (r: PhaseItem) => {
      const item = items.get(r.item)!;
      return h(
        "li",
        {},
        icon(item.icon, 36),
        h("span", {}, h("strong", {}, item.name), h("small", {}, `${percent(r.share, 0)} buy it${r.boughtAt == null ? "" : ` · ~${duration(r.boughtAt)}`}`)),
        h("span", { class: "right", title: `${count(r.matches)} buys` }, h("b", {}, percent(r.winRate)), h("small", {}, points(r.delta))),
      );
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
            core.length || situational.length ? null : empty("Not enough matches."),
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

  function skills(hero: Hero, order: SkillOrder | null): HTMLElement {
    if (!order) return empty("Not enough matches for a skill order yet.");
    const by = new Map(hero.skills.map((skill) => [skill.id, skill]));
    const level = (n: number) => (n === 0 ? "Unlock" : `Upgrade ${n}`);
    return h(
      "div",
      {},
      h("h3", {}, "Max order", h("small", {}, `${compact(order.matches)} matches`)),
      h("ol", { class: "chain" }, ...order.maxOrder.map((id) => h("li", {}, icon(by.get(id)?.icon, 32), by.get(id)?.name))),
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
              h("th", { scope: "row" }, icon(skill.icon, 28), h("span", {}, skill.name)),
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

  const pairs = (title: string, list: Matchup[]): HTMLElement => {
    const known = list.filter((m) => heroes.has(m.hero)).slice(0, PAIRS);
    return h(
      "section",
      {},
      h("h3", {}, title),
      known.length
        ? h("ul", { class: "lines" }, ...known.map((m) => h("li", {}, icon(heroes.get(m.hero)!.icon, 28), h("span", { class: "cut" }, heroes.get(m.hero)!.name), h("b", {}, percent(m.wins / m.matches)), h("small", { title: `${count(m.matches)} matches` }, compact(m.matches)))))
        : empty("Not enough matches."),
    );
  };

  return {
    show(hero: Hero, body: HTMLElement, line: HTMLElement): void {
      shown = { hero, body, line };
      tab = "items";
      store.refresh();
    },
    gone(): void {
      shown = null;
      store.refresh();
    },
  };
}
