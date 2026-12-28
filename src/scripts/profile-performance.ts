// The Performance tab: what now (Summary), how it changed (Compare), and when in a match (Phases).
// The six scores per hero, on the Heroes tab, are here too.

import { count, duration, formatNumber, timeAgo } from "../lib/format.ts";
import { badgeName, rankName } from "../lib/names.ts";
import { levelFromOpponents } from "../lib/player.ts";
import { PHASES, phaseRow, type PhaseCell, type PhaseNumber } from "../lib/phases.ts";
import { ETERNUS_TIER } from "../lib/profileStats.ts";
import { stepBadge, SUBRANKS, type RankPoint } from "../lib/rankHistory.ts";
import { ownCurve, rankCurve, soulsAt } from "../lib/souls.ts";
import {
  atAGlance, AXES, gapShare, GRADE_MATCHES, MIN_SCORED, NUMBERS, numberSummary, performanceTrend, rankGaps, standouts, strengths, strengthsByHero, trend, TREND_MATCHES, verdict,
  type Axis, type AxisId, type MatchReadings, type NumberScore,
} from "../lib/strengths.ts";
import { key, radar, soulsCurve, trendLine, type SoulsAt } from "./charts.ts";
import { choice, empty, failed, h, panel, skeleton, table, tabs } from "./dom.ts";
import { heroName, notReady, rankSelect, SUMMARY_MATCHES, tone, usualFrom, type Reading, type View } from "./profile-view.ts";

const WINDOWS = [10, 20, 50] as const;
type Size = (typeof WINDOWS)[number];
const TABS = [["summary", "Summary"], ["compare", "Compare"], ["phases", "Phases"]] as const;

/** What the visitor picked on this tab; a new player starts over. */
let picks: { tab: (typeof TABS)[number][0]; size: Size; compare: "before" | "results" | null; axis: AxisId | null };
export function resetPerformance(): void {
  picks = { tab: "summary", size: 20, compare: "before", axis: null };
}
resetPerformance();

export function performanceTab(view: View, rankPoints: RankPoint[]): (Node | null)[] {
  const set = (change: Partial<typeof picks>) => {
    picks = { ...picks, ...change };
    view.refresh();
  };
  const summary = picks.tab === "summary";
  const state = summary ? view.own() : view.picked();
  const bar = h(
    "div",
    { class: "bar" },
    tabs("Performance", TABS, picks.tab, (tab) => set({ tab }), "choice"),
    !summary && h("div", { class: "bar" }, rankSelect(view), choice("Last matches", WINDOWS.map((n) => [n, String(n), `Last ${n} matches`] as const), picks.size, (size) => set({ size }))),
  );
  const wait = notReady(view, state);
  if (wait) return [bar, wait];
  const parts = summary ? summaryParts(view, state, rankPoints) : picks.tab === "compare" ? [comparePanel(state, set)] : [h("div", { class: "halves" }, phasePanel(state), soulsPanel(state))];
  return [bar, usualFrom(state), ...parts];
}

// ---------------------------------------------------------------- summary

export const against = (state: Reading): HTMLElement => h("span", { title: `70 means: better than 70 of 100 players in ${state.name}` }, `vs ${state.name}`);

function summaryParts(view: View, own: Reading, rankPoints: RankPoint[]): (Node | null)[] {
  const last = own.readings.slice(0, SUMMARY_MATCHES);
  const { good, weak } = atAGlance(last);
  const side = (title: string, className: string, list: NumberScore[], none: string) =>
    h("section", {}, h("h3", { class: className }, title), ...(list.length ? list.map(scoreLine) : [h("p", { class: "quiet" }, none)]));
  return [
    trendStrip(view, own, rankPoints),
    panel(
      `Last ${last.length} matches`,
      against(own),
      h("div", { class: "summary" }, radar({ now: strengths(last) }), h("div", { class: "halves" }, side("Good at", "good", good, "Nothing stands out yet."), side("Work on", "bad", weak, "No clear weakness."))),
    ),
    nextRank(view, own),
  ];
}

