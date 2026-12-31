// The profile of a player. Who it is stands behind the # of the address, so the web server never
// sees it. Every tab loads when it is opened; the grade, the chart, the tags, the grades of the
// matches and the Performance tab all come from one request.

import "./finder.ts";
import { count, duration, formatNumber, kda, percent, timeAgo } from "../lib/format.ts";
import { matchHref } from "../lib/match.ts";
import { endedEarly } from "../lib/matchLength.ts";
import { badgeName, loadNames, type Names } from "../lib/names.ts";
import { heroRecords, matchHistory, mates, people, playerRank, type HeroRecord, type HistoryEntry, type Person } from "../lib/player.ts";
import { habitTags, styleTags, type PlayerTag } from "../lib/playerTags.ts";
import { currentSession, ETERNUS_TIER, form, inMode, losingRun, MODES, modeOfHistory, rankProgress, sessions, type FormValue, type MatchModeKind, type RankProgress } from "../lib/profileStats.ts";
import { rankHistory } from "../lib/rankHistory.ts";
import { placeText, topText, type Standing } from "../lib/standing.ts";
import { matchGrade, MIN_SCORED, NUMBERS, numberSummary, atAGlance, overallGrade, strengths, type MatchGrade, type NumberId, type NumberScore } from "../lib/strengths.ts";
import { radar } from "./charts.ts";
import { avatar, empty, failed, h, icon, paint, panel, select, skeleton, table, tabs } from "./dom.ts";
import { noteProfile, shownLast } from "./last-profile.ts";
import { deathsTab, resetDeaths } from "./profile-deaths.ts";
import { against, heroScores, performanceTab, resetPerformance } from "./profile-performance.ts";
import { gradeText, heroName, notReady, rankSelect, SUMMARY_MATCHES, tone, usualFrom, View, type Picks, type Reading } from "./profile-view.ts";
import { useSeason, useStanding } from "./standing.ts";
import { createStore, type Loaded } from "./store.ts";

const TABS = [["overview", "Overview"], ["performance", "Performance"], ["heroes", "Heroes"], ["deaths", "Deaths"]] as const;

/** The form looks at this many matches and compares them with this many before. */
const RECENT = 30;
const BEFORE = 100;
/** The list of matches starts with this many, and grows by this many. */
const FIRST_MATCHES = 15;
const MORE_MATCHES = 100;
/** Style tags look at this many matches: enough to be more than luck, few enough to be about now. */
const TAG_MATCHES = 20;
const MATES = 5;
const TOP_HEROES = 12;
const HERO_MATCHES = 10;
/** Once or twice says nothing about a hero or a teammate. */
const OFTEN = 3;

type Match = { id: number; heroId: number; startTime: number; durationS: number; won: boolean; kills: number; deaths: number; assists: number; netWorth: number; mode: MatchModeKind; early: boolean };

function toMatch(m: HistoryEntry): Match {
  const mode = modeOfHistory(m.match_mode, m.game_mode);
  return {
    id: m.match_id, heroId: m.hero_id, startTime: m.start_time, durationS: m.match_duration_s, won: m.match_result === m.player_team,
    kills: m.player_kills, deaths: m.player_deaths, assists: m.player_assists, netWorth: m.net_worth, mode, early: endedEarly(m.match_duration_s, mode),
  };
}

const intro = document.querySelector<HTMLElement>(".profile-intro")!;
const bar = document.querySelector<HTMLElement>(".stats-top")!;
const finder = document.querySelector<HTMLElement>(".finder")!;
const head = document.querySelector<HTMLElement>(".profile-head")!;
const body = document.querySelector<HTMLElement>(".profile-body")!;
const title = document.title;

let names: Names | null = null;
let player: number | null = null;
let picks: Picks;
/** `null`: the short list. Else this many of all matches. */
let listed: number | null;
let pickedHero: number | null;
let heroTab: "stats" | "performance";

/** How each profile of this visit was left, for going back to it. The key stands in the history entry. */
const left = new Map<unknown, { picks: Picks; listed: typeof listed; pickedHero: typeof pickedHero; heroTab: typeof heroTab }>();
let step: unknown;

const store = createStore(draw);

