// One finished match, everything about it in one answer of about 1 MB (240 KB on the way). Only what
// the page shows is kept.

import { get, query } from "./api.ts";
import type { DamageMatrix, DetailPlayer } from "./matchDetail.ts";
import type { RankedPlayer } from "./matchRanking.ts";
import { toReplay, type Paths, type ReplayData, type ReplayMidBoss, type ReplayObjective, type ReplayPlayer } from "./replay.ts";

/** `badge` is the rank before the match, in ranked ones. */
export type MatchPlayer = DetailPlayer & RankedPlayer & ReplayPlayer & { player_slot: number; badge: number | null };
export type MatchInfo = {
  match_id: number;
  start_time: number;
  duration_s: number;
  winning_team: number;
  game_mode: number | null;
  match_mode: number | null;
  players: MatchPlayer[];
  objectives: ReplayObjective[];
  mid_boss: ReplayMidBoss[];
  damage_matrix: DamageMatrix | null;
  replay: ReplayData | null;
};

type PlayerAnswer = Omit<MatchPlayer, "badge"> & { player_rank_data?: { initial_display_rank?: number | null } | null };
type Answer = {
  match_info: Omit<MatchInfo, "players" | "objectives" | "mid_boss" | "damage_matrix" | "replay"> & {
    players: PlayerAnswer[];
    objectives?: ReplayObjective[] | null;
    mid_boss?: ReplayMidBoss[] | null;
    damage_matrix?: DamageMatrix | null;
    match_paths?: Paths | null;
  };
};

const PLAYER = ["account_id", "hero_id", "team", "player_slot", "assigned_lane", "kills", "deaths", "assists", "net_worth", "last_hits", "denies", "items", "death_details"] as const;
const SNAPSHOT = [
  "time_stamp_s", "net_worth", "deaths", "player_damage", "player_damage_taken", "player_healing", "boss_damage", "neutral_damage",
  "shots_hit", "shots_missed", "hero_bullets_hit", "hero_bullets_hit_crit",
] as const;
type SnapshotAnswer = NonNullable<PlayerAnswer["stats"]>[number];

const keep = <T, K extends keyof T>(from: T, fields: readonly K[]) => Object.fromEntries(fields.map((field) => [field, from[field]])) as Pick<T, K>;

const toPlayer = (p: PlayerAnswer): MatchPlayer => ({
  ...keep(p, PLAYER),
  badge: p.player_rank_data?.initial_display_rank || null,
  stats: (p.stats ?? []).map((s) => keep(s as Required<SnapshotAnswer>, SNAPSHOT)),
});

/** `radius` is half the side of the map in game units. */
export function toMatch({ match_info: m }: Answer, radius: number): MatchInfo {
  return {
    match_id: m.match_id, start_time: m.start_time, duration_s: m.duration_s, winning_team: m.winning_team, game_mode: m.game_mode, match_mode: m.match_mode,
    players: m.players.map(toPlayer), objectives: m.objectives ?? [], mid_boss: m.mid_boss ?? [], damage_matrix: m.damage_matrix ?? null, replay: toReplay(m.match_paths, radius),
  };
}

/** Without the detour over Steam, which the API can afford only a few times an hour. */
export const matchDetails = (id: number, radius: number, signal?: AbortSignal): Promise<MatchInfo> =>
  get(`/v1/matches/${id}/metadata${query({ disable_steam: "true" })}`, { signal, pick: (answer: Answer) => toMatch(answer, radius) });

const SUBRANKS = 6;

/** The rank in the middle of the players' own, as a badge; `null` where nobody has one. */
export function averageBadge(badges: (number | null)[]): number | null {
  const steps = badges.flatMap((b) => (b ? [Math.floor(b / 10) * SUBRANKS + (b % 10) - 1] : []));
  if (!steps.length) return null;
  const middle = Math.round(steps.reduce((a, b) => a + b, 0) / steps.length);
  return Math.floor(middle / SUBRANKS) * 10 + (middle % SUBRANKS) + 1;
}

export type MatchAddress = { match: number; account: number | null };

/** "#123-456" is match 123 seen from player 456. */
export function parseMatchAddress(hash: string): MatchAddress | null {
  const [, match, account] = /^#([1-9]\d{0,11})(?:-([1-9]\d{0,9}))?$/.exec(hash) ?? [];
  return match ? { match: Number(match), account: account ? Number(account) : null } : null;
}

export const matchHref = (match: number, account: number) => `/stats/match#${match}-${account}`;
