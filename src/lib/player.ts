// What the profile, the leaderboard and the search ask deadlock-api.com about players. Each function
// is one address, so two parts of a page that need the same thing share one answer. Of an answer only
// what is used is kept: names come with friend lists and real names, which nobody here needs.

import { ApiError, get, query } from "./api.ts";
import { addHeroStats, fullMatchParams, mergeCounts, MIN_MATCH_S, type StatsModeParams } from "./matchLength.ts";
import { LANE_END_S } from "./phases.ts";
import type { LastRankedMatch, ModeFilter } from "./profileStats.ts";
import { PLAYER_POOL, rankPlayers } from "./search.ts";
import { levelOf } from "./souls.ts";
import { boardStart, byPoints, type BoardEntry, type HeroTotals, type RankCount } from "./standing.ts";
import type { Snapshot, StrengthMatch } from "./strengths.ts";

type Signal = AbortSignal | undefined;
type Maybe = number | null | undefined;

/** "Not found" is how the API says that there is nothing, which is not a failure. */
async function orNone<T>(request: Promise<T[]>): Promise<T[]> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return [];
    throw error;
  }
}

const list = (ids: number[]) => [...new Set(ids)].sort((a, b) => a - b).join(",");

// ---------------------------------------------------------------- names

/** `avatar` is 32 pixels wide, for lists; `picture` 184, for the head of the profile. */
export type Person = { id: number; name: string | null; avatar: string | null; picture: string | null; played: number };
type SteamAnswer = { account_id: number; personaname?: string | null; avatar?: string | null; avatarmedium?: string | null; avatarfull?: string | null; matches_played_last_30d?: Maybe };

const person = (p: SteamAnswer): Person => ({ id: p.account_id, name: p.personaname || null, avatar: p.avatar ?? null, picture: p.avatarfull ?? p.avatarmedium ?? null, played: p.matches_played_last_30d ?? 0 });

/** Names and pictures, all players in one request. */
export async function people(ids: number[], signal?: Signal): Promise<Map<number, Person>> {
  if (!ids.length) return new Map();
  const found = await orNone(get<Person[]>(`/v1/players/steam${query({ account_ids: list(ids) })}`, { signal, pick: (answer: SteamAnswer[]) => answer.map(person) }));
  return new Map(found.map((p) => [p.id, p]));
}

/** Many players share a name. */
const PLAYERS_SHOWN = 25;

/** Players by Steam name, the likeliest first. */
export const searchPlayers = (name: string, signal?: Signal): Promise<Person[]> =>
  orNone(
    get<Person[]>(`/v1/players/steam-search${query({ search_query: name, limit: PLAYER_POOL, min_matches_played_last_30d: 0 })}`, {
      signal,
      pick: (answer: SteamAnswer[]) => rankPlayers(answer, name, PLAYERS_SHOWN).map(person),
    }),
  );

// ---------------------------------------------------------------- rank and season

export type PlayerRank = { badge: number | null; last: (LastRankedMatch & { start_time?: Maybe }) | null };