/** The player in the address; anything else is none. */
function follow(): void {
  const id = /^#(\d{1,10})$/.exec(location.hash)?.[1];
  const next = id && Number(id) > 0 && Number(id) <= 0xffffffff ? Number(id) : null;
  if (next === player && picks) return;
  if (picks) left.set(step, { picks, listed, pickedHero, heroTab });
  player = next;
  const before = left.get(history.state);
  // Back from another page, the profile opens on the tab it was left on.
  const last = shownLast();
  if (!before) history.replaceState(crypto.randomUUID(), "");
  step = history.state;
  const tab = (last?.id === player && TABS.find(([id]) => id === last.tab)?.[0]) || "overview";
  ({ picks, listed, pickedHero, heroTab } = before ?? { picks: { tab, mode: MODES[0]!, tier: undefined }, listed: null, pickedHero: null, heroTab: "stats" });
  noteProfile({ id: player, tab: picks.tab });
  resetPerformance();
  resetDeaths();
  // On the way back the browser scrolls to where it was left.
  if (next != null && !before) window.scrollTo(0, 0);
  store.refresh();
}

function draw(): void {
  intro.hidden = player != null;
  // The one search: in the middle of the empty page, above a player as on every other page.
  const home = player == null ? intro : bar;
  if (finder.parentElement !== home) home.append(finder);
  head.hidden = body.hidden = player == null;
  if (player == null) {
    document.title = title;
    paint(head);
    paint(body);
    return;
  }
  if (!names) return paint(body, skeleton(10));
  const id = player;
  const view = new View(id, names, store, picks, store.use(`rank-${id}`, (signal) => playerRank(id, signal)));
  const steam = store.use(`steam-${id}`, async (signal) => (await people([id], signal)).get(id) ?? null);
  const history = store.use(`history-${id}`, async (signal) => {
    const entries = await matchHistory(id, signal);
    return { matches: entries.map(toMatch).sort((a, b) => b.startTime - a.startTime), rankPoints: rankHistory(entries) };
  });
  const own = view.own();
  const matches = (history.data?.matches ?? []).filter((m) => inMode(m.mode, picks.mode.id));
  const counted = matches.filter((m) => !m.early);

  const name = steam.data?.name ?? (steam.data === undefined && !steam.error ? "…" : `Account ${id}`);
  document.title = `${name} · Deadlock Stats`;
  drawHead(view, steam, name, own, counted);
  const { tab } = picks;
  paint(
    body,
    ...(tab === "overview"
      ? overview(view, history, matches, counted, own)
      : tab === "performance"
        ? performanceTab(view, picks.mode.id === "all" || picks.mode.id === "ranked" ? (history.data?.rankPoints ?? []) : [])
        : tab === "heroes"
          ? heroesTab(view, matches, own)
          : deathsTab(view)),
  );
}

// ---------------------------------------------------------------- head

function drawHead(view: View, steam: Loaded<Person | null>, name: string, own: Reading, counted: Match[]): void {
  const season = useSeason(store, view.names);
  const { rank, id } = view;
  const badge = rank.data?.badge ?? null;
  const standing = useStanding(store, id, rank.data, season.data);
  const points = rankProgress(badge, rank.data?.last, season.data?.subrankPoints, season.data?.winGrant ?? 350);
  const tier = view.names.ranks.find((r) => r.tier === view.ownTier);
  paint(
    head,
    h(
      "div",
      { class: "profile-top" },
      avatar(steam.data === undefined ? { name, avatar: null, picture: null } : (steam.data ?? { name, avatar: null, picture: null }), 88, true),
      h("div", { class: "profile-name" }, h("h1", { class: "cut", title: name }, name), h("ul", { class: "tags", "aria-label": "What stands out" }, ...tagsOf(own, counted).map((tag) => tagItem(view, tag)))),
      h(
        "div",
        { class: "marks" },
        picks.mode.id !== "brawl" && gradeMark(own),
        standingMark(standing),
        h(
          "div",
          { class: "mark rank-mark" },
          icon(tier?.icon, 48),
          h("div", {}, h("b", { title: view.ownTier === ETERNUS_TIER ? "Eternus subranks go by percentile" : null }, rank.error ? "Rank unknown" : rank.data ? badgeName(view.names.ranks, badge) : "…"), points && badge ? rankBar(view.names, points, badge) : null),
        ),
      ),
    ),
    h(
      "div",
      { class: "profile-tabs" },
      tabs("Profile", TABS, picks.tab, openTab),
      select("Game mode", MODES.map((m) => [m.id, m.label] as const), picks.mode.id, (mode) => {
        picks.mode = MODES.find((m) => m.id === mode)!;
        listed = null;
        store.refresh();
      }),
    ),
  );
}

