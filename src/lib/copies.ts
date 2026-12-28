// The site's own copies from the day of the build. Everything on the stats pages comes live from
// deadlock-api.com; a copy stands in only when there is no answer, and says from when it is.

import { isAbort } from "./api.ts";

const loaded = new Map<string, Promise<unknown>>();

/** A JSON file of this site; `null` when it could not be loaded, or had nothing on the day of the build. */
export function copy<T>(path: string): Promise<T | null> {
  let file = loaded.get(path);
  if (!file) {
    file = fetch(path).then(async (res) => (res.ok ? ((await res.json()) as unknown) : null)).catch(() => null);
    loaded.set(path, file);
    // One that failed may be asked for again.
    void file.then((value) => value ?? loaded.delete(path));
  }
  return file as Promise<T | null>;
}

/** `at` is when the copy was made, in unix seconds; `null` for live numbers. */
export type Dated<T> = { data: T; at: number | null };

/** The live answer, or without one the copy. Throws what went wrong when there is neither. */
export async function liveOrCopy<T, C extends { at: number }>(live: () => Promise<T>, path: string, read: (copy: C) => T | null): Promise<Dated<T>> {
  try {
    return { data: await live(), at: null };
  } catch (error) {
    if (isAbort(error)) throw error;
    const kept = await copy<C>(path);
    const data = kept && read(kept);
    if (data == null) throw error;
    return { data, at: kept!.at };
  }
}
