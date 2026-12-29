// The Map replay tab: everyone's way over the map, second by second, with the numbers and events of
// that moment beside it. It has a clock of its own, so it is made once per match and then updated.

import { duration } from "../lib/format.ts";
import {
  buildingsOf, fightEvents, killEvents, objectiveEvents, onThisMap, positionAt, replayMoments, soulsCurves, statesAt, tracks,
  type KillEvent, type MapPoint, type Moment, type ObjectiveEvent, type Track,
} from "../lib/replay.ts";
import { shortSouls } from "../lib/souls.ts";
import { empty, h, icon, panel } from "./dom.ts";
import type { MatchView } from "./match-view.ts";

/** Game seconds per second. */
const SPEEDS = [1, 5, 15, 30];
/** A click on a moment starts this long before it. */
const LEAD_IN_S = 8;
/** How often the time and the numbers follow while it plays; the map itself moves every frame. */
const CLOCK_MS = 200;
const FEED_ROWS = 8;
/** Length of the line behind each player. */
const TRAIL_S = 10;
const HERO_PX = 26;
const ROWS: [Moment["kind"], string][] = [["kill", "Kills"], ["death", "Deaths"], ["objective", "Objectives"], ["fight", "Fights"]];

export type Replay = { node: HTMLElement; update: (view: MatchView) => void; watch: (time: number) => void };

/** Why a match cannot be shown on the map; `null` when it can. */
function missing({ match, names, regular }: MatchView): string | null {
  if (!regular) return "Only 6v6 matches have a map replay.";
  if (!names.map) return "The map could not be loaded.";
  if (!match.replay) return "deadlock-api.com has no positions of the players for this match.";
  if (!onThisMap(names.map.objectives, match.objectives)) return "This match was played on an older map.";
  return null;
}