function openTab(tab: Picks["tab"]): void {
  picks.tab = tab;
  noteProfile({ id: player, tab });
  store.refresh();
}

/** One grade against players of the own rank, and the way to what is behind it. */
function gradeMark(own: Reading): HTMLElement | null {
  const overall = overallGrade(own.readings);
  if (own.error || (!own.pending && !overall)) return null;
  const line = overall ? `Better than ${overall.score} of 100 players in ${own.name}, last ${overall.matches} matches` : `Needs ${MIN_SCORED} matches`;
  return h(
    "button",
    { type: "button", class: "mark grade-mark", disabled: !overall, title: line, "aria-label": overall ? `Grade ${overall.grade}. ${line}. Open Performance` : "Grade loading", "data-key": "grade", click: () => openTab("performance") },
    overall ? gradeText(overall.grade) : h("span", { class: "grade" }, "…"),
    h("span", {}, `vs ${own.name}`),
  );
}

/** The share of players above, and the place itself. */
function standingMark(standing: Standing | null | undefined): HTMLElement | null {
  if (standing === null) return null;
  const line = standing && `${standing.exact ? "Place" : "About place"} ${count(standing.place)} of ${count(standing.total)} players worldwide with a ranked match this season`;
  return h("div", { class: "mark", title: line }, h("b", {}, standing ? topText(standing) : "…"), h("span", {}, standing ? placeText(standing) : "World"));
}

/** "640 / 1,000 · 2 wins" below a bar; the tooltip has the next rank and what still protects this one. */
function rankBar(all: Names, { into, size, winsToNext, calibrationLeft, protectionLeft }: RankProgress, badge: number): HTMLElement {
  const next = badgeName(all.ranks, badge % 10 >= 6 ? (Math.floor(badge / 10) + 1) * 10 + 1 : badge + 1);
  const wins = winsToNext == null ? "" : `${winsToNext} ${winsToNext === 1 ? "win" : "wins"}`;
  const lines = [
    `${count(into)} of ${count(size)} points to ${next}`,
    wins && `About ${wins} to go`,
    calibrationLeft > 0 && `${calibrationLeft} placement ${calibrationLeft === 1 ? "match" : "matches"} left`,
    protectionLeft > 0 && `Protected for ${protectionLeft} ${protectionLeft === 1 ? "loss" : "losses"}`,
  ].filter(Boolean);
  return h("div", { class: "rank-points", title: lines.join("\n") }, h("div", { class: "fill", role: "img", "aria-label": lines[0] || null, "--share": `${Math.max(2, (into / size) * 100)}%` }), h("small", {}, `${count(into)} / ${count(size)}${wins && ` · ${wins}`}`));
}

function tagsOf(own: Reading, counted: Match[]): PlayerTag[] {
  const last = own.readings.slice(0, TAG_MATCHES);
  const numbers = Object.fromEntries((Object.keys(NUMBERS) as NumberId[]).map((id) => [id, numberSummary(id, last)]));
  return [
    ...habitTags(counted, sessions(counted)[0]?.length ?? 0, Date.now() / 1000),
    ...styleTags(numbers, (id, value, usual) => `${NUMBERS[id].label}: ${formatNumber(NUMBERS[id].kind, value)}, usual is ${formatNumber(NUMBERS[id].kind, usual)}`),
  ];
}

const tagItem = (view: View, tag: PlayerTag): HTMLElement =>
  h("li", { class: `tag ${tag.tone}`, title: tag.reason }, tag.label, ...(tag.heroIds ?? []).map((id) => icon(view.heroes.get(id)?.icon, 18, view.heroes.get(id)?.name ?? "")));

// ---------------------------------------------------------------- overview

