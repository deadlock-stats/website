// The site's own copy of what a hero's box shows, one file per hero: for when deadlock-api.com does
// not answer.

import type { APIRoute, GetStaticPaths } from "astro";
import { ask, builtAt, json } from "../../../lib/build.ts";
import { counters, itemsOf, matchupsOf, skillOrderOf, synergies, type HeroCopy, type ItemRow, type PairRow, type SkillOrder } from "../../../lib/heroDetails.ts";
import { heroes, type Card } from "../../../lib/stats.ts";

export const getStaticPaths: GetStaticPaths = async () => (await heroes()).map((hero) => ({ params: { slug: hero.slug }, props: { hero } }));

async function detailsOf(hero: Card): Promise<HeroCopy> {
  const [phases, skills, against, beside] = await Promise.all([
    Promise.all(itemsOf(hero.id).map((phase) => ask<ItemRow[]>(phase))),
    ask<{ order: SkillOrder | null }>(skillOrderOf(hero.id, hero.skills.map((s) => s.id))),
    ask<PairRow[]>({ path: counters.path(), pick: counters.pick }),
    ask<PairRow[]>({ path: synergies.path(), pick: synergies.pick }),
  ]);
  const items = phases.flatMap((phase) => (phase ? [phase] : []));
  return { at: builtAt, items: items.length === phases.length ? items : null, skills, matchups: against && beside && matchupsOf(hero.id, against, beside) };
}

/** Asked for together with the first file: one after the other would take the build minutes. */
let all: Map<string, Promise<HeroCopy>> | undefined;

export const GET: APIRoute = async ({ params }) => {
  all ??= new Map((await heroes()).map((hero) => [hero.slug, detailsOf(hero)]));
  return json(await all.get(params["slug"]!));
};
