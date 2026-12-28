// The only way to deadlock-api.com, for the build and for the visitor's browser. The API belongs to
// a community project, so nothing here may ask it more than needed: answers are kept, the same
// request runs once however many ask for it, few run at a time, and a "wait" is a wait.
//
// The rules are the app's (src-tauri/src/api.rs, src/lib/retry.ts there).

export const API = "https://api.deadlock-api.com";

const MIN = 60_000;
/** The API gives up after 20 seconds itself; this is for a connection that hangs. */
const TIMEOUT_MS = 45_000;
/** How long a failed request rests when the API names no time. */
const DEFAULT_WAIT_S = 30;
/** Statistics read a lot, so they have a lane of their own and never hold up names and ranks. */
const LANES = { stats: 4, other: 3 } as const;
type Lane = keyof typeof LANES;

export class ApiError extends Error {
  /** `null`: no answer at all. */
  readonly status: number | null;
  /** Seconds until the request may be sent again. */
  readonly retryAfterS: number | null;
  constructor(path: string, status: number | null, retryAfterS: number | null = null) {
    super(`${path.split("?")[0]}: ${status == null ? "no answer" : `HTTP ${status}`}`);
    this.status = status;
    this.retryAfterS = retryAfterS;
  }
}

/** How long an answer stays good. */
export function ttlFor(path: string): number {
  if (path.startsWith("/v1/assets/")) return 24 * 60 * MIN;
  if (path.startsWith("/v1/analytics/") || path.startsWith("/v1/players/rank/distribution")) return 60 * MIN;
  // A search answers with about 1 MB.
  if (path.includes("/steam-search")) return MIN;
  if (path.includes("/match-history") || path.includes("/rank")) return 5 * MIN;
  return 10 * MIN;
}

/** A query string in the order given, without the empty values: the same question is always the same address. */
export function query(params: Record<string, string | number | null | undefined>): string {
  const parts = Object.entries(params).flatMap(([key, value]) => (value == null || value === "" ? [] : [`${key}=${encodeURIComponent(value)}`]));
  return parts.length ? `?${parts.join("&")}` : "";
}

const DAY = 24 * 3600;
/** The start of the day `days` ago in unix seconds. Whole days keep an address the same until midnight, so the API can answer everyone from its cache. */
export const daysAgo = (days: number, now = Date.now()): number => (Math.floor(now / 1000 / DAY) - days) * DAY;

type Options<T> = {
  /** Dropped when all who wanted it are gone and it has not been sent yet. One that is under way goes on, and its answer is kept. */
  signal?: AbortSignal | undefined;
  /** Keeps only what is needed of an answer. The same for every caller of a path. */
  pick?: ((answer: never) => T) | undefined;
};
type Kept = { until: number; value: unknown } | { until: number; error: ApiError };
type Running = { promise: Promise<unknown>; waiting: number; drop: () => void };
type Waiter = { go: () => void; cancelled: boolean };

const aborted = () => new DOMException("No longer needed", "AbortError");
export const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === "AbortError";