function overview(view: View, history: Loaded<{ matches: Match[] }>, matches: Match[], counted: Match[], own: Reading): (Node | null)[] {
  const side = h("div", { class: "stack" }, ...glance(view, own), matesPanel(view));
  // The rest of the profile stands without the history, which the API gives out only sparingly.
  const list = history.error
    ? failed("The match history", history.error, store.retry)
    : panel(
        "Matches",
        null,
        !history.data ? skeleton(FIRST_MATCHES, 38) : matches.length === 0 ? empty("No stored matches.") : matchTable(view, matches.slice(0, listed ?? FIRST_MATCHES), own),
        history.data ? more(matches.length) : null,
      );
  return [history.data ? formStrip(counted) : history.error ? null : h("section", { class: "panel" }, skeleton(1, 60)), h("div", { class: "with-side" }, list, side)];
}

function more(all: number): HTMLElement | null {
  if (all <= FIRST_MATCHES) return null;
  const next = (listed ?? 0) + MORE_MATCHES;
  const show = (n: number | null) => () => {
    listed = n;
    store.refresh();
  };
  return h(
    "div",
    { class: "more" },
    all > (listed ?? FIRST_MATCHES) && h("button", { class: "btn", type: "button", "data-key": "more", click: show(next) }, next < all ? "Show more" : `All ${count(all)}`),
    listed != null && h("button", { class: "btn", type: "button", "data-key": "less", click: show(null) }, "Show less"),
  );
}

/** How the last matches went, beside the player's own ones before. */
function formStrip(counted: Match[]): HTMLElement | null {
  const recent = counted.slice(0, RECENT);
  if (!recent.length) return null;
  const wins = recent.filter((m) => m.won).length;
  const losses = losingRun(counted);
  const session = currentSession(sessions(counted), Date.now() / 1000);
  // Street Brawl's short matches would move KDA and souls more than the player does.
  const shape = form(recent, counted.slice(RECENT, RECENT + BEFORE), (m) => picks.mode.id === "brawl" || m.mode !== "brawl");
  return h(
    "section",
    { class: "panel form", "aria-label": "Form" },
    h(
      "div",
      { class: "form-last" },
      h("div", {}, h("h2", {}, `Last ${recent.length}`), h("b", {}, h("span", { class: "good" }, `${wins}W`), " ", h("span", { class: "bad" }, `${recent.length - wins}L`)), losses >= 3 && h("small", { class: "bad" }, `${losses} losses in a row`)),
      h("div", { class: "form-strip", role: "img", "aria-label": `${wins} wins, ${recent.length - wins} losses, newest first` }, ...recent.map((m) => h("i", { class: m.won ? "win" : "loss", title: `${m.won ? "Win" : "Loss"} · ${timeAgo(m.startTime)}` }))),
    ),
    figure("Win rate", shape.winRate, (v) => `${Math.round(v * 100)}%`, (d) => String(Math.round(d * 100))),
    figure("KDA", shape.kda, (v) => v.toFixed(2), (d) => d.toFixed(2)),
    figure("Souls / min", shape.souls, (v) => count(Math.round(v)), (d) => String(Math.round(d))),
    h("div", { class: "figure", title: session && `Started ${timeAgo(session.startedAt)}` }, h("b", {}, session ? `${session.wins}W ${session.losses}L` : "–"), h("span", {}, session?.active ? "This session" : "Last session")),
  );
}

/** A number of the last matches with its change against the matches before. */
function figure(label: string, value: FormValue | null, show: (n: number) => string, change: (n: number) => string): HTMLElement {
  const size = value?.diff == null ? "" : change(Math.abs(value.diff));
  const moved = value?.diff != null && Number(size) !== 0;
  return h(
    "div",
    { class: "figure" },
    h("b", {}, value ? show(value.value) : "–", moved && h("small", { class: value.real ? (value.diff! > 0 ? "good" : "bad") : "", title: value.before && `${show(value.before.value)} in the ${value.before.matches} matches before${value.real ? "" : ". Could be luck"}` }, `${value.diff! > 0 ? "+" : "−"}${size}`)),
    h("span", {}, label),
  );
}

let graded: { readings: Reading["readings"]; grades: Map<number, MatchGrade> } | undefined;
function gradesOf({ readings, matches }: Reading): Map<number, MatchGrade> {
  if (graded?.readings !== readings) {
    const grades = readings.flatMap((reading, i): [number, MatchGrade][] => {
      const grade = matchGrade(reading);
      return grade ? [[matches[i]!.matchId, grade]] : [];
    });
    graded = { readings, grades: new Map(grades) };
  }
  return graded.grades;
}