/** One number as a point between weak and strong. */
function scoreLine({ id, value, usual, score }: NumberScore): HTMLElement {
  const { label, kind } = NUMBERS[id];
  return h(
    "div",
    { class: `score-line ${tone(score)}` },
    h("div", {}, h("strong", {}, label), h("b", { title: `Better than ${score} of 100 players` }, score)),
    h("div", { class: "track", "aria-hidden": "true" }, h("i", { left: `${score}%` })),
    h("small", {}, `${formatNumber(kind, value)}, usual ${formatNumber(kind, usual)}`),
  );
}

const CHANGE = { up: ["Better", "good"], down: ["Worse", "bad"], same: ["Steady", ""] } as const;
/** The middle of each letter's band on the scale of 100. */
const LETTERS = [{ at: 95, text: "S" }, { at: 80, text: "A" }, { at: 55, text: "B" }, { at: 27, text: "C" }, { at: 7, text: "D" }];

/** The part of a scale a line needs: some air around its values, and at least `span`, so a small change stays small. */
function range(values: number[], span: number): { lo: number; hi: number } {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const air = Math.max((span - (max - min)) / 2, (max - min) * 0.12);
  return { lo: min - air, hi: max + air };
}

/** Is the player getting better? The grade and the rank over the last matches. */
function trendStrip(view: View, state: Reading, rankPoints: RankPoint[]): HTMLElement | null {
  const { matches, points, change } = performanceTrend(state.readings);
  const withGrade = change != null && points.length > 1;
  const withRank = rankPoints.length > 1;
  if (!withGrade && !withRank) return null;
  const head = (word: string, className: string, line: string, title: string) => h("div", { class: "trend-head", title }, h("strong", { class: className }, word), h("span", {}, line));

  const scores = points.map((p) => p.score);
  const [word, className] = CHANGE[change ?? "same"];
  const steps = rankPoints.map((p) => p.step);
  const moved = (steps.at(-1) ?? 0) - (steps[0] ?? 0);
  const rankAt = (i: number) => badgeName(view.names.ranks, stepBadge(steps[i] ?? 0));
  const scale = withGrade ? range(scores, 40) : { lo: 0, hi: 0 };
  return h(
    "section",
    { class: "panel trends" },
    withGrade &&
      h(
        "div",
        {},
        head(word, className, `Grade, ${matches} matches`, `Against ${state.name}: the newer half of these matches beside the older half. Small differences can be luck.`),
        trendLine({
          label: `Grade from ${points[0]!.grade} to ${points.at(-1)!.grade} over ${matches} matches. ${word}.`,
          values: scores,
          ...scale,
          marks: LETTERS.filter((l) => l.at > scale.lo && l.at < scale.hi),
          tip: (i) => [points[i]!.grade.replace("-", "−"), `${TREND_MATCHES} matches up to ${timeAgo(state.matches[points[i]!.index]?.startTime ?? 0)}`],
        }),
      ),
    withRank &&
      h(
        "div",
        {},
        head(moved === 0 ? "±0" : `${moved > 0 ? "+" : "−"}${Math.abs(moved)}`, moved > 0 ? "good" : moved < 0 ? "bad" : "", `Rank, ${steps.length} matches`, "Subranks won or lost over these ranked matches"),
        trendLine({ label: `Rank from ${rankAt(0)} to ${rankAt(steps.length - 1)} over ${steps.length} ranked matches.`, values: steps, ...range(steps, SUBRANKS), steps: true, tip: (i) => [rankAt(i), timeAgo(rankPoints[i]!.time)] }),
      ),
  );
}

const GAPS_SHOWN = 6;

