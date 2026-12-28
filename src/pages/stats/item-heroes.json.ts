// The site's own copy of who buys what, from the day of the build: the details of an item show it
// when deadlock-api.com does not answer.

import type { APIRoute } from "astro";
import { ask, builtAt, json } from "../../lib/build.ts";
import { itemHeroes, stats, type Row, type Split } from "../../lib/tiers.ts";

export const GET: APIRoute = async () => {
  const [rows, heroes] = await Promise.all([ask<Split["rows"]>(itemHeroes()), ask<Row[]>(stats("heroes"))]);
  return json(rows && heroes && { at: builtAt, rows, games: heroes.map((r) => [r.id, r.matches]) });
};
