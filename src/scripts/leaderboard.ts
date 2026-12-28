// The best ranked players of the season, by region and hero. Nothing of it is in the build: it is
// about players, so it only ever comes live.

import "./finder.ts";
import { count, percent } from "../lib/format.ts";
import { badgeName, loadNames, tierOfBadge, type Names } from "../lib/names.ts";
import { MIN_HERO_MATCHES, people, rankedTotals, REGIONS, regionBoard, topPlayers, type Person, type TopPlayer } from "../lib/player.ts";
import { accountsOnBoard, BOARD_DAYS, byPoints, playerTotals, type BoardEntry, type PlayerTotals } from "../lib/standing.ts";
import { wilsonLower } from "../lib/wilson.ts";
import { avatar, empty, failed, h, icon, paint, select, skeleton, table } from "./dom.ts";
import { useCounts, useSeason, useWorld } from "./standing.ts";
import { createStore } from "./store.ts";

/** The list grows in steps of this many; each step is one request for the names and one for the numbers. */
const STEP = 50;
const MOST_PLAYED = 3;

type Row = { place: number; accountId: number | null; name: string | null; badge: number | null; points: number | null; heroIds: number[] };
const SORT = {
  matches: (t: PlayerTotals) => t.matches,
  winRate: (t: PlayerTotals) => wilsonLower(t.wins, t.matches),
  kda: (t: PlayerTotals) => t.kda,
  souls: (t: PlayerTotals) => t.souls ?? 0,
  damage: (t: PlayerTotals) => t.damage ?? 0,
};
type SortKey = "place" | keyof typeof SORT;

const filters = document.querySelector<HTMLElement>(".board-filters")!;
const line = document.querySelector<HTMLElement>(".board-line")!;
const board = document.querySelector<HTMLElement>(".leaderboard")!;

let names: Names | null = null;
let region = "";
let heroId: number | null = null;
let sort: SortKey = "place";
let shown = STEP;

const store = createStore(draw);

const pick = (change: () => void) => {
  change();
  shown = STEP;
  sort = "place";
  store.refresh();
};

const kept = new WeakMap<object, Map<number, number>>();
/** The accounts behind the names of a region's board, as far as they are certain; worked out once per board. */
function accountsOf(entries: BoardEntry[], world: TopPlayer[], total: number): Map<number, number> {
  let accounts = kept.get(entries);
  if (!accounts) kept.set(entries, (accounts = accountsOnBoard(world.map((p) => p.account_id), entries, total)));
  return accounts;
}

function draw(): void {
  if (!names) return;
  paint(
    filters,
    select("Region", [["", "World"], ...REGIONS], region, (value) => pick(() => (region = value))),
    select("Hero", [["", "All heroes"], ...names.heroes.map((x) => [String(x.id), x.name] as const)], String(heroId ?? ""), (value) => pick(() => (heroId = value ? Number(value) : null))),
  );
  const season = useSeason(store, names);
  if (season.data === null) return paint(board, empty("No ranked season at the moment."));
  if (!season.data) return paint(board, skeleton(12, 44));
  const { start } = season.data;

  const world = useWorld(store, start);
  const onHero = heroId == null ? null : store.use(`hero-${heroId}`, (signal) => topPlayers(start, heroId, signal));
  const entries = region ? store.use(`region-${region}`, (signal) => regionBoard(region, signal)) : null;
  const counts = region ? useCounts(store, start) : null;
  const error = [world, onHero, entries].find((x) => x?.error)?.error;
  if (error) return paint(board, failed("The leaderboard", error, store.retry));
  // The number of players only helps to be sure of an account, so the board stands without it.
  if (!world.data || (onHero && !onHero.data) || (entries && !entries.data) || (counts && !counts.data && !counts.error)) {
    return paint(board, h("p", { class: "quiet waiting" }, "The list of all ranked players can take up to 20 seconds."), skeleton(12, 44));
  }

  const best = onHero?.data ? byPoints(onHero.data, world.data) : world.data;
  const all = rowsOf(best, entries?.data ? { entries: entries.data, accounts: accountsOf(entries.data, world.data, (counts?.data ?? []).reduce((sum, c) => sum + c.players, 0)) } : null);
  const listed = all.slice(0, shown);

  const totals = new Map<number, PlayerTotals>();
  const players = new Map<number, Person>();
  let pending = false;
  let totalsError: unknown;
  for (let i = 0; i < listed.length; i += STEP) {
    const ids = listed.slice(i, i + STEP).flatMap((r) => r.accountId ?? []);
    if (!ids.length) continue;
    const group = store.use(`totals-${heroId}-${ids.join(",")}`, async (signal) => playerTotals(await rankedTotals(ids, start, heroId, signal)));
    const known = store.use(`people-${ids.join(",")}`, (signal) => people(ids, signal));
    group.data?.forEach((t, id) => totals.set(id, t));
    known.data?.forEach((p, id) => players.set(id, p));
    pending ||= !group.data && !group.error;
    totalsError ??= group.error;
  }
  const rows = sort === "place" ? listed : [...listed].sort((a, b) => valueOf(b, totals) - valueOf(a, totals));

  line.textContent = `Ranked matches of this season. Data from deadlock-api.com, updated just now.`;
  paint(
    board,
    totalsError != null && failed("Some of the numbers", totalsError, store.retry),
    rows.length === 0 ? empty("No players here yet.") : table("Leaderboard", heads(), rows.map((r) => rowOf(r, totals, players, pending)), "players"),
    all.length > shown &&
      h("div", { class: "more" }, h("button", { class: "btn", type: "button", "data-key": "more", click: () => ((shown += STEP), store.refresh()) }, "Show more")),
  );
}

