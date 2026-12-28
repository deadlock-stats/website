// The tier rules, the same as the app's: the last 14 days, all ranks. Used twice: when the site is
// built, and in the visitor's browser, which asks deadlock-api.com for the current numbers.

import { daysAgo, get, query } from "./api.ts";
import { wilsonLower } from "./wilson.ts";

export const DAYS = 14;

export type Kind = "heroes" | "items";
export type TierId = "S" | "A" | "B" | "C" | "D" | "F";
/** What is kept of an answer; `id` is the hero's or the item's. */
export type Row = { id: number; wins: number; matches: number; sold: number | null; boughtAt: number | null };
export type Rank = { id: number; winRate: number; stat: string; matches: number; score: number; tier: TierId };

type Rule = [TierId, number, string];
const HERO_TIERS: Rule[] = [["S", 0.53, "53%+"], ["A", 0.515, "51.5%+"], ["B", 0.5, "50%+"], ["C", 0.485, "48.5%+"], ["D", 0.47, "47%+"], ["F", -1, "below"]];
/** Items by the win rate against items of the same price: the plain one puts every expensive item on top. */
const ITEM_TIERS: Rule[] = [["S", 0.025, "+2.5 or more"], ["A", 0.01, "+1"], ["B", 0, "+0"], ["C", -0.01, "−1"], ["D", -0.025, "−2.5"], ["F", -Infinity, "below"]];
export const TIERS: Record<Kind, Rule[]> = { heroes: HERO_TIERS, items: ITEM_TIERS };

export const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`;

export const tooltip = (name: string, { winRate, matches }: Rank) => `${name}: ${percent(winRate)} win rate, ${matches.toLocaleString("en-US")} matches`;

type Answer = { hero_id?: number; item_id?: number; wins: number; matches: number; bucket?: number; sold?: number | null; avg_buy_time_s?: number | null };

/** Where the numbers of the tier lists come from, and what is kept of them. */
export const stats = (kind: Kind) => ({
  path: kind === "heroes" ? `/v1/analytics/hero-stats${query({ min_unix_timestamp: daysAgo(DAYS) })}` : `/v1/analytics/item-stats${query({ min_unix_timestamp: daysAgo(DAYS), min_matches: 200 })}`,
  pick: (answer: Answer[]) => answer.map((r): Row => ({ id: r.hero_id ?? r.item_id ?? 0, wins: r.wins, matches: r.matches, sold: r.sold ?? null, boughtAt: r.avg_buy_time_s ?? null })),
});

export const liveRows = (kind: Kind, signal?: AbortSignal): Promise<Row[]> => {
  const { path, pick } = stats(kind);
  return get<Row[]>(path, { signal, pick });
};

/** Every item split by the hero that bought it: one answer serves the details of every item. */
export const itemHeroes = () => ({
  path: `/v1/analytics/item-stats${query({ min_unix_timestamp: daysAgo(DAYS), min_matches: 20, bucket: "hero" })}`,
  pick: (answer: Answer[]) => answer.map((r): Split["rows"][number] => [r.item_id!, r.bucket!, r.wins, r.matches]),
});

/** Who buys what: `[item, hero, wins, buys]`, and how many matches each hero played. */
export type Split = { rows: [number, number, number, number][]; games: [number, number][] };

export async function itemSplit(signal?: AbortSignal): Promise<Split> {
  const { path, pick } = itemHeroes();
  const [rows, heroes] = await Promise.all([get<Split["rows"]>(path, { signal, pick }), liveRows("heroes", signal)]);
  return { rows, games: heroes.map((r) => [r.id, r.matches]) };
}

const tierOf = (kind: Kind, score: number) => TIERS[kind].find(([, min]) => score >= min)?.[0] ?? "F";

/** Players in a match: every one of them picked a hero. */
const PLAYERS = 12;
/** How many matches the numbers of all heroes come from. */
export const matchesIn = (rows: { matches: number }[]): number => rows.reduce((sum, r) => sum + r.matches, 0) / PLAYERS;

/** Best first. `prices` holds every hero or item the page can show; a hero's price is 0. */
export function rank(kind: Kind, rows: Row[], prices: Map<number, number>): Rank[] {
  const known = rows.filter((r) => prices.has(r.id) && r.matches > 0);
  // Wins and matches of all items that cost the same.
  const usual = new Map<number, { wins: number; matches: number }>();
  for (const r of known) {
    const price = prices.get(r.id)!;
    const sum = usual.get(price) ?? { wins: 0, matches: 0 };
    usual.set(price, { wins: sum.wins + r.wins, matches: sum.matches + r.matches });
  }
  return known
    .map((r): Rank => {
      const winRate = r.wins / r.matches;
      const same = usual.get(prices.get(r.id)!)!;
      const score = kind === "heroes" ? wilsonLower(r.wins, r.matches) : winRate - same.wins / same.matches;
      const stat = kind === "heroes" ? percent(winRate) : `${score >= 0 ? "+" : "−"}${Math.abs(score * 100).toFixed(1)}`;
      return { id: r.id, winRate, stat, matches: r.matches, score, tier: tierOf(kind, score) };
    })
    .sort((a, b) => b.score - a.score);
}
