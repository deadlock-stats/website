import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "../src/lib/api.ts";
import { createAsk } from "../src/lib/build.ts";

/** A build with a clock of its own: sleeping only moves it on. */
function build(answer) {
  let time = 0;
  let asked = 0;
  const ask = createAsk(
    async (path, { signal }) => {
      if (signal.aborted) throw new DOMException("", "AbortError");
      asked++;
      return answer(path, time);
    },
    async (ms) => {
      const until = time + ms;
      await Promise.resolve();
      time = Math.max(time, until);
    },
    () => time,
  );
  return { ask, asked: () => asked, time: () => time };
}
const many = (ask, n) => Promise.all(Array.from({ length: n }, (_, i) => ask({ path: `/v1/x?${i}` })));
const quiet = (t) => t.mock.method(console, "warn", () => {});

test("one 'too many requests' makes everything in line wait together, and then all of it is answered", async (t) => {
  quiet(t);
  const { ask, time } = build((path, now) => {
    if (now < 40_000) throw new ApiError(path, 429, 40);
    return path;
  });
  const answers = await many(ask, 130);
  assert.ok(answers.every(Boolean));
  assert.equal(time(), 41_000);
});

test("an API that keeps saying 'wait' does not hold the build for longer than its patience", async (t) => {
  quiet(t);
  const { ask, time } = build((path) => {
    throw new ApiError(path, 429, 50);
  });
  assert.deepEqual(await many(ask, 20), Array(20).fill(null));
  assert.ok(time() <= 300_000, String(time()));
});

test("an API that is down is soon left alone", async (t) => {
  quiet(t);
  const { ask, asked } = build((path) => {
    throw new ApiError(path, 500);
  });
  for (let i = 0; i < 50; i++) assert.equal(await ask({ path: `/v1/x?${i}` }), null);
  assert.equal(asked(), 8);
});
