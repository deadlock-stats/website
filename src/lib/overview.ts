// The short lists on the first page of the stats, from the same numbers as the tier lists. The build
// and the browser make them alike.

import { compact, percent } from "./format.ts";
import { hrefOf } from "./names.ts";
import { matchesIn, rank, type Kind, type Row } from "./tiers.ts";

/** Lines per list. */
export const TOP = 5;

export type TopLine = { href: string; name: string; icon: string; value: string; note: string };
type Subject = { id: number; name: string; slug: string; icon: string; price?: number };

export function topLists(kind: Kind, subjects: Subject[], rows: Row[]): { strong: TopLine[]; played: TopLine[] } {
  const byId = new Map(subjects.map((x) => [x.id, x]));
  const ranks = rank(kind, rows, new Map(subjects.map((x) => [x.id, x.price ?? 0])));
  const all = matchesIn(rows);
  const line = (r: (typeof ranks)[number], value: string): TopLine => {
    const subject = byId.get(r.id)!;
    return { href: hrefOf(kind, subject), name: subject.name, icon: subject.icon, value, note: compact(r.matches) };
  };
  return {
    strong: ranks.slice(0, TOP).map((r) => line(r, r.stat)),
    played: [...ranks].sort((a, b) => b.matches - a.matches).slice(0, TOP).map((r) => line(r, percent(r.matches / all))),
  };
}
