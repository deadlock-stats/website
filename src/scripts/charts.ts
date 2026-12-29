// The drawings of the profile and of a match, as SVG with their numbers in words for screen readers: the
// six scores, a value over matches, souls over a match and the lead in one. The same as in the app.

import { duration } from "../lib/format.ts";
import type { LeadPoint } from "../lib/matchDetail.ts";
import { shortSouls, signedSouls } from "../lib/souls.ts";
import { AXES, type AxisId, type Strengths } from "../lib/strengths.ts";
import { h, s } from "./dom.ts";

const W = 360;
const H = 312;
const CX = W / 2;
const CY = 156;
const R = 108;

function corner(i: number, share: number): [number, number] {
  const angle = (Math.PI * 2 * i) / AXES.length - Math.PI / 2;
  return [CX + Math.cos(angle) * R * share, CY + Math.sin(angle) * R * share];
}
const path = (points: [number, number][]) => points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
const ring = (share: number) => path(AXES.map((_, i) => corner(i, share)));
const shape = (scores: Strengths) => AXES.flatMap((a, i): [number, number][] => (scores[a.id] ? [corner(i, scores[a.id]!.score / 100)] : []));

/** The six scores out of 100. With `results`, `now` are the wins and `before` the losses. Without `pick` it is a picture only. */
export function radar({ now, before = null, results = false, active, pick }: { now: Strengths; before?: Strengths | null; results?: boolean; active?: AxisId; pick?: (id: AxisId) => void }): SVGSVGElement {
  const summary = AXES.map((a) => `${a.label} ${now[a.id]?.score ?? "unknown"}${before?.[a.id] ? `, ${results ? "in losses" : "before"} ${before[a.id]!.score}` : ""}`).join("; ");
  const points = shape(now);
  return s(
    "svg",
    { class: "radar", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Performance out of 100${results ? " in wins" : ""}. ${summary}` },
    ...[0.25, 0.75, 1].map((r) => s("polygon", { class: "radar-ring", points: ring(r) })),
    ...AXES.map((_, i) => {
      const [x, y] = corner(i, 1);
      return s("line", { class: "radar-ring", x1: CX, y1: CY, x2: x, y2: y });
    }),
    s("polygon", { class: "radar-middle", points: ring(0.5) }),
    !results && before && s("polygon", { class: "radar-before", points: path(shape(before)) }),
    s("polygon", { class: results ? "radar-wins" : "radar-now", points: path(points) }),
    results && before && s("polygon", { class: "radar-losses", points: path(shape(before)) }),
    ...(results ? [] : points.map(([x, y]) => s("circle", { class: "radar-dot", cx: x, cy: y, r: 3.5 }))),
    ...AXES.map((a, i) => {
      const [x, y] = corner(i, 1);
      const anchor = Math.abs(x - CX) < 1 ? "middle" : x > CX ? "start" : "end";
      const at = x + (anchor === "start" ? 9 : anchor === "end" ? -9 : 0);
      const top = y < CY - R + 1 ? y - 32 : y > CY + R - 1 ? y + 20 : y - 6;
      const score = now[a.id]?.score ?? "–";
      return s(
        "g",
        { class: `radar-label${a.id === active ? " active" : ""}${pick ? " can" : ""}`, click: pick && (() => pick(a.id)) },
        s("text", { x: at, y: top, "text-anchor": anchor }, a.label),
        results
          ? s("text", { class: "radar-score", x: at, y: top + 24, "text-anchor": anchor }, s("tspan", { class: "good" }, score), s("tspan", { class: "bad", dx: 7 }, before?.[a.id]?.score ?? "–"))
          : s("text", { class: "radar-score", x: at, y: top + 24, "text-anchor": anchor }, score),
      );
    }),
  );
}

/** What a line in a drawing stands for. */
export const key = (className: string, text: string): HTMLElement =>
  h("span", {}, s("svg", { width: 18, height: 10, "aria-hidden": "true" }, s("line", { class: className, x1: 0, x2: 18, y1: 5, y2: 5 })), text);

type Line = {
  /** What the picture says in a sentence. */
  label: string;
  /** Oldest first, two or more. */
  values: number[];
  lo: number;
  hi: number;
  /** Values named at the left edge, with a line across. */
  marks?: { at: number; text: string }[];
  /** A value holds until the next point moves it. */
  steps?: boolean;
  /** What stands at a point: a value and its time. */
  tip: (index: number) => [string, string];
};

/** A value over matches, as wide and high as its place. Pointing at it or the arrow keys read it at any point. */
export function trendLine({ label, values, lo, hi, marks = [], steps = false, tip }: Line): HTMLElement {
  const last = values.length - 1;
  let at = last;
  const x = (i: number) => (i / last) * 100;
  const y = (value: number) => 100 - ((value - lo) / (hi - lo)) * 100;
  const line = values.map((v, i) => (i === 0 ? `M0,${y(v)}` : steps ? `H${x(i)}V${y(v)}` : `L${x(i)},${y(v)}`)).join("");
  const dot = h("i");
  const text = h("div", { class: "tip", role: "status", hidden: true });
  const move = (next: number, show = true) => {
    at = Math.min(last, Math.max(0, next));
    dot.style.left = `${x(at)}%`;
    dot.style.top = `${y(values[at]!)}%`;
    text.hidden = !show;
    if (!show) return;
    const [value, when] = tip(at);
    text.replaceChildren(h("strong", {}, value), h("span", {}, when));
    text.style.left = `${x(at)}%`;
    text.classList.toggle("left", at > last / 2);
  };
  move(last, false);
  const plot = h(
    "div",
    {
      class: "trend-plot",
      role: "group",
      "aria-label": `${label} The arrow keys go through the points.`,
      tabindex: 0,
      "data-key": label.split(" ")[0],
      pointermove: (e: PointerEvent) => {
        const box = plot.getBoundingClientRect();
        move(Math.round(((e.clientX - box.left) / box.width) * last));
      },
      pointerleave: () => move(last, false),
      blur: () => move(last, false),
      keydown: (e: KeyboardEvent) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        move(text.hidden ? last : at + (e.key === "ArrowRight" ? 1 : -1));
      },
    },
    s("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" }, ...marks.map((m) => s("line", { class: "chart-grid", x1: 0, x2: 100, y1: y(m.at), y2: y(m.at) })), s("path", { class: "trend-area", d: `${line}V100H0Z` }), s("path", { class: "trend-stroke", d: line })),
    dot,
    text,
  );
  return h("div", { class: "trend-line" }, marks.length > 0 && h("div", { class: "trend-marks", "aria-hidden": "true" }, ...marks.map((m) => h("span", { top: `${y(m.at)}%` }, m.text))), plot);
}

export type SoulsAt = { timeS: number; souls: number; usual: number; matches: number };

/** The player's average souls over a match beside the usual of a rank, with the difference below each point. */
export function soulsCurve(points: SoulsAt[], rankName: string): SVGSVGElement {
  const width = 420;
  const height = 190;
  const pad = { left: 34, right: 16, top: 10, bottom: 36 };
  const last = points[points.length - 1]!;
  const top = Math.max(last.souls, last.usual);
  const x = (t: number) => pad.left + (t / last.timeS) * (width - pad.left - pad.right);
  const y = (n: number) => height - pad.bottom - (n / top) * (height - pad.top - pad.bottom);
  const line = (list: { timeS: number; souls: number }[]) => path([{ timeS: 0, souls: 600 }, ...list].map((p) => [x(p.timeS), y(p.souls)]));
  const step = top > 40_000 ? 20_000 : 10_000;
  const ticks = Array.from({ length: Math.floor(top / step) }, (_, i) => (i + 1) * step);
  return s(
    "svg",
    { class: "souls", viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": `Average souls against ${rankName}: ${points.map((p) => `${p.timeS / 60} min ${shortSouls(p.souls)}, ${signedSouls(p.souls - p.usual)}`).join("; ")}` },
    ...ticks.flatMap((n) => [s("line", { class: "chart-grid", x1: pad.left, x2: width - pad.right, y1: y(n), y2: y(n) }), s("text", { class: "chart-tick", x: pad.left - 6, y: y(n) + 3.5, "text-anchor": "end" }, `${n / 1000}k`)]),
    s("line", { class: "chart-zero", x1: pad.left, x2: width - pad.right, y1: y(0), y2: y(0) }),
    s("polyline", { class: "souls-usual", points: line(points.map((p) => ({ timeS: p.timeS, souls: p.usual }))) }),
    s("polyline", { class: "souls-own", points: line(points) }),
    ...points.map((p) =>
      s(
        "g",
        {},
        s("title", {}, `${p.timeS / 60} min: player ${shortSouls(p.souls)}, ${rankName} ${shortSouls(p.usual)} (${p.matches} matches)`),
        s("rect", { x: x(p.timeS) - 16, y: pad.top, width: 32, height: height - pad.top, fill: "transparent" }),
        s("circle", { class: "radar-dot", cx: x(p.timeS), cy: y(p.souls), r: 3.5 }),
        s("text", { class: "chart-tick", x: x(p.timeS), y: height - 20, "text-anchor": "middle" }, p.timeS / 60),
        s("text", { class: `chart-diff ${p.souls >= p.usual ? "good" : "bad"}`, x: x(p.timeS), y: height - 5, "text-anchor": "middle" }, signedSouls(p.souls - p.usual)),
      ),
    ),
    s("text", { class: "chart-tick", x: pad.left - 6, y: height - 20, "text-anchor": "end" }, "min"),
  );
}

/** A team's souls lead over a match: above the line it leads, below the other team. `say` writes the value pointed at, or the last one. */
export function leadChart(points: LeadPoint[], team: string, say: (point: LeadPoint, pointed: boolean) => void): HTMLElement {
  const last = points.length - 1;
  const end = points[last]!.time;
  const leads = points.map((p) => p.lead);
  // Only as high as the match went, but a small lead must not look like a landslide.
  const top = Math.max(1000, ...leads);
  const bottom = Math.min(-1000, ...leads);
  const x = (time: number) => (time / end) * 100;
  const y = (souls: number) => ((top - souls) / (top - bottom)) * 100;
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.time)},${y(p.lead)}`).join("");
  const step = [1000, 2000, 5000, 10_000, 20_000, 50_000].find((size) => (top - bottom) / size <= 5) ?? 100_000;
  const marks = Array.from({ length: Math.floor(top / step) - Math.ceil(bottom / step) + 1 }, (_, i) => (Math.ceil(bottom / step) + i) * step);
  const minutes = [10, 20, 30, 40, 50, 60].filter((m) => m * 60 <= end);
  const dot = h("i");
  let at = last;
  const move = (next: number, pointed = true) => {
    at = Math.min(last, Math.max(0, next));
    const point = points[at]!;
    dot.style.left = `${x(point.time)}%`;
    dot.style.top = `${y(point.lead)}%`;
    say(point, pointed);
  };
  move(last, false);
  const plot = h(
    "div",
    {
      class: "lead-plot",
      role: "group",
      tabindex: 0,
      "data-key": "lead",
      "aria-label": `Souls lead of ${team}: ${points.map((p) => `${duration(p.time)} ${signedSouls(p.lead)}`).join("; ")}. The arrow keys go through the points.`,
      pointermove: (e: PointerEvent) => {
        const box = plot.getBoundingClientRect();
        const time = ((e.clientX - box.left) / box.width) * end;
        move(points.reduce((best, p, i) => (Math.abs(p.time - time) < Math.abs(points[best]!.time - time) ? i : best), 0));
      },
      pointerleave: () => move(last, false),
      blur: () => move(last, false),
      keydown: (e: KeyboardEvent) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        move(at + (e.key === "ArrowRight" ? 1 : -1));
      },
    },
    s(
      "svg",
      { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" },
      s("clipPath", { id: "lead-above" }, s("rect", { x: 0, y: 0, width: 100, height: y(0) })),
      s("clipPath", { id: "lead-below" }, s("rect", { x: 0, y: y(0), width: 100, height: 100 - y(0) })),
      ...marks.map((m) => s("line", { class: `chart-grid${m === 0 ? " chart-zero" : ""}`, x1: 0, x2: 100, y1: y(m), y2: y(m) })),
      ...["above", "below"].map((part) => s("path", { class: `lead-${part}`, d: `${line}L100,${y(0)}L0,${y(0)}Z`, "clip-path": `url(#lead-${part})` })),
      s("path", { class: "lead-stroke", d: line }),
    ),
    ...marks.map((m) => h("span", { class: "lead-mark", top: `${y(m)}%`, "aria-hidden": "true" }, m === 0 ? "0" : `${m > 0 ? "+" : "−"}${Math.abs(m) / 1000}k`)),
    ...minutes.map((m) => h("span", { class: "lead-minute", left: `${x(m * 60)}%`, "aria-hidden": "true" }, `${m}:00`)),
    dot,
  );
  return plot;
}
