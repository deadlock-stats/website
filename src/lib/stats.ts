// What the stats pages are built with: names and pictures of the heroes and items, and the numbers
// of the day of the build, which the page shows until the visitor's browser has newer ones.

import { get, rank, statsPath, type Kind, type Rank, type Row } from "./tiers.ts";

/** `price` is the item's price tier, `cost` the same in souls. */
export type Card = { id: number; name: string; image: string; price: number; cost?: number | undefined; slot?: string | undefined };
export type List = { cards: Card[]; ranks: Rank[] };

/** "upgrade_six_geese" as "Six Geese": new items can come without a name. */
const readableName = (name: string) =>
  /^upgrade_\w+$/.test(name) ? name.slice(8).split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ") : name;

export async function heroes(): Promise<Card[]> {
  type Hero = { id: number; name: string; player_selectable?: boolean; disabled?: boolean; images: { icon_image_small_webp?: string } };
  const assets = await get<Hero[]>("/v1/assets/heroes?only_active=true");
  return assets.flatMap((h) => {
    const image = h.images.icon_image_small_webp;
    return h.player_selectable !== false && !h.disabled && image ? [{ id: h.id, name: h.name, image, price: 0 }] : [];
  });
}

async function items(): Promise<Card[]> {
  type Item = { id: number; name?: string; type?: string; shopable?: boolean; item_tier?: number; cost?: number; item_slot_type?: string; shop_image_webp?: string; image_webp?: string };
  const assets = await get<Item[]>("/v1/assets/items");
  return assets.flatMap((i) => {
    const image = i.shop_image_webp ?? i.image_webp;
    return i.type === "upgrade" && i.shopable && i.name && image ? [{ id: i.id, name: readableName(i.name), image, price: i.item_tier ?? 0, cost: i.cost, slot: i.item_slot_type }] : [];
  });
}

/** `null` when deadlock-api.com does not answer: the site still builds, and the page says so. */
export async function tierList(kind: Kind): Promise<List | null> {
  const failed = (error: unknown) => {
    console.warn(`No tier list: ${error}`);
    return null;
  };
  const cards = await (kind === "heroes" ? heroes() : items()).catch(failed);
  if (!cards) return null;
  const rows = (await get<Row[]>(statsPath(kind)).catch(failed)) ?? [];
  return { cards, ranks: rank(kind, rows, new Map(cards.map((c) => [c.id, c.price]))) };
}
