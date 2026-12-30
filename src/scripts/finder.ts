// The search on every stats page. Heroes and items show while typing, from the names this site brings
// along. Players are looked up at deadlock-api.com: on Enter or a click while a hero or an item still
// fits, and by itself once none does, after a pause in typing, so that not every letter asks.

import { parseAccountId } from "../lib/accountId.ts";
import { errorText, isAbort } from "../lib/api.ts";
import { count } from "../lib/format.ts";
import { hrefOf, loadNames, type Names } from "../lib/names.ts";
import { searchPlayers, type Person } from "../lib/player.ts";
import { isLink, isPlayerName, matchNames } from "../lib/search.ts";
import { avatar, h, icon } from "./dom.ts";
import "./last-profile.ts";

/** This many heroes and this many items are listed. */
const NAMES = 4;
/** Without a key pressed for this long, the text counts as typed. */
const PAUSE_MS = 400;
const SEARCHING = "Searching players…";

type Hit = { group: "Heroes" | "Items" | "Players"; picture: Node | null; text: string; note?: string; go: () => void };

const finder = document.querySelector<HTMLElement>(".finder");
if (finder) {
  const input = finder.querySelector("input")!;
  const pop = finder.querySelector<HTMLElement>(".finder-pop")!;
  const listbox = finder.querySelector<HTMLElement>("[role=listbox]")!;
  const note = finder.querySelector<HTMLElement>(".finder-note")!;

  let names: Names | null | undefined;
  // Before anyone types, so heroes and items need no request while typing.
  const ready = loadNames().then((loaded) => {
    names = loaded;
    if (!pop.hidden) draw();
  });

  /** The name players were asked for; typing on goes back to heroes and items. */
  let asked: { name: string; stop: AbortController; found?: Person[]; error?: unknown } | null = null;
  /** Runs while no hero or item fits and the typing has not paused yet. */
  let soon: ReturnType<typeof setTimeout> | undefined;
  let at = 0;
  let hits: Hit[] = [];

  /** To a page of the site. A hero or a player on this very page only changes the address behind the #. */
  const open = (address: string) => () => {
    input.value = "";
    forget();
    close();
    input.blur();
    location.assign(address);
  };

  const profile = (id: number) => open(`/stats/profile#${id}`);

  function dontAsk(): void {
    clearTimeout(soon);
    soon = undefined;
  }

  function forget(): void {
    dontAsk();
    asked?.stop.abort();
    asked = null;
    at = 0;
  }

  function ask(name: string): void {
    forget();
    const mine: NonNullable<typeof asked> = { name, stop: new AbortController() };
    asked = mine;
    draw();
    searchPlayers(name, mine.stop.signal)
      .then((found) => (mine.found = found))
      .catch((error: unknown) => isAbort(error) || (mine.error = error))
      // A list closed in the meantime stays closed; it shows the answer when it opens again.
      .finally(() => asked === mine && !pop.hidden && draw());
  }

  function look(): { hits: Hit[]; note: string; byItself?: boolean } {
    const typed = input.value.trim();
    if (asked) {
      const { name, found, error } = asked;
      if (error) return { hits: [{ group: "Players", picture: null, text: `Search again for “${name}”`, go: () => ask(name) }], note: `The search failed. ${errorText(error)}` };
      if (!found) return { hits: [], note: SEARCHING };
      return {
        hits: found.map((p) => ({ group: "Players", picture: avatar(p, 28), text: p.name ?? `Account ${p.id}`, note: `${count(p.played)} ${p.played === 1 ? "match" : "matches"} in 30 days`, go: profile(p.id) })),
        note: found.length ? "" : "No player found. Try a profile link.",
      };
    }
    const out: Hit[] = [
      ...matchNames(names?.heroes ?? [], typed, NAMES).map((x): Hit => ({ group: "Heroes", picture: icon(x.icon, 28), text: x.name, go: open(hrefOf("heroes", x)) })),
      ...matchNames(names?.items ?? [], typed, NAMES).map((x): Hit => ({ group: "Items", picture: icon(x.icon, 28), text: x.name, note: `${count(x.cost)} souls`, go: open(hrefOf("items", x)) })),
    ];
    const id = parseAccountId(typed);
    if (id != null) out.push({ group: "Players", picture: null, text: `Open account ${id}`, go: profile(id) });
    else if (names && !out.length && isPlayerName(typed) && !isLink(typed)) return { hits: [], note: SEARCHING, byItself: true };
    else if (isPlayerName(typed)) out.push({ group: "Players", picture: null, text: `Search players for “${typed}”`, note: "Enter", go: () => ask(typed) });
    return { hits: out, note: names === undefined ? "Loading heroes and items…" : names === null ? "Heroes and items could not be loaded." : out.length ? "" : "No match. Type two letters to search players." };
  }

  function draw(): void {
    const show = input.value.trim() !== "";
    pop.hidden = !show;
    input.setAttribute("aria-expanded", String(show));
    const now: ReturnType<typeof look> = show ? look() : { hits: [], note: "" };
    hits = now.hits;
    if (!now.byItself) dontAsk();
    else soon ??= setTimeout(() => ask(input.value.trim()), PAUSE_MS);
    if (note.textContent !== now.note) note.textContent = now.note;
    note.hidden = !now.note;
    const groups = [...new Set(hits.map((hit) => hit.group))];
    listbox.replaceChildren(
      ...groups.map((group) =>
        h(
          "div",
          { role: "group", "aria-label": group },
          h("span", { class: "finder-group", "aria-hidden": "true" }, group),
          ...hits.flatMap((hit, i) =>
            hit.group !== group
              ? []
              : [
                  h(
                    "div",
                    // Keeps the focus in the field, so the list does not close before the click lands.
                    { id: `finder-${i}`, role: "option", class: "finder-hit", pointerdown: (e: Event) => e.preventDefault(), pointermove: () => i !== at && mark(i), click: () => hit.go() },
                    hit.picture ?? h("span", { class: "icon blank", "--size": "28px" }),
                    h("span", { class: "cut" }, hit.text),
                    hit.note && h("small", {}, hit.note),
                  ),
                ],
          ),
        ),
      ),
    );
    mark(at);
  }

  function mark(next: number): void {
    at = Math.max(0, Math.min(next, hits.length - 1));
    listbox.querySelectorAll("[role=option]").forEach((option) => option.setAttribute("aria-selected", String(option.id === `finder-${at}`)));
    if (hits.length) input.setAttribute("aria-activedescendant", `finder-${at}`);
    else input.removeAttribute("aria-activedescendant");
  }

  function close(): void {
    dontAsk();
    pop.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  input.addEventListener("input", () => {
    forget();
    draw();
  });
  input.addEventListener("focus", draw);
  finder.addEventListener("focusout", (event) => !finder.contains(event.relatedTarget as Node | null) && close());
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (pop.hidden) return draw();
      if (!hits.length) return;
      mark((at + (event.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length);
      listbox.querySelector(`#finder-${at}`)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (pop.hidden) return draw();
      const go = () => (soon == null ? hits[at]?.go() : ask(input.value.trim()));
      // Typed faster than the names came: wait for them instead of searching players for a hero.
      if (names === undefined && !asked) void ready.then(go);
      else go();
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (pop.hidden) input.blur();
      else close();
    }
  });
  window.addEventListener("keydown", (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== "k") return;
    // Behind an open box the field cannot be reached.
    if (document.querySelector("dialog[open]")) return;
    event.preventDefault();
    input.focus();
    input.select();
  });
}
