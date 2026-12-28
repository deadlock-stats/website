// What a page has loaded, is loading or could not load. Drawing the page asks for what it shows, so a
// tab nobody opened loads nothing, and what is no longer shown leaves the line of waiting requests.

import { isAbort } from "../lib/api.ts";

/** Neither data nor error: still loading. */
export type Loaded<T> = { data?: T; error?: unknown };
type Entry = { state: Loaded<unknown>; stop: AbortController; used: boolean; at: number };

/** Something not shown for this long is asked for again; the client still knows it if it is good. */
const FORGET_MS = 5 * 60_000;

export function createStore(draw: () => void) {
  const entries = new Map<string, Entry>();
  let waiting = false;

  function frame(): void {
    waiting = false;
    for (const entry of entries.values()) entry.used = false;
    draw();
    for (const [key, { state, stop, used, at }] of entries) {
      if (used || ("data" in state && Date.now() - at < FORGET_MS)) continue;
      stop.abort();
      entries.delete(key);
    }
  }

  /** Draws again, once, after what is running now. */
  function refresh(): void {
    if (waiting) return;
    waiting = true;
    queueMicrotask(frame);
  }

  /** The thing with this name. The first to ask starts loading it. */
  function use<T>(key: string, load: (signal: AbortSignal) => Promise<T>): Loaded<T> {
    let entry = entries.get(key);
    if (!entry) {
      const fresh: Entry = { state: {}, stop: new AbortController(), used: true, at: Date.now() };
      const settle = (state: Loaded<unknown>) => {
        if (entries.get(key) !== fresh) return;
        fresh.state = state;
        fresh.at = Date.now();
        refresh();
      };
      entries.set(key, fresh);
      load(fresh.stop.signal).then((data) => settle({ data }), (error: unknown) => isAbort(error) || settle({ error }));
      entry = fresh;
    }
    entry.used = true;
    return entry.state as Loaded<T>;
  }

  /** Forgets what failed, so drawing asks for it again. The client decides whether it may already be sent. */
  function retry(): void {
    for (const [key, { state }] of entries) if ("error" in state) entries.delete(key);
    refresh();
  }

  return { use, refresh, retry };
}
export type Store = ReturnType<typeof createStore>;