function rowsOf(best: TopPlayer[], here: { entries: BoardEntry[]; accounts: Map<number, number> } | null): Row[] {
  const from = (p: TopPlayer, place: number): Row => ({ place, accountId: p.account_id, name: null, badge: p.badge, points: p.badge_progress, heroIds: [] });
  if (!here) return best.map((p) => from(p, p.rank));
  if (heroId != null) {
    const ids = new Set(here.accounts.values());
    return best.filter((p) => ids.has(p.account_id)).map((p, i) => from(p, i + 1));
  }
  const byId = new Map(best.map((p) => [p.account_id, p]));
  return here.entries.map((entry): Row => {
    const player = byId.get(here.accounts.get(entry.place) ?? -1);
    return player ? { ...from(player, entry.place), name: entry.name } : { place: entry.place, accountId: null, name: entry.name, badge: null, points: null, heroIds: entry.heroIds };
  });
}

function valueOf(r: Row, totals: Map<number, PlayerTotals>): number {
  const t = r.accountId == null ? undefined : totals.get(r.accountId);
  return t && sort !== "place" ? SORT[sort](t) : -1;
}

function heads(): (HTMLElement | string)[] {
  const head = (key: SortKey, label: string, title: string) =>
    h("th", { scope: "col", "aria-sort": sort === key ? (key === "place" ? "ascending" : "descending") : null }, h("button", { type: "button", class: "sort", title, "data-key": `sort-${key}`, click: () => ((sort = key), store.refresh()) }, label));
  return [
    head("place", "#", heroId == null ? `By rank points, with a ranked match in the last ${BOARD_DAYS} days` : `By rank points, with ${MIN_HERO_MATCHES}+ ranked matches on the hero in ${BOARD_DAYS} days`),
    "Player",
    h("th", { scope: "col", title: "Rank, and the points since its start" }, "Rank"),
    head("matches", "Matches", "Ranked matches this season"),
    head("winRate", "Win rate", "Sorts by win rate, few matches count less"),
    head("kda", "KDA", "Kills and assists per death"),
    head("souls", "Souls/min", "Souls per minute"),
    head("damage", "Dmg/min", "Damage to players per minute"),
    ...(heroId == null ? ["Heroes"] : []),
  ];
}

function rowOf(r: Row, totals: Map<number, PlayerTotals>, players: Map<number, Person>, pending: boolean): HTMLTableRowElement {
  const t = r.accountId == null ? undefined : totals.get(r.accountId);
  const person = r.accountId == null ? undefined : players.get(r.accountId);
  const name = person?.name ?? r.name ?? (r.accountId == null ? "Unknown" : `Account ${r.accountId}`);
  const who = [avatar(person ?? { name, avatar: null, picture: null }, 32), h("span", { class: "cut" }, name)];
  const address = r.accountId == null ? null : `/stats/profile#${r.accountId}`;
  const number = (value: string | undefined) => h("td", {}, value ?? (pending && r.accountId != null ? "…" : "–"));
  const tier = tierOfBadge(r.badge);
  return h(
    "tr",
    // The name is the link; a click anywhere else in the row goes the same way.
    address ? { class: "can", click: (event: MouseEvent) => !(event.target as Element).closest("a") && !getSelection()?.toString() && location.assign(address) } : { title: "Valve only publishes the name, and no account fits for certain" },
    h("td", {}, count(r.place)),
    h("td", {}, address ? h("a", { class: "who", href: address }, ...who) : h("span", { class: "who" }, ...who)),
    h("td", {}, r.badge ? h("span", { class: "who", title: badgeName(names!.ranks, r.badge) }, icon(names!.ranks.find((x) => x.tier === tier)?.icon, 28, badgeName(names!.ranks, r.badge)), r.badge % 10 ? String(r.badge % 10) : null, r.points != null && h("small", {}, count(r.points))) : "–"),
    number(t && count(t.matches)),
    number(t && percent(t.wins / t.matches)),
    number(t && t.kda.toFixed(2)),
    number(t && (t.souls == null ? "–" : count(Math.round(t.souls)))),
    number(t && (t.damage == null ? "–" : count(Math.round(t.damage)))),
    heroId == null &&
      h("td", {}, h("span", { class: "who" }, ...(t?.heroIds ?? r.heroIds).slice(0, MOST_PLAYED).map((id) => {
        const hero = names!.heroes.find((x) => x.id === id);
        const box = icon(hero?.icon, 26, hero?.name ?? "");
        box.title = hero?.name ?? "";
        return box;
      }))),
  );
}

async function start(): Promise<void> {
  paint(board, skeleton(12, 44));
  names = await loadNames();
  if (names) return store.refresh();
  paint(board, h("p", { class: "note", role: "alert" }, "The leaderboard could not be loaded. ", h("button", { class: "again", type: "button", click: () => void start() }, "Try again")));
}
void start();
