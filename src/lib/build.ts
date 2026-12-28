// How the build asks deadlock-api.com: through the same client as the browser, with a little more
// patience. It never fails the build. When the API is down it soon stops asking.

import { ApiError, get, isAbort } from "./api.ts";

/** Requests in a row without an answer until the rest is not even tried. */
const GIVE_UP = 8;
/** All waiting of a build together. */
let patienceS = 300;
let failures = 0;
/** Takes back what still waits in line. */
const stop = new AbortController();

/** One answer, or `null` with a line in the build's log. */
export async function ask<T>({ path, pick }: { path: string; pick?: (answer: never) => T }): Promise<T | null> {
  for (;;) {
    if (stop.signal.aborted) return null;
    try {
      const answer = await get<T>(path, { pick, signal: stop.signal });
      failures = 0;
      return answer;
    } catch (error) {
      if (isAbort(error)) return null;
      if (++failures >= GIVE_UP) stop.abort();
      const waitS = error instanceof ApiError ? error.retryAfterS : null;
      // A request that timed out is often answered a little later.
      if (waitS == null || waitS > 60 || patienceS < waitS || stop.signal.aborted) {
        console.warn(`deadlock-api.com: ${error instanceof Error ? error.message : error}`);
        return null;
      }
      patienceS -= waitS;
      await new Promise((done) => setTimeout(done, (waitS + 1) * 1000));
    }
  }
}

/** When the copies were made. */
export const builtAt = Math.floor(Date.now() / 1000);

export const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