/** What separates the player from the next rank up; without a rank of their own, from the one above their opponents'. */
function nextRank(view: View, own: Reading): HTMLElement | null {
  let level = own.tier;
  if (level == null) {
    const guess = view.store.use(`level-${view.id}`, (signal) => levelFromOpponents(view.id, signal));
    if (guess.error) return failed("The next rank", guess.error, view.store.retry);
    if (!("data" in guess)) return panel("Next rank", null, skeleton(3, 40));
    level = guess.data ?? null;
  }
  if (level == null) return null;
  const tier = Math.min(ETERNUS_TIER, level + 1);
  const title = tier === own.tier ? "To the rank's average" : "Next rank";
  const next = view.against(tier);
  if (next.error) return failed("The next rank", next.error, view.store.retry);
  if (next.pending) return panel(title, null, skeleton(3, 40));
  const { gaps, reached, total } = rankGaps(next.readings.slice(0, SUMMARY_MATCHES));
  if (total === 0) return null;
  const name = rankName(view.names.ranks, tier);
  return panel(
    title,
    h("span", { class: "keys" }, h("span", {}, h("i", { class: "you" }), "Player"), h("span", {}, h("i", { class: "gap" }), `Gap to ${name}`), h("strong", { title: `Numbers at or above the usual in ${name}` }, `${reached} of ${total} reached`)),
    gaps.length === 0
      ? empty("Every number is there.")
      : h(
          "div",
          { class: "thirds gaps" },
          ...gaps.slice(0, GAPS_SHOWN).map(({ id, value, usual }) => {
            const { label, kind } = NUMBERS[id];
            return h(
              "div",
              {},
              h("div", {}, h("strong", {}, label), h("span", { title: `Player / usual in ${name}` }, h("b", {}, formatNumber(kind, value)), ` / ${formatNumber(kind, usual)}`)),
              h("div", { class: "gap-bar", "aria-hidden": "true", "--share": `${gapShare(value, usual) * 100}%` }, h("i", { class: "you" }), h("i", { class: "gap" })),
            );
          }),
        ),
  );
}

// ---------------------------------------------------------------- compare

/** One thing to try per axis. */
const ADVICE: Record<AxisId, string> = {
  fighting: "Join the fight when your team starts it, not halfway through.",
  aim: "Close the distance first, then shoot.",
  objectives: "After a won fight, take the next Guardian or Walker.",
  farming: "Clear the wave on the way to a camp, and the camp on the way back.",
  laning: "At low health go back to base. A death costs the troopers too.",
  survival: "Look at the deaths in your last matches: who, where, how fast.",
};

const signed = (n: number) => (n === 0 ? "±0" : `${n > 0 ? "+" : "−"}${Math.abs(n)}`);

/** The last `size` matches split into wins and losses, or `null` when one side has too few. */
function byResult({ readings, matches }: Reading, size: number): { wins: MatchReadings[]; losses: MatchReadings[] } | null {
  const pick = (result: boolean) => readings.slice(0, size).filter((_, i) => matches[i]?.won === result);
  const [wins, losses] = [pick(true), pick(false)];
  return wins.length >= MIN_SCORED && losses.length >= MIN_SCORED ? { wins, losses } : null;
}

