// Heroes, items, ranks and the map by name and picture, from the site's own copy: the browser may not
// load pictures of the game from anywhere else, and the search needs the names before anyone types.

import { copy } from "./copies.ts";
import type { SeasonAnswer } from "./player.ts";

/** `icon` is 56 pixels wide, `large` 112. */
type Named = { id: number; name: string; slug: string; icon: string; large: string };
export type Skill = { id: number; name: string; icon: string };
export type Hero = Named & { skills: Skill[] };
export type Item = Named & { cost: number; price: number; slot: string };
export type RankName = { tier: number; name: string; icon: string | null };
export type Names = { at: number; heroes: Hero[]; items: Item[]; ranks: RankName[]; map: { radius: number; image: string } | null; seasons: SeasonAnswer[] };

/** Where the numbers of a hero or an item are: a hero has a page, an item a box in the tier list. */
export const hrefOf = (kind: "heroes" | "items", { slug }: { slug: string }) => (kind === "heroes" ? `/stats/heroes/${slug}` : `/stats/items#${slug}`);

export const loadNames = () => copy<Names>("/stats/names.json");

/** Badges hold tier and subrank: 116 is tier 11, subrank 6. */
export const tierOfBadge = (badge: number | null | undefined): number | null => (badge ? Math.floor(badge / 10) || null : null);

export const rankName = (ranks: RankName[], tier: number | null): string => (tier == null ? "all ranks" : (ranks.find((r) => r.tier === tier)?.name ?? `Tier ${tier}`));

export function badgeName(ranks: RankName[], badge: number | null | undefined): string {
  const tier = tierOfBadge(badge);
  return tier == null ? "Unranked" : `${rankName(ranks, tier)}${badge! % 10 ? ` ${badge! % 10}` : ""}`;
}
