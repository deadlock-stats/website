// Small pieces the scripts of the stats pages build their part of the page from. Names of players are
// written by strangers: everything goes in as text, never as HTML.

import { errorText } from "../lib/api.ts";
import type { Person } from "../lib/player.ts";

type Child = Node | string | number | null | undefined | false;
type Value = string | number | boolean | null | undefined | ((event: never) => void);

/** The page's policy refuses style attributes, but not styles set one by one from a script. */
function fill(node: HTMLElement | SVGElement, props: Record<string, Value>, children: Child[]): void {
  for (const [name, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (typeof value === "function") node.addEventListener(name, value as EventListener);
    else if (name.startsWith("--") || name === "left" || name === "top") node.style.setProperty(name, String(value));
    else node.setAttribute(name, value === true ? "" : String(value));
  }
  node.append(...children.flatMap((child) => (child == null || child === false ? [] : [typeof child === "number" ? String(child) : child])));
}

/** An element. A property with a function is a listener. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, Value> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  fill(node, props, children);
  return node;
}

export function s<K extends keyof SVGElementTagNameMap>(tag: K, props: Record<string, Value> = {}, ...children: Child[]): SVGElementTagNameMap[K] {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  fill(node, props, children);
  return node;
}

/** Puts new content into a part of the page. Whoever stands on something with a `data-key` still does afterwards, and what was unfolded stays so. */
export function paint(part: Element, ...children: Child[]): void {
  const focus = part.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset["key"] : undefined;
  const open = [...part.querySelectorAll<HTMLElement>("details[open][data-key]")].map((d) => d.dataset["key"]);
  part.replaceChildren(...children.flatMap((child) => (child == null || child === false ? [] : [typeof child === "number" ? String(child) : child])));
  for (const keyed of part.querySelectorAll<HTMLElement>("[data-key]")) {
    const { key } = keyed.dataset;
    if (keyed instanceof HTMLDetailsElement && open.includes(key)) keyed.open = true;
    if (focus && key === focus) keyed.focus({ preventScroll: true });
  }
}

/** A picture of the game from this site; without one the space stays. */
export const icon = (src: string | null | undefined, size: number, alt = "", className = "icon"): HTMLElement =>
  src ? h("img", { class: className, alt, width: size, height: size, "--size": `${size}px`, loading: "lazy", decoding: "async", src }) : h("span", { class: `${className} blank`, "--size": `${size}px` });

const AVATARS = "https://avatars.steamstatic.com/";

/** A player's Steam picture, or the first letter of the name when there is none or it does not load. */
export function avatar(player: Pick<Person, "name" | "avatar" | "picture"> | null | undefined, size: number, large = false): HTMLElement {
  const letter = () => h("span", { class: "avatar letter", "--size": `${size}px`, "aria-hidden": "true" }, [...(player?.name?.trim() || "?")][0]?.toUpperCase());
  const src = large ? player?.picture : player?.avatar;
  if (!src?.startsWith(AVATARS)) return letter();
  const img = h("img", { class: "avatar", alt: "", width: size, height: size, "--size": `${size}px`, loading: "lazy", decoding: "async" });
  img.addEventListener("error", () => img.replaceWith(letter()), { once: true });
  img.src = src;
  return img;
}

/** Bars in place of what is loading, as high as it will be. */
export const skeleton = (rows: number, height = 34): HTMLElement =>
  h("div", { class: "skeleton", role: "status", "aria-label": "Loading", "--row": `${height}px` }, ...Array.from({ length: rows }, () => h("span")));

/** What could not be loaded, why, and the way to try again. */
export const failed = (what: string, error: unknown, retry: () => void): HTMLElement =>
  h("p", { class: "note", role: "alert" }, `${what} could not be loaded. ${errorText(error)} `, h("button", { class: "again", type: "button", "data-key": "again", click: retry }, "Try again"));

export const day = (unixS: number): string => new Date(unixS * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** Says that the site's own copy stands in for the live numbers. */
export const copied = (at: number | null): HTMLElement | null => (at == null ? null : h("p", { class: "note" }, `deadlock-api.com is not answering. These numbers are from ${day(at)}.`));

export const empty = (text: string): HTMLElement => h("p", { class: "quiet nothing" }, text);

type Choice<T> = readonly [id: T, label: string, title?: string];

/** Tabs of which one shows. The arrow keys move between them. */
export function tabs<T extends string>(label: string, all: readonly Choice<T>[], value: T, pick: (id: T) => void, className = "tabbar"): HTMLElement {
  const move = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const list = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>("button")];
    const next = list[(all.findIndex(([id]) => id === value) + step + all.length) % all.length];
    next?.focus();
    next?.click();
  };
  return h(
    "div",
    { class: className, role: "tablist", "aria-label": label, keydown: move },
    ...all.map(([id, text, title]) => h("button", { type: "button", role: "tab", "aria-selected": String(id === value), tabindex: id === value ? 0 : -1, title, "data-key": `${label}-${id}`, click: () => pick(id) }, text)),
  );
}

/** Buttons of which one, or none, is pressed. */
export const choice = <T extends string | number>(label: string, all: readonly (Choice<T> | readonly [T, string, string | undefined, boolean])[], value: T | null, pick: (id: T) => void): HTMLElement =>
  h(
    "div",
    { class: "choice", role: "group", "aria-label": label },
    ...all.map(([id, text, title, off]) => h("button", { type: "button", "aria-pressed": String(id === value), title, disabled: off, "data-key": `${label}-${id}`, click: () => pick(id) }, text)),
  );

export const select = (label: string, options: readonly (readonly [value: string, text: string])[], value: string, pick: (value: string) => void): HTMLSelectElement => {
  const node = h("select", { class: "select", "aria-label": label, "data-key": label, change: () => pick(node.value) }, ...options.map(([id, text]) => h("option", { value: id, selected: id === value }, text)));
  return node;
};

/** A part of the page with a heading, and something beside it. */
export const panel = (title: string, aside: Child, ...children: Child[]): HTMLElement =>
  h("section", { class: "panel" }, h("div", { class: "panel-head" }, h("h2", {}, title), aside && h("div", { class: "panel-aside" }, aside)), ...children);

/** A table that scrolls sideways by itself when the window is too narrow for it. */
export const table = (label: string, head: (string | Node)[], rows: HTMLTableRowElement[], className = ""): HTMLElement =>
  h("div", { class: `table ${className}`, tabindex: 0, role: "region", "aria-label": label }, h("table", {}, h("thead", {}, h("tr", {}, ...head.map((c) => (typeof c === "string" ? h("th", { scope: "col" }, c) : c)))), h("tbody", {}, ...rows)));