/** The six scores of the last matches beside those before them, or the wins beside the losses. */
function comparePanel(state: Reading, set: (change: Partial<typeof picks>) => void): HTMLElement {
  const { size, compare, axis: picked } = picks;
  const { readings, name } = state;
  const recent = readings.slice(0, size);
  const earlier = readings.slice(size, size * 2);
  const split = byResult(state, size);
  const canCompare = earlier.length >= MIN_SCORED;
  // The smallest stretch from here on with enough wins and losses; "Wins and losses" switches to it.
  const splitSize = WINDOWS.find((n) => n >= size && byResult(state, n));
  const results = compare === "results" && split != null;
  const nowReadings = results ? split.wins : recent;
  const beforeReadings = results ? split.losses : compare === "before" && canCompare ? earlier : null;
  const now = strengths(nowReadings);
  const before = beforeReadings && strengths(beforeReadings);
  const { best, worst } = standouts(now);
  const gap = (id: AxisId) => (now[id]?.score ?? 0) - (before?.[id]?.score ?? 0);
  const axes = results ? [...AXES].sort((a, b) => gap(b.id) - gap(a.id)) : AXES;
  const active = picked ?? (results ? axes[0]!.id : (worst?.id ?? best?.id ?? AXES[0]!.id));
  const pick = (axis: AxisId) => set({ axis });

  const rows = axes.map((a) => {
    const n = now[a.id];
    const b = before?.[a.id] ?? null;
    const t = trend(a, n, b);
    const diff = n && b ? n.score - b.score : null;
    return h(
      "tr",
      { class: a.id === active ? "on" : "" },
      h("td", {}, h("button", { type: "button", class: "plain", "aria-pressed": String(a.id === active), "data-key": `axis-${a.id}`, click: () => pick(a.id) }, a.label)),
      h("td", {}, h("b", {}, n?.score ?? "–")),
      before && h("td", {}, results ? h("b", {}, b?.score ?? "–") : (b?.score ?? "–")),
      before && h("td", { class: results || t === "same" ? "" : t === "up" ? "good" : "bad", title: t === "same" ? "Could be luck" : null }, diff == null ? "–" : signed(diff), t === "same" && diff !== 0 && h("small", {}, " ?")),
    );
  });
  return panel(
    `Last ${recent.length} matches`,
    choice(
      "Compare with",
      [
        ["before", "Before", canCompare ? `The ${earlier.length} matches before` : `Needs ${MIN_SCORED} matches before the last ${size}`, !canCompare],
        ["results", "Wins and losses", splitSize == null ? `Needs ${MIN_SCORED} wins and ${MIN_SCORED} losses` : undefined, splitSize == null],
      ],
      results ? "results" : compare === "before" && canCompare ? "before" : null,
      (id) => {
        if (id === "before") set({ compare: compare === "before" ? null : "before" });
        else if (results || splitSize == null) set({ compare: null });
        else set({ size: splitSize, compare: "results" });
      },
    ),
    h(
      "div",
      { class: "compare" },
      h(
        "div",
        {},
        radar({ now, before, results, active, pick }),
        h("div", { class: "keys" }, key(results ? "radar-wins" : "radar-now", results ? `${nowReadings.length} wins` : `Last ${recent.length}`), beforeReadings && key(results ? "radar-losses" : "radar-before", `${beforeReadings.length} ${results ? "losses" : "before"}`), key("radar-middle", name)),
      ),
      h(
        "div",
        {},
        table("Scores", [h("th", { scope: "col", title: `Better than this many of 100 players in ${name}` }, "Out of 100"), results ? "Wins" : "Now", ...(before ? [results ? "Losses" : "Before", results ? "Gap" : "Change"] : [])], rows),
        axisDetail(AXES.find((a) => a.id === active)!, nowReadings, beforeReadings, results, name),
      ),
    ),
    h(
      "details",
      { "data-key": "help" },
      h("summary", {}, "How to read this"),
      h("p", {}, `70 means: better than 70 of 100 players in ${name}, measured on the same heroes. A coloured change is more than luck; one with a question mark may not be. The grade on the profile takes all six over the last ${GRADE_MATCHES} matches: S+ is the best 2 of 100, S the best 10, A 30, B 60, C 85.`),
    ),
  );
}

/** What an axis is made of: the player's average beside the usual at the rank and before, or in wins and in losses. */
function axisDetail(axis: Axis, now: MatchReadings[], before: MatchReadings[] | null, results: boolean, name: string): HTMLElement {
  const rows = axis.parts.flatMap(([id]) => {
    const n = numberSummary(id, now);
    if (!n) return [];
    const b = before && numberSummary(id, before);
    const { label, kind } = NUMBERS[id];
    const old = b ? formatNumber(kind, b.value) : "–";
    return [h("tr", {}, h("td", {}, label), h("td", {}, h("b", {}, formatNumber(kind, n.value))), !results && h("td", {}, formatNumber(kind, n.usual)), before && h("td", {}, results ? h("b", {}, old) : old))];
  });
  return h("div", { class: "axis" }, table(axis.label, [axis.label, results ? "Wins" : "Player", ...(results ? [] : [name]), ...(before ? [results ? "Losses" : "Before"] : [])], rows), !results && h("p", { class: "quiet" }, ADVICE[axis.id]));
}

