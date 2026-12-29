// The Players tab: one player's numbers, purchases, damage and deaths.

import { count, duration, percent } from "../lib/format.ts";
import type { MatchPlayer } from "../lib/match.ts";
import { damageBySource, deaths, playerSummary, purchases, type DamageSource } from "../lib/matchDetail.ts";
import { LANE_END_S, MID_END_S } from "../lib/phases.ts";
import { shortSouls } from "../lib/souls.ts";
import { h, icon, s } from "./dom.ts";
import { orDash, type MatchView } from "./match-view.ts";
import { gradeText } from "./profile-view.ts";

/** How many named sources the damage shows; the rest add up to one line. */
const SOURCES_SHOWN = 7;
const PHASES = [["Lane", 0, LANE_END_S], ["Mid", LANE_END_S, MID_END_S], ["Late", MID_END_S, Infinity]] as const;
const WHOLE = [["All", 0, Infinity]] as const;

export function playersTab(view: MatchView, player: MatchPlayer): HTMLElement {
  const hero = view.heroes.get(player.hero_id);
  const place = view.places.get(player.hero_id);
  const { match } = view;
  const sum = playerSummary(player, match.duration_s);
  const numbers: [string, string][] = [
    ["K/D/A", `${player.kills}/${player.deaths}/${player.assists}`],
    ["Souls", shortSouls(player.net_worth)],
    ["Souls / min", count(Math.round(sum.soulsPerMin))],
    ["Hero damage", orDash(sum.damage, shortSouls)],
    ["Damage taken", orDash(sum.damageTaken, shortSouls)],
    ["Healing", orDash(sum.healing, shortSouls)],
    ["Accuracy", orDash(sum.accuracy, percent)],
    ["Last hits / denies", `${player.last_hits ?? "–"} / ${player.denies ?? "–"}`],
  ];
  return h(
    "div",
    {},
    h(
      "div",
      { class: "picker" },
      ...view.teams.map((team) =>
        h("div", { class: view.side(team), role: "group", "aria-label": view.teamTitle(team) }, ...view.team(team).map((p) => h("button", { type: "button", "aria-pressed": String(p === player), title: `${view.nameOf(p)}, ${view.heroName(p)}`, "data-key": `pick-${p.player_slot}`, click: () => view.go.player(p) }, icon(view.heroes.get(p.hero_id)?.icon, 38, `${view.nameOf(p)}, ${view.heroName(p)}`)))),
      ),
    ),
    h(
      "div",
      { class: "player-top" },
      icon(hero?.large, 64),
      h("div", {}, h("h2", { class: "cut" }, view.nameOf(player)), h("p", {}, [view.heroName(player), view.teamTitle(player.team), place && `place ${place.place} of ${view.places.size}`].filter(Boolean).join(" · "))),
      place && gradeText(place.grade, view.placeTitle(player, place)),
      player.account_id > 0 && h("a", { class: "btn", href: `/stats/profile#${player.account_id}`, "data-key": "open-profile" }, "Open profile"),
    ),
    h(
      "section",
      { class: "panel player-match", "aria-label": `${view.nameOf(player)}'s match` },
      h("div", { class: "figures" }, ...numbers.map(([label, value]) => h("div", { class: "figure" }, h("b", {}, value), h("span", {}, label)))),
      h("div", { class: "player-parts" }, h("div", { class: "stack" }, bought(view, player), died(view, player)), damage(view, player)),
    ),
  );
}

function bought(view: MatchView, player: MatchPlayer): HTMLElement | null {
  const all = purchases(player, (id) => view.items.has(id));
  if (!all.length) return null;
  return h(
    "div",
    {},
    h("h3", {}, "Purchases", all.some((b) => b.sold != null) && h("small", {}, "faded: sold later")),
    ...(view.regular ? PHASES : WHOLE).flatMap(([label, from, to]) => {
      const list = all.filter((b) => b.time >= from && b.time < to);
      if (!list.length) return [];
      return [
        h(
          "div",
          { class: "phase" },
          h("span", {}, label),
          h(
            "ul",
            {},
            ...list.map((b) => {
              const { name, icon: src } = view.items.get(b.itemId)!;
              const text = b.sold == null ? name : `${name}, sold at ${duration(b.sold)}`;
              return h("li", { class: b.sold == null ? "" : "sold", title: text }, icon(src, 34, text), h("small", {}, duration(b.time)));
            }),
          ),
        ),
      ];
    }),
  );
}

