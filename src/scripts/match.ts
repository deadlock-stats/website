// The page of a match. Which one, and whose, stands behind the # of the address, so the web server
// never sees it. The match itself is one request; names, the player's rank and what is usual there follow.

import "./finder.ts";
import { ApiError } from "../lib/api.ts";
import { comparison } from "../lib/benchmarks.ts";
import { duration, timeAgo } from "../lib/format.ts";
import { matchDetails, parseMatchAddress, type MatchAddress, type MatchPlayer } from "../lib/match.ts";
import { MIN_MATCH_S } from "../lib/matchLength.ts";
import { rankPlayers, type Place } from "../lib/matchRanking.ts";
import { badgeName, loadNames, rankName, tierOfBadge, type Names } from "../lib/names.ts";
import { people, playerRank } from "../lib/player.ts";
import { MODES, modeOfHistory } from "../lib/profileStats.ts";
import { averageBadge } from "../lib/rankHistory.ts";
import { REGULAR_MODE } from "../lib/replay.ts";
import { empty, failed, h, icon, paint, panel, skeleton, tabs } from "./dom.ts";
import { overviewTab } from "./match-overview.ts";
import { playersTab } from "./match-players.ts";
import { createReplay, type Replay } from "./match-replay.ts";
import { MatchView, type MatchTab } from "./match-view.ts";
import { createStore } from "./store.ts";

const TABS = [["match", "Match"], ["players", "Players"], ["replay", "Map replay"]] as const;

const intro = document.querySelector<HTMLElement>(".profile-intro")!;
const head = document.querySelector<HTMLElement>(".match-head")!;
const body = document.querySelector<HTMLElement>(".match-body")!;
const title = document.title;

let names: Names | null = null;
let address: MatchAddress | null = null;
let tab: MatchTab = "match";
/** The slot of the player looked at. */
let focus: number | null = null;
/** Keeps its place and goes on playing however often the page is drawn. */
let replay: Replay | null = null;

const store = createStore(draw);

function follow(): void {
  address = parseMatchAddress(location.hash);
  tab = "match";
  focus = null;
  replay = null;
  if (address) window.scrollTo(0, 0);
  store.refresh();
}

function openTab(next: MatchTab): void {
  tab = next;
  store.refresh();
}

/** The tabs may be out of sight when something further down leads to one. */
function jump(next: MatchTab): void {
  openTab(next);
  queueMicrotask(() => {
    head.querySelector(".tabbar")?.scrollIntoView({ block: "nearest" });
    // What was clicked is gone with the tab it stood in.
    if (document.activeElement === document.body) head.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
  });
}

const go = {
  player(player: MatchPlayer): void {
    focus = player.player_slot;
    jump("players");
  },
  watch(time: number): void {
    jump("replay");
    queueMicrotask(() => replay?.watch(time));
  },
};

const profileHref = (account: number | null) => `/stats/profile${account ? `#${account}` : ""}`;

function draw(): void {
  intro.hidden = address != null;
  head.hidden = body.hidden = address == null;
  if (!address) {
    document.title = title;
    paint(head);
    paint(body);
    return;
  }
  if (!names) return paint(body, skeleton(10));
  const { match: id, account } = address;
  const all = names;
  const loaded = store.use(`match-${id}`, (signal) => matchDetails(id, all.map?.radius ?? 1, signal));
  const match = loaded.data;
  if (!match) {
    document.title = title;
    paint(head, back(account, "Profile"), h("h1", {}, "Match"));
    const missing = loaded.error instanceof ApiError && loaded.error.status === 404;
    return paint(body, missing ? panel("No details", null, empty("deadlock-api.com has no details of this match. They can take a few hours after the end, and for some matches they never come.")) : loaded.error ? failed("The match", loaded.error, store.retry) : h("section", { class: "panel" }, skeleton(12, 50)));
  }

  const { players } = match;
  const me = players.find((p) => account != null && p.account_id === account) ?? null;
  const ids = players.flatMap((p) => (p.account_id ? [p.account_id] : []));
  const known = store.use(`people-${id}`, (signal) => people(ids, signal));
  // Like the grades on the profile: against the player's own rank. Street Brawl has other numbers, and
  // a match that ended too soon says nothing.
  const graded = match.game_mode === REGULAR_MODE && match.duration_s >= MIN_MATCH_S;
  const rank = graded && me ? store.use(`rank-${me.account_id}`, (signal) => playerRank(me.account_id, signal)) : { data: null };
  const tier = tierOfBadge(rank.data?.badge);
  const heroes = players.map((p) => p.hero_id);
  const ready = graded && (rank.data !== undefined || rank.error != null);
  const usual = ready ? store.use(`usual-${id}-${tier}`, (signal) => comparison(tier, heroes, all.heroes.map((hero) => hero.id), signal)) : {};
  const places = usual.data ? rankPlayers(players, match, usual.data.data.bench) : new Map<number, Place>();
  const view = new MatchView(match, all, known, me, places, graded && !usual.data && !usual.error, rankName(all.ranks, tier), go);

  drawHead(view, account);
  if (tab === "replay") {
    replay ??= createReplay(view, focus ?? me?.player_slot ?? null);
    replay.update(view);
  }
  const looked = players.find((p) => p.player_slot === focus) ?? me ?? view.team(view.homeTeam)[0]!;
  paint(body, usual.error ? failed("The grades", usual.error, store.retry) : null, tab === "match" ? overviewTab(view, usual.data?.at ?? null) : tab === "players" ? playersTab(view, looked) : replay!.node);
}

