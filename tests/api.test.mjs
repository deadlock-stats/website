import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError, API, createClient, daysAgo, errorText, isAbort, query, ttlFor } from "../src/lib/api.ts";

const HERO = "/v1/analytics/hero-stats?min_unix_timestamp=1";
const settle = () => new Promise((done) => setImmediate(done));

/** An API that answers when told to, and a clock that is set by hand. Requests go out a moment after they are asked for. */
function fake() {
  const sent = [];
  const clock = { now: 1_000_000 };
  const send = (url) => new Promise((resolve, reject) => sent.push({ path: url.slice(API.length), reject, answer: (body, status = 200, headers = {}) => resolve(new Response(JSON.stringify(body), { status, headers })) }));
  return { ...createClient(send, () => clock.now), sent, clock };
}

test("the same request runs once, however many ask for it", async () => {
  const { get, sent } = fake();
  const all = Array.from({ length: 10 }, () => get(HERO));
  await settle();
  assert.equal(sent.length, 1);
  sent[0].answer([1]);
  assert.deepEqual(await Promise.all(all), Array(10).fill([1]));
});

test("an answer is kept for its time and asked for again after it", async () => {
  const { get, sent, clock } = fake();
  const first = get(HERO, { pick: (list) => list.length });
  await settle();
  sent[0].answer([1, 2, 3]);
  assert.equal(await first, 3);
  clock.now += 59 * 60_000;
  assert.equal(await get(HERO), 3, "the part kept, not the whole answer");
  await settle();
  assert.equal(sent.length, 1);
  clock.now += 2 * 60_000;
  void get(HERO);
  await settle();
  assert.equal(sent.length, 2);
});

test("the times are the app's", () => {
  const min = 60_000;
  assert.equal(ttlFor("/v1/assets/ranked-seasons"), 24 * 60 * min);
  assert.equal(ttlFor("/v1/analytics/hero-stats"), 60 * min);
  assert.equal(ttlFor("/v1/players/rank/distribution?a=1"), 60 * min);
  assert.equal(ttlFor("/v1/players/steam-search?search_query=x"), min);
  assert.equal(ttlFor("/v1/players/1/match-history"), 5 * min);
  assert.equal(ttlFor("/v1/players/1/rank"), 5 * min);
  assert.equal(ttlFor("/v1/matches/metadata?account_ids=1"), 10 * min);
});

test("four statistics and three other requests run at a time, the rest waits its turn", async () => {
  const { get, sent } = fake();
  for (let i = 0; i < 10; i++) {
    void get(`/v1/analytics/item-stats?hero_id=${i}`);
    void get(`/v1/players/${i}/rank`);
  }
  await settle();
  assert.equal(sent.filter((r) => r.path.includes("item-stats")).length, 4);
  assert.equal(sent.filter((r) => r.path.includes("/rank")).length, 3);
  sent.find((r) => r.path.includes("hero_id=2")).answer([]);
  await settle();
  assert.deepEqual(sent.filter((r) => r.path.includes("item-stats")).map((r) => r.path.at(-1)), ["0", "1", "2", "3", "4"]);
  assert.equal(sent.filter((r) => r.path.includes("/rank")).length, 3);
});

test("a request nobody waits for any more leaves the line, one under way goes on", async () => {
  const { get, sent } = fake();
  const gone = new AbortController();
  const running = get("/v1/analytics/a?0", { signal: gone.signal });
  for (let i = 1; i < 4; i++) void get(`/v1/analytics/a?${i}`);
  const dropped = get("/v1/analytics/a?4", { signal: gone.signal });
  const shared = get("/v1/analytics/a?5", { signal: gone.signal });
  void get("/v1/analytics/a?5");
  gone.abort();
  for (const promise of [running, dropped, shared]) await assert.rejects(promise, (error) => isAbort(error));
  await settle();
  sent[0].answer("kept");
  sent[1].answer("");
  await settle();
  assert.deepEqual(sent.map((r) => r.path.at(-1)), ["0", "1", "2", "3", "5"]);
  assert.equal(await get("/v1/analytics/a?0"), "kept");
  // Asked for once more, the dropped one starts anew.
  void get("/v1/analytics/a?4");
  await settle();
  assert.equal(sent.at(-1).path.at(-1), "4");
});

