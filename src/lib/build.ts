// How the build asks deadlock-api.com: through the same client as the browser, with a little more
// patience. It never fails the build. When the API is down it soon stops asking.

import { ApiError, get, isAbort } from "./api.ts";

/** Requests in a row without an answer until the rest is not even tried. */
const GIVE_UP = 8;
/** All waiting of a build together. */
const PATIENCE_S = 300;

type Question<T> = { path: string; pick?: (answer: never) => T };

/** The parameters are only given by the tests. */
export function createAsk(ask: typeof get = get, sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)), now: () => number = Date.now) {
  let patienceMs = PATIENCE_S * 1000;
  /** Until when somebody waits already. */
  let waitingUntil = 0;
  let failures = 0;
  /** Takes back what still waits in line. */
  const stop = new AbortController();

  /** One answer, or `null` with a line in the build's log. */
  return async <T>({ path, pick }: Question<T>): Promise<T | null> => {
    for (;;) {
      if (stop.signal.aborted) return null;
      try {
        const answer = await ask<T>(path, { pick, signal: stop.signal });
        failures = 0;
        return answer;
      } catch (error) {
        if (isAbort(error)) return null;
        // "Too many requests" is no sign that the API is down, and it comes back for everything in line at once.
        if (!(error instanceof ApiError && error.status === 429) && ++failures >= GIVE_UP) stop.abort();
        const waitS = error instanceof ApiError ? error.retryAfterS : null;
        const until = now() + ((waitS ?? 0) + 1) * 1000;
        // Many wait at the same time: only what it takes longer than the others counts.
        const longer = Math.max(0, until - Math.max(waitingUntil, now()));
        // A request that timed out is often answered a little later.
        if (waitS == null || waitS > 60 || patienceMs < longer || stop.signal.aborted) {
          console.warn(`deadlock-api.com: ${error instanceof Error ? error.message : error}`);
          return null;
        }
        patienceMs -= longer;
        waitingUntil = Math.max(waitingUntil, until);
        await sleep(until - now());
      }
    }
  };
}

export const ask = createAsk();

/** When the copies were made. */
export const builtAt = Math.floor(Date.now() / 1000);

export const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