/** Matches, newest first. On one hero, named above the table, the column with the hero is left out. */
function matchTable(view: View, matches: Match[], own: Reading, oneHero = false): HTMLElement {
  const grades = gradesOf(own);
  const withGrade = own.pending || matches.some((m) => grades.has(m.id));
  return table(
    "Matches",
    [
      h("th", { scope: "col" }, h("span", { class: "sr" }, "Result")),
      ...(oneHero ? [] : ["Hero"]),
      ...(withGrade ? [h("th", { scope: "col", title: `All six scores in this match, against ${own.name}` }, "Grade")] : []),
      "K/D/A",
      "Souls",
      "Length",
      "When",
    ],
    matches.map((m) => {
      const grade = grades.get(m.id);
      const href = matchHref(m.id, view.id);
      return h(
        "tr",
        // The whole row leads to the match, the link in it is for the keyboard and for a new tab.
        { class: m.early ? "can early" : "can", click: (e: MouseEvent) => (e.target as Element).closest("a") || location.assign(href) },
        h("td", { class: "result" }, h("b", { class: m.won ? "good" : "bad", title: m.won ? "Win" : "Loss" }, m.won ? "W" : "L")),
        !oneHero && h("td", {}, heroName(view, m.heroId)),
        withGrade && h("td", {}, grade ? gradeText(grade.grade, `Better than ${grade.score} of 100 matches in ${own.name}`) : m.early ? h("span", { class: "tag", title: "Ended too soon to say anything" }, "Early") : own.pending ? "…" : "–"),
        h("td", {}, `${m.kills}/${m.deaths}/${m.assists}`),
        h("td", {}, `${(m.netWorth / 1000).toFixed(1)}k`),
        h("td", {}, duration(m.durationS)),
        h("td", {}, h("a", { href, "data-key": `match-${m.id}`, title: "Open this match" }, timeAgo(m.startTime))),
      );
    }),
    `matches${oneHero ? " one" : ""}`,
  );
}

/** The six scores and what stands out in them, at the same matches as the summary under Performance. */
function glance(view: View, own: Reading): (HTMLElement | null)[] {
  if (picks.mode.id === "brawl") return [];
  const wait = notReady(view, own);
  if (wait) return [wait];
  const last = own.readings.slice(0, SUMMARY_MATCHES);
  const { good, weak } = atAGlance(last);
  const list = (label: string, className: string, numbers: NumberScore[], none: string) =>
    h("div", {}, h("h3", { class: className }, label), numbers.length ? h("ul", { class: "lines" }, ...numbers.map((n) => h("li", {}, h("span", { class: "cut" }, NUMBERS[n.id].label), h("b", { class: tone(n.score), title: `Better than ${n.score} of 100 players in ${own.name}` }, n.score)))) : h("p", { class: "quiet" }, none));
  return [
    panel(
      "Performance",
      against(own),
      usualFrom(own),
      radar({ now: strengths(last) }),
      h("p", { class: "quiet center" }, `Better than x of 100 players, last ${last.length} matches`),
      h("div", { class: "halves" }, list("Good at", "good", good, "Nothing stands out yet."), list("Work on", "bad", weak, "No clear weakness.")),
    ),
  ];
}

function matesPanel(view: View): HTMLElement | null {
  const { id } = view;
  const { mode } = picks;
  const list = store.use(`mates-${id}-${mode.id}`, async (signal) => (await mates(id, mode, signal)).filter((m) => m.matches_played >= OFTEN).sort((a, b) => b.matches_played - a.matches_played).slice(0, MATES));
  if (list.error) return failed("The teammates", list.error, store.retry);
  if (!list.data) return panel("Teammates", null, skeleton(MATES, 40));
  if (!list.data.length) return null;
  const ids = list.data.map((m) => m.mate_id);
  const known = store.use(`people-${ids.join(",")}`, (signal) => people(ids, signal));
  return panel(
    "Teammates",
    null,
    h(
      "ul",
      { class: "lines mates" },
      ...list.data.map((m) => {
        const mate = known.data?.get(m.mate_id);
        const name = mate?.name ?? (known.data || known.error ? `Account ${m.mate_id}` : "…");
        return h("li", {}, h("a", { href: `#${m.mate_id}`, "data-key": `mate-${m.mate_id}` }, avatar(mate ?? { name, avatar: null, picture: null }, 32), h("span", { class: "cut" }, name)), h("small", { title: "Matches together" }, `${count(m.matches_played)}×`), h("b", { title: "Win rate together" }, percent(m.wins / m.matches_played, 0)));
      }),
    ),
  );
}

