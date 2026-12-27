// The tier lists of the stats pages, worked out when the site is built, the same way the app does
// it: the last 14 days, all ranks. The visitor's browser asks no one.

const API = "https://api.deadlock-api.com";
const DAY = 24 * 3600;
export const DAYS = 14;

export type TierId = "S" | "A" | "B" | "C" | "D" | "F";
export type Entry = { name: string; image: string; winRate: number; stat: string; matches: number; score: number; tier: TierId };
export type Tier = { id: TierId; hint: string; entries: Entry[] };

const HERO_TIERS: [TierId, number, string][] = [["S", 0.53, "53%+"], ["A", 0.515, "51.5%+"], ["B", 0.5, "50%+"], ["C", 0.485, "48.5%+"], ["D", 0.47, "47%+"], ["F", -1, "below"]];
/** Items by the win rate against items of the same price: the plain one puts every expensive item on top. */
const ITEM_TIERS: [TierId, number, string][] = [["S", 0.025, "+2.5 or more"], ["A", 0.01, "+1"], ["B", 0, "+0"], ["C", -0.01, "−1"], ["D", -0.025, "−2.5"], ["F", -Infinity, "below"]];

type Row = { wins: number; matches: number };

/** Lower bound of the win rate, so few matches don't top the list by luck. */
function wilsonLower({ wins, matches }: Row, z = 1.96): number {
  const p = wins / matches;
  return (p + (z * z) / (2 * matches) - z * Math.sqrt((p * (1 - p) + (z * z) / (4 * matches)) / matches)) / (1 + (z * z) / matches);
}

/** "upgrade_six_geese" as "Six Geese": new items can come without a name. */
const readableName = (name: string) =>
  /^upgrade_\w+$/.test(name) ? name.slice(8).split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ") : name;

const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`;

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

const since = () => (Math.floor(Date.now() / 1000 / DAY) - DAYS) * DAY;

const group = (tiers: [TierId, number, string][], entries: Entry[]): Tier[] =>
  tiers.map(([id, , hint]) => ({ id, hint, entries: entries.filter((e) => e.tier === id).sort((a, b) => b.score - a.score) }));

async function heroes(): Promise<Tier[]> {
  type Hero = { id: number; name: string; player_selectable?: boolean; disabled?: boolean; images: { icon_image_small_webp?: string } };
  const [assets, stats] = await Promise.all([
    get<Hero[]>("/v1/assets/heroes?only_active=true"),
    get<(Row & { hero_id: number })[]>(`/v1/analytics/hero-stats?min_unix_timestamp=${since()}`),
  ]);
  const byId = new Map(assets.filter((h) => h.player_selectable !== false && !h.disabled).map((h) => [h.id, h]));
  const entries = stats.flatMap((r): Entry[] => {
    const hero = byId.get(r.hero_id);
    const image = hero?.images.icon_image_small_webp;
    if (!hero || !image || !r.matches) return [];
    const score = wilsonLower(r);
    const tier = HERO_TIERS.find(([, min]) => score >= min)?.[0] ?? "F";
    return [{ name: hero.name, image, winRate: r.wins / r.matches, stat: percent(r.wins / r.matches), matches: r.matches, score, tier }];
  });
  return group(HERO_TIERS, entries);
}

async function items(): Promise<Tier[]> {
  type Item = { id: number; name?: string; type?: string; shopable?: boolean; item_tier?: number; shop_image_webp?: string; image_webp?: string };
  const [assets, stats] = await Promise.all([
    get<Item[]>("/v1/assets/items"),
    get<(Row & { item_id: number })[]>(`/v1/analytics/item-stats?min_unix_timestamp=${since()}&min_matches=200`),
  ]);
  const byId = new Map(assets.filter((i) => i.type === "upgrade" && i.shopable).map((i) => [i.id, i]));
  const known = stats.filter((r) => byId.has(r.item_id) && r.matches > 0);
  // Wins and matches of all items that cost the same.
  const prices = new Map<number, Row>();
  for (const r of known) {
    const price = byId.get(r.item_id)!.item_tier ?? 0;
    const sum = prices.get(price) ?? { wins: 0, matches: 0 };
    prices.set(price, { wins: sum.wins + r.wins, matches: sum.matches + r.matches });
  }
  const entries = known.flatMap((r): Entry[] => {
    const item = byId.get(r.item_id)!;
    const image = item.shop_image_webp ?? item.image_webp;
    if (!item.name || !image) return [];
    const usual = prices.get(item.item_tier ?? 0)!;
    const delta = r.wins / r.matches - usual.wins / usual.matches;
    const tier = ITEM_TIERS.find(([, min]) => delta >= min)?.[0] ?? "F";
    const stat = `${delta >= 0 ? "+" : "−"}${Math.abs(delta * 100).toFixed(1)}`;
    return [{ name: readableName(item.name), image, winRate: r.wins / r.matches, stat, matches: r.matches, score: delta, tier }];
  });
  return group(ITEM_TIERS, entries);
}

/** `null` when deadlock-api.com does not answer: the site still builds, and the page says so. */
const orNothing = (load: () => Promise<Tier[]>) =>
  load().catch((error: unknown) => {
    console.warn(`No tier list: ${error}`);
    return null;
  });

export const heroTiers = () => orNothing(heroes);
export const itemTiers = () => orNothing(items);
