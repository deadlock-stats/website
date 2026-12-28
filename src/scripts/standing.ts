// The season and a player's place in it, for the profile and the leaderboard.

import type { Names } from "../lib/names.ts";
import { currentSeason, rankCounts, seasons, topPlayers, type PlayerRank, type Season } from "../lib/player.ts";
import { ETERNUS_TIER, rankProgress } from "../lib/profileStats.ts";
import { exactStanding, standingOf, type Standing } from "../lib/standing.ts";
import type { Loaded, Store } from "./store.ts";

/** The current ranked season; the one known on the day of the build when there is no answer. */
export const useSeason = (store: Store, names: Names): Loaded<Season | null> =>
  store.use("season", (signal) => seasons(signal).then(currentSeason, () => currentSeason(names.seasons)));

export const useWorld = (store: Store, start: number) => store.use(`world-${start}`, (signal) => topPlayers(start, null, signal));
export const useCounts = (store: Store, start: number) => store.use(`counts-${start}`, (signal) => rankCounts(start, signal));

/** The place of one player in the world. `null` without a ranked match this season, `undefined` while it loads. */
export function useStanding(store: Store, id: number, rank: PlayerRank | undefined, season: Season | null | undefined): Standing | null | undefined {
  if (!rank || season === undefined) return undefined;
  const badge = rank.badge ?? 0;
  if (!season || !badge || (rank.last?.start_time ?? 0) < season.start) return null;
  const counts = useCounts(store, season.start);
  // Eternus has no points per subrank, but all of it fits in the list of the best.
  const world = badge >= ETERNUS_TIER * 10 ? useWorld(store, season.start) : null;
  if (counts.error) return null;
  if (!counts.data || (world && !world.data && !world.error)) return undefined;
  const listed = world?.data?.find((p) => p.account_id === id);
  if (listed) return exactStanding(counts.data, listed.rank);
  const points = rankProgress(badge, rank.last, season.subrankPoints);
  return standingOf(counts.data, badge, points ? points.into / points.size : undefined);
}