// ---------------------------------------------------------------- phases

/** Souls are missing here on purpose: the curve beside this table shows them. */
const ROWS: [PhaseNumber, string][] = [["damage", "Hero damage"], ["objectives", "Objective damage"], ["deaths", "Deaths"]];

function difference(id: PhaseNumber, { own, usual }: PhaseCell): string {
  const gap = own - usual;
  const sign = gap < 0 ? "−" : "+";
  return id === "deaths" ? `${sign}${Math.abs(gap).toFixed(1)}` : `${sign}${Math.round((Math.abs(gap) / usual) * 100)}%`;
}

/** Where in a match the player gains or falls behind. */
function phasePanel(state: Reading): HTMLElement {
  const show = (id: PhaseNumber, n: number) => (id === "deaths" ? n.toFixed(1) : count(Math.round(n)));
  const matches = state.matches.slice(0, picks.size);
  return panel(
    "Phases",
    against(state),
    table(
      "Phases of a match",
      [h("td"), ...PHASES.map((p) => h("th", { scope: "col", title: `${duration(p.from)} to ${duration(p.to)}` }, p.label))],
      ROWS.map(([id, label]) =>
        h(
          "tr",
          {},
          h("th", { scope: "row" }, label),
          ...phaseRow(id, matches, state.usual!.snapshots).map((cell) =>
            cell ? h("td", { title: `Player ${show(id, cell.own)}, ${state.name} ${show(id, cell.usual)}, ${cell.matches} matches` }, h("b", {}, show(id, cell.own)), h("small", { class: cell.tone }, difference(id, cell))) : h("td", {}, "–"),
          ),
        ),
      ),
      "phases",
    ),
  );
}

function soulsPanel(state: Reading): HTMLElement {
  const curve = rankCurve(state.usual!.curve);
  const points = ownCurve(state.matches.slice(0, picks.size)).flatMap((p): SoulsAt[] => {
    const usual = soulsAt(curve, p.timeS);
    return usual == null ? [] : [{ ...p, usual }];
  });
  return panel(
    "Souls",
    h("span", { class: "keys" }, key("souls-own", "Player"), key("souls-usual", state.name)),
    !curve.length ? empty("Too few matches at this rank.") : points.length < 2 ? empty("Needs 5 finished 6v6 matches.") : soulsCurve(points, state.name),
  );
}

// ---------------------------------------------------------------- per hero

/** The same player can be strong in lane on one hero and weak on another. */
export function heroScores(view: View): (Node | null)[] {
  const state = view.picked();
  const wait = notReady(view, state);
  if (wait) return [wait];
  const heroes = strengthsByHero(state.readings, state.matches.map((m) => m.heroId));
  return [
    usualFrom(state),
    panel(
      `Last ${state.readings.length} matches`,
      h("span", {}, "Better than x of 100 players"),
      heroes.length === 0
        ? empty(`Needs ${MIN_SCORED} matches on one hero.`)
        : table(
            "Scores per hero",
            ["Hero", "Matches", ...AXES.map((a) => a.label)],
            heroes.map(({ heroId, matches, scores }) =>
              h(
                "tr",
                {},
                h("td", {}, heroName(view, heroId)),
                h("td", {}, matches),
                ...AXES.map((a) => {
                  const score = scores[a.id]?.score;
                  return score == null ? h("td", {}, "–") : h("td", { class: tone(score) }, h("b", {}, score), h("small", {}, verdict(score)));
                }),
              ),
            ),
            "phases",
          ),
    ),
  ];
}
