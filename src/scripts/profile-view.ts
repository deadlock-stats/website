// What the tabs of the profile share: who and what is looked at, and the matches read against a rank.

import { comparison, type Comparison, type Tier } from "../lib/benchmarks.ts";
import type { Dated } from "../lib/copies.ts";
import { rankName, type Hero, type Names } from "../lib/names.ts";
import { statMatches, type PlayerRank } from "../lib/player.ts";
import type { ModeFilter } from "../lib/profileStats.ts";
import { MIN_SCORED, readMatch, verdict, type Grade, type MatchReadings, type StrengthMatch } from "../lib/strengths.ts";
import { copied, empty, failed, h, icon, panel, select, skeleton } from "./dom.ts";
import type { Loaded, Store } from "./store.ts";

/** The chart on the overview and the summary look at the same matches, so they always agree. */
export const SUMMARY_MATCHES = 20;

/** The player's matches against a rank, newest first. `matches` belong to `readings`, one by one. */
export type Reading = {
  tier: Tier;
  /** The rank by name, "all ranks" without one. */
  name: string;
  readings: MatchReadings[];
  matches: StrengthMatch[];
  usual: Comparison | null;
  /** When the numbers of the rank come from the site's own copy, from when. */
  at: number | null;
  pending: boolean;
  error: unknown;
};

/** What the visitor picked; a new player starts over. */
export type Picks = {
  tab: "overview" | "performance" | "heroes" | "deaths";
  mode: ModeFilter;
  /** The rank compared with; `undefined` is the player's own. */
  tier: Tier | undefined;
};

export class View {
  readonly heroes: Map<number, Hero>;
  constructor(
    readonly id: number,
    readonly names: Names,
    readonly store: Store,
    readonly picks: Picks,
    readonly rank: Loaded<PlayerRank>,
  ) {
    this.heroes = new Map(names.heroes.map((hero) => [hero.id, hero]));
  }

  get ownTier(): Tier {
    const { badge } = this.rank.data ?? {};
    return badge ? Math.floor(badge / 10) || null : null;
  }
  get tier(): Tier {
    return this.picks.tier === undefined ? this.ownTier : this.picks.tier;
  }
  get rankKnown(): boolean {
    return this.rank.data != null || this.rank.error != null;
  }

  /** The matches read against the player's own rank. */
  own = (): Reading => this.against(this.ownTier, this.rankKnown);
  /** Against the rank picked. */
  picked = (): Reading => this.against(this.tier, this.rankKnown || this.picks.tier !== undefined);

  against(tier: Tier, ready = true): Reading {
    const { store, id, names, picks } = this;
    const none: Reading = { tier, name: rankName(names.ranks, tier), readings: [], matches: [], usual: null, at: null, pending: false, error: null };
    if (picks.mode.id === "brawl") return none;
    const list = store.use(`matches-${id}-${picks.mode.id}`, (signal) => statMatches(id, picks.mode, signal));
    if (list.error) return { ...none, error: list.error };
    if (!list.data || !ready) return { ...none, pending: true };
    if (!list.data.length) return none;
    const played = [...new Set(list.data.map((m) => m.heroId))].sort((a, b) => a - b);
    const usual = store.use(`usual-${tier}-${played.join(",")}`, (signal) => comparison(tier, played, names.heroes.map((hero) => hero.id), signal));
    if (usual.error) return { ...none, error: usual.error };
    if (!usual.data) return { ...none, pending: true };
    return { ...none, usual: usual.data.data, at: usual.data.at, ...read(list.data, usual.data) };
  }

  refresh = (): void => this.store.refresh();
}

type Read = Pick<Reading, "readings" | "matches">;
const reads = new WeakMap<StrengthMatch[], WeakMap<Dated<Comparison>, Read>>();

/** Worked out once per list and rank, however often the page is drawn. */
function read(list: StrengthMatch[], usual: Dated<Comparison>): Read {
  let byRank = reads.get(list);
  if (!byRank) reads.set(list, (byRank = new WeakMap()));
  let out = byRank.get(usual);
  if (!out) {
    const both = list.flatMap((match) => {
      const reading = readMatch(match, usual.data.bench);
      return reading ? [{ reading, match }] : [];
    });
    out = { readings: both.map((x) => x.reading), matches: both.map((x) => x.match) };
    byRank.set(usual, out);
  }
  return out;
}

/** What stands in place of the scores: loading, an error or too few matches; `null` when they can be shown. */
export function notReady(view: View, state: Reading, title = "Performance"): HTMLElement | null {
  if (view.picks.mode.id === "brawl") return panel(title, null, empty("6v6 matches only."));
  if (state.error) return failed("The performance", state.error, view.store.retry);
  if (state.pending) return panel(title, null, skeleton(9, 36));
  if (state.readings.length < MIN_SCORED) return panel(title, null, empty(`Needs ${MIN_SCORED} finished 6v6 matches, ${state.readings.length} so far.`));
  return null;
}

/** A grade from S+ to D, with a real minus. */
export const gradeText = (grade: Grade, title?: string): HTMLElement => h("span", { class: `grade grade-${grade[0]}`, title }, grade.replace("-", "−"));

/** The class that colours a score; its word or number always stands beside the colour. */
export const tone = (score: number): string => ({ Strong: "good", Weak: "bad", Average: "" })[verdict(score)];

export const heroName = (view: View, id: number | null | undefined, size = 28): HTMLElement => {
  const hero = id == null ? undefined : view.heroes.get(id);
  return h("span", { class: "who" }, icon(hero?.icon, size), h("span", { class: "cut" }, hero?.name ?? "Unknown hero"));
};

/** The rank compared with. */
export const rankSelect = (view: View): HTMLElement =>
  h(
    "label",
    { class: "against" },
    "Against ",
    select("Rank to compare with", [["", "All ranks"], ...view.names.ranks.map((r) => [String(r.tier), r.name] as const)], String(view.tier ?? ""), (value) => {
      view.picks.tier = value ? Number(value) : null;
      view.refresh();
    }),
  );

export const usualFrom = (state: Reading): HTMLElement | null =>
  state.at == null ? null : copied(state.at);
