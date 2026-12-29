// The Match tab: both teams, what one player did well and badly, the souls lead and the lanes.

import { duration, formatNumber } from "../lib/format.ts";
import type { MatchPlayer } from "../lib/match.ts";
import { deaths, flipOutcome, laneResults, playerSummary, soulsLead, type LaneOutcome, type LeadPoint } from "../lib/matchDetail.ts";
import { LANE_END_S } from "../lib/phases.ts";
import { shortSouls, signedSouls } from "../lib/souls.ts";
import { matchReview, NUMBERS, type ReviewLine } from "../lib/strengths.ts";
import { leadChart } from "./charts.ts";
import { copied, h, icon, panel, skeleton, table } from "./dom.ts";
import { orDash, type MatchView } from "./match-view.ts";
import { gradeText } from "./profile-view.ts";

const ITEMS_SHOWN = 6;

export function overviewTab(view: MatchView, usualFrom: number | null): HTMLElement {
  const teams = h("div", { class: "stack" }, ...view.teams.map((team) => scoreboard(view, team)));
  const side = view.regular ? [review(view), lead(view), lanes(view)].filter((part) => part != null) : [];
  return h("div", {}, copied(usualFrom), side.length ? h("div", { class: "with-side" }, teams, h("div", { class: "stack" }, ...side)) : teams);
}

/** Items held at the end, the most expensive first. */
function finalItems(view: MatchView, player: MatchPlayer): HTMLElement[] {
  return (player.items ?? [])
    .flatMap((i) => (i.sold_time_s ? [] : (view.items.get(i.item_id) ?? [])))
    .sort((a, b) => b.cost - a.cost)
    .slice(0, ITEMS_SHOWN)
    .map((item) => h("span", { title: item.name }, icon(item.icon, 28, item.name)));
}

function scoreboard(view: MatchView, team: number): HTMLElement {
  const { match, places } = view;
  const players = view.team(team);
  const won = team === match.winning_team;
  const graded = places.size > 0 || view.placesPending;
  const th = (name: string, text: string) => h("th", { scope: "col", class: name }, text);
  const board = table(
    view.teamTitle(team),
    [...(graded ? [h("th", { scope: "col", class: "place" }, h("span", { class: "sr" }, "Place"))] : []), th("player", "Player"), ...(graded ? [th("graded", "Grade")] : []), th("kda", "K/D/A"), th("worth", "Souls"), th("damage", "Damage"), th("items", "Items")],
    players.map((p) => {
      const place = places.get(p.hero_id);
      const placeTitle = place && view.placeTitle(p, place);
      const none = view.placesPending ? "…" : "–";
      return h(
        "tr",
        { class: `can${p === view.me ? " on" : ""}`, click: () => view.go.player(p) },
        graded && h("td", { class: `place${place && place.place <= 3 ? " podium" : ""}`, title: placeTitle }, place?.place ?? none),
        h("td", { class: "player" }, h("span", { class: "who" }, view.heroIcon(p.hero_id, 36), h("span", { class: "names" }, h("button", { type: "button", class: "plain cut", "data-key": `player-${p.player_slot}`, title: `Show ${view.nameOf(p)}'s match` }, view.nameOf(p)), h("small", {}, view.heroName(p))))),
        graded && h("td", { class: "graded" }, place ? gradeText(place.grade, placeTitle) : none),
        h("td", { class: "kda" }, `${p.kills}/${p.deaths}/${p.assists}`),
        h("td", { class: "worth" }, shortSouls(p.net_worth)),
        h("td", { class: "damage" }, orDash(playerSummary(p, match.duration_s).damage, shortSouls)),
        h("td", { class: "items" }, h("span", {}, ...finalItems(view, p))),
      );
    }),
    `scores${graded ? "" : " plain-scores"}`,
  );
  const souls = players.reduce((sum, p) => sum + p.net_worth, 0);
  const section = panel(view.teamTitle(team), h("span", {}, h("b", { class: won ? "good" : "bad" }, won ? "Win" : "Loss"), ` · ${shortSouls(souls)} souls`), board);
  section.classList.add("team", view.side(team));
  return section;
}