function died(view: MatchView, player: MatchPlayer): HTMLElement {
  const all = deaths(player, view.match.players);
  return h(
    "div",
    {},
    h("h3", {}, "Deaths", all.length > 0 && h("small", {}, "killer, time to kill")),
    all.length === 0
      ? h("p", { class: "quiet" }, "No deaths.")
      : h("ul", { class: "tags" }, ...all.map((d) => h("li", { class: "tag" }, duration(d.time), d.killerHeroId == null ? h("span", {}, "no hero") : view.heroIcon(d.killerHeroId, 24), d.timeToKill != null && h("small", {}, `${d.timeToKill.toFixed(1)} s`)))),
  );
}

/** "citadel_ability_shiv_dagger" → "shiv_dagger" */
const bare = (code: string) => code.toLowerCase().replace(/^(citadel_)?(weapon|ability|upgrade|modifier)_/, "");

/** "citadel_ability_zip_line" → "Zip line", for sources without a name of their own. */
function sourceLabel(code: string): string {
  const words = bare(code).replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const sign = (d: string) => s("svg", { class: "icon", viewBox: "0 0 24 24", "--size": "26px", fill: "currentColor", "aria-hidden": "true" }, s("path", { d }));
/** A bullet and a fist: neither has a picture among the skills and items. */
const GUN = "M8 21h8v-3H8zM8 16.5h8V10c0-3.2-1.6-5.7-4-7.5C9.6 4.3 8 6.8 8 10z";
const MELEE = "M5 9.5C5 8 6 7 7.3 7S9 7.8 9 7.8C9 6.2 10 5.5 11.2 5.5S13 6.5 13 7.3c.2-1 1-1.5 2-1.5S17 6.7 17 8c.3-.5.9-.8 1.5-.8C19.6 7.2 20 8 20 9v5.5c0 3-2.2 5-5.2 5H11c-3.4 0-6-2.3-6-5.5z";

/** Damage to enemy heroes by gun, skill and item, as shares of all of it. */
function damage(view: MatchView, player: MatchPlayer): HTMLElement | null {
  const all = damageBySource(view.match.damage_matrix, player, view.match.players);
  if (!all) return null;
  const known = new Map([...view.names.items, ...view.names.heroes.flatMap((hero) => hero.skills)].map((x) => [x.code.toLowerCase(), x]));
  const skills = view.heroes.get(player.hero_id)?.skills ?? [];
  // What belongs together goes in one line: some heroes have a second gun, and what a skill does
  // later on has the skill's name with something behind it, like "shiv_dagger_dot".
  const kindOf = (name: string): string => {
    if (known.has(name.toLowerCase())) return name;
    if (name.startsWith("citadel_weapon_")) return "Gun";
    if (name.toLowerCase().includes("melee")) return "Melee";
    return skills.find((skill) => bare(name).startsWith(bare(skill.code)))?.code ?? name;
  };
  const kinds = new Map<string, DamageSource>();
  for (const source of all.sources) {
    const name = kindOf(source.name);
    const same = kinds.get(name);
    kinds.set(name, { name, damage: source.damage + (same?.damage ?? 0), crit: source.crit + (same?.crit ?? 0) });
  }
  const shown = [...kinds.values()].sort((a, b) => b.damage - a.damage).slice(0, SOURCES_SHOWN);
  const rest = all.total - shown.reduce((sum, x) => sum + x.damage, 0);
  const top = shown[0]?.damage ?? 1;
  const row = (picture: Node | null, label: string, value: number, bar: boolean, title?: string) =>
    h("li", { title }, picture ?? h("span"), h("span", { class: "cut" }, label), h("i", bar ? { "--share": `${(value / top) * 100}%` } : {}), h("b", {}, percent(value / all.total, 0)), h("small", {}, shortSouls(value)));
  const source = ({ name, damage: value, crit }: DamageSource) => {
    const found = known.get(name.toLowerCase());
    const title = crit ? `${shortSouls(crit)} of it from crits (${percent(crit / value, 0)})` : undefined;
    if (found) return row(icon(found.icon, 26), found.name, value, true, title);
    return row(name === "Gun" ? sign(GUN) : name === "Melee" ? sign(MELEE) : null, sourceLabel(name), value, true, title);
  };
  return h("div", {}, h("h3", {}, "Damage to heroes", h("small", {}, `${shortSouls(all.total)} in all`)), h("ul", { class: "sources" }, ...shown.map(source), rest > all.total * 0.005 && row(null, "Everything else", rest, false)));
}