/** Opened from that profile, the link is a step back: to where the profile was left, and not into the match again on the next one. */
function stepBack(event: MouseEvent): void {
  const link = event.currentTarget as HTMLAnchorElement;
  const at = window.navigation?.currentEntry?.index ?? 0;
  if (event.ctrlKey || event.metaKey || event.shiftKey || window.navigation?.entries()[at - 1]?.url !== link.href) return;
  event.preventDefault();
  history.back();
}

const back = (account: number | null, text: string) => h("a", { class: "match-back", href: profileHref(account), "data-key": "back", click: stepBack }, `← ${text}`);

function drawHead(view: MatchView, account: number | null): void {
  const { match, me, names: all } = view;
  const mode = modeOfHistory(match.match_mode, match.game_mode);
  const won = me && me.team === match.winning_team;
  const hero = me && view.heroes.get(me.hero_id);
  const text = me ? `${won ? "Win" : "Loss"} as ${view.heroName(me)}` : "Match";
  const badge = averageBadge(match.players.map((p) => p.badge));
  const kills = (team: number) => match.players.reduce((sum, p) => sum + (p.team === team ? p.kills : 0), 0);
  const [own, foe] = view.teams;
  document.title = `${text} · Deadlock Stats`;
  paint(
    head,
    back(account, me ? `${view.nameOf(me)}'s profile` : "Profile"),
    h(
      "div",
      { class: "match-top" },
      hero && h("img", { class: "match-art", src: hero.large, alt: "", width: 84, height: 84 }),
      h(
        "div",
        { class: "match-title" },
        h("h1", {}, text),
        h(
          "p",
          {},
          h("span", {}, MODES.find((m) => m.id === mode)?.label ?? "Other mode"),
          badge && h("span", { class: "who", title: "Average rank of the players" }, icon(all.ranks.find((r) => r.tier === tierOfBadge(badge))?.icon, 24), badgeName(all.ranks, badge)),
          h("span", {}, duration(match.duration_s)),
          h("span", {}, timeAgo(match.start_time)),
        ),
      ),
      h(
        "div",
        { class: "kill-score" },
        h("div", { class: view.side(own) }, h("b", {}, kills(own)), h("span", {}, me ? "Own kills" : "Team 1 kills")),
        h("div", { class: view.side(foe) }, h("b", {}, kills(foe)), h("span", {}, me ? "Enemy kills" : "Team 2 kills")),
      ),
    ),
    h("div", { class: "profile-tabs" }, tabs("Match", TABS, tab, openTab)),
  );
}

window.addEventListener("hashchange", follow);
follow();

async function start(): Promise<void> {
  names = await loadNames();
  if (names) return store.refresh();
  // Without names and pictures there is nothing to show a match with.
  paint(body, h("p", { class: "note", role: "alert" }, "The names of the heroes could not be loaded. ", h("button", { class: "again", type: "button", click: () => void start() }, "Try again")));
}
void start();
