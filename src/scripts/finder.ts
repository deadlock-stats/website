// The search on every stats page. Heroes and items show while typing, from the names this site brings
// along. Players are looked up at deadlock-api.com, and only on Enter or a click: never while typing.

import { parseAccountId } from "../lib/accountId.ts";
import { errorText, isAbort } from "../lib/api.ts";
import { count } from "../lib/format.ts";
import { loadNames, type Names } from "../lib/names.ts";
import { searchPlayers, type Person } from "../lib/player.ts";
import { matchNames } from "../lib/search.ts";
import { avatar, h, icon } from "./dom.ts";

/** This many heroes and this many items are listed. */
const NAMES = 4;

type Hit = { group: "Heroes" | "Items" | "Players"; picture: Node | null; text: string; note?: string; go: () => void };

const finder = document.querySelector<HTMLElement>(".finder");
if (finder) {
  const input = finder.querySelector("input")!;
  const pop = finder.querySelector<HTMLElement>(".finder-pop")!;
  const listbox = finder.querySelector<HTMLElement>("[role=listbox]")!;
  const note = finder.querySelector<HTMLElement>(".finder-note")!;

  let names: Names | null | undefined;
  // Before anyone types, so typing asks for nothing at all.
  const ready = loadNames().then((loaded) => {
    names = loaded;
    if (!pop.hidden) draw();
  });

  /** The name players were asked for; typing on goes back to heroes and items. */
  let asked: { name: string; stop: AbortController; found?: Person[]; error?: unknown } | null = null;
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

  function forget(): void {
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
      .finally(() => asked === mine && draw());
  }

  function look(): { hits: Hit[]; note: string } {
    const typed = input.value.trim();
    if (asked) {
      const { name, found, error } = asked;
      if (error) return { hits: [{ group: "Players", picture: null, text: `Search again for “${name}”`, go: () => ask(name) }], note: `The search failed. ${errorText(error)}` };
      if (!found) return { hits: [], note: `Searching players for “${name}”…` };
      return {
        hits: found.map((p) => ({ group: "Players", picture: avatar(p, 28), text: p.name ?? `Account ${p.id}`, note: `${count(p.played)} ${p.played === 1 ? "match" : "matches"} in 30 days`, go: profile(p.id) })),
        note: found.length ? "" : "No player found. Try a profile link.",
      };
    }
    const out: Hit[] = [
      ...matchNames(names?.heroes ?? [], typed, NAMES).map((x): Hit => ({ group: "Heroes", picture: icon(x.icon, 28), text: x.name, go: open(`/stats/heroes#${x.slug}`) })),
      ...matchNames(names?.items ?? [], typed, NAMES).map((x): Hit => ({ group: "Items", picture: icon(x.icon, 28), text: x.name, note: `${count(x.cost)} souls`, go: open(`/stats/items#${x.slug}`) })),
    ];
    const id = parseAccountId(typed);
    if (id != null) out.push({ group: "Players", picture: null, text: `Open account ${id}`, go: profile(id) });
    else if (typed.length >= 2) out.push({ group: "Players", picture: null, text: `Search players for “${typed}”`, note: "Enter", go: () => ask(typed) });
    return { hits: out, note: names === undefined ? "Loading heroes and items…" : names === null ? "Heroes and items could not be loaded." : out.length ? "" : "No match. Type two letters to search players." };
  }

  function draw(): void {
    const show = input.value.trim() !== "";
    pop.hidden = !show;
    input.setAttribute("aria-expanded", String(show));
    const now = show ? look() : { hits: [], note: "" };
    hits = now.hits;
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
      const go = () => hits[at]?.go();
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
