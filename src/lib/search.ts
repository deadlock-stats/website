// The search field at the top: which heroes and items a text means, and the order of the players
// Steam's names give. Pure, tested in tests/search.test.mjs.

/**
 * Names that hold the text, best first: names that start with it, then ones with a word that does,
 * then the rest. Each group keeps its order.
 */
export function matchNames<T extends { name?: string | null }>(list: T[], text: string, max: number): T[] {
  const q = text.trim().toLowerCase();
  if (!q) return [];
  const groups: [T[], T[], T[]] = [[], [], []];
  for (const entry of list) {
    const name = (entry.name ?? "").toLowerCase();
    const at = name.indexOf(q);
    if (at < 0) continue;
    if (at === 0) groups[0].push(entry);
    else if (name.includes(` ${q}`)) groups[1].push(entry);
    else groups[2].push(entry);
  }
  return groups.flat().slice(0, max);
}

/** Whether a text is worth asking the API for: a single letter fits half of Steam. */
export const isPlayerName = (text: string): boolean => text.trim().length >= 2;

/** A link is no name. One with an account in it opens the profile before anyone gets here. */
export const isLink = (text: string): boolean => /^\s*https?:|steamcommunity\.com/i.test(text);

/**
 * How many players to ask for. The API ranks only as many candidates as it is asked for: with 10 it
 * misses about every second exact name, with 400 and more it found all 30 names tried (2026-12-25).
 */
export const PLAYER_POOL = 500;

type FoundPlayer = { personaname?: string | null | undefined; matches_played_last_30d?: number | null | undefined };

/** The players to show: exact names first, then names that start with the text, then the API's order. Active players lead among equal names. */
export function rankPlayers<T extends FoundPlayer>(players: T[], text: string, max: number): T[] {
  const q = text.trim().toLowerCase();
  const group = (p: T) => {
    const name = (p.personaname ?? "").trim().toLowerCase();
    return name === q ? 0 : name.startsWith(q) ? 1 : 2;
  };
  return players
    .map((player, at) => ({ player, at, group: group(player), active: player.matches_played_last_30d ?? 0 }))
    .sort((a, b) => a.group - b.group || (a.group === 2 ? a.at - b.at : b.active - a.active || a.at - b.at))
    .slice(0, max)
    .map((x) => x.player);
}
