// What the box of a hero shows: the items that do well in each part of a match, the order of the
// skills, and the other heroes it does well or badly with. The rules are the app's
// (src/lib/buildSelection.ts and abilityOrder.ts there). Tested in tests/heroDetails.test.mjs.

import { daysAgo, get, query } from "./api.ts";
import { DAYS } from "./tiers.ts";
import { wilsonLower } from "./wilson.ts";

const since = () => daysAgo(DAYS);

// ---------------------------------------------------------------- items by phase

/**
 * An item's win rate depends on when it was bought and what it cost: whoever can afford a 1600 item
 * in lane is usually already winning. So items are compared with items of the same price bought in
 * the same part of the match.
 */
export const PHASES = [
  { label: "Lane", range: "0–10 min", min: null, max: 600 },
  { label: "Mid game", range: "10–25 min", min: 600, max: 1500 },
  { label: "Late game", range: "25+ min", min: 1500, max: null },
] as const;

export type ItemRow = { item: number; wins: number; matches: number; boughtAt: number | null };
type ItemAnswer = { item_id: number; wins: number; matches: number; avg_buy_time_s?: number | null };
const itemRow = (r: ItemAnswer): ItemRow => ({ item: r.item_id, wins: r.wins, matches: r.matches, boughtAt: r.avg_buy_time_s == null ? null : Math.round(r.avg_buy_time_s) });

const phasePath = ({ min, max }: (typeof PHASES)[number], heroId: number) =>
  `/v1/analytics/item-stats${query({ min_unix_timestamp: since(), hero_id: heroId, min_bought_at_s: min, max_bought_at_s: max, min_matches: 30 })}`;

export type PhaseItem = ItemRow & { winRate: number; /** Against items of the same price in this phase. */ delta: number; /** Share of the hero's matches with it. */ share: number; score: number };

/** A core item is bought in at least this share of the hero's matches. */
const CORE_SHARE = 0.12;
const SITUATIONAL_SHARE = 0.02;
/** A price needs this many purchases before its own average is trusted. */
const PRICE_MIN_MATCHES = 300;
const SHOWN = 6;

/** `costs` holds every item the page can show. */
export function phaseItems(rows: ItemRow[], costs: Map<number, number>, heroMatches: number): { core: PhaseItem[]; situational: PhaseItem[] } {
  const known = rows.filter((r) => costs.has(r.item) && r.matches > 0);
  const byCost = new Map<number, { wins: number; matches: number }>();
  const all = { wins: 0, matches: 0 };
  for (const r of known) {
    const cost = costs.get(r.item)!;
    const sum = byCost.get(cost) ?? { wins: 0, matches: 0 };
    byCost.set(cost, { wins: sum.wins + r.wins, matches: sum.matches + r.matches });
    all.wins += r.wins;
    all.matches += r.matches;
  }
  const rated = known
    .map((r): PhaseItem => {
      const same = byCost.get(costs.get(r.item)!)!;
      const base = same.matches >= PRICE_MIN_MATCHES ? same.wins / same.matches : all.wins / all.matches;
      const winRate = r.wins / r.matches;
      return { ...r, winRate, delta: winRate - base, share: heroMatches ? r.matches / heroMatches : 0, score: wilsonLower(r.wins, r.matches) - base };
    })
    .sort((a, b) => b.score - a.score);
  const core = rated.filter((r) => r.share >= CORE_SHARE).slice(0, SHOWN);
  return { core, situational: rated.filter((r) => !core.includes(r) && r.share >= SITUATIONAL_SHARE && r.score > 0).slice(0, SHOWN) };
}

/** The purchases of one hero, one list per phase. For all heroes at once the API runs into its time limit. */
export const itemsOf = (heroId: number) => PHASES.map((phase) => ({ path: phasePath(phase, heroId), pick: (answer: ItemAnswer[]) => answer.map(itemRow) }));
export const heroItems = (heroId: number, signal?: AbortSignal): Promise<ItemRow[][]> => Promise.all(itemsOf(heroId).map(({ path, pick }) => get<ItemRow[]>(path, { signal, pick })));

// ---------------------------------------------------------------- skills

/** Unlock, then three upgrades. */
export const MAX_LEVEL = 3;
/** A less common pick replaces the most common one only with this many games behind it … */
const ALT_MIN_SHARE = 0.3;
/** … and a win rate lower bound this much higher, at the same point. */
const ALT_MIN_GAIN = 0.01;

/** One point of the order. `level` 0 is the unlock, 1 to 3 the upgrades; `share` of the players here took it, `null` where the data ran out. */
export type SkillStep = { skill: number; level: number; share: number | null };
export type SkillOrder = { steps: SkillStep[]; /** Skills by when they get their last upgrade. */ maxOrder: number[]; matches: number };
export type SkillNode = { abilities: number[]; wins: number; matches: number };

/**
 * Walks the tree of orders one point at a time and takes the pick most players make there. Comparing
 * whole orders by win rate misleads: only long, mostly won games reach the last points, so rare
 * orders that happen to sit in long games look best. At one point of the tree every pick has reached
 * the same point, so a less common one may replace the most common one when it clearly wins more.
 */