/** `slot` is the player whose kills and deaths the timeline shows at first; `null` is everyone. */
export function createReplay(first: MatchView, slot: number | null): Replay {
  const reason = missing(first);
  if (reason) return { node: panel("Map replay", null, empty(reason)), update: () => {}, watch: () => {} };

  let view = first;
  const { match, names, homeTeam } = first;
  const { players, duration_s: end } = match;
  const kills = killEvents(players, names.map!.radius);
  const objectives = objectiveEvents(match.objectives, match.mid_boss);
  const fights = fightEvents(kills);
  const curves = soulsCurves(players);
  const events = [...kills, ...objectives].sort((a, b) => a.time - b.time);
  const bySlot = new Map(players.map((p) => [p.player_slot, p]));

  let now = 0;
  let speed = 5;
  let playing = false;
  let moments: Moment[] = [];

  // ---------------------------------------------------------------- parts

  const map = createMap(first, kills);
  const clock = h("span", { class: "replay-clock" });
  const range = h("input", { type: "range", min: 0, max: Math.floor(end), step: 1, "aria-label": "Match time", "data-key": "replay-time", input: () => seek(Number(range.value)) });
  const play = h("button", { type: "button", class: "btn", "data-key": "replay-play", click: () => toggle() });
  const previous = h("button", { type: "button", class: "btn", "aria-label": "Previous moment", title: "Previous moment", "data-key": "replay-previous", click: () => open(before()) }, "‹");
  const next = h("button", { type: "button", class: "btn", "aria-label": "Next moment", title: "Next moment", "data-key": "replay-next", click: () => open(after()) }, "›");
  const speeds = h(
    "div",
    { class: "choice", role: "group", "aria-label": "Speed" },
    ...SPEEDS.map((x) =>
      h("button", { type: "button", "aria-pressed": String(x === speed), "data-key": `speed-${x}`, click: (e: MouseEvent) => {
        speed = x;
        for (const button of speeds.children) button.setAttribute("aria-pressed", String(button === e.currentTarget));
      } }, `${x}×`),
    ),
  );
  const rows = ROWS.map(([kind, label]) => ({ kind, line: h("div", { class: "moments" }), label }));
  const feed = h("ul", { class: "feed" });
  const teams = first.teams.map((team) => {
    const members = players.filter((p) => p.team === team).sort((a, b) => b.net_worth - a.net_worth);
    return {
      team,
      title: h("h3"),
      score: h("b"),
      souls: h("span", { title: "Souls, estimated between the game's snapshots" }),
      members: members.map((player) => {
        const parts = { name: h("span", { class: "cut" }), kd: h("span"), souls: h("span") };
        const button = h("button", { type: "button", class: "replay-player", "data-key": `replay-${player.player_slot}`, click: () => choose(player.player_slot === slot ? null : player.player_slot) }, icon(first.heroes.get(player.hero_id)?.icon, 26), parts.name, parts.kd, parts.souls);
        return { player, button, ...parts };
      }),
    };
  });

  const node = h(
    "div",
    { class: "replay" },
    h(
      "section",
      { class: "panel", "aria-label": "Map replay" },
      map.node,
      h("div", { class: "timeline" }, h("span"), range, ...rows.flatMap((row) => [h("small", { "aria-hidden": "true" }, row.label), row.line])),
      h("div", { class: "replay-bar" }, h("div", {}, previous, play, next), clock, speeds),
    ),
    h(
      "div",
      { class: "stack" },
      h("section", { class: "panel replay-teams", "aria-label": "Everyone at this moment" }, ...teams.map((t) => h("div", { class: first.side(t.team) }, h("div", { class: "replay-team" }, t.title, t.score, t.souls), ...t.members.map((m) => m.button)))),
      panel("What happened", null, feed),
    ),
  );

  // ---------------------------------------------------------------- the clock

  function seek(time: number): void {
    now = Math.min(end, Math.max(0, time));
    show();
  }

  function toggle(on = !playing): void {
    if (on && !playing && now >= end) now = 0;
    const started = on && !playing;
    playing = on;
    show();
    if (!started) return;
    let last = performance.now();
    let shown = last;
    const step = (at: number) => {
      // Another tab was opened: nobody is watching.
      if (!node.isConnected) playing = false;
      if (!playing) return show();
      now = Math.min(end, now + (Math.max(0, at - last) / 1000) * speed);
      last = at;
      if (now >= end) playing = false;
      if (!playing || at - shown >= CLOCK_MS) {
        shown = at;
        show();
      } else map.draw(now, slot);
      if (playing) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function open(moment: Moment | undefined): void {
    if (!moment) return;
    seek(moment.at - LEAD_IN_S);
    toggle(true);
  }

  // A little room, so pressing again while it plays leads on and not to the same moment.
  const after = () => moments.find((m) => m.at - LEAD_IN_S > now + 1);
  const before = () => moments.filter((m) => m.at - LEAD_IN_S < now - 3 * speed).at(-1);

  // ---------------------------------------------------------------- drawing

  function choose(next: number | null): void {
    slot = next;
    moments = replayMoments(players, kills, objectives, fights, slot, homeTeam);
    const team = (slot == null ? null : bySlot.get(slot)?.team) ?? homeTeam;
    for (const { kind, line } of rows) {
      line.replaceChildren(
        ...moments.filter((m) => m.kind === kind).map((m) =>
          // The buttons beside Play go through them by keyboard.
          h("button", { type: "button", tabindex: -1, "aria-hidden": "true", class: view.side(m.ours ? team : 1 - team), title: `${duration(m.at)} ${momentText(m)}`, left: `${(m.at / end) * 100}%`, click: () => open(m) }),
        ),
      );
    }
    for (const { members } of teams) for (const m of members) m.button.setAttribute("aria-pressed", String(m.player.player_slot === slot));
    show();
  }

  function momentText(m: Moment): string {
    const hero = m.heroId == null ? "no hero" : (view.heroes.get(m.heroId)?.name ?? "Unknown hero");
    return m.kind === "kill" ? `Killed ${hero}` : m.kind === "death" ? `Killed by ${hero}` : m.kind === "fight" ? `Fight, ${m.label}` : (m.label ?? "");
  }

  function show(): void {
    map.draw(now, slot);
    const time = Math.floor(now);
    range.value = String(time);
    range.setAttribute("aria-valuetext", duration(time));
    clock.textContent = `${duration(time)} / ${duration(end)}`;
    play.textContent = playing ? "Pause" : "Play";
    previous.disabled = !before();
    next.disabled = !after();
    const states = new Map(statesAt(players, kills, curves, now).map((state) => [state.player.player_slot, state]));
    for (const t of teams) {
      t.score.textContent = String(kills.filter((k) => k.team === t.team && k.time <= now).length);
      t.souls.textContent = shortSouls(t.members.reduce((sum, m) => sum + (states.get(m.player.player_slot)?.souls ?? 0), 0));
      for (const m of t.members) {
        const state = states.get(m.player.player_slot)!;
        m.button.classList.toggle("dead", state.back != null);
        m.kd.textContent = state.back != null ? `dead ${state.back}s` : `${state.kills}/${state.deaths}`;
        m.souls.textContent = state.souls == null ? "–" : shortSouls(state.souls);
      }
    }
    const past = events.filter((e) => e.time <= now).slice(-FEED_ROWS).reverse();
    const newest = past.map((e) => events.indexOf(e)).join();
    if (feed.dataset["shows"] === newest && feed.childElementCount) return;
    feed.dataset["shows"] = newest;
    feed.replaceChildren(...(past.length ? past.map(feedLine) : [h("li", { class: "quiet" }, "Nothing yet.")]));
  }

  const heroOf = (of: number | null) => (of == null ? h("span", { class: "quiet" }, "No hero") : view.heroIcon(bySlot.get(of)?.hero_id, 26));
  const feedLine = (e: KillEvent | ObjectiveEvent): HTMLElement =>
    h("li", { class: view.side(e.team) }, h("time", {}, duration(e.time)), ...(e.kind === "kill" ? [heroOf(e.killer), h("span", {}, "killed"), heroOf(e.victim)] : [h("span", {}, `${view.teamTitle(e.team)}: ${e.label}`)]));

  function update(newer: MatchView): void {
    view = newer;
    for (const t of teams) {
      t.title.textContent = view.teamTitle(t.team);
      for (const m of t.members) {
        const name = view.nameOf(m.player);
        m.name.textContent = name;
        m.button.title = m.player.player_slot === slot ? "Show everyone's kills" : `Show the kills and deaths of ${name}, ${view.heroName(m.player)}`;
      }
    }
    delete feed.dataset["shows"];
    show();
  }

  choose(slot);
  return {
    node,
    update,
    watch(time) {
      choose(first.me?.player_slot ?? slot);
      seek(time - LEAD_IN_S);
      toggle(true);
    },
  };
}

// ---------------------------------------------------------------- the map

/** The own base is always at the bottom: for the other team the map and everything on it are turned. */
function createMap(view: MatchView, kills: KillEvent[]): { node: HTMLElement; draw: (time: number, slot: number | null) => void } {
  const { match, names, homeTeam } = view;
  const picture = names.map!;
  const turn = <T extends MapPoint | null>(p: T): T => (p && homeTeam === 1 ? { ...p, x: 1 - p.x, y: 1 - p.y } : p);
  const ways = tracks(match.replay!, match.players, match.duration_s);
  const buildings = buildingsOf(picture.objectives, match.objectives).map((b) => ({ ...b, at: turn(b.at) }));
  const fallen = kills.flatMap((k) => (k.at ? [{ ...k, at: turn(k.at) }] : []));

  const canvas = h("canvas", { role: "img", "aria-label": "Positions of all players on the map" });
  const g = canvas.getContext("2d")!;
  const node = h("div", { class: "replay-map" }, h("img", { src: picture.image, alt: "", width: 960, height: 960, decoding: "async", class: homeTeam === 1 ? "turned" : "" }), canvas, h("span", { class: "base enemy" }, view.me ? "Enemy base" : "Team 2"), h("span", { class: "base" }, view.me ? "Own base" : "Team 1"));

  let last: [number, number | null] = [0, null];
  const icons = new Map<number, HTMLImageElement>();
  for (const { heroId } of ways) {
    const src = view.heroes.get(heroId)?.icon;
    if (!src) continue;
    const img = new Image();
    img.addEventListener("load", () => draw(...last), { once: true });
    img.src = src;
    icons.set(heroId, img);
  }
  let colors: { own: string; foe: string; ring: string; ground: string } | null = null;
  new ResizeObserver(() => {
    const css = getComputedStyle(canvas);
    colors = { own: css.getPropertyValue("--amber"), foe: css.getPropertyValue("--sapphire"), ring: css.getPropertyValue("--text"), ground: css.getPropertyValue("--bg") };
    const side = Math.round(canvas.getBoundingClientRect().width * devicePixelRatio);
    if (side > 0 && canvas.width !== side) canvas.width = canvas.height = side;
    draw(...last);
  }).observe(canvas);

  const at = (way: Track, time: number) => turn(positionAt(way, time));

  function draw(time: number, slot: number | null): void {
    last = [time, slot];
    if (!colors) return;
    const { own, foe, ring, ground } = colors;
    const side = canvas.width;
    const px = side / Math.max(1, canvas.clientWidth);
    const teamColor = (team: number) => (team === homeTeam ? own : foe);
    g.clearRect(0, 0, side, side);
    g.lineCap = g.lineJoin = "round";

    for (const b of buildings) {
      const r = 5 * px;
      const standing = time < b.gone;
      g.globalAlpha = standing ? 1 : 0.35;
      g.beginPath();
      g.rect(b.at.x * side - r, b.at.y * side - r, 2 * r, 2 * r);
      g.fillStyle = standing ? teamColor(b.team) : ground;
      g.fill();
      g.lineWidth = 1.5 * px;
      g.strokeStyle = standing ? ground : teamColor(b.team);
      g.stroke();
    }

    // The chosen player comes last, so nobody covers them.
    const seen = ways.flatMap((way) => {
      const here = at(way, time);
      return here ? [{ way, here, chosen: way.slot === slot }] : [];
    }).sort((a, b) => Number(a.chosen) - Number(b.chosen));

    g.globalAlpha = 0.55;
    for (const { way, here, chosen } of seen) {
      g.lineWidth = (chosen ? 3 : 2) * px;
      g.strokeStyle = teamColor(way.team);
      g.beginPath();
      g.moveTo(here.x * side, here.y * side);
      let from: MapPoint = here;
      for (let t = Math.floor(time); t >= Math.max(0, time - TRAIL_S); t--) {
        const point = at(way, t);
        // Stop at a respawn or a teleport.
        if (!point || Math.hypot(point.x - from.x, point.y - from.y) > 0.12) break;
        g.lineTo(point.x * side, point.y * side);
        from = point;
      }
      g.stroke();
    }

    g.globalAlpha = 1;
    for (const { way, here, chosen } of seen) {
      const r = ((HERO_PX + (chosen ? 6 : 0)) / 2) * px;
      // Players in the base stay whole at the map's edge.
      const edge = r + 4 * px;
      const [x, y] = [here.x, here.y].map((v) => Math.min(side - edge, Math.max(edge, v * side))) as [number, number];
      const picture = icons.get(way.heroId);
      g.beginPath();
      g.arc(x, y, r, 0, 2 * Math.PI);
      g.fillStyle = ground;
      g.fill();
      if (picture?.complete && picture.naturalWidth > 0) {
        g.save();
        g.clip();
        g.drawImage(picture, x - r, y - r, 2 * r, 2 * r);
        g.restore();
      }
      g.lineWidth = 2.5 * px;
      g.strokeStyle = teamColor(way.team);
      g.stroke();
      if (!chosen) continue;
      g.beginPath();
      g.arc(x, y, r + 2.5 * px, 0, 2 * Math.PI);
      g.lineWidth = 2 * px;
      g.strokeStyle = ring;
      g.stroke();
    }

    // Where players lie dead, until they respawn.
    for (const k of fallen) {
      if (time < k.time || time >= k.until) continue;
      const [x, y, r] = [k.at.x * side, k.at.y * side, 5 * px];
      g.beginPath();
      g.moveTo(x - r, y - r);
      g.lineTo(x + r, y + r);
      g.moveTo(x + r, y - r);
      g.lineTo(x - r, y + r);
      // A dark edge keeps the cross readable on top of a hero.
      g.lineWidth = 5 * px;
      g.strokeStyle = ground;
      g.stroke();
      g.lineWidth = 2.5 * px;
      g.strokeStyle = teamColor(1 - k.team);
      g.stroke();
    }
  }

  return { node, draw };
}
