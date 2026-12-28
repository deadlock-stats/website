// What is usual at a rank: the numbers a player's matches are read against for the grade, the chart
// and the comparison. The same requests, stretches of days and columns as in the app
// (src/lib/strengthsData.ts there), so both give the same grade.

import { daysAgo, get, query } from "./api.ts";
import { liveOrCopy, type Dated } from "./copies.ts";
import { LANE_END_S } from "./phases.ts";
import { MIN_CURVE_SAMPLES } from "./souls.ts";
import type { Benchmark, Snapshot, Spread } from "./strengths.ts";

/** The numbers `readMatch` looks up. */
const METRICS = [
  "net_worth", "net_worth_per_min", "player_damage_per_min", "kills_plus_assists", "kills", "assists", "accuracy", "crit_shot_rate",
  "boss_damage_per_min", "last_hits", "neutral_damage_per_min", "denies", "deaths",
];
const SPREAD = ["avg", "percentile1", "percentile5", "percentile10", "percentile25", "percentile50", "percentile75", "percentile90", "percentile95", "percentile99"] as const;

/** The API stops a request after 20 seconds; many heroes at once come close to that. */
const HEROES_PER_REQUEST = 8;

export type HeroMetrics = [heroId: number, metrics: Record<string, Spread>];
export type CurveRow = { game_time: number; samples: number } & Record<"net_worth_avg" | "net_worth_std" | "deaths_avg" | "deaths_std" | "player_damage_avg" | "boss_damage_avg", number>;
export type Usual = { heroes: HeroMetrics[]; curve: CurveRow[] };

/** A tier from 1 to 11, or `null` for all ranks. */
export type Tier = number | null;
const badges = (tier: Tier) => (tier == null ? {} : { min_average_badge: tier * 10 + 1, max_average_badge: tier * 10 + 6 });

export const curvePath = (tier: Tier) => `/v1/analytics/player-performance-curve${query({ resolution: 0, min_unix_timestamp: daysAgo(1), ...badges(tier) })}`;
export const metricsPath = (tier: Tier, heroIds: number[]) =>
  `/v1/analytics/player-stats/metrics${query({ bucket: "hero", hero_ids: heroIds.join(","), min_unix_timestamp: daysAgo(tier == null ? 7 : 14), ...badges(tier) })}`;

export function pickMetrics(answer: Record<string, unknown>[]): HeroMetrics[] {
  return answer.map((hero) => [
    hero["bucket"] as number,
    Object.fromEntries(
      METRICS.flatMap((key) => {
        const spread = hero[key] as Spread | null | undefined;
        return spread ? [[key, Object.fromEntries(SPREAD.map((s) => [s, spread[s] ?? null])) as Spread]] : [];
      }),
    ),
  ]);
}

export const pickCurve = (answer: CurveRow[]): CurveRow[] =>
  answer.map((p) => ({
    game_time: p.game_time, samples: p.samples, net_worth_avg: p.net_worth_avg, net_worth_std: p.net_worth_std,
    deaths_avg: p.deaths_avg, deaths_std: p.deaths_std, player_damage_avg: p.player_damage_avg, boss_damage_avg: p.boss_damage_avg,
  }));

/** All heroes in the same groups for everyone, so the API can answer from its cache instead of working it out per player. */
export function heroGroups(all: number[]): number[][] {
  const ids = [...new Set(all)].sort((a, b) => a - b);
  const groups: number[][] = [];
  for (let i = 0; i < ids.length; i += HEROES_PER_REQUEST) groups.push(ids.slice(i, i + HEROES_PER_REQUEST));
  return groups;
}

/** The groups with one of the heroes `played`. Heroes newer than this build of the site come in groups of their own. */
export function groupsFor(played: number[], all: number[]): number[][] {
  const known = new Set(all);
  return [...heroGroups(all).filter((group) => group.some((id) => played.includes(id))), ...heroGroups(played.filter((id) => !known.has(id)))];
}

export type Comparison = { bench: Benchmark; /** The usual totals at the game's snapshots, all heroes together. */ snapshots: Map<number, Snapshot>; curve: CurveRow[] };

export function toComparison({ heroes, curve }: Usual): Comparison {
  const known = curve.filter((p) => p.samples >= MIN_CURVE_SAMPLES);
  const lane = known.find((p) => p.game_time === LANE_END_S);
  return {
    bench: {
      heroes: new Map(heroes),
      lane: lane ? { souls: { avg: lane.net_worth_avg, std: lane.net_worth_std }, deaths: { avg: lane.deaths_avg, std: lane.deaths_std } } : null,
    },
    snapshots: new Map(known.map((p) => [p.game_time, { souls: p.net_worth_avg, damage: p.player_damage_avg, objectives: p.boss_damage_avg, deaths: p.deaths_avg }])),
    curve,
  };
}

/** What is usual at a rank on the heroes someone played. */
export function comparison(tier: Tier, played: number[], all: number[], signal?: AbortSignal): Promise<Dated<Comparison>> {
  return liveOrCopy(
    async () => {
      const [curve, ...groups] = await Promise.all([
        get<CurveRow[]>(curvePath(tier), { signal, pick: pickCurve }),
        ...groupsFor(played, all).map((ids) => get<HeroMetrics[]>(metricsPath(tier, ids), { signal, pick: pickMetrics })),
      ] as const);
      return toComparison({ curve, heroes: groups.flat() });
    },
    `/stats/benchmarks/${tier ?? "all"}.json`,
    (kept: Usual & { at: number }) => toComparison(kept),
  );
}