export function pickSkillOrder(nodes: SkillNode[], skills: number[]): SkillOrder | null {
  if (skills.length !== 4) return null;
  const points = skills.length * (1 + MAX_LEVEL);
  const children = new Map<string, SkillNode[]>();
  for (const n of nodes) {
    if (n.abilities.length === 0 || n.matches <= 0) continue;
    const parent = n.abilities.slice(0, -1).join(",");
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(n);
  }
  const level = new Map<number, number>();
  const levelOf = (id: number) => level.get(id) ?? -1;
  const steps: SkillStep[] = [];
  const path: number[] = [];
  let matches = 0;
  while (path.length < points) {
    const options = (children.get(path.join(",")) ?? []).filter((n) => skills.includes(n.abilities.at(-1)!) && levelOf(n.abilities.at(-1)!) < MAX_LEVEL).sort((a, b) => b.matches - a.matches);
    const top = options[0];
    if (!top) break;
    const pick = options
      .filter((n) => n !== top && n.matches >= top.matches * ALT_MIN_SHARE)
      .reduce((best, n) => (wilsonLower(n.wins, n.matches) > wilsonLower(best.wins, best.matches) + ALT_MIN_GAIN ? n : best), top);
    const id = pick.abilities.at(-1)!;
    level.set(id, levelOf(id) + 1);
    path.push(id);
    steps.push({ skill: id, level: levelOf(id), share: pick.matches / options.reduce((sum, n) => sum + n.matches, 0) });
    matches = pick.matches;
  }
  if (steps.length === 0) return null;
  // Too few games reach the last points: finish the skills furthest along first.
  while (steps.length < points) {
    const next = skills.filter((id) => levelOf(id) < MAX_LEVEL).sort((a, b) => levelOf(b) - levelOf(a))[0];
    if (next == null) break;
    level.set(next, levelOf(next) + 1);
    steps.push({ skill: next, level: levelOf(next), share: null });
  }
  const maxedAt = (id: number) => steps.findIndex((s) => s.skill === id && s.level === MAX_LEVEL);
  return { steps, maxOrder: [...skills].sort((a, b) => maxedAt(a) - maxedAt(b)), matches };
}

/** The answer has thousands of orders; only the one picked is kept. `null`: too few matches. */
export const skillOrderOf = (heroId: number, skills: number[]) => ({
  path: `/v1/analytics/ability-order-tree${query({ min_unix_timestamp: since(), hero_id: heroId, min_matches: 100 })}`,
  pick: (nodes: SkillNode[]) => ({ order: pickSkillOrder(nodes, skills) }),
});

export const heroSkills = async (heroId: number, skills: number[], signal?: AbortSignal): Promise<SkillOrder | null> => {
  const { path, pick } = skillOrderOf(heroId, skills);
  return (await get<{ order: SkillOrder | null }>(path, { signal, pick })).order;
};

// ---------------------------------------------------------------- matchups

/** Two heroes and how the first one did: against the second, or beside it. */
export type PairRow = [hero: number, other: number, wins: number, matches: number];
type CounterAnswer = { hero_id: number; enemy_hero_id: number; wins: number; matches_played: number };
type SynergyAnswer = { hero_id1: number; hero_id2: number; wins: number; matches_played: number };

// Neither has a filter by hero: one answer serves the box of every hero.
export const counters = {
  path: () => `/v1/analytics/hero-counter-stats${query({ min_unix_timestamp: since(), min_matches: 100 })}`,
  pick: (answer: CounterAnswer[]) => answer.map((r): PairRow => [r.hero_id, r.enemy_hero_id, r.wins, r.matches_played]),
};
export const synergies = {
  path: () => `/v1/analytics/hero-synergy-stats${query({ min_unix_timestamp: since(), min_matches: 100 })}`,
  pick: (answer: SynergyAnswer[]) => answer.map((r): PairRow => [r.hero_id1, r.hero_id2, r.wins, r.matches_played]),
};

export type Matchup = { hero: number; wins: number; matches: number };
/** `against` holds the worst first, `beside` the best. */
export type Matchups = { against: Matchup[]; beside: Matchup[] };

export function matchupsOf(heroId: number, against: PairRow[], beside: PairRow[]): Matchups {
  const rate = (m: Matchup) => m.wins / m.matches;
  return {
    against: against.filter(([hero, , , matches]) => hero === heroId && matches > 0).map(([, hero, wins, matches]) => ({ hero, wins, matches })).sort((a, b) => rate(a) - rate(b)),
    beside: beside
      .filter(([a, b, , matches]) => (a === heroId || b === heroId) && matches > 0)
      .map(([a, b, wins, matches]) => ({ hero: a === heroId ? b : a, wins, matches }))
      .sort((a, b) => rate(b) - rate(a)),
  };
}

export const heroMatchups = async (heroId: number, signal?: AbortSignal): Promise<Matchups> =>
  matchupsOf(heroId, ...(await Promise.all([get<PairRow[]>(counters.path(), { signal, pick: counters.pick }), get<PairRow[]>(synergies.path(), { signal, pick: synergies.pick })])));

/** The site's own copy, one file per hero; a part is `null` when the build got no answer. */
export type HeroCopy = { at: number; items: ItemRow[][] | null; skills: { order: SkillOrder | null } | null; matchups: Matchups | null };
