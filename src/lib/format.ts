// How the stats pages write numbers. The same rules as in the app (src/lib/format.ts there).

const WHOLE = new Intl.NumberFormat("en-US");
const COMPACT = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** A rate from 0 to 1: `0.523` is `52.3%`. */
export const percent = (rate: number, digits = 1): string => `${(rate * 100).toFixed(digits)}%`;
/** A difference of rates in points, with its sign. */
export function points(delta: number, digits = 1): string {
  const size = Math.abs(delta * 100).toFixed(digits);
  return `${Number(size) === 0 ? "±" : delta > 0 ? "+" : "−"}${size}`;
}
export const count = (n: number): string => WHOLE.format(n);
export const compact = (n: number): string => COMPACT.format(n);

/** Souls whole, kills with one decimal, accuracy as a share. */
export const formatNumber = (kind: "whole" | "tenth" | "share", n: number): string => (kind === "share" ? percent(n) : kind === "tenth" ? n.toFixed(1) : count(Math.round(n)));

/** Kills and assists per death. */
export const kda = (r: { kills: number; deaths: number; assists: number }): string => ((r.kills + r.assists) / Math.max(1, r.deaths)).toFixed(2);

/** `437` seconds are `7:17`. */
export const duration = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export function timeAgo(unixSeconds: number, now = Date.now() / 1000): string {
  const diff = now - unixSeconds;
  if (diff < 3600) return `${Math.max(1, Math.round(diff / 60))} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  const days = Math.round(diff / 86400);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}