/** One player's place, and what went well and badly in up to four numbers. */
function review(view: MatchView): HTMLElement | null {
  const { me, places } = view;
  if (!me) return null;
  const title = `${view.nameOf(me)}'s match`;
  if (view.placesPending) return panel(title, null, skeleton(5, 44));
  const place = places.get(me.hero_id);
  if (!place) return null;
  const { good, bad } = matchReview(place.readings);
  const died = deaths(me, view.match.players);
  const moment = (id: ReviewLine["id"]) => (id === "laneDeaths" ? died.find((d) => d.time < LANE_END_S) : id === "deaths" ? died[0] : undefined)?.time;
  const list = (label: string, tone: "good" | "bad", lines: ReviewLine[]) => [
    h("h3", { class: tone }, label),
    lines.length === 0
      ? h("p", { class: "quiet" }, "Nothing stood out.")
      : h(
          "ul",
          { class: "lines" },
          ...lines.map(({ id, value, usual, percentile }) => {
            const { label: name, kind } = NUMBERS[id];
            const at = moment(id);
            return h(
              "li",
              {},
              h("span", { class: "review-number" }, h("strong", {}, name), h("small", {}, `${formatNumber(kind, value)}, usual ${formatNumber(kind, usual)}`)),
              at != null && h("button", { type: "button", class: "again", "data-key": `watch-${id}`, title: `The first one, at ${duration(at)}`, click: () => view.go.watch(at) }, "Watch"),
              h("b", { class: tone, title: `Better than ${percentile} of 100 ${view.heroName(me)} matches in ${view.rank}` }, percentile),
            );
          }),
        ),
  ];
  const section = panel(
    title,
    null,
    h("div", { class: "review-place" }, h("b", {}, place.place), h("span", {}, `of ${places.size}`), gradeText(place.grade)),
    h("p", { class: "quiet" }, `Better than ${place.score} of 100 ${view.heroName(me)} matches in ${view.rank}.`),
    ...list("Went well", "good", good),
    ...list("Went badly", "bad", bad),
  );
  section.classList.add("review");
  return section;
}

function lead(view: MatchView): HTMLElement | null {
  const all = soulsLead(view.match.players);
  if (all.length < 3) return null;
  const points = view.homeTeam === 0 ? all : all.map((p): LeadPoint => ({ time: p.time, souls: [p.souls[1], p.souls[0]], lead: -p.lead }));
  const [own, foe] = view.teams;
  const value = h("span", { class: "lead-value" });
  const chart = leadChart(points, view.teamTitle(own), (p, pointed) => {
    value.className = `lead-value ${view.side(p.lead < 0 ? foe : own)}`;
    value.textContent = `${pointed ? `${duration(p.time)} · ` : ""}${signedSouls(p.lead)}`;
  });
  return panel("Souls lead", value, chart, h("p", { class: "quiet" }, `Above the line ${view.teamTitle(own)} leads, below it ${view.me ? "the enemy team" : view.teamTitle(foe)}.`));
}

const OUTCOMES: Record<LaneOutcome, [label: string, tone: string]> = { stomp: ["Stomp", "good"], won: ["Won", "good"], even: ["Even", ""], lost: ["Lost", "bad"], stomped: ["Stomped", "bad"] };

function lanes(view: MatchView): HTMLElement | null {
  const all = laneResults(view.match.players);
  if (!all.length) return null;
  const [own, foe] = view.teams as [0 | 1, 0 | 1];
  const heroes = (ids: number[]) => h("span", {}, ...ids.map((id) => view.heroIcon(id, 32)));
  return panel(
    `Lanes at ${duration(LANE_END_S)}`,
    "by souls",
    h(
      "ul",
      { class: "lanes" },
      ...all.map((l) => {
        const [label, tone] = OUTCOMES[own === 0 ? l.outcome : flipOutcome(l.outcome)];
        const ahead = Math.round((own === 0 ? l.lead : -l.lead) * 100);
        return h("li", { title: `${l.name} lane: ${shortSouls(l.souls[own])} against ${shortSouls(l.souls[foe])} souls` }, heroes(l.heroes[own]), h("div", {}, h("b", { class: tone }, `${label} ${ahead > 0 ? "+" : ahead < 0 ? "−" : ""}${Math.abs(ahead)}%`), h("small", {}, l.name)), heroes(l.heroes[foe]));
      }),
    ),
  );
}
