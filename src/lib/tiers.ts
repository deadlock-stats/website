// The tier rules, the same as the app's: the last 14 days, all ranks. Used twice: when the site is
// built, and in the visitor's browser, which asks deadlock-api.com for the current numbers.

export const API = "https://api.deadlock-api.com";
const DAY = 24 * 3600;
export const DAYS = 14;

export type Kind = "heroes" | "items";
export type TierId = "S" | "A" | "B" | "C" | "D" | "F";
export type Row = { hero_id?: number; item_id?: number; wins: number; matches: number; bucket?: number; sold?: number | null; avg_buy_time_s?: number | null };
export type Rank = { id: number; winRate: number; stat: string; matches: number; score: number; tier: TierId };

type Rule = [TierId, number, string];
const HERO_TIERS: Rule[] = [["S", 0.53, "53%+"], ["A", 0.515, "51.5%+"], ["B", 0.5, "50%+"], ["C", 0.485, "48.5%+"], ["D", 0.47, "47%+"], ["F", -1, "below"]];
/** Items by the win rate against items of the same price: the plain one puts every expensive item on top. */
const ITEM_TIERS: Rule[] = [["S", 0.025, "+2.5 or more"], ["A", 0.01, "+1"], ["B", 0, "+0"], ["C", -0.01, "−1"], ["D", -0.025, "−2.5"], ["F", -Infinity, "below"]];
export const TIERS: Record<Kind, Rule[]> = { heroes: HERO_TIERS, items: ITEM_TIERS };

export const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`;

export const tooltip = (name: string, { winRate, matches }: Rank) => `${name}: ${percent(winRate)} win rate, ${matches.toLocaleString("en-US")} matches`;

export async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

export function statsPath(kind: Kind): string {
  const since = (Math.floor(Date.now() / 1000 / DAY) - DAYS) * DAY;
  return kind === "heroes" ? `/v1/analytics/hero-stats?min_unix_timestamp=${since}` : `/v1/analytics/item-stats?min_unix_timestamp=${since}&min_matches=200`;
}

/** Every item split by the hero that bought it: one answer serves the details of every item. */
export const itemHeroesPath = () => `${statsPath("items").replace("min_matches=200", "min_matches=20")}&bucket=hero`;

/** Who buys what: `[item, hero, wins, buys]`, and how many matches each hero played. */
export type Split = { rows: [number, number, number, number][]; games: [number, number][] };

export async function itemSplit(): Promise<Split> {
  const [items, heroes] = await Promise.all([get<Row[]>(itemHeroesPath()), get<Row[]>(statsPath("heroes"))]);
  return {
    rows: items.map((r) => [r.item_id!, r.bucket!, r.wins, r.matches]),
    games: heroes.map((r) => [r.hero_id!, r.matches]),
  };
}

/** Lower bound of the win rate, so few matches don't top the list by luck. */
export function wilsonLower({ wins, matches }: Row, z = 1.96): number {
  const p = wins / matches;
  return (p + (z * z) / (2 * matches) - z * Math.sqrt((p * (1 - p) + (z * z) / (4 * matches)) / matches)) / (1 + (z * z) / matches);
}

const tierOf = (kind: Kind, score: number) => TIERS[kind].find(([, min]) => score >= min)?.[0] ?? "F";

/** Best first. `prices` holds every hero or item the page can show; a hero's price is 0. */
export function rank(kind: Kind, rows: Row[], prices: Map<number, number>): Rank[] {
  const known = rows.map((row) => ({ ...row, id: (kind === "heroes" ? row.hero_id : row.item_id) ?? 0 })).filter((r) => prices.has(r.id) && r.matches > 0);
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
      const score = kind === "heroes" ? wilsonLower(r) : winRate - same.wins / same.matches;
      const stat = kind === "heroes" ? percent(winRate) : `${score >= 0 ? "+" : "−"}${Math.abs(score * 100).toFixed(1)}`;
      return { id: r.id, winRate, stat, matches: r.matches, score, tier: tierOf(kind, score) };
    })
    .sort((a, b) => b.score - a.score);
}
