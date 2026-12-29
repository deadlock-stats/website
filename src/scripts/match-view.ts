// What the tabs of a match share: the match, whose it is, and everyone's name and place in it.

import { compact } from "../lib/format.ts";
import type { MatchInfo, MatchPlayer } from "../lib/match.ts";
import type { Place } from "../lib/matchRanking.ts";
import type { Hero, Item, Names } from "../lib/names.ts";
import type { Person } from "../lib/player.ts";
import { REGULAR_MODE } from "../lib/replay.ts";
import { h, icon } from "./dom.ts";
import type { Loaded } from "./store.ts";

export type MatchTab = "match" | "players" | "replay";

export class MatchView {
  readonly heroes: Map<number, Hero>;
  readonly items: Map<number, Item>;
  /** Everything is told from the side of `me`, or of the first team without one. */
  readonly homeTeam: number;
  /** 6v6. In Street Brawl everyone gets the same souls, and there are no lanes to win. */
  readonly regular: boolean;
  /** The own team first. */
  readonly teams: readonly [number, number];
  constructor(
    readonly match: MatchInfo,
    readonly names: Names,
    readonly people: Loaded<Map<number, Person>>,
    /** Whose profile led here. */
    readonly me: MatchPlayer | null,
    /** By hero, each plays once per match. Empty where a match cannot be graded. */
    readonly places: Map<number, Place>,
    readonly placesPending: boolean,
    /** The rank the numbers are compared with. */
    readonly rank: string,
    readonly go: { player: (player: MatchPlayer) => void; watch: (time: number) => void },
  ) {
    this.heroes = new Map(names.heroes.map((hero) => [hero.id, hero]));
    this.items = new Map(names.items.map((item) => [item.id, item]));
    this.homeTeam = me?.team === 1 ? 1 : 0;
    this.regular = match.game_mode === REGULAR_MODE;
    this.teams = [this.homeTeam, 1 - this.homeTeam];
  }

  heroName = (player: MatchPlayer): string => this.heroes.get(player.hero_id)?.name ?? "Unknown hero";
  heroIcon = (id: number | null | undefined, size: number): HTMLElement => {
    const hero = id == null ? undefined : this.heroes.get(id);
    return h("span", { class: "hero-icon", title: hero?.name ?? "Unknown hero" }, icon(hero?.icon, size, hero?.name ?? "Unknown hero"));
  };

  /** Players who do not want to be tracked come without an account. */
  nameOf = (player: MatchPlayer): string => {
    if (!player.account_id) return "Hidden player";
    return this.people.data?.get(player.account_id)?.name ?? (this.people.data || this.people.error ? `Account ${player.account_id}` : "…");
  };

  teamTitle = (team: number): string => (!this.me ? `Team ${team + 1}` : team === this.homeTeam ? `${this.nameOf(this.me)}'s team` : "Enemy team");
  /** The class with the colour of a team. */
  side = (team: number): "own" | "foe" => (team === this.homeTeam ? "own" : "foe");

  /** A team from its best place down, or by souls. */
  team = (team: number): MatchPlayer[] =>
    this.match.players.filter((p) => p.team === team).sort((a, b) => (this.places.get(a.hero_id)?.place ?? 99) - (this.places.get(b.hero_id)?.place ?? 99) || b.net_worth - a.net_worth);

  placeTitle = (player: MatchPlayer, place: Place): string => `Place ${place.place} of ${this.places.size}. Better than ${place.score} of 100 ${this.heroName(player)} matches in ${this.rank}`;
}

/** A number that may be missing. */
export const orDash = (n: number | null | undefined, show: (n: number) => string = compact): string => (n == null ? "–" : show(n));
