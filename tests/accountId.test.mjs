import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAccountId } from "../src/lib/accountId.ts";

test("ids and links open a profile directly", () => {
  assert.equal(parseAccountId(" 4294967290 "), 4294967290);
  assert.equal(parseAccountId("76561202255233018"), 4294967290);
  assert.equal(parseAccountId("[U:1:4294967290]"), 4294967290);
  assert.equal(parseAccountId("https://steamcommunity.com/profiles/76561202255233018/"), 4294967290);
  assert.equal(parseAccountId("https://example.com/players/4294967290?tab=heroes"), 4294967290);
});

test("a name with digits in it is searched for", () => {
  for (const name of ["player12345", "2024 12345 gg", "https://steamcommunity.com/id/player12345", "abc", "123"]) assert.equal(parseAccountId(name), null, name);
});

test("a number no account can have is no account", () => {
  assert.equal(parseAccountId("99999999999"), null);
});