// ---------------------------------------------------------------- heroes

function heroesTab(view: View, matches: Match[], own: Reading): (Node | null)[] {
  const bar = h(
    "div",
    { class: "bar" },
    tabs("Heroes", [["stats", "Stats"], ["performance", "Performance"]], heroTab, (tab) => {
      heroTab = tab;
      store.refresh();
    }, "choice"),
    heroTab === "performance" && rankSelect(view),
  );
  return [bar, ...(heroTab === "stats" ? heroStats(view, matches, own) : heroScores(view))];
}

function heroStats(view: View, matches: Match[], own: Reading): (Node | null)[] {
  const { id } = view;
  const { mode } = picks;
  const records = store.use(`heroes-${id}-${mode.id}`, async (signal) => (await heroRecords(id, mode, signal)).sort((a, b) => b.matches_played - a.matches_played));
  if (records.error) return [failed("The hero stats", records.error, store.retry)];
  if (!records.data) return [panel("Heroes", null, skeleton(TOP_HEROES, 40))];
  // A hero tried once or twice says nothing, unless there is nothing else.
  const often = records.data.filter((r) => r.matches_played >= OFTEN);
  const top = (often.length ? often : records.data).slice(0, TOP_HEROES);
  const focus = top.find((r) => r.hero_id === pickedHero) ?? top[0];
  if (!focus) return [panel("Heroes", null, empty("No hero stats yet."))];
  const rate = (r: HeroRecord) => percent(r.wins / r.matches_played);
  const ofHero = matches.filter((m) => m.heroId === focus.hero_id).slice(0, HERO_MATCHES);
  const n = (value: number | null | undefined, digits = 0) => (value == null ? "–" : value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits }));
  const cells: [string, string][] = [
    ["Win rate", rate(focus)],
    ["KDA", kda(focus)],
    ["Souls / min", n(focus.networth_per_min)],
    ["Damage / min", n(focus.damage_per_min)],
    ["Last hits / min", n(focus.last_hits_per_min, 1)],
    ["Accuracy", focus.accuracy == null ? "–" : percent(focus.accuracy)],
    ["Crit shots", focus.crit_shot_rate == null ? "–" : percent(focus.crit_shot_rate)],
    ["Deaths / match", n(focus.deaths / focus.matches_played, 1)],
  ];
  return [
    h(
      "div",
      { class: "halves heroes-stats" },
      panel(
        "Heroes",
        null,
        table(
          "Heroes",
          ["Hero", "Matches", "Win rate", "KDA"],
          top.map((r) => {
            const on = r === focus;
            const pick = () => {
              pickedHero = r.hero_id;
              store.refresh();
            };
            return h("tr", { class: on ? "on can" : "can", click: pick }, h("td", {}, h("button", { type: "button", class: "plain", "aria-pressed": String(on), "data-key": `hero-${r.hero_id}` }, heroName(view, r.hero_id))), h("td", {}, count(r.matches_played)), h("td", {}, rate(r)), h("td", {}, kda(r)));
          }),
        ),
      ),
      panel(
        view.heroes.get(focus.hero_id)?.name ?? "Hero",
        `${count(focus.matches_played)} matches`,
        h("div", { class: "figures four" }, ...cells.map(([label, value]) => h("div", { class: "figure" }, h("b", {}, value), h("span", {}, label)))),
        ofHero.length > 0 && matchTable(view, ofHero, own, true),
      ),
    ),
  ];
}

// ---------------------------------------------------------------- start

window.addEventListener("hashchange", follow);
follow();

async function start(): Promise<void> {
  names = await loadNames();
  if (names) return store.refresh();
  // Without names and pictures there is nothing to show a player with.
  paint(body, h("p", { class: "note", role: "alert" }, "The names of the heroes could not be loaded. ", h("button", { class: "again", type: "button", click: () => void start() }, "Try again")));
}
void start();