/** `send` and `now` are only given by the tests. */
export function createClient(send: (url: string, init: { signal: AbortSignal }) => Promise<Response> = (url, init) => fetch(url, init), now: () => number = Date.now) {
  const kept = new Map<string, Kept>();
  const running = new Map<string, Running>();
  /** Until when a path, or a whole endpoint, must not be asked. */
  const blocked = new Map<string, { until: number; status: number | null }>();
  const busy: Record<Lane, number> = { stats: 0, other: 0 };
  const queue: Record<Lane, Waiter[]> = { stats: [], other: [] };

  const endpoint = (path: string) => path.split("?")[0] ?? path;

  function blockOf(path: string): ApiError | null {
    for (const key of [endpoint(path), path]) {
      const block = blocked.get(key);
      if (!block) continue;
      if (block.until > now()) return new ApiError(path, block.status, Math.ceil((block.until - now()) / 1000));
      blocked.delete(key);
    }
    return null;
  }

  function next(lane: Lane): void {
    while (busy[lane] < LANES[lane]) {
      const waiter = queue[lane].shift();
      if (!waiter) return;
      if (waiter.cancelled) continue;
      busy[lane]++;
      waiter.go();
    }
  }

  async function attempt(path: string): Promise<unknown> {
    const res = await send(`${API}${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.ok) return res.json();
    const { status } = res;
    if (status === 429 || status === 503 || status === 504) {
      const named = Number(res.headers.get("retry-after"));
      const wait = named > 0 ? Math.ceil(named) : DEFAULT_WAIT_S;
      // The limit counts every query of an endpoint; an overloaded API means this one.
      blocked.set(status === 429 ? endpoint(path) : path, { until: now() + wait * 1000, status });
      throw new ApiError(path, status, wait);
    }
    throw new ApiError(path, status);
  }

  /** The answer, `pick`ed. Every failure comes out as an `ApiError`, and rests unless waiting would not change it. */
  async function request(path: string, pick: Options<unknown>["pick"]): Promise<unknown> {
    for (let tries = 1; ; tries++) {
      try {
        const answer = await attempt(path);
        return pick ? pick(answer as never) : answer;
      } catch (error) {
        const known = error instanceof ApiError ? error : new ApiError(path, null);
        if (known.retryAfterS != null || (known.status != null && known.status < 500)) throw known;
        // One more try at once for an error that may be gone a moment later. Never a second, and none without an answer.
        if (known.status != null && tries === 1) continue;
        blocked.set(path, { until: now() + DEFAULT_WAIT_S * 1000, status: known.status });
        throw new ApiError(path, known.status, DEFAULT_WAIT_S);
      }
    }
  }

  function start<T>(path: string, pick: Options<T>["pick"]): Running {
    const lane: Lane = path.startsWith("/v1/analytics/") ? "stats" : "other";
    const waiter: Waiter = { go: () => {}, cancelled: false };
    const turn = new Promise<void>((resolve, reject) => {
      waiter.go = () => {
        // Something that ran before this one may have been told to wait.
        const block = blockOf(path);
        if (!block) return resolve();
        busy[lane]--;
        reject(block);
      };
    });
    const promise = turn
      .then(async () => {
        try {
          const value = await request(path, pick);
          kept.set(path, { until: now() + ttlFor(path), value });
          return value;
        } catch (error) {
          // "Not found" is an answer too, and asking again would not change it.
          if (error instanceof ApiError && error.status != null && error.status < 500 && error.retryAfterS == null) {
            kept.set(path, { until: now() + ttlFor(path), error });
          }
          throw error;
        } finally {
          busy[lane]--;
        }
      })
      .finally(() => {
        if (running.get(path) === entry) running.delete(path);
        next(lane);
      });
    promise.catch(() => {});
    const entry: Running = {
      promise,
      waiting: 0,
      drop: () => {
        const at = queue[lane].indexOf(waiter);
        if (at < 0) return;
        queue[lane].splice(at, 1);
        waiter.cancelled = true;
        running.delete(path);
      },
    };
    queue[lane].push(waiter);
    running.set(path, entry);
    next(lane);
    return entry;
  }

  /** The answer to a path that starts with `/v1/`. */
  function get<T>(path: string, { signal, pick }: Options<T> = {}): Promise<T> {
    if (signal?.aborted) return Promise.reject(aborted());
    const old = kept.get(path);
    if (old) {
      if (old.until > now()) return "error" in old ? Promise.reject(old.error) : Promise.resolve(old.value as T);
      kept.delete(path);
    }
    const block = running.has(path) ? null : blockOf(path);
    if (block) return Promise.reject(block);
    const entry = running.get(path) ?? start(path, pick);
    entry.waiting++;
    return new Promise<T>((resolve, reject) => {
      const leave = () => {
        if (--entry.waiting === 0) entry.drop();
        reject(aborted());
      };
      signal?.addEventListener("abort", leave, { once: true });
      entry.promise.then(
        (value) => {
          signal?.removeEventListener("abort", leave);
          resolve(value as T);
        },
        (error: unknown) => {
          signal?.removeEventListener("abort", leave);
          reject(error);
        },
      );
    });
  }

  return { get };
}

/** The one client of the page, and of the build. */
export const { get } = createClient();

/** What went wrong, for the visitor. */
export function errorText(error: unknown): string {
  if (!(error instanceof ApiError)) return "Something went wrong.";
  const { status, retryAfterS } = error;
  const when = retryAfterS == null ? "Try again in a moment." : retryAfterS > 90 ? `Try again in ${Math.ceil(retryAfterS / 60)} minutes.` : `Try again in ${retryAfterS} seconds.`;
  if (status === 429) return `Too many requests to deadlock-api.com. ${when}`;
  if (status == null || status >= 500) return `deadlock-api.com is not answering. ${when}`;
  return `deadlock-api.com answered with an error (${status}).`;
}
