// The site's own copy of what is usual at each rank, one file per rank and one for all of them. The
// grade on a profile is read against it only when deadlock-api.com does not answer.

import type { APIRoute, GetStaticPaths } from "astro";
import { curvePath, heroGroups, metricsPath, pickCurve, pickMetrics, type CurveRow, type HeroMetrics } from "../../../lib/benchmarks.ts";
import { ask, builtAt, json } from "../../../lib/build.ts";
import { ETERNUS_TIER } from "../../../lib/profileStats.ts";
import { heroes } from "../../../lib/stats.ts";

export const getStaticPaths: GetStaticPaths = () =>
  [null, ...Array.from({ length: ETERNUS_TIER }, (_, i) => i + 1)].map((tier) => ({ params: { rank: String(tier ?? "all") }, props: { tier } }));

export const GET: APIRoute = async ({ props }) => {
  const tier = props["tier"] as number | null;
  const ids = (await heroes()).map((h) => h.id);
  const [curve, ...groups] = await Promise.all([
    ask<CurveRow[]>({ path: curvePath(tier), pick: pickCurve }),
    ...heroGroups(ids).map((group) => ask<HeroMetrics[]>({ path: metricsPath(tier, group), pick: pickMetrics })),
  ] as const);
  // Half a comparison would leave heroes out of a grade without a word.
  const whole = curve && groups.length > 0 && groups.every((group) => group != null);
  return json(whole ? { at: builtAt, curve, heroes: groups.flat() } : null);
};
