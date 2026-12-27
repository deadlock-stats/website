// What the app shows about an item: its numbers, and on which heroes it is bought and wins.

import { itemSplit, percent, wilsonLower, type Rank, type Row, type Split } from "../lib/tiers.ts";

const compact = (n: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", className = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

export function itemDetails(stats: HTMLElement, cards: Map<number, HTMLLIElement>, ranks: Rank[], rows: Row[]): void {
  const panel = stats.querySelector<HTMLElement>("#item")!;
  const part = (selector: string) => panel.querySelector<HTMLElement>(selector)!;
  const buyers = new Map([...stats.querySelectorAll<HTMLLIElement>(".buyers li")].map((li) => [Number(li.dataset["hero"]), li]));

  // Asked for with the first item someone opens, not with the page: they are large answers.
  let own: Promise<Split | null> | null = null;
  let live: Promise<Split> | null = null;
  const load = () =>
    (live ??= itemSplit().catch((error: unknown) => {
      live = null;
      throw error;
    }));

  let shown = 0;

  function open(id: number, rank: Rank) {
    shown = id;
    const li = cards.get(id)!;
    const row = rows.find((r) => r.item_id === id)!;
    const { cost, slot } = li.dataset;
    part("#item-title").textContent = li.querySelector("span")!.textContent;
    part(".item-price").textContent = [cost && `${Number(cost).toLocaleString("en-US")} souls`, slot].filter(Boolean).join(" · ");
    part(".item-art").replaceChildren(li.querySelector("img")!.cloneNode());

    const list = part("dl");
    list.replaceChildren();
    const fact = (name: string, value: string) => {
      const dd = el("dd", value);
      list.append(el("dt", name), dd);
      return dd;
    };
    fact("Win rate", `${percent(rank.winRate)} (${rank.stat} vs. same price)`);
    const bought = fact("Bought in", `${compact(rank.matches)} buys`);
    if (row.avg_buy_time_s != null) fact("Bought at", `~${clock(row.avg_buy_time_s)} on average`);
    if (row.sold != null) fact("Sold again", `${Math.round((row.sold / row.matches) * 100)}% of buys`);

    const heroes = part(".item-heroes");
    heroes.replaceChildren(el("p", "Loading heroes…", "quiet"));
    panel.showPopover();
    panel.scrollTop = 0;

    let current = false;
    const copy = (own ??= fetch("/stats/item-heroes.json")
      .then((res) => res.json() as Promise<Split | null>)
      .catch(() => null));
    const show = ({ rows: itemRows, games: heroGames }: Split) => {
        // Every player of every match once: the base for "bought in x% of games".
        const games = heroGames.reduce((sum, [, matches]) => sum + matches, 0);
        if (games) bought.textContent = `${percent(rank.matches / games)} of games · ${compact(rank.matches)} buys`;
        const played = new Map(heroGames);
        const by = itemRows
          .filter(([item, hero, , matches]) => item === id && matches > 0 && buyers.has(hero))
          .map(([, hero, wins, matches]) => ({
            hero: buyers.get(hero)!,
            matches,
            winRate: wins / matches,
            score: wilsonLower({ wins, matches }),
            share: matches / (played.get(hero) || matches),
          }));
        if (!by.length) return heroes.replaceChildren(el("p", "Not enough buys.", "quiet"));
        // Small samples say little about a hero: rank only heroes with enough buys.
        const reliable = by.filter((r) => r.matches >= Math.max(50, Math.round(rank.matches / 400)));
        const group = (title: string, list: typeof by, value: (r: (typeof by)[number]) => string) => {
          const ul = el("ul");
          for (const r of list) {
            const line = r.hero.cloneNode(true) as HTMLLIElement;
            line.append(el("b", value(r)), el("small", compact(r.matches)));
            ul.append(line);
          }
          return [el("h3", title), ul];
        };
        heroes.replaceChildren(
          ...group("Bought most by", [...by].sort((a, b) => b.share - a.share).slice(0, 6), (r) => `${(r.share * 100).toFixed(r.share < 0.01 ? 1 : 0)}%`),
          ...group("Wins most on", [...reliable].sort((a, b) => b.score - a.score).slice(0, 5), (r) => percent(r.winRate)),
          ...group("Wins least on", [...reliable].sort((a, b) => a.winRate - b.winRate).slice(0, 5), (r) => percent(r.winRate)),
        );
    };

    // The site's own copy shows at once; the current numbers replace it when they arrive.
    void copy.then((split) => {
      if (split && shown === id && !current) show(split);
    });
    load()
      .then((split) => {
        current = true;
        if (shown === id) show(split);
      })
      .catch(async (error: unknown) => {
        console.warn(`No current hero split: ${error}`);
        if (!(await copy) && shown === id) heroes.replaceChildren(el("p", "The heroes could not be loaded.", "quiet"));
      });
  }

  for (const r of ranks) {
    const li = cards.get(r.id)!;
    const button = el("button", "", "pick");
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    button.append(...li.childNodes);
    button.addEventListener("click", () => open(r.id, r));
    li.append(button);
  }
  stats.querySelector(".hint")?.removeAttribute("hidden");
}
