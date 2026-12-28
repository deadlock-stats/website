// The Deaths tab: where, when and to whom the player died over the last 20 matches.

import { nearestDeath, phaseOf, summarizeDeaths, type Death, type DeathPhase } from "../lib/deaths.ts";
import { duration } from "../lib/format.ts";
import { DEATH_MATCHES, deathMatches } from "../lib/player.ts";
import { numberSummary } from "../lib/strengths.ts";
import { choice, empty, failed, h, icon, panel, s, skeleton, table } from "./dom.ts";
import { heroName, rankSelect, usualFrom, type View } from "./profile-view.ts";

const PHASES: [DeathPhase | "all", string, string?][] = [["all", "All"], ["lane", "Lane", "Until 9:00"], ["mid", "Mid", "9:00 to 25:00"], ["late", "Late", "From 25:00"]];
const KILLERS_SHOWN = 6;
/** How close to a dot the pointer has to be, as a share of the map's side. */
const REACH = 0.03;

let phase: DeathPhase | "all" = "all";
export function resetDeaths(): void {
  phase = "all";
}

export function deathsTab(view: View): (Node | null)[] {
  const { store, id, picks, names } = view;
  if (picks.mode.id === "brawl") return [panel("Where", null, empty("6v6 matches only."))];
  const { map } = names;
  if (!map) return [h("p", { class: "note" }, "The map could not be loaded.")];
  const matches = store.use(`deaths-${id}-${picks.mode.id}`, async (signal) => summarizeDeaths(await deathMatches(id, picks.mode, signal), id, map.radius));
  if (matches.error) return [failed("The deaths", matches.error, store.retry)];
  const summary = matches.data;
  if (summary?.matches === 0) return [panel("Where", null, empty("No finished 6v6 matches yet."))];

  const shown = (summary?.deaths ?? []).filter((d) => phase === "all" || phaseOf(d.time) === phase);
  const state = view.picked();
  const recent = state.readings.slice(0, DEATH_MATCHES);
  const perMatch = summary ? summary.deaths.length / summary.matches : null;
  const all = numberSummary("deaths", recent);
  const lane = numberSummary("laneDeaths", recent);
  // The scores bring the player's deaths to the rank's match length. Here the player's number is the
  // real one, so it is the rank's that is brought to the length of the player's matches.
  const usual = all && perMatch ? (all.usual * perMatch) / (all.value || 1) : null;
  const compared = (label: string, own: number | null, other: number | null, title?: string) =>
    h("div", { class: "figure", title }, h("b", {}, own?.toFixed(1) ?? "–"), h("span", {}, label), h("small", {}, other != null ? `${state.name} ${other.toFixed(1)}` : state.pending ? "…" : "no comparison"));

  const counts = (p: DeathPhase | "all") => (summary ? ` ${p === "all" ? summary.deaths.length : summary.deaths.filter((d) => phaseOf(d.time) === p).length}` : "");
  return [
    usualFrom(state),
    h(
      "div",
      { class: "deaths" },
      panel(
        "Where",
        choice("Part of the match", PHASES.map(([p, label, title]) => [p, `${label}${counts(p)}`, title, false] as const), phase, (p) => {
          phase = p;
          view.refresh();
        }),
        deathMap(view, map.image, shown, summary != null),
      ),
      h(
        "div",
        { class: "stack" },
        panel(
          summary ? `Last ${summary.matches} matches` : "Last matches",
          rankSelect(view),
          h(
            "div",
            { class: "figures" },
            compared("Deaths / match", perMatch, usual, "The rank's number is for matches as long as these"),
            compared("By 9:00", lane?.value ?? null, lane?.usual ?? null),
            h("div", { class: "figure" }, h("b", {}, summary ? `${summary.deadMinutes.toFixed(1)} min` : "–"), h("span", {}, "Dead / match")),
          ),
        ),
        panel(
          "Killed by",
          null,
          !summary
            ? skeleton(KILLERS_SHOWN, 40)
            : summary.killers.length === 0
              ? empty("No deaths to enemy heroes.")
              : table(
                  "Killed by",
                  ["Hero", "Deaths", h("th", { scope: "col", title: "Matches against this hero" }, "Matches")],
                  summary.killers.slice(0, KILLERS_SHOWN).map((k) => h("tr", {}, h("td", {}, heroName(view, k.heroId)), h("td", {}, h("b", {}, k.deaths)), h("td", {}, k.matches))),
                ),
        ),
      ),
    ),
  ];
}

/** Every death as a dot, the player's base always at the bottom. Pointing, tapping or the arrow keys read who and when. */
function deathMap(view: View, image: string, deaths: Death[], loaded: boolean): HTMLElement {
  const placed = deaths.filter((d) => d.at).sort((a, b) => a.time - b.time);
  const active = s("circle", { class: "on", r: 14, visibility: "hidden" });
  const tip = h("div", { class: "tip", role: "status", hidden: true });
  let at = -1;
  const show = (death: Death | null) => {
    at = death ? placed.indexOf(death) : -1;
    tip.hidden = !death;
    active.setAttribute("visibility", death ? "visible" : "hidden");
    if (!death?.at) return;
    active.setAttribute("cx", String(death.at.x * 1000));
    active.setAttribute("cy", String(death.at.y * 1000));
    const hero = death.killerHero == null ? null : view.heroes.get(death.killerHero);
    tip.replaceChildren(...(hero ? [icon(hero.icon, 24)] : []), h("strong", {}, hero?.name ?? "No enemy hero"), h("span", {}, duration(death.time)));
    tip.style.left = `${death.at.x * 100}%`;
    tip.style.top = `${death.at.y * 100}%`;
    tip.classList.toggle("left", death.at.x > 0.5);
  };
  const find = (event: MouseEvent) => {
    const box = map.getBoundingClientRect();
    show(nearestDeath(placed, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height, REACH));
  };
  const map = h(
    "div",
    {
      class: "death-map",
      role: "group",
      tabindex: 0,
      "data-key": "death-map",
      "aria-label": loaded ? `${placed.length} deaths on the map. The arrow keys go through them from early to late.` : "Loading",
      pointermove: (e: PointerEvent) => e.pointerType === "mouse" && find(e),
      pointerleave: (e: PointerEvent) => e.pointerType === "mouse" && show(null),
      click: find,
      blur: () => show(null),
      keydown: (e: KeyboardEvent) => {
        if (e.key === "Escape") return show(null);
        const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
        if (!step || !placed.length) return;
        e.preventDefault();
        show(placed[at < 0 ? (step > 0 ? 0 : placed.length - 1) : (at + step + placed.length) % placed.length]!);
      },
    },
    h("img", { src: image, alt: "", width: 960, height: 960, decoding: "async" }),
    s("svg", { viewBox: "0 0 1000 1000", "aria-hidden": "true" }, ...placed.map((d) => s("circle", { cx: d.at!.x * 1000, cy: d.at!.y * 1000, r: 10 })), active),
    h("span", { class: "base enemy" }, "Enemy base"),
    h("span", { class: "base" }, "Own base"),
    tip,
  );
  return map;
}