export async function playerRank(id: number, signal?: Signal): Promise<PlayerRank> {
  try {
    return await get<PlayerRank>(`/v1/players/${id}/rank`, {
      signal,
      pick: (r: { badge?: Maybe; last_match?: PlayerRank["last"] }) => ({ badge: r.badge || null, last: r.last_match ?? null }),
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { badge: null, last: null };
    throw error;
  }
}

export type SeasonAnswer = { ranked_type?: string | null; base_win_loss_point_grant?: Maybe; intervals?: { start_timestamp?: Maybe }[] | null; rank_info?: { sub_rank_xp?: number[] | null }[] | null };
export type Season = { start: number; subrankPoints: number[] | undefined; winGrant: number };
export const SEASONS = "/v1/assets/ranked-seasons";

export function currentSeason(seasons: SeasonAnswer[], now = Date.now() / 1000): Season | null {
  const started = (s: SeasonAnswer) => s.intervals?.[0]?.start_timestamp ?? 0;
  const season = [...seasons].reverse().find((s) => (s.ranked_type ?? "normal") === "normal" && started(s) > 0 && started(s) <= now);
  return season ? { start: started(season), subrankPoints: season.rank_info?.find((r) => r.sub_rank_xp?.length)?.sub_rank_xp ?? undefined, winGrant: season.base_win_loss_point_grant ?? 350 } : null;
}

export const seasons = (signal?: Signal) => get<SeasonAnswer[]>(SEASONS, { signal });

/** How many players ended their latest ranked match of the season on each badge. */
export const rankCounts = (seasonStart: number, signal?: Signal) => get<RankCount[]>(`/v1/players/rank/distribution${query({ min_unix_timestamp: seasonStart })}`, { signal });

// ---------------------------------------------------------------- the best

export type TopPlayer = { account_id: number; rank: number; value: number; badge: number | null; badge_progress: number | null };
/** The most the API gives. The boards of the smaller regions reach this far down, and it reads the same amount for any length. */
const TOP_PLAYERS = 10_000;
/** On one hero: fewer ranked matches than this say little about the player on it. */
export const MIN_HERO_MATCHES = 20;

/** The best players of the world by rank points, on one hero or on all. The API can take 20 seconds for it. */
export const topPlayers = (seasonStart: number, heroId: number | null, signal?: Signal) =>
  get<TopPlayer[]>(
    `/v1/analytics/scoreboards/players${query({ sort_by: "rank", hero_id: heroId, min_matches: heroId == null ? 1 : MIN_HERO_MATCHES, match_mode: "ranked", min_unix_timestamp: boardStart(seasonStart, Date.now() / 1000), limit: TOP_PLAYERS })}`,
    {
      signal,
      pick: (answer: { account_id: number; rank: number; value: number; badge?: Maybe; badge_progress?: Maybe }[]) =>
        byPoints(answer.map((p) => ({ account_id: p.account_id, rank: p.rank, value: p.value, badge: p.badge ?? null, badge_progress: p.badge_progress ?? null }))),
    },
  );

/** As Valve splits its boards. */
export const REGIONS = [
  ["Europe", "Europe"],
  ["NAmerica", "North America"],
  ["SAmerica", "South America"],
  ["Asia", "Asia"],
  ["Oceania", "Oceania"],
] as const;

/** Valve's own board of a region: names, and every account that has ever used them. */
export const regionBoard = (region: string, signal?: Signal) =>
  get<BoardEntry[]>(`/v1/leaderboard/${region}`, {
    signal,
    pick: ({ entries }: { entries: { rank?: Maybe; account_name?: string | null; possible_account_ids: number[]; top_hero_ids: number[] }[] }) =>
      entries.map((e, i) => ({ place: e.rank ?? i + 1, name: e.account_name ?? null, accountIds: e.possible_account_ids, heroIds: e.top_hero_ids })),
  });

const totalsRow = (r: HeroTotals): HeroTotals => ({
  account_id: r.account_id, hero_id: r.hero_id, matches_played: r.matches_played, wins: r.wins, kills: r.kills, deaths: r.deaths, assists: r.assists,
  time_played: r.time_played ?? null, networth_per_min: r.networth_per_min ?? null, damage_per_min: r.damage_per_min ?? null,
});

/** The ranked matches of the season, per player and hero, all players in one request. */
export const rankedTotals = (ids: number[], seasonStart: number, heroId: number | null, signal?: Signal): Promise<HeroTotals[]> =>
  orNone(
    get<HeroTotals[]>(`/v1/players/hero-stats${query({ account_ids: ids.join(","), match_mode: "ranked", hero_ids: heroId, min_unix_timestamp: seasonStart })}`, {
      signal,
      pick: (answer: HeroTotals[]) => answer.map(totalsRow),
    }),
  );

// ---------------------------------------------------------------- matches

export type HistoryEntry = {
  match_id: number;
  hero_id: number;
  start_time: number;
  match_duration_s: number;
  match_result: number;
  player_team: number;
  player_kills: number;
  player_deaths: number;
  player_assists: number;
  net_worth: number;
  match_mode?: Maybe;
  game_mode?: Maybe;
  ranked_display_badge?: Maybe;
};

export const matchHistory = (id: number, signal?: Signal) => orNone(get<HistoryEntry[]>(`/v1/players/${id}/match-history`, { signal }));

/** Twice the longest stretch the comparison offers, so it always has the matches before it. */
const MATCHES = 100;
const COLUMNS = [
  "hero_id", "team", "net_worth", "last_hits", "denies", "stats.time_stamp_s", "stats.net_worth", "stats.deaths", "stats.player_damage",
  "stats.boss_damage", "stats.neutral_damage", "stats.shots_hit", "stats.shots_missed", "stats.hero_bullets_hit", "stats.hero_bullets_hit_crit",
].join(",");

type Column = number[] | null | undefined;
/** The `stats_*` lists run along `stats_time_stamp_s`; their last entry is the end of the match. */
export type StatMatch = {
  match_id: number;
  start_time: string;
  duration_s: number;
  winning_team?: string | null;
  not_scored?: boolean | null;
  players: ({ account_id: number; hero_id: number; team: string; kills: number; deaths: number; assists: number; net_worth: number; last_hits: number; denies: number } & Partial<
    Record<`stats_${"time_stamp_s" | "net_worth" | "deaths" | "player_damage" | "boss_damage" | "neutral_damage" | "shots_hit" | "shots_missed" | "hero_bullets_hit" | "hero_bullets_hit_crit"}`, Column>
  >)[];
};

export function toStrengthMatch(m: StatMatch, accountId: number): StrengthMatch | null {
  const me = m.players.find((p) => p.account_id === accountId);
  // Matches someone left early do not count in the game either.
  if (!me || m.not_scored) return null;
  const last = (column: Column) => column?.[column.length - 1] ?? 0;
  const at9 = me.stats_time_stamp_s?.indexOf(LANE_END_S) ?? -1;
  return {
    matchId: m.match_id,
    startTime: Date.parse(`${m.start_time.replace(" ", "T")}Z`) / 1000,
    heroId: me.hero_id,
    durationS: m.duration_s,
    won: m.winning_team ? m.winning_team === me.team : null,
    kills: me.kills,
    deaths: me.deaths,
    assists: me.assists,
    netWorth: me.net_worth,
    lastHits: me.last_hits,
    denies: me.denies,
    heroDamage: last(me.stats_player_damage),
    objectiveDamage: last(me.stats_boss_damage),
    neutralDamage: last(me.stats_neutral_damage),
    shotsHit: last(me.stats_shots_hit),
    shotsMissed: last(me.stats_shots_missed),
    heroHits: last(me.stats_hero_bullets_hit),
    heroCrits: last(me.stats_hero_bullets_hit_crit),
    laneSouls: me.stats_net_worth?.[at9] ?? null,
    laneDeaths: me.stats_deaths?.[at9] ?? null,
    snapshots: new Map(
      (me.stats_time_stamp_s ?? []).flatMap((t, i): [number, Snapshot][] => {
        const [souls, damage, objectives, deaths] = [me.stats_net_worth, me.stats_player_damage, me.stats_boss_damage, me.stats_deaths].map((column) => column?.[i]);
        return souls == null || damage == null || objectives == null || deaths == null ? [] : [[t, { souls, damage, objectives, deaths }]];
      }),
    ),
  };
}

/** The newest full 6v6 matches with the numbers behind the grade, the chart, the tags and the comparison: one request for all of them. */
export const statMatches = (id: number, mode: ModeFilter, signal?: Signal) =>
  orNone(
    get<StrengthMatch[]>(
      `/v1/matches/metadata${query({ account_ids: id, only_filtered_players: "true", include_info: "true", include_player_kda: "true", extra_player_columns: COLUMNS, game_mode: "normal", match_mode: mode.params.match_mode, min_duration_s: MIN_MATCH_S, order_by: "match_id", order_direction: "desc", limit: MATCHES })}`,
      { signal, pick: (answer: StatMatch[]) => answer.flatMap((m) => toStrengthMatch(m, id) ?? []) },
    ),
  );

export type DeathMatch = {
  match_id: number;
  not_scored?: boolean | null;
  players: {
    account_id: number;
    hero_id: number;
    team: string;
    player_slot?: Maybe;
    assigned_lane?: Maybe;
    death_details?: { game_time_s: number; killer_player_slot?: Maybe; death_pos?: number[] | null; death_duration_s?: Maybe }[] | null;
  }[];
};

/** How many matches the deaths look at. */
export const DEATH_MATCHES = 20;

/** The newest full 6v6 matches with where everyone died. */
export const deathMatches = (id: number, mode: ModeFilter, signal?: Signal) =>
  orNone(
    get<DeathMatch[]>(
      `/v1/matches/metadata${query({ account_ids: id, include_info: "true", include_player_death_details: "true", extra_player_columns: "hero_id,team,player_slot,assigned_lane", game_mode: "normal", match_mode: mode.params.match_mode, min_duration_s: MIN_MATCH_S, order_by: "match_id", order_direction: "desc", limit: DEATH_MATCHES })}`,
      { signal },
    ),
  );

// ---------------------------------------------------------------- totals of a player

/** One request per game mode: each has its own shortest length. */
const perGameMode = <T>(path: string, params: Record<string, string | number>, mode: StatsModeParams | undefined, pick: (answer: T[]) => T[], signal: Signal) =>
  Promise.all(fullMatchParams(mode).map((part) => orNone(get<T[]>(`${path}${query({ ...params, ...part })}`, { signal, pick }))));

export type HeroRecord = HeroTotals & { last_hits_per_min?: number | null; accuracy?: number | null; crit_shot_rate?: number | null };

/** A player's numbers on every hero. */
export const heroRecords = async (id: number, mode: ModeFilter, signal?: Signal): Promise<HeroRecord[]> => {
  const slim = (answer: HeroRecord[]) => answer.map((r): HeroRecord => ({ ...totalsRow(r), last_hits_per_min: r.last_hits_per_min ?? null, accuracy: r.accuracy ?? null, crit_shot_rate: r.crit_shot_rate ?? null }));
  return mergeCounts(await perGameMode("/v1/players/hero-stats", { account_ids: id }, mode.params, slim, signal), (r) => r.hero_id, addHeroStats<HeroRecord>);
};

export type Mate = { mate_id: number; wins: number; matches_played: number };

/** Who a player has played with, and how it went. */
export const mates = async (id: number, mode: ModeFilter, signal?: Signal): Promise<Mate[]> => {
  const slim = (answer: Mate[]) => answer.map((m) => ({ mate_id: m.mate_id, wins: m.wins, matches_played: m.matches_played }));
  return mergeCounts(await perGameMode(`/v1/players/${id}/mate-stats`, {}, mode.params, slim, signal), (m) => m.mate_id);
};

/** About which rank tier an unranked player plays at: the average of the ranked players among a hundred opponents, `null` with fewer than five of them. */
export async function levelFromOpponents(id: number, signal?: Signal): Promise<number | null> {
  type Enemy = { enemy_id: number };
  const enemies = (await perGameMode<Enemy>(`/v1/players/${id}/enemy-stats`, {}, undefined, (answer) => answer.slice(0, 100).map((e) => ({ enemy_id: e.enemy_id })), signal)).flat();
  if (!enemies.length) return null;
  const ranks = await orNone(
    get<number[]>(`/v1/players/rank${query({ account_ids: list(enemies.map((e) => e.enemy_id)) })}`, { signal, pick: (answer: { badge?: Maybe }[]) => answer.map((r) => r.badge ?? 0) }),
  );
  const known = ranks.filter((badge) => badge > 0);
  return known.length >= 5 ? levelOf(known) : null;
}