test("a 429 holds the whole endpoint for as long as it says", async () => {
  const { get, sent, clock } = fake();
  const first = get("/v1/players/hero-stats?account_ids=1");
  await settle();
  sent[0].answer({}, 429, { "retry-after": "120" });
  await assert.rejects(first, (e) => e instanceof ApiError && e.status === 429 && e.retryAfterS === 120);
  await assert.rejects(get("/v1/players/hero-stats?account_ids=2"), (e) => e.status === 429);
  await settle();
  assert.equal(sent.length, 1);
  void get("/v1/players/1/rank");
  await settle();
  assert.equal(sent.length, 2, "other endpoints go on");
  clock.now += 121_000;
  void get("/v1/players/hero-stats?account_ids=2");
  await settle();
  assert.equal(sent.length, 3);
});

test("requests in line do not go out once their endpoint is held", async () => {
  const { get, sent } = fake();
  const all = Array.from({ length: 6 }, (_, i) => get(`/v1/analytics/item-stats?hero_id=${i}`).catch((e) => e.status));
  await settle();
  for (const r of sent.slice()) r.answer({}, 429);
  assert.deepEqual(await Promise.all(all), Array(6).fill(429));
  assert.equal(sent.length, 4);
});

for (const status of [503, 504]) {
  test(`a ${status} holds this request alone, 30 seconds when it names no time`, async () => {
    const { get, sent, clock } = fake();
    const first = get("/v1/analytics/item-stats?hero_id=1");
  await settle();
    sent[0].answer({}, status);
    await assert.rejects(first, (e) => e.status === status && e.retryAfterS === 30);
    clock.now += 29_000;
    await assert.rejects(get("/v1/analytics/item-stats?hero_id=1"), (e) => e.retryAfterS === 1);
    void get("/v1/analytics/item-stats?hero_id=2");
  await settle();
    assert.equal(sent.length, 2);
    clock.now += 2_000;
    void get("/v1/analytics/item-stats?hero_id=1");
  await settle();
    assert.equal(sent.length, 3);
  });
}

test("another server error is tried once more at once, and then rests", async () => {
  const { get, sent } = fake();
  const first = get(HERO);
  await settle();
  sent[0].answer({}, 500);
  await settle();
  assert.equal(sent.length, 2);
  sent[1].answer({}, 502);
  await assert.rejects(first, (e) => e.status === 502 && e.retryAfterS === 30);
  await assert.rejects(get(HERO));
  await settle();
  assert.equal(sent.length, 2);
});

test("without any answer nothing is tried again at once", async () => {
  const { get, sent, clock } = fake();
  const first = get(HERO);
  await settle();
  sent[0].reject(new TypeError("Failed to fetch"));
  await assert.rejects(first, (e) => e.status === null && e.retryAfterS === 30);
  await assert.rejects(get(HERO));
  await settle();
  assert.equal(sent.length, 1);
  clock.now += 31_000;
  void get(HERO);
  await settle();
  assert.equal(sent.length, 2);
});

test("not found is an answer and is kept like one", async () => {
  const { get, sent } = fake();
  const first = get("/v1/players/steam-search?search_query=nobody");
  await settle();
  sent[0].answer({}, 404);
  await assert.rejects(first, (e) => e.status === 404);
  await assert.rejects(get("/v1/players/steam-search?search_query=nobody"), (e) => e.status === 404);
  await settle();
  assert.equal(sent.length, 1);
});

test("the same question has the same address all day", () => {
  assert.equal(query({ b: 1, a: "x,y", none: null, empty: "", gone: undefined }), "?b=1&a=x%2Cy");
  assert.equal(query({}), "");
  const noon = Date.UTC(2026, 11, 28, 12);
  assert.equal(daysAgo(14, noon), Date.UTC(2026, 11, 14) / 1000);
  assert.equal(daysAgo(14, noon + 11 * 3600_000), daysAgo(14, noon));
});

test("errors say what to do", () => {
  assert.equal(errorText(new ApiError("/v1/x", 429, 3000)), "Too many requests to deadlock-api.com. Try again in 50 minutes.");
  assert.equal(errorText(new ApiError("/v1/x", null, 30)), "deadlock-api.com is not answering. Try again in 30 seconds.");
});
