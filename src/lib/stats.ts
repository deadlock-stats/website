// What the stats pages are built with: names and pictures of heroes, items and ranks, and the numbers
// of the day of the build, which the pages show until the visitor's browser has newer ones.

import { getImage } from "astro:assets";
import { ask, builtAt } from "./build.ts";
import { counters, itemsOf, matchupsOf, skillOrderOf, synergies, type HeroCopy, type ItemRow, type PairRow, type SkillOrder } from "./heroDetails.ts";
import type { Hero, Item, Names } from "./names.ts";
import { SEASONS, type SeasonAnswer } from "./player.ts";
import type { ObjectivePositions } from "./replay.ts";
import { rank, stats, type Kind, type Rank, type Row } from "./tiers.ts";

/** `price` is the item's price tier, `cost` the same in souls. Both are 0 for a hero. `portrait` is the hero's tall picture, `code` the game's own name. */
export type Card = { id: number; name: string; slug: string; image: string; portrait: string | null; price: number; cost: number; slot: string; code: string; skills: { id: number; name: string; image: string; code: string }[] };
export type List = { cards: Card[]; ranks: Rank[]; rows: Row[] };

/** "upgrade_six_geese" as "Six Geese": new items can come without a name. */
const readableName = (name: string) =>
  /^upgrade_\w+$/.test(name) ? name.slice(8).split("_").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ") : name;

/** The end of an address: `/stats/heroes/lady-geist`, `/stats/items#extra-health`. */
const slugOf = (name: string) => name.normalize("NFKD").toLowerCase().replaceAll(/[^a-z0-9]+/g, "-").replaceAll(/^-|-$/g, "");

type ItemAnswer = { id: number; class_name: string; name?: string; type?: string; shopable?: boolean; item_tier?: number; cost?: number; item_slot_type?: string; shop_image_webp?: string; image_webp?: string };
type HeroAnswer = { id: number; name: string; player_selectable?: boolean; disabled?: boolean; images: { icon_image_small_webp?: string; icon_hero_card_webp?: string }; items?: Record<string, string> };

const itemAnswers = () => ask<ItemAnswer[]>({ path: "/v1/assets/items" });

export async function heroes(): Promise<Card[]> {
  const [answer, items] = await Promise.all([ask<HeroAnswer[]>({ path: "/v1/assets/heroes?only_active=true" }), itemAnswers()]);
  const abilities = new Map((items ?? []).filter((i) => i.type === "ability").map((i) => [i.class_name, i]));
  return (answer ?? [])
    .flatMap((h) => {
      const image = h.images.icon_image_small_webp;
      if (h.player_selectable === false || h.disabled || !image) return [];
      const skills = ["signature1", "signature2", "signature3", "signature4"].flatMap((slot) => {
        const skill = abilities.get(h.items?.[slot] ?? "");
        return skill?.name && skill.image_webp ? [{ id: skill.id, name: skill.name, image: skill.image_webp, code: skill.class_name }] : [];
      });
      return [{ id: h.id, name: h.name, slug: slugOf(h.name), image, portrait: h.images.icon_hero_card_webp ?? null, price: 0, cost: 0, slot: "", code: "", skills }];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function items(): Promise<Card[]> {
  return ((await itemAnswers()) ?? []).flatMap((i) => {
    const image = i.shop_image_webp ?? i.image_webp;
    if (i.type !== "upgrade" || !i.shopable || !i.name || !image) return [];
    const name = readableName(i.name);
    return [{ id: i.id, name, slug: slugOf(name), image, portrait: null, price: i.item_tier ?? 0, cost: i.cost ?? 0, slot: i.item_slot_type ?? "", code: i.class_name, skills: [] }];
  });
}

/** `null` when deadlock-api.com does not answer: the site still builds, and the page says so. */
export async function tierList(kind: Kind): Promise<List | null> {
  const cards = await (kind === "heroes" ? heroes() : items());
  if (!cards.length) return null;
  const rows = (await ask<Row[]>(stats(kind))) ?? [];
  return { cards, rows, ranks: rank(kind, rows, new Map(cards.map((c) => [c.id, c.price]))) };
}

async function detailsOf(hero: Card): Promise<HeroCopy> {
  const [phases, skills, against, beside] = await Promise.all([
    Promise.all(itemsOf(hero.id).map((phase) => ask<ItemRow[]>(phase))),
    ask<{ order: SkillOrder | null }>(skillOrderOf(hero.id, hero.skills.map((s) => s.id))),
    ask<PairRow[]>({ path: counters.path(), pick: counters.pick }),
    ask<PairRow[]>({ path: synergies.path(), pick: synergies.pick }),
  ]);
  const items = phases.flatMap((phase) => (phase ? [phase] : []));
  return { items: items.length === phases.length ? items : null, skills, matchups: against && beside && matchupsOf(hero.id, against, beside) };
}

/** Asked for together with the first hero: one after the other would take the build minutes. */
let copies: Promise<Map<string, Promise<HeroCopy>>> | undefined;

/** What the build knows about one hero. */
export async function heroCopy(slug: string): Promise<HeroCopy> {
  copies ??= heroes().then((all) => new Map(all.map((hero) => [hero.slug, detailsOf(hero)])));
  return (await copies).get(slug)!;
}

/** The address of the site's own copy of a picture. */
const own = async (src: string, size: number) => (await getImage({ src, width: size, height: size, format: "webp" })).src;

/** Everything a script of the stats pages needs to name and show; `null` without an answer. */
export async function names(): Promise<Names | null> {
  type RankAnswer = { tier: number; name: string; images?: { large_webp?: string } | null };
  type MapAnswer = { radius: number; images: { minimap: string }; objective_positions?: ObjectivePositions };
  const [heroCards, itemCards, ranks, map, seasons] = await Promise.all([
    heroes(),
    items(),
    ask<RankAnswer[]>({ path: "/v1/assets/ranks" }),
    ask<MapAnswer>({ path: "/v1/assets/map" }),
    ask<SeasonAnswer[]>({ path: SEASONS }),
  ]);
  if (!heroCards.length || !itemCards.length) return null;
  const pictures = async (c: Card) => ({ id: c.id, name: c.name, slug: c.slug, icon: await own(c.image, 56), large: await own(c.image, 112) });
  return {
    at: builtAt,
    heroes: await Promise.all(heroCards.map(async (c): Promise<Hero> => ({ ...(await pictures(c)), skills: await Promise.all(c.skills.map(async (s) => ({ id: s.id, name: s.name, code: s.code, icon: await own(s.image, 56) }))) }))),
    items: await Promise.all(itemCards.map(async (c): Promise<Item> => ({ ...(await pictures(c)), cost: c.cost, price: c.price, slot: c.slot, code: c.code }))),
    ranks: await Promise.all((ranks ?? []).filter((r) => r.tier > 0).map(async (r) => ({ tier: r.tier, name: r.name, icon: r.images?.large_webp ? await own(r.images.large_webp, 96) : null }))),
    map: map && { radius: map.radius, image: await own(map.images.minimap, 960), objectives: map.objective_positions ?? {} },
    seasons: seasons ?? [],
  };
}
